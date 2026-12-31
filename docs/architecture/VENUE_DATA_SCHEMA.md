# Venue Data Schema Specification (`v2.0.0`)

Fair Map 3D uses a versioned, venue-agnostic JSON data contract (`schemaVersion: "2.0.0"`) implemented in `src/data/VenueSchema.js`. It supports both **unified single-payload API responses** (recommended for Nazzem / Laravel endpoints) and **split static files** (`data/venue.json`, `data/booths.json`, `data/facilities.json`, `data/navgraph.json`, optional `data/books.json`) with automatic v1 backwards compatibility.

---

## 1. Top-Level Unified Payload Structure

```json
{
  "schemaVersion": "2.0.0",
  "coordinateScale": 1.0,
  "venue": {
    "id": "ribf-2026",
    "nameAr": "معرض الرياض الدولي للكتاب",
    "nameEn": "Riyadh International Book Fair",
    "hall": { "width": 150, "depth": 104, "wallHeight": 7.5 },
    "floors": [],
    "sections": [],
    "zones": [],
    "gates": [],
    "restrictedAreas": [],
    "mainAisles": [],
    "lighting": {},
    "branding": {}
  },
  "booths": [],
  "facilities": [],
  "navgraph": {
    "nodes": [],
    "edges": []
  },
  "books": []
}
```

### Coordinate System & Units
- **Origin `(0, 0)`:** North-West corner of the venue hall (`x` increases East `0 → hall.width`, `y` increases South `0 → hall.depth`).
- **`coordinateScale`:** Meters per coordinate unit (`default: 1.0`, meaning 1 world unit = 1.0 calibrated meter). All walking distances and estimated walking times (`distance / 75` minutes at `1.25 m/s`) scale by `coordinateScale`.

---

## 2. Entity Specifications

### 2.1 Floors (`venue.floors[]`)
Supports single-hall exhibitions as well as multi-story conference centers and mezzanines:

| Field | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | `"F1"` | Unique floor identifier (`"F1"`, `"F2"`, etc.). |
| `level` | `number` | `0` | Integer floor order (`0` = ground, `1` = mezzanine/first). |
| `elevation` | `number` | `0` | Vertical Y elevation in meters inside the 3D scene (e.g. `5.5` for `F2`). |
| `nameAr` / `nameEn` | `string` | Required | Localized floor display names. |

### 2.2 Sections (`venue.sections[]`)
Logical exhibition sectors (e.g., Publisher Sections `A`–`G`):

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | `string` | Short section code (`"A"`..`"G"`). |
| `floorId` | `string` | Associated floor ID (`"F1"`). |
| `nameAr` / `nameEn` | `string` | Localized section titles. |
| `color` | `string` | Hex color token used for 2D fills, 3D LOD 0 blocks, fascia headers, and hanging cubes. |
| `center` | `[x, y]` | Centroid coordinates for overhead hanging cubes and section badges (auto-computed if omitted). |

### 2.3 Booths & Exhibitors (`booths[]`)
Each booth renders deterministically in 2D and 3D using one of **11 configurable templates**:

