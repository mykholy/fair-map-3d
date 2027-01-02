/**
 * UIController — Complete Bilingual Visitor, Voice/AI, Share/QR, Studio v3 & Importer UI (Nazzem Spatial Engine v3.1)
 */
import { t, getDomainCopy } from '../i18n.js';
import {
  generateQRSvg,
  generateQRPngDataUrl,
  generatePrintableQRCardHtml,
} from '../qr.js';
import { highlightText } from '../search/DiscoveryEngine.js';
import { BOOTH_TEMPLATES, VENUE_TYPES, sanitizeColor, sanitizeUrl, sanitizeImageUrl } from '../data/VenueSchema.js';
import { BUNDLED_FIXTURES } from '../data/BundledVenues.js';
import { FloorPlanIngestionPipeline } from '../ingestion/FloorPlanIngestionPipeline.js';

const QUICK_FILTERS = [
  { type: 'gate', svg: '<path d="M4 3h9v14H4v-2h7V5H4V3zm5 7l-3-3v2H2v2h4v2l3-3z"/>' },
  { type: 'restroom', svg: '<path d="M7 3a1.8 1.8 0 110 3.6A1.8 1.8 0 017 3zm6 0a1.8 1.8 0 110 3.6A1.8 1.8 0 0113 3zM5 8h4v5H8v4H6v-4H5V8zm6 0h4l1 5h-2v4h-2v-4h-2l1-5z"/>' },
  { type: 'prayer', svg: '<path d="M10 2c2 2.4 5 4 5 7v8H5V9c0-3 3-4.6 5-7zm0 4.2c-1.4 1.4-2.3 2.4-2.3 3.8v5h4.6v-5c0-1.4-.9-2.4-2.3-3.8z"/>' },
  { type: 'info', svg: '<path d="M10 2a8 8 0 100 16 8 8 0 000-16zm1 12H9V9h2v5zm0-7H9V5h2v2z"/>' },
  { type: 'cafe', svg: '<path d="M4 5h10v5.5a4 4 0 01-4 4H8a4 4 0 01-4-4V5zm10 1h1.8a1.8 1.8 0 010 3.6H14V6zM3 16h12v1.5H3V16z"/>' },
  { type: 'elevator', svg: '<path d="M4 3h12v14H4V3zm3 4l3-3 3 3H7zm0 6h6l-3 3-3-3z"/>' },
  { type: 'medical', svg: '<path d="M8 3h4v5h5v4h-5v5H8v-5H3V8h5V3z"/>' },
  { type: 'kids', svg: '<path d="M10 2.5a2.8 2.8 0 110 5.6 2.8 2.8 0 010-5.6zM5.5 11a4.5 4.5 0 019 0v5.5H12v-3H8v3H5.5V11z"/>' },
  { type: 'stage', svg: '<path d="M10 3a2.8 2.8 0 012.8 2.8v3a2.8 2.8 0 01-5.6 0v-3A2.8 2.8 0 0110 3zm-4.8 5.8h1.5a3.3 3.3 0 006.6 0h1.5a4.8 4.8 0 01-4 4.7V16h2.2v1.5H7V16h2.2v-2.5a4.8 4.8 0 01-4-4.7z"/>' },
];

const NEAREST_TYPES = [
  { type: 'restroom', color: '#0e7490', svg: QUICK_FILTERS[1].svg },
  { type: 'prayer', color: '#1e3a8a', svg: QUICK_FILTERS[2].svg },
  { type: 'info', color: '#1565d8', svg: QUICK_FILTERS[3].svg },
  { type: 'cafe', color: '#8d5b3c', svg: QUICK_FILTERS[4].svg },
  { type: 'elevator', color: '#0d9488', svg: QUICK_FILTERS[5].svg },
  { type: 'gate', color: '#0b7a43', svg: QUICK_FILTERS[0].svg },
];

const DOMAIN_SUGGESTED_QUERIES = {
  exhibition: {
    ar: ['A-12', 'A-26', 'جورس', 'رياض', 'C-43'],
    en: ['A-12', 'A-26', 'Jors', 'Riyadh', 'C-43'],
  },
  mall: {
    ar: ['M-101', 'M-105', 'D-201', 'قهوة', 'سينما'],
    en: ['M-101', 'M-105', 'D-201', 'Coffee', 'Cinema'],
  },
  hospital: {
    ar: ['H-101', 'القلب', 'الأشعة', 'الصيدلية', 'مصعد'],
    en: ['H-101', 'Cardiology', 'Radiology', 'Pharmacy', 'Elevator'],
  },
  office: {
    ar: ['O-101', 'اجتماعات', 'مختبر', 'استقبال', 'مقهى'],
    en: ['O-101', 'Boardroom', 'AI Lab', 'Reception', 'Cafe'],
  },
};

const DEMO_FLOOR_PLAN_FIXTURES = [
  { id: 'exhibition', labelAr: 'مخطط معرض تقني (SVG)', labelEn: 'Tech Exhibition Hall (SVG)', path: './data/fixtures/exhibition-plan.svg', fileName: 'exhibition-plan.svg', venueType: 'exhibition', expectedUnits: 6 },
  { id: 'mall', labelAr: 'مخطط جناح مول تجاري (SVG)', labelEn: 'Galleria Shopping Mall (SVG)', path: './data/fixtures/shopping-mall-plan.svg', fileName: 'shopping-mall-plan.svg', venueType: 'mall', expectedUnits: 5 },
  { id: 'hospital', labelAr: 'مخطط عيادات مستشفى (GeoJSON)', labelEn: 'Outpatient Hospital Wing (GeoJSON)', path: './data/fixtures/hospital-wing-plan.geojson', fileName: 'hospital-wing-plan.geojson', venueType: 'hospital', expectedUnits: 4 },
];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ico(pathHtml, size = 15) {
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" fill="currentColor" aria-hidden="true">${pathHtml}</svg>`;
}

export class UIController {
  constructor({
    state,
    data,
    searchEngine,
    router,
    map2d,
    map3d,
    studio,
    assistant,
    voice,
    perfOverlay,
    analytics,
    onSwitchVenue,
  }) {
    this.state = state;
    this.data = data;
    this.searchEngine = searchEngine;
    this.router = router;
    this.map2d = map2d;
    this.map3d = map3d;
    this.studio = studio;
    this.assistant = assistant;
    this.voice = voice;
    this.perfOverlay = perfOverlay;
    this.analytics = analytics;
    this.onSwitchVenue = onSwitchVenue;

    this.searchResults = { publishers: [], facilities: [], zones: [], sections: [], books: [], booksLoading: false, booksError: false };
    this.alternativeRoutes = [];
    this.activeAltRouteIdx = 0;
    this._altRouteContextKey = null;
    this._altClosedEdgesOverride = null;
    this._uiRouteReqSeq = 0;
    this._uiRouteAbortCtrl = null;
    this._pendingRouteRequest = null;
    this.routeComputing = false;
    this._lastAsyncRouteMeta = { fromWorker: false, seq: 0 };
    this._visitPreviewCache = { key: null, route: null, computing: false, seq: 0 };
    this._venueSwitchGen = 0;
    this.activeResultIdx = -1;
    this.stepsExpanded = false;
    this.studioValidation = null;
    this.lastImportPreview = null;
    this.presentationMode = false;
    this.miniMapCollapsed = false;
    this.toastTimer = null;
    this.kioskTimer = null;
    this.windowListeners = [];

    this.els = {
      panel: document.getElementById('panel'),
      collapsePanelBtn: document.getElementById('collapsePanelBtn'),
      reopenPanelBtn: document.getElementById('reopenPanelBtn'),
      reopenPanelText: document.getElementById('reopenPanelText'),
      venueSelect: document.getElementById('venueSelect'),
      venueSelectLabel: document.getElementById('venueSelectLabel'),
      sheetHandle: document.getElementById('sheetHandle'),
      q: document.getElementById('q'),
      voiceSearchBtn: document.getElementById('voiceSearchBtn'),
      clearSearchBtn: document.getElementById('clearSearchBtn'),
      filterStrip: document.getElementById('filterStrip'),
      panelBody: document.getElementById('panelBody'),
      langBtn: document.getElementById('langBtn'),
      mobileLangBtn: document.getElementById('mobileLangBtn'),
      aiGuideBtn: document.getElementById('aiGuideBtn'),
      mobileAiBtn: document.getElementById('mobileAiBtn'),
      mobileSettingsBtn: document.getElementById('mobileSettingsBtn'),
      settingsBtn: document.getElementById('settingsBtn'),
      openVisitBtn: document.getElementById('openVisitBtn'),
      openFacilitiesBtn: document.getElementById('openFacilitiesBtn'),
      visitBadge: document.getElementById('visitBadge'),
      explodeBtn: document.getElementById('explodeBtn'),
      exitPresentationBtn: document.getElementById('exitPresentationBtn'),
      miniMapWrap: document.getElementById('miniMapWrap'),
      miniMapToggleBtn: document.getElementById('miniMapToggleBtn'),
      miniMapTitle: document.getElementById('miniMapTitle'),
      miniMapCard: document.getElementById('miniMapCard'),
      miniMapSvg: document.getElementById('miniMapSvg'),
      layersBtn: document.getElementById('layersBtn'),
      layersPanel: document.getElementById('layersPanel'),
      legendBtn: document.getElementById('legendBtn'),
      legendPanel: document.getElementById('legendPanel'),
      floorSwitch: document.getElementById('floorSwitch'),
      desktopQrSvg: document.getElementById('desktopQrSvg'),
      facilitiesDialog: document.getElementById('facilitiesDialog'),
      routeQrDialog: document.getElementById('routeQrDialog'),
      visitQrDialog: document.getElementById('visitQrDialog'),
      locationQrDialog: document.getElementById('locationQrDialog'),
      importerDialog: document.getElementById('importerDialog'),
      printRouteSheet: document.getElementById('printRouteSheet'),
      tourBar: document.getElementById('tourBar'),
      fpBar: document.getElementById('fpBar'),
      srAnnouncer: document.getElementById('srAnnouncer'),
      toast: document.getElementById('toast'),
    };

    this.refreshSectionColors();
    this.applyVenueBranding();
    this.bindStaticEvents();
    this.bindStateEvents();
    this.bindVoiceEvents();
    this.setupKioskIdleReset();
    this.renderStaticChrome();
    this.renderFloorSwitcher();
    this.renderDesktopQR();
    this.renderMiniMap();
    this.renderPanel();

    if (this.state.debugHud) {
      this.perfOverlay?.setEnabled(true);
    }
  }

  addWindowListener(type, fn, options) {
    window.addEventListener(type, fn, options);
    this.windowListeners.push({ type, fn, options });
  }

  domainCopy() {
    return getDomainCopy(this.state.lang, this.data?.venue?.venueType || 'exhibition');
  }

  activeMap() {
    return (this.state.view === '3d' && this.map3d) ? this.map3d : this.map2d;
  }

  /**
   * Finding #13: Honor caller overrides (`closedEdges` Set/Array, `accessibleOnly`, `walkingSpeedMpm`)
   * rather than reading exclusively from `this.state.closedEdges`.
   */
  routeOptions(overrides = {}) {
    let closed = this.state.closedEdges;
    if (overrides.closedEdges !== undefined && overrides.closedEdges !== null) {
      closed = overrides.closedEdges instanceof Set
        ? overrides.closedEdges
        : new Set(Array.isArray(overrides.closedEdges) ? overrides.closedEdges : []);
    }
    return {
      accessibleOnly: overrides.accessibleOnly ?? this.state.accessibleOnly,
      closedEdges: closed,
      walkingSpeedMpm: overrides.walkingSpeedMpm ?? this.state.walkingSpeedMpm,
    };
  }

  _computeRouteContextKey(route, closedSet = null) {
    if (!route || route.isMultiStop) return null;
    const closed = closedSet || this._altClosedEdgesOverride || this.state.closedEdges || new Set();
    const closedKey = [...closed].sort().join(',');
    return `${route.from?.id || ''}->${route.to?.id || ''}|a11y:${Boolean(route.accessibleOnly)}|closed:${closedKey}`;
  }

  _cancelVisitPreview() {
    this._visitPreviewSeq = (this._visitPreviewSeq || 0) + 1;
    if (this._visitPreviewAbortCtrl) {
      this._visitPreviewAbortCtrl.abort();
      this._visitPreviewAbortCtrl = null;
    }
    if (this._visitPreviewCache?.computing) {
      this._visitPreviewCache = { key: null, route: null, computing: false, seq: 0 };
    }
  }

  _beginVisitPreviewRequest() {
    if (this._visitPreviewAbortCtrl) {
      this._visitPreviewAbortCtrl.abort();
    }
    const seq = (this._visitPreviewSeq = (this._visitPreviewSeq || 0) + 1);
    if (this._visitPreviewCache?.computing && this._visitPreviewCache.seq !== seq) {
      this._visitPreviewCache = { key: null, route: null, computing: false, seq: 0 };
    }
    this._visitPreviewAbortCtrl = new AbortController();
    return { seq, signal: this._visitPreviewAbortCtrl.signal };
  }

  _cancelPendingUiRoute() {
    this._uiRouteReqSeq++;
    if (this._uiRouteAbortCtrl) {
      this._uiRouteAbortCtrl.abort();
      this._uiRouteAbortCtrl = null;
    }
    this._cancelVisitPreview();
    this._pendingRouteRequest = null;
    this.routeComputing = false;
  }

  _beginAsyncRouteRequest() {
    if (this._uiRouteAbortCtrl) {
      this._uiRouteAbortCtrl.abort();
    }
    const seq = ++this._uiRouteReqSeq;
    this._uiRouteAbortCtrl = new AbortController();
    return { seq, signal: this._uiRouteAbortCtrl.signal };
  }

  /**
   * Finding #12 + P2.11: Synchronize `this.alternativeRoutes` whenever `state.route` changes through ANY
   * entry point (including `SpatialAssistant`, `FairMapEngine.calculateRoute`, multi-stop, or `clearRoute`),
   * computing secondary alternatives off-main-thread via `RouteWorker`.
   */
  syncAlternativeRoutesWithActiveRoute() {
    const route = this.state.route;
    if (!route || route.isMultiStop || !route.from || !route.to) {
      this.alternativeRoutes = [];
      this.activeAltRouteIdx = 0;
      this._altRouteContextKey = null;
      this._altClosedEdgesOverride = null;
      return;
    }

    const activeKey = this._computeRouteContextKey(route);
    if (this._altRouteContextKey === activeKey && this.alternativeRoutes.includes(route)) {
      this.activeAltRouteIdx = Math.max(0, this.alternativeRoutes.indexOf(route));
      return;
    }

    // Install primary route immediately without synchronous main-thread recalculation, then hydrate alternatives asynchronously
    this._altClosedEdgesOverride = null;
    const opts = this.routeOptions({ accessibleOnly: Boolean(route.accessibleOnly) });
    const ctxKey = this._computeRouteContextKey(route, opts.closedEdges);
    this.alternativeRoutes = [route];
    this.activeAltRouteIdx = 0;
    this._altRouteContextKey = ctxKey;

    if (typeof this.router.computeAlternativeRoutesAsync === 'function') {
      const { seq, signal } = this._beginAsyncRouteRequest();
      this.router.computeAlternativeRoutesAsync(route.from, route.to, this.state.lang, {
        ...opts,
        maxAlternatives: 2,
      }, { signal }).then((altRes) => {
        if (altRes?.cancelled || seq !== this._uiRouteReqSeq) return;
        if (this.state.route !== route || this._computeRouteContextKey(this.state.route) !== ctxKey) return;
        const deduped = [route];
        for (const ar of (altRes?.routes || [])) {
          const isDup = deduped.some(prev => Math.abs(prev.distance - ar.distance) < 1 && prev.steps.length === ar.steps.length);
          if (!isDup) deduped.push(ar);
        }
        this.alternativeRoutes = deduped;
        this.activeAltRouteIdx = 0;
        if (deduped.length > 1 && this.state.panelMode === 'route') {
          this.renderRouteView();
        }
      });
    }
  }

  getOriginSourceLabel() {
    const src = this.state.originSource || 'default';
    if (src === 'checkpoint') return t(this.state.lang, 'originSourceCheckpoint');
    if (src === 'manual') return t(this.state.lang, 'originSourceManual');
    return t(this.state.lang, 'originSourceDefault');
  }

  recomputeActiveRoute() {
    const route = this.state.route;
    const pendingReq = this._pendingRouteRequest;
    if (!route && !this.state.routeToId && !pendingReq) return;

    // Prioritize an active pending request's kind & endpoints over the previously installed route (R3 #10)
    const isMulti = pendingReq
      ? pendingReq.kind === 'multi'
      : Boolean(route?.isMultiStop);

    if (isMulti) {
      const openRoutePanel = Boolean(pendingReq?.openRoutePanel);
      const startT = this.state.resolveTarget(this.state.visitStartId) || this.state.getDefaultOriginTarget();
      const stopsT = this.state.visitList.map(id => this.state.resolveTarget(id));
      const allValid = Boolean(startT) && stopsT.length > 0 && stopsT.every(Boolean);
      this.alternativeRoutes = [];
      this._altRouteContextKey = null;
      if (!allValid) {
        this._cancelPendingUiRoute();
        this.state.setRoute(null);
        return;
      }
      if (typeof this.router.computeMultiStopRouteAsync === 'function') {
        const { seq, signal } = this._beginAsyncRouteRequest();
        this._pendingRouteRequest = { kind: 'multi', seq, openRoutePanel };
        this.routeComputing = true;
        this.router.computeMultiStopRouteAsync(startT, stopsT, this.state.visitRoundTrip, this.state.lang, this.routeOptions(), { signal })
          .then((res) => {
            if (res?.cancelled || seq !== this._uiRouteReqSeq) return;
            if (this._pendingRouteRequest?.seq === seq) this._pendingRouteRequest = null;
            this.routeComputing = false;
            this._lastAsyncRouteMeta = { fromWorker: Boolean(res?.fromWorker), seq };
            if (openRoutePanel && res?.route) {
              this.state.panelMode = 'route';
            }
            this.state.setRoute(res?.route || null);
          });
      } else {
        const syncMulti = this.router.computeMultiStopRoute(startT, stopsT, this.state.visitRoundTrip, this.state.lang, this.routeOptions());
        if (openRoutePanel && syncMulti) this.state.panelMode = 'route';
        this.state.setRoute(syncMulti);
      }
    } else {
      const fId = pendingReq?.fromId || this.state.routeFromId || route?.from?.id;
      const dId = pendingReq?.toId || this.state.routeToId || route?.to?.id;
      const f = this.state.resolveTarget(fId) || this.state.userLocation || this.state.getDefaultOriginTarget();
      const dest = this.state.resolveTarget(dId);
      if (f && dest) {
        this.computeAndSetSingleRoute(f, dest, {
          pushHistory: Boolean(pendingReq?.pushHistory),
          closedEdges: pendingReq?.closedEdges,
        });
      } else {
        this._cancelPendingUiRoute();
        this.state.setRoute(null);
      }
    }
  }

  computeAndSetSingleRoute(fromTarget, toTarget, {
    pushHistory = false,
    closedEdges = undefined,
    accessibleOnly = undefined,
    walkingSpeedMpm = undefined,
    syncImmediate = false,
  } = {}) {
    if (!syncImmediate && typeof this.router.computeRouteAsync === 'function') {
      return this._computeAndSetSingleRouteAsync(fromTarget, toTarget, {
        pushHistory,
        closedEdges,
        accessibleOnly,
        walkingSpeedMpm,
      });
    }

    this._cancelPendingUiRoute();
    const opts = this.routeOptions({ closedEdges, accessibleOnly, walkingSpeedMpm });
    const detailed = this.router.computeRouteDetailed(fromTarget, toTarget, this.state.lang, opts);
    if (!detailed.route) {
      this.state.lastRouteError = detailed.errorReason || 'UNREACHABLE_DESTINATION';
      this.alternativeRoutes = [];
      this.activeAltRouteIdx = 0;
      this._altRouteContextKey = null;
      this._altClosedEdgesOverride = null;
      this.state.setRoute(null, fromTarget.id, toTarget.id, { pushHistory });
      this.state.emit('route.failed', {
        fromId: fromTarget.id,
        toId: toTarget.id,
        reason: this.state.lastRouteError,
      });
      return null;
    }

    this.state.lastRouteError = null;
    const rawAlts = this.router.computeAlternativeRoutes(fromTarget, toTarget, this.state.lang, {
      ...opts,
      maxAlternatives: 2,
    });
    const deduped = [];
    for (const ar of (rawAlts.length ? rawAlts : [detailed.route])) {
      const isDup = deduped.some(prev => Math.abs(prev.distance - ar.distance) < 1 && prev.steps.length === ar.steps.length);
      if (!isDup) deduped.push(ar);
    }
    this.alternativeRoutes = deduped;
    this.activeAltRouteIdx = 0;
    this._altClosedEdgesOverride = closedEdges !== undefined && closedEdges !== null ? opts.closedEdges : null;
    const primary = this.alternativeRoutes[0];
    this._altRouteContextKey = this._computeRouteContextKey(primary, opts.closedEdges);
    this.voice?.setRouteSteps(primary.steps);
    this.state.setRoute(primary, fromTarget.id, toTarget.id, { pushHistory });
    return primary;
  }

