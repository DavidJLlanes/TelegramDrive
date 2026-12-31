import { Router } from 'express';
import { wrap } from '../../utils/async-handler.js';

/** /api/folder-groups — separadores de carpetas. Se leen con la propia lista (GET /api/list → groups). */
export function createRoutes(service) {
  const router = Router();
  router.post('/folder-groups', wrap((req, res) => res.status(201).json(service.create(req.body?.path ?? '/', req.body ?? {}))));
  router.post('/folder-groups/assign', wrap((req, res) => res.json(service.assign(req.body?.path ?? '/', req.body?.folders, req.body?.group ?? null))));
  router.patch('/folder-groups/:id', wrap((req, res) => res.json(service.update(req.params.id, req.body ?? {}))));
  router.post('/folder-groups/:id/move', wrap((req, res) => res.json(service.move(req.params.id, req.body?.dir))));
  router.delete('/folder-groups/:id', wrap((req, res) => res.json(service.remove(req.params.id))));
  return router;
}