| Field | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `id` | `string` | Required | Unique identifier (usually matching `code`, e.g. `"A-12"`). |
| `code` | `string` | Required | Display booth code (`"A-12"`). |
| `floorId` | `string` | `"F1"` | Floor identifier. |
| `section` | `string` | Required | Parent section ID (`"A"`). |
| `x`, `y` | `number` | Required | Top-left footprint coordinates in venue units. |
| `w`, `d` | `number` | `3`, `3` | Width (`x` span) and depth (`y` span) in meters. |
| `height` | `number` | Template default | Wall height in meters (`2.65`–`3.6`). |
| `rotation` | `number` | `0` | Clockwise rotation in degrees (`0`, `90`, `180`, `270`). |
| `template` | `string` | Auto-inferred | One of: `small`, `standard`, `medium`, `large`, `corner`, `island`, `open-front`, `premium`, `custom-gallery`, `sponsor`, `interactive`. |
| `openSides` | `string[]` | `["south"]` | Open aisle-facing sides (`"north"`, `"south"`, `"east"`, `"west"`). Controls wall openings and fascia signboards. |
| `entry` | `[x, y]` | Auto-computed | Exact accessible aisle entrance coordinate used by `WayfindingEngine`. |
| `exhibitorId` | `string` | `"ex-" + id` | Foreign key for Nazzem exhibitor record. |
| `publisherAr` / `publisherEn` | `string` | Required | Localized exhibitor/publisher names. |
| `countryAr` / `countryEn` | `string` | `""` | Country metadata displayed in the detail card. |
| `categoryAr` / `categoryEn` | `string` | `""` | Publishing or exhibitor category. |
| `modelRef` | `string?` | `null` | Optional custom `.glb` asset ID registered in `AssetRegistry`. |

### 2.4 Zones & Special Pavilions (`venue.zones[]`)
Architectural zones and custom pavilions:
- Supported `type` values: `stage`, `vip`, `kids`, `signing`, `workshop`, `cafe`, `reading`, `companion` (dark manuscript gallery), `honour` (Guest of Honour pavilion), `sponsor`, `author`, `admin`, `operations`, `registration`, `foodcourt`, `conference`.
- `restricted: boolean` marks staff-only areas automatically converted into `restrictedAreas` if not listed separately.

### 2.5 Entrances & Exits (`venue.gates[]`)
- `id`, `num`, `floorId`, `x`, `y`, `side` (`"north" | "south" | "east" | "west"`), `gateKind` (`"main" | "secondary" | "emergency"`), `nameAr`, `nameEn`.

### 2.6 Facilities (`facilities[]`)
- Supported `type` values: `restroom`, `prayer`, `info`, `cafe`, `vip`, `kids`, `stage`, `workshop`, `signing`, `medical`, `security`, `accessibility`, `elevator`, `stairs`, `escalator`, `registration`.
- `accessible: boolean` (`default: true`), `restricted: boolean` (`default: false`), `noteAr` / `noteEn` (access restriction badges).

### 2.7 Navigation Graph (`navgraph.nodes[]` & `navgraph.edges[]`)
- **Nodes:** `{ id, x, y, floorId, type, accessible }`
- **Edges:**
  ```json
  {
    "id": "E_12",
    "from": "N_12",
    "to": "N_13",
    "floorId": "F1",
    "dist": 14.0,
    "aisleWidth": 6.0,
    "accessible": true,
    "restricted": false,
    "closed": false,
    "transitionType": null
  }
  ```
- **Multi-Floor Transitions:** Edges connecting nodes on different floors (`F1` ↔ `F2`) specify `"transitionType": "elevator"` (`accessible: true`) or `"transitionType": "stairs"` (`accessible: false`). When a user enables **Accessible Route (`accessibleOnly: true`)**, `WayfindingEngine` automatically excludes non-accessible stair edges and routes via elevators.

### 2.8 Lighting & Branding Configuration (`venue.lighting`, `venue.branding`)
- `venue.lighting`: `{ warmSpotlights, ambientIntensityLight, ambientIntensityDark, sunIntensityLight, sunIntensityDark }`
- `venue.branding`: `{ primaryColor, destinationColor, entranceColor, logoUrl }`

---

## 3. Built-In Validation (`validateVenueDataset`)

`validateVenueDataset(dataset)` in `src/data/VenueSchema.js` performs deterministic integrity checks used by both `scripts/generate-data.mjs` and **Map Studio**:
1. **Out-of-Bounds Check:** Verifies every booth lies within `[0, hall.width] × [0, hall.depth]`.
2. **Pairwise Same-Floor AABB Overlap Check:** Detects overlapping booth footprints (`0.01m` epsilon).
3. **Graph Connectivity BFS:** Traverses `navgraph` across floor transitions and lists any isolated/disconnected navigation nodes.
