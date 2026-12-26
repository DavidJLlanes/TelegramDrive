// Textos y opciones del editor de listas inteligentes (sin DOM).
export const FIELDS = {
  genre: { label: 'Género', kind: 'text' },
  artist: { label: 'Artista', kind: 'text' },
  album: { label: 'Álbum', kind: 'text' },
  title: { label: 'Título', kind: 'text' },
  year: { label: 'Año', kind: 'number' },
  bpm: { label: 'BPM', kind: 'number' },
  tone: { label: 'Tonalidad', kind: 'tone' },
  plays: { label: 'Veces escuchada', kind: 'number' },
  added: { label: 'Añadida', kind: 'days' },
  played: { label: 'Escuchada', kind: 'days' },
};
export const OPS = {
  text: [['contains', 'contiene'], ['is', 'es'], ['not', 'no es']],
  tone: [['is', 'es'], ['not', 'no es']],
  number: [['between', 'entre'], ['gte', 'al menos'], ['lte', 'como mucho'], ['is', 'es']],
  days: [['within', 'en los últimos'], ['older', 'hace más de']],
};
export const opsFor = (field) => (field === 'played' ? [...OPS.days, ['never', 'nunca']] : OPS[FIELDS[field].kind]);
export const SORTS = [['random', 'Al azar'], ['plays', 'Más escuchadas'], ['recent', 'Añadidas hace poco'], ['played', 'Escuchadas hace poco'],
  ['bpm', 'BPM (de menos a más)'], ['bpmDesc', 'BPM (de más a menos)'], ['artist', 'Artista y álbum'], ['title', 'Título']];
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const TONES = NOTES.flatMap((n) => [`${n}m`, n]);

/** Regla nueva con valores por defecto razonables para el campo. */
export function defaultRule(field = 'genre') {
  const kind = FIELDS[field].kind;
  if (kind === 'number') return field === 'bpm' ? { field, op: 'between', value: 125, to: 130 } : { field, op: 'gte', value: field === 'year' ? 2000 : 1 };
  if (kind === 'days') return { field, op: 'within', value: 30 };
  if (kind === 'tone') return { field, op: 'is', value: 'Am' };
  return { field, op: 'contains', value: '' };
}

/** Listas listas para crear con un toque. */
export const PRESETS = [
  { name: 'Añadidas este mes', rules: [{ field: 'added', op: 'within', value: 30 }], sort: 'recent', limit: 300 },
  { name: 'Más escuchadas', rules: [{ field: 'plays', op: 'gte', value: 2 }], sort: 'plays', limit: 100 },
  { name: 'Nunca escuchadas', rules: [{ field: 'played', op: 'never' }], sort: 'random', limit: 200 },
  { name: 'Olvidadas (3 meses sin sonar)', rules: [{ field: 'played', op: 'older', value: 90 }, { field: 'plays', op: 'gte', value: 1 }], sort: 'random', limit: 200 },
  { name: 'Para pinchar 125–130 BPM', rules: [{ field: 'bpm', op: 'between', value: 125, to: 130 }], sort: 'bpm', limit: 300 },
];

/** Resumen legible de una regla: «BPM entre 125 y 130». */
export function describeRule(r) {
  const f = FIELDS[r.field]?.label ?? r.field;
  const op = (opsFor(r.field) ?? []).find(([k]) => k === r.op)?.[1] ?? r.op;
  if (r.op === 'never') return `${f}: nunca`;
  if (r.op === 'between') return `${f} entre ${r.value} y ${r.to}`;
  if (FIELDS[r.field]?.kind === 'days') return `${f} ${op} ${r.value} días`;
  return `${f} ${op} ${FIELDS[r.field]?.kind === 'text' ? `«${r.value}»` : r.value}`;
}
