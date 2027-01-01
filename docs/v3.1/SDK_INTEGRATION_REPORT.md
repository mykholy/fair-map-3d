# Nazzem Spatial Engine v3.1 — SDK & Laravel Integration Report

## 1. Public JavaScript / TypeScript SDK Audit (`Findings #57, #58, #66, #67, #68, #71`)

`src/FairMapEngine.js` (`NazzemSpatialEngine` / `FairMapEngine`) was audited method-by-method and event-by-event against `types/nazzem-spatial-engine.d.ts`:

### 1.1 Verified SDK Methods
- Lifecycle: `NazzemSpatialEngine.initialize(options)`, `NazzemSpatialEngine.create(options)`, `engine.initialize(options)`, `engine.init()` *(v2 alias)*, `engine.destroy()` (deterministically removes DOM listeners, `popstate`, `message`, `positionfix` (`Finding #57`), active positioning session, Web Worker, and WebGL GPU resources).
- Venue & Floor Control: `loadVenue(payloadOrOptions)`, `switchVenue(venueId)`, `switchFloor(floorId)`, `setView('2d' | '3d')`.
- Selection & Wayfinding: `selectEntity(id, focus?)`, `selectBooth(code, focus?)` *(v2 alias)*, `focusEntity(id)`, `setOrigin(origin, source?)`, `calculateRoute(fromId, toId, options?)` (forwarding `options.closedEdges` per `Finding #13`), `navigate(fromId, toId, options?)` *(v2 alias)*, `startNavigation(options?)`, `clearRoute()`.
- Sharing, QR & Live Mutation: `generateShareLink(overrides?)`, `generateQRCode(textOrUrl, options?)`, `updateEntity(entityId, patch)`, `updateVenue(venuePatch)`, `ingestFloorPlan(input)`.

### 1.2 Verified Runtime Event Payloads vs. TypeScript Declarations
| Event Name | Runtime Payload Fields | TS Contract Match |
| :--- | :--- | :---: |
| `map.ready` | `{ venueId, venueType, floors, entities, view, webglAvailable, revision }` (unified across initial load & `switchVenue` via `_buildReadyPayload()` — `Finding #58`) | **Exact Match** |
| `entity.selected` | `{ kind, id, code, floorId, nameAr, nameEn } \| null` | **Exact Match** |
| `route.calculated` | `{ fromId, toId, distance, estimatedMinutes, isMultiStop, accessibleOnly, transitions }` | **Exact Match** |
| `route.failed` | `{ fromId, toId, reason, accessibleOnly }` | **Exact Match** |
| `floor.changed` | `{ floorId }` | **Exact Match** |
| `view.changed` | `{ view }` | **Exact Match** |
| `navigation.started` / `navigation.completed` | `{ mode, distance? }` | **Exact Match** |
| `qr.generated` | `{ url, entityId, isCheckpoint, qrRendered }` | **Exact Match** |
| `studio.changed` | `{ action, venueId?, versionId?, revision?, persistenceMode?, ... }` | **Exact Match** |
| `onAnalytics` callback | `{ event: string, timestamp: number, ...payload }` (`Finding #66` flattened record) | **Exact Match** |

---

## 2. Secure Iframe `postMessage` Widget Bridge

Host applications (`Arrays-sa/naz-front` or third-party portals) can embed Nazzem Spatial Engine inside a sandboxed `<iframe>` and control it via `namespace: 'nazzem-spatial-sdk'`:
- **Strict Origin Allowlist:** `options.allowedParentOrigins` defaults exclusively to `[window.location.origin]`; messages from unauthorized origins are silently dropped.
- **Schema Validation (`FairMapEngine.validateIframeMessage`):** Validates `requestId` (`string | number`), `action` allowlist (`switchVenue`, `switchFloor`, `selectEntity`, `focusEntity`, `calculateRoute`, `setOrigin`, `clearRoute`), and bounded string/coordinate payload types before invoking any SDK method, returning structured `{ namespace, requestId, ok, error }` responses.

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
