-- BotaFut, fase 2: banco e comprovantes no Supabase.
-- Cole este arquivo inteiro no SQL Editor do projeto e clique em Run.
-- Pode rodar de novo sem medo: ele só cria o que falta e atualiza as regras.
--
-- Quem é quem:
--   * o ADM entra com e-mail e senha (papel "authenticated") e só enxerga a própria pelada;
--   * a turma não tem conta (papel "anon"): com o link secreto da pelada, vê a lista de quem vai,
--     o PIX de quem recebe e anexa o comprovante no próprio nome. Nunca vê os níveis.

-- 1. Tabelas -----------------------------------------------------------------

create table if not exists public.peladas (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  share_token uuid not null unique default gen_random_uuid(),
  -- elenco, quem recebe, tamanho dos times, último sorteio (o mesmo formato do app, sem os pagamentos)
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.pagamentos (
  pelada_id uuid not null references public.peladas (id) on delete cascade,
  player_id text not null,
  status text not null check (status in ('pending', 'review', 'paid')),
  proof_path text,
  proof_name text,
  proof_type text,
  sent_at bigint,   -- milissegundos desde 1970, como o Date.now() do app
  paid_at bigint,
  method text check (method in ('pix', 'dinheiro')),
  primary key (pelada_id, player_id)
);

-- 2. Regras de acesso (RLS) ---------------------------------------------------

alter table public.peladas enable row level security;
alter table public.pagamentos enable row level security;

revoke all on public.peladas, public.pagamentos from anon;
grant select, insert, update, delete on public.peladas, public.pagamentos to authenticated;

drop policy if exists "dono lê a pelada" on public.peladas;
drop policy if exists "dono cria a pelada" on public.peladas;
drop policy if exists "dono altera a pelada" on public.peladas;
drop policy if exists "dono apaga a pelada" on public.peladas;
create policy "dono lê a pelada" on public.peladas for select to authenticated
  using (owner = (select auth.uid()));
create policy "dono cria a pelada" on public.peladas for insert to authenticated
  with check (owner = (select auth.uid()));
create policy "dono altera a pelada" on public.peladas for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "dono apaga a pelada" on public.peladas for delete to authenticated
  using (owner = (select auth.uid()));

drop policy if exists "dono mexe nos pagamentos" on public.pagamentos;
create policy "dono mexe nos pagamentos" on public.pagamentos for all to authenticated
  using (exists (select 1 from public.peladas p where p.id = pelada_id and p.owner = (select auth.uid())))
  with check (exists (select 1 from public.peladas p where p.id = pelada_id and p.owner = (select auth.uid())));

-- 3. O que a turma pode fazer com o link --------------------------------------

-- Lista de quem vai, com a situação de cada um, e o PIX de quem recebe. Sem níveis.
create or replace function public.pelada_publica(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'receiver', p.state -> 'receiver',
    'players', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', pl ->> 'id', 'name', pl ->> 'name', 'status', coalesce(g.status, 'pending'))
        order by lower(pl ->> 'name')
      )
      from jsonb_array_elements(coalesce(p.state -> 'players', '[]'::jsonb)) pl
      left join public.pagamentos g on g.pelada_id = p.id and g.player_id = pl ->> 'id'
      where coalesce((pl ->> 'going')::boolean, false)
    ), '[]'::jsonb)
  )
  from public.peladas p
  where p.share_token = p_token;
$$;

