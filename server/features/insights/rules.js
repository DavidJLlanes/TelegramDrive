// Listas inteligentes: validación de reglas y su traducción a SQL. Todo pasa por listas blancas (campos, operadores, orden):
// el texto del usuario solo llega a la consulta como parámetro.
import { badRequest } from '../../utils/errors.js';

export const TONES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].flatMap((n) => [n, `${n}m`]);
const DAY = 86_400_000;

// Expresión SQL de cada campo (sobre f = files, a = music_analysis, p = escuchas agrupadas)
export const FIELD_SQL = {
  title: 'f.title', artist: "COALESCE(NULLIF(f.artist, ''), f.band)", album: 'f.album', genre: 'f.genre', year: 'f.year',
  bpm: "COALESCE(NULLIF(CAST(json_extract(NULLIF(f.raw, ''), '$.bpm') AS REAL), 0), a.bpm, 0)",
  tone: "COALESCE(NULLIF(json_extract(NULLIF(f.raw, ''), '$.key'), ''), a.tone, '')",
  duration: 'f.duration', plays: 'COALESCE(p.n, 0)', added: 'f.date', played: 'p.last',
};
const KIND = { title: 'text', artist: 'text', album: 'text', genre: 'text', tone: 'tone', year: 'number', bpm: 'number', duration: 'number', plays: 'number', added: 'days', played: 'days' };
const OPS = {
  text: ['is', 'not', 'contains'],
  tone: ['is', 'not'],
  number: ['is', 'gte', 'lte', 'between'],
  days: ['within', 'older', 'never'], // «never» solo para «played»: nunca escuchada
};

export const SORTS = {
  random: 'RANDOM()', plays: 'COALESCE(p.n, 0) DESC, f.title', recent: 'f.date DESC', played: 'p.last DESC',
  bpm: `${FIELD_SQL.bpm} ASC`, bpmDesc: `${FIELD_SQL.bpm} DESC`, title: 'f.title COLLATE NOCASE', artist: `${FIELD_SQL.artist} COLLATE NOCASE, f.album, f.disc, f.track`,
};

const num = (v, what) => { const n = Number(v); if (!Number.isFinite(n)) throw badRequest(`${what}: número no válido`); return n; };

/** Normaliza y valida { match, rules, sort, limit }. Lanza 400 si algo no encaja. */
export function sanitizeRules(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  if (!Array.isArray(r.rules) || r.rules.length > 12) throw badRequest('Entre 0 y 12 reglas');
  const rules = r.rules.map((rule) => {
    const field = String(rule?.field ?? '');
    const kind = KIND[field];
    if (!kind) throw badRequest(`Campo no válido: ${field}`);
    const op = String(rule?.op ?? '');
    if (!OPS[kind].includes(op) || (op === 'never' && field !== 'played')) throw badRequest(`Condición no válida para ${field}`);
    if (op === 'never') return { field, op };
    if (kind === 'text') {
      const value = String(rule.value ?? '').trim().slice(0, 120);
      if (!value) throw badRequest('Falta el texto de una regla');
      return { field, op, value };
    }
    if (kind === 'tone') {
      if (!TONES.includes(rule.value)) throw badRequest('Tonalidad no válida');
      return { field, op, value: rule.value };
    }
    if (op === 'between') {
      const lo = num(rule.value, field); const hi = num(rule.to, field);
      return { field, op, value: Math.min(lo, hi), to: Math.max(lo, hi) };
    }
    const value = num(rule.value, field);
    if (kind === 'days' && (value < 1 || value > 36500)) throw badRequest('Días entre 1 y 36500');
    return { field, op, value };
  });
  const sort = Object.hasOwn(SORTS, r.sort) ? r.sort : 'random';
  const limit = Math.min(Math.max(Math.round(Number(r.limit) || 200), 1), 1000);
  return { match: r.match === 'any' ? 'any' : 'all', rules, sort, limit };
}

const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** { where, args, order, limit } de unas reglas ya validadas. `now` para las condiciones de días. */
export function rulesToSql(spec, now = Date.now()) {
  const parts = []; const args = [];
  for (const rule of spec.rules) {
    const col = FIELD_SQL[rule.field];
    switch (rule.op) {
      case 'is': parts.push(KIND[rule.field] === 'number' ? `ROUND(${col}) = ROUND(?)` : `${col} = ? COLLATE NOCASE`); args.push(rule.value); break;
      case 'not': parts.push(`${col} != ? COLLATE NOCASE`); args.push(rule.value); break;
      case 'contains': parts.push(`${col} LIKE ? ESCAPE '\\'`); args.push(`%${escapeLike(rule.value)}%`); break;
      case 'gte': parts.push(`${col} >= ?`); args.push(rule.value); break;
      case 'lte': parts.push(`${col} > 0 AND ${col} <= ?`); args.push(rule.value); break;
      case 'between': parts.push(`${col} BETWEEN ? AND ?`); args.push(rule.value, rule.to); break;
      case 'within': parts.push(`COALESCE(${col}, 0) >= ?`); args.push(now - rule.value * DAY); break;
      case 'older': parts.push(`COALESCE(${col}, 0) < ?`); args.push(now - rule.value * DAY); break;
      case 'never': parts.push(`${col} IS NULL`); break;
      default: throw badRequest('Condición no válida');
    }
  }
  const where = parts.length ? `(${parts.join(spec.match === 'any' ? ' OR ' : ' AND ')})` : '1';
  return { where, args, order: SORTS[spec.sort], limit: spec.limit };
}
