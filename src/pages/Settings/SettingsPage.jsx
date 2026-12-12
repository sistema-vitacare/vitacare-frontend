import { Alert, Box, Button, Stack } from '@mui/material';
import { useState } from 'react';
import DefinitionList from '../../components/DefinitionList.jsx';
import OrganizationFormDialog from '../../components/OrganizationFormDialog.jsx';
import PageHeader from '../../components/PageHeader.jsx';
import ResourceState from '../../components/ResourceState.jsx';
import SectionCard from '../../components/SectionCard.jsx';
import { PERMISSIONS as P } from '../../constants/permissions.js';
import { organizationFieldLabels } from '../../data/organizationFields.js';
import {
  organizationSectionContent,
  settingsContent as content,
} from '../../data/settingsPages.js';
import { useResource } from '../../hooks/useResource.js';
import { useSession } from '../../hooks/useSession.js';
import {
  getOwnOrganization,
  getOwnPlan,
  updateOwnOrganization,
} from '../../services/organizationService.js';
import PlanSection from './PlanSection.jsx';
import PushSection from './PushSection.jsx';

const FIELDS = ['code', 'tradeName', 'legalName', 'document', 'phone', 'email'];
const noLoad = () => Promise.resolve({ data: null, meta: {} });

function OrganizationSection({ organization, onEdit }) {
  const { title, edit } = organizationSectionContent;
  return (
    <Box component="section" aria-label={title}>
      <SectionCard
        title={title}
        action={
          onEdit ? (
            <Button variant="outlined" onClick={onEdit}>
              {edit}
            </Button>
          ) : null
        }
      >
        <DefinitionList
          rows={FIELDS.map((field) => [
            organizationFieldLabels[field],
            organization[field] || content.none,
          ])}
        />
      </SectionCard>
    </Box>
  );
}

/**
 * Configurações (UC04, Figura 46), em seções empilhadas, cada uma com a
 * permissão dela: dados da organização da sessão (`organization:read`),
 * plano e uso com a solicitação de mudança (`plan:read`) e as notificações
 * neste aparelho (`alerts:read`, FE-72). O administrador da plataforma vê
 * só a organização dele; o profissional, o cuidador e o familiar, só as
 * notificações.
 */
export default function SettingsPage() {
  const { can } = useSession();
  const organization = useResource(
    can(P.ORGANIZATION_READ) ? getOwnOrganization : noLoad,
  );
  const plan = useResource(can(P.PLAN_READ) ? getOwnPlan : noLoad);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState(null);

  // A situação mudada por outra pessoa chega como aviso de atenção; o que a
  // própria tela fez, como sucesso.
  function planChanged(text, severity = 'success') {
    setNotice({ text, severity });
    plan.retry();
  }

  return (
    <>
      <PageHeader title={content.title} />
      <Stack spacing={2.5}>
        {notice ? (
          <Alert severity={notice.severity} onClose={() => setNotice(null)}>
            {notice.text}
          </Alert>
        ) : null}
        {can(P.ORGANIZATION_READ) ? (
          <ResourceState resource={organization}>
            {(data) => (
              <OrganizationSection
                organization={data}
                onEdit={
                  can(P.ORGANIZATION_UPDATE) ? () => setEditing(true) : null
                }
              />
            )}
          </ResourceState>
        ) : null}
        {can(P.PLAN_READ) ? (
          <ResourceState resource={plan}>
            {(data, meta) => (
              <PlanSection data={data} meta={meta} onChanged={planChanged} />
            )}
          </ResourceState>
        ) : null}
        {can(P.ALERTS_READ) ? <PushSection /> : null}
      </Stack>

      {editing ? (
        <OrganizationFormDialog
          organization={organization.data}
          save={updateOwnOrganization}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setNotice({
              text: organizationSectionContent.saved,
              severity: 'success',
            });
            organization.retry();
          }}
        />
      ) : null}
    </>
  );
}
