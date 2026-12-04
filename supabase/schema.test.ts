// Roda supabase/schema.sql num Postgres de verdade (PGlite) com imitações mínimas
// das partes do Supabase que ele usa (auth.uid, storage, papéis anon/authenticated)
// e confere as regras de acesso: quem vê o quê, quem pode subir comprovante.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const SCHEMA = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");

const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  create publication supabase_realtime;
  grant usage on schema public, auth, storage to anon, authenticated;
  grant select, insert, update, delete on storage.objects to anon, authenticated;
  grant select on storage.buckets to anon, authenticated;
  -- como no projeto real, criado com "Grant API access to new tables automatically" desligado:
  -- tabelas novas sem permissão automática, mas funções novas liberadas para todos (anon incluído)
  alter default privileges in schema public revoke all on tables from public;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
  revoke create on schema public from public;
`;

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "bbbbbbbb-0000-4000-8000-000000000002";

let db: PGlite;
let peladaId: string;
let token: string;

async function as(role: "anon" | "authenticated" | "postgres", user: string | null = null) {
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""]);
  await db.exec(role === "postgres" ? "reset role" : `set role ${role}`);
}

async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await db.query<T>(sql, params)).rows;
}

async function fails(sql: string, params: unknown[] = []) {
  try {
    await db.query(sql, params);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

const state = {
  players: [
    { id: "p1", name: "Rafa", level: 4, going: true },
    { id: "p2", name: "Biel", level: 1, going: true },
    { id: "p3", name: "Caio", level: 3, going: false },
  ],
  receiver: { name: "Exemplo da Silva", keyType: "aleatoria", key: "123e4567-e12b-12d1-a456-426655440000", city: "Sao Paulo", amountCents: 2500 },
  autoApprove: false,
  teamSize: 5,
  lastDraw: null,
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
  await db.exec(SCHEMA);
  await db.exec(SCHEMA); // tem que aguentar rodar duas vezes
});

describe("schema.sql", () => {
  it("o ADM cria a própria pelada e só ele a vê", async () => {
    await as("authenticated", A);
    const [p] = await rows<{ id: string; share_token: string; owner: string }>(
      "insert into public.peladas (state) values ($1) returning id, share_token, owner",
      [JSON.stringify(state)],
    );
    expect(p.owner).toBe(A);
    peladaId = p.id;
    token = p.share_token;
    expect(await rows("select id from public.peladas")).toHaveLength(1);

    await as("authenticated", B);
    expect(await rows("select id from public.peladas")).toHaveLength(0);
    expect(await rows("update public.peladas set state = '{}' where id = $1 returning id", [peladaId])).toHaveLength(0);

    await as("anon");
    expect(await fails("select id from public.peladas")).toMatch(/permission denied/);
  });

  it("cada conta tem uma pelada só", async () => {
    await as("authenticated", A);
    expect(await fails("insert into public.peladas (state) values ('{}')")).toMatch(/duplicate key|unique/);
  });

  it("a turma vê quem vai e o PIX, sem os níveis", async () => {
    await as("anon");
    const [{ pub }] = await rows<{ pub: { players: Record<string, unknown>[]; receiver: { key: string } } }>(
      "select public.pelada_publica($1) as pub",
      [token],
    );
    expect(pub.players.map((p) => p.name)).toEqual(["Biel", "Rafa"]);
    expect(pub.players.every((p) => !("level" in p))).toBe(true);
    expect(pub.players[0].status).toBe("pending");
    expect(pub.receiver.key).toBe(state.receiver.key);

    const [{ none }] = await rows<{ none: unknown }>("select public.pelada_publica(gen_random_uuid()) as none");
    expect(none).toBeNull();
  });

  it("com o link dá para subir comprovante; sem o link, não", async () => {
    await as("anon");
    expect(
      await fails("insert into storage.objects (bucket_id, name) values ('comprovantes', $1)", [`${token}/p1-abc.png`]),
    ).toBeNull();
    expect(
      await fails("insert into storage.objects (bucket_id, name) values ('comprovantes', $1)", [
        "00000000-0000-4000-8000-000000000000/p1-x.png",
      ]),
    ).toMatch(/row-level security/);
    // e a turma não consegue listar os comprovantes
    expect(await rows("select name from storage.objects")).toHaveLength(0);
  });

  it("o comprovante enviado entra em análise", async () => {
    await as("anon");
    const [{ s }] = await rows<{ s: string }>("select public.enviar_comprovante($1, 'p1', $2, 'foto.png', 'image/png') as s", [
      token,
      `${token}/p1-abc.png`,
    ]);
    expect(s).toBe("review");

    const [{ pub }] = await rows<{ pub: { players: { name: string; status: string }[] } }>(
      "select public.pelada_publica($1) as pub",
      [token],
    );
    expect(pub.players.find((p) => p.name === "Rafa")?.status).toBe("review");
  });

  it("recusa caminho de outro jogador, arquivo inexistente e quem não vai", async () => {
    await as("anon");
    expect(await fails("select public.enviar_comprovante($1, 'p2', $2, 'x', 'image/png')", [token, `${token}/p1-abc.png`])).toMatch(
      /caminho/,
    );
    expect(await fails("select public.enviar_comprovante($1, 'p2', $2, 'x', 'image/png')", [token, `${token}/p2-nada.png`])).toMatch(
      /arquivo/,
    );
    expect(await fails("select public.enviar_comprovante($1, 'p3', $2, 'x', 'image/png')", [token, `${token}/p3-x.png`])).toMatch(
      /fora da lista/,
    );
    expect(await fails("select public.enviar_comprovante(gen_random_uuid(), 'p1', 'x', 'x', 'x')")).toMatch(/não encontrada/);
  });

  it("só o dono vê e apaga os comprovantes e os pagamentos", async () => {
    await as("authenticated", B);
    expect(await rows("select name from storage.objects")).toHaveLength(0);
    expect(await rows("select player_id from public.pagamentos")).toHaveLength(0);
    expect(await rows("delete from storage.objects returning name")).toHaveLength(0);

    await as("authenticated", A);
    expect(await rows("select name from storage.objects")).toHaveLength(1);
    const pays = await rows<{ player_id: string; status: string; sent_at: string }>("select * from public.pagamentos");
    expect(pays).toHaveLength(1);
    expect(pays[0].status).toBe("review");
    expect(Number(pays[0].sent_at)).toBeGreaterThan(1.7e12);
  });

  it("com aprovação automática o comprovante já entra como pago", async () => {
    await as("authenticated", A);
    await db.query("update public.peladas set state = jsonb_set(state, '{autoApprove}', 'true') where id = $1", [peladaId]);
    await as("anon");
    await db.query("insert into storage.objects (bucket_id, name) values ('comprovantes', $1)", [`${token}/p2-def.pdf`]);
    const [{ s }] = await rows<{ s: string }>("select public.enviar_comprovante($1, 'p2', $2, 'c.pdf', 'application/pdf') as s", [
      token,
      `${token}/p2-def.pdf`,
    ]);
    expect(s).toBe("paid");
    // quem já pagou não volta para análise com um envio novo
    await db.query("insert into storage.objects (bucket_id, name) values ('comprovantes', $1)", [`${token}/p2-ghi.pdf`]);
    await as("authenticated", A);
    await db.query("update public.peladas set state = jsonb_set(state, '{autoApprove}', 'false') where id = $1", [peladaId]);
    await as("anon");
    const [{ again }] = await rows<{ again: string }>("select public.enviar_comprovante($1, 'p2', $2, 'c.pdf', 'application/pdf') as again", [
      token,
      `${token}/p2-ghi.pdf`,
    ]);
    expect(again).toBe("paid");
  });

  it("a turma não usa as funções só do ADM", async () => {
    await as("anon");
    expect(await fails("select public.token_do_dono($1)", [token])).toMatch(/permission denied/);
    expect(await fails("select public.token_existe($1)", [token])).toBeNull();
    await as("authenticated", A);
    const [{ mine }] = await rows<{ mine: boolean }>("select public.token_do_dono($1) as mine", [token]);
    expect(mine).toBe(true);
  });

  it("o bucket aceita só fotos e PDF, sem SVG", async () => {
    await as("postgres");
    const [{ types }] = await rows<{ types: string[] }>("select allowed_mime_types as types from storage.buckets where id = 'comprovantes'");
    expect(types).toContain("image/jpeg");
    expect(types).toContain("application/pdf");
    expect(types).not.toContain("image/*");
    expect(types.some((t) => t.includes("svg"))).toBe(false);
  });

  it("o ADM escreve os pagamentos direto, e o outro ADM não", async () => {
    await as("authenticated", A);
    expect(
      await fails("insert into public.pagamentos (pelada_id, player_id, status, method, paid_at) values ($1, 'p1', 'paid', 'dinheiro', 1)", [
        peladaId,
      ]),
    ).toMatch(/duplicate key/);
    expect(await rows("update public.pagamentos set status = 'paid' where player_id = 'p1' returning status")).toHaveLength(1);

    await as("authenticated", B);
    expect(
      await fails("insert into public.pagamentos (pelada_id, player_id, status) values ($1, 'p9', 'paid')", [peladaId]),
    ).toMatch(/row-level security/);
    await as("postgres");
  });
});
