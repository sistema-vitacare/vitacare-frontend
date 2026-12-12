import {
  Avatar,
  Box,
  ButtonBase,
  IconButton,
  ListItemIcon,
  Menu,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import {
  CaretDown,
  DeviceMobile,
  Key,
  List,
  MagnifyingGlass,
  SignOut,
} from '@phosphor-icons/react';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { PERMISSIONS as P } from '../constants/permissions.js';
import { PATHS, patientSearch } from '../constants/routes.js';
import { changePasswordContent } from '../data/access.js';
import { shellContent } from '../data/navigation.js';
import { topBarSearchContent } from '../data/patientList.js';
import { pushSectionContent } from '../data/pushNotifications.js';
import { profileLabels } from '../data/profiles.js';
import { useSession } from '../hooks/useSession.js';
import { initials } from '../utils/initials.js';
import ChangePasswordDialog from './ChangePasswordDialog.jsx';
import NotificationBell from './NotificationBell.jsx';

// Busca de pacientes: leva à listagem com o termo, que a própria listagem lê
// (o CPF pelo estado da rota, fora do endereço). Fica escondida no celular,
// onde a listagem tem a dela.
function PatientSearch() {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');

  function handleSubmit(event) {
    event.preventDefault();
    const { to, state } = patientSearch(term);
    navigate(to, { state });
  }

  return (
    <Box
      component="form"
      role="search"
      onSubmit={handleSubmit}
      sx={{ display: { xs: 'none', md: 'block' }, width: 340 }}
    >
      <TextField
        type="search"
        size="small"
        fullWidth
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        placeholder={topBarSearchContent.placeholder}
        slotProps={{
          htmlInput: { 'aria-label': topBarSearchContent.label },
          input: {
            startAdornment: (
              <Box
                component="span"
                sx={{ display: 'flex', mr: 1, color: 'text.secondary' }}
              >
                <MagnifyingGlass size={18} aria-hidden="true" />
              </Box>
            ),
          },
        }}
      />
    </Box>
  );
}

/**
 * Barra superior do layout autenticado: botão do menu recolhível (quando
 * `onOpenMenu` existe), símbolo da marca no celular e menu do usuário com
 * "Alterar senha" e o Sair, presentes em todos os layouts e perfis. Quem lê
 * alertas tem também "Notificações neste aparelho", que leva ao cartão das
 * Configurações: o menu do usuário é o caminho que existe em todos os
 * layouts, inclusive na barra inferior do cuidador.
 */
export default function TopBar({ onOpenMenu, showBrand }) {
  const { session, signOut, can } = useSession();
  const [anchor, setAnchor] = useState(null);
  const [changingPassword, setChangingPassword] = useState(false);
  const menuId = useId();
  const navigate = useNavigate();
  const { user } = session;

  function openPushSettings() {
    setAnchor(null);
    navigate(PATHS.SETTINGS);
  }

  function openChangePassword() {
    setAnchor(null);
    setChangingPassword(true);
  }

  function handleSignOut() {
    setAnchor(null);
    signOut();
  }

  return (
    <Box
      component="header"
      sx={(theme) => ({
        position: 'sticky',
        top: 0,
        zIndex: theme.zIndex.appBar,
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        px: { xs: 2, md: 4 },
        py: 1.5,
        bgcolor: alpha(theme.palette.background.default, 0.85),
        backdropFilter: 'blur(12px)',
        borderBottom: 1,
        borderColor: 'divider',
      })}
    >
      {onOpenMenu ? (
        <IconButton
          aria-label={shellContent.openMenu}
          onClick={onOpenMenu}
          edge="start"
        >
          <List size={22} aria-hidden="true" />
        </IconButton>
      ) : null}
      {showBrand ? (
        <Box
          component="img"
          src="/logo-mark.png"
          alt=""
          sx={{ height: 24, display: 'block' }}
        />
      ) : null}
      {can(P.PATIENTS_READ) ? <PatientSearch /> : null}
      <Box sx={{ flex: 1 }} />
      {can(P.ALERTS_READ) ? <NotificationBell /> : null}
      <ButtonBase
        aria-haspopup="menu"
        aria-controls={anchor ? menuId : undefined}
        aria-expanded={anchor ? 'true' : undefined}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{
          gap: 1.25,
          px: 1,
          py: 0.5,
          borderRadius: 1,
          textAlign: 'left',
          minWidth: 0,
        }}
      >
        <Avatar
          aria-hidden="true"
          sx={{
            width: 36,
            height: 36,
            bgcolor: 'primary.light',
            color: 'primary.dark',
            fontSize: '0.875rem',
            fontWeight: 700,
          }}
        >
          {initials(user.name)}
        </Avatar>
        <Box sx={{ minWidth: 0, maxWidth: { xs: 140, sm: 220 } }}>
          <Typography
            variant="body2"
            noWrap
            sx={{ fontWeight: 650, lineHeight: 1.3 }}
          >
            {user.name}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ display: { xs: 'none', sm: 'block' } }}
          >
            {profileLabels[user.profile.code]}
          </Typography>
        </Box>
        <CaretDown size={16} aria-hidden="true" />
      </ButtonBase>
      <Menu
        id={menuId}
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        {can(P.ALERTS_READ) ? (
          <MenuItem onClick={openPushSettings}>
            <ListItemIcon>
              <DeviceMobile size={20} aria-hidden="true" />
            </ListItemIcon>
            {pushSectionContent.menuItem}
          </MenuItem>
        ) : null}
        <MenuItem onClick={openChangePassword}>
          <ListItemIcon>
            <Key size={20} aria-hidden="true" />
          </ListItemIcon>
          {changePasswordContent.menuItem}
        </MenuItem>
        <MenuItem onClick={handleSignOut}>
          <ListItemIcon>
            <SignOut size={20} aria-hidden="true" />
          </ListItemIcon>
          {shellContent.signOut}
        </MenuItem>
      </Menu>
      {changingPassword ? (
        <ChangePasswordDialog onClose={() => setChangingPassword(false)} />
      ) : null}
    </Box>
  );
}
