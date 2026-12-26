import { Router } from 'express';
import { wrap } from '../../utils/async-handler.js';

/**
 * /api/insights/…
 *   analysis/pending · analysis/:id (GET, PUT { bpm, tone, loudness, gain }) · plays (POST { id }) · stats?range=week|month|year|all
 *   smart (GET, POST) · smart/preview (POST reglas) · smart/:id (PUT, DELETE) · smart/:id/tracks · info?ids=1,2
 */
export function createRoutes(service) {
  const router = Router();
  router.get('/insights/analysis/pending', wrap((req, res) => res.json(service.pending(req.query.limit))));
  router.get('/insights/analysis/:id', wrap((req, res) => res.json({ analysis: service.analysis(req.params.id) })));
  router.put('/insights/analysis/:id', wrap((req, res) => res.json({ analysis: service.saveAnalysis(req.params.id, req.body) })));
  router.post('/insights/plays', wrap((req, res) => res.json(service.play(req.body?.id))));
  router.get('/insights/stats', wrap((req, res) => res.json(service.stats(String(req.query.range ?? 'month')))));
  router.get('/insights/info', wrap((req, res) => res.json(service.insights(String(req.query.ids ?? '').split(',').filter(Boolean)))));
  router.get('/insights/smart', wrap((_req, res) => res.json({ lists: service.lists() })));
  router.post('/insights/smart', wrap((req, res) => res.json({ list: service.saveList(null, req.body) })));
  router.post('/insights/smart/preview', wrap((req, res) => res.json(service.tracks(req.body ?? {}))));
  router.put('/insights/smart/:id', wrap((req, res) => res.json({ list: service.saveList(req.params.id, req.body) })));
  router.delete('/insights/smart/:id', wrap((req, res) => res.json({ removed: service.removeList(req.params.id) })));
  router.get('/insights/smart/:id/tracks', wrap((req, res) => res.json(service.tracks(req.params.id))));
  return router;
}
