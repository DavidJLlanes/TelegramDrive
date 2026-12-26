// Música: listas inteligentes y estadísticas de escucha (los datos los recoge features/music-analysis).
import { registerView } from '../../core/views.js';
import { registerIcons } from '../../core/icons.js';
import { SMART, loadSmart, renderSmart, smartTools, smartTitle, smartSub } from './smart-view.js';
import { STATS, loadStats, renderStats } from './stats-view.js';

registerIcons({
  sparkle: '<path d="M12 3.5 13.8 9 19.5 10.5 13.8 12.2 12 18 10.2 12.2 4.5 10.5 10.2 9z"/><path d="M18.5 3v3M17 4.5h3M6 17v3M4.5 18.5h3"/>',
  trend: '<path d="M3.5 17 9 11.5l3.5 3.5L20.5 7"/><path d="M15 7h5.5v5.5"/>',
});

registerView({
  id: SMART, label: 'Listas inteligentes', icon: 'sparkle', group: 'library',
  title: smartTitle, sub: smartSub, tools: smartTools, load: loadSmart, render: renderSmart,
});

registerView({
  id: STATS, label: 'Estadísticas', icon: 'trend', group: 'library',
  title: () => 'Estadísticas de escucha', sub: (page) => (page.data?.stats?.range === 'year' ? `Desde el 1 de enero de ${new Date().getFullYear()}` : 'Lo que más suena en tu biblioteca'),
  load: loadStats, render: renderStats,
});
