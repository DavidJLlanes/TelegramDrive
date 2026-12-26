// Lógica de la música: análisis, escuchas, estadísticas y listas inteligentes.
import crypto from 'node:crypto';
import { badRequest, notFound } from '../../utils/errors.js';
import { TONES, sanitizeRules, rulesToSql } from './rules.js';

const DAY = 86_400_000;
const PLAY_GAP = 60_000; // dos avisos de la misma canción en menos de un minuto cuentan como una escucha
export const RANGES = ['week', 'month', 'year', 'all'];

/** Desde cuándo cuenta cada periodo. «year» es el año natural en curso (para el resumen anual). */
export function rangeStart(range, now = new Date()) {
  if (range === 'week') return now.getTime() - 7 * DAY;
  if (range === 'month') return now.getTime() - 30 * DAY;
  if (range === 'year') return new Date(now.getFullYear(), 0, 1).getTime();
  return 0;
}

const round1 = (n) => Math.round(n * 10) / 10;

export function createService({ repo, catalog }) {
  const audio = (id) => {
    const file = catalog.getFile(id);
    if (file.kind !== 'audio') throw badRequest('Solo para canciones');
    return file;
  };
  const withInsights = (files) => {
    const map = repo.insightsOf(files.map((f) => f.id));
    return files.map((f) => ({ ...f, insight: map.get(f.id) ?? { bpm: 0, tone: '', plays: 0 } }));
  };
  const parseList = (row) => ({ id: row.id, name: row.name, created: row.created, ...JSON.parse(row.rules) });

  return {
    analysis(id) { audio(id); return repo.analysis(Number(id)); },
    saveAnalysis(id, body) {
      audio(id);
      const bpm = Number(body?.bpm) || 0;
      const tone = String(body?.tone ?? '');
      const loudness = Number(body?.loudness);
      const gain = Number(body?.gain);
      if (bpm && (bpm < 40 || bpm > 250)) throw badRequest('BPM fuera de rango');
      if (tone && !TONES.includes(tone)) throw badRequest('Tonalidad no válida');
      if (!Number.isFinite(loudness) || loudness < -70 || loudness > 6) throw badRequest('Volumen medido no válido');
      if (!Number.isFinite(gain) || Math.abs(gain) > 30) throw badRequest('Ganancia no válida');
      repo.saveAnalysis(Number(id), { bpm: round1(bpm), tone, loudness: round1(loudness), gain: round1(gain) });
      return repo.analysis(Number(id));
    },
    pending: (limit = 200) => repo.pending(Math.min(Math.max(Number(limit) || 200, 1), 1000)),

    play(id, now = Date.now()) {
      audio(id);
      const last = repo.lastPlay(Number(id));
      if (last && now - last < PLAY_GAP) return { counted: false };
      repo.addPlay(Number(id), now);
      return { counted: true };
    },
    stats(range = 'month', now = new Date()) {
      if (!RANGES.includes(range)) throw badRequest('Periodo no válido');
      const since = rangeStart(range, now);
      const top = repo.topTracks(since, 25);
      const files = catalog.lookup(top.map((t) => t.id));
      const plays = new Map(top.map((t) => [t.id, t.plays]));
      const avg = repo.avgBpm(since);
      return {
        range, since,
        totals: repo.totals(since),
        tracks: files.map((f) => ({ ...f, plays: plays.get(f.id) })),
        artists: repo.topArtists(since, 10),
        albums: repo.topAlbums(since, 10),
        genres: repo.topGenres(since, 10),
        months: repo.byMonth(since),
        hours: repo.byHour(since),
        bpm: avg ? Math.round(avg) : null,
      };
    },

    lists: () => repo.lists().map((row) => {
      const list = parseList(row);
      return { ...list, count: repo.count(rulesToSql(sanitizeRules(list))) };
    }),
    saveList(id, body) {
      const name = String(body?.name ?? '').trim().slice(0, 80);
      if (!name) throw badRequest('Ponle un nombre a la lista');
      const spec = sanitizeRules(body);
      if (id && !repo.list(id)) throw notFound('Esa lista ya no existe');
      const key = id || crypto.randomUUID();
      repo.saveList(key, name, JSON.stringify(spec));
      return parseList(repo.list(key));
    },
    removeList(id) { if (!repo.removeList(id)) throw notFound('Esa lista ya no existe'); return true; },
    /** Canciones de una lista guardada o de unas reglas sin guardar (vista previa del editor). */
    tracks(idOrSpec) {
      const spec = typeof idOrSpec === 'string' ? (() => { const row = repo.list(idOrSpec); if (!row) throw notFound('Esa lista ya no existe'); return parseList(row); })() : idOrSpec;
      const sql = rulesToSql(sanitizeRules(spec));
      return { list: typeof idOrSpec === 'string' ? spec : null, total: repo.count(sql), files: withInsights(catalog.lookup(repo.match(sql))) };
    },
    insights: (ids) => Object.fromEntries(repo.insightsOf(ids.map(Number).filter(Number.isInteger).slice(0, 500))),
  };
}
