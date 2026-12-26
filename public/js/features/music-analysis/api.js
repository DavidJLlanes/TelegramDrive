import { http } from '../../core/api.js';

export const insightsApi = {
  analysis: (id) => http.get(`insights/analysis/${id}`).then((r) => r.analysis),
  saveAnalysis: (id, data) => http.put(`insights/analysis/${id}`, data).then((r) => r.analysis),
  pending: (limit = 200) => http.get(`insights/analysis/pending?limit=${limit}`),
  play: (id) => http.post('insights/plays', { id }),
  stats: (range) => http.get(`insights/stats?range=${encodeURIComponent(range)}`),
  smartLists: () => http.get('insights/smart').then((r) => r.lists),
  smartTracks: (id) => http.get(`insights/smart/${encodeURIComponent(id)}/tracks`),
  smartPreview: (spec) => http.post('insights/smart/preview', spec),
  createSmart: (spec) => http.post('insights/smart', spec).then((r) => r.list),
  updateSmart: (id, spec) => http.put(`insights/smart/${encodeURIComponent(id)}`, spec).then((r) => r.list),
  removeSmart: (id) => http.delete(`insights/smart/${encodeURIComponent(id)}`),
};
