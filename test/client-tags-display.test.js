import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayName, displayMeta } from '../public/js/core/tags.js';

const base = { size: 2048, date: Date.UTC(2024, 0, 5, 12) };

test('las canciones muestran su título, artista y duración; el resto, el nombre del archivo', () => {
  const song = { ...base, kind: 'audio', name: '01 - Marea.mp3', tags: { title: 'Marea', artist: 'Los Faroles', duration: 75 } };
  assert.equal(displayName(song), 'Marea');
  assert.deepEqual(displayMeta(song), ['Los Faroles', '1:15']);
  assert.equal(displayName({ ...base, kind: 'audio', name: 'Pista 3.mp3' }), 'Pista 3');
  const doc = { ...base, kind: 'file', name: 'contrato.docx' };
  assert.equal(displayName(doc), 'contrato.docx');
  assert.equal(displayMeta(doc).length, 2);
});
