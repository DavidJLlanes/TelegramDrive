// Cabecera grande de un álbum o una lista: carátula, y fondo teñido con su color dominante.
import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { hueOf, tint } from '../core/color.js';
import { coverHue } from '../core/cover-color.js';
import { thumbUrl } from '../core/api.js';
import { coverImage } from './cards.js';

/** Aplica el tono a la cabecera y devuelve la carátula. `hero`: { cover (id de la canción con carátula), seed, glyph }. */
export function heroArt(head, hero) {
  const art = tint(h('div', { class: 'card-art hero-art' }, icon(hero.glyph, 'big')), hero.seed);
  head.style.setProperty('--h', hueOf(hero.seed));
  if (hero.cover) {
    art.prepend(coverImage(art, hero.cover));
    coverHue(thumbUrl(hero.cover)).then((hue) => { if (hue !== null && art.isConnected) head.style.setProperty('--h', hue); });
  }
  return art;
}
