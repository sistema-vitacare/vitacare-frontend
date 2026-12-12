import { afterEach, describe, expect, it } from 'vitest';
import { login } from '../../src/services/authService.js';
import {
  PUSH_ERRORS,
  disablePush,
  enablePush,
  getPushStatus,
  pushSupported,
  resyncPush,
  subscribePushMessages,
} from '../../src/services/pushService.js';
import { PUSH_STATES } from '../../src/utils/webPush.js';
import { apiFailure, apiStub } from '../support/apiStub.js';
import {
  PUSH_ENDPOINT,
  PUSH_KEYS,
  VAPID_PUBLIC_KEY,
  fakePushBrowser,
  resetPushBrowser,
} from '../support/pushBrowser.js';
import { credentialsFor, demoUser } from '../support/fixtures/sessions.js';

const CONFIG = 'GET /notifications/push/config';
const SUBSCRIBE = 'POST /notifications/push-subscriptions';
const REVOKE = 'POST /notifications/push-subscriptions/revoke';
const TOKEN = `token-${demoUser('family').id}`;

function serveConfig(data = { enabled: true, publicKey: VAPID_PUBLIC_KEY }) {
  apiStub().use({ [CONFIG]: () => ({ data, meta: {} }) });
}

function serveSubscribe() {
  apiStub().use({
    [SUBSCRIBE]: () => ({
      data: { id: 'inscricao-1', createdAt: '2026-12-11T12:00:00.000Z' },
      meta: {},
    }),
    [REVOKE]: () => ({ data: null, meta: {} }),
  });
}

async function signIn() {
  await login(credentialsFor('family'));
}

const stateOf = async (promise) => (await promise).data.state;

afterEach(() => {
  resetPushBrowser();
});

describe('pushSupported', () => {
  it('exige service worker, PushManager e Notification', () => {
    expect(pushSupported()).toBe(false);
    fakePushBrowser();
    expect(pushSupported()).toBe(true);
  });
});

describe('getPushStatus', () => {
  it('não pergunta nada à API num navegador sem push', async () => {
    await signIn();

    expect(await stateOf(getPushStatus())).toBe(PUSH_STATES.UNSUPPORTED);
    expect(apiStub().last(CONFIG)).toBeUndefined();
  });

  it('orienta a instalar no iPhone fora do app da tela de início', async () => {
    await signIn();
    fakePushBrowser({ ios: true, standalone: false, supported: false });

    expect(await stateOf(getPushStatus())).toBe(
      PUSH_STATES.IOS_REQUIRES_INSTALL,
    );
  });

  it('segue o fluxo normal no iPhone com o app instalado', async () => {
    await signIn();
    serveConfig();
    fakePushBrowser({ ios: true, standalone: true });

    expect(await stateOf(getPushStatus())).toBe(PUSH_STATES.AVAILABLE);
  });

  it('lê a configuração da API com o token e respeita o push desligado', async () => {
    await signIn();
    serveConfig({ enabled: false, publicKey: null });
    fakePushBrowser();

    expect(await stateOf(getPushStatus())).toBe(PUSH_STATES.SERVER_DISABLED);
    expect(apiStub().last(CONFIG).token).toBe(TOKEN);
  });

  it('mostra a permissão negada e a inscrição ativa', async () => {
    await signIn();
    serveConfig();
    fakePushBrowser({ permission: 'denied' });
    expect(await stateOf(getPushStatus())).toBe(PUSH_STATES.DENIED);

    resetPushBrowser();
    fakePushBrowser({ permission: 'granted', subscribed: true });
    expect(await stateOf(getPushStatus())).toBe(PUSH_STATES.ACTIVE);
  });

  it('devolve o estado de erro quando a configuração não chega', async () => {
    await signIn();
    fakePushBrowser();
    apiStub().fail(CONFIG);
    apiStub().use({ [CONFIG]: () => ({ data: {}, meta: {} }) });

    expect(await stateOf(getPushStatus())).toBe(PUSH_STATES.ERROR);
  });
});

