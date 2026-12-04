import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { PixCard } from "../components/PixCard";
import { Wordmark } from "../components/Wordmark";
import { cloud, cloudMessage, fetchPublic, sendProof, type PublicPelada } from "../lib/cloud";
import { proofProblem } from "../lib/proofs";
import type { PayStatus } from "../lib/types";

// A página que a turma abre pelo link: vê o PIX, paga e anexa o comprovante no próprio nome.

type Load = { state: "loading" } | { state: "missing" } | { state: "error"; text: string } | { state: "ready"; data: PublicPelada };

export function PayPage({ token }: { token: string }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [sent, setSent] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!cloud) {
      setLoad({ state: "error", text: "Este aparelho não tem o endereço do servidor. Abra o link no navegador do celular." });
      return;
    }
    try {
      const data = await fetchPublic(token);
      setLoad(data ? { state: "ready", data } : { state: "missing" });
    } catch (e) {
      setLoad((l) => (l.state === "ready" ? l : { state: "error", text: cloudMessage(e) }));
    }
  }, [token]);

  useEffect(() => {
    refresh();
    const onShow = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onShow);
    const t = window.setInterval(onShow, 20_000);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.clearInterval(t);
    };
  }, [refresh]);

  const setStatus = (id: string, status: PayStatus) =>
    setLoad((l) =>
      l.state === "ready" ? { ...l, data: { ...l.data, players: l.data.players.map((p) => (p.id === id ? { ...p, status } : p)) } } : l,
    );

  const first = load.state === "ready" ? load.data.receiver.name.trim().split(/\s+/)[0] || "quem organiza" : "quem organiza";

  return (
    <>
      <header className="bar">
        <div className="container bar__inner">
          <Wordmark href={`#pagar/${token}`} label="Botafut, pagamento da pelada" />
        </div>
      </header>
      <main id="conteudo" className="container screen">
        <div className="screen__head">
          <div>
            <h1>Pagar a pelada</h1>
            <p className="lead">
              Pague o PIX e anexe o comprovante no seu nome. Quando {first} conferir, seu nome ganha o check verde.
            </p>
          </div>
        </div>

        {load.state === "loading" && <div className="skeleton" aria-label="Abrindo a pelada" />}

        {load.state === "missing" && (
          <div className="empty">
            <p className="empty__title">Este link não abre nenhuma pelada.</p>
            <p>Confira se ele chegou inteiro ou peça o link de novo para quem organiza.</p>
          </div>
        )}

        {load.state === "error" && (
          <div className="empty">
            <p className="empty__title">Não deu para abrir a pelada.</p>
            <p>{load.text}</p>
            <button type="button" className="btn" onClick={refresh}>
              Tentar de novo
            </button>
          </div>
        )}

        {load.state === "ready" && (
          <div className="split split--pay">
            <div className="pay-side">
              <PixCard
                receiver={load.data.receiver}
                hint="Copie o código e cole no app do seu banco, em PIX copia e cola."
                empty={{ title: "O PIX ainda não está pronto.", text: "Quem organiza ainda não cadastrou a chave. Volte daqui a pouco." }}
              />
            </div>

            <section aria-labelledby="quem-titulo" className="pay-list">
              <h2 id="quem-titulo">Quem vai jogar</h2>
              <p className="pay-list__lead">Ache o seu nome e anexe o print ou o PDF do comprovante.</p>
              {sent && (
                <p className="notice" role="status">
                  {sent}
                </p>
              )}
              {load.data.players.length === 0 ? (
                <div className="empty">
                  <p className="empty__title">A lista ainda está vazia.</p>
                  <p>Quem organiza ainda não marcou quem vai. Volte daqui a pouco.</p>
                </div>
              ) : (
                <table className="table table--pay">
                  <thead>
                    <tr>
                      <th scope="col">Jogador</th>
                      <th scope="col">Situação</th>
                      <th scope="col">
                        <span className="visually-hidden">Comprovante</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {load.data.players.map((p) => (
                      <PublicRow
                        key={p.id}
                        pid={p.id}
                        name={p.name}
                        status={p.status}
                        onSend={async (file) => {
                          const status = await sendProof(token, p.id, file);
                          setStatus(p.id, status);
                          setSent(
                            status === "paid"
                              ? `Pronto, ${p.name}: pagamento registrado.`
                              : `Pronto, ${p.name}: comprovante enviado. Agora é só esperar ${first} conferir.`,
                          );
                        }}
                      />
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        )}
      </main>
    </>
  );
}

function PublicRow({ pid, name, status, onSend }: { pid: string; name: string; status: PayStatus; onSend: (f: File) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const id = `envio-${pid}`;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const problem = proofProblem(file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onSend(file);
    } catch (e) {
      setError(cloudMessage(e));
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  };

  return (
    <tr className={`pay pay--${status}`}>
      <th scope="row" className="table__name">
        {name}
        {status === "paid" && (
          <svg className="paid-mark" viewBox="0 0 20 20" role="img" aria-label="pago">
            <circle cx="10" cy="10" r="10" />
            <path d="M5.5 10.5l3 3 6-6.5" />
          </svg>
        )}
      </th>
      <td data-label="Situação">
        {status === "pending" && <span className="due">Falta pagar</span>}
        {status === "review" && (
          <span className="review">
            <Icon name="clock" />
            Em análise
          </span>
        )}
        {status === "paid" && <span className="status-paid">Pago</span>}
        {error && (
          <p className="help help--error" role="alert">
            {error}
          </p>
        )}
      </td>
      <td className="pay__cell">
        {status !== "paid" && (
          <div className="pay__actions">
            <input
              ref={ref}
              id={id}
              className="file-input"
              type="file"
              accept="image/*,application/pdf"
              disabled={busy}
              onChange={(e) => pick(e.target.files?.[0])}
            />
            <label htmlFor={id} className={status === "pending" ? "btn btn--small" : "btn btn--small btn--quiet"} aria-busy={busy || undefined}>
              <Icon name="clip" size={16} />
              {busy ? "Enviando…" : status === "pending" ? "Anexar comprovante" : "Trocar comprovante"}
              <span className="visually-hidden"> de {name}</span>
            </label>
          </div>
        )}
      </td>
    </tr>
  );
}
