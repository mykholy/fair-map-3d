# Nazzem Spatial Engine v3.0 — Voice Navigation & AI Spatial Guide

## 1. Honest Dual-Mode Architecture (`src/ai/SpatialAssistant.js`)

The AI Spatial Guide is built around a **provider-independent interface** with strict transparency:

1. **Local Deterministic Spatial Command Engine (`providerMode: 'local-deterministic'`, Default):**
   - Runs in `< 2 ms` directly in the browser with zero external API keys and full offline capability.
   - Parses **Egyptian Arabic, Saudi/Gulf Arabic, Modern Standard Arabic, and English** natural-language intents into validated engine tool calls grounded in the active venue dataset.
   - Clearly badged in the UI as **`Local Deterministic Spatial Command Engine (No external LLM)`**—never pretending deterministic intent resolution is a generative LLM.
2. **Optional Server-Side AI Proxy (`providerMode: 'server-llm'`, `/api/ai/guide`):**
   - Keeps any LLM credentials (`NAZZEM_AI_API_KEY`) strictly on the server (`server.mjs` or Laravel `naz-api`).
   - Returns structured `{ provider: 'server-llm', tool, args }` validated against the exact same client allowlist, falling back seamlessly to `local-deterministic` if unconfigured or offline.

---

## 2. Frozen 16-Tool Read-Only Visitor Firewall

Visitor AI/voice requests can execute **only** the 16 frozen read-only tools in `ALLOWED_VISITOR_TOOLS`:

`search_entities`, `get_entity_details`, `select_entity`, `focus_entity`, `get_nearest_facility`, `calculate_route`, `calculate_multi_stop_route`, `set_origin`, `switch_floor`, `switch_view`, `start_guided_tour`, `get_route_instructions`, `share_route`, `generate_entity_qr`, `add_to_itinerary`, `clear_route`.

- **Administrative Isolation:** Any tool outside `ALLOWED_VISITOR_TOOLS` (e.g. `MapStudio` mutations, deleting entities, publishing maps) is rejected immediately with `UNAUTHORIZED_TOOL`.
- **Prompt-Injection Defense (`sanitizeMetadataForPrompt`):** Strips HTML tags, control characters, and imperative override patterns (`ignore previous instructions`, `system prompt`, `tool_call`, etc.) from imported venue metadata before constructing prompts or tool outputs.

---

## 3. Verified Multilingual & Dialect Examples

All 9 canonical Arabic dialect & English prompts are verified end-to-end in `tests/unit-v3.test.mjs`:

| User Request | Dialect | Resolved Validated Tool | Engine Action |
| :--- | :--- | :--- | :--- |
| `وديني أقرب دورة مياه.` | Egyptian / Saudi | `get_nearest_facility` (`restroom`) | Computes shortest navigable route to nearest restroom. |
| `عاوز أروح جناح A-26.` | Egyptian Arabic | `calculate_route` (`toId: 'A-26'`) | Selects `A-26` and renders turn-by-turn route. |
| `فين دار جورس؟` | Egyptian Arabic | `select_entity` (`G-12`) | Fuzzy-matches Dar Jors, highlights unit, and calculates route. |
| `اعملي رحلة للأجنحة دي.` | Egyptian Arabic | `calculate_multi_stop_route` | Optimizes stop order via 2-Opt TSP and renders multi-stop itinerary. |
| `عاوز أقرب كافيه.` | Egyptian Arabic | `get_nearest_facility` (`cafe`) | Routes to closest navigable café. |
| `عاوز مسار مناسب للكرسي المتحرك.` | Egyptian / MSA | `calculate_route` (`accessibleOnly: true`) | Activates wheelchair mode (elevators/ramps only) and computes route. |
| `اعرضلي الطابق الثاني.` | MSA / Gulf / Egyptian | `switch_floor` (`F2`) | Transitions active 2D/3D map floor to `F2`. |
| `لف بيا المعرض.` | Egyptian Arabic | `start_guided_tour` | Switches to 3D and starts spline guided tour along active route. |
| `شارك المسار ده على الموبايل.` | Egyptian Arabic | `share_route` | Opens mobile handoff QR & share link dialog. |

---

## 4. Browser Voice Navigation (`src/ai/VoiceController.js`)

- **Speech-to-Text (`SpeechRecognition` / `webkitSpeechRecognition`):** Triggered via the search-bar microphone (`#voiceSearchBtn`) or AI panel mic (`#aiVoiceBtn`), supporting `ar-SA`, `ar-EG`, and `en-US` with graceful fallback to text chat when browser STT is unavailable.
- **Text-to-Speech (`window.speechSynthesis`):** Provides **Speak Directions**, **Next Step** (advances based on confirmed visitor step progression—never fabricating live indoor GPS), **Repeat**, **Pause/Resume**, and **Mute/Unmute**.
