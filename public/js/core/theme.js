// Apariencia: automática (la del sistema), clara u oscura. La aplica pwa/theme-boot.js antes de pintar nada; aquí solo se consulta y cambia.
export const THEMES = [['auto', 'Automática'], ['light', 'Clara'], ['dark', 'Oscura']];
export const getTheme = () => globalThis.tgdTheme?.get() ?? 'auto';
export const setTheme = (mode) => globalThis.tgdTheme?.set(mode);
export const getZoom = () => globalThis.tgdZoom?.get() ?? false;
export const setZoom = (on) => globalThis.tgdZoom?.set(on);
