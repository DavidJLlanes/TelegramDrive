/** Atributos para que un texto dentro de una tarjeta sea su botón o enlace accesible: recibe el foco y responde a Intro y Espacio.
 *  El clic lo atiende la tarjeta entera, que así no necesita ser un botón con otros botones dentro. */
export const pressable = (run, role = 'button') => ({
  tabindex: 0, role,
  onkeydown: (e) => {
    if (e.key !== 'Enter' && !(e.key === ' ' && role === 'button')) return;
    e.preventDefault(); e.stopPropagation(); run();
  },
});
