import { FairMapEngine, NazzemSpatialEngine } from './FairMapEngine.js';

async function boot() {
  const engine = await NazzemSpatialEngine.create();
  window.fairMapEngine = engine;
  window.nazzemSpatialEngine = engine;
  window.NazzemSpatialEngine = NazzemSpatialEngine;
  window.FairMapEngine = FairMapEngine;

  // Register lightweight offline Service Worker (same-origin static & public venue JSON assets only)
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal in sandboxed or non-SW contexts
    });
  }
}

boot().catch((err) => {
  console.error('Failed to boot NazzemSpatialEngine:', err);
});
