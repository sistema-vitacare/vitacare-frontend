// Push dos alertas no navegador (Web Push com VAPID), pelas rotas
// `notifications/push*` da API (manual `notifications-push-*.md`, BE-17) e
// pelo service worker `public/sw.js` (FE-72). A API guarda uma inscrição por
// navegador: o mesmo endpoint inscrito por outro usuário passa para quem
// chamou por último, então um navegador recebe push de uma conta só.
import {
  PUSH_STATES,
  deviceState,
  isIos,
  isStandalone,
  pushState,
  subscriptionBody,
  urlBase64ToUint8Array,
} from '../utils/webPush.js';
import { apiGet, apiPost } from './apiClient.js';

export const PUSH_ERRORS = Object.freeze({
  DISABLED: 'NOTIFICATION_PUSH_DISABLED',
  ENDPOINT_NOT_ALLOWED: 'NOTIFICATION_PUSH_ENDPOINT_NOT_ALLOWED',
  SUBSCRIPTION_NOT_FOUND: 'NOTIFICATION_PUSH_SUBSCRIPTION_NOT_FOUND',
  FORBIDDEN: 'AUTH_FORBIDDEN',
  TERMS_REQUIRED: 'TERMS_ACCEPTANCE_REQUIRED',
  // Falha do próprio navegador ao registrar o service worker ou inscrever.
  BROWSER: 'PUSH_BROWSER_FAILURE',
});

/** Tipo da mensagem que o service worker manda às janelas a cada push. */
export const PUSH_MESSAGE = 'vitacare:push';

const WORKER_URL = '/sw.js';
const SCOPE = '/';

const result = (state) => ({ data: { state }, meta: {} });

/** O navegador tem service worker, `PushManager` e `Notification`. */
export function pushSupported() {
  return (
    'serviceWorker' in globalThis.navigator &&
    'PushManager' in globalThis &&
    'Notification' in globalThis
  );
}

function currentDeviceState() {
  const { navigator } = globalThis;
  return deviceState({
    ios: isIos(navigator),
    standalone: isStandalone({
      displayModeStandalone: globalThis.matchMedia?.(
        '(display-mode: standalone)',
      )?.matches,
      navigatorStandalone: navigator.standalone,
    }),
    supported: pushSupported(),
  });
}

// `getRegistration` responde mesmo sem service worker registrado; o `ready`
// esperaria para sempre e prenderia o Sair.
async function currentSubscription() {
  if (!pushSupported()) {
    return null;
  }
  const registration =
    await globalThis.navigator.serviceWorker.getRegistration(SCOPE);
  return registration ? registration.pushManager.getSubscription() : null;
}

function browserFailure() {
  const error = new Error('Falha do navegador ao ativar o push.');
  error.code = PUSH_ERRORS.BROWSER;
  return error;
}

export function getPushConfig() {
  return apiGet('/notifications/push/config');
}

/**
 * Estado do push neste aparelho, para o cartão das Configurações. Não
 * lança: a configuração que não chega vira o estado `error`.
 */
export async function getPushStatus() {
  const device = currentDeviceState();
  if (device) {
    return result(device);
  }
  try {
    const { data } = await getPushConfig();
    const subscription = await currentSubscription();
    return result(
      pushState({
        serverEnabled: Boolean(data.enabled && data.publicKey),
        permission: globalThis.Notification.permission,
        subscribed: Boolean(subscription),
      }),
    );
  } catch {
    return result(PUSH_STATES.ERROR);
  }
}

/**
 * Ativa o push: permissão, service worker, inscrição no serviço de push do
 * navegador e registro na API. Chamado pelo clique do usuário. Devolve o
 * estado final; lança o `ApiError` da API (`422`, `403`) ou um erro de
 * código `PUSH_BROWSER_FAILURE`.
 */
export async function enablePush() {
  const device = currentDeviceState();
  if (device) {
    return result(device);
  }
  // A permissão vem antes de ler a configuração: o Safari do iOS só mostra
  // o pedido quando ele nasce do clique, e esperar a API antes o faria
  // perder o gesto. O cartão só oferece o botão com o push ligado na API.
  const permission = await globalThis.Notification.requestPermission();
  if (permission === 'denied') {
    return result(PUSH_STATES.DENIED);
  }
  if (permission !== 'granted') {
    return result(PUSH_STATES.AVAILABLE);
  }

  const { data: config } = await getPushConfig();
  if (!config.enabled || !config.publicKey) {
    return result(PUSH_STATES.SERVER_DISABLED);
  }

  let subscription;
  try {
    const { serviceWorker } = globalThis.navigator;
    await serviceWorker.register(WORKER_URL, { scope: SCOPE });
    const registration = await serviceWorker.ready;
    subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.publicKey),
      }));
  } catch {
    throw browserFailure();
  }

  try {
    await apiPost(
      '/notifications/push-subscriptions',
      subscriptionBody(subscription),
    );
  } catch (error) {
    // Sem o registro na API, a inscrição do aparelho não recebe nada e
    // faria o cartão mostrar o push como ativo.
    await subscription.unsubscribe().catch(() => false);
    if (error.code === PUSH_ERRORS.DISABLED) {
      return result(PUSH_STATES.SERVER_DISABLED);
    }
    throw error;
  }
  return result(PUSH_STATES.ACTIVE);
}

/**
 * Desativa o push neste aparelho: revoga na API e depois desinscreve o
 * navegador. O `404` quer dizer que a inscrição já estava revogada.
 *
 * Fora do Sair, a falha da revogação mantém a inscrição, para o usuário
 * tentar de novo. No Sair, `token` é o da sessão que acabou de terminar e
 * `force` desinscreve mesmo com a revogação falhando: o aparelho deixa de
 * receber push daquele usuário, e a API descarta a inscrição quando o
 * serviço de push responder que ela não existe mais.
 */
export async function disablePush({ token, force = false } = {}) {
  const subscription = await currentSubscription();
  if (!subscription) {
    return result(PUSH_STATES.AVAILABLE);
  }
  try {
    await apiPost(
      '/notifications/push-subscriptions/revoke',
      { endpoint: subscription.endpoint },
      token ? { token } : undefined,
    );
  } catch (error) {
    if (error.code !== PUSH_ERRORS.SUBSCRIPTION_NOT_FOUND && !force) {
      throw error;
    }
  }
  await subscription.unsubscribe();
  return result(PUSH_STATES.AVAILABLE);
}

/**
 * Repete o registro da inscrição deste aparelho, que é idempotente na API.
 * Depois do login, ele passa ao usuário da sessão a inscrição que o
 * navegador já tinha, mesmo que fosse de outra conta. Só chamar com a
 * sessão autenticada e `alerts:read`.
 */
export async function resyncPush() {
  if (
    currentDeviceState() ||
    globalThis.Notification.permission !== 'granted'
  ) {
    return;
  }
  const subscription = await currentSubscription();
  if (subscription) {
    await apiPost(
      '/notifications/push-subscriptions',
      subscriptionBody(subscription),
    );
  }
}

/**
 * Escuta as mensagens de push que o service worker manda às janelas abertas.
 * Devolve a função que cancela a escuta.
 */
export function subscribePushMessages(listener) {
  const { serviceWorker } = globalThis.navigator;
  if (!serviceWorker) {
    return () => {};
  }
  const handler = (event) => {
    if (event.data?.type === PUSH_MESSAGE) {
      listener(event.data);
    }
  };
  serviceWorker.addEventListener('message', handler);
  return () => serviceWorker.removeEventListener('message', handler);
}
