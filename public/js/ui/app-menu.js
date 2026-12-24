// Menú general de la aplicación. Lo abren el botón de la barra superior y, en móvil y tableta, también el de la barra inferior.
import { h } from '../core/dom.js';
import { api } from '../core/api.js';
import { menuViews, navigateView } from '../core/views.js';
import { watchSync } from '../core/drive.js';
import { navigateTrash } from '../core/router.js';
import { offlineTracks } from '../core/offline.js';
import { onInstallAvailable, promptInstall, isStandalone } from '../pwa/register.js';
import { pickFiles } from '../features/uploads/index.js';
import { openMenu } from './menu.js';
import { toast, toastError } from './toast.js';
import { manageShares } from './share-dialog.js';

let canInstall = false;
onInstallAvailable((available) => { canInstall = available && !isStandalone(); });

const sync = async () => {
  try { await api.refresh(); toast('Sincronizando con Telegram…'); watchSync(); } catch (e) { toastError(e); }
};
/** Abre el menú junto a `anchor` (como hoja en el móvil); volver a pulsarlo lo cierra. */
export const openAppMenu = (anchor, onLogout, head) => openMenu(anchor, [
  { label: 'Sincronizar con Telegram', icon: 'refresh', run: sync },
  { label: 'Subir carpeta', icon: 'folderPlus', run: () => pickFiles({ directory: true }) },
  { label: 'Enlaces compartidos', icon: 'link', run: manageShares },
  ...(canInstall ? [{ label: 'Instalar aplicación', icon: 'install', run: promptInstall }] : []),
  'sep',
  ...menuViews('more').map((v) => ({ label: v.label, icon: v.icon, run: () => navigateView(v.id) })), // configuración y demás ajustes
  { label: 'Papelera', icon: 'trash', run: navigateTrash },
  'sep',
  ...(offlineTracks().length ? [{ label: 'Cerrar sesión y borrar música guardada', icon: 'trash', danger: true, run: () => onLogout({ wipe: true }) }] : []),
  { label: 'Cerrar sesión', icon: 'logout', run: () => onLogout() }, // siempre la última: en el móvil comparte fila con la ✕
], head);

/** Tres líneas que se convierten en ✕ mientras el menú está abierto (aria-expanded lo pone menu.js). */
export const menuLines = () => h('span', { class: 'mt-lines', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
