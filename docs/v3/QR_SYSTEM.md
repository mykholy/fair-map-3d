# Nazzem Spatial Engine v3.0 — Universal QR & Physical Checkpoint System

## 1. ISO/IEC 18004 Encoder & Verifier (`src/qr.js`)

To avoid external CDN dependencies and work 100% offline in kiosks and air-gapped venues, `src/qr.js` implements a pure JavaScript ISO/IEC 18004 QR generator and round-trip decoder:

- **Supported Versions:** **Versions `1` through `20`** (`21×21` up to `97×97` modules), Error Correction Level **L**, Byte Mode (`0100`).
- **Payload Capacity:** Up to **`858` UTF-8 bytes** (over `3×` the v2 271-byte ceiling), supporting long Arabic-encoded deep links and 30-stop itineraries.
- **BCH `(18, 6)` Version Information:** Automatically embeds 18-bit Golay/BCH version blocks (`0x1F25` generator polynomial) on Versions `7..20` as mandated by ISO/IEC 18004 Section 7.10.
- **Explicit Overflow Protection:** Payloads exceeding Version 20 capacity throw an explicit error (`exceeds maximum supported Version 20 capacity`) rather than silently truncating URLs.
- **Round-Trip Verification (`decodeQRMatrix` & `decodeQRSvg`):** Unmasks generated matrices, reads format bits, reconstructs interleaved data blocks, and decodes UTF-8 payloads—verified via automated round-trip tests in `tests/unit-v3.test.mjs`.

---

## 2. Visitor Sharing & Export Formats

Every entity detail card, active route card, and multi-stop itinerary exposes the Universal Share & QR modal (`UIController.openQRDialog`):

1. **Native Web Share API** (`navigator.share` on mobile/supported desktops).
2. **WhatsApp Direct Share** (`https://wa.me/?text=...`).
3. **1-Click Copy Link** with clipboard fallback.
4. **Download PNG** (`512×512` crisp rasterized QR via Canvas2D `generateQRPngDataUrl`).
5. **Download SVG** (infinite-resolution vector QR via `generateQRSvg`).
6. **Print-Ready QR Card** (`generatePrintableQRCardHtml` with bilingual header, entity code badge, URL caption, and `@media print` styling).

---

## 3. Physical `"You Are Here"` QR Checkpoints & Bulk Admin Export

- **QR Checkpoints (`?checkpoint=<entityId>`):** Venue operators can print and mount physical `"أنت هنا / YOU ARE HERE"` QR plaques at entrances, elevator lobbies, and information desks. When a visitor scans a checkpoint QR, the map boots directly at that anchor and labels `originSource` as **`Confirmed QR checkpoint (You Are Here)`**—providing honest, zero-hardware indoor origin accuracy without faking indoor GPS.
- **Bulk Printable QR Directory (`MapStudio.exportBulkPrintableQRCards`):** Administrators in Map Studio v3 can export a single print-ready multi-card HTML sheet containing checkpoint QR plaques for every entrance plus destination QR cards for venue units.