  async _computeAndSetSingleRouteAsync(fromTarget, toTarget, {
    pushHistory = false,
    closedEdges = undefined,
    accessibleOnly = undefined,
    walkingSpeedMpm = undefined,
  } = {}) {
    const { seq, signal } = this._beginAsyncRouteRequest();
    this._pendingRouteRequest = {
      kind: 'single',
      seq,
      fromId: fromTarget.id,
      toId: toTarget.id,
      pushHistory,
      closedEdges,
    };
    const opts = this.routeOptions({ closedEdges, accessibleOnly, walkingSpeedMpm });
    const lang = this.state.lang;
    this.routeComputing = true;
    this.state.lastRouteError = null;
    if (!this.state.route && this.state.panelMode === 'route') {
      this.renderRouteView();
    }

    const detailed = await this.router.computeRouteAsync(fromTarget, toTarget, lang, opts, { signal });
    if (detailed?.cancelled || seq !== this._uiRouteReqSeq) {
      return null;
    }

    if (!detailed?.route) {
      if (this._pendingRouteRequest?.seq === seq) this._pendingRouteRequest = null;
      this.routeComputing = false;
      this._lastAsyncRouteMeta = { fromWorker: Boolean(detailed?.fromWorker), seq };
      this.state.lastRouteError = detailed?.errorReason || 'UNREACHABLE_DESTINATION';
      this.alternativeRoutes = [];
      this.activeAltRouteIdx = 0;
      this._altRouteContextKey = null;
      this._altClosedEdgesOverride = null;
      this.state.setRoute(null, fromTarget.id, toTarget.id, { pushHistory });
      this.state.emit('route.failed', {
        fromId: fromTarget.id,
        toId: toTarget.id,
        reason: this.state.lastRouteError,
      });
      return null;
    }

    const altRes = await this.router.computeAlternativeRoutesAsync(fromTarget, toTarget, lang, {
      ...opts,
      maxAlternatives: 2,
    }, { signal });
    if (altRes?.cancelled || seq !== this._uiRouteReqSeq) {
      return null;
    }

    if (this._pendingRouteRequest?.seq === seq) this._pendingRouteRequest = null;
    this.routeComputing = false;
    this._lastAsyncRouteMeta = { fromWorker: Boolean(detailed.fromWorker), seq };
    this.state.lastRouteError = null;
    const rawAlts = altRes?.routes || [];
    const deduped = [];
    for (const ar of (rawAlts.length ? rawAlts : [detailed.route])) {
      const isDup = deduped.some(prev => Math.abs(prev.distance - ar.distance) < 1 && prev.steps.length === ar.steps.length);
      if (!isDup) deduped.push(ar);
    }
    this.alternativeRoutes = deduped;
    this.activeAltRouteIdx = 0;
    this._altClosedEdgesOverride = closedEdges !== undefined && closedEdges !== null ? opts.closedEdges : null;
    const primary = this.alternativeRoutes[0];
    this._altRouteContextKey = this._computeRouteContextKey(primary, opts.closedEdges);
    this.voice?.setRouteSteps(primary.steps);
    this.state.setRoute(primary, fromTarget.id, toTarget.id, { pushHistory });
    return primary;
  }

  refreshSectionColors() {
    this.secColors = new Map((this.data.venue.sections || []).map(s => [s.id, sanitizeColor(s.color, '#1565d8')]));
  }

  setData(newData) {
    if (newData?.venue?.id && this.data?.venue?.id && newData.venue.id !== this.data.venue.id) {
      this._venueSwitchGen++;
    }
    this._cancelPendingUiRoute();
    this._visitPreviewCache = { key: null, route: null, computing: false, seq: 0 };
    this.data = newData;
    this.refreshSectionColors();
    this.applyVenueBranding();
    this.els.explodeBtn?.setAttribute('aria-pressed', String(Boolean(this.map3d?.explodedView)));
    this.renderStaticChrome();
    this.renderFloorSwitcher();
    this.renderMiniMap();
    if (!this.els.legendPanel.hidden) this.renderLegend();
    this.renderPanel();
  }

  announceSR(msg) {
    if (this.els.srAnnouncer) this.els.srAnnouncer.textContent = msg;
  }

