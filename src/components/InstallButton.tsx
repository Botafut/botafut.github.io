import { useEffect, useRef, useState } from "react";
import type { Toast } from "../App";
import { promptInstall, useInstallMode } from "../lib/install";
import { Icon } from "./Icon";

const STEPS = {
  ios: {
    title: "Instalar no iPhone",
    steps: [
      ["Toque em Compartilhar", "O quadrado com a seta para cima. Se não aparecer, toque antes nos três pontinhos."],
      ["Toque em Adicionar à Tela de Início", "Role a lista para baixo se não estiver à vista."],
      ["Toque em Adicionar", "O BotaFut aparece na tela de início, junto dos outros apps."],
    ],
    note: "Se você usa conta, entre de novo no app instalado. O iPhone guarda ele separado do Safari.",
  },
  manual: {
    title: "Instalar no celular",
    steps: [
      ["Abra o menu do navegador", "Os três pontinhos, no canto de cima ou de baixo da tela."],
      ["Toque em Instalar app ou Adicionar à tela inicial", "O nome muda um pouco de um navegador para outro."],
      ["Confirme", "O BotaFut aparece na tela de início, junto dos outros apps."],
    ],
    note: null,
  },
} as const;

/** Botão pequeno no topo: instala o BotaFut como app no celular. Some quando já é app. */
export function InstallButton({ notify }: { notify: (t: Toast) => void }) {
  const mode = useInstallMode();
  const [help, setHelp] = useState<"ios" | "manual" | null>(null);
  if (mode === "hidden" && !help) return null;

  const click = async () => {
    if (mode === "prompt") {
      if (await promptInstall()) notify({ message: "Pronto. O BotaFut está na tela de início." });
      return;
    }
    if (mode === "ios" || mode === "manual") setHelp(mode);
  };

  return (
    <>
      {mode !== "hidden" && (
        <button type="button" className="bar__install" onClick={click}>
          <Icon name="install" size={16} />
          Instalar
        </button>
      )}
      {help && <InstallHelp kind={help} onClose={() => setHelp(null)} />}
    </>
  );
}

function InstallHelp({ kind, onClose }: { kind: "ios" | "manual"; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const text = STEPS[kind];
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="instalar-titulo"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <div className="dialog__head">
        <h2 id="instalar-titulo">{text.title}</h2>
        <button type="button" className="btn btn--icon btn--quiet" onClick={() => ref.current?.close()} aria-label="Fechar">
          <Icon name="close" />
        </button>
      </div>
      <ol className="steps">
        {text.steps.map(([head, body]) => (
          <li key={head}>
            <b>{head}</b>
            {body}
          </li>
        ))}
      </ol>
      {text.note && <p className="help install-note">{text.note}</p>}
      <div className="dialog__actions">
        <button type="button" className="btn btn--primary" onClick={() => ref.current?.close()}>
          Entendi
        </button>
      </div>
    </dialog>
  );
}
