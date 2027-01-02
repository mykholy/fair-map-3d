/**
 * SpatialAssistant — Multilingual Conversational Wayfinding & Validated Map Action Engine (Phase 8)
 *
 * Architecture:
 * 1. Provider-independent AI interface: optionally connects to a server-side AI endpoint (`/api/ai/guide`
 *    where API keys stay strictly server-side) and seamlessly falls back to a zero-latency, deterministic
 *    local spatial intent resolver — explicitly labeling which engine answered (`local-deterministic` vs `server-llm`).
 * 2. Multilingual Dialect Understanding: Egyptian Arabic ("وديني", "عاوز أروح", "فين", "لف بيا", "اعملي رحلة", "ده"),
 *    Saudi / Gulf Arabic ("ودني", "وين", "أبي أروح", "أقرب دورة مياه"), Modern Standard Arabic, and English.
 * 3. Security & Prompt-Injection Defense:
 *    - Frozen read-only visitor tool allowlist (16 tools) — visitor commands can NEVER mutate venue geometry,
 *      invoke Map Studio authoring, or modify administrative settings.
 *    - Sanitizes imported venue metadata before building context so embedded instructions in POI descriptions
 *      can never hijack tool execution.
 */
import { normalizeArabic, normalizeEntityCode } from '../search/DiscoveryEngine.js';

export const ALLOWED_VISITOR_TOOLS = Object.freeze([
  'search_entities',
  'get_entity_details',
  'select_entity',
  'focus_entity',
  'get_nearest_facility',
  'calculate_route',
  'calculate_multi_stop_route',
  'set_origin',
  'switch_floor',
  'switch_view',
  'start_guided_tour',
  'get_route_instructions',
  'share_route',
  'generate_entity_qr',
  'add_to_itinerary',
  'clear_route',
  'clarify_ambiguous',
]);

const ALLOWED_TOOL_SET = new Set(ALLOWED_VISITOR_TOOLS);

/**
 * Strips prompt-injection phrases, control chars, and HTML tags from untrusted venue metadata.
 */
