# Nazzem Spatial Engine v3.1 — Deep Links & Universal QR Compatibility Report

## 1. Versioned Deep-Link & Permanent Dynamic QR Contract

Nazzem Spatial Engine v3.1 enforces a versioned URL state contract (`?v=3.1`) backward-compatible with v1/v2/v3 links while solving venue-switch race conditions, cross-venue `popstate` history restoration, `/map/` subpath deployments, and physical QR survival across map revisions.

### 1.1 Canonical & Permanent Entity URLs
Every booth, store, clinic, room, facility, gate, and checkpoint receives a deterministic, immutable `qrId` (`qr-<venueId>-<stableEntityId>`, preserved across renames, category changes, and coordinates edits in `VenueSchema.js`):

- **Permanent Dynamic QR Link:** `/?venue=riyadh&qr=qr-riyadh-A-26` (or `/map/?venue=riyadh&qr=qr-riyadh-A-26`)
- **Physical "You Are Here" Checkpoint QR:** `/?venue=mall&checkpoint=gate-2`
- **Direct Semantic Entity Links:** `/?venue=riyadh&booth=A-26`, `/?venue=hospital&room=CL-202`, `/?venue=mall&facility=wc-1`
- **Shareable Route Link (Accessible + View + Camera):** `/?v=3.1&venue=hospital&floor=F2&view=3d&from=gate-1&to=CL-202&accessible=1`
- **Multi-Stop Itinerary Link:** `/?venue=riyadh&stops=A-26,C-43,B-10&start=gate-1&round=1`

### 1.2 Survival Across Map Revisions
- When an administrator renames a store/booth, updates its tenant metadata, or repositions its booth polygon in Map Studio and publishes a new map revision, `b.qrId` remains unchanged.
- `AppState.resolveTarget(ref)` indexes `qrId` across all booths, facilities, gates, and zones, resolving printed physical QR placards to the latest published entity metadata and updated doorway routing coordinates without re-printing physical signage.

---

## 2. Browser History (`popstate`) & Race-Condition Fixes (`Findings #14, #15, #59–#65`)

1. **Cross-Venue `popstate` Dataset Loading (`Finding #15`):** Pressing Browser Back/Forward across different venues (`riyadh <-> mall`) awaits `loadVenue({ venueId }, { pushHistory: false, skipUrlSync: true })` before resolving entity and route parameters, using monotonic `_venueLoadSeq` (`Finding #62`) to discard superseded concurrent loads.
2. **Route-Free History Cleanup (`Finding #61`) & Default Restoration (`Finding #65`):** Navigating back to a URL without `?from=&to=` or `?booth=` suppresses URL writes (`withUrlSyncSuppressed`), clears stale routes/selections/errors, resets absent boolean flags (`accessible`, `hc`, `kiosk`, `view`, `floor`), and emits `floorchange`/`viewchange` (`Finding #60`) so 2D/3D renderers and UI cards stay 100% synchronized.
3. **Atomic Venue-Switch History Entry (`Finding #59`) & Scoped Collections (`Finding #14`):** Switching venues suppresses intermediate `replaceState` mutations while resetting routes and loading venue-scoped `favorites` and `visitList`, pushing exactly one clean history entry.

---

## 3. Universal QR Engine, Bulk Export & Independent Decoder Verification

### 3.1 Full-Venue Pagination & Downloadable `.zip` Archive (`Finding #86`)
- Removed the legacy `.slice(0, 120)` truncation in `MapStudio.collectBulkQRItems()`. All checkpoints, booths/rooms, and facilities—even on 500+ unit venues—are exported.
- **Paginated Print-Ready HTML/PDF Sheets (`exportBulkPrintableQRCards`):** Groups cards into `@media print` page-break sheets (`pageSize = 48` cards/page) with explicit header summaries (`Total QR Cards: N · Page k of M`).
- **Zero-Dependency PKZIP Bundle (`exportBulkQRZip` / `#stBulkQrZipBtn`):** Generates a standard CRC-32 verified `.zip` archive containing individual `<index>-<code>.svg` vector QR files for every navigable entity plus `index.html` print sheets and `manifest.json`. Verified with system `/usr/bin/unzip -t` (`No errors detected in compressed data`).

### 3.2 Graceful Oversized Payload Handling (`Finding #52`)
- ISO/IEC 18004 QR Version 20-L holds up to **858 UTF-8 bytes**. When an itinerary URL exceeds 858 bytes, `UIController.openQRDialog` catches the capacity error without truncating the URL, renders a clear `[data-qr-capacity-error]` alert inside the dialog, hides broken QR download buttons, and keeps **Copy Link**, **WhatsApp Share**, and **Native Web Share** fully operational.

### 3.3 Independent Pixel-Raster QR Decoding Matrix
In addition to structural SVG matrix decoding (`decodeQRSvg`), `tests/unit-v31-regressions.test.mjs` (§3) rasterizes generated QR codes onto an independent 2D pixel grid (simulating camera sampling across quiet zones and module centers), independently reconstructs finder patterns, format info, zigzag codewords, and Reed-Solomon blocks, and verifies byte-for-byte UTF-8 recovery:

| Payload Category | Byte Length | QR Version | Independent Raster Decode | Fresh Browser (No `localStorage`) |
| :--- | :---: | :---: | :---: | :---: |
| Canonical Dynamic Booth QR (`/?venue=riyadh&qr=qr-riyadh-A-26`) | 49 B | v3-L | **100% Exact Match** | **Verified (`/map/` & `/`)** |
| Arabic Search & Deep Link (`/?venue=riyadh&q=دار جورس`) | 68 B | v4-L | **100% Exact Match** | **Verified** |
| Hospital Accessible Multi-Floor Route (`gate-1 -> CL-202`) | 94 B | v5-L | **100% Exact Match** | **Verified (`tests/e2e-v3.spec.js` Test 3)** |
| 18-Stop Exhibition Itinerary URL | 382 B | v13-L | **100% Exact Match** | **Verified** |
| Near-Ceiling Large Multi-Stop URL | 820 B | v20-L | **100% Exact Match** | **Verified** |
| Oversized >858-Byte Itinerary URL | 1,920 B | Overflow | **Graceful `[data-qr-capacity-error]` Alert + Copy Link Intact** | **Verified (`tests/e2e-v31.spec.js` Test 3)** |
