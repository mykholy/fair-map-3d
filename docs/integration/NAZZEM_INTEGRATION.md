# Nazzem & Laravel Platform Integration Guide

Fair Map 3D v2.0 is architected as a **standalone, backend-agnostic indoor mapping SDK** (`src/FairMapEngine.js`) that runs out of the box from static JSON files **without requiring Laravel or any backend**, while offering first-class programmatic APIs for embedding inside **Nazzem** (Laravel / Blade / Inertia / Livewire / Vue / React host applications).

---

## 1. Embedding Options

### Option A — Direct ES Module SDK Inside a Nazzem Blade / SPA View

Mount the HTML shell (or web component container) and initialize `FairMapEngine.create(options)` pointing to your Nazzem REST endpoints:

```html
<script type="importmap">
  {
    "imports": {
      "three": "/vendor/fair-map-3d/vendor/three.module.min.js",
      "three/addons/": "/vendor/fair-map-3d/vendor/"
    }
  }
</script>

<script type="module">
  import { FairMapEngine } from '/vendor/fair-map-3d/src/FairMapEngine.js';

  const mapEngine = await FairMapEngine.create({
    // Unified v2.0.0 Nazzem API endpoint (or omit to load static ./data/*.json)
    apiUrl: '/api/v1/events/ribf-2026/venue-map',
    // Optional async catalog search endpoint (set to null to hide book tabs automatically)
    booksEndpoint: '/api/v1/events/ribf-2026/books/search',
    // Pluggable analytics sink
    onAnalytics: (evt) => {
      window.axios?.post('/api/v1/telemetry/map', evt).catch(() => {});
    },
  });

  // Programmatic host control
  window.NazzemMap = mapEngine;
</script>
```

### Option B — Isolated `<iframe>` Micro-Frontend with Deep-Link & `postMessage` Sync

For zero-CSS-collision embedding inside Nazzem exhibitor portals or mobile webviews:

```html
<iframe
  src="https://maps.nazzem.sa/ribf-2026/?view=3d&theme=dark&from=gate-1&to=A-26"
  allow="fullscreen; clipboard-write"
  style="width:100%; height:100%; border:0;"
></iframe>
```

Supported URL deep-link parameters:
- `?q=<query>` — Pre-populates search or selects exact booth (`?q=A-12`)
- `?from=<id>&to=<id>` — Computes and frames turn-by-turn route immediately
- `?accessible=1` — Forces wheelchair-accessible elevator routing
- `?visit=A-12,C-05,G-49&start=gate-1&round=1` — Restores multi-stop visit plan
- `?view=3d|2d`, `?floor=F1|F2`, `?lang=ar|en`, `?theme=auto|light|dark`
- `?quality=auto|low|medium|high|ultra`
- `?kiosk=1` — Activates touch kiosk mode with 90s idle reset
- `?studio=1` — Opens Map Studio visual authoring mode (gate behind Nazzem admin auth in production)
- `?debug=1` — Enables real-time WebGL performance HUD

---

## 2. Public JavaScript SDK Reference (`FairMapEngine`)