describe('enablePush', () => {
  it('pede a permissão, registra o /sw.js, inscreve com a chave e envia só endpoint e chaves', async () => {
    await signIn();
    serveConfig();
    serveSubscribe();
    const browser = fakePushBrowser();

    expect(await stateOf(enablePush())).toBe(PUSH_STATES.ACTIVE);

    expect(browser.notification.requestPermission).toHaveBeenCalledTimes(1);
    expect(browser.serviceWorker.register).toHaveBeenCalledWith('/sw.js', {
      scope: '/',
    });
    const [options] = browser.pushManager.subscribe.mock.calls[0];
    expect(options.userVisibleOnly).toBe(true);
    expect(options.applicationServerKey).toBeInstanceOf(Uint8Array);
    expect(options.applicationServerKey).toHaveLength(65);
    expect(apiStub().last(SUBSCRIBE)).toMatchObject({
      token: TOKEN,
      body: { endpoint: PUSH_ENDPOINT, keys: PUSH_KEYS },
    });
    expect(apiStub().last(SUBSCRIBE).body).not.toHaveProperty('expirationTime');
  });

  it('pede a permissão antes de qualquer chamada, para não perder o clique no iOS', async () => {
    await signIn();
    serveConfig();
    serveSubscribe();
    const browser = fakePushBrowser();
    const before = apiStub().requests.length;

    const pending = enablePush();

    expect(browser.notification.requestPermission).toHaveBeenCalledTimes(1);
    expect(apiStub().requests.length).toBe(before);
    await pending;
  });

  it('reaproveita a inscrição que o aparelho já tem', async () => {
    await signIn();
    serveConfig();
    serveSubscribe();
    const browser = fakePushBrowser({
      permission: 'granted',
      subscribed: true,
    });

    expect(await stateOf(enablePush())).toBe(PUSH_STATES.ACTIVE);
    expect(browser.pushManager.subscribe).not.toHaveBeenCalled();
    expect(apiStub().last(SUBSCRIBE).body.endpoint).toBe(PUSH_ENDPOINT);
  });

  it('para na permissão negada ou dispensada, sem inscrever', async () => {
    await signIn();
    serveConfig();
    let browser = fakePushBrowser({ requestResult: 'denied' });
    expect(await stateOf(enablePush())).toBe(PUSH_STATES.DENIED);
    expect(browser.serviceWorker.register).not.toHaveBeenCalled();

    resetPushBrowser();
    browser = fakePushBrowser({ requestResult: 'default' });
    expect(await stateOf(enablePush())).toBe(PUSH_STATES.AVAILABLE);
    expect(browser.pushManager.subscribe).not.toHaveBeenCalled();
    expect(apiStub().last(SUBSCRIBE)).toBeUndefined();
  });

  it('não inscreve com o push desligado no servidor', async () => {
    await signIn();
    serveConfig({ enabled: false, publicKey: null });
    const browser = fakePushBrowser();

    expect(await stateOf(enablePush())).toBe(PUSH_STATES.SERVER_DISABLED);
    expect(browser.pushManager.subscribe).not.toHaveBeenCalled();
  });

  it('trata o 409 da inscrição como push desligado e desfaz a inscrição do aparelho', async () => {
    await signIn();
    serveConfig();
    apiStub().use({
      [SUBSCRIBE]: () =>
        apiFailure(409, PUSH_ERRORS.DISABLED, 'Push desligado.'),
    });
    const browser = fakePushBrowser();

    expect(await stateOf(enablePush())).toBe(PUSH_STATES.SERVER_DISABLED);
    expect(browser.state.subscription).toBeNull();
  });

  it('devolve o erro da API com o código e não deixa o aparelho inscrito', async () => {
    await signIn();
    serveConfig();
    apiStub().use({
      [SUBSCRIBE]: () =>
        apiFailure(
          422,
          PUSH_ERRORS.ENDPOINT_NOT_ALLOWED,
          'O endereço de push não pertence a um serviço reconhecido.',
        ),
    });
    const browser = fakePushBrowser();

    await expect(enablePush()).rejects.toMatchObject({
      status: 422,
      code: PUSH_ERRORS.ENDPOINT_NOT_ALLOWED,
    });
    expect(browser.state.subscription).toBeNull();
  });

  it('transforma a falha do navegador num erro com código próprio', async () => {
    await signIn();
    serveConfig();
    fakePushBrowser({
      subscribeError: new DOMException('Registration failed', 'AbortError'),
    });

    await expect(enablePush()).rejects.toMatchObject({
      code: PUSH_ERRORS.BROWSER,
    });
  });
});

