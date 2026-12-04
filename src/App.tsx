import { useCallback, useEffect, useRef, useState } from "react";
import { InstallButton } from "./components/InstallButton";
import { Wordmark } from "./components/Wordmark";
import { cloud, useSession } from "./lib/cloud";
import type { ProofStore } from "./lib/proofs";
import { useAppState, type CloudLink } from "./lib/store";
import type { AppState } from "./lib/types";
import { Account } from "./screens/Account";
import { Draw } from "./screens/Draw";
import { PayPage } from "./screens/PayPage";
import { Payments } from "./screens/Payments";
import { Roster } from "./screens/Roster";

const TABS = [
  { id: "elenco", label: "Elenco" },
  { id: "sorteio", label: "Sorteio" },
  { id: "pagamentos", label: "Pagamentos" },
] as const;

type TabId = (typeof TABS)[number]["id"] | "conta";

function readTab(): TabId {
  const h = window.location.hash.replace("#", "");
  if (h === "conta" && cloud) return "conta";
  return (TABS.find((t) => t.id === h)?.id ?? "elenco") as TabId;
}

const payToken = (hash: string) => /^#pagar\/([0-9a-f-]{36})/i.exec(hash)?.[1] ?? null;

export interface Toast {
  message: string;
  undo?: AppState;
}

export interface ScreenProps {
  state: AppState;
  update: (fn: (s: AppState) => AppState) => void;
  notify: (t: Toast) => void;
  proofs: ProofStore;
  /** a pelada na nuvem, quando há conta */
  link: CloudLink | null;
}

/** O link da turma abre a página de pagamento; o resto é o app do ADM. */
export function App() {
  const [token, setToken] = useState(() => payToken(window.location.hash));
  useEffect(() => {
    const onHash = () => setToken(payToken(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return token ? <PayPage token={token} /> : <AdminApp />;
}

function AdminApp() {
  const session = useSession();
  const [tab, setTab] = useState<TabId>(readTab);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const heading = useRef<HTMLDivElement>(null);
  const shownTab = useRef(tab);
  const names = useRef<Map<string, string>>(new Map());

  const notify = useCallback((t: Toast) => {
    window.clearTimeout(timer.current);
    setToast(t);
    timer.current = window.setTimeout(() => setToast(null), t.undo ? 8000 : 4000);
  }, []);

  const onIncoming = useCallback(
    (ids: string[]) => {
      const who = ids.map((id) => names.current.get(id)).filter(Boolean);
      if (!who.length) return;
      notify({ message: who.length === 1 ? `Chegou o comprovante de ${who[0]}.` : `Chegaram ${who.length} comprovantes.` });
    },
    [notify],
  );

  const userId = session === undefined ? undefined : (session?.user.id ?? null);
  const { state, update, replace, error, phase, link, proofs, notice, clearNotice, retry } = useAppState(userId, onIncoming);

  useEffect(() => {
    names.current = new Map(state.players.map((p) => [p.id, p.name]));
  }, [state.players]);

  useEffect(() => {
    const onHash = () => setTab(readTab());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // leva o foco ao título da tela nova, para teclado e leitor de tela;
  // só quando a aba muda de fato, não ao abrir o app
  useEffect(() => {
    if (shownTab.current === tab) return;
    shownTab.current = tab;
    heading.current?.querySelector<HTMLElement>("h1")?.focus();
  }, [tab]);

  useEffect(() => {
    if (!notice) return;
    notify({ message: notice });
    clearNotice();
  }, [notice, notify, clearNotice]);

  // comprovantes órfãos saem do disco (ou da nuvem) quando já não há como desfazer
  useEffect(() => {
    if (toast?.undo || (phase !== "local" && phase !== "online")) return;
    const keep = new Set(Object.values(state.payments).flatMap((p) => (p.proofId ? [p.proofId] : [])));
    proofs.prune(keep).catch(() => {});
  }, [state.payments, toast, phase, proofs]);

  const undo = () => {
    if (toast?.undo) replace(toast.undo);
    window.clearTimeout(timer.current);
    setToast(null);
  };

  const going = state.players.filter((p) => p.going).length;
  const paid = state.players.filter((p) => p.going && state.payments[p.id]?.status === "paid").length;
  const props: ScreenProps = { state, update, notify, proofs, link };
  const ready = phase === "local" || phase === "online";

  return (
    <>
      <a className="skip" href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className="bar">
        <div className="container bar__inner">
          <Wordmark href="#elenco" label="Botafut, ir para o elenco" />
          <nav className="tabs" aria-label="Telas">
            {TABS.map((t) => (
              <a key={t.id} className="tab" href={`#${t.id}`} aria-current={tab === t.id ? "page" : undefined}>
                {t.label}
                {ready && t.id === "sorteio" && going > 0 && <span className="tab__count num">{going}</span>}
                {ready && t.id === "pagamentos" && going > 0 && (
                  <span className="tab__count num">
                    {paid}/{going}
                  </span>
                )}
              </a>
            ))}
          </nav>
          <div className="bar__end">
            <InstallButton notify={notify} />
            {cloud && (
              <a className="bar__account" href="#conta" aria-current={tab === "conta" ? "page" : undefined}>
                {session ? (
                  <>
                    <span className={phase === "online" ? "bar__dot bar__dot--on" : "bar__dot"} aria-hidden="true" />
                    Conta
                    <span className="visually-hidden">{phase === "online" ? ", na nuvem" : ""}</span>
                  </>
                ) : (
                  "Entrar"
                )}
              </a>
            )}
          </div>
        </div>
      </header>

      {error && (
        <div className="container">
          <p className="banner" role="alert">
            {error}
          </p>
        </div>
      )}

      <main id="conteudo" className="container screen" ref={heading}>
        {tab === "conta" && <Account session={session} phase={phase} />}
        {tab !== "conta" && phase === "loading" && (
          <div className="screen__head">
            <div>
              <h1 tabIndex={-1}>Abrindo a pelada</h1>
              <p className="lead">Buscando o elenco e os pagamentos na sua conta.</p>
              <div className="skeleton skeleton--short" aria-hidden="true" />
            </div>
          </div>
        )}
        {tab !== "conta" && phase === "failed" && (
          <div className="empty">
            <h1 tabIndex={-1} className="empty__title">
              A conta não abriu.
            </h1>
            <p>Confira a internet e tente de novo. Se preferir, saia da conta para usar o que está guardado neste aparelho.</p>
            <div className="account__actions">
              <button type="button" className="btn btn--primary" onClick={retry}>
                Tentar de novo
              </button>
              <button type="button" className="btn" onClick={() => cloud?.auth.signOut()}>
                Sair da conta
              </button>
            </div>
          </div>
        )}
        {ready && tab === "elenco" && <Roster {...props} />}
        {ready && tab === "sorteio" && <Draw {...props} />}
        {ready && tab === "pagamentos" && <Payments {...props} />}
      </main>

      <div className="toast-region" role="status" aria-live="polite">
        {toast && (
          <div className="toast">
            <span>{toast.message}</span>
            {toast.undo && (
              <button type="button" className="btn btn--small btn--on-ink" onClick={undo}>
                Desfazer
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
