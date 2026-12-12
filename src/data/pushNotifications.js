// Textos do push dos alertas neste aparelho (FE-72): o cartão das
// Configurações, o item do menu do usuário e as mensagens de erro, que nunca
// mostram o texto técnico do navegador ou da API.
import { PUSH_STATES } from '../utils/webPush.js';

export const pushSectionContent = {
  title: 'Notificações neste aparelho',
  subtitle:
    'Os alertas dos seus pacientes chegam como notificação, mesmo com o VitaCare fechado.',
  menuItem: 'Notificações neste aparelho',
  enable: 'Ativar notificações',
  disable: 'Desativar notificações',
  retry: 'Tentar de novo',
  loading: 'Conferindo as notificações deste aparelho',
  enabled: 'Notificações ativadas neste aparelho.',
  disabled: 'Notificações desativadas neste aparelho.',
  dismissed:
    'A permissão não foi concedida. Toque em "Ativar notificações" de novo para escolher "Permitir".',
};

/**
 * Explicação de cada estado (`PUSH_STATES`): `text` e, quando o usuário
 * precisa agir fora do VitaCare, os passos em `steps`, numerados quando
 * `ordered`.
 */
export const pushStateContent = {
  [PUSH_STATES.AVAILABLE]: {
    text: 'Este aparelho ainda não recebe as notificações. Ao ativar, o navegador pede a sua permissão.',
  },
  [PUSH_STATES.ACTIVE]: {
    text: 'Este aparelho recebe as notificações dos alertas. Tocar numa delas abre o alerta.',
  },
  [PUSH_STATES.IOS_REQUIRES_INSTALL]: {
    text: 'No iPhone e no iPad, as notificações só funcionam com o VitaCare instalado na tela de início (iOS 16.4 ou mais novo):',
    ordered: true,
    steps: [
      'No Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início".',
      'Abra o VitaCare pelo ícone criado e entre de novo.',
      'Volte a Configurações e toque em "Ativar notificações".',
    ],
  },
  [PUSH_STATES.DENIED]: {
    text: 'As notificações do VitaCare estão bloqueadas neste navegador. Para liberar:',
    steps: [
      'No computador, clique no ícone ao lado do endereço do site, em Notificações, e escolha "Permitir".',
      'No Android, toque nos três pontos do Chrome, em Configurações, "Configurações do site" e Notificações, e permita o VitaCare.',
      'No iPhone, abra Ajustes, Notificações e VitaCare, e ligue "Permitir Notificações".',
      'Depois, volte a esta tela.',
    ],
  },
  [PUSH_STATES.SERVER_DISABLED]: {
    text: 'As notificações no aparelho não estão disponíveis no momento. Os alertas continuam no sino e na tela de alertas.',
  },
  [PUSH_STATES.UNSUPPORTED]: {
    text: 'Este navegador não recebe notificações. Use uma versão atual do Chrome, do Edge, do Firefox ou do Safari.',
  },
  [PUSH_STATES.ERROR]: {
    text: 'Não foi possível conferir as notificações deste aparelho.',
  },
};

/**
 * Falhas ao ativar ou desativar. O cartão escolhe a mensagem pelo código do
 * erro; a falha de rede usa a mensagem comum (`apiErrors.js`).
 */
export const pushErrorContent = {
  endpointNotAllowed:
    'Este navegador usa um serviço de notificações que o VitaCare não aceita. Use uma versão atual do Chrome, do Edge, do Firefox ou do Safari.',
  forbidden: 'O seu perfil não recebe notificações de alertas.',
  termsRequired: 'Aceite o termo de uso vigente para ativar as notificações.',
  browser:
    'O navegador não conseguiu ativar as notificações neste aparelho. Tente de novo em instantes.',
  unexpected: 'Não foi possível concluir agora. Tente de novo em instantes.',
};
