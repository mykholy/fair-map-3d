import { FairMapEngine } from './FairMapEngine.js';

async function boot() {
  const engine = await FairMapEngine.create();
  window.fairMapEngine = engine;

  // Register lightweight offline Service Worker (same-origin static & venue JSON assets only)
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Non-fatal in sandboxed or non-SW contexts
    });
  }
}

boot().catch((err) => {
  console.error('Failed to boot FairMapEngine:', err);
});
