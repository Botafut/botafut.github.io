import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cloud,
  cloudMessage,
  cloudProofs,
  createOwnPelada,
  fetchOwnPelada,
  saveDoc,
  watchPelada,
  writePayments,
  type CloudPelada,
} from "./cloud";
import { getProof, localProofs, type ProofStore } from "./proofs";
import { diffPayments, docOf, mergeRemote, sameDoc, setPayment } from "./sync";
import type { AppState, Payment } from "./types";

export { newId } from "./ids";

// Sem conta, tudo fica neste aparelho (localStorage + IndexedDB).
// Com conta, o estado vem do Supabase e cada mudança vai para lá; o que a turma manda pelo link chega sozinho.

const KEY = "botafut:v1";

export const initialState: AppState = {
  version: 1,
  players: [],
  payments: {},
  receiver: { name: "", keyType: "aleatoria", key: "", city: "", amountCents: 0 },
  autoApprove: false,
  teamSize: 5,
  teamCount: 2,
  benched: [],
  lastDraw: null,
};

function normalize(parsed: Partial<AppState>): AppState {
  return {
    ...initialState,
    ...parsed,
    receiver: { ...initialState.receiver, ...parsed.receiver },
    payments: parsed.payments ?? {},
    players: parsed.players ?? [],
    teamCount: Number.isInteger(parsed.teamCount) && (parsed.teamCount as number) >= 2 ? (parsed.teamCount as number) : 2,
    benched: Array.isArray(parsed.benched) ? parsed.benched.filter((id) => typeof id === "string") : [],
  };
}

export function loadState(): { state: AppState; error: string | null } {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { state: initialState, error: null };
    return { state: normalize(JSON.parse(raw) as Partial<AppState>), error: null };
  } catch {
    return {
      state: initialState,
      error: "Não deu para ler os dados salvos. O app abriu vazio; nada foi apagado do disco.",
    };
  }
}

/** local: só neste aparelho · loading: abrindo a conta · online: na nuvem · failed: a conta não abriu */
export type Phase = "local" | "loading" | "online" | "failed";

export interface CloudLink {
  id: string;
  token: string;
}

/** Leva os comprovantes deste aparelho para a nuvem, na primeira vez que a conta abre. */
async function migratePayments(token: string, payments: Record<string, Payment>): Promise<Record<string, Payment>> {
  const store = cloudProofs(token);
  const out: Record<string, Payment> = {};
  for (const [playerId, pay] of Object.entries(payments)) {
    if (!pay.proofId) {
      out[playerId] = pay;
      continue;
    }
    const local = await getProof(pay.proofId).catch(() => undefined);
    if (!local) {
      const { proofId: _id, proofName: _n, proofType: _t, ...rest } = pay;
      out[playerId] = rest.status === "review" ? { status: "pending" } : rest;
      continue;
    }
    const file = new File([local.blob], local.name, { type: local.type });
    out[playerId] = { ...pay, proofId: await store.save(playerId, file) };
  }
  return out;
}

/**
 * @param userId undefined enquanto confere a sessão, null sem conta, o id do ADM com conta.
 * @param onIncoming avisado quando chega comprovante da turma.
 */
