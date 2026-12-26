// Tablas laterales de la música: análisis de cada canción, historial de escuchas y listas inteligentes.
export const migrations = [{
  id: '070-music-analysis',
  up(db) {
    // BPM, tonalidad y volumen medidos en el navegador al reproducir (o leídos de las etiquetas del archivo, que mandan).
    db.exec(`
      CREATE TABLE music_analysis (
        msg_id   INTEGER PRIMARY KEY,
        bpm      REAL NOT NULL DEFAULT 0,
        tone     TEXT NOT NULL DEFAULT '',
        loudness REAL NOT NULL DEFAULT 0,
        gain     REAL NOT NULL DEFAULT 0,
        at       INTEGER NOT NULL
      );`);
  },
}, {
  id: '071-music-plays',
  up(db) {
    db.exec(`
      CREATE TABLE music_plays (msg_id INTEGER NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX music_plays_at ON music_plays (at);
      CREATE INDEX music_plays_msg ON music_plays (msg_id, at);`);
  },
}, {
  id: '072-smart-lists',
  up(db) {
    db.exec(`
      CREATE TABLE smart_lists (
        id      TEXT PRIMARY KEY,
        name    TEXT NOT NULL,
        rules   TEXT NOT NULL,
        created INTEGER NOT NULL
      );`);
  },
}];
