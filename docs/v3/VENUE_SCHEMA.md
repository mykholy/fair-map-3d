# Nazzem Spatial Engine v3.0 — Versioned Venue Data Schema (`v3.0.0`)

## 1. Schema Compatibility & Domain Generality

`src/data/VenueSchema.js` (`SCHEMA_VERSION = '3.0.0'`) normalizes both legacy `v2.0.0` exhibition JSON bundles (`venue.json` + `booths.json` + `facilities.json` + `navgraph.json`) and unified `v3.0.0` single-file multi-industry venue bundles (`data/venues/mall-avenue.json`, `medical-city.json`, `tech-hq.json`).

### Supported `venue.venueType` Domains
`exhibition`, `mall`, `hospital`, `airport`, `university`, `museum`, `hotel`, `office`, `convention`, `warehouse`.

---

## 2. Top-Level Bundle Structure

```json
{
  "schemaVersion": "3.0.0",
  "coordinateScale": 1.0,
  "venue": {
    "id": "mall",
    "venueType": "mall",
    "scaleCalibrated": true,
    "northBearingDeg": 0,
    "origin": [0, 0],
    "defaultOriginId": "gate-1",
    "nameAr": "أفينيو مول · الرياض",
    "nameEn": "Riyadh Avenue Shopping Mall",
    "subtitleAr": "منصة نظّم المكانية",
    "subtitleEn": "Nazzem Spatial Platform",
    "hall": { "width": 140, "depth": 96, "wallHeight": 8.0 },
    "buildings": [{ "id": "B1", "nameAr": "المبنى الرئيسي", "nameEn": "Main Galleria", "floors": ["F1", "F2"] }],
    "floors": [
      {
        "id": "F1",
        "buildingId": "B1",
        "level": 0,
        "elevation": 0,
        "nameAr": "الطابق الأرضي",
        "nameEn": "Ground Level",
        "backgroundPlan": null
      }
    ],
    "sections": [{ "id": "LUX", "floorId": "F1", "nameAr": "جناح الفخامة", "nameEn": "Luxury Wing", "color": "#c59b42" }],
    "zones": [],
    "gates": [],
    "walls": [{ "id": "w1", "floorId": "F1", "x1": 0, "y1": 0, "x2": 140, "y2": 0, "thickness": 0.25, "height": 3.2 }],
    "walkableAreas": [],
    "announcements": [{ "id": "a1", "severity": "event", "textAr": "...", "textEn": "..." }],
    "routingRules": { "preferWideCorridors": true, "autoRouteOnSelect": true },
    "branding": { "primaryColor": "#1565d8", "destinationColor": "#ff5a1f", "entranceColor": "#0b7a43", "accessibleColor": "#0d9488" }
  },
  "booths": [],
  "facilities": [],
  "navgraph": { "nodes": [], "edges": [] },
  "books": []
}
```

---

## 3. Unified Rich Entity Schema (18 Metadata Fields + Multi-Entrance)

Every unit in `booths[]` (booth, retail shop, hospital clinic, office room) and POI in `facilities[]` / `zones[]` supports:

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` / `code` | `string` | Stable primary key & human-facing unit/room code (`A-26`, `M-101`, `CL-202`, `OF-101`). |
| `entityType` | `string` | `'booth'`, `'shop'`, `'clinic'`, `'room'`, `'office'`, `'dining'`, `'facility'`. |
| `floorId` / `section` | `string` | Calibrated floor ID (`F1`, `F2`) and wing/section grouping. |
| `x, y, w, d, rotation, polygon` | `number / array` | Metric footprint bounding box + optional arbitrary `<polygon>` vertex ring. |
| `template` | `string` | One of **19 3D templates**: `standard`, `small`, `medium`, `large`, `corner`, `island`, `open-front`, `premium`, `custom-gallery`, `sponsor`, `interactive`, `retail-store`, `anchor-store`, `kiosk-island`, `clinic-room`, `ward-suite`, `office-pod`, `conference-room`, `dining-unit`. |
| `nameAr` / `nameEn` (`publisherAr`/`En`) | `string` | Bilingual display names (cross-aliased automatically for v2 compatibility). |
| `categoryAr` / `categoryEn` | `string` | Bilingual semantic category. |
| `descriptionAr` / `descriptionEn` | `string` | Rich bilingual description. |
| `images` / `logo` | `string[] / string` | Sanitized `http(s):` or relative asset URLs (`javascript:`/`data:text/html` stripped). |
| `hoursAr` / `hoursEn` | `string` | Opening hours (falls back to `venue.defaultHoursAr/En`). |
| `website` / `contact` | `string / object` | Validated URL + `{ phone, email, whatsapp }`. |
| `accessibility` | `object` | `{ wheelchair: boolean, hearingLoop?: boolean, notesAr?: string, notesEn?: string }`. |
| `tenant` | `object` | `{ brand, manager, licenseCode }` for retail/office/exhibition tenants. |
| `availability` | `string` | `'open'` \| `'busy'` \| `'closed'` \| `'restricted'`. |
| `entrances` | `array` | Multi-doorway array `[{ id, x, y, floorId, navNodeId, accessible, label }]`. |
| `relatedIds` | `string[]` | Cross-linked related entities rendered as 1-click navigation chips. |
| `products` / `services` / `customMetadata` | `array / object` | Indexed by `DiscoveryEngine` for instant domain search. |
