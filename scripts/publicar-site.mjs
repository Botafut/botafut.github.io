// Publica o site no GitHub Pages pelo branch gh-pages: a homepage (site/) na raiz e o app (dist/) em /app/.
// Rode com `npm run publicar`, que testa e gera o app antes.
//
// Os arquivos de site/ não são alterados: os espaços reservados da homepage ("link do instalador",
// "endereço do site") são preenchidos só na cópia publicada.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const OUT = join(ROOT, ".publicar");
const REPO = "Davi-Pettersen/botafut";
const INSTALLER = `https://github.com/${REPO}/releases/latest/download/BotaFut-instalador.exe`;
const APP = "https://davi-pettersen.github.io/botafut/app/";

const git = (args, cwd = ROOT) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

if (!existsSync(join(ROOT, "dist", "index.html"))) {
  console.error("Falta dist/. Rode npm run publicar (ele gera o app antes).");
  process.exit(1);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
cpSync(join(ROOT, "site"), OUT, { recursive: true });
cpSync(join(ROOT, "dist"), join(OUT, "app"), { recursive: true });
writeFileSync(join(OUT, ".nojekyll"), "");

const home = join(OUT, "index.html");
const fills = {
  instalador: `<a href="${INSTALLER}">Baixar BotaFut-instalador.exe</a>`,
  site: `<a href="app/">${APP.replace(/^https:\/\//, "").replace(/\/$/, "")}</a>`,
};
let html = readFileSync(home, "utf8");
for (const [key, link] of Object.entries(fills)) {
  const before = html;
  html = html.replace(new RegExp(`<span class="fill" data-fill="${key}">[^<]*</span>`), link);
  if (html === before) console.warn(`Aviso: não achei o espaço "${key}" na homepage; ficou como está.`);
}
writeFileSync(home, html);

const remote = git(["remote", "get-url", "origin"]);
const who = ["-c", `user.name=${git(["config", "user.name"])}`, "-c", `user.email=${git(["config", "user.email"])}`];
const commit = git(["rev-parse", "--short", "HEAD"]);

git(["init", "-q", "-b", "gh-pages"], OUT);
git(["add", "-A"], OUT);
git([...who, "commit", "-q", "-m", `Site publicado a partir de ${commit}`], OUT);
execFileSync("git", ["push", "-q", "--force", remote, "gh-pages"], { cwd: OUT, stdio: "inherit" });
rmSync(OUT, { recursive: true, force: true });

console.log(`Publicado. Em um ou dois minutos: https://davi-pettersen.github.io/botafut/ (app em ${APP})`);
