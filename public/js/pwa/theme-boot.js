// Script clásico en la cabecera: aplica la apariencia elegida antes de que se pinte la página (sin destello del otro tema).
(() => {
  const KEY = 'tgd.theme';
  const COLORS = { light: '#eef2f7', dark: '#09111e' };
  const get = () => { try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; } };
  function apply(mode) {
    if (mode === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = mode;
    // Color de la barra del sistema: en automático, cada etiqueta conserva el de su esquema
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
      meta.content = COLORS[mode] ?? COLORS[meta.media.includes('dark') ? 'dark' : 'light'];
    });
  }
  globalThis.tgdTheme = {
    get,
    set(mode) { try { localStorage.setItem(KEY, mode); } catch { /* modo privado */ } apply(mode); },
  };
  apply(get());

  // Ampliar con dos dedos: desactivado salvo que se elija en Configuración
  const ZOOM = 'tgd.zoom';
  const viewport = document.querySelector('meta[name="viewport"]');
  const fixed = viewport.content;
  const applyZoom = (on) => {
    document.documentElement.classList.toggle('zoomable', on);
    viewport.content = on ? 'width=device-width, initial-scale=1, viewport-fit=cover' : fixed;
  };
  globalThis.tgdZoom = {
    get: () => { try { return localStorage.getItem(ZOOM) === '1'; } catch { return false; } },
    set(on) { try { localStorage.setItem(ZOOM, on ? '1' : '0'); } catch { /* modo privado */ } applyZoom(on); },
  };
  applyZoom(globalThis.tgdZoom.get());
})();