| Method | Signature | Description |
| :--- | :--- | :--- |
| `FairMapEngine.create` | `async create(options)` | Loads venue schema, initializes 2D & 3D engines, restores deep links, and returns the active instance. |
| `loadVenue` | `async loadVenue(payloadOrOptions)` | Hot-swaps the active venue dataset at runtime (accepts an inline v2 JSON object or `{ apiUrl }`) and rebuilds 2D, 3D, search, and routing live without page reload. |
| `selectBooth` | `selectBooth(codeOrId, focusCamera = true)` | Resolves a booth, facility, or gate by code/ID (`"A-26"`, `"gate-1"`), highlights it, opens its detail card, and smoothly flies the camera to it. |
| `navigate` | `navigate(fromId, toId, { accessibleOnly })` | Computes a validated indoor A* route, activates 2D & 3D route ribbons, and displays bilingual turn-by-turn steps. |
| `setView` | `setView('3d' \| '2d')` | Switches seamlessly between Three.js 3D and SVG 2D while preserving selection, route, filters, and floor. |
| `setFloor` | `setFloor('F1' \| 'F2')` | Switches active floor elevation and updates floor visibility. |
| `setLanguage` | `setLanguage('ar' \| 'en')` | Toggles RTL Arabic / LTR English across UI, 3D projected pills, and route steps. |
| `setQuality` | `setQuality('auto'\|'low'\|'medium'\|'high'\|'ultra')` | Overrides or resets adaptive WebGL graphics quality. |
| `getTelemetry` | `getTelemetry()` | Returns `{ fps, avgFrameMs, p95FrameMs, drawCalls, triangles, lod, textures, geometries, dpr, quality }`. |
| `on` / `off` | `on(eventName, handler)` | Subscribes to `AppState` events (`view`, `theme`, `lang`, `floor`, `select`, `route`, `filter`, `visit`, `userLocation`). |
| `destroy` | `destroy()` | Cancels RAF loops, detaches DOM listeners, and disposes WebGL resources cleanly during SPA route unmounts. |

---

## 3. Recommended Laravel Backend API Contracts

### 3.1 `GET /api/v1/events/{event:slug}/venue-map`

Return a unified `v2.0.0` JSON payload (`Content-Type: application/json`, ETag / Redis cached):

```php
// app/Http/Controllers/Api/VenueMapController.php
public function show(Event $event): JsonResponse
{
    $payload = Cache::remember("event:{$event->id}:map:v2", 300, fn () => [
        'schemaVersion' => '2.0.0',
        'coordinateScale' => (float) ($event->venue->meters_per_unit ?? 1.0),
        'venue' => [
            'id' => $event->slug,
            'nameAr' => $event->name_ar,
            'nameEn' => $event->name_en,
            'hall' => [
                'width' => $event->venue->width_m,
                'depth' => $event->venue->depth_m,
                'wallHeight' => $event->venue->height_m ?? 7.5,
            ],
            'floors' => FloorResource::collection($event->venue->floors),
            'sections' => SectionResource::collection($event->sections),
            'zones' => ZoneResource::collection($event->zones),
            'gates' => GateResource::collection($event->venue->gates),
            'branding' => $event->branding_config,
        ],
        'booths' => BoothResource::collection(
            $event->booths()->with('exhibitor')->get()
        ),
        'facilities' => FacilityResource::collection($event->venue->facilities),
        'navgraph' => $event->venue->navigation_graph_json,
        // Omit 'books' key when event is not a book fair — UI automatically hides book search tabs!
    ]);

    return response()->json($payload);
}
```

### 3.2 `GET /api/v1/events/{event:slug}/books/search?q={query}` (Optional — Book Fairs Only)

```json
{
  "query": "جورس",
  "books": [
    {
      "id": "bk-101",
      "titleAr": "رسائل من جورس",
      "titleEn": "Letters from Jors",
      "authorAr": "د. عبد الله السبيعي",
      "authorEn": "Dr. Abdullah Al-Subaie",
      "isbn": "978-603-04-1120-5",
      "publisherAr": "دار جورس للنشر والتوزيع",
      "publisherEn": "Jors Publishing House",
      "booths": ["A-26"]
    }
  ]
}
```

### 3.3 Saving Map Studio Edits Back to Nazzem (`PUT /api/v1/admin/events/{event:slug}/venue-map`)

In **Map Studio**, clicking **Export JSON** serializes the validated `v2.0.0` dataset (`studio.exportJSON()`). In Nazzem's organizer dashboard, listen to the `studio_export` analytics hook or call `engine.data` after `validateVenueDataset(engine.data).valid === true` to persist updated booth coordinates, templates, and navigation graph edges via an authenticated Laravel `PUT` request.
