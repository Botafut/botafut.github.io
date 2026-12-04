import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" para o app abrir direto do disco dentro do Electron
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
