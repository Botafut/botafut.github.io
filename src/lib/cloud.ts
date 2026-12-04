// Fala com o Supabase: conta do ADM, a pelada dele, os pagamentos e os comprovantes,
// e as duas funções públicas que a turma usa pelo link.
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { SITE_URL, SUPABASE_KEY, SUPABASE_URL } from "./cloud-config";
import { newId } from "./ids";
import type { OpenedProof, ProofStore } from "./proofs";
import { paymentToRow, rowToPayment, type Doc, type PaymentRow } from "./sync";
import type { Payment, PayStatus, Receiver } from "./types";

const BUCKET = "comprovantes";

export const cloud: SupabaseClient | null =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit", storageKey: "botafut-conta" },
      })
    : null;

function need(): SupabaseClient {
  if (!cloud) throw new Error("nuvem desligada");
  return cloud;
}

// Conta ----------------------------------------------------------------------

/** undefined enquanto ainda está conferindo se há alguém conectado. */
export function useSession(): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>(cloud ? undefined : null);
  useEffect(() => {
    if (!cloud) return;
    let alive = true;
    cloud.auth.getSession().then(({ data }) => alive && setSession(data.session));
    const { data } = cloud.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);
  return session;
}

/** Endereço do app para onde o link de confirmação do e-mail leva. */
export function appUrl(): string {
  if (location.protocol.startsWith("http")) return location.origin + location.pathname;
  return SITE_URL;
}

/** Traduz os erros do Supabase para algo que dá para agir. */
export function cloudMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : String(e);
  const m = raw.toLowerCase();
  if (m.includes("invalid login credentials")) return "E-mail ou senha não conferem.";
  if (m.includes("email not confirmed")) return "Falta confirmar o e-mail. Abra o link que mandamos e entre de novo.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Esse e-mail já tem conta. Use Entrar.";
  if (m.includes("password should be") || m.includes("at least 6")) return "A senha precisa de pelo menos 6 caracteres.";
  if (m.includes("unable to validate email") || m.includes("invalid email")) return "Esse e-mail não parece certo. Confira.";
  if (m.includes("rate limit") || m.includes("too many")) return "Muitas tentativas seguidas. Espere um minuto e tente de novo.";
  if (m.includes("failed to fetch") || m.includes("network") || m.includes("load failed")) return "Sem conexão com a internet. Confira e tente de novo.";
  if (m.includes("payload too large") || m.includes("maximum allowed size")) return "Arquivo grande demais. O limite é 15 MB.";
  if (m.includes("mime type") || m.includes("invalid_mime")) return "Mande uma foto, print ou PDF do comprovante.";
  return "Algo deu errado do lado do servidor. Tente de novo em instantes.";
}

// A pelada do ADM ---------------------------------------------------------------

export interface CloudPelada {
  id: string;
  token: string;
  doc: Doc;
  payments: Record<string, Payment>;
}

interface PeladaRow {
  id: string;
  share_token: string;
  state: Doc;
}

async function paymentsOf(id: string): Promise<Record<string, Payment>> {
  const { data, error } = await need().from("pagamentos").select("*").eq("pelada_id", id);
  if (error) throw error;
  const out: Record<string, Payment> = {};
  for (const r of (data ?? []) as PaymentRow[]) out[r.player_id] = rowToPayment(r);
  return out;
}

export async function fetchOwnPelada(): Promise<CloudPelada | null> {
  const { data, error } = await need().from("peladas").select("id, share_token, state").maybeSingle<PeladaRow>();
  if (error) throw error;
  if (!data) return null;
  return { id: data.id, token: data.share_token, doc: data.state, payments: await paymentsOf(data.id) };
}

/** Cria a pelada da conta. Se outro aparelho criou ao mesmo tempo, devolve a dele. */
export async function createOwnPelada(doc: Doc): Promise<{ pelada: CloudPelada; created: boolean }> {
  const { data, error } = await need().from("peladas").insert({ state: doc }).select("id, share_token, state").single<PeladaRow>();
  if (error) {
    if (error.code === "23505") {
      const existing = await fetchOwnPelada();
      if (existing) return { pelada: existing, created: false };
    }
    throw error;
  }
  return { pelada: { id: data.id, token: data.share_token, doc: data.state, payments: {} }, created: true };
}

