# Nazzem Spatial Engine v3.2 — Deep Links & Universal QR Compatibility Report

## 1. Versioned Deep-Link & Bounded Permanent Dynamic QR Contract

Nazzem Spatial Engine v3.2 enforces a versioned URL state contract (`?v=3.1`) backward-compatible with v1/v2/v3 links while guaranteeing bounded collision-free permanent QR identifiers (`<= 64` chars), cross-venue `popstate` route & floor restoration, `/map/` subpath compatibility, and offline published snapshot recovery.

### 1.1 Canonical & Bounded Permanent Entity URLs (`Findings #17, #22, #74`)
Every booth, store, clinic, room, facility, gate, zone, and checkpoint receives a deterministic, bounded, collision-free `qrId` allocated by `allocatePermanentQrId(venueId, rawEntityId, existingQrId, usedQrIds)` in `src/data/VenueSchema.js`:

- **Bounded Length & Idempotency:** Short clean IDs produce `qr-<venueId>-<entityId>` (`<= 64` chars, strictly within the 80-char SDK/iframe entity-ID ceiling). Long venue/entity IDs or colliding sanitized stems deterministically receive a 16-hex dual-FNV-1a digest suffix (`qr-<vPrefix>-<ePrefix>-<hash16>`) that survives repeated `normalizeVenueDataset()` passes without truncation or collision (`tests/unit-v32-regressions.test.mjs` §4).
- **Explicit Override Precedence:** `buildShareableURL({ permanentQr: true, checkpointId: 'gate-2' })` resolves `checkpointId` prior to `this.selected` (`Finding #17`), and `generateShareLink({ qrId: 'qr-riyadh-A-26' })` resolves and serializes the requested `qrId` directly (`Finding #22`).
- **Supported Deep-Link Forms:**
  - Permanent Dynamic QR Link: `/?venue=riyadh&qr=qr-riyadh-A-26` (or `/map/?venue=riyadh&qr=qr-riyadh-A-26`)
  - Physical "You Are Here" Checkpoint QR: `/?venue=mall&checkpoint=gate-2`
  - Direct Semantic Entity Links: `/?venue=riyadh&booth=A-26`, `/?venue=hospital&room=CL-202`, `/?venue=mall&facility=wc-1`
  - Shareable Route Link: `/?v=3.1&venue=hospital&floor=F2&view=3d&from=gate-1&to=CL-202&accessible=1`
  - Multi-Stop Itinerary Link: `/?venue=riyadh&stops=A-26,C-43,B-10&start=gate-1&round=1`

### 1.2 Survival Across Map Revisions & Offline Visits (`Finding #73`)
- Renaming a booth/store, editing its tenant metadata, or repositioning its footprint in Map Studio preserves `qrId` unchanged so printed physical signage never needs re-printing.
- When a visitor opens a server-published venue online and later loses connectivity, `VenueLoader.load()` restores the cached `published:<venueId>` snapshot (`fromCache: true, fromPublishedServer: true`) instead of regressing to the bundled preset or leaking an unauthenticated author draft (`tests/unit-v32-regressions.test.mjs` §5A).

---

## 2. Browser History (`popstate`) & Multi-Venue Restoration (`Findings #12, #39, #41, #79`)

1. **Preserved Route Endpoints on `popstate` (`Finding #41`):** `restoreInitialDeepLinks({ fromPopState: true })` preserves the freshly parsed `routeFromId` and `routeToId` across `setRoute(null)` cleanup so navigating Back/Forward onto `?from=gate-1&to=A-26` recalculates and renders the full route reliably.
2. **Stale In-Flight Venue Load Cancellation (`Finding #79`):** Every `popstate` increments `_popStateSeq` and invalidates `_venueLoadSeq` even when returning to the already-loaded venue, preventing an earlier slow cross-venue fetch from overwriting the active venue or emitting a stale `map.ready`.
3. **Post-Load Floor Synchronization (`Finding #12`):** Cross-venue history transitions (`mall F2 <-> hospital F2`) compare the restored URL floor against the post-load renderer floor (`F1`) so both 2D and 3D scenes immediately switch to `F2`.
4. **Explicit `options.venueId` Protection (`Finding #39`):** Standalone `lastLocalVenue` draft auto-resume runs only when neither URL `?venue=` nor SDK `options.venueId` / `apiUrl` / `venueData` was explicitly supplied.

---

## 3. Universal QR Engine, Bulk Export & Dual Independent Decoder Verification

### 3.1 Full-Venue Pagination & Downloadable `.zip` Archive (`Findings #34, #74`)
- `MapStudio.collectBulkQRItems()` exports all gates/checkpoints, booths/rooms, and facilities with zero 120-unit cap, using `allocatePermanentQrId` so every exported token matches the runtime resolver contract.
- **Paginated Print-Ready HTML/PDF Sheets (`exportBulkPrintableQRCards`):** Groups cards into `@media print` sheets (`48` cards/page).
- **Zero-Dependency PKZIP Bundle (`exportBulkQRZip` / `#stBulkQrZipBtn`):** Generates a CRC-32 verified `.zip` archive containing:
  - `svg/<code>.svg` — individual vector QR files for every navigable entity
  - `manifest.csv` — UTF-8 CSV manifest (`qr_id,entity_id,code,title,floor,is_checkpoint,url`)
  - `signage-sheet.html` — paginated print-ready signage sheet

### 3.2 Graceful Oversized Payload Handling
- ISO/IEC 18004 QR Version 20-L holds up to **858 UTF-8 bytes**. Payloads exceeding 858 bytes display `[data-qr-capacity-error]` in the QR modal without truncating the URL while keeping Copy Link, WhatsApp Share, and Native Web Share functional (`tests/e2e-v31.spec.js` Test 3).

### 3.3 Dual Independent QR Verification (Clean-Room Pixel Decoder + External `/usr/bin/zbarimg` C Optical Scanner, `Finding #2`)
All payload tiers below are rasterized to grayscale pixel images and verified in `tests/unit-v32-regressions.test.mjs` (§4) by **both** an independent zero-shared-code clean-room JS ISO/IEC 18004 Reed-Solomon pixel decoder **and** the external C barcode scanner **`/usr/bin/zbarimg` (`zbar-tools`)**:

| Payload Fixture (`tests/unit-v32-regressions.test.mjs` §4) | Exact UTF-8 Byte Length | QR Version | Clean-Room Pixel Decode | External `/usr/bin/zbarimg` C Optical Scan |
| :--- | :---: | :---: | :---: | :---: |
| Canonical Bounded Booth QR (`https://map.nazzem.sa/?venue=riyadh&qr=qr-riyadh-A-26`) | 53 B | v3-L | **100% Exact Match** | **100% Exact Match (`QR-Code:...`)** |
| Long-ID Hashed Permanent QR (`<= 64`-char `qrId` after double normalization) | 96 B | v5-L | **100% Exact Match** | **100% Exact Match** |
| 18-Stop Exhibition Itinerary Fixture | **382 B** | v13-L | **100% Exact Match** | **100% Exact Match** |
| Near-Capacity Multi-Stop Itinerary Fixture | **820 B** | v20-L | **100% Exact Match** | **100% Exact Match** |
| Oversized `> 858 B` Itinerary URL | 1,920 B | Overflow | **Graceful `[data-qr-capacity-error]` Alert + Copy Link Intact** | **Verified (`tests/e2e-v31.spec.js` Test 3)** |
