import { useEffect, useRef, useState } from "react";
import type { ScreenProps } from "../App";
import { Icon } from "../components/Icon";
import { PixCard } from "../components/PixCard";
import { ProofDialog } from "../components/ProofDialog";
import { cloud, cloudMessage, shareLink } from "../lib/cloud";
import { brl, centsToInput, parseBrl, when } from "../lib/format";
import { keyProblem, type PixKeyType } from "../lib/pix";
import { proofProblem } from "../lib/proofs";
import type { Payment, Player, Receiver } from "../lib/types";

const KEY_TYPES: { value: PixKeyType; label: string; hint: string }[] = [
  { value: "aleatoria", label: "Chave aleatória", hint: "Recomendada: não mostra seu CPF nem seu telefone para o grupo." },
  { value: "celular", label: "Celular", hint: "Com DDD. Todo mundo do grupo vai ver esse número." },
  { value: "email", label: "E-mail", hint: "Todo mundo do grupo vai ver esse e-mail." },
  { value: "cpf", label: "CPF", hint: "Todo mundo do grupo vai ver seu CPF. A chave aleatória evita isso." },
];

export function Payments({ state, update, notify, proofs, link }: ScreenProps) {
  const r = state.receiver;
  const going = state.players.filter((p) => p.going).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const [amountText, setAmountText] = useState(centsToInput(r.amountCents));
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [viewing, setViewing] = useState<Player | null>(null);

  const setReceiver = (patch: Partial<Receiver>) => update((s) => ({ ...s, receiver: { ...s.receiver, ...patch } }));

  const keyErr = keyProblem(r.keyType, r.key);
  const amountCents = parseBrl(amountText);
  const errors = {
    name: r.name.trim() ? null : "Escreva o nome completo de quem recebe.",
    key: keyErr,
    city: r.city.trim() ? null : "Escreva a cidade do banco de quem recebe.",
    amount: amountCents === null ? "Use só números, por exemplo 25,00." : null,
  };
  const payOf = (p: Player): Payment => state.payments[p.id] ?? { status: "pending" };
  const setPayment = (id: string, pay: Payment | undefined) =>
    update((s) => {
      const payments = { ...s.payments };
      if (pay) payments[id] = pay;
      else delete payments[id];
      return { ...s, payments };
    });

  const counts = going.reduce(
    (acc, p) => {
      acc[payOf(p).status]++;
      return acc;
    },
    { pending: 0, review: 0, paid: 0 } as Record<Payment["status"], number>,
  );

  const attach = async (p: Player, file: File | undefined) => {
    if (!file) return;
    setRowError((e) => ({ ...e, [p.id]: "" }));
    const problem = proofProblem(file);
    if (problem) {
      setRowError((e) => ({ ...e, [p.id]: problem }));
      return;
    }
    let proofId: string;
    try {
      proofId = await proofs.save(p.id, file);
    } catch (err) {
      setRowError((e) => ({ ...e, [p.id]: link ? cloudMessage(err) : "Não deu para guardar o comprovante. Tente de novo." }));
      return;
    }
    const now = Date.now();
    setPayment(p.id, {
      status: state.autoApprove ? "paid" : "review",
      proofId,
      proofName: file.name,
      proofType: file.type,
      sentAt: now,
      paidAt: state.autoApprove ? now : undefined,
      method: "pix",
    });
  };

  const confirm = (p: Player) => setPayment(p.id, { ...payOf(p), status: "paid", paidAt: Date.now() });
  const cash = (p: Player) => setPayment(p.id, { status: "paid", paidAt: Date.now(), method: "dinheiro" });
  const reject = (p: Player) => {
    const before = state;
    setPayment(p.id, undefined);
    notify({ message: `Comprovante de ${p.name} recusado.`, undo: before });
  };
  const unpay = (p: Player) => {
    const before = state;
    setPayment(p.id, undefined);
    notify({ message: `${p.name} voltou para “falta pagar”.`, undo: before });
  };
  const newGame = () => {
    const before = state;
    update((s) => ({ ...s, payments: {}, lastDraw: null, benched: [] }));
    notify({ message: "Pagamentos zerados para a próxima pelada.", undo: before });
  };

  const fieldProps = (k: keyof typeof errors) => ({
    "aria-invalid": !!(touched[k] && errors[k]),
    "aria-describedby": `pix-${k}-ajuda`,
    onBlur: () => setTouched((t) => ({ ...t, [k]: true })),
  });
  const help = (k: keyof typeof errors, text: string) => (
    <p id={`pix-${k}-ajuda`} className={touched[k] && errors[k] ? "help help--error" : "help"}>
      {touched[k] && errors[k] ? errors[k] : text}
    </p>
  );

  const hint = KEY_TYPES.find((k) => k.value === r.keyType)?.hint ?? "";
  const total = going.length * r.amountCents;
  const collected = going.reduce((acc, p) => acc + (payOf(p).status === "paid" ? r.amountCents : 0), 0);

  return (
    <>
      <div className="screen__head">
        <div>
          <h1 tabIndex={-1}>Pagamentos</h1>
          <p className="lead">Quem anexa o comprovante entra em análise. Quem você confirma ganha o check verde.</p>
        </div>
        {going.length > 0 && Object.keys(state.payments).length > 0 && (
          <button type="button" className="btn btn--quiet" onClick={newGame}>
            Nova pelada
          </button>
        )}
      </div>

      <div className="split split--pay">
        <div className="pay-side">
          <form className="well tray-form" onSubmit={(e) => e.preventDefault()} aria-labelledby="receb-titulo">
            <h2 id="receb-titulo">Quem recebe</h2>
            <div className="field">
              <label htmlFor="pix-name">Nome completo</label>
              <input id="pix-name" name="name" autoComplete="name" className="input" value={r.name} onChange={(e) => setReceiver({ name: e.target.value })} {...fieldProps("name")} />
              {help("name", "Como está no banco.")}
            </div>
            <div className="field">
              <label htmlFor="pix-tipo">Tipo de chave PIX</label>
              <div className="select">
                <select id="pix-tipo" name="tipo" className="input" value={r.keyType} onChange={(e) => setReceiver({ keyType: e.target.value as PixKeyType })}>
                  {KEY_TYPES.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="pix-key">Chave PIX</label>
              <input
                id="pix-key"
                name="chave"
                className="input"
                autoComplete="off"
                spellCheck={false}
                inputMode={r.keyType === "cpf" || r.keyType === "celular" ? "numeric" : r.keyType === "email" ? "email" : "text"}
                value={r.key}
                onChange={(e) => setReceiver({ key: e.target.value })}
                {...fieldProps("key")}
              />
              {help("key", hint)}
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="pix-city">Cidade</label>
                <input id="pix-city" name="cidade" autoComplete="address-level2" className="input" value={r.city} onChange={(e) => setReceiver({ city: e.target.value })} {...fieldProps("city")} />
                {help("city", "A do seu banco.")}
              </div>
              <div className="field">
                <label htmlFor="pix-amount">Valor</label>
                <input
                  id="pix-amount"
                  name="valor"
                  className="input input--figure"
                  inputMode="decimal"
                  placeholder="25,00"
                  value={amountText}
                  onChange={(e) => {
                    setAmountText(e.target.value);
                    const c = parseBrl(e.target.value);
                    if (c !== null) setReceiver({ amountCents: c });
                  }}
                  {...fieldProps("amount")}
                />
                {help("amount", "Por pessoa, em reais.")}
              </div>
            </div>
          </form>

          <PixCard
            receiver={r}
            hint={link ? "A turma vê este mesmo PIX no link abaixo." : "Mande o código ou um print deste QR no grupo."}
            empty={{ title: "O QR code do PIX aparece aqui.", text: "Preencha nome, chave e cidade de quem recebe." }}
          />

          {link ? <ShareLink token={link.token} /> : cloud && <SignInHint />}
        </div>

        <section aria-labelledby="lista-pag-titulo" className="pay-list">
          <h2 id="lista-pag-titulo">Quem vai jogar</h2>

          {going.length === 0 ? (
            <div className="empty">
              <p className="empty__title">Ninguém confirmado para esta pelada.</p>
              <p>A lista de pagamento mostra quem está marcado como “vai jogar” no elenco.</p>
              <a className="btn" href="#elenco">
                Marcar quem vai
              </a>
            </div>
          ) : (
            <>
              <dl className="stats">
                <div>
                  <dt>Pagaram</dt>
                  <dd>
                    <span className="stats__figure num">{counts.paid}</span> de {going.length}
                  </dd>
                </div>
                <div>
                  <dt>Em análise</dt>
                  <dd>
                    <span className="stats__figure num">{counts.review}</span>
                  </dd>
                </div>
                {r.amountCents > 0 && (
                  <div>
                    <dt>Arrecadado</dt>
                    <dd>
                      <span className="stats__figure stats__figure--money">{brl(collected)}</span> de {brl(total)}
                    </dd>
                  </div>
                )}
              </dl>

              <label className="check check--setting">
                <input type="checkbox" checked={state.autoApprove} onChange={(e) => update((s) => ({ ...s, autoApprove: e.target.checked }))} />
                <span>Dar como pago assim que o comprovante for anexado, sem eu conferir</span>
              </label>

              <table className="table table--pay">
                <thead>
                  <tr>
                    <th scope="col">Jogador</th>
                    <th scope="col">Situação</th>
                    <th scope="col">
                      <span className="visually-hidden">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {going.map((p) => (
                    <PayRow
                      key={p.id}
                      player={p}
                      pay={payOf(p)}
                      error={rowError[p.id]}
                      onAttach={(f) => attach(p, f)}
                      onView={() => setViewing(p)}
                      onConfirm={() => confirm(p)}
                      onCash={() => cash(p)}
                      onReject={() => reject(p)}
                      onUnpay={() => unpay(p)}
                    />
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      </div>

      {viewing && (
        <ProofDialog
          player={viewing}
          pay={payOf(viewing)}
          proofs={proofs}
          online={!!link}
          onClose={() => setViewing(null)}
          onConfirm={() => {
            confirm(viewing);
            setViewing(null);
          }}
          onReject={() => {
            reject(viewing);
            setViewing(null);
          }}
        />
      )}
    </>
  );
}

/** O link que vai para o grupo: com ele, cada um anexa o comprovante no próprio nome. */
function ShareLink({ token }: { token: string }) {
  const [copied, setCopied] = useState<"idle" | "done" | "error">("idle");
  const url = shareLink(token);
  if (!url) {
    return (
      <section className="share well" aria-labelledby="link-titulo">
        <h2 id="link-titulo">Link da turma</h2>
        <p>O link aparece aqui quando o site do BotaFut estiver publicado. Enquanto isso, abra o app pelo navegador para pegar o link.</p>
      </section>
    );
  }
  const message = `Pagamento da pelada: pague o PIX e anexe o comprovante no seu nome por este link: ${url}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("done");
    } catch {
      setCopied("error");
    }
  };
  return (
    <section className="share well" aria-labelledby="link-titulo">
      <h2 id="link-titulo">Link da turma</h2>
      <p>Quem abre vê o PIX e a lista de quem vai, e anexa o comprovante no próprio nome. Os níveis não aparecem.</p>
      <p className="share__url mono">{url}</p>
      <div className="share__actions">
        <a className="btn btn--primary" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          Mandar no WhatsApp
        </a>
        <button type="button" className="btn" onClick={copy}>
          <Icon name={copied === "done" ? "check" : "copy"} />
          {copied === "done" ? "Link copiado" : "Copiar link"}
        </button>
      </div>
      {copied === "error" && (
        <p className="help help--error" role="alert">
          Não deu para copiar. Selecione o link acima e copie à mão.
        </p>
      )}
    </section>
  );
}

function SignInHint() {
  return (
    <section className="share well" aria-labelledby="link-titulo">
      <h2 id="link-titulo">Comprovante pelo celular</h2>
      <p>Com uma conta, você ganha um link para o grupo: cada um paga o PIX e anexa o comprovante no próprio nome, e ele aparece aqui.</p>
      <a className="btn" href="#conta">
        Entrar ou criar conta
      </a>
    </section>
  );
}

function PayRow({
  player,
  pay,
  error,
  onAttach,
  onView,
  onConfirm,
  onCash,
  onReject,
  onUnpay,
}: {
  player: Player;
  pay: Payment;
  error?: string;
  onAttach: (f: File | undefined) => void;
  onView: () => void;
  onConfirm: () => void;
  onCash: () => void;
  onReject: () => void;
  onUnpay: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const inputId = `comprovante-${player.id}`;

  useEffect(() => {
    if (fileRef.current) fileRef.current.value = "";
  }, [pay.proofId]);

  return (
    <tr className={`pay pay--${pay.status}`}>
      <th scope="row" className="table__name">
        {player.name}
        {pay.status === "paid" && (
          <svg className="paid-mark" viewBox="0 0 20 20" role="img" aria-label="pago">
            <circle cx="10" cy="10" r="10" />
            <path d="M5.5 10.5l3 3 6-6.5" />
          </svg>
        )}
      </th>
      <td data-label="Situação">
        {pay.status === "pending" && <span className="due">Falta pagar</span>}
        {pay.status === "review" && (
          <span className="review">
            <Icon name="clock" />
            Em análise, enviado <span className="mono">{when(pay.sentAt ?? Date.now())}</span>
          </span>
        )}
        {pay.status === "paid" && (
          <span className="status-paid">
            <span>
              Pago às <span className="mono">{when(pay.paidAt ?? Date.now())}</span>
            </span>
            <span className="status-paid__how">{pay.method === "dinheiro" ? "em dinheiro" : "por PIX"}</span>
          </span>
        )}
        {error && (
          <p className="help help--error" role="alert">
            {error}
          </p>
        )}
      </td>
      <td className="pay__cell">
        <div className="pay__actions">
        {pay.status === "pending" && (
          <>
            <input
              ref={fileRef}
              id={inputId}
              className="file-input"
              type="file"
              accept="image/*,application/pdf"
              onChange={async (e) => {
                setBusy(true);
                await onAttach(e.target.files?.[0]);
                setBusy(false);
              }}
              disabled={busy}
            />
            <label htmlFor={inputId} className="btn btn--small" aria-busy={busy || undefined}>
              <Icon name="clip" size={16} />
              {busy ? "Guardando…" : "Anexar comprovante"}
              <span className="visually-hidden"> de {player.name}</span>
            </label>
            <button type="button" className="btn btn--small btn--quiet" onClick={onCash}>
              Pagou em dinheiro<span className="visually-hidden">, {player.name}</span>
            </button>
          </>
        )}
        {pay.status === "review" && (
          <>
            <button type="button" className="btn btn--small" onClick={onView}>
              Ver<span className="visually-hidden"> comprovante de {player.name}</span>
            </button>
            <button type="button" className="btn btn--small btn--confirm" onClick={onConfirm}>
              <Icon name="check" size={16} />
              Confirmar<span className="visually-hidden"> pagamento de {player.name}</span>
            </button>
            <button type="button" className="btn btn--small btn--quiet" onClick={onReject}>
              Recusar<span className="visually-hidden"> comprovante de {player.name}</span>
            </button>
          </>
        )}
        {pay.status === "paid" && (
          <>
            {pay.proofId && (
              <button type="button" className="btn btn--small btn--quiet" onClick={onView}>
                Ver comprovante<span className="visually-hidden"> de {player.name}</span>
              </button>
            )}
            <button type="button" className="btn btn--small btn--quiet" onClick={onUnpay}>
              Desmarcar<span className="visually-hidden"> pagamento de {player.name}</span>
            </button>
          </>
        )}
        </div>
      </td>
    </tr>
  );
}
