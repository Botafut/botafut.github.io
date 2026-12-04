import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/saira-condensed/800.css";
import "@fontsource/albert-sans/400.css";
import "@fontsource/albert-sans/500.css";
import "@fontsource/jetbrains-mono/500.css";
import "./styles/app.css";
import { App } from "./App";

const root = document.getElementById("root")!;

// Dentro de outro site (um iframe), alguém poderia esconder o app e enganar os cliques
// (confirmar pagamento, anexar arquivo). Então o BotaFut só abre como página principal.
if (window.top !== window.self) {
  root.textContent = "Abra o BotaFut direto em botafut.github.io.";
} else {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