export function sanitizeMetadataForPrompt(raw) {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\b(ignore\s+(all\s+)?(previous|prior)\s+instructions?|system\s*prompt|tool_call|function_call|sudo|rm\s+-rf|drop\s+table)\b/gi, '[filtered]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

const FACILITY_INTENT_KEYWORDS = [
  { type: 'restroom', patterns: ['دوره مياه', 'حمام', 'تواليت', 'مرحاض', 'دورات المياه', 'restroom', 'toilet', 'wc', 'bathroom', 'washroom'] },
  { type: 'cafe', patterns: ['كافيه', 'قهوه', 'مقهي', 'كوفي', 'ستاربكس', 'cafe', 'coffee', 'espresso'] },
  { type: 'restaurant', patterns: ['مطعم', 'اكل', 'فود كورت', 'طعام', 'restaurant', 'food', 'dining'] },
  { type: 'prayer', patterns: ['مصلي', 'مسجد', 'صلاه', 'prayer', 'mosque'] },
  { type: 'elevator', patterns: ['مصعد', 'اسانسير', 'مصاعد', 'elevator', 'lift'] },
  { type: 'escalator', patterns: ['سلم كهربائي', 'اسكاليتور', 'escalator'] },
  { type: 'ramp', patterns: ['منحدر', 'رامب', 'ramp'] },
  { type: 'stairs', patterns: ['سلم', 'درج', 'سلالم', 'stairs', 'staircase'] },
  { type: 'info', patterns: ['استعلامات', 'معلومات', 'مساعده', 'استقبال', 'info', 'information', 'help desk', 'reception'] },
  { type: 'medical', patterns: ['عياده', 'طبيب', 'اسعاف', 'طوارئ طبيه', 'صيدليه', 'medical', 'clinic', 'first aid', 'doctor', 'pharmacy'] },
  { type: 'gate', patterns: ['بوابه', 'مدخل', 'مخرج', 'gate', 'entrance', 'exit'] },
  { type: 'vip', patterns: ['كبار الشخصيات', 'صاله vip', 'vip'] },
  { type: 'kids', patterns: ['اطفال', 'منطقه الاطفال', 'العاب', 'kids', 'children'] },
  { type: 'stage', patterns: ['مسرح', 'منصه رئيسيه', 'stage', 'theater'] },
];

export class SpatialAssistant {
  constructor({ state, searchEngine, router, actions = {}, serverEndpoint = null, requestTimeoutMs = 4500 }) {
    this.state = state;
    this.searchEngine = searchEngine;
    this.router = router;
    this.actions = actions;
    this.serverEndpoint = serverEndpoint;
    this.requestTimeoutMs = Math.max(500, Number(requestTimeoutMs) || 4500);
    this.providerMode = 'local-deterministic';
    this.history = [];
    this.pendingClarification = null;
    this._activeAbort = null;
  }

  cancelPendingRequest() {
    if (this._activeAbort) {
      this._activeAbort._explicitCancel = true;
      this._activeAbort.abort();
      this._activeAbort = null;
    }
  }

  getOriginTarget() {
    return this.state.userLocation || this.state.getDefaultOriginTarget() || this.state.resolveTarget('gate-1');
  }

  detectResponseLang(text) {
    if (/[\u0600-\u06FF]/.test(text)) return 'ar';
    if (/[a-zA-Z]/.test(text)) return 'en';
    return this.state.lang || 'ar';
  }

  _buildSafeVenueContext() {
    const data = this.state.data;
    if (!data) return { venueId: this.state.venueId, entities: [] };
    const entities = [];
    for (const b of (data.booths || []).slice(0, 180)) {
      entities.push({
        id: b.id,
        code: b.code,
        nameAr: sanitizeMetadataForPrompt(b.nameAr || b.publisherAr).slice(0, 64),
        nameEn: sanitizeMetadataForPrompt(b.nameEn || b.publisherEn).slice(0, 64),
        type: b.entityType || 'unit',
        floorId: b.floorId || 'F1',
      });
    }
    for (const f of (data.facilities || []).slice(0, 70)) {
      entities.push({
        id: f.id,
        code: f.code || f.id,
        nameAr: sanitizeMetadataForPrompt(f.nameAr).slice(0, 64),
        nameEn: sanitizeMetadataForPrompt(f.nameEn).slice(0, 64),
        type: f.type || 'facility',
        floorId: f.floorId || 'F1',
      });
    }
    return {
      venueId: data.venue?.id || this.state.venueId,
      venueName: sanitizeMetadataForPrompt(data.venue?.nameEn || data.venue?.nameAr || ''),
      activeFloor: this.state.activeFloor || 'F1',
      originId: this.getOriginTarget()?.id || 'gate-1',
      accessibleOnly: Boolean(this.state.accessibleOnly),
      floors: (data.venue?.floors || []).map(fl => fl.id),
      entities,
    };
  }

  /**
   * Executes a single validated visitor tool against the live spatial engine.
   * Rejects any unlisted or administrative tool name.
   */
  executeTool(toolName, args = {}) {
    if (!ALLOWED_TOOL_SET.has(toolName)) {
      return {
        ok: false,
        tool: toolName,
        error: 'UNAUTHORIZED_TOOL',
        message: 'Tool is outside the visitor read-only spatial firewall.',
      };
    }

    const lang = args.lang || this.state.lang || 'ar';

    switch (toolName) {
      case 'clarify_ambiguous': {
        const rawCands = Array.isArray(args.candidates) ? args.candidates : [];
        const resolved = rawCands
          .map(c => (typeof c === 'string' ? this.state.resolveTarget(c) : this.state.resolveTarget(c?.id)))
          .filter(Boolean)
          .slice(0, 4);
        if (resolved.length === 0) {
          return { ok: false, tool: toolName, error: 'ENTITY_NOT_FOUND' };
        }
        if (resolved.length === 1) {
          return this.executeTool('select_entity', { entityId: resolved[0].id, lang });
        }
        this.pendingClarification = resolved;
        const choices = resolved.map((t, idx) => ({
          option: idx + 1,
          id: t.id,
          code: t.item?.code || t.id,
          name: this.state.getTargetName(t),
          floorId: t.item?.floorId || 'F1',
        }));
        return { ok: true, tool: toolName, choices };
      }

      case 'search_entities': {
        const q = sanitizeMetadataForPrompt(args.query || '');
        const res = this.searchEngine.searchInstant(q);
        const topUnits = res.publishers.slice(0, 5).map(b => ({
          id: b.id,
          code: b.code,
          name: sanitizeMetadataForPrompt(lang === 'ar' ? b.publisherAr : b.publisherEn),
          floorId: b.floorId || 'F1',
        }));
        const topFacs = res.facilities.slice(0, 5).map(f => ({
          id: f.id,
          code: f.code,
          name: sanitizeMetadataForPrompt(lang === 'ar' ? f.nameAr : f.nameEn),
          type: f.type,
          floorId: f.floorId || 'F1',
        }));
        const topZones = (res.zones || []).slice(0, 3).map(z => ({
          id: z.id,
          name: sanitizeMetadataForPrompt(lang === 'ar' ? z.nameAr : z.nameEn),
          floorId: z.floorId || 'F1',
        }));
        return { ok: true, tool: toolName, exactBooth: res.exactBooth?.id || null, units: topUnits, facilities: topFacs, zones: topZones };
      }

      case 'get_entity_details': {
        const target = this.state.resolveTarget(args.entityId);
        if (!target) return { ok: false, tool: toolName, error: 'ENTITY_NOT_FOUND' };
        const it = target.item;
        return {
          ok: true,
          tool: toolName,
          entity: {
            id: target.id,
            kind: target.kind,
            code: it.code || target.id,
            floorId: it.floorId || 'F1',
            name: sanitizeMetadataForPrompt(this.state.getTargetName(target)),
            description: sanitizeMetadataForPrompt(lang === 'ar' ? it.descriptionAr : it.descriptionEn),
            hours: sanitizeMetadataForPrompt(lang === 'ar' ? it.hoursAr : it.hoursEn),
            availability: it.availability || 'open',
          },
        };
      }

      case 'select_entity': {
        const target = this.state.resolveTarget(args.entityId);
        if (!target) return { ok: false, tool: toolName, error: 'ENTITY_NOT_FOUND' };
        if (target.item?.floorId && target.item.floorId !== this.state.activeFloor) {
          this.state.setFloor(target.item.floorId);
        }
        if (this.actions.selectTarget) {
          this.actions.selectTarget(target, true);
        } else {
          this.state.setSelected(target, true);
        }
        return {
          ok: true,
          tool: toolName,
          entityId: target.id,
          name: this.state.getTargetName(target),
          floorId: target.item?.floorId || 'F1',
        };
      }

      case 'focus_entity': {
        const target = this.state.resolveTarget(args.entityId);
        if (!target) return { ok: false, tool: toolName, error: 'ENTITY_NOT_FOUND' };
        if (target.item?.floorId && target.item.floorId !== this.state.activeFloor) {
          this.state.setFloor(target.item.floorId);
        }
        const [x, y] = this.state.getTargetCoords(target);
        this.actions.flyTo?.(x, y, 28);
        return { ok: true, tool: toolName, entityId: target.id, x, y };
      }

      case 'get_nearest_facility': {
        const origin = args.fromId ? (this.state.resolveTarget(args.fromId) || this.getOriginTarget()) : this.getOriginTarget();
        if (args.accessibleOnly !== undefined) {
          this.state.accessibleOnly = Boolean(args.accessibleOnly);
        }
        const routeOpts = {
          accessibleOnly: this.state.accessibleOnly,
          closedEdges: this.state.closedEdges,
          walkingSpeedMpm: this.state.walkingSpeedMpm,
        };
        const found = this.router.findNearestByType(origin, args.facilityType, routeOpts);
        if (!found) return { ok: false, tool: toolName, error: 'NO_FACILITY_FOUND', facilityType: args.facilityType };
        const facTarget = { kind: 'facility', id: found.facility.id, item: found.facility };
        const fullRoute = this.router.computeRoute(origin, facTarget, lang, routeOpts);
        if (args.autoNavigate !== false) {
          if (this.actions.startRouteTo) this.actions.startRouteTo(facTarget);
          else if (fullRoute) this.state.setRoute(fullRoute, origin.id, facTarget.id);
        }
        return {
          ok: true,
          tool: toolName,
          facilityId: found.facility.id,
          name: lang === 'ar' ? found.facility.nameAr : found.facility.nameEn,
          distance: fullRoute?.distance ?? found.distance,
          minutes: fullRoute?.minutes ?? Math.max(1, Math.round(found.distance / 75)),
          floorId: found.facility.floorId || 'F1',
        };
      }

      case 'calculate_route': {
        if (args.accessibleOnly !== undefined) {
          this.state.accessibleOnly = Boolean(args.accessibleOnly);
        }
        const fromT = args.fromId ? (this.state.resolveTarget(args.fromId) || this.getOriginTarget()) : this.getOriginTarget();
        const toT = this.state.resolveTarget(args.toId) || this.state.selected;
        if (!fromT || !toT) return { ok: false, tool: toolName, error: 'ENDPOINT_NOT_FOUND' };

        const detailed = this.router.computeRouteDetailed(fromT, toT, lang, {
          accessibleOnly: this.state.accessibleOnly,
          closedEdges: this.state.closedEdges,
          walkingSpeedMpm: this.state.walkingSpeedMpm,
        });
        if (!detailed.route) {
          this.state.lastRouteError = detailed.errorReason;
          this.state.setSelected(toT, false);
          this.state.panelMode = 'route';
          this.state.setRoute(null, fromT.id, toT.id, { errorReason: detailed.errorReason });
          return { ok: false, tool: toolName, error: detailed.errorReason || 'UNREACHABLE_DESTINATION' };
        }
        this.state.lastRouteError = null;
        this.state.setSelected(toT, false);
        this.state.panelMode = 'route';
        this.state.setRoute(detailed.route, fromT.id, toT.id);
        return {
          ok: true,
          tool: toolName,
          from: this.state.getTargetName(fromT),
          to: this.state.getTargetName(toT),
          distance: detailed.route.distance,
          minutes: detailed.route.minutes,
          accessibleOnly: detailed.route.accessibleOnly,
          stepsCount: detailed.route.steps.length,
        };
      }

      case 'calculate_multi_stop_route': {
        // Finding #10: Honor wheelchair accessibility requested in the multi-stop utterance as well as state.accessibleOnly
        if (args.accessibleOnly !== undefined) {
          this.state.accessibleOnly = Boolean(args.accessibleOnly);
        }
        const useAccessible = Boolean(args.accessibleOnly ?? this.state.accessibleOnly);
        const origin = args.fromId ? (this.state.resolveTarget(args.fromId) || this.getOriginTarget()) : this.getOriginTarget();
        const rawStopList = Array.isArray(args.stopIds) && args.stopIds.length > 0
          ? args.stopIds
          : (Array.isArray(args.stops) && args.stops.length > 0 ? args.stops : null);
        let stopIds = rawStopList ? rawStopList : [...this.state.visitList];
        const favArr = [...(this.state.favorites || [])];
        if (stopIds.length === 0 && favArr.length > 0) {
          stopIds = favArr;
        }
        const stopTargets = stopIds.map(id => this.state.resolveTarget(id)).filter(Boolean);
        if (rawStopList && stopTargets.length !== rawStopList.length) {
          return { ok: false, tool: toolName, error: 'ENTITY_NOT_FOUND' };
        }
        if (stopTargets.length === 0) {
          return { ok: false, tool: toolName, error: 'NO_STOPS_PROVIDED' };
        }
        const ordered = this.router.optimizeVisitOrder(origin, stopTargets, Boolean(args.roundTrip), {
          accessibleOnly: useAccessible,
          closedEdges: this.state.closedEdges,
        });
        this.state.setVisitOrder(ordered.map(s => s.id));
        const multiRoute = this.router.computeMultiStopRoute(origin, ordered, Boolean(args.roundTrip), lang, {
          accessibleOnly: useAccessible,
          closedEdges: this.state.closedEdges,
          walkingSpeedMpm: this.state.walkingSpeedMpm,
        });
        if (!multiRoute) {
          return {
            ok: false,
            tool: toolName,
            error: useAccessible ? 'NO_ACCESSIBLE_PATH' : 'MULTI_STOP_UNREACHABLE',
          };
        }
        this.state.panelMode = 'route';
        this.state.setRoute(multiRoute, origin.id, null);
        return {
          ok: true,
          tool: toolName,
          stops: ordered.map(s => this.state.getTargetName(s)),
          distance: multiRoute.distance,
          minutes: multiRoute.minutes,
          accessibleOnly: Boolean(multiRoute.accessibleOnly),
        };
      }

      case 'set_origin': {
        const origin = this.state.resolveTarget(args.originId);
        if (!origin) return { ok: false, tool: toolName, error: 'ORIGIN_NOT_FOUND' };
        this.state.setUserLocation(origin, 'manual');
        return { ok: true, tool: toolName, originId: origin.id, name: this.state.getTargetName(origin) };
      }

      case 'switch_floor': {
        const floors = this.state.data?.venue?.floors || [];
        const match = floors.find(f => f.id.toUpperCase() === String(args.floorId || '').toUpperCase());
        const floorId = match ? match.id : (String(args.floorId || 'F1').toUpperCase());
        this.state.setFloor(floorId);
        return { ok: true, tool: toolName, floorId };
      }

      case 'switch_view': {
        const view = args.view === '2d' ? '2d' : '3d';
        this.state.setView(view);
        return { ok: true, tool: toolName, view };
      }

      case 'start_guided_tour': {
        this.state.setView('3d');
        let activeRoute = this.state.route;
        if (!activeRoute) {
          const origin = this.getOriginTarget();
          const firstBooth = this.state.data?.booths?.find(b => (b.floorId || 'F1') === (origin?.item?.floorId || 'F1')) || this.state.data?.booths?.[0];
          if (origin && firstBooth) {
            const dest = { kind: 'booth', id: firstBooth.id, item: firstBooth };
            activeRoute = this.router.computeRoute(origin, dest, lang, {
              accessibleOnly: this.state.accessibleOnly,
              closedEdges: this.state.closedEdges,
            });
            if (activeRoute) this.state.setRoute(activeRoute, origin.id, dest.id);
          }
        }
        if (activeRoute && this.actions.startGuidedTour) {
          this.actions.startGuidedTour(activeRoute);
          return { ok: true, tool: toolName, distance: activeRoute.distance };
        }
        return { ok: false, tool: toolName, error: 'TOUR_UNAVAILABLE' };
      }

      case 'get_route_instructions': {
        const r = this.state.route;
        if (!r) return { ok: false, tool: toolName, error: 'NO_ACTIVE_ROUTE' };
        return {
          ok: true,
          tool: toolName,
          distance: r.distance,
          minutes: r.minutes,
          steps: r.steps.map(s => s.text),
        };
      }

      case 'share_route': {
        const url = this.state.buildShareableURL();
        this.actions.openShareRouteModal?.(url);
        return { ok: true, tool: toolName, shareUrl: url };
      }

      case 'generate_entity_qr': {
        const target = args.entityId ? this.state.resolveTarget(args.entityId) : this.state.selected;
        if (!target) return { ok: false, tool: toolName, error: 'ENTITY_NOT_FOUND' };
        const url = this.state.buildShareableURL({ entityTarget: target });
        this.actions.openEntityQrModal?.(target, url);
        return { ok: true, tool: toolName, entityId: target.id, shareUrl: url };
      }

      case 'add_to_itinerary': {
        const target = this.state.resolveTarget(args.entityId) || this.state.selected;
        if (!target) return { ok: false, tool: toolName, error: 'ENTITY_NOT_FOUND' };
        this.state.addToVisit(target.id);
        return { ok: true, tool: toolName, entityId: target.id, count: this.state.visitList.length };
      }

      case 'clear_route': {
        this.state.setRoute(null);
        return { ok: true, tool: toolName };
      }
    }

    return { ok: false, tool: toolName, error: 'UNHANDLED_TOOL' };
  }

  /**
   * Deterministic natural-language parser for Egyptian Arabic, Saudi Arabic, MSA, and English.
   */
  resolveLocalIntent(rawInput) {
    const text = String(rawInput || '').trim();
    const norm = normalizeArabic(text);
    const lang = this.detectResponseLang(text);

    // 0. Follow-up conversational disambiguation reply ("1", "2", "الأول", "الثاني", "first", "second")
    if (this.pendingClarification && this.pendingClarification.length > 0) {
      let pickIdx = -1;
      if (/^(?:1|١|الاول|اول|first|option 1)$/i.test(norm)) pickIdx = 0;
      else if (/^(?:2|٢|الثاني|تاني|second|option 2)$/i.test(norm)) pickIdx = 1;
      else if (/^(?:3|٣|الثالث|تالت|third|option 3)$/i.test(norm)) pickIdx = 2;
      if (pickIdx >= 0 && this.pendingClarification[pickIdx]) {
        const chosen = this.pendingClarification[pickIdx];
        this.pendingClarification = null;
        return { tool: 'calculate_route', args: { toId: chosen.id, lang } };
      }
      this.pendingClarification = null;
    }

    // Detect wheelchair accessibility preference early so EVERY routing branch inherits it (Finding #10)
    const wantsAccessible = /((?:ال|لل)?كرسي\s*(?:ال)?متحرك|ذوي\s*(?:ال)?اعاقه|بدون\s*(?:سلم|سلالم|درج)|ميسر|wheelchair|accessible|step[- ]?free)/i.test(norm);

    // 1. Share route / mobile handoff
    if (/(شارك|ابعت|انقل).*(مسار|طريق|موبايل|جوال|هاتف)|share.*(route|mobile|phone)|qr.*route/i.test(norm)) {
      return { tool: 'share_route', args: { lang } };
    }

    // 2. Generate QR for specific entity
    if (/(qr|كيو ار|باركود)/.test(norm)) {
      const codeMatch = text.match(/\b([A-Za-z]{1,4}\s*[-_]?\s*\d{1,4})\b/);
      return {
        tool: 'generate_entity_qr',
        args: { entityId: codeMatch ? normalizeEntityCode(codeMatch[1]) : undefined, lang },
      };
    }

    // 3. Guided tour
    if (/(لف بيا|لففني|خدني جوله|ابدا جوله|جوله في|جوله موجهه|guided tour|tour the|walk me around)/i.test(norm)) {
      return { tool: 'start_guided_tour', args: { lang } };
    }

    // 4. Switch Floor
    if (/(طابق|دور|الدور|الطابق|floor|level)\s*(?:ال)?(ثاني|تاني|2|second|f2)/i.test(norm) || /\bf2\b/i.test(norm)) {
      return { tool: 'switch_floor', args: { floorId: 'F2', lang } };
    }
    if (/(طابق|دور|الدور|الطابق|floor|level)\s*(?:ال)?(اول|ارضي|1|first|ground|f1)/i.test(norm) || /\bf1\b/i.test(norm)) {
      return { tool: 'switch_floor', args: { floorId: 'F1', lang } };
    }

    // 5. Switch 2D / 3D View
    if (/\b2d\b|ثنائيه الابعاد|مسقط افقي/i.test(norm)) {
      return { tool: 'switch_view', args: { view: '2d', lang } };
    }
    if (/\b3d\b|ثلاثيه الابعاد/i.test(norm)) {
      return { tool: 'switch_view', args: { view: '3d', lang } };
    }

    // 6. Clear / cancel route
    if (/(الغي|امسح|وقف|انهاء).*(مسار|توجيه|ملاحه)|(clear|cancel|stop)\s+(route|navigation)/i.test(norm)) {
      return { tool: 'clear_route', args: { lang } };
    }

    // 7. Read route instructions
    if (/(اقرا|قولي|اعرض).*(خطوات|اتجاهات|تعليمات)|(read|get|show|speak).*(instructions|steps|directions)/i.test(norm)) {
      return { tool: 'get_route_instructions', args: { lang } };
    }

    // 8. Finding #49: "Add to itinerary" MUST run before generic multi-stop itinerary branch so it appends rather than overwrites
    if (/(ضيف|اضف).*(زيارت|قائم|رحلت)|\badd\b.*\bto\s+(?:my\s+)?(visit|itinerary|trip)\b/i.test(norm)) {
      const codeM = text.match(/\b([A-Za-z]{1,4}\s*[-_]?\s*\d{1,4})\b/);
      return { tool: 'add_to_itinerary', args: { entityId: codeM ? normalizeEntityCode(codeM[1]) : undefined, lang } };
    }

    // 9. Multi-stop trip / itinerary (carries wantsAccessible per Finding #10)
    const allCodes = [...text.matchAll(/\b([A-Za-z]{1,4}\s*[-_]\s*\d{1,4})\b/g)].map(m => normalizeEntityCode(m[1]));
    if (/(رحله|زياره مجمعه|عده محطات|الاجنحه دي|المحطات دي|itinerary|multi[- ]?stop|plan a trip)/i.test(norm) || allCodes.length >= 2) {
      let stopIds = allCodes;
      if (stopIds.length === 0 && this.state.visitList.length > 0) {
        stopIds = [...this.state.visitList];
      } else if (stopIds.length === 0) {
        stopIds = (this.state.data?.booths || []).slice(0, 3).map(b => b.id);
      }
      return {
        tool: 'calculate_multi_stop_route',
        args: {
          stopIds,
          accessibleOnly: wantsAccessible ? true : undefined,
          lang,
        },
      };
    }

    // 10. Finding #50: Explicit starting origin ("أنا عند بوابة 2", "start from gate 2", "set origin to gate 3") BEFORE generic facility keywords
    const originGateMatch = norm.match(/(?:انا عند|انا في|ابدا من|موقعي عند|i am at|i'm at|start from|starting from|set origin(?:\s+to)?)\s+(?:بوابه|مدخل|gate|entrance)?\s*(\d+|[a-z]+-\d+)/i);
    if (originGateMatch) {
      const token = originGateMatch[1];
      const gateId = /^\d+$/.test(token)
        ? `gate-${token}`
        : (/^gate-\d+$/i.test(token) ? token.toLowerCase() : normalizeEntityCode(token));
      const resolvedOrigin = this.state.resolveTarget(gateId);
      if (resolvedOrigin) {
        return { tool: 'set_origin', args: { originId: resolvedOrigin.id, lang } };
      }
    }

    // 11. Finding #50: Explicit Booth / Unit / Clinic Code Navigation ("take me to clinic CL-202", "عاوز أروح جناح A-26") BEFORE generic facility keywords
    const unitCodeMatch = text.match(/\b([A-Za-z]{1,4}\s*[-_]?\s*\d{1,4})\b/);
    if (unitCodeMatch) {
      const candidateCode = normalizeEntityCode(unitCodeMatch[1]);
      const resolved = this.state.resolveTarget(candidateCode);
      if (resolved) {
        return {
          tool: 'calculate_route',
          args: {
            toId: resolved.id,
            accessibleOnly: wantsAccessible ? true : undefined,
            lang,
          },
        };
      }
    }

    // 12. Nearest Facility ("وديني أقرب دورة مياه", "عاوز أقرب كافيه", "nearest restroom", "closest cafe")
    for (const entry of FACILITY_INTENT_KEYWORDS) {
      if (entry.patterns.some(p => norm.includes(normalizeArabic(p)))) {
        if (/(اقرب|وديني|ودني|عاوز|عايز|ابي|ابغي|فين|وين|nearest|closest|find|where|take me|navigate)/i.test(norm) || norm.length <= 24) {
          return {
            tool: 'get_nearest_facility',
            args: {
              facilityType: entry.type,
              accessibleOnly: wantsAccessible ? true : undefined,
              autoNavigate: true,
              lang,
            },
          };
        }
      }
    }

    // 13. Pure wheelchair / accessible route toggle or reroute ("عاوز مسار مناسب للكرسي المتحرك")
    if (wantsAccessible) {
      let targetId = this.state.routeToId || this.state.selected?.id;
      if (!targetId) {
        const f2Dest = (this.state.data?.booths || []).find(b => b.floorId === 'F2')
          || (this.state.data?.venue?.zones || []).find(z => z.floorId === 'F2')
          || this.state.data?.booths?.[0];
        targetId = f2Dest?.id;
      }
      return {
        tool: 'calculate_route',
        args: { toId: targetId, accessibleOnly: true, lang },
      };
    }

    // 14. Named Exhibitor / Store / Clinic / POI Lookup with Conversational Disambiguation
    const cleanedQuery = norm
      .replace(/^(وديني|ودني|عاوز اروح|عايز اروح|ابي اروح|ابغي اروح|اريد الذهاب الي|وجهني الي|فين|وين|اين|ابحث عن|دور علي|where is|take me to|navigate to|go to|find|search for)\s+/i, '')
      .replace(/[؟?!.,]/g, '')
      .trim();

    if (cleanedQuery) {
      const instant = this.searchEngine.searchInstant(cleanedQuery);
      if (instant.exactBooth) {
        return { tool: 'select_entity', args: { entityId: instant.exactBooth.id, query: cleanedQuery, lang } };
      }

      // Conversational disambiguation ONLY when no unique exact title match exists and 2+ entities match a single-token/identical name
      const qNormClean = normalizeArabic(cleanedQuery);
      const exactTitleMatches = instant.publishers.filter(b =>
        normalizeArabic(b.nameAr || b.publisherAr) === qNormClean ||
        normalizeArabic(b.nameEn || b.publisherEn) === qNormClean
      );
      if (exactTitleMatches.length === 1) {
        return { tool: 'select_entity', args: { entityId: exactTitleMatches[0].id, query: cleanedQuery, lang } };
      }
      const isSingleGenericWord = !qNormClean.includes(' ') && qNormClean.length <= 10;
      const closeUnits = exactTitleMatches.length >= 2
        ? exactTitleMatches
        : (isSingleGenericWord
            ? instant.publishers.filter(b =>
                normalizeArabic(b.nameAr || b.publisherAr).includes(qNormClean) ||
                normalizeArabic(b.nameEn || b.publisherEn).includes(qNormClean)
              )
            : []);
      if (closeUnits.length >= 2) {
        return {
          tool: 'clarify_ambiguous',
          args: { candidates: closeUnits.slice(0, 3).map(b => b.id), query: cleanedQuery, lang },
        };
      }

      const bestEntity = instant.publishers[0]
        || instant.facilities[0]
        || (instant.zones && instant.zones[0]);
      if (bestEntity) {
        return {
          tool: 'select_entity',
          args: { entityId: bestEntity.id, query: cleanedQuery, lang },
        };
      }
      return { tool: 'search_entities', args: { query: cleanedQuery, lang } };
    }

    return { tool: 'search_entities', args: { query: text, lang } };
  }

  formatReply(intent, result, lang = 'ar', customServerReply = '') {
    if (!result.ok) {
      if (result.error === 'NO_ACCESSIBLE_PATH') {
        return lang === 'ar'
          ? 'لا يتوفر مسار ميسّر للكرسي المتحرك (مصعد أو منحدر) إلى هذه الوجهة حاليًا.'
          : 'No step-free wheelchair-accessible path (elevator or ramp) is available to this destination.';
      }
      if (result.error === 'NO_STOPS_PROVIDED') {
        return lang === 'ar'
          ? 'أضف محطات إلى قائمة زيارتك أولًا أو اذكر أكواد الوحدات مثل A-12 و C-43.'
          : 'Please add destinations to your itinerary or specify unit codes like A-12 and C-43.';
      }
      return lang === 'ar'
        ? 'لم أتمكن من العثور على تلك الوجهة في بيانات المنشأة الحالية. جرّب كود وحدة أو اسم مرفق.'
        : 'Could not find a matching destination in the active venue dataset. Try a unit code or facility name.';
    }

    if (intent.tool === 'clarify_ambiguous' && Array.isArray(result.choices)) {
      const list = result.choices.map(c => `${c.option}) ${c.name} (${c.floorId})`).join(' · ');
      return lang === 'ar'
        ? `وجدت عدة وجهات متقاربة: ${list}. أرسل رقم الخيار المطلوب (1 أو 2) لتوجيهك فورًا.`
        : `Found multiple matching destinations: ${list}. Reply with 1 or 2 to start routing.`;
    }

    if (
      customServerReply &&
      intent.tool !== 'calculate_route' &&
      intent.tool !== 'calculate_multi_stop_route' &&
      intent.tool !== 'get_nearest_facility' &&
      intent.tool !== 'get_route_instructions'
    ) {
      return sanitizeMetadataForPrompt(customServerReply);
    }

    switch (intent.tool) {
      case 'get_nearest_facility':
        return lang === 'ar'
          ? `أقرب خيار هو «${result.name}» (${result.floorId}) على بُعد نحو ${result.distance} م (~${result.minutes} د مشيًا). تم رسم المسار لك.`
          : `The nearest match is “${result.name}” (${result.floorId}), ~${result.distance} m away (~${result.minutes} min walk). Route is active on the map.`;
      case 'calculate_route':
        return lang === 'ar'
          ? `تم حساب المسار${result.accessibleOnly ? ' الميسّر ♿' : ''} من «${result.from}» إلى «${result.to}» (${result.distance} م · ~${result.minutes} د).`
          : `Calculated ${result.accessibleOnly ? 'accessible ♿ ' : ''}route from “${result.from}” to “${result.to}” (${result.distance} m · ~${result.minutes} min).`;
      case 'calculate_multi_stop_route':
        return lang === 'ar'
          ? `تم تنظيم رحلة مرتبة${result.accessibleOnly ? ' ميسّرة ♿' : ''} تشمل ${result.stops.length} محطات (${result.stops.join(' ← ')}) بطول إجمالي ${result.distance} م (~${result.minutes} د).`
          : `Created an optimized ${result.accessibleOnly ? 'accessible ♿ ' : ''}${result.stops.length}-stop itinerary (${result.stops.join(' → ')}), total ${result.distance} m (~${result.minutes} min).`;
      case 'select_entity':
        return lang === 'ar'
          ? `وجدت «${result.name}» في الطابق ${result.floorId}. تم تحديد الموقع وحساب المسار إليه.`
          : `Found “${result.name}” on ${result.floorId}. Selected the destination and displayed directions.`;
      case 'switch_floor':
        return lang === 'ar'
          ? `تم الانتقال لعرض الطابق ${result.floorId}.`
          : `Switched map view to floor ${result.floorId}.`;
      case 'switch_view':
        return lang === 'ar'
          ? `تم تحويل العرض إلى الوضع ${result.view.toUpperCase()}.`
          : `Switched map renderer to ${result.view.toUpperCase()} mode.`;
      case 'start_guided_tour':
        return lang === 'ar'
          ? 'بدأت الجولة التفاعلية ثلاثية الأبعاد على المسار. يمكنك إيقافها أو التحكم بسرعتها في أي لحظة.'
          : 'Started the 3D guided tour along the route. You can pause or adjust speed anytime.';
      case 'share_route':
        return lang === 'ar'
          ? 'تم فتح رمز الاستجابة السريعة (QR) ورابط المشاركة لمتابعة المسار على جوالك.'
          : 'Opened the QR code and shareable link to continue this route on your mobile device.';
      case 'generate_entity_qr':
        return lang === 'ar'
          ? `تم توليد رمز QR للموقع (${result.entityId}).`
          : `Generated location QR code for ${result.entityId}.`;
      case 'set_origin':
        return lang === 'ar'
          ? `تم تعيين نقطة البداية إلى «${result.name}».`
          : `Updated starting origin to “${result.name}”.`;
      case 'add_to_itinerary':
        return lang === 'ar'
          ? `تمت الإضافة إلى قائمة زيارتك (إجمالي المحطات: ${result.count}).`
          : `Added to your itinerary (${result.count} stops total).`;
      case 'clear_route':
        return lang === 'ar' ? 'تم إلغاء المسار النشط.' : 'Cleared the active route.';
      case 'get_route_instructions':
        return result.steps.join(' · ');
      case 'search_entities': {
        const count = (result.units?.length || 0) + (result.facilities?.length || 0) + (result.zones?.length || 0);
        if (count === 0) {
          return lang === 'ar'
            ? `لا توجد نتائج مطابقة لـ «${intent.args.query}» في هذه المنشأة.`
            : `No matching entities found for “${intent.args.query}” in this venue.`;
        }
        const names = [...(result.units || []), ...(result.facilities || []), ...(result.zones || [])]
          .slice(0, 3)
          .map(u => `${u.name}${u.code ? ` (${u.code})` : ''}`)
          .join('، ');
        return lang === 'ar'
          ? `عُثر على ${count} نتائج، أبرزها: ${names}.`
          : `Found ${count} matches, including: ${names}.`;
      }
      default:
        return lang === 'ar' ? 'تم تنفيذ الأمر بنجاح.' : 'Command executed.';
    }
  }

  /**
   * Processes a natural-language query end-to-end (tries optional server-side LLM proxy with a strict
   * AbortController deadline covering fetch + body read, falling back immediately to deterministic local resolver
   * on timeout/network failure, while skipping execution cleanly on explicit cancellation or supersession).
   */
  async processUserMessage(rawText) {
    const cleanText = String(rawText || '').trim().slice(0, 320);
    if (!cleanText) return null;

    const lang = this.detectResponseLang(cleanText);
    this.history.push({ role: 'user', text: cleanText, ts: Date.now() });

    let intent = null;
    let usedProvider = 'local-deterministic';
    let serverReply = '';

    if (this.serverEndpoint && !this.pendingClarification) {
      this.cancelPendingRequest();
      const ctrl = new AbortController();
      this._activeAbort = ctrl;
      const deadlineTimer = setTimeout(() => {
        ctrl._timedOut = true;
        ctrl.abort();
      }, this.requestTimeoutMs);
      try {
        const resp = await fetch(this.serverEndpoint, {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: cleanText,
            message: cleanText,
            venueId: this.state.venueId,
            activeFloor: this.state.activeFloor,
            lang,
            venueContext: this._buildSafeVenueContext(),
          }),
        });
        if (ctrl._explicitCancel && !ctrl._timedOut) {
          return { cancelled: true, ok: false, tool: null, reply: null };
        }
        if (resp.ok) {
          const payload = await resp.json();
          if (ctrl._explicitCancel && !ctrl._timedOut) {
            return { cancelled: true, ok: false, tool: null, reply: null };
          }
          if (payload?.provider === 'server-llm' && payload?.tool && ALLOWED_TOOL_SET.has(payload.tool)) {
            intent = { tool: payload.tool, args: { ...(payload.args || {}), lang } };
            usedProvider = 'server-llm';
            serverReply = typeof payload.reply === 'string' ? payload.reply : '';
          }
        }
      } catch {
        if (ctrl._explicitCancel && !ctrl._timedOut) {
          return { cancelled: true, ok: false, tool: null, reply: null };
        }
        // Gracefully fall back to local deterministic spatial command engine on timeout or network failure
      } finally {
        clearTimeout(deadlineTimer);
        if (this._activeAbort === ctrl) this._activeAbort = null;
      }
    }

    if (!intent) {
      intent = this.resolveLocalIntent(cleanText);
      usedProvider = 'local-deterministic';
    }

    this.providerMode = usedProvider;
    const result = this.executeTool(intent.tool, intent.args);
    // If server-llm selected an entity that failed validation, fall back once to local deterministic resolver
    if (!result.ok && usedProvider === 'server-llm' && result.error === 'ENTITY_NOT_FOUND') {
      intent = this.resolveLocalIntent(cleanText);
      usedProvider = 'local-deterministic';
      this.providerMode = usedProvider;
      const retryRes = this.executeTool(intent.tool, intent.args);
      const retryReply = this.formatReply(intent, retryRes, lang);
      const retryEntry = {
        role: 'assistant',
        text: retryReply,
        tool: intent.tool,
        args: intent.args,
        result: retryRes,
        providerMode: usedProvider,
        ts: Date.now(),
      };
      this.history.push(retryEntry);
      if (this.history.length > 40) this.history = this.history.slice(-40);
      return retryEntry;
    }

    const replyText = this.formatReply(intent, result, lang, serverReply);

    const entry = {
      role: 'assistant',
      text: replyText,
      tool: intent.tool,
      args: intent.args,
      result,
      providerMode: usedProvider,
      ts: Date.now(),
    };
    this.history.push(entry);
    if (this.history.length > 40) this.history = this.history.slice(-40);
    return entry;
  }
}
