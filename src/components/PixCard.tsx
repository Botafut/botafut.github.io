import { useMemo, useState } from "react";
import { brl } from "../lib/format";
import { keyProblem, pixPayload } from "../lib/pix";
import { qrPath } from "../lib/qr";
import type { Receiver } from "../lib/types";
import { Icon } from "./Icon";

/** O PIX de quem recebe: QR, código copia e cola e o botão de copiar. */
export function PixCard({ receiver, hint, empty }: { receiver: Receiver; hint: string; empty: { title: string; text: string } }) {
  const [copied, setCopied] = useState<"idle" | "done" | "error">("idle");
  const ready = !!receiver.name.trim() && !keyProblem(receiver.keyType, receiver.key) && !!receiver.city.trim();
  const code = ready ? pixPayload({ ...receiver }) : null;
  const qr = useMemo(() => (code ? qrPath(code) : null), [code]);
  const [shownCode, setShownCode] = useState(code);
  if (shownCode !== code) {
    setShownCode(code);
    setCopied("idle");
  }

  if (!code || !qr) {
    return (
      <div className="pix-card pix-card--empty">
        <p className="empty__title">{empty.title}</p>
        <p>{empty.text}</p>
      </div>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied("done");
    } catch {
      setCopied("error");
    }
  };

  const pad = 4;
  const first = receiver.name.trim().split(/\s+/)[0];
  return (
    <div className="pix-card">
      <svg
        className="pix-card__qr"
        viewBox={`${-pad} ${-pad} ${qr.size + pad * 2} ${qr.size + pad * 2}`}
        role="img"
        aria-label={`QR code do PIX para ${receiver.name}`}
        shapeRendering="crispEdges"
      >
        <rect x={-pad} y={-pad} width={qr.size + pad * 2} height={qr.size + pad * 2} className="pix-card__qr-ground" />
        <path d={qr.d} className="pix-card__qr-ink" />
      </svg>
      <div className="pix-card__head">
        <h3 className="pix-card__title">PIX para {first}</h3>
        <p className="pix-card__amount mono">{receiver.amountCents > 0 ? brl(receiver.amountCents) : "valor livre"}</p>
        <p className="pix-card__hint">{hint}</p>
      </div>
      <p className="pix-card__code mono" aria-label="Código PIX copia e cola">
        {code}
      </p>
      <div className="pix-card__action">
        <button type="button" className="btn btn--primary" onClick={copy}>
          <Icon name={copied === "done" ? "check" : "copy"} />
          {copied === "done" ? "Código copiado" : "Copiar código PIX"}
        </button>
        {copied === "error" && (
          <p className="help help--error" role="alert">
            Não deu para copiar. Selecione o código acima e copie à mão.
          </p>
        )}
      </div>
    </div>
  );
}
