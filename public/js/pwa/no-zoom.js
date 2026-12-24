// La app es una interfaz, no un documento: sin zoom con los dedos ni con doble toque (el visor de fotos tiene su propio zoom al tocar).
// El meta viewport y `touch-action` lo cubren en Android y escritorio; Safari de iOS ignora `user-scalable=no`, así que se bloquea su gesto.
// En Configuración → Apariencia se puede permitir (accesibilidad): lo aplica theme-boot.js con la clase «zoomable».
const zoomable = () => document.documentElement.classList.contains('zoomable');
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, (e) => { if (!zoomable()) e.preventDefault(); });
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && !zoomable()) e.preventDefault(); }, { passive: false });
