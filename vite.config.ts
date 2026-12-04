import { readFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { DEFAULT_SUPABASE_URL } from "./src/lib/cloud-defaults.ts";

// Regra de segurança de conteúdo (CSP) do app publicado: só roda o código do próprio app,
// só conversa com o nosso Supabase e só mostra comprovantes abertos pelo próprio app (blob:).
// Fica só no build: o servidor de desenvolvimento precisa de scripts que ela bloquearia.
function csp(supabaseUrl: string): string {
  const host = new URL(supabaseUrl).host;
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' blob:",
    "font-src 'self' data:", // o Vite embute as fontes pequenas no CSS
    `connect-src 'self' https://${host} wss://${host}`,
    "object-src blob:",
    "frame-src blob:",
    "base-uri 'none'",
    "form-action 'self'",
  ].join("; ");
}

// base "./" para o app abrir direto do disco dentro do Electron
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const policy = csp(env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL);
  return {
    base: "./",
    plugins: [
      react(),
      {
        name: "botafut-csp",
        apply: "build",
        transformIndexHtml: (html: string) =>
          html.replace(/(<meta charset="UTF-8" \/>)/, `$1\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`),
      },
      {
        // o service worker sai com uma versão nova a cada build, para o celular trocar as cópias guardadas
        name: "botafut-sw",
        apply: "build",
        generateBundle() {
          const source = readFileSync(new URL("./pwa/sw.js", import.meta.url), "utf8").replaceAll("__VERSION__", Date.now().toString(36));
          this.emitFile({ type: "asset", fileName: "sw.js", source });
        },
      },
    ],
    server: { port: 5173, strictPort: true },
  };
});