  showToast(msg) {
    this.els.toast.textContent = msg;
    this.els.toast.classList.add('show');
    this.announceSR(msg);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.els.toast.classList.remove('show'), 2600);
  }

  // -------------------------------------------------------------------------
  // VOICE CONTROLLER BINDINGS
  // -------------------------------------------------------------------------
  bindVoiceEvents() {
    if (!this.voice) return;
    this.voice.addEventListener('sttstate', ({ detail }) => {
      this.els.voiceSearchBtn?.classList.toggle('listening', Boolean(detail.listening));
    });
    this.voice.addEventListener('stterror', ({ detail }) => {
      this.showToast(detail.message || 'Voice input unavailable');
    });
  }

  triggerVoiceInput() {
    if (!this.voice) return;
    this.voice.setLanguage(this.state.lang);
    const started = this.voice.startListening({
      onInterim: (txt) => {
        if (this.els.q) this.els.q.value = txt;
      },
      onResult: async (finalTxt) => {
        if (this.els.q) {
          this.els.q.value = finalTxt;
          this.els.clearSearchBtn.hidden = !finalTxt;
        }
        if (this.assistant) {
          this.state.panelMode = 'ai';
          await this.assistant.processUserMessage(finalTxt);
          this.renderPanel();
        } else {
          this.runSearch(finalTxt);
        }
      },
    });
    if (!started && !this.voice.sttSupported) {
      // Open AI Spatial Guide chat panel directly as accessible fallback!
      this.state.panelMode = 'ai';
      this.renderPanel();
    }
  }

  // -------------------------------------------------------------------------
  // KIOSK MODE IDLE AUTO-RESET
  // -------------------------------------------------------------------------
  setupKioskIdleReset() {
    const bump = () => {
      if (!this.state.kioskMode) return;
      clearTimeout(this.kioskTimer);
      this.kioskTimer = setTimeout(() => {
        if (!this.state.kioskMode) return;
        this.els.q.value = '';
        this.els.clearSearchBtn.hidden = true;
        this.state.setQuery('');
        this.state.setRoute(null);
        this.state.setSelected(null, false);
        this.state.activeFilter = null;
        const firstFloor = this.data.venue.floors?.[0]?.id || 'F1';
        this.state.setFloor(firstFloor);
        this.state.setUserLocation(this.state.getDefaultOriginTarget(), 'default');
        this.state.panelMode = 'home';
        this.map3d?.cameraCtrl.stopTour(false);
        if (this.map3d?.cameraCtrl.mode === 'first-person') this.map3d.cameraCtrl.setMode('isometric', true);
        this.map2d.fitAll(true);
        this.map3d?.fitAll(true);
        this.renderFilters();
        this.renderPanel();
        this.showToast(t(this.state.lang, 'kioskResetNotice'));
      }, 60000);
    };

    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => {
      this.addWindowListener(ev, bump, { passive: true });
    });
    this.state.addEventListener('kioskchange', () => {
      clearTimeout(this.kioskTimer);
      if (this.state.kioskMode) bump();
    });
    if (this.state.kioskMode) bump();
  }

  // -------------------------------------------------------------------------
  // STATIC DOM, SIDEBAR COLLAPSE, VENUE SWITCHER & SHEET GESTURES
  // -------------------------------------------------------------------------
  bindStaticEvents() {
    // Search input + keyboard navigation
    this.els.q.addEventListener('input', () => {
      const val = this.els.q.value;
      this.els.clearSearchBtn.hidden = !val;
      this.activeResultIdx = -1;
      this.runSearch(val);
    });

    this.els.q.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.clearSearch();
        return;
      }
      if (this.state.panelMode !== 'search') return;
      const cards = [...this.els.panelBody.querySelectorAll('.result-card')];
      if (cards.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.activeResultIdx = (this.activeResultIdx + 1) % cards.length;
        this.highlightActiveSearchCard(cards);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.activeResultIdx = (this.activeResultIdx - 1 + cards.length) % cards.length;
        this.highlightActiveSearchCard(cards);
      } else if (e.key === 'Enter' && this.activeResultIdx >= 0) {
        e.preventDefault();
        const card = cards[this.activeResultIdx];
        const primaryBtn = card?.querySelector('[data-focus-id], [data-route-id]');
        primaryBtn?.click();
      }
    });

    this.els.clearSearchBtn.addEventListener('click', () => this.clearSearch());
    this.els.voiceSearchBtn?.addEventListener('click', () => this.triggerVoiceInput());

    // Multi-Venue Switcher
    this.els.venueSelect?.addEventListener('change', async (e) => {
      const nextVenueId = e.target.value;
      if (nextVenueId && this.onSwitchVenue) {
        try {
          await this.onSwitchVenue(nextVenueId);
        } catch (err) {
          this.showToast(err?.message || 'Venue switch failed');
        }
      }
    });

    // Collapsible Desktop Sidebar
    const setDesktopPanelCollapsed = (collapsed) => {
      this.state.sidebarCollapsed = collapsed;
      document.body.dataset.sidebarCollapsed = collapsed ? '1' : '0';
      this.els.panel.classList.toggle('panel-collapsed', collapsed);
      if (this.els.reopenPanelBtn) this.els.reopenPanelBtn.hidden = !collapsed;
    };
    this.els.collapsePanelBtn?.addEventListener('click', () => setDesktopPanelCollapsed(true));
    this.els.reopenPanelBtn?.addEventListener('click', () => setDesktopPanelCollapsed(false));

    // AI Spatial Assistant Toggle
    const toggleAiPanel = () => {
      this.state.panelMode = this.state.panelMode === 'ai' ? 'home' : 'ai';
      if (this.state.panelMode === 'ai' && window.innerWidth <= 760) {
        this.setMobileSheetState('expanded');
      }
      this.renderPanel();
    };
    this.els.aiGuideBtn?.addEventListener('click', toggleAiPanel);
    this.els.mobileAiBtn?.addEventListener('click', toggleAiPanel);

    // Language & Settings
    const onLang = () => this.state.toggleLang();
    this.els.langBtn.addEventListener('click', onLang);
    this.els.mobileLangBtn.addEventListener('click', onLang);

    const toggleSettings = () => {
      this.state.panelMode = this.state.panelMode === 'settings' ? 'home' : 'settings';
      if (this.state.panelMode === 'settings' && window.innerWidth <= 760) {
        this.setMobileSheetState('expanded');
      }
      this.renderPanel();
    };
    this.els.settingsBtn?.addEventListener('click', toggleSettings);
    this.els.mobileSettingsBtn?.addEventListener('click', toggleSettings);

    // 2D / 3D Switcher (with synchronized viewport transfer!)
    document.getElementById('btn2d').addEventListener('click', () => this.switchViewSynchronized('2d'));
    document.getElementById('btn3d').addEventListener('click', () => {
      if (!this.map3d) {
        this.showToast(t(this.state.lang, 'webglFallbackWarn'));
        return;
      }
      this.switchViewSynchronized('3d');
    });

    // Map Toolbar Controls
    document.getElementById('zin').addEventListener('click', () => this.activeMap().zoomBy(0.76));
    document.getElementById('zout').addEventListener('click', () => this.activeMap().zoomBy(1.3));
    document.getElementById('rotl').addEventListener('click', () => this.map3d?.rotateBy(-Math.PI / 6));
    document.getElementById('rotr').addEventListener('click', () => this.map3d?.rotateBy(Math.PI / 6));
    document.getElementById('topBtn').addEventListener('click', () => {
      if (!this.map3d) return;
      const isTop = this.map3d.cameraCtrl.mode === 'top-down' || this.map3d.cameraCtrl.mode === 'top';
      this.map3d.cameraCtrl.setMode(isTop ? 'isometric' : 'top-down', true);
    });
    this.els.explodeBtn?.addEventListener('click', () => {
      if (!this.map3d) return;
      const next = !this.map3d.explodedView;
      this.map3d.setExplodedView(next, true);
      this.els.explodeBtn.setAttribute('aria-pressed', String(next));
      if (this.state.panelMode === 'settings') this.renderSettingsView();
    });
    document.getElementById('compassBtn').addEventListener('click', () => this.map3d?.resetNorth());
    document.getElementById('resetBtn').addEventListener('click', () => {
      this.map2d.fitAll(true);
      this.map3d?.fitAll(true);
    });

    // Presentation Mode Exit Button
    this.els.exitPresentationBtn?.addEventListener('click', () => {
      this.setPresentationMode(false);
      if (this.state.panelMode === 'settings') this.renderSettingsView();
    });

    // Mini-Map Radar Collapse & Click-to-Navigate
    this.els.miniMapToggleBtn?.addEventListener('click', () => {
      this.miniMapCollapsed = !this.miniMapCollapsed;
      if (this.els.miniMapCard) this.els.miniMapCard.hidden = this.miniMapCollapsed;
      this.els.miniMapToggleBtn.setAttribute('aria-expanded', String(!this.miniMapCollapsed));
    });
    this.els.miniMapSvg?.addEventListener('click', (e) => {
      const rect = this.els.miniMapSvg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const hall = this.data?.venue?.hall || { width: 120, depth: 80 };
      const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const wx = rx * (hall.width || 120);
      const wy = ry * (hall.depth || 80);
      this.activeMap().flyTo(wx, wy, this.state.view === '3d' ? 42 : 48);
    });

    // Layers Popover
    this.els.layersBtn?.addEventListener('click', () => {
      if (!this.els.layersPanel) return;
      const open = this.els.layersPanel.hidden;
      this.els.layersPanel.hidden = !open;
      this.els.layersBtn.setAttribute('aria-expanded', String(open));
      if (open) this.renderLayersPopover();
    });

    // Fullscreen Toggle
    document.getElementById('fsBtn')?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    // Locate Active Origin
    document.getElementById('locBtn').addEventListener('click', () => {
      const loc = this.state.userLocation || this.state.getDefaultOriginTarget();
      if (!loc) return;
      if (!this.state.userLocation) this.state.setUserLocation(loc, 'default');
      if (loc.item?.floorId && loc.item.floorId !== this.state.activeFloor) {
        this.state.setFloor(loc.item.floorId);
      }
      const [x, y] = this.state.getTargetCoords(loc);
      this.activeMap().flyTo(x, y, 34);
      this.showToast(`${t(this.state.lang, 'yourLocationNow')}: ${this.state.getTargetName(loc)}`);
    });

    // Theme 3-state cycle
    document.getElementById('themeBtn').addEventListener('click', () => {
      const mode = this.state.cycleTheme();
      const key = mode === 'auto' ? 'themeAuto' : (mode === 'dark' ? 'themeDark' : 'themeLight');
      this.showToast(t(this.state.lang, key));
    });

    // Legend drawer
    this.els.legendBtn.addEventListener('click', () => {
      const open = this.els.legendPanel.hidden;
      this.els.legendPanel.hidden = !open;
      this.els.legendBtn.setAttribute('aria-expanded', String(open));
      if (open) this.renderLegend();
    });

    // Footer buttons
    this.els.openVisitBtn.addEventListener('click', () => {
      this.state.panelMode = this.state.panelMode === 'visit' ? 'home' : 'visit';
      this.setMobileSheetState('expanded');
      this.renderPanel();
    });
    this.els.openFacilitiesBtn.addEventListener('click', () => this.openFacilitiesDialog());

    // Mobile Bottom Sheet tap & drag
    this.bindMobileSheetGestures();

    // Backdrop close on all native dialogs
    for (const dlg of [this.els.facilitiesDialog, this.els.routeQrDialog, this.els.visitQrDialog, this.els.locationQrDialog, this.els.importerDialog]) {
      dlg?.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
    }

    // Studio keyboard shortcuts: Undo, Redo, Copy, Paste, Duplicate, Delete
    this.addWindowListener('keydown', (e) => {
      if (e.key === 'Escape' && this.presentationMode) {
        this.setPresentationMode(false);
        return;
      }
      if (this.state.panelMode !== 'studio') return;
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (this.studio?.undo()) this.renderPanel();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        if (this.studio?.redo()) this.renderPanel();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (this.state.selected?.id) {
          const n = this.studio?.copySelection(this.state.selected.id);
          if (n) this.showToast(`Copied (${n})`);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        const pasted = this.studio?.pasteSelection();
        if (pasted?.length) this.renderStudioView();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (this.state.selected?.id && this.studio?.duplicateEntity(this.state.selected.id)) {
          this.renderStudioView();
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.state.selected?.id && this.studio?.deleteEntity(this.state.selected.id)) {
          this.state.setSelected(null, false);
          this.renderStudioView();
        }
      }
    });
  }

  switchViewSynchronized(nextView) {
    if (nextView === this.state.view) return;
    const prevVp = this.state.view === '3d' ? this.map3d?.getViewportState() : this.map2d.getViewportState();
    this.state.setView(nextView);
    if (prevVp) {
      if (nextView === '2d') this.map2d.applyViewportState(prevVp, false);
      else this.map3d?.applyViewportState(prevVp, false);
    }
  }

  bindMobileSheetGestures() {
    let startY = null;
    let moved = false;

    this.els.sheetHandle.addEventListener('pointerdown', (e) => {
      startY = e.clientY;
      moved = false;
      this.els.sheetHandle.setPointerCapture(e.pointerId);
    });
    this.els.sheetHandle.addEventListener('pointermove', (e) => {
      if (startY === null) return;
      if (Math.abs(e.clientY - startY) > 12) moved = true;
    });
    this.els.sheetHandle.addEventListener('pointerup', (e) => {
      if (startY === null) return;
      const dy = e.clientY - startY;
      startY = null;
      if (moved) {
        if (dy < -30) this.setMobileSheetState('expanded');
        else if (dy > 30) this.setMobileSheetState('collapsed');
      } else {
        const p = this.els.panel;
        if (p.classList.contains('expanded')) this.setMobileSheetState('collapsed');
        else if (p.classList.contains('collapsed')) this.setMobileSheetState('half');
        else this.setMobileSheetState('expanded');
      }
    });
  }

  setMobileSheetState(mode) {
    const p = this.els.panel;
    p.classList.remove('collapsed', 'nav-on', 'expanded');
    if (mode === 'collapsed') p.classList.add('collapsed');
    else if (mode === 'nav-on' || mode === 'half') p.classList.add('nav-on');
    else if (mode === 'expanded') p.classList.add('expanded');
  }

  clearSearch() {
    this.els.q.value = '';
    this.els.clearSearchBtn.hidden = true;
    this.state.setQuery('');
    this.state.activeFilter = null;
    this.map2d.renderSearchHighlights([]);
    this.map3d?.renderSearchHighlights([]);
    this.state.panelMode = this.state.route ? 'route' : 'home';
    this.renderFilters();
    this.renderPanel();
  }

  highlightActiveSearchCard(cards) {
    cards.forEach((c, idx) => c.classList.toggle('kb-focus', idx === this.activeResultIdx));
    const cur = cards[this.activeResultIdx];
    cur?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const focusId = cur?.dataset.cardId;
    if (focusId) {
      const target = this.state.resolveTarget(focusId);
      if (target) {
        const [x, y] = this.state.getTargetCoords(target);
        this.activeMap().flyTo(x, y, 36);
      }
    }
  }

  // -------------------------------------------------------------------------
  // REACTIVE STATE BINDINGS
  // -------------------------------------------------------------------------
  bindStateEvents() {
    this.state.addEventListener('viewchange', ({ detail }) => {
      const is3D = detail.view === '3d' && Boolean(this.map3d);
      document.getElementById('btn2d').classList.toggle('active', !is3D);
      document.getElementById('btn3d').classList.toggle('active', is3D);
      this.map3d?.scheduler.setEnabled(is3D);

      if (!is3D) {
        this.map2d.applyViewBox();
      } else {
        this.map3d?.resize();
        this.map3d?.requestRender();
      }
      this.renderDesktopQR();
      this.updateMiniMapViewport(this.activeMap()?.getViewportState?.());
      this.analytics?.track('view_switch', { view: detail.view });
    });

    this.state.addEventListener('floorchange', ({ detail }) => {
      this.map2d.setActiveFloor(detail.floorId);
      this.map3d?.setActiveFloor(detail.floorId);
      this.renderFloorSwitcher();
      this.renderMiniMap();
      if (this.studio?.showNavGraph) this.syncStudio2DOverlay();
    });

    this.state.addEventListener('layerchange', ({ detail }) => {
      this.map2d.applyLayerVisibility(detail.layers);
      this.map3d?.applyLayerVisibility(detail.layers);
    });

    this.state.addEventListener('themechange', () => {
      this.map3d?.applyTheme();
      this.renderMiniMap();
    });

    this.state.addEventListener('langchange', () => {
      this.voice?.setLanguage(this.state.lang);
      this.renderStaticChrome();
      this.renderFloorSwitcher();
      this.map2d.updateLanguage();
      this.map3d?.updateLanguage();
      if (this.state.route || this.state.routeToId || this._pendingRouteRequest) {
        this.recomputeActiveRoute();
      }
      this.renderPanel();
      this.renderFirstPersonBar();
      if (!this.els.legendPanel.hidden) this.renderLegend();
      if (this.els.layersPanel && !this.els.layersPanel.hidden) this.renderLayersPopover();
      this.renderDesktopQR();
    });

    this.state.addEventListener('selectchange', ({ detail }) => {
      this.map2d.renderHighlight();
      this.map3d?.renderHighlight();
      this.renderMiniMap();
      if (detail.target && detail.focusCamera) {
        const [x, y] = this.state.getTargetCoords(detail.target);
        this.map2d.flyTo(x, y, 40);
        this.map3d?.flyTo(x, y, 30);
      }
      if (detail.target) this.analytics?.track('select_object', { kind: detail.target.kind, id: detail.target.id });
    });

    this.state.addEventListener('filterchange', () => {
      this.map2d.renderFilter();
      this.map3d?.renderFilter();
      this.renderFilters();
      this.renderPanel();
    });

    this.state.addEventListener('locationchange', () => {
      this.map2d.renderUserLocation();
      this.map3d?.renderUserLocation();
      this.renderMiniMap();
      this.renderPanel();
    });

    this.state.addEventListener('routechange', () => {
      // Finding #26: Shared route-clear path (e.g. SDK clearRoute) invalidates any in-flight UI route request
      if (!this.state.route && !this.state.routeFromId && !this.state.routeToId && !this.state.routeErrorReason) {
        this._cancelPendingUiRoute();
      }
      // Findings #11 & #12: Always synchronize Voice TTS steps and alternativeRoutes with the active route!
      this.voice?.setRouteSteps(this.state.route?.steps || []);
      this.syncAlternativeRoutesWithActiveRoute();
      this.map2d.renderRoute();
      this.map3d?.renderRoute();
      this.renderMiniMap();
      this.renderPrintableRouteSheet();
      if (this.state.route?.points?.length) {
        this.map2d.fitPoints(this.state.route.points);
        this.map3d?.fitPoints(this.state.route.points);
        if (window.innerWidth <= 760) this.setMobileSheetState('nav-on');
      } else {
        this.map3d?.cameraCtrl.stopTour(false);
        if (this.map3d) this.renderTourBar(this.map3d.cameraCtrl.getTourState());
      }
      this.renderDesktopQR();
      this.renderPanel();
    });

    this.state.addEventListener('visitchange', () => {
      this.updateVisitBadge();
      this.renderDesktopQR();
      this.renderPanel();
    });

    this.state.addEventListener('favoriteschange', () => {
      this.renderPanel();
    });

    this.state.addEventListener('cameramodechange', ({ detail }) => {
      document.getElementById('topBtn')?.setAttribute('aria-pressed', String(detail.mode === 'top-down' || detail.mode === 'top'));
      this.els.explodeBtn?.setAttribute('aria-pressed', String(detail.mode === 'exploded' || Boolean(this.map3d?.explodedView)));
      this.renderFirstPersonBar();
      if (this.state.panelMode === 'settings') this.renderSettingsView();
    });

    this.state.addEventListener('studioedgeclick', ({ detail }) => {
      if (this.studio) {
        this.studio.toggleEdgeClosed(detail.edgeId);
        this.syncStudio2DOverlay();
      }
    });

    this.state.addEventListener('studionodeclick', ({ detail }) => {
      if (!this.studio || this.studio.activeTool !== 'connect-edge') return;
      if (!this.studio.pendingNodeId) {
        this.studio.pendingNodeId = detail.nodeId;
        this.showToast(`From node ${detail.nodeId} — click target node`);
      } else {
        const edgeId = this.studio.addNavEdge(this.studio.pendingNodeId, detail.nodeId);
        this.studio.pendingNodeId = null;
        this.studio.activeTool = 'select';
        this.syncStudio2DOverlay();
        if (edgeId) this.showToast(`Connected ${edgeId}`);
        this.renderStudioView();
      }
    });
  }

  syncStudio2DOverlay() {
    if (!this.studio) return;
    this.map2d.renderStudioOverlay(this.studio.showNavGraph, this.state.closedEdges, {
      multiSelected: this.studio.getMultiSelectedBooths(),
      guides: this.studio.activeGuides,
    });
  }

  handleStudioDrag(phase, target, newPos) {
    if (!this.studio || !this.state.studioMode) return;
    if (phase === 'move') {
      this.studio.previewDragMove(target, newPos);
      this.syncStudio2DOverlay();
    } else if (phase === 'end') {
      this.studio.commitDragMove();
      this.syncStudio2DOverlay();
      if (this.state.panelMode === 'studio') this.renderStudioView();
    }
  }

  handleMapPointPick(x, y) {
    const pickRole = this.state.mapPickMode;

    if (pickRole === 'studio-wall') {
      if (!this.studio.pendingPoint) {
        this.studio.pendingPoint = [x, y];
        this.showToast('Wall start set — click wall end point');
      } else {
        const [x1, y1] = this.studio.pendingPoint;
        this.studio.pendingPoint = null;
        this.state.mapPickMode = null;
        this.studio.addWall({ x1, y1, x2: x, y2: y });
        this.renderStudioView();
      }
      return;
    }

    if (pickRole === 'studio-node') {
      this.state.mapPickMode = null;
      this.studio.addNavNode(x, y);
      this.syncStudio2DOverlay();
      this.renderStudioView();
      return;
    }

    if (pickRole === 'studio-corridor') {
      this.state.mapPickMode = null;
      this.studio.addWalkableArea({ x: x - 6, y: y - 2, w: 12, d: 4 });
      this.renderStudioView();
      return;
    }

    this.state.mapPickMode = null;
    const customTarget = this.state.createCustomPointTarget(x, y, this.state.activeFloor || 'F1');

    if (pickRole === 'origin') {
      this.state.setUserLocation(customTarget, 'manual');
      if (this.state.routeToId || this.state.selected) {
        const dest = this.state.resolveTarget(this.state.routeToId) || this.state.selected;
        if (dest) {
          this.state.panelMode = 'route';
          this.computeAndSetSingleRoute(customTarget, dest);
          return;
        }
      }
      this.renderPanel();
    }
  }

  // -------------------------------------------------------------------------
  // WHITE-LABEL BRANDING, PRESENTATION MODE & INTERACTIVE MINI-MAP RADAR
  // -------------------------------------------------------------------------
  applyVenueBranding() {
    const root = document.documentElement;
    if (!root) return;
    const b = this.data?.venue?.branding || null;
    if (b?.primaryColor) {
      const pc = sanitizeColor(b.primaryColor, '');
      if (pc) {
        root.style.setProperty('--route', pc);
        root.style.setProperty('--route-core', pc);
      }
    } else {
      root.style.removeProperty('--route');
      root.style.removeProperty('--route-core');
    }
    if (b?.destinationColor) {
      const dc = sanitizeColor(b.destinationColor, '');
      if (dc) root.style.setProperty('--accent', dc);
    } else {
      root.style.removeProperty('--accent');
    }
    if (b?.entranceColor) {
      const ec = sanitizeColor(b.entranceColor, '');
      if (ec) root.style.setProperty('--go', ec);
    } else {
      root.style.removeProperty('--go');
    }
  }

  setPresentationMode(enabled) {
    this.presentationMode = Boolean(enabled);
    document.body.dataset.presentation = this.presentationMode ? '1' : '0';
    if (this.els.exitPresentationBtn) {
      this.els.exitPresentationBtn.hidden = !this.presentationMode;
    }
    this.map3d?.resize();
    this.map3d?.requestRender();
  }

  renderMiniMap() {
    const svg = this.els.miniMapSvg;
    if (!svg || !this.data?.venue) return;
    const hall = this.data.venue.hall || { width: 120, depth: 80 };
    const hw = Math.max(10, Number(hall.width) || 120);
    const hd = Math.max(10, Number(hall.depth) || 80);
    const activeFloor = this.state.activeFloor || 'F1';
    svg.setAttribute('viewBox', `0 0 ${hw} ${hd}`);

    const floorBooths = (this.data.booths || []).filter(b => (b.floorId || 'F1') === activeFloor);
    const stride = floorBooths.length > 600 ? Math.ceil(floorBooths.length / 400) : 1;
    const boothRects = [];
    for (let i = 0; i < floorBooths.length; i += stride) {
      const b = floorBooths[i];
      const c = sanitizeColor(b.color || this.secColors.get(b.section), '#6495c4');
      boothRects.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.d}" fill="${c}" fill-opacity="0.55" rx="0.6" />`);
    }

    // Finding #18: Split route polyline into contiguous same-floor segments at floor transitions
    let routePoly = '';
    if (this.state.route?.points?.length > 1) {
      const segments = [];
      let curSeg = [];
      for (const pt of this.state.route.points) {
        if (!pt[2] || pt[2] === activeFloor) {
          curSeg.push(`${pt[0].toFixed(1)},${pt[1].toFixed(1)}`);
        } else if (curSeg.length > 0) {
          if (curSeg.length >= 2) segments.push(curSeg);
          curSeg = [];
        }
      }
      if (curSeg.length >= 2) segments.push(curSeg);
      const sw = Math.max(1.4, hw * 0.014).toFixed(2);
      routePoly = segments.map(seg =>
        `<polyline points="${seg.join(' ')}" fill="none" stroke="var(--route)" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" />`
      ).join('');
    }

    let selMarker = '';
    if (this.state.selected && (this.state.selected.item?.floorId || 'F1') === activeFloor) {
      const [sx, sy] = this.state.getTargetCoords(this.state.selected);
      const r = Math.max(2.2, hw * 0.022).toFixed(1);
      selMarker = `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${r}" fill="var(--accent)" stroke="#fff" stroke-width="0.9" />`;
    }

    svg.innerHTML = `
      <rect x="0" y="0" width="${hw}" height="${hd}" fill="var(--m-hall)" stroke="var(--m-wall)" stroke-width="${Math.max(0.8, hw * 0.008).toFixed(2)}" rx="2" />
      <g>${boothRects.join('')}</g>
      ${routePoly}
      ${selMarker}
      <rect id="miniMapViewportRect" x="0" y="0" width="${hw}" height="${hd}" fill="rgba(29, 123, 246, 0.10)" stroke="var(--route)" stroke-width="${Math.max(1.1, hw * 0.011).toFixed(2)}" rx="1.5" pointer-events="none" />
    `;
    this.updateMiniMapViewport(this.activeMap()?.getViewportState?.());
  }

  updateMiniMapViewport(vp) {
    const svg = this.els.miniMapSvg;
    const rectEl = svg?.querySelector('#miniMapViewportRect');
    if (!rectEl || !this.data?.venue) return;
    const hall = this.data.venue.hall || { width: 120, depth: 80 };
    const hw = Math.max(10, Number(hall.width) || 120);
    const hd = Math.max(10, Number(hall.depth) || 80);

    // Finding #81: In 2D mode, intersect the actual Map2DEngine viewBox bounds with [0..hw, 0..hd]
    if (this.state.view === '2d' && typeof this.map2d?.getCurrentViewBoxBounds === 'function') {
      const vb = this.map2d.getCurrentViewBoxBounds();
      const x0 = Math.max(0, Math.min(hw - 4, vb.x));
      const y0 = Math.max(0, Math.min(hd - 4, vb.y));
      const x1 = Math.max(x0 + 4, Math.min(hw, vb.x + vb.w));
      const y1 = Math.max(y0 + 4, Math.min(hd, vb.y + vb.h));
      rectEl.setAttribute('x', x0.toFixed(1));
      rectEl.setAttribute('y', y0.toFixed(1));
      rectEl.setAttribute('width', (x1 - x0).toFixed(1));
      rectEl.setAttribute('height', (y1 - y0).toFixed(1));
      return;
    }

    if (!vp) return;
    const cx = Number.isFinite(vp.cx) ? vp.cx : (Number.isFinite(vp.centerX) ? vp.centerX : hw * 0.5);
    const cy = Number.isFinite(vp.cy) ? vp.cy : (Number.isFinite(vp.centerY) ? vp.centerY : hd * 0.5);
    const spanW = Math.max(8, Math.min(hw, Number(vp.span ?? vp.spanW) || hw));
    const cRect = this.map3d?.canvas?.getBoundingClientRect?.();
    const aspect = (cRect?.width && cRect?.height) ? (cRect.width / cRect.height) : (hw / hd);
    const spanH = Math.max(6, Math.min(hd, spanW / Math.max(0.35, aspect)));
    const rx = Math.max(0, Math.min(hw - spanW, cx - spanW * 0.5));
    const ry = Math.max(0, Math.min(hd - spanH, cy - spanH * 0.5));
    rectEl.setAttribute('x', rx.toFixed(1));
    rectEl.setAttribute('y', ry.toFixed(1));
    rectEl.setAttribute('width', spanW.toFixed(1));
    rectEl.setAttribute('height', spanH.toFixed(1));
  }

  // -------------------------------------------------------------------------
  // CHROME, LAYERS POPOVER, FILTERS, FLOOR SWITCHER, TOUR & FP BARS
  // -------------------------------------------------------------------------
  renderStaticChrome() {
    const lang = this.state.lang;
    const v = this.data.venue;
    const dom = this.domainCopy();

    document.title = lang === 'ar' ? `${v.subtitleAr} · ${v.nameAr}` : `${v.subtitleEn} · ${v.nameEn}`;
    document.getElementById('skipLink').textContent = t(lang, 'skipToSearch');
    document.getElementById('brandTitle').textContent = lang === 'ar' ? v.nameAr : v.nameEn;
    document.getElementById('brandSub').textContent = lang === 'ar' ? v.subtitleAr : v.subtitleEn;
    document.getElementById('mobileTitle').textContent = lang === 'ar' ? v.nameAr : v.nameEn;
    document.getElementById('mobileSub').textContent = lang === 'ar' ? v.subtitleAr : v.subtitleEn;

    if (this.els.venueSelectLabel) this.els.venueSelectLabel.textContent = t(lang, 'venueSwitcherLabel');
    if (this.els.venueSelect) {
      const vid = this.state.venueId || 'riyadh';
      const standardKeys = ['riyadh', 'mall', 'hospital', 'office'];
      const keys = standardKeys.includes(vid) ? standardKeys : [...standardKeys, vid];
      this.els.venueSelect.innerHTML = keys.map(key => `
        <option value="${esc(key)}" ${vid === key ? 'selected' : ''}>${esc(standardKeys.includes(key) ? t(lang, `venues.${key}`) : (lang === 'ar' ? v.nameAr : v.nameEn))}</option>
      `).join('');
    }

    if (this.els.reopenPanelText) this.els.reopenPanelText.textContent = t(lang, 'reopenSidebar');
    if (this.els.miniMapTitle) this.els.miniMapTitle.textContent = t(lang, 'miniMapToggle');
    if (this.els.exitPresentationBtn) this.els.exitPresentationBtn.textContent = `✕ ${t(lang, 'exitPresentation')}`;
    this.els.langBtn.textContent = t(lang, 'langToggle');
    this.els.mobileLangBtn.textContent = t(lang, 'langShort');
    this.els.q.placeholder = dom.searchPlaceholder || t(lang, 'searchPlaceholder');
    this.els.clearSearchBtn.setAttribute('aria-label', t(lang, 'clearSearch'));
    this.els.filterStrip.setAttribute('aria-label', t(lang, 'quickFilters'));
    this.els.sheetHandle.setAttribute('aria-label', t(lang, 'expandPanel'));
    document.getElementById('visitBtnLabel').textContent = t(lang, 'myVisitList');
    document.getElementById('facilitiesBtnLabel').textContent = t(lang, 'facilitiesList');
    document.getElementById('legendBtnText').textContent = t(lang, 'mapKey');
    document.getElementById('desktopQrCaption').textContent = t(lang, 'scanForMobile');

    const setBtnLabel = (id, txtOrKey, isLiteral = false) => {
      const b = document.getElementById(id);
      if (!b) return;
      const txt = isLiteral ? txtOrKey : t(lang, txtOrKey);
      b.title = txt;
      b.setAttribute('aria-label', txt);
    };
    setBtnLabel('zin', 'zoomIn');
    setBtnLabel('zout', 'zoomOut');
    setBtnLabel('rotl', 'rotateLeft');
    setBtnLabel('rotr', 'rotateRight');
    setBtnLabel('topBtn', 'topView');
    setBtnLabel('explodeBtn', 'explodedView');
    setBtnLabel('compassBtn', 'resetNorth');
    setBtnLabel('locBtn', 'locateMe');
    setBtnLabel('layersBtn', 'layersTitle');
    setBtnLabel('themeBtn', 'themeToggle');
    setBtnLabel('resetBtn', dom.showWhole, true);
    setBtnLabel('fsBtn', 'fullscreen');
    setBtnLabel('settingsBtn', 'settingsTitle');
    setBtnLabel('mobileSettingsBtn', 'settingsTitle');
    setBtnLabel('aiGuideBtn', 'aiGuideTitle');
    setBtnLabel('mobileAiBtn', 'aiGuideTitle');
    setBtnLabel('voiceSearchBtn', 'aiVoiceListen');
    setBtnLabel('collapsePanelBtn', 'collapseSidebar');

    document.getElementById('btn2d').classList.toggle('active', this.state.view === '2d');
    document.getElementById('btn3d').classList.toggle('active', this.state.view === '3d');
    this.renderFilters();
    this.updateVisitBadge();
  }

  renderLayersPopover() {
    if (!this.els.layersPanel) return;
    const lang = this.state.lang;
    const layers = this.state.layers;
    const rows = [
      ['booths', 'layerBooths'],
      ['facilities', 'layerFacilities'],
      ['zones', 'layerZones'],
      ['labels', 'layerLabels'],
      ['routes', 'layerRoutes'],
    ];
    this.els.layersPanel.innerHTML = `
      <h4>${esc(t(lang, 'layersTitle'))}</h4>
      ${rows.map(([key, labelKey]) => `
        <label class="check-row">
          <input type="checkbox" data-layer-chk="${key}" ${layers[key] !== false ? 'checked' : ''} />
          <span>${esc(t(lang, labelKey))}</span>
        </label>
      `).join('')}
    `;
    this.els.layersPanel.querySelectorAll('[data-layer-chk]').forEach(chk => {
      chk.addEventListener('change', () => {
        this.state.setLayerVisibility(chk.dataset.layerChk, chk.checked);
      });
    });
  }

  renderFloorSwitcher() {
    if (!this.els.floorSwitch) return;
    const floors = this.data.venue.floors || [];
    if (floors.length <= 1) {
      this.els.floorSwitch.hidden = true;
      return;
    }
    this.els.floorSwitch.hidden = false;
    this.els.floorSwitch.innerHTML = floors.map(f => `
      <button type="button" class="view-btn ${this.state.activeFloor === f.id ? 'active' : ''}" data-floor="${esc(f.id)}" title="${esc(this.state.lang === 'ar' ? f.nameAr : f.nameEn)}">
        ${esc(f.id)}
      </button>
    `).join('');
    this.els.floorSwitch.querySelectorAll('[data-floor]').forEach(btn => {
      btn.addEventListener('click', () => this.state.setFloor(btn.dataset.floor));
    });
  }

  renderFilters() {
    const lang = this.state.lang;
    const presentTypes = new Set(this.data.facilities.map(f => f.type));
    const visibleFilters = QUICK_FILTERS.filter(f => presentTypes.has(f.type));
    const list = visibleFilters.length > 0 ? visibleFilters : QUICK_FILTERS.slice(0, 6);

    this.els.filterStrip.innerHTML = list.map(f => `
      <button type="button" class="chip-btn ${this.state.activeFilter === f.type ? 'active' : ''}" data-filter="${esc(f.type)}">
        ${ico(f.svg, 14)}
        <span>${esc(t(lang, `filters.${f.type}`))}</span>
      </button>
    `).join('');

    this.els.filterStrip.querySelectorAll('[data-filter]').forEach(btn => {
      btn.addEventListener('click', () => this.state.setFilter(btn.dataset.filter));
    });
  }

  renderTourBar(tourState) {
    if (!this.els.tourBar || !this.map3d) return;
    if (!tourState?.active) {
      this.els.tourBar.hidden = true;
      return;
    }
    const lang = this.state.lang;
    this.els.tourBar.hidden = false;

    if (!this.els.tourBar.dataset.initialized) {
      this.els.tourBar.innerHTML = `
        <div class="tour-meta">
          <strong class="tour-step-txt"></strong>
          <div class="tour-prog"><div class="tour-prog-fill"></div></div>
        </div>
        <div class="tour-ctrls">
          <button type="button" class="pill-btn" id="tourPlayPauseBtn"></button>
          <select id="tourSpeedSel" aria-label="Speed">
            <option value="0.5">0.5×</option>
            <option value="1">1×</option>
            <option value="2">2×</option>
          </select>
          <button type="button" class="pill-btn" id="tourStopBtn"></button>
        </div>
      `;
      this.els.tourBar.dataset.initialized = '1';
      this.els.tourBar.querySelector('#tourPlayPauseBtn')?.addEventListener('click', () => {
        if (this.map3d.cameraCtrl.tour.paused) this.map3d.cameraCtrl.resumeTour();
        else this.map3d.cameraCtrl.pauseTour();
      });
      this.els.tourBar.querySelector('#tourSpeedSel')?.addEventListener('change', (e) => {
        this.map3d.cameraCtrl.setTourSpeed(Number(e.target.value));
      });
      this.els.tourBar.querySelector('#tourStopBtn')?.addEventListener('click', () => {
        this.map3d.cameraCtrl.stopTour(true);
      });
    }

    const stepEl = this.els.tourBar.querySelector('.tour-step-txt');
    const progEl = this.els.tourBar.querySelector('.tour-prog-fill');
    const playBtn = this.els.tourBar.querySelector('#tourPlayPauseBtn');
    const speedSel = this.els.tourBar.querySelector('#tourSpeedSel');
    const stopBtn = this.els.tourBar.querySelector('#tourStopBtn');

    if (stepEl) stepEl.textContent = tourState.upcomingStep || t(lang, 'guidedTourBtn');
    if (progEl) progEl.style.width = `${tourState.progressPct}%`;
    if (playBtn) playBtn.textContent = tourState.paused ? t(lang, 'tourResume') : t(lang, 'tourPause');
    if (speedSel && document.activeElement !== speedSel) speedSel.value = String(tourState.speed);
    if (stopBtn) stopBtn.textContent = t(lang, 'tourStop');
  }

  renderFirstPersonBar() {
    if (!this.els.fpBar || !this.map3d) return;
    const active = this.state.view === '3d' && this.map3d.cameraCtrl.mode === 'first-person';
    this.els.fpBar.hidden = !active;
    if (!active) return;

    const lang = this.state.lang;
    this.els.fpBar.innerHTML = `
      <span class="fp-hint">${esc(t(lang, 'fpHint'))}</span>
      <div class="fp-dpad" role="group" aria-label="Walk Controls">
        <button type="button" class="mini-btn" data-fp-mv="1,0">▲</button>
        <button type="button" class="mini-btn" data-fp-mv="0,-1">◀</button>
        <button type="button" class="mini-btn" data-fp-mv="-1,0">▼</button>
        <button type="button" class="mini-btn" data-fp-mv="0,1">▶</button>
      </div>
      <button type="button" class="btn-primary" id="fpExitBtn">${esc(t(lang, 'fpExitBtn'))}</button>
    `;

    this.els.fpBar.querySelectorAll('[data-fp-mv]').forEach(btn => {
      const [fwd, str] = btn.dataset.fpMv.split(',').map(Number);
      const start = () => this.map3d.cameraCtrl.setFirstPersonTouchMove(fwd, str);
      const stop = () => this.map3d.cameraCtrl.setFirstPersonTouchMove(0, 0);
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', stop);
      btn.addEventListener('pointerleave', stop);
    });
    this.els.fpBar.querySelector('#fpExitBtn')?.addEventListener('click', () => {
      this.map3d.cameraCtrl.setMode('free-orbit', true);
    });
  }

  updateVisitBadge() {
    const n = this.state.visitList.length;
    this.els.visitBadge.hidden = n === 0;
    this.els.visitBadge.textContent = String(n);
    this.els.openVisitBtn.classList.toggle('active', this.state.panelMode === 'visit');
    this.els.settingsBtn?.classList.toggle('active', this.state.panelMode === 'settings' || this.state.panelMode === 'studio');
    this.els.aiGuideBtn?.classList.toggle('active', this.state.panelMode === 'ai');
  }

  renderDesktopQR() {
    if (!this.els.desktopQrSvg) return;
    try {
      this.els.desktopQrSvg.innerHTML = generateQRSvg(this.state.buildShareableURL(), 96);
    } catch {
      this.els.desktopQrSvg.innerHTML = generateQRSvg(window.location.origin + window.location.pathname, 96);
    }
  }

  renderPrintableRouteSheet() {
    if (!this.els.printRouteSheet) return;
    const route = this.state.route;
    if (!route || !route.steps?.length) {
      this.els.printRouteSheet.innerHTML = '';
      return;
    }
    const lang = this.state.lang;
    const vName = lang === 'ar' ? this.data.venue.nameAr : this.data.venue.nameEn;
    this.els.printRouteSheet.innerHTML = `
      <h1>${esc(vName)} — ${esc(t(lang, 'routeTitle'))}</h1>
      <div class="print-meta">
        ${esc(t(lang, 'distanceApprox', route.distance, route.minutes))}
        ${route.accessibleOnly ? ` · ♿ ${esc(t(lang, 'accessibleRouteLabel'))}` : ''}
      </div>
      <ol>
        ${route.steps.map(st => `<li>${esc(st.text)}</li>`).join('')}
      </ol>
    `;
  }

  // -------------------------------------------------------------------------
  // SEARCH & PHASE 2 UNIFIED SELECTION + AUTO-ROUTING WORKFLOWS
  // -------------------------------------------------------------------------
  runSearch(rawQuery, isInitialDeepLink = false) {
    const trimmed = rawQuery.trim();
    this.state.setQuery(trimmed);

    if (!trimmed) {
      this.map2d.renderSearchHighlights([]);
      this.map3d?.renderSearchHighlights([]);
      this.state.panelMode = 'home';
      this.renderPanel();
      return;
    }

    const instant = this.searchEngine.searchInstant(trimmed);
    this.searchResults = {
      publishers: instant.publishers,
      facilities: instant.facilities,
      zones: instant.zones || [],
      sections: instant.sections,
      books: [],
      booksLoading: this.searchEngine.hasBookCatalog,
      booksError: false,
    };

    this.map2d.renderSearchHighlights(instant.publishers);
    this.map3d?.renderSearchHighlights(instant.publishers);
    this.analytics?.track('search', { query: trimmed, instantHits: instant.publishers.length });

    if (instant.exactBooth && (isInitialDeepLink || instant.publishers.length === 1)) {
      this.searchEngine.saveRecentSearch(trimmed);
      const target = { kind: 'booth', id: instant.exactBooth.id, item: instant.exactBooth };
      if (isInitialDeepLink) {
        this.selectTarget(target, true);
        return;
      }
    }

    this.state.panelMode = 'search';
    this.state.activeTab = 'all';
    this.renderPanel();

    if (this.searchEngine.hasBookCatalog) {
      this.searchEngine.searchBooksAsync(trimmed, {
        onStart: () => {
          this.searchResults.booksLoading = true;
          this.searchResults.booksError = false;
          if (this.state.panelMode === 'search') this.renderPanel();
        },
        onDone: (books) => {
          this.searchResults.books = books;
          this.searchResults.booksLoading = false;
          this.searchResults.booksError = false;
          if (books.length > 0 || instant.publishers.length > 0) this.searchEngine.saveRecentSearch(trimmed);
          if (this.state.panelMode === 'search') this.renderPanel();
        },
        onError: () => {
          this.searchResults.books = [];
          this.searchResults.booksLoading = false;
          this.searchResults.booksError = true;
          if (this.state.panelMode === 'search') this.renderPanel();
        },
      });
    }
  }

  /**
   * Phase 2 Unified Selection Contract:
   * Selecting any booth, room, shop, facility, entrance, exit, or zone in 2D or 3D:
   * 1. Switches floor if needed, highlights entity, and places destination pin.
   * 2. In Studio mode: supports Shift+click multi-selection and opens the Studio entity inspector.
   * 3. In Visitor mode: shows rich entity details AND automatically computes the route from the
   *    active/default origin (when `state.autoRouteOnSelect` is true and destination !== origin),
   *    framing both route & destination clearly while allowing 1-click cancel/reselection!
   */
  selectTarget(target, focusCamera = true, pointerEvent = null) {
    if (!target) return;

    if (target.item?.floorId && target.item.floorId !== this.state.activeFloor) {
      this.state.setFloor(target.item.floorId);
    }

    if (this.state.panelMode === 'studio') {
      if (pointerEvent?.shiftKey && target.kind === 'booth') {
        this.studio?.toggleMultiSelect(target.id);
      } else {
        this.studio?.clearMultiSelect();
      }
      this.state.setSelected(target, focusCamera);
      this.syncStudio2DOverlay();
      this.renderStudioView();
      return;
    }

    const fromTarget = this.state.userLocation || this.state.getDefaultOriginTarget();
    if (this.state.autoRouteOnSelect && fromTarget && fromTarget.id !== target.id) {
      this.state.withUrlSyncSuppressed(() => {
        this.state.setSelected(target, false);
      });
      this.state.panelMode = 'route';
      return Promise.resolve(this.computeAndSetSingleRoute(fromTarget, target)).then((route) => {
        if (!route && focusCamera && this.state.selected?.id === target.id) {
          const [x, y] = this.state.getTargetCoords(target);
          this.map2d.flyTo(x, y, 38);
          this.map3d?.flyTo(x, y, 28);
        }
        return route;
      });
    }

    this.state.setSelected(target, focusCamera);
    this.state.panelMode = 'detail';
    this.renderPanel();
    return Promise.resolve(null);
  }

  startRouteTo(toTarget) {
    if (!toTarget) return Promise.resolve(null);
    if (toTarget.item?.floorId && toTarget.item.floorId !== this.state.activeFloor) {
      this.state.setFloor(toTarget.item.floorId, false);
    }
    const fromTarget = this.state.userLocation || this.state.getDefaultOriginTarget();
    this.state.withUrlSyncSuppressed(() => {
      this.state.setSelected(toTarget, false);
    });
    this.state.panelMode = 'route';
    return Promise.resolve(this.computeAndSetSingleRoute(fromTarget, toTarget, { pushHistory: true })).then((route) => {
      if (!route) return null;
      this.analytics?.track('route_created', {
        from: fromTarget?.id,
        to: toTarget.id,
        distance: route?.distance || 0,
        accessibleOnly: this.state.accessibleOnly,
      });
      return route;
    });
  }

  // -------------------------------------------------------------------------
  // PANEL ROUTER
  // -------------------------------------------------------------------------
  renderPanel() {
    this.updateVisitBadge();
    if (this.state.panelMode !== 'studio' && this.studio?.showNavGraph) {
      this.studio.showNavGraph = false;
      this.map2d.renderStudioOverlay(false);
    }

    const mode = this.state.panelMode;
    if (mode === 'search') return this.renderSearchView();
    if (mode === 'filter') return this.renderFilterView();
    if (mode === 'detail') return this.renderDetailView();
    if (mode === 'route') return this.renderRouteView();
    if (mode === 'visit') return this.renderVisitView();
    if (mode === 'settings') return this.renderSettingsView();
    if (mode === 'studio') return this.renderStudioView();
    if (mode === 'ai') return this.renderAiView();
    return this.renderHomeView();
  }

  renderWarningBanners() {
    const lang = this.state.lang;
    let html = '';

    // Venue Announcements Banner
    const announcements = this.data?.venue?.announcements || [];
    for (const ann of announcements.slice(0, 2)) {
      const txt = lang === 'ar' ? (ann.textAr || ann.textEn) : (ann.textEn || ann.textAr);
      if (txt) {
        html += `<div class="announce-banner"><span>📢</span><span>${esc(txt)}</span></div>`;
      }
    }

    if (this.state.mapPickMode) {
      html += `<div class="banner-info">${esc(t(lang, 'pickOnMapPrompt'))}</div>`;
    }
    for (const w of (this.state.warnings || [])) {
      let msg = t(lang, 'dataFallbackWarn');
      if (w.code === 'OFFLINE_CACHE_RESTORED') msg = t(lang, 'offlineRestoredWarn');
      else if (w.code === 'WEBGL_FALLBACK_2D') msg = t(lang, 'webglFallbackWarn');
      html += `<div class="banner-warn">${esc(msg)}</div>`;
    }
    return html;
  }

  renderHomeView() {
    const lang = this.state.lang;
    const dom = this.domainCopy();
    const vType = this.data?.venue?.venueType || 'exhibition';
    const loc = this.state.userLocation || this.state.getDefaultOriginTarget();
    const locName = this.state.getTargetName(loc);
    const recents = this.searchEngine.getRecentSearches();
    const domainSug = DOMAIN_SUGGESTED_QUERIES[vType] || DOMAIN_SUGGESTED_QUERIES.exhibition;

    const suggestionsHtml = `
      <div class="chip-cloud">
        ${(recents.length > 0 ? recents : (domainSug[lang] || domainSug.ar)).map(q => `
          <button type="button" class="mini-chip" data-quick-q="${esc(q)}">${esc(q)}</button>
        `).join('')}
        ${recents.length > 0 ? `<button type="button" class="mini-chip muted" id="clearRecentsBtn">${esc(t(lang, 'clearRecent'))}</button>` : ''}
      </div>
    `;

    const presentFacTypes = new Set(this.data.facilities.map(f => f.type));
    const activeNearest = NEAREST_TYPES.filter(nt => presentFacTypes.has(nt.type)).slice(0, 6);
    const nearestHtml = activeNearest.map(nt => {
      const found = this.router.findNearestByType(loc, nt.type, this.routeOptions());
      const distTxt = found ? `${found.distance} ${t(lang, 'metersUnit')}` : '—';
      return `
        <button type="button" class="nearest-card" data-nearest-type="${esc(nt.type)}">
          <span class="nearest-ico" style="background:${sanitizeColor(nt.color, '#1565d8')}">${ico(nt.svg, 17)}</span>
          <span>${esc(t(lang, `nearestCards.${nt.type}`))}</span>
          <small>${esc(distTxt)}</small>
        </button>
      `;
    }).join('');

    const favTargets = [...(this.state.favorites || [])].map(id => this.state.resolveTarget(id)).filter(Boolean);
    const favoritesHtml = favTargets.length > 0 ? `
      <div>
        <h2 class="sec-heading">★ ${esc(t(lang, 'favoritesTitle'))} (${favTargets.length})</h2>
        <div class="chip-cloud">
          ${favTargets.map(ft => `
            <button type="button" class="mini-chip" data-focus-id="${esc(ft.id)}">★ ${esc(this.state.getTargetName(ft))}</button>
          `).join('')}
        </div>
      </div>
    ` : '';

    const featuredZones = (this.data.venue.zones || []).slice(0, 8);
    const exploreHtml = featuredZones.map(z => `
      <button type="button" class="explore-card" style="--zc:${sanitizeColor(z.color, '#1565d8')}" data-zone-id="${esc(z.id)}">
        <span class="explore-dot"></span>
        <strong>${esc(lang === 'ar' ? z.nameAr : z.nameEn)}</strong>
      </button>
    `).join('');

    const sectionsHtml = (this.data.venue.sections || []).map(s => `
      <button type="button" class="sec-card" data-jump-sec="${esc(s.id)}">
        <span class="code-pill" style="--c:${sanitizeColor(s.color, '#1565d8')}">${esc(s.id)}</span>
        <span class="sec-card-meta">
          <strong>${esc(lang === 'ar' ? s.nameAr : s.nameEn)}</strong>
          <small>${esc(dom.unitCount ? dom.unitCount(s.count) : t(lang, 'boothCount', s.count))}</small>
        </span>
      </button>
    `).join('');

    this.els.panelBody.innerHTML = `
      ${this.renderWarningBanners()}
      <p class="hint-text">${esc(dom.searchHint || t(lang, 'searchHint'))}</p>
      ${suggestionsHtml}

      <div class="loc-banner">
        <div class="loc-meta">
          <span class="loc-dot-ico"></span>
          <div style="min-width:0">
            <small>${esc(t(lang, 'yourLocationNow'))} · ${esc(this.getOriginSourceLabel())}</small>
            <strong>${esc(locName)}</strong>
          </div>
        </div>
        <div style="display:flex;gap:5px;align-items:center;flex-shrink:0">
          <select id="changeLocSelect" aria-label="${esc(t(lang, 'change'))}" class="compact-select">
            ${(this.data.venue.gates || []).filter(g => !g.emergency).map(g => `<option value="${esc(g.id)}" ${loc?.id === g.id ? 'selected' : ''}>${esc(lang === 'ar' ? g.shortAr : g.shortEn)}</option>`).join('')}
          </select>
          <button type="button" class="mini-btn" id="pickLocMapBtn" title="${esc(t(lang, 'pickOnMap'))}">📍</button>
        </div>
      </div>

      ${favoritesHtml}

      <div>
        <h2 class="sec-heading">${esc(t(lang, 'nearestToYou'))}</h2>
        <div class="nearest-grid">${nearestHtml}</div>
      </div>

      ${featuredZones.length > 0 ? `
      <div>
        <h2 class="sec-heading">${esc(dom.explore)}</h2>
        <div class="explore-grid">${exploreHtml}</div>
      </div>` : ''}

      <div>
        <h2 class="sec-heading">${esc(dom.sections)}</h2>
        <div class="sections-grid">${sectionsHtml}</div>
      </div>
    `;

    this.els.panelBody.querySelectorAll('[data-quick-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.els.q.value = btn.dataset.quickQ;
        this.els.clearSearchBtn.hidden = false;
        this.runSearch(btn.dataset.quickQ);
      });
    });
    this.els.panelBody.querySelector('#clearRecentsBtn')?.addEventListener('click', () => {
      this.searchEngine.clearRecentSearches();
      this.renderHomeView();
    });
    this.els.panelBody.querySelector('#changeLocSelect')?.addEventListener('change', (e) => {
      const target = this.state.resolveTarget(e.target.value);
      if (target) this.state.setUserLocation(target, 'manual');
    });
    this.els.panelBody.querySelector('#pickLocMapBtn')?.addEventListener('click', () => {
      this.state.mapPickMode = 'origin';
      this.renderHomeView();
    });
    this.els.panelBody.querySelectorAll('[data-nearest-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        const res = this.router.findNearestByType(loc, btn.dataset.nearestType, this.routeOptions());
        if (res) this.startRouteTo({ kind: 'facility', id: res.facility.id, item: res.facility });
      });
    });
    this.els.panelBody.querySelectorAll('[data-zone-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = this.state.resolveTarget(btn.dataset.zoneId);
        if (target) this.selectTarget(target, true);
      });
    });
    this.els.panelBody.querySelectorAll('[data-jump-sec]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sec = this.data.venue.sections.find(s => s.id === btn.dataset.jumpSec);
        if (sec) {
          this.state.setFloor(sec.floorId || 'F1');
          this.map2d.flyTo(sec.center[0], sec.center[1], 52);
          this.map3d?.flyTo(sec.center[0], sec.center[1], 42);
        }
      });
    });
    this.bindCardActions();
  }

  renderSearchView() {
    const lang = this.state.lang;
    const dom = this.domainCopy();
    const q = this.state.query;
    const { publishers, facilities, zones = [], books, booksLoading, booksError } = this.searchResults;
    const showBooksTab = this.searchEngine.hasBookCatalog;
    const total = publishers.length + facilities.length + zones.length + (showBooksTab ? books.length : 0);
    const tab = this.state.activeTab;

    let html = `
      <div class="tabs">
        <button type="button" class="tab-btn ${tab === 'all' ? 'active' : ''}" data-tab="all">${esc(t(lang, 'tabAll'))} (${total})</button>
        <button type="button" class="tab-btn ${tab === 'publishers' ? 'active' : ''}" data-tab="publishers">${esc(dom.unitsTab)} (${publishers.length})</button>
        ${showBooksTab ? `<button type="button" class="tab-btn ${tab === 'books' ? 'active' : ''}" data-tab="books">${esc(t(lang, 'tabBooks'))} (${books.length})</button>` : ''}
        <button type="button" class="tab-btn ${tab === 'facilities' ? 'active' : ''}" data-tab="facilities">${esc(t(lang, 'tabFacilities'))} (${facilities.length + zones.length})</button>
      </div>
    `;

    if (showBooksTab && booksLoading) {
      html += `<div class="banner-info">${esc(t(lang, 'searchingBooks'))}</div>`;
    }
    if (showBooksTab && booksError) {
      html += `<div class="banner-warn">${esc(t(lang, 'booksFallback'))}</div>`;
    }

    if (total === 0 && !booksLoading) {
      html += `<div class="card"><p class="hint-text">${esc(t(lang, 'noResults', q))}</p></div>`;
    }

    if (tab === 'all' || tab === 'publishers') {
      for (const b of publishers.slice(0, 35)) {
        const color = sanitizeColor(this.secColors.get(b.section), '#1565d8');
        const inVisit = this.state.visitList.includes(b.id);
        const pubTitle = lang === 'ar' ? b.publisherAr : b.publisherEn;
        html += `
          <article class="card result-card" data-card-id="${esc(b.id)}">
            <div class="card-top">
              <div>
                <h3 class="card-title">${highlightText(pubTitle, q)}</h3>
                <p class="card-sub">${esc(b.floorId || 'F1')} · ${esc(lang === 'ar' ? b.categoryAr : b.categoryEn)} · ${esc(lang === 'ar' ? b.sizeLabelAr : b.sizeLabelEn)}</p>
              </div>
              <span class="code-pill" style="--c:${color}">${highlightText(b.code, q)}</span>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-primary" data-route-id="${esc(b.id)}">${esc(t(lang, 'routeToBooth', b.code))}</button>
              <button type="button" class="btn-secondary" data-visit-toggle="${esc(b.id)}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
              <button type="button" class="btn-secondary" data-focus-id="${esc(b.id)}">${esc(t(lang, 'showOnMap'))}</button>
            </div>
          </article>
        `;
      }
    }

    if (showBooksTab && (tab === 'all' || tab === 'books')) {
      for (const bk of books) {
        const firstBoothCode = bk.booths[0];
        const boothObj = this.data.booths.find(b => b.code === firstBoothCode);
        const color = boothObj ? sanitizeColor(this.secColors.get(boothObj.section), '#1565d8') : '#1565d8';
        const inVisit = boothObj && this.state.visitList.includes(boothObj.id);
        html += `
          <article class="card result-card" data-card-id="${esc(boothObj?.id || '')}">
            <div class="card-top">
              <div>
                <span class="note-tag muted-tag">${esc(t(lang, 'bookUnconfirmed'))}</span>
                <h3 class="card-title" style="margin-top:5px">${highlightText(lang === 'ar' ? bk.titleAr : bk.titleEn, q)}</h3>
                <p class="card-sub">${highlightText(lang === 'ar' ? bk.authorAr : bk.authorEn, q)} · ISBN ${highlightText(bk.isbn, q)}</p>
                <p class="card-sub">${esc(t(lang, 'availableAtPublishers', bk.booths.length))}${boothObj ? ` · ${esc(lang === 'ar' ? boothObj.publisherAr : boothObj.publisherEn)}` : ''}</p>
              </div>
              <span class="code-pill" style="--c:${color}">${esc(firstBoothCode)}</span>
            </div>
            ${boothObj ? `
            <div class="card-actions">
              <button type="button" class="btn-primary" data-route-id="${esc(boothObj.id)}">${esc(t(lang, 'routeToBooth', boothObj.code))}</button>
              <button type="button" class="btn-secondary" data-visit-toggle="${esc(boothObj.id)}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
            </div>` : ''}
          </article>
        `;
      }
    }

    if (tab === 'all' || tab === 'facilities') {
      for (const f of facilities) {
        const inVisit = this.state.visitList.includes(f.id);
        const note = lang === 'ar' ? f.noteAr : f.noteEn;
        html += `
          <article class="card result-card" data-card-id="${esc(f.id)}">
            <div class="card-top">
              <div>
                <h3 class="card-title">${highlightText(lang === 'ar' ? f.nameAr : f.nameEn, q)}</h3>
                <p class="card-sub">${esc(f.floorId || 'F1')}${note ? ` · ${esc(note)}` : ''}</p>
              </div>
              <span class="code-pill" style="--c:#0b7a43">${esc(f.code)}</span>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-primary" data-route-id="${esc(f.id)}">${esc(t(lang, 'routeToHere'))}</button>
              <button type="button" class="btn-secondary" data-visit-toggle="${esc(f.id)}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
            </div>
          </article>
        `;
      }
      for (const z of zones) {
        html += `
          <article class="card result-card" data-card-id="${esc(z.id)}">
            <div class="card-top">
              <div>
                <h3 class="card-title">${highlightText(lang === 'ar' ? z.nameAr : z.nameEn, q)}</h3>
                <p class="card-sub">${esc(z.floorId || 'F1')}</p>
              </div>
              <span class="code-pill" style="--c:${sanitizeColor(z.color, '#1565d8')}">★</span>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-primary" data-route-id="${esc(z.id)}">${esc(t(lang, 'routeToHere'))}</button>
            </div>
          </article>
        `;
      }
    }

    this.els.panelBody.innerHTML = html;
    this.bindCardActions();
    this.els.panelBody.querySelectorAll('.result-card[data-card-id]').forEach(card => {
      card.style.cursor = 'pointer';
      card.addEventListener('click', (e) => {
        if (e.target.closest('button, a')) return;
        const id = card.dataset.cardId;
        const target = id ? this.state.resolveTarget(id) : null;
        if (target) this.selectTarget(target, true);
      });
    });
    this.els.panelBody.querySelectorAll('[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.activeTab = btn.dataset.tab;
        this.renderSearchView();
      });
    });
  }

  renderFilterView() {
    const lang = this.state.lang;
    const fType = this.state.activeFilter;
    const matches = this.data.facilities.filter(f => f.type === fType);

    let html = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0">${esc(t(lang, `filters.${fType}`))} (${matches.length})</h2>
        <button type="button" class="pill-btn" id="clearFilterBtn">${esc(t(lang, 'close'))}</button>
      </div>
    `;

    for (const fac of matches) {
      const note = lang === 'ar' ? fac.noteAr : fac.noteEn;
      const inVisit = this.state.visitList.includes(fac.id);
      html += `
        <article class="card">
          <div class="card-top">
            <div>
              <h3 class="card-title">${esc(lang === 'ar' ? fac.nameAr : fac.nameEn)}</h3>
              <p class="card-sub">${esc(fac.floorId || 'F1')}</p>
              ${note ? `<span class="note-tag">${esc(note)}</span>` : ''}
            </div>
            <span class="code-pill">${esc(fac.code)}</span>
          </div>
          <div class="card-actions">
            <button type="button" class="btn-primary" data-route-id="${esc(fac.id)}">${esc(t(lang, 'routeToHere'))}</button>
            <button type="button" class="btn-secondary" data-visit-toggle="${esc(fac.id)}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
            <button type="button" class="btn-secondary" data-loc-qr="${esc(fac.id)}">${esc(t(lang, 'locationCode'))}</button>
          </div>
        </article>
      `;
    }

    this.els.panelBody.innerHTML = html;
    this.els.panelBody.querySelector('#clearFilterBtn')?.addEventListener('click', () => this.state.setFilter(fType));
    this.bindCardActions();
  }

  /**
   * Builds the rich Phase 2 Entity Metadata Card (displaying all 18 supported fields cleanly).
   */
  buildSelectedCardHTML(sel) {
    if (!sel) return '';
    const lang = this.state.lang;
    const dom = this.domainCopy();
    const item = sel.item;
    const inVisit = this.state.visitList.includes(sel.id);
    const isFav = this.state.isFavorite?.(sel.id);

    let title, secondaryName, subtitle, code, color, note = '';
    if (sel.kind === 'booth') {
      title = lang === 'ar' ? item.publisherAr : item.publisherEn;
      secondaryName = lang === 'ar' ? item.publisherEn : item.publisherAr;
      subtitle = `${item.floorId || 'F1'} · ${lang === 'ar' ? item.categoryAr : item.categoryEn} · ${lang === 'ar' ? item.sizeLabelAr : item.sizeLabelEn}`;
      code = item.code;
      color = sanitizeColor(item.color || this.secColors.get(item.section), '#1565d8');
    } else {
      title = lang === 'ar' ? item.nameAr : item.nameEn;
      secondaryName = lang === 'ar' ? item.nameEn : item.nameAr;
      subtitle = `${item.floorId || 'F1'} · ${t(lang, `filters.${item.type}`) || item.type}`;
      code = item.code || '★';
      color = sanitizeColor(item.color, '#0b7a43');
      note = lang === 'ar' ? (item.noteAr || '') : (item.noteEn || '');
    }

    const avail = item.availability || 'open';
    const availKey = avail === 'busy'
      ? 'availabilityBusy'
      : (avail === 'closed' ? 'availabilityClosed' : (avail === 'restricted' ? 'availabilityRestricted' : 'availabilityOpen'));
    const availCls = avail === 'busy' ? 'avail-busy' : ((avail === 'closed' || avail === 'restricted') ? 'avail-closed' : 'avail-open');

    const desc = lang === 'ar' ? (item.descriptionAr || item.descriptionEn || '') : (item.descriptionEn || item.descriptionAr || '');
    const hours = lang === 'ar' ? (item.hoursAr || item.hoursEn || '') : (item.hoursEn || item.hoursAr || '');
    const website = sanitizeUrl(item.website);
    const phone = item.contact?.phone || '';
    const email = item.contact?.email || '';
    // Finding #53: Respect facility `accessible: false` when `accessibility.wheelchair` is not explicitly set
    const isStepFree = item.accessibility?.wheelchair !== undefined
      ? item.accessibility.wheelchair !== false
      : item.accessible !== false;
    const a11yNotes = lang === 'ar'
      ? (item.accessibility?.notesAr || (isStepFree ? 'ميسّر للكرسي المتحرك' : ''))
      : (item.accessibility?.notesEn || (isStepFree ? 'Step-free wheelchair access' : ''));
    // Finding #54: Sanitize item.images?.[0]?.url (or string) first and fall back to sanitized item.logo
    const rawFirstImg = typeof item.images?.[0] === 'object' ? item.images?.[0]?.url : item.images?.[0];
    const mediaSrc = sanitizeImageUrl(rawFirstImg || '') || sanitizeImageUrl(item.logo || '');

    const metaRows = [];
    if (hours) metaRows.push(`<div class="meta-row"><span>${esc(t(lang, 'metaHours'))}</span><strong>${esc(hours)}</strong></div>`);
    if (phone || email) metaRows.push(`<div class="meta-row"><span>${esc(t(lang, 'metaContact'))}</span><strong>${esc([phone, email].filter(Boolean).join(' · '))}</strong></div>`);
    if (website) metaRows.push(`<div class="meta-row"><span>${esc(t(lang, 'metaWebsite'))}</span><a href="${esc(website)}" target="_blank" rel="noopener noreferrer">${esc(website.replace(/^https?:\/\//, ''))}</a></div>`);
    if (a11yNotes) metaRows.push(`<div class="meta-row"><span>${esc(t(lang, 'metaAccessibility'))}</span><strong>♿ ${esc(a11yNotes)}</strong></div>`);
    if (Array.isArray(item.entrances) && item.entrances.length > 1) {
      const formatEntLabel = (e, idx) => {
        const explicit = lang === 'ar' ? (e.labelAr || e.label) : (e.labelEn || e.label);
        if (explicit && !/^ent[-_]/i.test(explicit)) return explicit;
        const sideMapAr = { north: 'شمالي', south: 'جنوبي', east: 'شرقي', west: 'غربي' };
        const sideMapEn = { north: 'North', south: 'South', east: 'East', west: 'West' };
        const sideMatch = String(e.side || e.id || '').toLowerCase().match(/north|south|east|west/);
        if (sideMatch) {
          return lang === 'ar' ? `مدخل ${sideMapAr[sideMatch[0]]} ${idx + 1}` : `${sideMapEn[sideMatch[0]]} Entrance ${idx + 1}`;
        }
        return lang === 'ar' ? `مدخل ${idx + 1}` : `Entrance ${idx + 1}`;
      };
      const sep = lang === 'ar' ? '، ' : ', ';
      metaRows.push(`<div class="meta-row"><span>${esc(t(lang, 'metaEntrances'))}</span><strong>${item.entrances.length} (${esc(item.entrances.map(formatEntLabel).join(sep))})</strong></div>`);
    }
    if (item.tenant?.manager || item.tenant?.brand) {
      metaRows.push(`<div class="meta-row"><span>Tenant</span><strong>${esc([item.tenant.brand, item.tenant.manager].filter(Boolean).join(' · '))}</strong></div>`);
    }

    const relatedTargets = (item.relatedIds || []).map(rid => this.state.resolveTarget(rid)).filter(Boolean);

    return `
      <div class="card selected-card" data-selected-entity-id="${esc(sel.id)}">
        <div class="card-top">
          <div>
            <p class="card-sub" style="margin:0 0 3px">${esc(subtitle)}</p>
            <h3 class="card-title" style="font-size:15px">${esc(title)}</h3>
            ${secondaryName && secondaryName !== title ? `<p class="card-sub">${esc(secondaryName)}</p>` : ''}
          </div>
          <span class="code-pill" style="--c:${color}">${esc(code)}</span>
        </div>

        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
          <span class="avail-badge ${availCls}">● ${esc(t(lang, availKey))}</span>
          ${note ? `<span class="note-tag">${esc(note)}</span>` : ''}
        </div>

        ${mediaSrc ? `<img class="entity-media" src="${esc(mediaSrc)}" alt="${esc(title)}" loading="lazy" />` : ''}
        ${desc ? `<p class="meta-desc">${esc(desc)}</p>` : ''}
        ${metaRows.length > 0 ? `<div class="meta-list">${metaRows.join('')}</div>` : ''}

        ${relatedTargets.length > 0 ? `
          <div>
            <small class="card-sub">${esc(t(lang, 'metaRelated'))}</small>
            <div class="chip-cloud" style="margin-top:4px">
              ${relatedTargets.map(rt => `<button type="button" class="mini-chip" data-focus-id="${esc(rt.id)}">${esc(this.state.getTargetName(rt))}</button>`).join('')}
            </div>
          </div>
        ` : ''}

        <div class="card-actions">
          <button type="button" class="btn-primary" data-route-id="${esc(sel.id)}">${esc(sel.kind === 'booth' ? (dom.unitPrefix ? `${t(lang, 'routeToHere')} (${code})` : t(lang, 'routeToBooth', code)) : t(lang, 'routeToHere'))}</button>
          <button type="button" class="btn-secondary" data-visit-toggle="${esc(sel.id)}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
          <button type="button" class="btn-secondary" data-fav-toggle="${esc(sel.id)}">${esc(isFav ? t(lang, 'favoriteSaved') : t(lang, 'favoriteAdd'))}</button>
          <button type="button" class="btn-secondary" data-loc-qr="${esc(sel.id)}">${esc(t(lang, 'shareLocation'))}</button>
        </div>
      </div>
    `;
  }

  renderDetailView() {
    const lang = this.state.lang;
    const sel = this.state.selected;
    if (!sel) return this.renderHomeView();

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <button type="button" class="pill-btn" id="closeDetailBtn">‹ ${esc(t(lang, 'backBtn'))}</button>
      </div>
      ${this.buildSelectedCardHTML(sel)}
    `;

    this.els.panelBody.querySelector('#closeDetailBtn')?.addEventListener('click', () => {
      this.state.setSelected(null, false);
      this.state.panelMode = 'home';
      this.renderPanel();
    });
    this.bindCardActions();
  }

  renderRouteView() {
    const lang = this.state.lang;
    const route = this.state.route;
    const seenIds = new Set();
    const allTargets = [];
    const pushOption = (id, label) => {
      if (!id || seenIds.has(id)) return;
      seenIds.add(id);
      allTargets.push({ id, label });
    };

    const defaultOrigin = this.state.getDefaultOriginTarget();
    const fromId = this.state.routeFromId || route?.from?.id || defaultOrigin?.id || 'gate-1';
    const toId = this.state.routeToId || route?.to?.id || this.state.selected?.id || '';

    const ensureTargetOption = (id) => {
      if (!id || seenIds.has(id)) return;
      const tObj = this.state.resolveTarget(id);
      if (!tObj) return;
      if (tObj.kind === 'booth') {
        const b = tObj.item;
        pushOption(b.id, `${b.code} · ${lang === 'ar' ? b.publisherAr : b.publisherEn}`);
      } else if (tObj.item) {
        pushOption(tObj.id, `${tObj.item.floorId || 'F1'} · ${lang === 'ar' ? tObj.item.nameAr : tObj.item.nameEn}`);
      } else {
        pushOption(tObj.id, this.state.getTargetName(tObj));
      }
    };

    if (route?.from?.kind === 'point') pushOption(route.from.id, this.state.getTargetName(route.from));
    if (route?.to?.kind === 'point') pushOption(route.to.id, this.state.getTargetName(route.to));
    ensureTargetOption(fromId);
    ensureTargetOption(toId);
    if (this.state.selected?.id) ensureTargetOption(this.state.selected.id);

    for (const f of this.data.facilities) pushOption(f.id, `${f.floorId || 'F1'} · ${lang === 'ar' ? f.nameAr : f.nameEn}`);
    for (const z of (this.data.venue?.zones || [])) pushOption(z.id, `${z.floorId || 'F1'} · ${lang === 'ar' ? z.nameAr : z.nameEn}`);
    const maxDropdownUnits = Math.min(this.data.booths.length, 250);
    for (let i = 0; i < maxDropdownUnits; i++) {
      const b = this.data.booths[i];
      pushOption(b.id, `${b.code} · ${lang === 'ar' ? b.publisherAr : b.publisherEn}`);
    }

    const routeErrKey = this.state.lastRouteError === 'NO_ACCESSIBLE_PATH'
      ? 'routeErrNoAccessible'
      : (this.state.lastRouteError === 'CORRIDOR_CLOSED' ? 'routeErrClosed' : 'routeErrUnreachable');

    this.els.panelBody.innerHTML = `
      ${this.renderWarningBanners()}
      <div class="card route-card">
        <div class="route-header">
          <strong style="font-size:13.5px">${esc(t(lang, 'routeTitle'))}</strong>
          <button type="button" class="mini-btn" id="cancelRouteTopBtn" title="${esc(t(lang, 'cancelRoute'))}">✕</button>
        </div>

        ${!route?.isMultiStop ? `
        <div class="route-fields">
          <div class="endpoint-row">
            <span class="ep-dot orig-dot"></span>
            <div style="flex:1;min-width:0">
              <small>${esc(t(lang, 'originLabel'))} · ${esc(this.getOriginSourceLabel())}</small>
              <div style="display:flex;gap:5px">
                <select id="routeFromSel" aria-label="${esc(t(lang, 'fromLabel'))}">
                  ${allTargets.map(o => `<option value="${esc(o.id)}" ${o.id === fromId ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
                </select>
                <button type="button" class="mini-btn" id="routePickMapBtn" title="${esc(t(lang, 'pickOnMap'))}">📍</button>
              </div>
            </div>
          </div>
          <div class="endpoint-row">
            <span class="ep-dot dest-dot"></span>
            <div style="flex:1;min-width:0">
              <small>${esc(t(lang, 'destinationLabel'))}</small>
              <select id="routeToSel" aria-label="${esc(t(lang, 'toLabel'))}">
                ${allTargets.map(o => `<option value="${esc(o.id)}" ${o.id === toId ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>` : ''}

        <label class="check-row" style="font-size:12px">
          <input type="checkbox" id="a11yRouteChk" ${this.state.accessibleOnly ? 'checked' : ''} />
          <span>♿ ${esc(t(lang, 'accessibleRouteLabel'))}</span>
        </label>

        ${this.routeComputing && !route && !this.state.lastRouteError ? `
          <div class="banner-info" role="status" aria-live="polite">
            ⏳ ${esc(lang === 'ar' ? 'جارٍ حساب أفضل مسار…' : 'Calculating optimal route…')}
          </div>
        ` : ''}

        ${!route && this.state.lastRouteError ? `
          <div class="unreachable-box" role="alert">
            <strong>⚠️ ${esc(t(lang, 'routeUnavailableTitle'))}</strong>
            <span>${esc(t(lang, routeErrKey))}</span>
          </div>
        ` : ''}

        ${route ? `
          ${!route.isMultiStop && this.alternativeRoutes.length > 1 ? `
            <div class="alt-route-tabs" role="tablist">
              ${this.alternativeRoutes.map((ar, idx) => `
                <button type="button" class="alt-tab ${idx === this.activeAltRouteIdx ? 'active' : ''}" data-alt-idx="${idx}">
                  ${esc(idx === 0 ? t(lang, 'altRoutePrimary') : t(lang, 'altRouteSecondary', idx))}
                  <small>${ar.distance} ${esc(t(lang, 'metersUnit'))} · ~${ar.minutes} ${lang === 'ar' ? 'د' : 'min'}</small>
                </button>
              `).join('')}
            </div>
          ` : ''}

          <div class="route-summary">
            <span>🚶 ${esc(t(lang, 'distanceApprox', route.distance, route.minutes))}</span>
          </div>

          <!-- Voice Navigation TTS Controls -->
          <div class="tts-bar" role="group" aria-label="${esc(t(lang, 'voiceNavTitle'))}">
            <button type="button" class="mini-chip" id="ttsSpeakAllBtn">🔊 ${esc(t(lang, 'voiceSpeakAll'))}</button>
            <button type="button" class="mini-chip" id="ttsNextBtn">⏭ ${esc(t(lang, 'voiceNextStep'))}</button>
            <button type="button" class="mini-chip" id="ttsRepeatBtn">↺ ${esc(t(lang, 'voiceRepeat'))}</button>
            <button type="button" class="mini-chip" id="ttsMuteBtn">${this.voice?.muted ? '🔇 ' + esc(t(lang, 'voiceUnmute')) : '🔈 ' + esc(t(lang, 'voiceMute'))}</button>
          </div>

          <button type="button" class="btn-cta-mobile" id="mobileRouteQrBtn">
            ${esc(t(lang, 'continueOnMobile'))}
          </button>

          <div class="card-actions">
            ${this.state.view === '3d' && this.map3d ? `<button type="button" class="btn-secondary" id="startTourBtn">▶ ${esc(t(lang, 'guidedTourBtn'))}</button>` : ''}
            <button type="button" class="btn-secondary" id="copyRouteLinkBtn">${esc(t(lang, 'copyLink'))}</button>
            <button type="button" class="btn-secondary" id="printRouteBtn">🖨️ ${esc(t(lang, 'printRouteBtn'))}</button>
          </div>

          <details class="steps-accordion" ${this.stepsExpanded ? 'open' : ''}>
            <summary>${esc(t(lang, 'stepsTitle'))} (${route.steps.length})</summary>
            <ol class="steps-list">
              ${route.steps.map((st, idx) => `
                <li class="step-item" data-step-idx="${idx}">
                  <span class="step-ico">${st.stopNum ? st.stopNum : (idx + 1)}</span>
                  <span>${esc(st.text)}</span>
                </li>
              `).join('')}
            </ol>
          </details>

          <div class="route-bottom-bar">
            ${!route.isMultiStop ? `<button type="button" class="btn-secondary" id="swapRouteBtn">⇅ ${esc(t(lang, 'swap'))}</button>` : ''}
            <button type="button" class="btn-secondary" id="cancelRouteBtn">${esc(t(lang, 'cancelRoute'))}</button>
          </div>
        ` : ''}
      </div>

      ${this.state.selected && !route?.isMultiStop ? this.buildSelectedCardHTML(this.state.selected) : ''}
    `;

    const recompute = () => {
      const f = this.state.resolveTarget(this.els.panelBody.querySelector('#routeFromSel')?.value || fromId);
      const dest = this.state.resolveTarget(this.els.panelBody.querySelector('#routeToSel')?.value || toId);
      if (f && dest) {
        this.state.setUserLocation(f, 'manual');
        this.state.setSelected(dest, false);
        this.computeAndSetSingleRoute(f, dest, { pushHistory: true });
      }
    };

    this.els.panelBody.querySelector('#routeFromSel')?.addEventListener('change', recompute);
    this.els.panelBody.querySelector('#routeToSel')?.addEventListener('change', recompute);
    this.els.panelBody.querySelector('#routePickMapBtn')?.addEventListener('click', () => {
      this.state.mapPickMode = 'origin';
      this.renderRouteView();
    });
    this.els.panelBody.querySelector('#a11yRouteChk')?.addEventListener('change', (e) => {
      this.state.accessibleOnly = e.target.checked;
      this.state.syncURL();
      if (route?.isMultiStop) {
        this.recomputeActiveRoute();
      } else {
        recompute();
      }
    });

    this.els.panelBody.querySelectorAll('[data-alt-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        // Finding #12: Validate that alternativeRoutes still matches the active route context before switching
        const currentKey = this._computeRouteContextKey(this.state.route);
        if (!currentKey || this._altRouteContextKey !== currentKey) {
          this.syncAlternativeRoutesWithActiveRoute();
        }
        const idx = Number(btn.dataset.altIdx);
        const chosen = this.alternativeRoutes[idx];
        if (chosen && this._computeRouteContextKey(chosen) === this._computeRouteContextKey(this.state.route)) {
          this.activeAltRouteIdx = idx;
          this.voice?.setRouteSteps(chosen.steps);
          this.state.setRoute(chosen, chosen.from?.id || fromId, chosen.to?.id || toId);
        }
      });
    });

    // Voice TTS handlers
    this.els.panelBody.querySelector('#ttsSpeakAllBtn')?.addEventListener('click', () => {
      this.voice?.speakRoutePreview(route);
      if (!this.voice?.ttsSupported) this.showToast(route.steps[0]?.text || '');
    });
    this.els.panelBody.querySelector('#ttsNextBtn')?.addEventListener('click', () => {
      this.voice?.speakNextStep();
      const idx = this.voice?.currentStepIndex || 0;
      const st = route?.steps?.[idx];
      if (st?.pt) {
        if (st.pt[2] && st.pt[2] !== this.state.activeFloor) this.state.setFloor(st.pt[2]);
        this.activeMap().flyTo(st.pt[0], st.pt[1], 26);
      }
    });
    this.els.panelBody.querySelector('#ttsRepeatBtn')?.addEventListener('click', () => {
      this.voice?.repeatCurrentStep();
    });
    this.els.panelBody.querySelector('#ttsMuteBtn')?.addEventListener('click', () => {
      this.voice?.toggleMute();
      this.renderRouteView();
    });

    this.els.panelBody.querySelector('#swapRouteBtn')?.addEventListener('click', () => {
      const f = this.state.resolveTarget(toId);
      const dest = this.state.resolveTarget(fromId);
      if (f && dest) {
        this.state.withUrlSyncSuppressed(() => {
          this.state.routeFromId = f.id;
          this.state.routeToId = dest.id;
          this.state.setUserLocation(f, 'manual');
          this.state.setSelected(dest, false);
        });
        this.renderRouteView();
        this.computeAndSetSingleRoute(f, dest, { pushHistory: true });
      }
    });

    const cancelRoute = () => {
      this._cancelPendingUiRoute();
      this.voice?.stop();
      this.state.lastRouteError = null;
      this.state.setRoute(null);
      this.state.setSelected(null, false);
      this.state.panelMode = 'home';
      if (window.innerWidth <= 760) this.setMobileSheetState('collapsed');
      this.renderPanel();
    };
    this.els.panelBody.querySelector('#cancelRouteBtn')?.addEventListener('click', cancelRoute);
    this.els.panelBody.querySelector('#cancelRouteTopBtn')?.addEventListener('click', cancelRoute);

    this.els.panelBody.querySelector('#mobileRouteQrBtn')?.addEventListener('click', () => {
      this.openQRDialog(this.els.routeQrDialog, t(lang, 'mobileRouteQRTitle'), t(lang, 'mobileRouteQRDesc'), this.state.buildShareableURL());
    });
    this.els.panelBody.querySelector('#startTourBtn')?.addEventListener('click', () => {
      this.map3d?.cameraCtrl.startTour(route, 1.0);
    });
    this.els.panelBody.querySelector('#copyRouteLinkBtn')?.addEventListener('click', () => this.copyLink(this.state.buildShareableURL()));
    this.els.panelBody.querySelector('#printRouteBtn')?.addEventListener('click', () => {
      this.renderPrintableRouteSheet();
      window.print?.();
    });
    this.els.panelBody.querySelector('.steps-accordion')?.addEventListener('toggle', (e) => {
      this.stepsExpanded = e.target.open;
    });

    this.els.panelBody.querySelectorAll('[data-step-idx]').forEach(li => {
      li.addEventListener('click', () => {
        const idx = Number(li.dataset.stepIdx);
        this.voice?.speakStepAt(idx);
        const st = route?.steps[idx];
        if (st?.pt) {
          if (st.pt[2] && st.pt[2] !== this.state.activeFloor) this.state.setFloor(st.pt[2]);
          this.activeMap().flyTo(st.pt[0], st.pt[1], 28);
        }
      });
    });

    this.bindCardActions();
  }

  // -------------------------------------------------------------------------
  // PHASE 8: AI SPATIAL ASSISTANT & VOICE CONVERSATION VIEW
  // -------------------------------------------------------------------------
  renderAiView() {
    const lang = this.state.lang;
    const isServer = this.assistant?.providerMode === 'server-llm';
    const badgeTxt = isServer ? t(lang, 'aiModeServerBadge') : t(lang, 'aiModeLocalBadge');
    const history = this.assistant?.history || [];
    const prompts = t(lang, 'aiSuggestedPrompts') || [];

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0;font-size:14px;color:var(--ink)">✨ ${esc(t(lang, 'aiGuideTitle'))}</h2>
        <button type="button" class="pill-btn" id="closeAiBtn">${esc(t(lang, 'close'))}</button>
      </div>

      <div class="ai-badge">${esc(badgeTxt)}</div>

      <div class="chip-cloud">
        ${(Array.isArray(prompts) ? prompts : []).map(p => `
          <button type="button" class="mini-chip" data-ai-prompt="${esc(p)}">${esc(p)}</button>
        `).join('')}
      </div>

      <div class="ai-chat-log" id="aiChatLog">
        ${history.length === 0 ? `
          <div class="ai-msg assistant">
            ${esc(lang === 'ar'
              ? 'مرحبًا بك في مساعد نَظِّم المكاني! اطلب أي وجهة باللهجة المصرية أو السعودية أو الفصحى أو الإنجليزية، وسأنفذ التوجيه مباشرة على الخريطة.'
              : 'Welcome to the Nazzem Spatial Guide! Ask for directions, nearest facilities, accessible routes, floor switches, or guided tours.')}
          </div>
        ` : history.map(m => `
          <div class="ai-msg ${m.role === 'user' ? 'user' : 'assistant'}">
            <div>${esc(m.text)}</div>
            ${m.tool ? `<span class="ai-tool-tag">✓ ${esc(m.tool)}</span>` : ''}
          </div>
        `).join('')}
      </div>

      <form class="ai-composer" id="aiComposerForm">
        <input id="aiPromptInput" autocomplete="off" placeholder="${esc(t(lang, 'aiInputPlaceholder'))}" />
        <button type="button" class="mini-btn" id="aiVoiceBtn" title="${esc(t(lang, 'aiVoiceListen'))}">🎤</button>
        <button type="submit" class="btn-primary">${esc(t(lang, 'aiSend'))}</button>
      </form>
    `;

    const logEl = this.els.panelBody.querySelector('#aiChatLog');
    if (logEl) logEl.scrollTop = logEl.scrollHeight;

    this.els.panelBody.querySelector('#closeAiBtn')?.addEventListener('click', () => {
      this.state.panelMode = this.state.route ? 'route' : 'home';
      this.renderPanel();
    });

    const submitQuery = async (txt) => {
      if (!txt?.trim() || !this.assistant) return;
      const reply = await this.assistant.processUserMessage(txt);
      if (reply && !this.voice?.muted) {
        this.voice?.speak(reply.text);
      }
      // Keep AI log visible unless user specifically asked to share QR dialog
      this.state.panelMode = 'ai';
      this.renderAiView();
    };

    this.els.panelBody.querySelectorAll('[data-ai-prompt]').forEach(btn => {
      btn.addEventListener('click', () => submitQuery(btn.dataset.aiPrompt));
    });

    this.els.panelBody.querySelector('#aiVoiceBtn')?.addEventListener('click', () => this.triggerVoiceInput());

    this.els.panelBody.querySelector('#aiComposerForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = this.els.panelBody.querySelector('#aiPromptInput');
      const val = inp?.value || '';
      if (inp) inp.value = '';
      submitQuery(val);
    });
  }

  renderVisitView() {
    const lang = this.state.lang;
    const startTarget = this.state.resolveTarget(this.state.visitStartId) || this.state.getDefaultOriginTarget();
    const stopTargets = this.state.visitList.map(id => this.state.resolveTarget(id)).filter(Boolean);
    const rOpts = this.routeOptions();
    const closedKey = Array.from(rOpts.closedEdges || []).sort().join(',');
    const visitKey = `${startTarget?.id || ''}|${stopTargets.map(s => s.id).join(',')}|${Boolean(this.state.visitRoundTrip)}|${Boolean(rOpts.accessibleOnly)}|${rOpts.walkingSpeedMpm}|${closedKey}|${lang}`;

    let previewRoute = null;
    if (stopTargets.length > 0) {
      if (this._visitPreviewCache.key === visitKey && !this._visitPreviewCache.computing) {
        previewRoute = this._visitPreviewCache.route;
      } else if (typeof this.router.computeMultiStopRouteAsync === 'function') {
        if (this._visitPreviewCache.key !== visitKey || !this._visitPreviewCache.computing) {
          const { seq, signal } = this._beginVisitPreviewRequest();
          this._visitPreviewCache = { key: visitKey, route: null, computing: true, seq };
          this.router.computeMultiStopRouteAsync(startTarget, stopTargets, this.state.visitRoundTrip, lang, rOpts, { signal })
            .then((res) => {
              if (res?.cancelled || seq !== this._visitPreviewSeq) {
                if (this._visitPreviewCache?.seq === seq) {
                  this._visitPreviewCache = { key: null, route: null, computing: false, seq: 0 };
                }
                return;
              }
              this._lastAsyncRouteMeta = { fromWorker: Boolean(res?.fromWorker), seq };
              this._visitPreviewCache = { key: visitKey, route: res?.route || null, computing: false, seq };
              if (this.state.panelMode === 'visit') {
                this.renderVisitView();
              }
            });
        }
      } else {
        previewRoute = this.router.computeMultiStopRoute(startTarget, stopTargets, this.state.visitRoundTrip, lang, rOpts);
        this._visitPreviewCache = { key: visitKey, route: previewRoute, computing: false, seq: 0 };
      }
    } else {
      this._visitPreviewCache = { key: null, route: null, computing: false, seq: 0 };
    }

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0;font-size:14.5px;color:var(--ink)">${esc(t(lang, 'visitTitle'))} (${stopTargets.length})</h2>
        <button type="button" class="pill-btn" id="closeVisitBtn">${esc(t(lang, 'close'))}</button>
      </div>

      <div class="field-row">
        <label for="visitStartSel" style="min-width:74px">${esc(t(lang, 'visitStartPoint'))}</label>
        <select id="visitStartSel">
          ${(this.data.venue.gates || []).filter(g => !g.emergency).map(g => `<option value="${esc(g.id)}" ${g.id === this.state.visitStartId ? 'selected' : ''}>${esc(lang === 'ar' ? g.nameAr : g.nameEn)}</option>`).join('')}
        </select>
      </div>

      <label class="check-row">
        <input type="checkbox" id="visitRoundChk" ${this.state.visitRoundTrip ? 'checked' : ''} />
        <span>${esc(t(lang, 'returnToStart'))}</span>
      </label>

      ${stopTargets.length === 0 ? `
        <div class="card"><p class="hint-text">${esc(t(lang, 'visitEmpty'))}</p></div>
      ` : `
        ${previewRoute ? `<div class="route-summary">${esc(t(lang, 'visitTotal', stopTargets.length, previewRoute.distance, previewRoute.minutes))}</div>` : ''}
        <div class="card-actions">
          <button type="button" class="btn-primary" id="showVisitRouteBtn">${esc(t(lang, 'startVisitRoute'))}</button>
          <button type="button" class="btn-secondary" id="optimizeVisitBtn">${esc(t(lang, 'suggestOrder'))}</button>
          <button type="button" class="btn-secondary" id="visitQrBtn">${esc(t(lang, 'visitQR'))}</button>
          ${this.state.visitedStops.size > 0 ? `<button type="button" class="btn-secondary" id="removeVisitedBtn">${esc(t(lang, 'removeVisitedBtn'))}</button>` : ''}
          <button type="button" class="btn-danger" id="clearVisitBtn">${esc(t(lang, 'clearVisit'))}</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px">
          ${stopTargets.map((st, idx) => {
            const done = this.state.visitedStops.has(st.id);
            return `
            <div class="visit-stop ${done ? 'visited' : ''}">
              <label style="display:flex;align-items:center;gap:8px;min-width:0;cursor:pointer">
                <input type="checkbox" data-visited-chk="${esc(st.id)}" ${done ? 'checked' : ''} />
                <span class="stop-num">${idx + 1}</span>
                <span style="font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;${done ? 'text-decoration:line-through;opacity:0.65' : ''}">${esc(this.state.getTargetName(st))}</span>
              </label>
              <div class="stop-ctrls">
                <button type="button" class="mini-btn" data-up="${idx}" ${idx === 0 ? 'disabled' : ''}>▲</button>
                <button type="button" class="mini-btn" data-down="${idx}" ${idx === stopTargets.length - 1 ? 'disabled' : ''}>▼</button>
                <button type="button" class="mini-btn" data-del="${esc(st.id)}">✕</button>
              </div>
            </div>`;
          }).join('')}
        </div>
      `}
    `;

    this.els.panelBody.querySelector('#closeVisitBtn')?.addEventListener('click', () => {
      this.state.panelMode = 'home';
      this.renderPanel();
    });
    this.els.panelBody.querySelector('#visitStartSel')?.addEventListener('change', (e) => {
      this.state.visitStartId = e.target.value;
      this.state.persistVisitToStorage();
      this.state.syncURL();
      this.renderVisitView();
    });
    this.els.panelBody.querySelector('#visitRoundChk')?.addEventListener('change', (e) => {
      this.state.visitRoundTrip = e.target.checked;
      this.state.persistVisitToStorage();
      this.state.syncURL();
      this.renderVisitView();
    });
    this.els.panelBody.querySelector('#showVisitRouteBtn')?.addEventListener('click', async () => {
      if (previewRoute) {
        this._cancelPendingUiRoute();
        this.state.panelMode = 'route';
        this.state.setRoute(previewRoute);
        return;
      }
      if (typeof this.router.computeMultiStopRouteAsync === 'function' && stopTargets.length > 0) {
        const { seq, signal } = this._beginAsyncRouteRequest();
        this._pendingRouteRequest = { kind: 'multi', seq, openRoutePanel: true };
        this.routeComputing = true;
        const res = await this.router.computeMultiStopRouteAsync(startTarget, stopTargets, this.state.visitRoundTrip, lang, rOpts, { signal });
        if (res?.cancelled || seq !== this._uiRouteReqSeq) return;
        if (this._pendingRouteRequest?.seq === seq) this._pendingRouteRequest = null;
        this.routeComputing = false;
        this._lastAsyncRouteMeta = { fromWorker: Boolean(res?.fromWorker), seq };
        if (res?.route) {
          this.state.panelMode = 'route';
          this.state.setRoute(res.route);
        } else {
          this.state.setRoute(null, null, null, { errorReason: 'NO_VALID_PATH' });
          this.showToast(t(this.state.lang, 'routeUnreachable'));
        }
      }
    });
    this.els.panelBody.querySelector('#optimizeVisitBtn')?.addEventListener('click', () => {
      const optimized = this.router.optimizeVisitOrder(startTarget, stopTargets, this.state.visitRoundTrip, this.routeOptions());
      this.state.setVisitOrder(optimized.map(s => s.id));
      this.showToast(t(lang, 'visitOptimized'));
    });
    this.els.panelBody.querySelector('#removeVisitedBtn')?.addEventListener('click', () => {
      this.state.removeVisitedStops();
      if (this.state.visitList.length === 0) {
        this._cancelPendingUiRoute();
        if (this.state.route?.isMultiStop) this.state.setRoute(null);
      }
    });
    this.els.panelBody.querySelector('#visitQrBtn')?.addEventListener('click', () => {
      this.openQRDialog(this.els.visitQrDialog, t(lang, 'visitQRTitle'), t(lang, 'visitQRDesc'), this.state.buildShareableURL());
    });
    this.els.panelBody.querySelector('#clearVisitBtn')?.addEventListener('click', () => {
      this._cancelPendingUiRoute();
      this.state.clearVisit();
      if (this.state.route?.isMultiStop) this.state.setRoute(null);
    });

    this.els.panelBody.querySelectorAll('[data-visited-chk]').forEach(chk => {
      chk.addEventListener('change', () => this.state.toggleVisitedStop(chk.dataset.visitedChk));
    });
    this.els.panelBody.querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => this.state.moveVisitStop(Number(b.dataset.up), -1)));
    this.els.panelBody.querySelectorAll('[data-down]').forEach(b => b.addEventListener('click', () => this.state.moveVisitStop(Number(b.dataset.down), 1)));
    this.els.panelBody.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => this.state.removeFromVisit(b.dataset.del)));
  }

  // -------------------------------------------------------------------------
  // GRAPHICS, CAMERA MODES, WALKING SPEED & ACCESSIBILITY SETTINGS VIEW
  // -------------------------------------------------------------------------
  renderSettingsView() {
    const lang = this.state.lang;
    const qMode = this.map3d?.quality.mode || 'auto';
    const resolvedTier = this.map3d?.quality.resolvedTier || '2d';
    const camMode = this.map3d?.cameraCtrl.mode || 'overview';
    const speed = this.state.walkingSpeedMpm || 75;

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0;font-size:14.5px;color:var(--ink)">${esc(t(lang, 'settingsTitle'))}</h2>
        <button type="button" class="pill-btn" id="closeSettingsBtn">${esc(t(lang, 'close'))}</button>
      </div>

      ${this.map3d ? `
      <div class="card">
        <label class="sec-heading" for="qualityModeSel">${esc(t(lang, 'graphicsQuality'))}</label>
        <select id="qualityModeSel" class="full-select">
          <option value="auto" ${qMode === 'auto' ? 'selected' : ''}>${esc(t(lang, 'qualityAuto'))} — ${esc(resolvedTier.toUpperCase())}</option>
          <option value="low" ${qMode === 'low' ? 'selected' : ''}>${esc(t(lang, 'qualityLow'))}</option>
          <option value="medium" ${qMode === 'medium' ? 'selected' : ''}>${esc(t(lang, 'qualityMedium'))}</option>
          <option value="high" ${qMode === 'high' ? 'selected' : ''}>${esc(t(lang, 'qualityHigh'))}</option>
          <option value="ultra" ${qMode === 'ultra' ? 'selected' : ''}>${esc(t(lang, 'qualityUltra'))}</option>
        </select>

        <label class="sec-heading" for="camModeSel" style="margin-top:8px">${esc(t(lang, 'cameraModeLabel'))}</label>
        <select id="camModeSel" class="full-select">
          <option value="overview" ${camMode === 'overview' ? 'selected' : ''}>${esc(t(lang, 'camOverview'))}</option>
          <option value="isometric" ${camMode === 'isometric' ? 'selected' : ''}>${esc(t(lang, 'camIsometric'))}</option>
          <option value="top-down" ${camMode === 'top-down' || camMode === 'top' ? 'selected' : ''}>${esc(t(lang, 'camTop'))}</option>
          <option value="free-orbit" ${camMode === 'free-orbit' || camMode === 'perspective' ? 'selected' : ''}>${esc(t(lang, 'camPerspective'))}</option>
          <option value="destination-focus" ${camMode === 'destination-focus' || camMode === 'closeup' ? 'selected' : ''}>${esc(t(lang, 'camCloseup'))}</option>
          <option value="route-overview" ${camMode === 'route-overview' ? 'selected' : ''}>${esc(t(lang, 'camRouteOverview'))}</option>
          <option value="first-person" ${camMode === 'first-person' ? 'selected' : ''}>${esc(t(lang, 'camFirstPerson'))}</option>
          <option value="guided-tour" ${camMode === 'guided-tour' ? 'selected' : ''}>${esc(t(lang, 'camGuidedTour'))}</option>
        </select>

        <label class="check-row" style="margin-top:6px">
          <input type="checkbox" id="setExplodeChk" ${this.map3d?.explodedView ? 'checked' : ''} />
          <span>🏢 ${esc(t(lang, 'explodedView'))}</span>
        </label>
      </div>` : ''}

      <div class="card">
        <label class="sec-heading" for="walkSpeedSel">${esc(t(lang, 'walkingSpeedLabel'))}</label>
        <select id="walkSpeedSel" class="full-select">
          <option value="55" ${speed <= 60 ? 'selected' : ''}>${esc(t(lang, 'speedRelaxed'))}</option>
          <option value="75" ${speed > 60 && speed < 85 ? 'selected' : ''}>${esc(t(lang, 'speedNormal'))}</option>
          <option value="95" ${speed >= 85 ? 'selected' : ''}>${esc(t(lang, 'speedBrisk'))}</option>
        </select>

        <label class="check-row" style="margin-top:6px">
          <input type="checkbox" id="setA11yChk" ${this.state.accessibleOnly ? 'checked' : ''} />
          <span>♿ ${esc(t(lang, 'accessibleRouteLabel'))}</span>
        </label>
        <label class="check-row">
          <input type="checkbox" id="setHcChk" ${this.state.highContrast ? 'checked' : ''} />
          <span>◐ ${esc(t(lang, 'highContrastLabel'))}</span>
        </label>
        <label class="check-row">
          <input type="checkbox" id="setKioskChk" ${this.state.kioskMode ? 'checked' : ''} />
          <span>🖥️ ${esc(t(lang, 'kioskModeLabel'))}</span>
        </label>
        <label class="check-row">
          <input type="checkbox" id="setPresChk" ${this.presentationMode ? 'checked' : ''} />
          <span>🎬 ${esc(t(lang, 'presentationModeLabel'))}</span>
        </label>
        <label class="check-row">
          <input type="checkbox" id="setPerfHudChk" ${this.perfOverlay?.enabled ? 'checked' : ''} />
          <span>⚡ ${esc(t(lang, 'perfHudLabel'))}</span>
        </label>
      </div>

      <button type="button" class="btn-primary" id="launchStudioBtn" style="padding:11px">
        🛠️ ${esc(t(lang, 'openStudioBtn'))}
      </button>
      <button type="button" class="btn-secondary" id="launchImporterBtn" style="padding:10px">
        🗺️ ${esc(t(lang, 'openImporterBtn'))}
      </button>
    `;

    this.els.panelBody.querySelector('#closeSettingsBtn')?.addEventListener('click', () => {
      this.state.panelMode = 'home';
      this.renderPanel();
    });
    this.els.panelBody.querySelector('#qualityModeSel')?.addEventListener('change', (e) => {
      this.state.qualityMode = e.target.value;
      this.map3d?.quality.setMode(e.target.value);
      this.analytics?.track('quality_change', { mode: e.target.value });
      this.renderSettingsView();
    });
    this.els.panelBody.querySelector('#camModeSel')?.addEventListener('change', (e) => {
      if (!this.map3d) return;
      this.state.setView('3d');
      const val = e.target.value;
      if (val === 'route-overview' && this.state.route?.points?.length) {
        this.map3d.fitPoints(this.state.route.points);
        this.map3d.cameraCtrl.mode = 'route-overview';
      } else if (val === 'guided-tour' && this.state.route) {
        this.map3d.cameraCtrl.startTour(this.state.route, 1.0);
      } else {
        const coords = this.state.selected ? this.state.getTargetCoords(this.state.selected) : null;
        this.map3d.cameraCtrl.setMode(val, true, coords);
      }
    });
    this.els.panelBody.querySelector('#setExplodeChk')?.addEventListener('change', (e) => {
      if (!this.map3d) return;
      this.state.setView('3d');
      this.map3d.setExplodedView(e.target.checked, true);
      this.els.explodeBtn?.setAttribute('aria-pressed', String(e.target.checked));
    });
    this.els.panelBody.querySelector('#walkSpeedSel')?.addEventListener('change', (e) => {
      this.state.walkingSpeedMpm = Number(e.target.value) || 75;
      this.recomputeActiveRoute();
    });
    this.els.panelBody.querySelector('#setA11yChk')?.addEventListener('change', (e) => {
      this.state.accessibleOnly = e.target.checked;
      this.state.syncURL();
      this.recomputeActiveRoute();
    });
    this.els.panelBody.querySelector('#setHcChk')?.addEventListener('change', (e) => {
      this.state.setHighContrast(e.target.checked);
    });
    this.els.panelBody.querySelector('#setKioskChk')?.addEventListener('change', (e) => {
      this.state.setKioskMode(e.target.checked);
    });
    this.els.panelBody.querySelector('#setPresChk')?.addEventListener('change', (e) => {
      this.setPresentationMode(e.target.checked);
    });
    this.els.panelBody.querySelector('#setPerfHudChk')?.addEventListener('change', (e) => {
      this.state.debugHud = e.target.checked;
      this.perfOverlay?.setEnabled(e.target.checked);
    });
    this.els.panelBody.querySelector('#launchStudioBtn')?.addEventListener('click', () => {
      this.state.studioMode = true;
      this.state.panelMode = 'studio';
      this.renderPanel();
    });
    this.els.panelBody.querySelector('#launchImporterBtn')?.addEventListener('click', () => {
      this.openImporterDialog();
    });
  }

  // -------------------------------------------------------------------------
  // PHASE 9: MAP STUDIO v3.1 AUTHORING VIEW
  // -------------------------------------------------------------------------
  renderStudioView() {
    if (!this.studio) return this.renderHomeView();
    const lang = this.state.lang;
    const sel = this.state.selected;
    const selBooth = sel?.kind === 'booth' ? sel.item : null;
    const selFac = sel?.kind === 'facility' ? sel.item : null;
    const vReport = this.studioValidation || this.studio.validate();
    const versions = this.studio.getPublishedVersions();
    const isServerMode = Boolean(this.studio.getAdminToken?.()) || versions[0]?.persistenceMode === 'server-persisted';
    const hasRollback = versions.length > 0 || Boolean(this.studio.getAdminToken?.());

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0;font-size:13.8px;color:var(--ink)">🛠️ ${esc(t(lang, 'studioTitle'))}</h2>
        <button type="button" class="pill-btn" id="closeStudioBtn">${esc(t(lang, 'close'))}</button>
      </div>

      <div class="ai-badge">${esc(t(lang, isServerMode ? 'studioServerBadge' : 'studioLocalBadge'))} · Rev ${esc(this.data.venue?.revision || 1)}</div>

      <div class="card-actions">
        <button type="button" class="btn-secondary" id="stUndoBtn" ${this.studio.canUndo() ? '' : 'disabled'}>↩ ${esc(t(lang, 'studioUndo'))}</button>
        <button type="button" class="btn-secondary" id="stRedoBtn" ${this.studio.canRedo() ? '' : 'disabled'}>↪ ${esc(t(lang, 'studioRedo'))}</button>
        <button type="button" class="btn-primary" id="stAddBoothBtn">${esc(t(lang, 'studioAddBooth'))}</button>
        <button type="button" class="btn-secondary" id="stAddFacBtn">${esc(t(lang, 'studioAddFacility'))}</button>
        <button type="button" class="btn-secondary" id="stDrawWallBtn">${esc(t(lang, 'studioAddWall'))}</button>
        <button type="button" class="btn-secondary" id="stDrawNodeBtn">${esc(t(lang, 'studioAddNode'))}</button>
      </div>

      <!-- Venue Calibration, Floor & Vertical Connector Tools -->
      <details class="steps-accordion">
        <summary>Venue, Floors, Scale & Elevators (${this.data.venue.floors.length}F)</summary>
        <div class="studio-grid" style="margin-top:8px">
          <label>Type
            <select id="stVenueTypeSel">
              ${VENUE_TYPES.map(vt => `<option value="${vt}" ${vt === this.data.venue.venueType ? 'selected' : ''}>${vt}</option>`).join('')}
            </select>
          </label>
          <label>Scale (m/u)
            <input type="number" step="0.05" min="0.05" id="stScaleInput" value="${this.data.coordinateScale || 1}" />
          </label>
          <label>North (°)
            <input type="number" step="5" id="stNorthInput" value="${this.data.venue.northBearingDeg || 0}" />
          </label>
          <label>Grid Snap
            <select id="stSnapSel" dir="ltr">
              <option value="0.5" ${this.studio.gridSnap === 0.5 ? 'selected' : ''}>0.5 m</option>
              <option value="1" ${this.studio.gridSnap === 1 ? 'selected' : ''}>1.0 m</option>
              <option value="0" ${this.studio.gridSnap === 0 ? 'selected' : ''}>Off</option>
            </select>
          </label>
        </div>
        <div class="card-actions" style="margin-top:8px">
          <button type="button" class="btn-secondary" id="stCalibrateBtn">Apply Scale</button>
          <button type="button" class="btn-secondary" id="stAddFloorBtn">+ Add Floor</button>
          <button type="button" class="btn-secondary" id="stAddElevBtn">+ Elevator F1↔F2</button>
          <button type="button" class="btn-secondary" id="stNewVenueBtn">New Blank Venue</button>
        </div>
      </details>

      <div class="card">
        <label class="check-row">
          <input type="checkbox" id="stGraphChk" ${this.studio.showNavGraph ? 'checked' : ''} />
          <span>${esc(t(lang, 'studioToggleGraph'))} (2D)</span>
        </label>
        ${this.studio.multiSelectedIds.size > 1 ? `
          <div class="card-actions">
            <span class="note-tag">${this.studio.multiSelectedIds.size} selected</span>
            <button type="button" class="btn-secondary" id="stGroupBtn">Group</button>
            <button type="button" class="btn-secondary" id="stUngroupBtn">Ungroup</button>
          </div>
        ` : ''}
      </div>

      ${selBooth ? `
      <form class="card" id="studioBoothForm">
        <div class="route-header">
          <strong style="font-size:13px">Edit Unit: ${esc(selBooth.code)}</strong>
          <div style="display:flex;gap:4px">
            <button type="button" class="mini-btn" id="stDupBtn" title="${esc(t(lang, 'studioDuplicate'))}">⧉</button>
            <button type="button" class="mini-btn" id="stDelBtn" title="${esc(t(lang, 'studioDelete'))}">🗑</button>
          </div>
        </div>
        <div class="studio-grid">
          <label>Code <input name="code" value="${esc(selBooth.code)}" /></label>
          <label>Section
            <select name="section">
              ${this.data.venue.sections.map(s => `<option value="${esc(s.id)}" ${s.id === selBooth.section ? 'selected' : ''}>${esc(s.id)}</option>`).join('')}
            </select>
          </label>
          <label style="grid-column:span 2">3D Template
            <select name="template">
              ${Object.keys(BOOTH_TEMPLATES).map(k => `<option value="${esc(k)}" ${k === selBooth.template ? 'selected' : ''}>${esc(k)}</option>`).join('')}
            </select>
          </label>
          <label style="grid-column:span 2">Name (AR) <input name="publisherAr" value="${esc(selBooth.publisherAr)}" /></label>
          <label style="grid-column:span 2">Name (EN) <input name="publisherEn" value="${esc(selBooth.publisherEn)}" /></label>
          <label>X (m) <input type="number" step="0.5" name="x" value="${selBooth.x}" /></label>
          <label>Y (m) <input type="number" step="0.5" name="y" value="${selBooth.y}" /></label>
          <label>W (m) <input type="number" step="0.5" min="1.5" name="w" value="${selBooth.w}" /></label>
          <label>D (m) <input type="number" step="0.5" min="1.5" name="d" value="${selBooth.d}" /></label>
          <label>Rot (°) <input type="number" step="15" name="rotation" value="${selBooth.rotation || 0}" /></label>
          <label>Status
            <select name="availability">
              ${['open', 'busy', 'closed', 'restricted'].map(st => `<option value="${st}" ${(selBooth.availability || 'open') === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
          </label>
        </div>
        <button type="submit" class="btn-primary">Apply Changes</button>
      </form>
      ` : selFac ? `
      <form class="card" id="studioFacForm">
        <div class="route-header">
          <strong style="font-size:13px">Edit Facility: ${esc(selFac.code)}</strong>
          <button type="button" class="mini-btn" id="stDelBtn" title="${esc(t(lang, 'studioDelete'))}">🗑</button>
        </div>
        <div class="studio-grid">
          <label>Name (AR) <input name="nameAr" value="${esc(selFac.nameAr)}" /></label>
          <label>Name (EN) <input name="nameEn" value="${esc(selFac.nameEn)}" /></label>
          <label>X (m) <input type="number" step="0.5" name="x" value="${selFac.x}" /></label>
          <label>Y (m) <input type="number" step="0.5" name="y" value="${selFac.y}" /></label>
        </div>
        <button type="submit" class="btn-primary">Apply Facility</button>
      </form>
      ` : `<div class="card"><p class="hint-text">${esc(t(lang, 'studioSelectHint'))}</p></div>`}

      <div class="card">
        <strong style="font-size:12.5px">Section Palette</strong>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          ${this.data.venue.sections.map(s => `
            <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700">
              ${esc(s.id)}
              <input type="color" value="${esc(sanitizeColor(s.color, '#6495c4'))}" data-sec-color="${esc(s.id)}" style="width:24px;height:24px;border:0;padding:0;background:none;cursor:pointer" />
            </label>
          `).join('')}
        </div>
      </div>

      <!-- 9-Rule Spatial & Topological Validation Report -->
      <div class="${vReport.valid ? 'banner-info banner-ok' : 'banner-warn'}">
        ${vReport.valid
          ? `✅ Valid Topology: 0 overlaps, 0 disconnected nodes, ${vReport.edgesCrossingObstacles?.length || 0} obstacle crossings (${this.data.booths.length} units)${(vReport.unreachableDestinations?.length || 0) > 0 ? ` · Advisory unreachable: ${vReport.unreachableDestinations.length}` : ''}`
          : `⚠️ Issues — Overlaps: ${vReport.overlaps.length} | Disconnected: ${vReport.disconnectedNodes.length} | Obstacle Edges: ${vReport.edgesCrossingObstacles?.length || 0} | Unreachable: ${vReport.unreachableDestinations?.length || 0} | Duplicate IDs: ${vReport.duplicateIds?.length || 0}${vReport.missingScaleCalibration ? ' | Needs Scale Calibration' : ''}`}
      </div>

      ${(this.studio.lastConflict && this.studio.lastConflict.venueId === (this.data.venue?.id || this.state.venueId)) ? `
        <div class="unreachable-box" id="studioConflictBanner" role="alert" style="display:flex;flex-direction:column;gap:6px">
          <strong>⚠️ ${esc(lang === 'ar'
            ? `تعارض في إصدار الخادم (HTTP 409 · الخادم عند r${this.studio.lastConflict.currentRevision ?? '?'})`
            : `Server Revision Conflict (HTTP 409 · Server head is r${this.studio.lastConflict.currentRevision ?? '?'})`)}</strong>
          <span style="font-size:11.5px">${esc(lang === 'ar'
            ? 'قام مشرف آخر بنشر تعديل أحدث. يمكنك جلب أحدث نسخة من الخادم (مع الاحتفاظ بمسودتك في التراجع Undo) أو فرض الكتابة فوق إصدار الخادم.'
            : 'Another administrator published a newer revision. Reload the latest server head (your draft remains in Undo) or explicitly overwrite server head.')}</span>
          <div class="card-actions" style="margin-top:2px">
            <button type="button" class="btn-primary" id="stSyncServerHeadBtn">🔄 ${esc(lang === 'ar' ? 'جلب أحدث نسخة من الخادم' : `Reload Server Head (r${this.studio.lastConflict.currentRevision ?? '?'})`)}</button>
            ${Number.isFinite(this.studio.lastConflict.currentRevision) ? `<button type="button" class="btn-secondary" id="stForceOverwriteBtn">⚡ ${esc(lang === 'ar' ? 'الكتابة فوق نسخة الخادم' : 'Overwrite Server Head')}</button>` : ''}
          </div>
        </div>
      ` : ''}

      <!-- Server Publishing Authentication (In-Memory Only, Never Stored in URL or localStorage) -->
      <div class="card" style="padding:8px 10px">
        <label style="display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:var(--ink-2)">
          <span>🔐 ${esc(lang === 'ar' ? 'رمز نشر المشرف (اختياري للنشر على الخادم)' : 'Admin Publish Token (optional for global server publish)')}</span>
          <input
            type="password"
            id="stAdminTokenInput"
            autocomplete="off"
            placeholder="${esc(lang === 'ar' ? 'اتركه فارغاً لحفظ مسودة محلية فقط' : 'Leave blank for browser-local draft only')}"
            value="${esc(this._adminTokenSession || '')}"
            style="padding:6px 8px;border-radius:8px;border:1px solid var(--border);background:var(--surface);color:var(--ink);font-size:12px"
          />
        </label>
      </div>

      <div class="card-actions">
        <button type="button" class="btn-secondary" id="stValidateBtn">✓ ${esc(t(lang, 'studioValidate'))}</button>
        <button type="button" class="btn-primary" id="stPublishBtn">🚀 ${esc(t(lang, 'studioPublish'))}</button>
        ${(hasRollback || Boolean(this.studio.getAdminToken?.())) ? `<button type="button" class="btn-secondary" id="stRollbackBtn">⏪ ${esc(t(lang, 'studioRollback'))}${(!this.studio.getAdminToken?.() && versions.length > 0) ? ` (${versions.length})` : ''}</button>` : ''}
        ${(hasRollback && Boolean(this.studio.getAdminToken?.())) ? `<button type="button" class="btn-secondary" id="stLocalDraftRestoreBtn">🗂️ ${esc(lang === 'ar' ? 'استعادة مسودة محلية' : 'Restore Local Draft')} (${versions.length})</button>` : ''}
        <button type="button" class="btn-secondary" id="stOpenImporterBtn">🗺️ ${esc(t(lang, 'studioImport'))}</button>
        <button type="button" class="btn-secondary" id="stBulkQrBtn">🏁 ${esc(t(lang, 'studioBulkQr'))}</button>
        <button type="button" class="btn-secondary" id="stBulkQrZipBtn">📦 ${esc(t(lang, 'studioBulkQrZip'))}</button>
        <button type="button" class="btn-secondary" id="stExportBtn">⬇ ${esc(t(lang, 'studioExport'))}</button>
      </div>
    `;

    this.els.panelBody.querySelector('#closeStudioBtn')?.addEventListener('click', () => {
      this.state.studioMode = false;
      this.state.mapPickMode = null;
      this.studio.showNavGraph = false;
      this.map2d.renderStudioOverlay(false);
      this.state.panelMode = 'home';
      this.renderPanel();
    });
    this.els.panelBody.querySelector('#stUndoBtn')?.addEventListener('click', () => {
      if (this.studio.undo()) this.renderStudioView();
    });
    this.els.panelBody.querySelector('#stRedoBtn')?.addEventListener('click', () => {
      if (this.studio.redo()) this.renderStudioView();
    });
    this.els.panelBody.querySelector('#stAddBoothBtn')?.addEventListener('click', () => {
      const code = this.studio.addBooth(this.data.venue.sections[0]?.id || 'A');
      const tObj = this.state.resolveTarget(code);
      if (tObj) this.state.setSelected(tObj, true);
      this.renderStudioView();
    });
    this.els.panelBody.querySelector('#stAddFacBtn')?.addEventListener('click', () => {
      const id = this.studio.addFacility('info');
      const tObj = this.state.resolveTarget(id);
      if (tObj) this.state.setSelected(tObj, true);
      this.renderStudioView();
    });
    this.els.panelBody.querySelector('#stDrawWallBtn')?.addEventListener('click', () => {
      this.state.setView('2d');
      this.studio.pendingPoint = null;
      this.state.mapPickMode = 'studio-wall';
      this.showToast('Click 2 points on the map to draw an architectural wall');
    });
    this.els.panelBody.querySelector('#stDrawNodeBtn')?.addEventListener('click', () => {
      this.state.setView('2d');
      this.studio.showNavGraph = true;
      this.syncStudio2DOverlay();
      this.state.mapPickMode = 'studio-node';
      this.showToast('Click on a corridor to add & connect a navigation node');
    });

    this.els.panelBody.querySelector('#stSnapSel')?.addEventListener('change', (e) => {
      this.studio.gridSnap = Number(e.target.value);
    });
    this.els.panelBody.querySelector('#stCalibrateBtn')?.addEventListener('click', () => {
      this.studio.calibrateVenue({
        venueType: this.els.panelBody.querySelector('#stVenueTypeSel')?.value,
        coordinateScale: Number(this.els.panelBody.querySelector('#stScaleInput')?.value) || 1,
        northBearingDeg: Number(this.els.panelBody.querySelector('#stNorthInput')?.value) || 0,
      });
      this.studioValidation = this.studio.validate();
      this.renderStudioView();
    });
    this.els.panelBody.querySelector('#stAddFloorBtn')?.addEventListener('click', () => {
      const fid = this.studio.addFloor();
      this.showToast(`Added Floor ${fid}`);
      this.renderStudioView();
    });
    this.els.panelBody.querySelector('#stAddElevBtn')?.addEventListener('click', () => {
      if (this.data.venue.floors.length < 2) this.studio.addFloor();
      const floors = this.data.venue.floors;
      this.studio.addVerticalTransition({ type: 'elevator', fromFloor: floors[0].id, toFloor: floors[1].id });
      this.studioValidation = this.studio.validate();
      this.renderStudioView();
    });
    this.els.panelBody.querySelector('#stNewVenueBtn')?.addEventListener('click', () => {
      this.studio.createNewVenue({
        venueType: this.els.panelBody.querySelector('#stVenueTypeSel')?.value || 'exhibition',
      });
      this.studioValidation = this.studio.validate();
      this.renderStudioView();
    });

    this.els.panelBody.querySelector('#stGraphChk')?.addEventListener('change', (e) => {
      this.studio.showNavGraph = e.target.checked;
      if (e.target.checked) this.state.setView('2d');
      this.syncStudio2DOverlay();
    });

    this.els.panelBody.querySelector('#stGroupBtn')?.addEventListener('click', () => {
      const gid = this.studio.groupSelected();
      if (gid) this.showToast(`Grouped (${gid})`);
    });
    this.els.panelBody.querySelector('#stUngroupBtn')?.addEventListener('click', () => {
      this.studio.ungroupSelected();
      this.showToast('Ungrouped');
    });

    this.els.panelBody.querySelector('#stDupBtn')?.addEventListener('click', () => {
      if (sel?.id) {
        const dupId = this.studio.duplicateEntity(sel.id);
        const tObj = this.state.resolveTarget(dupId);
        if (tObj) this.state.setSelected(tObj, false);
        this.renderStudioView();
      }
    });
    this.els.panelBody.querySelector('#stDelBtn')?.addEventListener('click', () => {
      if (sel?.id && this.studio.deleteEntity(sel.id)) {
        this.state.setSelected(null, false);
        this.studioValidation = this.studio.validate();
        this.renderStudioView();
      }
    });

    this.els.panelBody.querySelector('#studioBoothForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      this.studio.updateBooth(selBooth.id, {
        code: fd.get('code'),
        section: fd.get('section'),
        template: fd.get('template'),
        publisherAr: fd.get('publisherAr'),
        publisherEn: fd.get('publisherEn'),
        x: Number(fd.get('x')),
        y: Number(fd.get('y')),
        w: Number(fd.get('w')),
        d: Number(fd.get('d')),
        rotation: Number(fd.get('rotation')),
        availability: fd.get('availability'),
      });
      this.studioValidation = this.studio.validate();
      this.renderStudioView();
    });

    this.els.panelBody.querySelector('#studioFacForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      this.studio.updateFacility(selFac.id, {
        nameAr: fd.get('nameAr'),
        nameEn: fd.get('nameEn'),
        x: Number(fd.get('x')),
        y: Number(fd.get('y')),
      });
      this.studioValidation = this.studio.validate();
      this.renderStudioView();
    });

    this.els.panelBody.querySelectorAll('[data-sec-color]').forEach(inp => {
      inp.addEventListener('change', () => {
        this.studio.updateSectionColor(inp.dataset.secColor, inp.value);
      });
    });

    this.els.panelBody.querySelector('#stValidateBtn')?.addEventListener('click', () => {
      this.studioValidation = this.studio.validate();
      this.renderStudioView();
    });

    this.els.panelBody.querySelector('#stAdminTokenInput')?.addEventListener('input', (e) => {
      this._adminTokenSession = e.target.value.trim();
      this.studio.getAdminToken = () => this._adminTokenSession || null;
    });

    this.els.panelBody.querySelector('#stSyncServerHeadBtn')?.addEventListener('click', async () => {
      const synced = await this.studio.syncWithServerHead();
      if (synced.ok) {
        this.studioValidation = this.studio.validate();
        this.showToast(`Synced with server head (r${synced.revision})`);
        this.renderStudioView();
      } else {
        this.showToast(`Server sync failed: ${synced.error}`);
      }
    });

    this.els.panelBody.querySelector('#stForceOverwriteBtn')?.addEventListener('click', async () => {
      const targetRev = this.studio.lastConflict?.currentRevision;
      if (!Number.isFinite(targetRev)) return;
      const res = await this.studio.publishVersion({ expectedRevision: targetRev });
      if (res.ok) {
        this.showToast(`Published ${res.version.versionId} (${res.version.persistenceMode})`);
        this.renderStudioView();
      } else {
        this.showToast(`Publish error: ${res.error}`);
        this.renderStudioView();
      }
    });

    this.els.panelBody.querySelector('#stPublishBtn')?.addEventListener('click', async () => {
      const tokenEl = this.els.panelBody.querySelector('#stAdminTokenInput');
      if (tokenEl) {
        this._adminTokenSession = tokenEl.value.trim();
        this.studio.getAdminToken = () => this._adminTokenSession || null;
      }
      const res = await this.studio.publishVersion();
      if (res.ok) {
        this.showToast(`Published ${res.version.versionId} (${res.version.persistenceMode})`);
        this.renderStudioView();
      } else {
        this.showToast(`Publish error: ${res.error}`);
        this.renderStudioView();
      }
    });

    this.els.panelBody.querySelector('#stRollbackBtn')?.addEventListener('click', async () => {
      const tokenEl = this.els.panelBody.querySelector('#stAdminTokenInput');
      if (tokenEl) {
        this._adminTokenSession = tokenEl.value.trim();
        this.studio.getAdminToken = () => this._adminTokenSession || null;
      }
      // Finding #19: When admin token is supplied, surface server rollback failures explicitly and NEVER fall back to local draft
      if (this.studio.getAdminToken?.()) {
        const srv = await this.studio.rollbackServerVersion();
        if (srv.ok) {
          this.showToast(srv.appliedLocally === false
            ? `Rolled back server revision on ${srv.venueId} (${srv.versionId})`
            : `Rolled back server revision (${srv.versionId})`);
        } else {
          this.showToast(`Server rollback failed: ${srv.error}`);
        }
        this.renderStudioView();
        return;
      }
      if (this.studio.rollbackVersion()) {
        this.showToast('Restored local draft version');
        this.renderStudioView();
      }
    });

    this.els.panelBody.querySelector('#stLocalDraftRestoreBtn')?.addEventListener('click', () => {
      if (this.studio.rollbackVersion()) {
        this.showToast('Restored local draft version');
        this.renderStudioView();
      }
    });

    this.els.panelBody.querySelector('#stOpenImporterBtn')?.addEventListener('click', () => {
      this.openImporterDialog();
    });

    this.els.panelBody.querySelector('#stBulkQrBtn')?.addEventListener('click', () => {
      const html = this.studio.exportBulkPrintableQRCards();
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.data.venue.id || 'venue'}-bulk-qr-cards.html`;
      a.click();
      URL.revokeObjectURL(url);
      this.state.emit('qr.generated', { bulk: true, format: 'html' });
    });

    this.els.panelBody.querySelector('#stBulkQrZipBtn')?.addEventListener('click', () => {
      const zipBytes = this.studio.exportBulkQRZip();
      const blob = new Blob([zipBytes], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.data.venue.id || 'venue'}-bulk-qr-archive.zip`;
      a.click();
      URL.revokeObjectURL(url);
      this.state.emit('qr.generated', { bulk: true, format: 'zip' });
    });

    this.els.panelBody.querySelector('#stExportBtn')?.addEventListener('click', () => {
      const json = this.studio.exportJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.data.venue.id || 'venue'}-v3.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  // -------------------------------------------------------------------------
  // PHASE 10: AI & VECTOR FLOOR-PLAN IMPORTER DIALOG
  // -------------------------------------------------------------------------
  openImporterDialog() {
    const dlg = this.els.importerDialog;
    if (!dlg) return;
    const lang = this.state.lang;
    const preview = this.lastImportPreview;

    dlg.innerHTML = `
      <div class="modal-head">
        <h3>🗺️ ${esc(t(lang, 'openImporterBtn'))}</h3>
        <button type="button" class="pill-btn" data-close-dlg>${esc(t(lang, 'close'))}</button>
      </div>
      <div class="modal-body">
        <p class="hint-text">
          ${esc(lang === 'ar'
            ? 'يدعم الاستيراد المتجهي الحتمي لملفات SVG و PDF و GeoJSON و Venue JSON و ASCII DXF، وتحليل الرؤية الحاسوبية لمخططات PNG/JPEG، وتركيب مجسمات GLB ثلاثية الأبعاد مع فحص الطوبولوجيا قبل النشر.'
            : 'Supports deterministic vector extraction for SVG, PDF, GeoJSON, Venue JSON, and ASCII DXF, CV contour/corridor extraction for PNG/JPEG floor plans, and 3D GLB scene attachment with scale calibration & review before publishing.')}
        </p>

        <div class="card">
          <strong style="font-size:12.5px">${esc(lang === 'ar' ? 'تجارب استيراد جاهزة (Multi-Industry Fixtures)' : '1-Click Multi-Industry Floor-Plan Demos')}</strong>
          <div class="card-actions">
            ${DEMO_FLOOR_PLAN_FIXTURES.map(fx => `
              <button type="button" class="btn-secondary" data-demo-fixture="${esc(fx.id)}">
                ${esc(lang === 'ar' ? fx.labelAr : fx.labelEn)}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="card">
          <div class="studio-grid">
            <label>${esc(lang === 'ar' ? 'نوع المنشأة' : 'Venue Domain')}
              <select id="impVenueTypeSel">
                ${VENUE_TYPES.map(vt => `<option value="${vt}">${vt}</option>`).join('')}
              </select>
            </label>
            <label>${esc(lang === 'ar' ? 'عرض القاعة بالمتر (معايرة)' : 'Calibrated Hall Width (m)')}
              <input type="number" id="impWidthMeters" placeholder="e.g. 96" min="10" step="1" />
            </label>
          </div>
          <label class="btn-primary" style="text-align:center;cursor:pointer;margin-top:6px">
            ⬆ ${esc(lang === 'ar' ? 'اختر ملف مخطط أو مجسم (SVG, PDF, GeoJSON, JSON, DXF, PNG, JPG, GLB)' : 'Upload Floor Plan or 3D GLB (SVG, PDF, GeoJSON, JSON, DXF, PNG, JPG, GLB)')}
            <input type="file" id="impFileInput" accept=".svg,.pdf,.geojson,.json,.dxf,.png,.jpg,.jpeg,.glb,.gltf" hidden />
          </label>
        </div>

        ${preview ? `
          <div class="card">
            <div class="route-header">
              <strong>${esc(preview.dataset.venue.nameEn)} (${esc(preview.format.toUpperCase())})</strong>
              <span class="conf-badge ${preview.uncertainCount === 0 ? 'conf-high' : 'conf-warn'}">
                ${preview.uncertainCount === 0 ? '✓ Verified' : `${preview.uncertainCount} Need Review`}
              </span>
            </div>
            <p class="card-sub">
              Units: <strong>${preview.dataset.booths.length}</strong> ·
              Facilities: <strong>${preview.dataset.facilities.length}</strong> ·
              Walls: <strong>${preview.dataset.venue.walls.length}</strong> ·
              Nav Nodes: <strong>${preview.dataset.navgraph.nodes.length}</strong> ·
              Scale: <strong>${preview.scaleCalibrated ? 'Calibrated' : 'Uncalibrated (1:1 units)'}</strong>
            </p>
            <div style="max-height:130px;overflow-y:auto;display:flex;flex-direction:column;gap:4px">
              ${preview.detections.slice(0, 18).map(d => `
                <div style="display:flex;justify-content:space-between;font-size:11px;padding:3px 6px;background:var(--surface);border-radius:6px">
                  <span>${esc(d.category)} · <strong>${esc(d.label || d.id)}</strong></span>
                  <span class="conf-badge ${d.validationStatus === 'verified' ? 'conf-high' : 'conf-warn'}">${Math.round(d.confidence * 100)}%</span>
                </div>
              `).join('')}
            </div>
            <div class="card-actions">
              <button type="button" class="btn-primary" id="impLoadInStudioBtn">🛠️ ${esc(lang === 'ar' ? 'فتح في استوديو الخرائط للمراجعة' : 'Open in Map Studio for Review')}</button>
              <button type="button" class="btn-secondary" id="impMergeFloorBtn">+ ${esc(lang === 'ar' ? 'دمج كطابق F2 في المنشأة الحالية' : 'Merge as Floor F2')}</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    dlg.querySelector('[data-close-dlg]')?.addEventListener('click', () => dlg.close());

    dlg.querySelectorAll('[data-demo-fixture]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const fx = DEMO_FLOOR_PLAN_FIXTURES.find(item => item.id === btn.dataset.demoFixture);
        if (!fx) return;
        try {
          let text = BUNDLED_FIXTURES[fx.id] || '';
          if (!text) {
            const resp = await fetch(fx.path);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            text = await resp.text();
          }
          if (!text) throw new Error('Demo fixture unavailable');
          this.lastImportPreview = await FloorPlanIngestionPipeline.ingest({
            fileName: fx.fileName,
            content: text,
            venueType: fx.venueType,
          });
          this.openImporterDialog();
        } catch (err) {
          this.showToast(`Import failed: ${err.message}`);
        }
      });
    });

    dlg.querySelector('#impFileInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const ext = file.name.split('.').pop().toLowerCase();
      const venueType = dlg.querySelector('#impVenueTypeSel')?.value || 'exhibition';
      const calibratedWidthMeters = Number(dlg.querySelector('#impWidthMeters')?.value) || null;
      const originVenueGen = this._venueSwitchGen;
      const originVenueId = this.data?.venue?.id;
      const originFloorId = this.state.activeFloor || 'F1';
      const originHall = { ...(this.data?.venue?.hall || { width: 120, depth: 80 }) };
      try {
        let content;
        if (['png', 'jpg', 'jpeg'].includes(ext)) {
          content = await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(r.result);
            r.onerror = rej;
            r.readAsDataURL(file);
          });
        } else if (ext === 'glb' || ext === 'pdf') {
          content = await file.arrayBuffer();
        } else {
          content = await file.text();
        }
        const ingested = await FloorPlanIngestionPipeline.ingest({
          fileName: file.name,
          content,
          byteLength: file.size,
          venueType,
          calibratedWidthMeters,
        });
        if (ingested.isAssetOnly) {
          if (ext === 'glb' && this.map3d?.assets?.parseGLTFBuffer && this.map3d?.attachImportedGLB) {
            const glbScene = await this.map3d.assets.parseGLTFBuffer(content, './', { trackResources: false });
            if (glbScene) {
              if (originVenueGen !== this._venueSwitchGen || this.data?.venue?.id !== originVenueId) {
                this.map3d._disposeImportedGLBSpec?.({ scene: glbScene });
                return;
              }
              const cx = (originHall.width || 120) * 0.5;
              const cy = (originHall.depth || 80) * 0.5;
              const assetId = ingested.assetId || file.name.replace(/\.glb$/i, '');
              this.map3d.attachImportedGLB({
                id: assetId,
                scene: glbScene,
                floorId: originFloorId,
                x: cx,
                y: cy,
              });
              this.state.setView('3d');
              this.map3d.flyTo(cx, cy, 24);
              dlg.close();
              this.showToast(`Attached 3D GLB Asset: ${ingested.fileName}`);
              return;
            }
          }
          this.showToast(`Validated 3D Asset: ${ingested.fileName}`);
          return;
        }
        this.lastImportPreview = ingested;
        this.openImporterDialog();
      } catch (err) {
        this.showToast(err.message);
      }
    });

    dlg.querySelector('#impLoadInStudioBtn')?.addEventListener('click', () => {
      if (!this.lastImportPreview?.dataset || !this.studio) return;
      this.studio.importJSON(this.lastImportPreview.dataset);
      this.studioValidation = this.studio.validate();
      dlg.close();
      this.state.studioMode = true;
      this.state.panelMode = 'studio';
      this.map2d.fitAll(false);
      this.map3d?.fitAll(false);
      this.renderPanel();
    });

    dlg.querySelector('#impMergeFloorBtn')?.addEventListener('click', () => {
      if (!this.lastImportPreview?.dataset || !this.studio) return;
      try {
        const merged = FloorPlanIngestionPipeline.mergeFloorIntoVenue(this.data, this.lastImportPreview.dataset, 'F2');
        this.studio.importJSON(merged);
        this.studioValidation = this.studio.validate();
        dlg.close();
        this.state.setFloor('F2');
        this.state.studioMode = true;
        this.state.panelMode = 'studio';
        this.renderPanel();
      } catch (err) {
        this.showToast(err.message);
      }
    });

    if (!dlg.open) dlg.showModal();
  }

  // -------------------------------------------------------------------------
  // SHARED CARD ACTIONS, LEGEND & UNIVERSAL QR / SHARE DIALOGS
  // -------------------------------------------------------------------------
  bindCardActions() {
    this.els.panelBody.querySelectorAll('[data-route-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = this.state.resolveTarget(btn.dataset.routeId);
        if (target) this.startRouteTo(target);
      });
    });
    this.els.panelBody.querySelectorAll('[data-visit-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.visitToggle;
        if (this.state.visitList.includes(id)) this.state.removeFromVisit(id);
        else this.state.addToVisit(id);
      });
    });
    this.els.panelBody.querySelectorAll('[data-fav-toggle]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.toggleFavorite(btn.dataset.favToggle);
      });
    });
    this.els.panelBody.querySelectorAll('[data-focus-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = this.state.resolveTarget(btn.dataset.focusId);
        if (target) this.selectTarget(target, true);
      });
    });
    this.els.panelBody.querySelectorAll('[data-loc-qr]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.locQr;
        const target = this.state.resolveTarget(id);
        const shareUrl = target
          ? this.state.buildShareableURL({ entityTarget: target })
          : this.state.buildShareableURL();
        this.openQRDialog(
          this.els.locationQrDialog || this.els.routeQrDialog,
          `${t(this.state.lang, 'locationQRTitle')} (${target?.item?.code || id})`,
          t(this.state.lang, 'locationQRDesc'),
          shareUrl,
          target
        );
      });
    });
  }

  renderLegend() {
    const lang = this.state.lang;
    const dom = this.domainCopy();
    const { gates = [], sections = [], zones = [] } = this.data.venue;

    this.els.legendPanel.innerHTML = `
      <div>
        <h4>${esc(t(lang, 'legendGates'))}</h4>
        <div class="legend-list">
          ${gates.map(g => `
            <button type="button" class="legend-item" data-leg-id="${esc(g.id)}">
              <span class="legend-left"><span class="swatch" style="background:${g.emergency ? '#d9534f' : 'var(--go)'}"></span>${esc(lang === 'ar' ? g.nameAr : g.nameEn)}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div>
        <h4>${esc(dom.sections)}</h4>
        <div class="legend-list">
          ${sections.map(s => `
            <button type="button" class="legend-item" data-leg-sec="${esc(s.id)}">
              <span class="legend-left"><span class="swatch" style="background:${sanitizeColor(s.color, '#1565d8')}"></span>${esc(lang === 'ar' ? s.nameAr : s.nameEn)}</span>
              <span style="color:var(--ink-2);font-size:11px">${esc(dom.unitCount ? dom.unitCount(s.count) : t(lang, 'boothCount', s.count))}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div class="legend-item" style="cursor:default">
        <span class="legend-left"><span class="swatch-aisle"></span>${esc(t(lang, 'legendAisles'))}</span>
      </div>

      ${zones.length > 0 ? `
      <div>
        <h4>${esc(t(lang, 'legendZones'))}</h4>
        <div class="legend-list">
          ${zones.slice(0, 12).map(z => `
            <button type="button" class="legend-item" data-leg-id="${esc(z.id)}">
              <span class="legend-left"><span class="swatch" style="background:${sanitizeColor(z.color, '#1565d8')}"></span>${esc(lang === 'ar' ? z.nameAr : z.nameEn)}</span>
            </button>
          `).join('')}
        </div>
      </div>` : ''}
    `;

    this.els.legendPanel.querySelectorAll('[data-leg-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = this.state.resolveTarget(btn.dataset.legId);
        if (target) this.selectTarget(target, true);
      });
    });
    this.els.legendPanel.querySelectorAll('[data-leg-sec]').forEach(btn => {
      btn.addEventListener('click', () => {
        const sec = this.data.venue.sections.find(s => s.id === btn.dataset.legSec);
        if (sec) {
          this.state.setFloor(sec.floorId || 'F1');
          this.map2d.flyTo(sec.center[0], sec.center[1], 54);
          this.map3d?.flyTo(sec.center[0], sec.center[1], 42);
        }
      });
    });
  }

  openFacilitiesDialog() {
    const lang = this.state.lang;
    const groups = new Map();
    for (const f of this.data.facilities) {
      if (!groups.has(f.type)) groups.set(f.type, []);
      groups.get(f.type).push(f);
    }

    this.els.facilitiesDialog.innerHTML = `
      <div class="modal-head">
        <h3>${esc(t(lang, 'facilitiesList'))} (${this.data.facilities.length})</h3>
        <button type="button" class="pill-btn" data-close-dlg>${esc(t(lang, 'close'))}</button>
      </div>
      <div class="modal-body">
        ${[...groups.entries()].map(([type, list]) => `
          <div>
            <h4 class="sec-heading">${esc(t(lang, `filters.${type}`))} (${list.length})</h4>
            <div style="display:flex;flex-direction:column;gap:7px">
              ${list.map(f => `
                <div class="visit-stop">
                  <div>
                    <div style="font-size:13px;font-weight:700">${esc(lang === 'ar' ? f.nameAr : f.nameEn)} <small style="color:var(--ink-2)">(${esc(f.floorId || 'F1')})</small></div>
                    ${(lang === 'ar' ? f.noteAr : f.noteEn) ? `<div style="font-size:11px;color:var(--ink-2)">${esc(lang === 'ar' ? f.noteAr : f.noteEn)}</div>` : ''}
                  </div>
                  <button type="button" class="btn-secondary" data-dlg-show="${esc(f.id)}">${esc(t(lang, 'routeToHere'))}</button>
                </div>
              `).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    `;

    this.els.facilitiesDialog.querySelector('[data-close-dlg]').addEventListener('click', () => this.els.facilitiesDialog.close());
    this.els.facilitiesDialog.querySelectorAll('[data-dlg-show]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = this.state.resolveTarget(btn.dataset.dlgShow);
        this.els.facilitiesDialog.close();
        if (target) this.selectTarget(target, true);
      });
    });
    this.els.facilitiesDialog.showModal();
  }

  /**
   * Phase 4 Universal Share & QR Modal:
   * Supports Native Web Share API, WhatsApp, Copy Link, Download PNG, Download SVG,
   * Print-Ready QR Card, and "You Are Here" QR Checkpoint generation!
   * Finding #52: Gracefully catches QR byte-capacity overflow (>858 bytes) without breaking
   * link sharing or truncating the URL!
   */
  openQRDialog(dialogEl, title, desc, targetUrl, entityTarget = null, isCheckpoint = false) {
    if (!dialogEl) return;
    const lang = this.state.lang;
    const activeUrl = isCheckpoint && entityTarget
      ? this.state.buildShareableURL({ checkpointId: entityTarget.id })
      : (targetUrl || this.state.buildShareableURL());

    let qrSvg = '';
    let qrCapacityError = '';
    try {
      qrSvg = generateQRSvg(activeUrl, 196);
    } catch {
      qrCapacityError = t(lang, 'qrCapacityExceeded');
    }

    const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${title} — ${activeUrl}`)}`;
    const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    dialogEl.innerHTML = `
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="pill-btn" data-close-dlg>${esc(t(lang, 'close'))}</button>
      </div>
      <div class="modal-body qr-modal-box">
        ${qrCapacityError
          ? `<div class="unreachable-box" role="alert" data-qr-capacity-error>${esc(qrCapacityError)}</div>`
          : qrSvg}
        <p class="hint-text">${esc(desc)}</p>

        ${entityTarget ? `
          <label class="check-row" style="justify-content:center">
            <input type="checkbox" id="qrCheckpointChk" ${isCheckpoint ? 'checked' : ''} />
            <span>📍 ${esc(t(lang, 'qrCheckpointToggle'))}</span>
          </label>
        ` : ''}

        <div class="share-grid">
          <button type="button" class="btn-primary" data-copy-link>🔗 ${esc(t(lang, 'copyLink'))}</button>
          ${canNativeShare
            ? `<button type="button" class="btn-secondary" data-native-share>📤 ${esc(t(lang, 'nativeShare'))}</button>`
            : `<a class="btn-secondary" href="${esc(whatsappHref)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;text-align:center">💬 ${esc(t(lang, 'whatsappShare'))}</a>`}
          ${canNativeShare ? `<a class="btn-secondary" href="${esc(whatsappHref)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;text-align:center">💬 ${esc(t(lang, 'whatsappShare'))}</a>` : ''}
          ${!qrCapacityError ? `
            <button type="button" class="btn-secondary" data-dl-png>🖼 ${esc(t(lang, 'downloadPng'))}</button>
            <button type="button" class="btn-secondary" data-dl-svg>⬇ ${esc(t(lang, 'downloadSvg'))}</button>
            <button type="button" class="btn-secondary" data-print-qr>🖨️ ${esc(t(lang, 'printQrCard'))}</button>
          ` : ''}
        </div>
      </div>
    `;

    this.state.emit('qr.generated', {
      url: activeUrl,
      entityId: entityTarget?.id || null,
      isCheckpoint,
      qrRendered: !qrCapacityError,
    });

    dialogEl.querySelector('[data-close-dlg]')?.addEventListener('click', () => dialogEl.close());
    dialogEl.querySelector('[data-copy-link]')?.addEventListener('click', () => this.copyLink(activeUrl));

    dialogEl.querySelector('#qrCheckpointChk')?.addEventListener('change', (e) => {
      this.openQRDialog(dialogEl, title, desc, targetUrl, entityTarget, e.target.checked);
    });

    dialogEl.querySelector('[data-native-share]')?.addEventListener('click', () => {
      navigator.share?.({ title, text: desc, url: activeUrl }).catch(() => {});
    });

    dialogEl.querySelector('[data-dl-svg]')?.addEventListener('click', () => {
      if (!qrSvg) return;
      const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = `nazzem-qr-${entityTarget?.item?.code || 'share'}.svg`;
      a.click();
      URL.revokeObjectURL(u);
    });

    dialogEl.querySelector('[data-dl-png]')?.addEventListener('click', async () => {
      try {
        const pngDataUrl = await generateQRPngDataUrl(activeUrl, 512);
        const a = document.createElement('a');
        a.href = pngDataUrl;
        a.download = `nazzem-qr-${entityTarget?.item?.code || 'share'}.png`;
        a.click();
      } catch (err) {
        this.showToast(err.message);
      }
    });

    dialogEl.querySelector('[data-print-qr]')?.addEventListener('click', () => {
      const cardHtml = generatePrintableQRCardHtml({
        title: entityTarget ? this.state.getTargetName(entityTarget) : title,
        subtitle: this.data.venue.nameEn,
        code: entityTarget?.item?.code || '',
        url: activeUrl,
        isCheckpoint,
        lang,
      });
      const blob = new Blob([cardHtml], { type: 'text/html;charset=utf-8' });
      const u = URL.createObjectURL(blob);
      const win = window.open(u, '_blank', 'noopener');
      if (!win) {
        const a = document.createElement('a');
        a.href = u;
        a.download = `nazzem-qr-card-${entityTarget?.item?.code || 'route'}.html`;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(u), 5000);
    });

    if (!dialogEl.open) dialogEl.showModal();
  }

  async copyLink(url) {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    this.showToast(t(this.state.lang, 'linkCopied'));
  }

  destroy() {
    this._cancelPendingUiRoute();
    clearTimeout(this.kioskTimer);
    clearTimeout(this.toastTimer);
    for (const { type, fn, options } of this.windowListeners) {
      window.removeEventListener(type, fn, options);
    }
    this.windowListeners = [];
  }
}
