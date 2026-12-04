-- Ajuste de segurança de 04/12/2026 (já incluído em schema.sql).
-- Para um projeto que já rodou o schema.sql antes: cole no SQL Editor e clique em Run.

-- token_do_dono é só de quem tem conta.
revoke execute on function public.token_existe(text) from public;
revoke execute on function public.token_do_dono(text) from public, anon;
grant execute on function public.token_existe(text) to anon, authenticated;
grant execute on function public.token_do_dono(text) to authenticated;

-- Comprovante só como foto ou PDF, sem SVG (que pode levar código).
update storage.buckets
set allowed_mime_types = array[
  'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif',
  'image/heic', 'image/heif', 'image/avif', 'application/pdf'
]
where id = 'comprovantes';
