import { useSyncExternalStore } from "react";

// Instalar o BotaFut como app, com ícone na tela de início do celular.
// Android (Chrome, Edge, Samsung): o navegador oferece a instalação e o botão abre a janela dele.
// iPhone e navegadores sem essa janela: o botão mostra o passo a passo pelo menu.

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** hidden: já é app ou não dá · prompt: o navegador instala · ios / manual: passo a passo */
export type InstallMode = "hidden" | "prompt" | "ios" | "manual";

let offer: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isPhone = () => isIos() || /Android|Mobi/.test(navigator.userAgent);
const runningAsApp = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true ||
  /Electron/.test(navigator.userAgent) ||
  location.protocol === "file:";

/** Chamado uma vez, antes do React: o navegador avisa cedo que dá para instalar. */
export function listenForInstall() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // o botão do app oferece na hora certa, sem a faixa do navegador
    offer = e as InstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    installed = true;
    emit();
  });
  // No Android, o navegador não oferece de novo quando o app já está instalado: aí o botão some.
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
  nav
    .getInstalledRelatedApps?.()
    .then((apps) => {
      if (apps.length) {
        installed = true;
        emit();
      }
    })
    .catch(() => {});
}

function mode(): InstallMode {
  if (installed || runningAsApp()) return "hidden";
  if (offer) return "prompt";
  if (isIos()) return "ios";
  if (isPhone()) return "manual";
  return "hidden"; // no PC sem a janela do navegador, o caminho é o instalador do Windows
}

export function useInstallMode(): InstallMode {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    mode,
    () => "hidden" as const,
  );
}

/** Abre a janela de instalar do navegador. true se a pessoa aceitou. */
export async function promptInstall(): Promise<boolean> {
  const e = offer;
  if (!e) return false;
  offer = null; // cada aviso do navegador só pode ser usado uma vez
  emit();
  await e.prompt();
  const { outcome } = await e.userChoice;
  return outcome === "accepted";
}
