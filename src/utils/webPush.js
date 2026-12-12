// Regras puras do push do navegador (FE-72): conversão da chave VAPID, corpo
// da inscrição que a API aceita e estado que o cartão "Notificações neste
// aparelho" mostra. O acesso ao navegador e à API fica em
// `src/services/pushService.js`.

/** Estados do push neste aparelho, na ordem em que são conferidos. */
export const PUSH_STATES = Object.freeze({
  UNSUPPORTED: 'unsupported',
  IOS_REQUIRES_INSTALL: 'ios_requires_install',
  SERVER_DISABLED: 'server_disabled',
  DENIED: 'denied',
  AVAILABLE: 'available',
  ACTIVE: 'active',
  ERROR: 'error',
});

/**
 * Chave pública VAPID em base64url (`GET /notifications/push/config`) como
 * `Uint8Array`, o formato que todos os navegadores aceitam em
 * `applicationServerKey`; o Safari recusa o texto.
 */
export function urlBase64ToUint8Array(value) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

/**
 * Corpo de `POST /notifications/push-subscriptions`: só `endpoint` e as duas
 * chaves. O `toJSON()` do navegador traz `expirationTime`, e a API responde
 * `422` a qualquer propriedade a mais.
 */
export function subscriptionBody(subscription) {
  const json =
    typeof subscription.toJSON === 'function'
      ? subscription.toJSON()
      : subscription;
  return {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
  };
}

/**
 * iPhone, iPod ou iPad. O iPad com iPadOS 13 ou mais novo se apresenta como
 * Mac; o que o separa do Mac é a tela de toque.
 */
export function isIos({ userAgent = '', platform = '', maxTouchPoints = 0 }) {
  if (/iPad|iPhone|iPod/.test(userAgent)) {
    return true;
  }
  return platform === 'MacIntel' && maxTouchPoints > 1;
}

/**
 * App aberto pelo ícone da tela de início: o `display-mode` do manifesto ou,
 * no iOS, o `navigator.standalone`.
 */
export function isStandalone({ displayModeStandalone, navigatorStandalone }) {
  return displayModeStandalone === true || navigatorStandalone === true;
}

/**
 * Estado que o próprio aparelho decide, antes de perguntar à API; `null`
 * quando ele pode receber push. No iOS, o push só existe no app instalado
 * (iOS 16.4 ou mais novo): fora dele, a orientação é instalar, e não um
 * erro.
 */
export function deviceState({ ios, standalone, supported }) {
  if (ios && !standalone) {
    return PUSH_STATES.IOS_REQUIRES_INSTALL;
  }
  if (!supported) {
    return PUSH_STATES.UNSUPPORTED;
  }
  return null;
}

/**
 * Estado com a configuração da API, a permissão do navegador
 * (`Notification.permission`) e a inscrição do aparelho.
 */
export function pushState({ serverEnabled, permission, subscribed }) {
  if (!serverEnabled) {
    return PUSH_STATES.SERVER_DISABLED;
  }
  if (permission === 'denied') {
    return PUSH_STATES.DENIED;
  }
  if (permission === 'granted' && subscribed) {
    return PUSH_STATES.ACTIVE;
  }
  return PUSH_STATES.AVAILABLE;
}
