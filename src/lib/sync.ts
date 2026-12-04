// Regras puras da sincronização com a nuvem: o que mudou, como juntar o que chegou do servidor.
import type { AppState, Payment } from "./types";

export type Doc = Omit<AppState, "payments">;

export const docOf = (s: AppState): Doc => {
  const { payments: _payments, ...doc } = s;
  return doc;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const sameDoc = (a: AppState, b: AppState) => same(docOf(a), docOf(b));

/** Pagamentos que precisam ser gravados ou apagados para o servidor ficar igual a `next`. */
export function diffPayments(prev: Record<string, Payment>, next: Record<string, Payment>) {
  const upsert: [string, Payment][] = [];
  const remove: string[] = [];
  for (const [id, pay] of Object.entries(next)) if (!same(prev[id], pay)) upsert.push([id, pay]);
  for (const id of Object.keys(prev)) if (!(id in next)) remove.push(id);
  return { upsert, remove };
}

/**
 * Junta o que veio do servidor com o que está na tela.
 * O que a pessoa mudou aqui e ainda não foi gravado (local ≠ synced) fica; o resto vem do servidor.
 */
export function mergeRemote(local: AppState, synced: AppState, remote: AppState): AppState {
  const doc = sameDoc(local, synced) ? docOf(remote) : docOf(local);
  const payments: Record<string, Payment> = {};
  const ids = new Set([...Object.keys(local.payments), ...Object.keys(synced.payments), ...Object.keys(remote.payments)]);
  for (const id of ids) {
    const pending = !same(local.payments[id], synced.payments[id]);
    const pick = pending ? local.payments[id] : remote.payments[id];
    if (pick) payments[id] = pick;
  }
  return { ...doc, payments };
}

export function setPayment(s: AppState, id: string, pay: Payment | null): AppState {
  const payments = { ...s.payments };
  if (pay) payments[id] = pay;
  else delete payments[id];
  return { ...s, payments };
}

// Linha da tabela pagamentos ↔ Payment do app

export interface PaymentRow {
  pelada_id: string;
  player_id: string;
  status: Payment["status"];
  proof_path: string | null;
  proof_name: string | null;
  proof_type: string | null;
  sent_at: number | string | null;
  paid_at: number | string | null;
  method: Payment["method"] | null;
}

const num = (v: number | string | null | undefined) => (v === null || v === undefined ? undefined : Number(v));

export function rowToPayment(r: PaymentRow): Payment {
  const p: Payment = { status: r.status };
  if (r.proof_path) p.proofId = r.proof_path;
  if (r.proof_name) p.proofName = r.proof_name;
  if (r.proof_type) p.proofType = r.proof_type;
  if (r.sent_at !== null && r.sent_at !== undefined) p.sentAt = num(r.sent_at);
  if (r.paid_at !== null && r.paid_at !== undefined) p.paidAt = num(r.paid_at);
  if (r.method) p.method = r.method;
  return p;
}

export function paymentToRow(peladaId: string, playerId: string, p: Payment): PaymentRow {
  return {
    pelada_id: peladaId,
    player_id: playerId,
    status: p.status,
    proof_path: p.proofId ?? null,
    proof_name: p.proofName ?? null,
    proof_type: p.proofType ?? null,
    sent_at: p.sentAt ?? null,
    paid_at: p.paidAt ?? null,
    method: p.method ?? null,
  };
}
