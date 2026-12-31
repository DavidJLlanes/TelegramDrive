// Acciones sobre archivos y carpetas (renombrar, mover, papelera, descargar, compartir).
import { api } from '../core/api.js';
import { reload, refreshStats } from '../core/drive.js';
import { appState } from '../core/store.js';
import { navigate } from '../core/router.js';
import { pickFolder, promptText, confirmDialog } from './modal.js';
import { toast, toastError } from './toast.js';
import { openFile } from '../players/viewer.js';
import { download, downloadZip } from './download.js';
import { saveAs } from './save-as.js';
import { playFolder } from '../core/playback.js';
import { editTagsBulk } from './tag-editor.js';
import { audioItems } from './audio-actions.js';
import { shareItem } from './share-dialog.js';
import { pickFolderStyle } from './folder-color.js';
import { rescanCovers } from './cover-rescan.js';
import { chooseFolderImage, removeFolderImages } from './folder-image.js';
import { canGroup, chooseGroup } from '../features/folder-groups/actions.js';
import { extraFileMenu } from '../core/explorer-ext.js';

async function guarded(fn, okMessage) {
  try {
    await fn();
    if (okMessage) toast(okMessage, { type: 'ok' });
    await reload();
    refreshStats();
  } catch (err) { toastError(err); }
}

/** Envía a la papelera con la opción de deshacer al momento. */
async function trash(label, remove, destroy) {
  try {
    const restoreBody = await remove();
    toast(`«${label}» enviado a la papelera`, { action: { label: 'Deshacer', run: () => guarded(() => api.restore(restoreBody)) } });
    await reload();
    refreshStats();
  } catch (err) {
    if (err.code === 'EDIT_EXPIRED' && destroy) return destroyInstead(label, destroy);
    toastError(err);
  }
}

/** Telegram no deja editar mensajes de más de 48 h, así que no se puede marcar como «en la papelera»: se ofrece borrarlo del todo. */
async function destroyInstead(label, destroy) {
  const ok = await confirmDialog({
    title: 'No se puede enviar a la papelera',
    message: `«${label}» lleva más de 48 horas en Telegram y este ya no permite modificarlo, así que no puede pasar por la papelera. ¿Eliminarlo definitivamente? No se podrá recuperar.`,
    confirmLabel: 'Eliminar definitivamente',
  });
  if (ok) await guarded(destroy, `«${label}» eliminado`);
}

export function fileMenu(file, siblings) {
  return [
    { label: 'Abrir', icon: 'play', run: () => openFile(file, siblings) },
    ...(file.kind === 'audio' ? audioItems(file) : []),
    'sep',
    { label: 'Guardar como…', more: true, icon: 'download', run: () => saveAs(file) },
    { label: 'Descargar', quick: 'Descargar', icon: 'download', run: () => download(file) },
    { label: 'Compartir enlace…', quick: 'Compartir', icon: 'share', run: () => shareItem({ kind: 'file', target: file.id, label: file.name }) },
    'sep',
    { label: 'Renombrar', icon: 'edit', run: async () => {
      const name = await promptText({ title: 'Renombrar archivo', label: 'Nombre', value: file.name });
      if (name && name !== file.name) guarded(() => api.renameFile(file.id, name), 'Renombrado');
    } },
    { label: 'Mover a…', icon: 'move', run: async () => {
      const target = await pickFolder({ title: `Mover "${file.name}"` });
      if (target !== null && target !== file.parent) guarded(() => api.moveFile(file.id, target), 'Movido');
    } },
    ...extraFileMenu(file),
    'sep',
    { label: 'Enviar a la papelera', icon: 'trash', danger: true, run: () => trash(file.name, async () => { await api.deleteFile(file.id); return { files: [file.id] }; }, () => api.bulk({ action: 'delete', files: [file.id] })) },
  ];
}

export function folderMenu(folder) {
  return [
    { label: 'Abrir', icon: 'folder', run: () => navigate(folder.path) },
    ...(folder.music === false ? [] : [
      { label: 'Reproducir música', quick: 'Reproducir', icon: 'play', run: () => playFolder(folder.path) },
      { label: 'Reproducir en aleatorio', quick: 'Aleatorio', icon: 'shuffle', run: () => playFolder(folder.path, { shuffle: true }) },
      { label: 'Releer carátulas…', more: true, icon: 'image', run: () => rescanCovers(folder.path) },
    ]),
    'sep',
    { label: 'Imagen de la carpeta…', icon: 'image', run: () => chooseFolderImage([folder]) },
    ...(folder.image ? [{ label: 'Quitar imagen', icon: 'close', run: () => removeFolderImages([folder]) }] : []),
    { label: 'Color e icono…', icon: 'palette', run: async () => {
      const style = await pickFolderStyle(folder);
      if (style && (style.color !== (folder.color ?? -1) || style.icon !== (folder.icon || ''))) guarded(() => api.setFolderStyle(folder.path, style), 'Carpeta actualizada');
    } },
    ...(canGroup() && appState.get().folders.some((f) => f.id === folder.id) ? [{ label: 'Grupo…', icon: 'separator', run: () => chooseGroup([folder]) }] : []),
    { label: 'Editar etiquetas de la carpeta…', more: true, icon: 'tag', run: () => editTagsBulk({ folders: [folder.path] }) },
    { label: 'Descargar como ZIP', quick: 'Descargar', icon: 'archive', run: () => downloadZip({ path: folder.path }) },
    { label: 'Compartir como ZIP…', quick: 'Compartir', icon: 'share', run: () => shareItem({ kind: 'folder', target: folder.path, label: folder.name }) },
    'sep',
    { label: 'Renombrar', icon: 'edit', run: async () => {
      const name = await promptText({ title: 'Renombrar carpeta', label: 'Nombre', value: folder.name });
      if (name && name !== folder.name) guarded(() => api.renameFolder(folder.path, name), 'Renombrada');
    } },
    { label: 'Mover a…', icon: 'move', run: async () => {
      const target = await pickFolder({ title: `Mover "${folder.name}"`, exclude: folder.path });
      if (target !== null) guarded(() => api.moveFolder(folder.path, target), 'Movida');
    } },
    'sep',
    { label: 'Enviar a la papelera', icon: 'trash', danger: true, run: () => trash(folder.name, async () => ({ folders: [(await api.deleteFolder(folder.path)).id] })) },
  ];
}

export async function createFolder() {
  const name = await promptText({ title: 'Nueva carpeta', label: 'Nombre de la carpeta', confirmLabel: 'Crear' });
  if (name) guarded(() => api.createFolder(appState.get().path, name), 'Carpeta creada');
}

/** Mismas acciones que el menú, para los gestos táctiles (con «Deshacer»). */
export const trashFile = (file) => trash(file.name, async () => { await api.deleteFile(file.id); return { files: [file.id] }; }, () => api.bulk({ action: 'delete', files: [file.id] }));
export const trashFolder = (folder) => trash(folder.name, async () => ({ folders: [(await api.deleteFolder(folder.path)).id] }));
