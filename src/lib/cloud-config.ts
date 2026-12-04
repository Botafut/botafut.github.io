// Fase 2: o projeto do Supabase e o endereço público do app.
//
// A chave daqui é a pública (publishable, também chamada de anon). Ela foi feita para ir no app:
// quem protege os dados são as regras de acesso de supabase/schema.sql.
// NUNCA coloque aqui a chave secreta (sb_secret_... ou service_role).
//
// Para testar com outro projeto, crie .env.local com VITE_SUPABASE_URL e VITE_SUPABASE_KEY.
import { DEFAULT_SITE_URL, DEFAULT_SUPABASE_KEY, DEFAULT_SUPABASE_URL } from "./cloud-defaults";

export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY || DEFAULT_SUPABASE_KEY;

// Onde o app fica publicado (GitHub Pages). O app de PC usa este endereço para montar o link da turma.
export const SITE_URL: string = import.meta.env.VITE_SITE_URL || DEFAULT_SITE_URL;
