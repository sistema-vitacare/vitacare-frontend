import { describe, expect, it } from 'vitest';
import {
  PUSH_STATES,
  deviceState,
  isIos,
  isStandalone,
  pushState,
  subscriptionBody,
  urlBase64ToUint8Array,
} from '../../src/utils/webPush.js';

// Chave pública de exemplo do manual da API (`notifications-push-config.md`).
const PUBLIC_KEY =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

describe('urlBase64ToUint8Array', () => {
  it('converte a chave VAPID de 65 bytes, que começa pelo byte 0x04', () => {
    const bytes = urlBase64ToUint8Array(PUBLIC_KEY);

    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(0x04);
  });

  it('lê os caracteres do base64url (- e _) e completa o preenchimento', () => {
    // "-_8" em base64url é "+/8=" em base64: bytes 0xFB 0xFF.
    expect(Array.from(urlBase64ToUint8Array('-_8'))).toEqual([0xfb, 0xff]);
    // Sem preenchimento: "AQ" é "AQ==", um byte só.
    expect(Array.from(urlBase64ToUint8Array('AQ'))).toEqual([1]);
    expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3]);
  });
});

describe('subscriptionBody', () => {
  const json = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    expirationTime: null,
    keys: { p256dh: 'chave-p256dh', auth: 'segredo-auth', extra: 'x' },
  };

  it('envia só o endpoint e as duas chaves, sem expirationTime', () => {
    expect(subscriptionBody(json)).toEqual({
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: 'chave-p256dh', auth: 'segredo-auth' },
    });
  });

  it('lê o toJSON() da inscrição do navegador', () => {
    const subscription = { endpoint: 'ignorado', toJSON: () => json };

    expect(subscriptionBody(subscription)).toEqual({
      endpoint: json.endpoint,
      keys: { p256dh: 'chave-p256dh', auth: 'segredo-auth' },
    });
  });
});

describe('isIos', () => {
  it('reconhece iPhone e iPad, inclusive o iPad que se apresenta como Mac', () => {
    expect(isIos({ userAgent: IPHONE })).toBe(true);
    expect(
      isIos({ userAgent: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 5 }),
    ).toBe(true);
  });

  it('não confunde Android nem o Mac sem toque', () => {
    expect(isIos({ userAgent: ANDROID, platform: 'Linux armv81' })).toBe(false);
    expect(
      isIos({ userAgent: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 0 }),
    ).toBe(false);
  });
});

describe('isStandalone', () => {
  it('vale pelo display-mode do manifesto ou pelo navigator.standalone do iOS', () => {
    expect(isStandalone({ displayModeStandalone: true })).toBe(true);
    expect(isStandalone({ navigatorStandalone: true })).toBe(true);
    expect(
      isStandalone({
        displayModeStandalone: false,
        navigatorStandalone: false,
      }),
    ).toBe(false);
    expect(isStandalone({})).toBe(false);
  });
});

describe('deviceState', () => {
  it('pede a instalação no iOS fora do app da tela de início', () => {
    expect(
      deviceState({ ios: true, standalone: false, supported: false }),
    ).toBe(PUSH_STATES.IOS_REQUIRES_INSTALL);
    // A orientação vale mesmo que um navegador do iOS exponha a API.
    expect(deviceState({ ios: true, standalone: false, supported: true })).toBe(
      PUSH_STATES.IOS_REQUIRES_INSTALL,
    );
  });

  it('diz que não há suporte quando falta service worker, PushManager ou Notification', () => {
    expect(
      deviceState({ ios: false, standalone: false, supported: false }),
    ).toBe(PUSH_STATES.UNSUPPORTED);
    // iOS instalado, mas anterior ao 16.4.
    expect(deviceState({ ios: true, standalone: true, supported: false })).toBe(
      PUSH_STATES.UNSUPPORTED,
    );
  });

  it('não decide nada quando o aparelho pode receber push', () => {
    expect(
      deviceState({ ios: false, standalone: false, supported: true }),
    ).toBeNull();
    expect(
      deviceState({ ios: true, standalone: true, supported: true }),
    ).toBeNull();
  });
});

describe('pushState', () => {
  it('respeita o push desligado no servidor antes da permissão', () => {
    expect(
      pushState({
        serverEnabled: false,
        permission: 'granted',
        subscribed: true,
      }),
    ).toBe(PUSH_STATES.SERVER_DISABLED);
  });

  it('mostra a permissão negada no navegador', () => {
    expect(
      pushState({
        serverEnabled: true,
        permission: 'denied',
        subscribed: false,
      }),
    ).toBe(PUSH_STATES.DENIED);
  });

  it('fica ativo só com a permissão concedida e a inscrição no aparelho', () => {
    expect(
      pushState({
        serverEnabled: true,
        permission: 'granted',
        subscribed: true,
      }),
    ).toBe(PUSH_STATES.ACTIVE);
    expect(
      pushState({
        serverEnabled: true,
        permission: 'granted',
        subscribed: false,
      }),
    ).toBe(PUSH_STATES.AVAILABLE);
    expect(
      pushState({
        serverEnabled: true,
        permission: 'default',
        subscribed: true,
      }),
    ).toBe(PUSH_STATES.AVAILABLE);
  });
});
