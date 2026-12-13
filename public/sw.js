// Service worker mínimo: permite instalar o app como aplicativo. Não guarda dados em cache:
// tudo vem sempre do servidor do PC, para os números nunca ficarem velhos.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
