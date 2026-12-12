// Navegador com push simulado: service worker, PushManager, Notification e o
// modo de exibição do app. O jsdom não tem nenhum deles, então, sem este
// substituto, o push sempre aparece como "não suportado".
import { vi } from 'vitest';

export const PUSH_ENDPOINT =
  'https://fcm.googleapis.com/fcm/send/aparelho-teste';
export const PUSH_KEYS = Object.freeze({
  p256dh:
    'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
});
// Chave pública de exemplo do manual da API.
export const VAPID_PUBLIC_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

export const IPHONE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

const cleanups = [];

function defineOn(target, key, value) {
  const own = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, value });
  cleanups.push(() => {
    if (own) {
      Object.defineProperty(target, key, own);
    } else {
      delete target[key];
    }
  });
}

function makeSubscription(state) {
  const subscription = {
    endpoint: PUSH_ENDPOINT,
    // O toJSON() real traz expirationTime, que a API recusa.
    toJSON: () => ({
      endpoint: PUSH_ENDPOINT,
      expirationTime: null,
      keys: { ...PUSH_KEYS },
    }),
    unsubscribe: vi.fn(async () => {
      state.subscription = null;
      return true;
    }),
  };
  return subscription;
}

/**
 * Instala o navegador simulado. `permission` é a permissão atual,
 * `requestResult` a resposta ao pedido, `subscribed` diz se o aparelho já
 * está inscrito, `ios` e `standalone` simulam o iPhone dentro ou fora do app
 * instalado, e `supported: false` tira as APIs de push. Devolve o estado e os
 * dublês para o teste conferir.
 */
export function fakePushBrowser({
  permission = 'default',
  requestResult = 'granted',
  subscribed = false,
  ios = false,
  standalone = false,
  supported = true,
  subscribeError = null,
} = {}) {
  const state = { permission, subscription: null, registered: subscribed };
  if (subscribed) {
    state.subscription = makeSubscription(state);
  }
  const listeners = new Set();

  const pushManager = {
    getSubscription: vi.fn(async () => state.subscription),
    subscribe: vi.fn(async () => {
      if (subscribeError) {
        throw subscribeError;
      }
      state.subscription = makeSubscription(state);
      return state.subscription;
    }),
  };
  const registration = { pushManager };
  const serviceWorker = {
    register: vi.fn(async () => {
      state.registered = true;
      return registration;
    }),
    get ready() {
      return Promise.resolve(registration);
    },
    getRegistration: vi.fn(async () =>
      state.registered ? registration : undefined,
    ),
    addEventListener: (type, listener) => {
      if (type === 'message') {
        listeners.add(listener);
      }
    },
    removeEventListener: (type, listener) => {
      if (type === 'message') {
        listeners.delete(listener);
      }
    },
  };
  const notification = {
    get permission() {
      return state.permission;
    },
    requestPermission: vi.fn(async () => {
      state.permission = requestResult;
      return requestResult;
    }),
  };

  if (supported) {
    defineOn(window.navigator, 'serviceWorker', serviceWorker);
    vi.stubGlobal('PushManager', function PushManager() {});
    vi.stubGlobal('Notification', notification);
  }
  if (ios) {
    defineOn(window.navigator, 'userAgent', IPHONE_USER_AGENT);
    defineOn(window.navigator, 'standalone', standalone);
  }
  // O substituto de largura de tela (`viewport.js`) casaria qualquer consulta
  // sem largura, inclusive o modo de exibição. O `renderPage` o instala
  // depois deste fake, então a consulta do modo de exibição é desviada num
  // acessor, que sobrevive à troca.
  const previous = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  let inner = window.matchMedia;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    get: () => (query) =>
      query.includes('display-mode')
        ? { matches: standalone, media: query }
        : inner?.(query),
    set: (value) => {
      inner = value;
    },
  });
  cleanups.push(() => {
    if (previous) {
      Object.defineProperty(window, 'matchMedia', previous);
    } else {
      delete window.matchMedia;
    }
  });

  return {
    state,
    pushManager,
    serviceWorker,
    notification,
    /** Mensagem do service worker para as janelas abertas. */
    postMessage: (data) => listeners.forEach((listener) => listener({ data })),
    listenerCount: () => listeners.size,
  };
}

/** Desfaz o navegador simulado; os globais saem pelo `vi.unstubAllGlobals`. */
export function resetPushBrowser() {
  while (cleanups.length > 0) {
    cleanups.pop()();
  }
}