describe('disablePush', () => {
  it('revoga na API com o endpoint e depois desinscreve o aparelho', async () => {
    await signIn();
    serveSubscribe();
    const browser = fakePushBrowser({
      permission: 'granted',
      subscribed: true,
    });
    const subscription = browser.state.subscription;

    expect(await stateOf(disablePush())).toBe(PUSH_STATES.AVAILABLE);
    expect(apiStub().last(REVOKE)).toMatchObject({
      token: TOKEN,
      body: { endpoint: PUSH_ENDPOINT },
    });
    expect(subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('conta o 404 como já revogada', async () => {
    await signIn();
    apiStub().use({
      [REVOKE]: () =>
        apiFailure(
          404,
          PUSH_ERRORS.SUBSCRIPTION_NOT_FOUND,
          'Inscrição não encontrada.',
        ),
    });
    const browser = fakePushBrowser({
      permission: 'granted',
      subscribed: true,
    });

    expect(await stateOf(disablePush())).toBe(PUSH_STATES.AVAILABLE);
    expect(browser.state.subscription).toBeNull();
  });

  it('mantém a inscrição quando a revogação falha, para tentar de novo', async () => {
    await signIn();
    apiStub().use({ [REVOKE]: () => ({ data: null, meta: {} }) });
    apiStub().fail(REVOKE);
    const browser = fakePushBrowser({
      permission: 'granted',
      subscribed: true,
    });

    await expect(disablePush()).rejects.toMatchObject({ status: 500 });
    expect(browser.state.subscription).not.toBeNull();
  });

  it('no Sair, usa o token informado e desinscreve mesmo com a revogação falhando', async () => {
    apiStub().use({ [REVOKE]: () => ({ data: null, meta: {} }) });
    apiStub().fail(REVOKE);
    const browser = fakePushBrowser({
      permission: 'granted',
      subscribed: true,
    });

    await disablePush({ token: 'token-do-sair', force: true });

    expect(apiStub().last(REVOKE).token).toBe('token-do-sair');
    expect(browser.state.subscription).toBeNull();
  });

  it('não chama a API sem inscrição no aparelho', async () => {
    await signIn();
    fakePushBrowser({ permission: 'granted' });

    await disablePush();

    expect(apiStub().last(REVOKE)).toBeUndefined();
  });
});

describe('resyncPush', () => {
  it('repete a inscrição quando há permissão e inscrição no aparelho', async () => {
    await signIn();
    serveSubscribe();
    fakePushBrowser({ permission: 'granted', subscribed: true });

    await resyncPush();

    expect(apiStub().last(SUBSCRIBE)).toMatchObject({
      token: TOKEN,
      body: { endpoint: PUSH_ENDPOINT, keys: PUSH_KEYS },
    });
  });

  it('não faz nada sem permissão, sem inscrição ou sem suporte', async () => {
    await signIn();
    serveSubscribe();
    await resyncPush();
    fakePushBrowser({ permission: 'default', subscribed: true });
    await resyncPush();
    resetPushBrowser();
    fakePushBrowser({ permission: 'granted', subscribed: false });
    await resyncPush();

    expect(apiStub().last(SUBSCRIBE)).toBeUndefined();
  });
});

describe('subscribePushMessages', () => {
  it('avisa só as mensagens de push do service worker e cancela a escuta', () => {
    const browser = fakePushBrowser();
    const received = [];

    const stop = subscribePushMessages((data) => received.push(data));
    browser.postMessage({ type: 'outra-coisa' });
    browser.postMessage({ type: 'vitacare:push' });
    stop();
    browser.postMessage({ type: 'vitacare:push' });

    expect(received).toEqual([{ type: 'vitacare:push' }]);
    expect(browser.listenerCount()).toBe(0);
  });

  it('não quebra num navegador sem service worker', () => {
    const stop = subscribePushMessages(() => {});
    expect(() => stop()).not.toThrow();
  });
});
