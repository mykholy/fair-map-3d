# Nazzem Spatial Engine v3.0 — SDK & Laravel (`naz-api` / `naz-front`) Integration Guide

## 1. JavaScript / TypeScript Direct SDK Integration

TypeScript declarations are shipped at [`types/nazzem-spatial-engine.d.ts`](../../types/nazzem-spatial-engine.d.ts).

```ts
import { NazzemSpatialEngine } from './src/FairMapEngine.js';

const engine = new NazzemSpatialEngine({
  venueId: 'mall', // or apiUrl: 'https://api.nazzem.arrays.sa/api/v1/spatial/venues/mall/map'
  aiEndpoint: '/api/ai/guide',
  publishEndpoint: '/api/v1/spatial/venues/mall/publish',
  onAnalytics: (ev) => console.log('[Nazzem Telemetry]', ev),
});

// Listen to structured Phase 13 lifecycle events BEFORE awaiting initialize() so initial map.ready is received
engine.on('map.ready', (e) => console.log('Ready:', e.detail));
engine.on('entity.selected', (e) => console.log('Selected:', e.detail));
engine.on('route.calculated', (e) => console.log('Route:', e.detail));
engine.on('route.failed', (e) => console.warn('Unreachable:', e.detail));

await engine.initialize();

// Programmatic spatial control
engine.switchFloor('F2');
engine.selectEntity('D-201');
const route = engine.calculateRoute('gate-1', 'D-201', { accessibleOnly: true });
engine.startNavigation({ guidedTour: true, speakDirections: false });

// Generate shareable deep link & QR SVG/PNG
const link = engine.generateShareLink({ checkpointId: 'gate-2' });
const qr = await engine.generateQRCode(link, { format: 'svg', size: 240 });
```

### Complete Public SDK Surface (16 Methods + 10 Events)
- **Methods:** `initialize`, `loadVenue`, `switchVenue`, `switchFloor`, `selectEntity`, `focusEntity`, `calculateRoute`, `startNavigation`, `setOrigin`, `clearRoute`, `generateShareLink`, `generateQRCode`, `updateEntity`, `updateVenue`, `ingestFloorPlan`, `destroy` (plus v2 aliases `create`, `selectBooth`, `navigate`, `setView`, `setFloor`, `setLanguage`, `setQuality`, `getTelemetry`).
- **Events:** `map.ready`, `entity.selected`, `route.calculated`, `route.failed`, `floor.changed`, `view.changed`, `navigation.started`, `navigation.completed`, `qr.generated`, `studio.changed`.

---

## 2. Secure Origin-Checked Iframe Integration (`naz-front`)

When embedding inside `Arrays-sa/naz-front` via an `<iframe>`, configure `allowedParentOrigins: ['https://app.nazzem.arrays.sa']` and communicate over the `nazzem-spatial-sdk` postMessage channel:

```js
const mapFrame = document.getElementById('nazzemMapIframe');

mapFrame.contentWindow.postMessage({
  namespace: 'nazzem-spatial-sdk',
  requestId: 'req-101',
  action: 'calculateRoute',
  payload: {
    fromId: 'gate-1',
    toId: 'CL-202',
    options: { accessibleOnly: true },
  },
}, 'https://map-staging.nazzem.arrays.sa');
```

Messages from unlisted origins are silently dropped by `FairMapEngine.bindIframeBridge()`.

---

## 3. Laravel (`Arrays-sa/naz-api`) Backend Contract

See [`docs/v3/openapi.yaml`](./openapi.yaml) for the complete OpenAPI 3.1 specification covering:
- **Multi-Tenant Isolation:** Mandatory `X-Nazzem-Tenant` header + Laravel Sanctum Bearer policy guards on all write/authoring routes (`PATCH /entities`, `PUT /navigation-graph`, `POST /imports`, `POST /publish`, `POST /qr-codes`).
- **Public Read Caching:** `GET /api/v1/spatial/venues/{venueId}/map` serves the published `VenueSchema v3.0.0` JSON with ETag / CDN caching so thousands of concurrent mobile visitors load instantaneously without hitting database joins on every request.
