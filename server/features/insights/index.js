// Música: análisis (BPM, tonalidad, volumen), historial de escuchas con estadísticas y listas inteligentes.
import { migrations } from './migrations.js';
import { createRepo } from './repo.js';
import { createService } from './service.js';
import { createRoutes } from './routes.js';

export default {
  name: 'insights',
  migrations,
  create({ db, catalog }) {
    const service = createService({ repo: createRepo(db), catalog });
    return { router: createRoutes(service), api: service };
  },
};
