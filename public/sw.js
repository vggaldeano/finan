/*
 * Service worker do finan.
 * - Guarda em cache apenas arquivos estáticos (JS/CSS/fontes/ícones) e a página offline.
 * - Páginas e dados financeiros NUNCA são guardados no aparelho: sempre vêm da rede.
 * - Sem conexão, a navegação mostra /offline.html.
 * - Avisos (push): mostra o texto recebido, que nunca traz valores em R$, e abre /avisos ao tocar.
 */
const VERSION = "finan-v3";
const STATIC_CACHE = `${VERSION}-static`;
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL, "/icons/icon-192.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // navegação: sempre rede; sem rede, página offline
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // arquivos estáticos com hash no nome: cache primeiro
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // aviso sem conteúdo válido: mostra o texto padrão
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "finan", {
      body: data.body || "Você tem uma nova notificação.",
      tag: data.tag || "finan",
      renotify: true,
      icon: "/icons/icon-192.png",
      lang: "pt-BR",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows[0];
      if (!open) return self.clients.openWindow("/avisos");
      await open.focus();
      return open.navigate("/avisos").catch(() => self.clients.openWindow("/avisos"));
    }),
  );
});
