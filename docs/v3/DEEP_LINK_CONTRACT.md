# Nazzem Spatial Engine v3.0 — Versioned Deep-Link & URL State Contract

## 1. Supported Query Parameters

All incoming URL parameters are sanitized (`sanitizeEntityIdParam`, control-character stripping, length & coordinate bounds clamping) and hydrated **only after** `VenueLoader` and `WayfindingEngine` finish initializing—requiring **zero `localStorage`** to restore shared links in fresh sessions, incognito tabs, or mobile QR handoffs.

| Parameter | Aliases (Backwards-Compatible) | Example | Description |
| :--- | :--- | :--- | :--- |
| `venue` | — | `?venue=mall` | Selects venue bundle (`riyadh`, `mall`, `hospital`, `office`, or custom slug). |
| `floor` | — | `?floor=F2` | Activates calibrated floor ID (`F1`, `F2`, etc.). |
| `booth` | `room`, `facility`, `entrance`, `exit`, `poi` | `?venue=riyadh&booth=A-26` | Selects target entity, opens rich details card, and auto-computes route from default/active entrance. |
| `from` & `to` | — | `?venue=riyadh&from=gate-1&to=A-26&view=3d` | Restores explicit origin, destination, and active turn-by-turn route. |
| `accessible` | `a11y` | `?from=gate-2&to=C-43&accessible=1` | Enforces wheelchair step-free routing (`elevator` / `ramp` only). |
| `stops` | `visit` | `?venue=riyadh&stops=A-26,C-43,B-19&start=gate-1&round=1` | Restores ordered multi-stop itinerary and computes multi-leg route without `localStorage`. |
| `checkpoint` | `at` | `?venue=mall&checkpoint=gate-2` | Establishes a confirmed physical `"You Are Here"` QR checkpoint as `userLocation` (`originSource = 'checkpoint'`). |
| `view` | — | `?view=2d` or `?view=3d` | Selects initial renderer (`3d` default, automatic `2d` fallback if WebGL unavailable). |
| `lang` | — | `?lang=ar` or `?lang=en` | Sets UI language and `dir="rtl" \| "ltr"`. |
| `cam` | — | `?cam=75,51,36` | Optional bounds-clamped camera focus `(x, y, spanMeters)`. |
| `q` | — | `?q=جورس` | Hydrates instant + async search or exact unit deep-link match (100% v1/v2 compatible). |

---

## 2. History Navigation & Loop Prevention

- **Meaningful Navigation (`history.pushState`):** Changing venue, switching floors, selecting a new route, or toggling 2D/3D pushes a browser history entry.
- **High-Frequency State (`history.replaceState`):** Incremental search typing (`?q=...`) and itinerary reordering update the URL in-place without flooding history.
- **Back / Forward Restoration (`popstate`):** `FairMapEngine.bindBrowserHistoryNavigation()` listens to `window.popstate` while setting `_suppressUrlSync = true`, preventing recursive `pushState`/`replaceState` loops.
- **Deleted / Invalid Entity Handling:** If a shared link references a removed or nonexistent entity ID, `AppState` records `invalidDeepLinkTarget` / `UNREACHABLE_DESTINATION` and displays a clear bilingual message rather than crashing or drawing an invalid route.
- **Privacy Guarantee:** Shared links never serialize PII, tokens, or raw browser storage blobs.
