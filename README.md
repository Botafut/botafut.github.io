# BotaFut

Organiza a pelada: elenco com o nível de cada jogador, sorteio de times equilibrados e controle de quem já pagou (PIX com comprovante).

O mesmo código vira o **app de PC** (Electron) e o **site para celular** (React + TypeScript + Vite).

## O que já funciona (fase 1)

- **Elenco:** cadastro com nível (horrível, ruim, médio, bom, muito bom) e marcação de quem vai em cada pelada.
- **Sorteio:** escolha quantos times (2 a 8) e o app monta times do mesmo tamanho, com a mesma força e a mesma mistura de fracos e fortes. Quando a conta não fecha, quem sobra vai para a reserva por sorteio; também dá para marcar alguém como reserva por escolha (chegou atrasado, machucado). Dá para copiar os times e a reserva para o WhatsApp.
- **Pagamentos:** dados de quem recebe, com QR code e "PIX copia e cola" gerados no app. Para cada jogador, o comprovante anexado fica "em análise" até o ADM confirmar; aí aparece o carimbo verde. Também há "pagou em dinheiro", a opção de aprovar automaticamente e "Nova pelada" para zerar.

Sem conta, tudo fica salvo **no aparelho onde o app roda**.

## Fase 2: conta, nuvem e o link da turma

Com uma conta (e-mail e senha), os dados vão para o Supabase e aparecem no PC e no celular. Em Pagamentos surge o **link da turma**: cada um abre no celular, vê o PIX e a lista de quem vai, paga e anexa o comprovante no próprio nome. O comprovante chega ao ADM na hora, em análise. A turma nunca vê os níveis.

Para ligar a nuvem (uma vez só):

1. Crie o projeto no Supabase, abra o **SQL Editor**, cole o arquivo `supabase/schema.sql` inteiro e clique em **Run**.
2. Em **Authentication → URL Configuration**, ponha em **Site URL** o endereço do app publicado (`https://botafut.github.io/app/`), e o mesmo endereço em **Redirect URLs**.
3. Ponha a **Project URL** e a chave **publishable** em `src/lib/cloud-config.ts`. Nunca a chave secreta.

O site fica no GitHub Pages da organização Botafut (repositório `Botafut/botafut.github.io`), servido do branch `gh-pages`: `npm run publicar` testa, gera o app e envia a homepage para a raiz e o app para `/app/` (https://botafut.github.io/). Os arquivos de `site/` não mudam; os espaços reservados da homepage são preenchidos só na cópia publicada. O instalador do PC vai como anexo de uma release do GitHub, sempre com o nome `BotaFut-instalador.exe`, para o link `releases/latest/download/BotaFut-instalador.exe` não mudar.

## Comandos

```powershell
npm install          # instala as dependências
npm run dev          # abre em http://localhost:5173 para desenvolver
npm test             # testes do sorteio, do PIX, da sincronização e das regras do banco
npm run test:banco   # só as regras de acesso do banco (roda schema.sql num Postgres local, o PGlite)
npm run app          # compila e abre como app de PC
npm run dist         # gera o instalador em release\BotaFut-instalador.exe
npm run publicar     # publica a homepage e o app no GitHub Pages
```

## Estrutura

- `src/lib/draw.ts`: algoritmo do sorteio equilibrado (com testes em `draw.test.ts`).
- `src/lib/pix.ts`: gerador do BR Code do PIX, validado com o exemplo do manual do Banco Central.
- `src/lib/store.ts`: onde os dados são salvos: neste aparelho sem conta, no Supabase com conta.
- `src/lib/cloud.ts` e `src/lib/sync.ts`: conversa com o Supabase e as regras de sincronização (com testes em `sync.test.ts`).
- `supabase/schema.sql`: tabelas, regras de acesso e as funções que a turma usa pelo link (com testes em `schema.test.ts`).
- `src/screens/`: Elenco, Sorteio, Pagamentos, Conta e a página da turma (`PayPage.tsx`).
- `src/styles/`: tema visual, o mesmo da homepage (skill Hallmark, tema Sport).
- `electron/main.cjs`: janela do app de PC.
- `site/`: a homepage e a política de privacidade.
- `scripts/publicar-site.mjs`: monta o site (homepage + app) e envia para o branch `gh-pages`.
- `public/manifest.webmanifest`, `pwa/sw.js` e `src/lib/install.ts`: o app instalável no celular (ver abaixo).

## Instalar no celular

O app publicado é instalável (PWA): no topo aparece um botão **Instalar**. No Android (Chrome, Edge, Samsung) ele abre a janela de instalar do navegador; no iPhone e nos navegadores sem essa janela, mostra o passo a passo pelo menu. O botão some quando o app já está instalado, no app de PC e na página da turma.

O service worker (`pwa/sw.js`, copiado para `sw.js` no build com uma versão nova a cada build) busca sempre na rede primeiro e usa a última cópia guardada só sem internet. Ele cuida só dos arquivos do app; o Supabase passa direto. Não roda no app de PC.

No iPhone, o app instalado guarda os dados separado do Safari: quem usa conta precisa entrar de novo uma vez.
