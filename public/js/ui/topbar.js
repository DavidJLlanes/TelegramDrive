import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { topLead, topTitle } from './compact-head.js';
import { toggleFind } from './search-bar.js';
import { navigateTrash } from '../core/router.js';
import { api } from '../core/api.js';
import { menuViews, navigateView } from '../core/views.js';
import { watchSync } from '../core/drive.js';
import { onInstallAvailable, promptInstall, isStandalone } from '../pwa/register.js';
import { pickFiles } from '../features/uploads/index.js';
import { openMenu } from './menu.js';
import { pop } from './pop.js';
import { toast, toastError } from './toast.js';
import { offlineTracks } from '../core/offline.js';
import { manageShares } from './share-dialog.js';

export function renderTopbar({ onLogout }) {
  let canInstall = false;
  onInstallAvailable((available) => { canInstall = available && !isStandalone(); });

  const sync = async () => {
    try { await api.refresh(); toast('Sincronizando con Telegram…'); watchSync(); } catch (e) { toastError(e); }
  };
  const overflow = (e) => openMenu(e.currentTarget, [
    { label: 'Sincronizar con Telegram', icon: 'refresh', run: sync },
    { label: 'Subir carpeta', icon: 'folderPlus', run: () => pickFiles({ directory: true }) },
    { label: 'Enlaces compartidos', icon: 'link', run: manageShares },
    ...(canInstall ? [{ label: 'Instalar aplicación', icon: 'install', run: promptInstall }] : []),
    'sep',
    ...menuViews('more').map((v) => ({ label: v.label, icon: v.icon, run: () => navigateView(v.id) })), // configuración y demás ajustes
    { label: 'Papelera', icon: 'trash', run: navigateTrash },
    'sep',
    { label: 'Cerrar sesión', icon: 'logout', run: () => onLogout() },
    ...(offlineTracks().length ? [{ label: 'Cerrar sesión y borrar música guardada', icon: 'trash', danger: true, run: () => onLogout({ wipe: true }) }] : []),
  ]);

  return h('header', { class: 'topbar' },
    topLead(), topTitle(),
    // Música en el móvil: la lupa muestra el campo que filtra la lista
    h('button', { class: 'top-find', type: 'button', 'aria-label': 'Filtrar esta lista', onclick: toggleFind }, icon('search')),
    // Botón de menú: tres líneas que se convierten en una ✕ mientras el menú está abierto (aria-expanded lo pone menu.js)
    h('button', {
      class: 'menu-toggle pop-fx', type: 'button', 'aria-label': 'Menú', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
      onclick: (e) => { const b = e.currentTarget; pop(b); overflow({ currentTarget: b }); },
    }, h('span', { class: 'mt-lines', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'))));
}
