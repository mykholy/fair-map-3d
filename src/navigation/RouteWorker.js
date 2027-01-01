/**
 * RouteWorker.js — Off-Thread Indoor Wayfinding Web Worker (Phase 3 Performance Engineering)
 * Executes large-venue (1,000..5,000+ unit) A* pathfinding, spatial grid collision checks,
 * and multi-stop 2-Opt TSP optimization off the main UI thread.
 */
import { WayfindingEngine } from './WayfindingEngine.js';

let engine = null;

self.onmessage = (event) => {
  const msg = event.data || {};
  try {
    if (msg.type === 'SET_DATA' && msg.data) {
      engine = new WayfindingEngine(msg.data, { disableWorker: true });
      self.postMessage({ type: 'DATA_READY', reqId: msg.reqId || null, ok: true, result: { ready: true } });
      return;
    }

    if (!engine) {
      if (msg.reqId) self.postMessage({ reqId: msg.reqId, ok: false, error: 'WORKER_UNINITIALIZED' });
      return;
    }

    if (msg.type === 'COMPUTE_ROUTE') {
      const result = engine.computeRouteDetailed(msg.fromTarget, msg.toTarget, msg.lang || 'ar', msg.options || {});
      self.postMessage({ reqId: msg.reqId, ok: true, result });
      return;
    }

    if (msg.type === 'COMPUTE_ALTERNATIVES') {
      const result = engine.computeAlternativeRoutes(msg.fromTarget, msg.toTarget, msg.lang || 'ar', msg.options || {});
      self.postMessage({ reqId: msg.reqId, ok: true, result });
      return;
    }

    if (msg.type === 'COMPUTE_MULTI_STOP') {
      const result = engine.computeMultiStopRoute(msg.startTarget, msg.stopTargets, msg.roundTrip, msg.lang || 'ar', msg.options || {});
      self.postMessage({ reqId: msg.reqId, ok: true, result });
      return;
    }
  } catch (err) {
    if (msg.reqId) {
      self.postMessage({ reqId: msg.reqId, ok: false, error: err?.message || 'WORKER_EXCEPTION' });
    }
  }
};

// Signal to main thread that ES module imports have evaluated and self.onmessage is attached
self.postMessage({ type: 'WORKER_READY' });
