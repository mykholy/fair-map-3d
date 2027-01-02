# Nazzem Spatial Engine v3.1 — SDK & Laravel Integration Report

## 1. Public JavaScript / TypeScript SDK Audit (`Findings #57, #58, #66, #67, #68, #71`)

`src/FairMapEngine.js` (`NazzemSpatialEngine` / `FairMapEngine`) was audited method-by-method and event-by-event against `types/nazzem-spatial-engine.d.ts`:

### 1.1 Verified SDK Methods
- Lifecycle: `NazzemSpatialEngine.initialize(options)`, `NazzemSpatialEngine.create(options)`, `engine.initialize(options)`, `engine.init()` *(v2 alias)*, `engine.destroy()` (deterministically removes DOM listeners, `popstate`, `message`, `positionfix`, active positioning session, Web Worker, and WebGL GPU resources).
- Venue & Floor Control: `loadVenue(payloadOrOptions)`, `switchVenue(venueId)`, `switchFloor(floorId)`, `setView('2d' | '3d')`.
- Selection & Wayfinding: `selectEntity(id, focus?)`, `selectBooth(code, focus?)` *(v2 alias)*, `focusEntity(id, distance?)`, **`setOrigin(originIdOrCoords, floorId?)`** (e.g. `setOrigin('gate-2')` or `setOrigin([12.5, 18.2], 'F2')`, recording `source = 'manual'`; rejects non-finite coordinates — `Findings #35, #40`), `calculateRoute(fromId, toId, options?)`, `navigate(fromId, toId, options?)` *(v2 alias)*, `startNavigation(options?)`, `clearRoute()`.
- Sharing, QR & Live Mutation: `generateShareLink(overrides?)` (supporting `{ venueId, floorId, entityId, fromId, toId, checkpointId, qrId }` — `Finding #22`), `generateQRCode(urlOrOverrides, options?)`, `updateEntity(entityId, patch)`, `updateVenue(venuePatch)`, `ingestFloorPlan(input)`.

### 1.2 Verified Runtime Event Payloads vs. TypeScript Declarations (`Findings #36, #89`)
| Event Name | Actual Emitted Runtime Payload (`event.detail`) | TS Contract Match |
| :--- | :--- | :---: |
| `map.ready` | `{ venueId, venueType, floors, entities, view, webglAvailable, revision }` | **Exact Match** |
| `entity.selected` | `{ kind, id, entity }` *(where `entity` holds the full booth/facility record including `code`, `floorId`, `nameAr`, `nameEn`)* | **Exact Match** |
| `route.calculated` | `{ fromId, toId, distance, minutes, accessibleOnly, isMultiStop }` | **Exact Match** |
| `route.failed` | `{ fromId, toId, reason }` | **Exact Match** |
| `floor.changed` | `{ floorId, prevFloor? }` | **Exact Match** |
| `view.changed` | `{ view, prevView? }` | **Exact Match** |
| `navigation.started` / `navigation.completed` | `navigation.started`: `{ distance?, minutes?, mode? }`; `navigation.completed`: `{ mode }` | **Exact Match** |
| `qr.generated` | `{ url?, format?, entityId?, isCheckpoint?, qrRendered?, bulk? }` | **Exact Match** |
| `studio.changed` | `{ action, ...detail }` | **Exact Match** |
| `onAnalytics` callback | `{ event: string, timestamp: number, ...payload }` | **Exact Match** |

---

## 2. Secure Iframe `postMessage` Widget Bridge

Host applications (`Arrays-sa/naz-front` or third-party portals) can embed Nazzem Spatial Engine inside a sandboxed `<iframe>` and control it via `namespace: 'nazzem-spatial-sdk'`:
- **Strict Origin Allowlist:** `options.allowedParentOrigins` defaults exclusively to `[window.location.origin]`; messages from unauthorized origins are silently dropped.
- **Shared Schema Validation (`validateIframeMessage` in `src/extensions/SpatialExtensions.js`):** Validates `requestId` (`string | number`), `action` allowlist (`switchVenue`, `switchFloor`, `selectEntity`, `focusEntity`, `calculateRoute`, `setOrigin`, `clearRoute`), bounded string IDs (`<= 80` chars), and finite numeric `[x, y]` coordinate tuples for `setOrigin` (`INVALID_ORIGIN` on `NaN`/non-numbers) before invoking any SDK method.

---

## 3. OpenAPI Specifications & Laravel (`naz-api` / `naz-front`) Boundary (`Finding #72`)

To keep standalone capabilities and future external Laravel database integration completely unambiguous:

1. **Standalone Node Backend Contract (`docs/v3/openapi-standalone.yaml`):**
   - Documents the **actual implemented and tested endpoints** served by `server.mjs`:
     - `GET /api/health`
     - `GET /api/venues`
     - `GET /api/venues/{venueId}/published`
     - `GET /api/venues/{venueId}/revisions` *(Bearer auth)*
     - `POST /api/studio/publish` & `POST /api/venues/{venueId}/publish` *(Bearer auth + `If-Match` OCC)*
     - `POST /api/venues/{venueId}/rollback` *(Bearer auth)*
     - `GET /api/books`
     - `POST /api/ai/guide`
     - `POST /api/ingest/pdf`
2. **Target Laravel Multi-Tenant Integration Contract (`docs/v3/openapi.yaml` & `docs/v3/LARAVEL_INTEGRATION.md`):**
   - Specifies the tenant-isolated `/api/v3/tenants/{tenantSlug}/venues/...` REST endpoints, Sanctum/JWT middleware, webhook payloads (`map.published`, `map.rolled_back`, `qr.batch_exported`), and analytics ingestion schema prepared for future implementation in `Arrays-sa/naz-api` and `Arrays-sa/naz-front`.
   - **Explicit Boundary Disclosure:** In accordance with project authorization rules, external repositories `Arrays-sa/naz-api` and `Arrays-sa/naz-front` were **not** modified; Laravel PostgreSQL/MySQL persistence will consume the documented OpenAPI v3.1 contract once authorized in those repositories.
