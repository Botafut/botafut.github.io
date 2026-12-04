// Service worker do BotaFut: deixa o app instalável no celular e abrindo mesmo com a internet ruim.
// Sempre busca na rede primeiro, então o app nunca fica velho; sem rede, usa a última cópia guardada.
// Só cuida dos arquivos do próprio app. O Supabase (outro endereço) passa direto, sem cópia.
// O build troca a versão do CACHE a cada publicação, e as cópias antigas são apagadas.
const CACHE = "botafut-__VERSION__";
const SHELL = new URL("./", self.location).href;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("botafut-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      try {
        const res = await fetch(req);
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE).then((c) => c.put(req, copy)));
        }
        return res;
      } catch (err) {
        const hit = (await caches.match(req)) ?? (req.mode === "navigate" ? await caches.match(SHELL) : undefined);
        if (hit) return hit;
        throw err;
      }
    })(),
  );
});
