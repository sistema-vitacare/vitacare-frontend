import { Alert, Box, Button, Skeleton, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import SectionCard from '../../components/SectionCard.jsx';
import { apiErrorMessages } from '../../data/apiErrors.js';
import {
  pushErrorContent as errors,
  pushSectionContent as content,
  pushStateContent,
} from '../../data/pushNotifications.js';
import { useResource } from '../../hooks/useResource.js';
import { useSubmit } from '../../hooks/useSubmit.js';
import {
  PUSH_ERRORS,
  disablePush,
  enablePush,
  getPushStatus,
} from '../../services/pushService.js';
import { PUSH_STATES } from '../../utils/webPush.js';

// O código do erro escolhe a mensagem; nem o texto da API nem o do navegador
// chegam à tela.
const ERROR_TEXT = {
  [PUSH_ERRORS.ENDPOINT_NOT_ALLOWED]: errors.endpointNotAllowed,
  [PUSH_ERRORS.FORBIDDEN]: errors.forbidden,
  [PUSH_ERRORS.TERMS_REQUIRED]: errors.termsRequired,
  [PUSH_ERRORS.BROWSER]: errors.browser,
  NETWORK_ERROR: apiErrorMessages.network,
};

const errorText = (error) => ERROR_TEXT[error?.code] ?? errors.unexpected;

const ENABLED = { severity: 'success', text: content.enabled };
const DISABLED = { severity: 'success', text: content.disabled };
const DISMISSED = { severity: 'info', text: content.dismissed };

function StateText({ state }) {
  const { text, steps, ordered } = pushStateContent[state];
  return (
    <Box>
      <Typography variant="body2">{text}</Typography>
      {steps ? (
        <Box
          component={ordered ? 'ol' : 'ul'}
          sx={{ mt: 1, mb: 0, pl: 2.5, display: 'grid', gap: 0.5 }}
        >
          {steps.map((step) => (
            <Typography key={step} component="li" variant="body2">
              {step}
            </Typography>
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

/**
 * Push dos alertas neste aparelho (FE-72): estado do navegador e da API,
 * ativação e desativação. A permissão do navegador é pedida no clique de
 * "Ativar notificações", porque o iOS só a aceita vinda de um gesto. Só
 * aparece para quem lê alertas (`alerts:read`).
 */
export default function PushSection() {
  const status = useResource(getPushStatus);
  const enable = useSubmit(enablePush);
  const disable = useSubmit(disablePush);
  // Estado devolvido pela última ação; vale até uma nova conferência.
  const [changed, setChanged] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const state = changed ?? status.data?.state;

  // `notices` diz, por estado devolvido, o aviso que a ação mostra; o estado
  // sem aviso (permissão negada, push desligado) se explica no próprio texto.
  async function run(action, notices) {
    setFeedback(null);
    const outcome = await action.submit();
    if (outcome.error) {
      setFeedback({ severity: 'error', text: errorText(outcome.error) });
      return;
    }
    const next = outcome.data.state;
    setChanged(next);
    setFeedback(notices[next] ?? null);
  }

  function check() {
    setChanged(null);
    setFeedback(null);
    status.retry();
  }

  const pending =
    enable.status === 'submitting' || disable.status === 'submitting';

  return (
    <Box component="section" aria-label={content.title}>
      <SectionCard title={content.title} subtitle={content.subtitle}>
        {status.status === 'loading' && !changed ? (
          <Box aria-busy="true" aria-label={content.loading}>
            <Skeleton variant="text" width="80%" />
            <Skeleton variant="rounded" width={200} height={36} />
          </Box>
        ) : (
          <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
            {feedback ? (
              <Alert
                severity={feedback.severity}
                onClose={() => setFeedback(null)}
                sx={{ alignSelf: 'stretch' }}
              >
                {feedback.text}
              </Alert>
            ) : null}
            <StateText state={state} />
            {state === PUSH_STATES.AVAILABLE ? (
              <Button
                variant="contained"
                loading={enable.status === 'submitting'}
                disabled={pending}
                onClick={() =>
                  run(enable, {
                    [PUSH_STATES.ACTIVE]: ENABLED,
                    // O pedido do navegador foi fechado sem escolha.
                    [PUSH_STATES.AVAILABLE]: DISMISSED,
                  })
                }
              >
                {content.enable}
              </Button>
            ) : null}
            {state === PUSH_STATES.ACTIVE ? (
              <Button
                variant="outlined"
                loading={disable.status === 'submitting'}
                disabled={pending}
                onClick={() =>
                  run(disable, { [PUSH_STATES.AVAILABLE]: DISABLED })
                }
              >
                {content.disable}
              </Button>
            ) : null}
            {state === PUSH_STATES.ERROR ? (
              <Button variant="outlined" onClick={check}>
                {content.retry}
              </Button>
            ) : null}
          </Stack>
        )}
      </SectionCard>
    </Box>
  );
}