-- Registra o comprovante que a pessoa acabou de subir para o Storage.
-- Devolve 'review' (vai para a conferência) ou 'paid' (aprovação automática ligada).
create or replace function public.enviar_comprovante(
  p_token uuid,
  p_player text,
  p_path text,
  p_name text,
  p_type text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_state jsonb;
  v_status text;
  v_now bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  select id, state into v_id, v_state from public.peladas where share_token = p_token;
  if v_id is null then
    raise exception 'pelada não encontrada' using errcode = 'P0002';
  end if;

  if not exists (
    select 1 from jsonb_array_elements(coalesce(v_state -> 'players', '[]'::jsonb)) pl
    where pl ->> 'id' = p_player and coalesce((pl ->> 'going')::boolean, false)
  ) then
    raise exception 'jogador fora da lista desta pelada' using errcode = 'P0001';
  end if;

  if not starts_with(p_path, p_token::text || '/' || p_player || '-') then
    raise exception 'caminho de arquivo inválido' using errcode = 'P0001';
  end if;

  if not exists (select 1 from storage.objects where bucket_id = 'comprovantes' and name = p_path) then
    raise exception 'arquivo não encontrado' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.pagamentos where pelada_id = v_id and player_id = p_player and status = 'paid') then
    return 'paid';
  end if;

  v_status := case when coalesce((v_state ->> 'autoApprove')::boolean, false) then 'paid' else 'review' end;

  insert into public.pagamentos as g (pelada_id, player_id, status, proof_path, proof_name, proof_type, sent_at, paid_at, method)
  values (v_id, p_player, v_status, p_path, left(p_name, 200), left(p_type, 100), v_now,
          case when v_status = 'paid' then v_now end, 'pix')
  on conflict (pelada_id, player_id) do update
    set status = excluded.status,
        proof_path = excluded.proof_path,
        proof_name = excluded.proof_name,
        proof_type = excluded.proof_type,
        sent_at = excluded.sent_at,
        paid_at = excluded.paid_at,
        method = excluded.method;

  update public.peladas set updated_at = now() where id = v_id;
  return v_status;
end;
$$;

revoke execute on function public.pelada_publica(uuid) from public;
revoke execute on function public.enviar_comprovante(uuid, text, text, text, text) from public;
grant execute on function public.pelada_publica(uuid) to anon, authenticated;
grant execute on function public.enviar_comprovante(uuid, text, text, text, text) to anon, authenticated;

-- Usadas pelas regras do Storage abaixo.
create or replace function public.token_existe(p_token text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.peladas where share_token::text = p_token);
$$;

create or replace function public.token_do_dono(p_token text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.peladas where share_token::text = p_token and owner = auth.uid());
$$;

-- Tudo explícito: o projeto foi criado com "Grant API access to new tables automatically" desligado,
-- mas o Supabase ainda libera funções novas para todos. token_do_dono é só de quem tem conta.
grant usage on schema public to anon, authenticated;
revoke execute on function public.token_existe(text) from public;
revoke execute on function public.token_do_dono(text) from public, anon;
grant execute on function public.token_existe(text) to anon, authenticated;
grant execute on function public.token_do_dono(text) to authenticated;

-- 4. Comprovantes (Storage) ----------------------------------------------------
-- Cada arquivo fica em comprovantes/<link secreto>/<jogador>-<id>.<ext>.
-- Qualquer um com o link pode subir; só o dono da pelada vê e apaga.
-- Só fotos e PDF, com a lista fechada: SVG fica de fora porque pode levar código.
-- (A mesma lista está em PROOF_UPLOAD_TYPES, em src/lib/proofs.ts.)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 15728640, array[
  'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif',
  'image/heic', 'image/heif', 'image/avif', 'application/pdf'
])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "turma sobe comprovante" on storage.objects;
drop policy if exists "dono vê comprovantes" on storage.objects;
drop policy if exists "dono apaga comprovantes" on storage.objects;
create policy "turma sobe comprovante" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'comprovantes' and public.token_existe((storage.foldername(name))[1]));
create policy "dono vê comprovantes" on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and public.token_do_dono((storage.foldername(name))[1]));
create policy "dono apaga comprovantes" on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and public.token_do_dono((storage.foldername(name))[1]));

-- 5. Tempo real: o app do ADM recebe o comprovante assim que chega -------------

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pagamentos') then
    alter publication supabase_realtime add table public.pagamentos;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'peladas') then
    alter publication supabase_realtime add table public.peladas;
  end if;
end;
$$;