export async function saveDoc(id: string, doc: Doc): Promise<void> {
  const { error } = await need().from("peladas").update({ state: doc, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

export async function writePayments(id: string, upsert: [string, Payment][], remove: string[]): Promise<void> {
  const c = need();
  if (upsert.length) {
    const { error } = await c.from("pagamentos").upsert(upsert.map(([pid, p]) => paymentToRow(id, pid, p)));
    if (error) throw error;
  }
  if (remove.length) {
    const { error } = await c.from("pagamentos").delete().eq("pelada_id", id).in("player_id", remove);
    if (error) throw error;
  }
}

/** Avisa quando um pagamento ou o elenco muda em outro lugar (comprovante da turma, outro aparelho). */
export function watchPelada(
  id: string,
  on: { payment: (playerId: string, pay: Payment | null) => void; doc: (doc: Doc) => void },
): () => void {
  const c = need();
  const channel = c
    .channel(`pelada-${id}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "pagamentos", filter: `pelada_id=eq.${id}` }, (msg) => {
      if (msg.eventType === "DELETE") {
        const old = msg.old as Partial<PaymentRow>;
        if (old.pelada_id === id && old.player_id) on.payment(old.player_id, null);
        return;
      }
      const row = msg.new as PaymentRow;
      if (row.pelada_id === id) on.payment(row.player_id, rowToPayment(row));
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "peladas", filter: `id=eq.${id}` }, (msg) => {
      const row = msg.new as PeladaRow;
      if (row.state) on.doc(row.state);
    })
    .subscribe();
  return () => {
    c.removeChannel(channel);
  };
}

// Comprovantes ---------------------------------------------------------------

const extOf = (file: File) => {
  const fromName = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1];
  if (fromName) return fromName.toLowerCase();
  if (file.type === "application/pdf") return "pdf";
  return file.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "").slice(0, 5) || "img";
};

async function upload(token: string, playerId: string, file: File): Promise<string> {
  const path = `${token}/${playerId}-${newId()}.${extOf(file)}`;
  const { error } = await need().storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

const PRUNE_EVERY_MS = 60_000;
const PRUNE_MIN_AGE_MS = 10 * 60_000;

export function cloudProofs(token: string): ProofStore {
  let lastPrune = 0;
  return {
    save: (playerId, file) => upload(token, playerId, file),
    async open(id, meta): Promise<OpenedProof | undefined> {
      const { data, error } = await need().storage.from(BUCKET).download(id);
      if (error) {
        if (/not found|404/i.test(error.message)) return undefined;
        throw error;
      }
      return { blob: data, name: meta.name ?? id.split("/").pop() ?? "comprovante", type: meta.type || data.type };
    },
    async prune(keep) {
      // Só de vez em quando, e só arquivos com mais de 10 minutos: um comprovante que alguém
      // acabou de subir pode ainda não ter chegado na lista de pagamentos.
      if (Date.now() - lastPrune < PRUNE_EVERY_MS) return;
      lastPrune = Date.now();
      const c = need();
      const { data, error } = await c.storage.from(BUCKET).list(token, { limit: 1000 });
      if (error || !data) return;
      const old = data.filter((f) => {
        const at = Date.parse(f.created_at ?? "");
        return Number.isFinite(at) && Date.now() - at > PRUNE_MIN_AGE_MS;
      });
      const gone = old.map((f) => `${token}/${f.name}`).filter((p) => !keep.has(p));
      if (gone.length) await c.storage.from(BUCKET).remove(gone);
    },
  };
}

// O que a turma usa pelo link ---------------------------------------------------

export interface PublicPelada {
  receiver: Receiver;
  players: { id: string; name: string; status: PayStatus }[];
}

export async function fetchPublic(token: string): Promise<PublicPelada | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const { data, error } = await need().rpc("pelada_publica", { p_token: token });
  if (error) throw error;
  return (data as PublicPelada | null) ?? null;
}

export async function sendProof(token: string, playerId: string, file: File): Promise<PayStatus> {
  const path = await upload(token, playerId, file);
  const { data, error } = await need().rpc("enviar_comprovante", {
    p_token: token,
    p_player: playerId,
    p_path: path,
    p_name: file.name,
    p_type: file.type,
  });
  if (error) throw error;
  return data as PayStatus;
}

/** O link da turma, ou null no app de PC enquanto o site ainda não tem endereço publicado. */
export const shareLink = (token: string): string | null => {
  const base = appUrl();
  return base ? `${base}#pagar/${token}` : null;
};
