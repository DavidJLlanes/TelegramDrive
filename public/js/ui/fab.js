// Botón flotante de Archivos (abajo a la derecha): subir archivos y nueva carpeta. En las demás secciones no aparece.
import { appState, watch } from '../core/store.js';
import { pickFiles } from '../features/uploads/index.js';
import { createFolder } from './actions.js';
import { createFan } from './fan.js';
import { selecting } from './selection.js';

export function createFab() {
  const fan = createFan({ label: 'Añadir', items: [
    { id: 'upload', label: 'Subir archivos', icon: 'upload', run: () => pickFiles() },
    { id: 'folder', label: 'Nueva carpeta', icon: 'folderPlus', run: () => createFolder() },
  ] });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fan.toggle(false); });
  const paint = (s) => { // se aparta fuera de Archivos y mientras se selecciona (la barra de selección ocupa ese sitio)
    const away = s.section !== 'files' || s.results !== null || selecting(s);
    fan.el.classList.toggle('away', away);
    if (away) fan.toggle(false);
  };
  watch(appState, fan.el, paint);
  paint(appState.get());
  return fan.el;
}
