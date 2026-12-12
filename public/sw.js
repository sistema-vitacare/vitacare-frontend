// Service worker do VitaCare: só o push dos alertas (FE-72). Fica na raiz,
// com escopo `/`, para alcançar todas as telas.
//
// Sem cache e sem o evento `fetch`: o produto não funciona offline, e um
// pré-cache arriscaria mostrar a versão antiga depois de um deploy. Este
// arquivo é servido como está, sem passar pelo build; `tests/sw.test.js` o
// roda num escopo simulado.

const ICON = '/icons/icon-192.png';
const ALERTS_PATH = '/alertas';
const PUSH_MESSAGE = { type: 'vitacare:push' };

// A versão nova assume as janelas abertas sem esperar que todas fechem.
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Conteúdo da API: `{ title, body, notificationId, alertId, url }`, sem valor
// clínico. Um conteúdo ilegível ainda mostra a notificação: o navegador
// exige uma notificação visível a cada push (`userVisibleOnly`).
function readPayload(event) {
  try {
    return (event.data && event.data.json()) || {};
  } catch {
    return {};
  }
}

function windowClients() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event);
  const shown = self.registration.showNotification(
    payload.title || 'VitaCare',
    {
      body: payload.body || '',
      icon: ICON,
      // A mesma notificação entregue de novo substitui a anterior.
      tag: payload.notificationId || undefined,
      data: { alertId: payload.alertId || null },
    },
  );
  // O app aberto atualiza o contador do sino sem trocar de tela.
  const warned = windowClients().then((clients) =>
    clients.forEach((client) => client.postMessage(PUSH_MESSAGE)),
  );
  event.waitUntil(Promise.all([shown, warned]));
});

// Leva ao detalhe do alerta numa janela do app que já esteja aberta ou numa
// nova. `navigate` só funciona na janela que este service worker controla;
// na que não aceita, abre outra.
async function openApp(url) {
  const clients = await windowClients();
  const client = clients.find(
    (candidate) => new URL(candidate.url).origin === self.location.origin,
  );
  if (client) {
    try {
      const focused = await client.focus();
      const navigated = await focused.navigate(url);
      if (navigated) {
        return navigated;
      }
    } catch {
      // Cai na janela nova abaixo.
    }
  }
  return self.clients.openWindow(url);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const alertId = event.notification.data && event.notification.data.alertId;
  // O id vem do conteúdo do push e é codificado, como no `alertPath` do app.
  const path = alertId
    ? `${ALERTS_PATH}/${encodeURIComponent(alertId)}`
    : ALERTS_PATH;
  event.waitUntil(openApp(new URL(path, self.location.origin).href));
});
