import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { PERMISSIONS as P } from '../constants/permissions.js';
import { NotificationsContext } from '../hooks/useNotifications.js';
import { useSession } from '../hooks/useSession.js';
import { countUnreadNotifications } from '../services/notificationService.js';
import { resyncPush, subscribePushMessages } from '../services/pushService.js';

/**
 * Contador do sino das telas autenticadas (FE-35). É pedido ao abrir a
 * aplicação, a cada navegação, depois de cada leitura e a cada push que o
 * service worker avisa (FE-72); quem não lê alertas (`alerts:read`) não pede
 * nada. Sem consulta repetida por intervalo.
 *
 * Também repete o registro da inscrição de push deste aparelho quando a
 * sessão autenticada começa, para o navegador compartilhado passar a
 * receber só os alertas de quem entrou.
 */
export default function NotificationsProvider({ children }) {
  const { can, status, session } = useSession();
  const userId = session?.user.id;
  const { key } = useLocation();
  const allowed = can(P.ALERTS_READ);
  const [unread, setUnread] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!allowed) {
      return undefined;
    }
    let active = true;
    // Falhar a contagem mantém o último número: o sino é um atalho, e a tela
    // aberta não precisa mostrar o erro dele.
    countUnreadNotifications().then(
      ({ data }) => {
        if (active) {
          setUnread(data.unread);
        }
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [allowed, key, attempt]);

  const refresh = useCallback(() => setAttempt((count) => count + 1), []);

  // O push chega com a tela aberta: o contador sobe sem trocar de tela.
  useEffect(() => {
    if (!allowed) {
      return undefined;
    }
    return subscribePushMessages(refresh);
  }, [allowed, refresh]);

  // Uma vez por usuário e carga da página. A sessão com o termo pendente não
  // tem `alerts:read`, então só a autenticada chega aqui. A falha não chega à
  // tela: o cartão das Configurações mostra o estado quando aberto.
  useEffect(() => {
    if (allowed && status === 'authenticated' && userId) {
      resyncPush().catch(() => {});
    }
  }, [allowed, status, userId]);
  const value = useMemo(() => ({ unread, refresh }), [unread, refresh]);
  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}
