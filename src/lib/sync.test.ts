import { describe, expect, it } from "vitest";
import { initialState } from "./store";
import { diffPayments, mergeRemote, paymentToRow, rowToPayment } from "./sync";
import type { AppState, Payment } from "./types";

const paid: Payment = { status: "paid", paidAt: 1, method: "dinheiro" };
const review: Payment = { status: "review", proofId: "t/p1-a.png", proofName: "a.png", proofType: "image/png", sentAt: 2, method: "pix" };

const st = (patch: Partial<AppState>): AppState => ({ ...initialState, ...patch });

describe("diffPayments", () => {
  it("grava o que mudou e apaga o que saiu", () => {
    const d = diffPayments({ a: paid, b: review }, { a: paid, c: review });
    expect(d.upsert).toEqual([["c", review]]);
    expect(d.remove).toEqual(["b"]);
  });
  it("não grava nada quando está igual", () => {
    expect(diffPayments({ a: paid }, { a: { ...paid } })).toEqual({ upsert: [], remove: [] });
  });
});

describe("mergeRemote", () => {
  it("traz o comprovante novo que chegou do servidor", () => {
    const local = st({ payments: {} });
    const remote = st({ payments: { p1: review } });
    expect(mergeRemote(local, local, remote).payments).toEqual({ p1: review });
  });

  it("não atropela o que a pessoa mudou aqui e ainda não foi gravado", () => {
    const synced = st({ payments: { p1: review } });
    const local = st({ payments: { p1: { ...review, status: "paid", paidAt: 9 } } });
    const remote = st({ payments: { p1: review, p2: paid } });
    const out = mergeRemote(local, synced, remote);
    expect(out.payments.p1.status).toBe("paid");
    expect(out.payments.p2).toEqual(paid);
  });

  it("um pagamento desfeito aqui continua desfeito", () => {
    const synced = st({ payments: { p1: paid } });
    const local = st({ payments: {} });
    expect(mergeRemote(local, synced, synced).payments).toEqual({});
  });

  it("o elenco segue o servidor, menos quando há mudança local pendente", () => {
    const synced = st({ teamSize: 5 });
    expect(mergeRemote(synced, synced, st({ teamSize: 6 })).teamSize).toBe(6);
    expect(mergeRemote(st({ teamSize: 4 }), synced, st({ teamSize: 6 })).teamSize).toBe(4);
  });
});

describe("linhas da tabela", () => {
  it("vai e volta sem perder nada", () => {
    const row = paymentToRow("x", "p1", review);
    expect(rowToPayment(row)).toEqual(review);
    // o Postgres devolve bigint como texto
    expect(rowToPayment({ ...paymentToRow("x", "p1", paid), paid_at: "1" })).toEqual(paid);
  });
});
