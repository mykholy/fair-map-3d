# Nazzem Spatial Engine v3.1 — Real AI Spatial Guide & Voice Navigation Report

## 1. Dual-Tier Architecture: Server-Side LLM + Deterministic Fallback

Nazzem Spatial Engine v3.1 delivers a **real optional server-side OpenAI-compatible LLM integration** (`POST /api/ai/guide` in `server.mjs`, resolving `Finding #22`) paired with an **instant deterministic local spatial intent resolver** (`src/ai/SpatialAssistant.js`) so visitor guidance works reliably both with and without external LLM credentials.

- **Server-Only Credentials:** `NAZZEM_AI_API_KEY`, `NAZZEM_AI_BASE_URL` (defaults to `https://api.openai.com/v1`), and `NAZZEM_AI_MODEL` (defaults to `gpt-4o-mini`) reside strictly in backend environment variables and are never exposed to client bundles, network headers, or `/api/health` responses.
- **Transparent Provider Labeling:** The UI badge clearly displays whether an answer came from **`Server LLM`** (`provider: 'server-llm'`) or **`Local Spatial Engine`** (`provider: 'local-deterministic'`), never faking LLM output when running locally.

---

## 2. Grounding, Tool Validation & Prompt-Injection Controls

1. **Bounded Venue Grounding Context (`Finding #1`):**
   - **Client (`SpatialAssistant._buildSafeVenueContext`):** Passes each entity summary through `sanitizeMetadataForPrompt()`, which strips ASCII control characters, neutralizes selected override phrases (`ignore previous instructions`, `<|im_start|>`, `<|im_end|>`, `[INST]`), and truncates names/codes to bounded lengths (`<= 64` chars, max `250` entities). It does **not** strip arbitrary colons such as `system:`.
   - **Server (`server.mjs` `sanitizePromptContext`):** Strips control characters and angle brackets (`<`, `>`), and enforces strict character caps on `query` (`<= 280` chars) and each `venueContext.entities` entry (`<= 260` entries, `<= 80` chars per field). It does **not** perform phrase-level token filtering.
2. **Strict Read-Only Visitor Tool Allowlist (`17` Tools):**
   - `search_entities`, `get_entity_details`, `select_entity`, `focus_entity`, `get_nearest_facility`, `calculate_route`, `calculate_multi_stop_route`, `set_origin`, `switch_floor`, `switch_view`, `start_guided_tour`, `get_route_instructions`, `share_route`, `generate_entity_qr`, `add_to_itinerary`, `clear_route`, `clarify_ambiguous`.
   - Any administrative or mutating tool returned by an upstream model (e.g. `delete_booth`, `publish_venue`, `update_entity`) is **hard-rejected** by `ALLOWED_AI_TOOLS` on both `server.mjs` and `SpatialAssistant.js`.
3. **Computed Spatial Replies & Explicit Positioning Boundaries (`Findings #3, #4`):**
   - When `venueContext.entities` is non-empty, `server.mjs` verifies that every `toId`, `fromId`, `entityId`, `originId`, and every item in `stopIds` and `stops` returned by the LLM exists in that supplied entity list (rejecting unresolved or empty itinerary arrays so `/api/ai/guide` falls back cleanly to deterministic search, while `SpatialAssistant` also rejects any partially unresolved `stopIds`/`stops` list with `ENTITY_NOT_FOUND` to trigger deterministic retry). (Note: `server.mjs` checks against the caller-supplied `venueContext.entities` list rather than loading a separate server-owned venue file during `/api/ai/guide`.)
   - Walking distances (`calculate_route`), multi-stop itinerary totals (`calculate_multi_stop_route`), nearest-facility metrics (`get_nearest_facility`), and turn-by-turn steps (`get_route_instructions`) are **never** overridden by upstream LLM `reply` prose; `SpatialAssistant.formatReply` excludes all four tools from `customServerReply` and always formats the deterministic output computed by `WayfindingEngine`.
   - Explicit `cancelPendingRequest()` aborts return `{ cancelled: true, ok: false }` immediately without falling through to local tool execution (`Finding #4`), while network errors and timeouts still fall back seamlessly to the local deterministic resolver.
   - The assistant never pretends to know live GPS/BLE indoor coordinates unless an actual `PositioningProviderRegistry` session or scanned QR checkpoint is active; otherwise it explicitly names the active or default entrance origin.

---

## 3. Dialect Coverage, Conversational Disambiguation & Timeouts

- **Multilingual & Multi-Dialect Intent Resolution:** Supports **Egyptian Arabic** (`وديني أقرب دورة مياه`, `عاوز أروح جناح A-26`, `لف بيا المعرض`), **Saudi/Gulf Arabic** (`وين دار جورس؟`, `ابغى اقرب كافيه`), **Modern Standard Arabic** (`اعرض الطابق الثاني`, `أضف A-12 لقائمة زيارتي`), and **English** (`Start from gate-2`, `Wheelchair route to A-12 and C-43`).
- **Conversational Ambiguity Resolution:** When a visitor asks for a partial/ambiguous name matching multiple distinct entities with close scores (e.g., multiple cafés or publishers sharing a prefix), `SpatialAssistant` returns `clarify_ambiguous` listing the top numbered candidates and stores `this.pendingClarification`; replying `"1"`, `"الأول"`, or clicking/typing the code immediately completes the intended navigation action!
- **Full-Lifecycle Deadlines, Cancellation & Rate Limiting (`Findings #10, #11, #49, #50, #51, #56`):**
  - `SpatialAssistant` enforces an end-to-end deadline covering both HTTP headers and `res.json()` body streaming (`Finding #51`) plus explicit `cancelPendingRequest()` abort support.
  - `/api/ai/guide` enforces sliding-window per-IP rate limiting (`RATE_LIMIT_AI_PER_MIN`, default `30 req/min`, returning `429 RATE_LIMITED` + `Retry-After`).
  - `VoiceController` guards stale `SpeechRecognition` callbacks (`Finding #56`), and `FairMapEngine` keeps spoken turn-by-turn steps synchronized across every `routechange` event (`Finding #11`).
