import { AppState } from './state.js';
import { HybridSearchEngine } from './search.js';
import { IndoorRouter } from './routing.js';
import { Map2DEngine } from './engine-2d.js';
import { Map3DEngine } from './engine-3d.js';
import { UIController } from './ui.js';

async function loadData() {
  const [venue, booths, facilities, navgraph] = await Promise.all([
    fetch('./data/venue.json').then(r => r.json()),
    fetch('./data/booths.json').then(r => r.json()),
    fetch('./data/facilities.json').then(r => r.json()),
    fetch('./data/navgraph.json').then(r => r.json()),
  ]);
  return { venue, booths, facilities, navgraph };
}

async function boot() {
  const data = await loadData();
  const state = new AppState();
  state.initFromURL(data);

  const searchEngine = new HybridSearchEngine(data);
  const router = new IndoorRouter(data);

  let ui = null;
  const onSelect = (target) => {
    if (ui) ui.selectTarget(target, true);
  };

  const map2d = new Map2DEngine(
    document.getElementById('map2d'),
    document.getElementById('scaleBar'),
    state,
    data,
    onSelect
  );

  const map3d = new Map3DEngine(
    document.getElementById('glCanvas'),
    document.getElementById('labelLayer'),
    document.getElementById('compassBtn'),
    state,
    data,
    onSelect
  );

  ui = new UIController({ state, data, searchEngine, router, map2d, map3d });

  // Apply initial URL deep-links (?from=&to=, ?visit=, or ?q=)
  if (state.routeFromId && state.routeToId) {
    const fromT = state.resolveTarget(state.routeFromId);
    const toT = state.resolveTarget(state.routeToId);
    if (fromT && toT) {
      state.setSelected(toT, false);
      state.panelMode = 'route';
      const route = router.computeRoute(fromT, toT, state.lang);
      state.setRoute(route, fromT.id, toT.id);
    }
  } else if (state.visitList.length > 0) {
    state.panelMode = 'visit';
    ui.renderPanel();
  } else if (state.query) {
    ui.els.q.value = state.query;
    ui.els.clearSearchBtn.hidden = false;
    ui.runSearch(state.query, true);
  }
}

boot().catch((err) => {
  console.error('Failed to boot fair-map-3d:', err);
});
