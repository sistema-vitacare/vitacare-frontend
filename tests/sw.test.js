// @vitest-environment node
// Service worker do push (`public/sw.js`), rodado num escopo simulado: o
// arquivo é servido como está, sem passar pelo Vite, então o teste lê o
// mesmo texto que o navegador recebe.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const SOURCE = readFileSync(
  new URL('../public/sw.js', import.meta.url),
  'utf8',
);
const ORIGIN = 'https://vitacare.test';
const ALERT_ID = 'a1e70000-0000-5000-8000-000000000001';

function windowClient(url, { navigateFails = false } = {}) {
  const client = {
    url,
    postMessage: vi.fn(),
    focus: vi.fn(async () => client),
    navigate: vi.fn(async () => {
      if (navigateFails) {
        throw new TypeError('Cliente não controlado.');
      }
      return client;
    }),
  };
  return client;
}

// Escopo do service worker com os eventos guardados para o teste disparar.
function loadWorker({ windows = [] } = {}) {
  const listeners = {};
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type, listener) => {
      listeners[type] = listener;
    },
    skipWaiting: vi.fn(async () => {}),
    registration: { showNotification: vi.fn(async () => {}) },
    clients: {
      claim: vi.fn(async () => {}),
      matchAll: vi.fn(async () => windows),
      openWindow: vi.fn(async () => null),
    },
  };
  new Function('self', SOURCE)(self);

  // Dispara o evento e espera o que ele pôs no `waitUntil`.
  async function dispatch(type, event = {}) {
    const pending = [];
    listeners[type]({
      ...event,
      waitUntil: (promise) => pending.push(promise),
    });
    await Promise.all(pending);
    return pending.length;
  }
  return { self, listeners, dispatch };
}

const pushEvent = (payload) => ({
  data: {
    json: () => (typeof payload === 'string' ? JSON.parse(payload) : payload),
  },
});

describe('service worker do push', () => {
  it('não intercepta requisições nem guarda cache', () => {
    const { listeners } = loadWorker();

    expect(Object.keys(listeners).sort()).toEqual([
      'activate',
      'install',
      'notificationclick',
      'push',
    ]);
    expect(SOURCE).not.toMatch(/caches\./);
  });

  it('assume as janelas abertas logo depois de atualizado', async () => {
    const { self, dispatch } = loadWorker();

    await dispatch('install');
    expect(self.skipWaiting).toHaveBeenCalled();
    expect(await dispatch('activate')).toBe(1);
    expect(self.clients.claim).toHaveBeenCalled();
  });

  it('mostra a notificação com o texto da API, o ícone e o alerta nos dados', async () => {
    const { self, dispatch } = loadWorker();

    const waited = await dispatch(
      'push',
      pushEvent({
        title: 'Alerta crítico',
        body: 'Paciente: Dirce Almeida · Severidade: Crítico',
        notificationId: 'n1',
        alertId: ALERT_ID,
        url: null,
      }),
    );

    expect(waited).toBe(1);
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      'Alerta crítico',
      {
        body: 'Paciente: Dirce Almeida · Severidade: Crítico',
        icon: '/icons/icon-192.png',
        tag: 'n1',
        data: { alertId: ALERT_ID },
      },
    );
  });

  it('mostra uma notificação genérica quando o conteúdo não é JSON', async () => {
    const { self, dispatch } = loadWorker();

    await dispatch('push', pushEvent('isto não é json'));
    await dispatch('push', {});

    const titles = self.registration.showNotification.mock.calls.map(
      ([title]) => title,
    );
    expect(titles).toEqual(['VitaCare', 'VitaCare']);
  });

  it('avisa as janelas abertas para o sino atualizar o contador', async () => {
    const open = windowClient(`${ORIGIN}/pacientes`);
    const { dispatch } = loadWorker({ windows: [open] });

    await dispatch('push', pushEvent({ title: 'Alerta', alertId: ALERT_ID }));

    expect(open.postMessage).toHaveBeenCalledWith({ type: 'vitacare:push' });
  });

  it('ao tocar, foca a janela aberta e leva ao detalhe do alerta', async () => {
    const open = windowClient(`${ORIGIN}/pacientes`);
    const { self, dispatch } = loadWorker({ windows: [open] });
    const notification = { close: vi.fn(), data: { alertId: ALERT_ID } };

    await dispatch('notificationclick', { notification });

    expect(notification.close).toHaveBeenCalled();
    expect(open.focus).toHaveBeenCalled();
    expect(open.navigate).toHaveBeenCalledWith(`${ORIGIN}/alertas/${ALERT_ID}`);
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });

  it('abre uma janela nova sem o app aberto, e a lista de alertas sem alertId', async () => {
    const { self, dispatch } = loadWorker();

    await dispatch('notificationclick', {
      notification: { close: vi.fn(), data: {} },
    });

    expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/alertas`);
  });

  it('abre uma janela nova quando a aberta não aceita navegar', async () => {
    const open = windowClient(`${ORIGIN}/pacientes`, { navigateFails: true });
    const { self, dispatch } = loadWorker({ windows: [open] });

    await dispatch('notificationclick', {
      notification: { close: vi.fn(), data: { alertId: ALERT_ID } },
    });

    expect(self.clients.openWindow).toHaveBeenCalledWith(
      `${ORIGIN}/alertas/${ALERT_ID}`,
    );
  });

  it('codifica o alertId, para um valor forjado não levar a outra rota', async () => {
    const { self, dispatch } = loadWorker();

    await dispatch('notificationclick', {
      notification: { close: vi.fn(), data: { alertId: '../usuarios' } },
    });

    expect(self.clients.openWindow).toHaveBeenCalledWith(
      `${ORIGIN}/alertas/..%2Fusuarios`,
    );
  });
});