export function useAppState(userId: string | null | undefined, onIncoming?: (playerIds: string[]) => void) {
  const [local] = useState(loadState);
  const [state, setState] = useState<AppState>(local.state);
  const [error, setError] = useState<string | null>(local.error);
  const [phase, setPhase] = useState<Phase>(userId === null ? "local" : "loading");
  const [link, setLink] = useState<CloudLink | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const synced = useRef<AppState | null>(null); // o que o servidor tem
  const wasCloud = useRef(false);
  const latest = useRef(state);
  const linkRef = useRef<CloudLink | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const incoming = useRef(onIncoming);
  useEffect(() => {
    latest.current = state;
    linkRef.current = link;
    incoming.current = onIncoming;
  });

  // Sem conta: guarda neste aparelho. Não sobrescreve um arquivo que não conseguimos ler.
  useEffect(() => {
    if (phase !== "local") return;
    if (local.error && state === local.state) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      setError(null);
    } catch {
      setError("Não deu para salvar neste aparelho. O espaço do app pode estar cheio.");
    }
  }, [state, phase, local]);

  // Entrou, saiu ou trocou de conta.
  useEffect(() => {
    if (userId === undefined) return;
    if (userId === null || !cloud) {
      synced.current = null;
      setLink(null);
      // saiu da conta: volta para o que está guardado neste aparelho
      if (wasCloud.current) setState(loadState().state);
      wasCloud.current = false;
      setPhase("local");
      return;
    }
    let alive = true;
    wasCloud.current = true;
    setPhase("loading");
    (async () => {
      let pelada: CloudPelada | null = await fetchOwnPelada();
      let moved = false;
      if (!pelada) {
        const here = loadState().state;
        const made = await createOwnPelada(docOf(here));
        pelada = made.pelada;
        if (made.created && Object.keys(here.payments).length) {
          const payments = await migratePayments(pelada.token, here.payments);
          await writePayments(pelada.id, Object.entries(payments), []);
          pelada = { ...pelada, payments };
        }
        moved = made.created && here.players.length > 0;
      }
      if (!alive) return;
      const s = { ...normalize(pelada.doc), payments: pelada.payments };
      synced.current = s;
      setLink({ id: pelada.id, token: pelada.token });
      setState(s);
      setError(null);
      setPhase("online");
      if (moved) setNotice("O elenco e os pagamentos deste aparelho foram para a sua conta.");
    })().catch((e) => {
      if (!alive) return;
      setError(cloudMessage(e));
      setPhase("failed");
    });
    return () => {
      alive = false;
    };
  }, [userId, attempt]);

  // Grava na nuvem, uma escrita por vez, sempre comparando com o que o servidor já tem.
  const push = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const l = linkRef.current;
      const before = synced.current;
      const now = latest.current;
      if (!l || !before) return;
      const { upsert, remove } = diffPayments(before.payments, now.payments);
      const docChanged = !sameDoc(before, now);
      if (!upsert.length && !remove.length && !docChanged) return;
      try {
        if (upsert.length || remove.length) await writePayments(l.id, upsert, remove);
        if (docChanged) await saveDoc(l.id, docOf(now));
        synced.current = { ...docOf(now), payments: now.payments };
        setError(null);
      } catch (e) {
        setError(`${cloudMessage(e)} A mudança fica guardada aqui e o app tenta de novo.`);
        window.setTimeout(push, 5000);
      }
    });
  }, []);

  useEffect(() => {
    if (phase !== "online") return;
    const t = window.setTimeout(push, 300);
    return () => window.clearTimeout(t);
  }, [state, phase, push]);

  // Recebe o que mudou em outro lugar.
  useEffect(() => {
    if (phase !== "online" || !link) return;
    const take = (remote: AppState) => {
      const before = synced.current;
      if (!before) return;
      const arrived = Object.entries(remote.payments)
        .filter(([id, p]) => p.status !== "pending" && p.sentAt && before.payments[id]?.proofId !== p.proofId)
        .map(([id]) => id);
      synced.current = remote;
      setState((s) => mergeRemote(s, before, remote));
      if (arrived.length) incoming.current?.(arrived);
    };
    const stop = watchPelada(link.id, {
      payment: (id, pay) => synced.current && take(setPayment(synced.current, id, pay)),
      doc: (doc) => synced.current && take({ ...normalize(doc), payments: synced.current.payments }),
    });
    // Ao voltar para o app, confere tudo de novo (cobre o que o tempo real perdeu).
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      fetchOwnPelada()
        .then((p) => p && p.id === link.id && take({ ...normalize(p.doc), payments: p.payments }))
        .catch(() => {});
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stop();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [phase, link]);

  const update = useCallback((fn: (s: AppState) => AppState) => setState(fn), []);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const clearNotice = useCallback(() => setNotice(null), []);
  const proofs: ProofStore = useMemo(() => (link ? cloudProofs(link.token) : localProofs), [link]);

  return { state, update, replace: setState, error, phase, link, proofs, notice, clearNotice, retry };
}
