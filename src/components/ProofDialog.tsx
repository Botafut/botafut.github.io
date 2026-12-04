import { useEffect, useRef, useState } from "react";
import { shownInline, sniffProof, type ProofKind, type ProofStore } from "../lib/proofs";
import { when } from "../lib/format";
import type { Payment, Player } from "../lib/types";
import { Icon } from "./Icon";

interface Props {
  player: Player;
  pay: Payment;
  proofs: ProofStore;
  online: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onReject: () => void;
}

type Loaded = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; url: string; kind: ProofKind; name: string };

export function ProofDialog({ player, pay, proofs, online, onClose, onConfirm, onReject }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [proof, setProof] = useState<Loaded>({ state: "loading" });

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    if (!pay.proofId) {
      setProof({ state: "error", message: "Esse pagamento não tem comprovante anexado." });
      return;
    }
    setProof({ state: "loading" });
    proofs
      .open(pay.proofId, { name: pay.proofName, type: pay.proofType })
      .then(async (p) => {
        if (!alive) return;
        if (!p) {
          setProof({
            state: "error",
            message: online
              ? "O arquivo do comprovante não está mais na nuvem. Peça para enviar de novo."
              : "O arquivo do comprovante não está mais neste computador. Peça para enviar de novo.",
          });
          return;
        }
        // O app só abre o que reconhece pelos bytes, e com o tipo que ele mesmo descobriu.
        const kind = await sniffProof(p.blob);
        if (!alive) return;
        if (!kind) {
          setProof({ state: "error", message: "Esse arquivo não é uma foto nem um PDF. Recuse e peça para mandar o comprovante de novo." });
          return;
        }
        url = URL.createObjectURL(new Blob([p.blob], { type: kind }));
        setProof({ state: "ready", url, kind, name: p.name });
      })
      .catch(() =>
        alive &&
        setProof({
          state: "error",
          message: online ? "Não deu para baixar o comprovante. Confira a internet e abra de novo." : "Não deu para abrir o comprovante. Feche e tente de novo.",
        }),
      );
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [pay.proofId, pay.proofName, pay.proofType, proofs, online]);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="comp-titulo"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <div className="dialog__head">
        <div>
          <h2 id="comp-titulo">Comprovante de {player.name}</h2>
          {pay.sentAt && <p className="dialog__meta">Anexado em <span className="mono">{when(pay.sentAt)}</span></p>}
        </div>
        <button type="button" className="btn btn--icon btn--quiet" onClick={() => ref.current?.close()} aria-label="Fechar">
          <Icon name="close" />
        </button>
      </div>

      <div className="dialog__body">
        {proof.state === "loading" && <div className="skeleton" aria-label="Abrindo o comprovante" />}
        {proof.state === "error" && (
          <p className="help help--error" role="alert">
            {proof.message}
          </p>
        )}
        {proof.state === "ready" &&
          (proof.kind === "application/pdf" ? (
            <object data={proof.url} type="application/pdf" className="dialog__pdf" aria-label={`PDF ${proof.name}`}>
              <a href={proof.url} download={proof.name}>
                Baixar {proof.name}
              </a>
            </object>
          ) : shownInline(proof.kind) ? (
            <img src={proof.url} alt={`Comprovante enviado para o pagamento de ${player.name}`} className="dialog__img" />
          ) : (
            <p className="help">
              Foto de iPhone (HEIC), que o navegador não mostra.{" "}
              <a href={proof.url} download={proof.name}>
                Baixar {proof.name}
              </a>
            </p>
          ))}
      </div>

      {pay.status === "review" && (
        <div className="dialog__actions">
          <button type="button" className="btn btn--quiet" onClick={onReject}>
            Recusar
          </button>
          <button type="button" className="btn btn--primary" onClick={onConfirm}>
            <Icon name="check" />
            Confirmar pagamento
          </button>
        </div>
      )}
    </dialog>
  );
}
