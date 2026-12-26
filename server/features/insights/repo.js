// Acceso a datos de la música: análisis, escuchas y listas inteligentes (solo SQL).
import { FIELD_SQL } from './rules.js';

const AUDIO = "f.kind = 'audio' AND f.hidden = 0 AND f.trashed = 0";
const PLAYS = 'LEFT JOIN (SELECT msg_id, COUNT(*) AS n, MAX(at) AS last FROM music_plays GROUP BY msg_id) p ON p.msg_id = f.msg_id';
const FROM = `files f LEFT JOIN music_analysis a ON a.msg_id = f.msg_id ${PLAYS}`;
const ARTIST = "COALESCE(NULLIF(f.band, ''), NULLIF(f.artist, ''))";

export function createRepo(db) {
  return {
    // — Análisis —
    analysis: (id) => db.stmt(`SELECT ${FIELD_SQL.bpm} AS bpm, ${FIELD_SQL.tone} AS tone, COALESCE(a.gain, 0) AS gain,
      a.msg_id IS NOT NULL AS measured FROM files f LEFT JOIN music_analysis a ON a.msg_id = f.msg_id WHERE f.msg_id = ?`).get(id) ?? null,
    saveAnalysis: (id, { bpm, tone, loudness, gain }) => db.stmt(`INSERT INTO music_analysis (msg_id, bpm, tone, loudness, gain, at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(msg_id) DO UPDATE SET bpm = excluded.bpm, tone = excluded.tone, loudness = excluded.loudness, gain = excluded.gain, at = excluded.at`)
      .run(id, bpm, tone, loudness, gain, Date.now()),
    /** Canciones aún sin analizar (las más recientes primero) y cuántas son. */
    pending: (limit) => ({
      ids: db.stmt(`SELECT f.msg_id AS id FROM files f LEFT JOIN music_analysis a ON a.msg_id = f.msg_id WHERE ${AUDIO} AND a.msg_id IS NULL ORDER BY f.date DESC LIMIT ?`).all(limit).map((r) => r.id),
      total: db.stmt(`SELECT COUNT(*) AS n FROM files f LEFT JOIN music_analysis a ON a.msg_id = f.msg_id WHERE ${AUDIO} AND a.msg_id IS NULL`).get().n,
      done: db.stmt(`SELECT COUNT(*) AS n FROM files f JOIN music_analysis a ON a.msg_id = f.msg_id WHERE ${AUDIO}`).get().n,
    }),
    /** BPM, tono y escuchas de varias canciones, por id. */
    insightsOf: (ids) => {
      if (!ids.length) return new Map();
      const rows = db.stmt(`SELECT f.msg_id AS id, ${FIELD_SQL.bpm} AS bpm, ${FIELD_SQL.tone} AS tone, COALESCE(p.n, 0) AS plays
        FROM ${FROM} WHERE f.msg_id IN (${ids.map(() => '?').join(',')})`).all(...ids);
      return new Map(rows.map((r) => [r.id, { bpm: r.bpm, tone: r.tone, plays: r.plays }]));
    },

    // — Escuchas —
    lastPlay: (id) => db.stmt('SELECT MAX(at) AS at FROM music_plays WHERE msg_id = ?').get(id)?.at ?? null,
    addPlay: (id, at) => db.stmt('INSERT INTO music_plays (msg_id, at) VALUES (?, ?)').run(id, at),
    totals: (since) => db.stmt(`SELECT COUNT(*) AS plays, COUNT(DISTINCT m.msg_id) AS tracks, COALESCE(SUM(f.duration), 0) AS seconds,
      COUNT(DISTINCT date(m.at / 1000, 'unixepoch', 'localtime')) AS days FROM music_plays m JOIN files f ON f.msg_id = m.msg_id WHERE m.at >= ?`).get(since),
    topTracks: (since, limit) => db.stmt(`SELECT m.msg_id AS id, COUNT(*) AS plays FROM music_plays m JOIN files f ON f.msg_id = m.msg_id
      WHERE m.at >= ? AND ${AUDIO} GROUP BY m.msg_id ORDER BY plays DESC, MAX(m.at) DESC LIMIT ?`).all(since, limit),
    topArtists: (since, limit) => db.stmt(`SELECT ${ARTIST} AS name, COUNT(*) AS plays, MIN(CASE WHEN f.thumb = 1 THEN f.msg_id END) AS cover
      FROM music_plays m JOIN files f ON f.msg_id = m.msg_id WHERE m.at >= ? AND ${ARTIST} IS NOT NULL GROUP BY ${ARTIST} COLLATE NOCASE ORDER BY plays DESC LIMIT ?`).all(since, limit),
    topAlbums: (since, limit) => db.stmt(`SELECT f.album AS album, ${ARTIST} AS band, COUNT(*) AS plays, MIN(CASE WHEN f.thumb = 1 THEN f.msg_id END) AS cover
      FROM music_plays m JOIN files f ON f.msg_id = m.msg_id WHERE m.at >= ? AND f.album != '' GROUP BY f.album COLLATE NOCASE, ${ARTIST} COLLATE NOCASE ORDER BY plays DESC LIMIT ?`).all(since, limit),
    topGenres: (since, limit) => db.stmt(`SELECT f.genre AS name, COUNT(*) AS plays FROM music_plays m JOIN files f ON f.msg_id = m.msg_id
      WHERE m.at >= ? AND f.genre != '' GROUP BY f.genre COLLATE NOCASE ORDER BY plays DESC LIMIT ?`).all(since, limit),
    byMonth: (since) => db.stmt(`SELECT CAST(strftime('%m', m.at / 1000, 'unixepoch', 'localtime') AS INTEGER) AS month, COUNT(*) AS plays
      FROM music_plays m WHERE m.at >= ? GROUP BY month`).all(since),
    byHour: (since) => db.stmt(`SELECT CAST(strftime('%H', m.at / 1000, 'unixepoch', 'localtime') AS INTEGER) AS hour, COUNT(*) AS plays
      FROM music_plays m WHERE m.at >= ? GROUP BY hour`).all(since),
    avgBpm: (since) => db.stmt(`SELECT AVG(b) AS bpm FROM (SELECT ${FIELD_SQL.bpm} AS b FROM music_plays m JOIN files f ON f.msg_id = m.msg_id
      LEFT JOIN music_analysis a ON a.msg_id = f.msg_id WHERE m.at >= ?) WHERE b > 0`).get(since)?.bpm ?? null,

    // — Listas inteligentes —
    lists: () => db.stmt('SELECT id, name, rules, created FROM smart_lists ORDER BY name COLLATE NOCASE').all(),
    list: (id) => db.stmt('SELECT id, name, rules, created FROM smart_lists WHERE id = ?').get(id) ?? null,
    saveList: (id, name, rules) => db.stmt(`INSERT INTO smart_lists (id, name, rules, created) VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, rules = excluded.rules`).run(id, name, rules, Date.now()),
    removeList: (id) => db.stmt('DELETE FROM smart_lists WHERE id = ?').run(id).changes > 0,
    /** Ids de las canciones que cumplen unas reglas ya traducidas a SQL. */
    match: ({ where, args, order, limit }) => db.stmt(`SELECT f.msg_id AS id FROM ${FROM} WHERE ${AUDIO} AND ${where} ORDER BY ${order} LIMIT ?`)
      .all(...args, limit).map((r) => r.id),
    count: ({ where, args }) => db.stmt(`SELECT COUNT(*) AS n FROM ${FROM} WHERE ${AUDIO} AND ${where}`).get(...args).n,
  };
}
