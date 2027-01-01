/**
 * NazzemSpatialEngine (FairMapEngine v3.0) — Production Indoor Mapping, Wayfinding & Digital Twin SDK (Phase 13)
 *
 * Supports standalone web deployment, JavaScript/TypeScript SDK integration, and origin-checked
 * iframe postMessage embedding within Laravel / Nazzem (`naz-front` / `naz-api`) host applications.
 */
import { AppState } from './state.js';
import { VenueLoader } from './data/VenueLoader.js';
import { AnalyticsInterface } from './core/AnalyticsInterface.js';
import { PerformanceOverlay } from './core/PerformanceOverlay.js';
import { DiscoveryEngine } from './search/DiscoveryEngine.js';
import { WayfindingEngine } from './navigation/WayfindingEngine.js';
import { Map2DEngine } from './engine2d/Map2DEngine.js';
import { Map3DEngine } from './engine3d/Map3DEngine.js';
import { MapStudio } from './studio/MapStudio.js';
import { SpatialAssistant } from './ai/SpatialAssistant.js';
import { VoiceController } from './ai/VoiceController.js';
import { FloorPlanIngestionPipeline } from './ingestion/FloorPlanIngestionPipeline.js';
import {
  PositioningProviderRegistry,
  DigitalTwinTelemetryHub,
  ARWayfindingBridge,
} from './extensions/SpatialExtensions.js';
import { UIController } from './ui/UIController.js';
import { generateQRSvg, generateQRPngDataUrl } from './qr.js';

export class FairMapEngine {
  static async create(options = {}) {
    const instance = new FairMapEngine(options);
    await instance.initialize(options);
    return instance;
  }

  static async initialize(options = {}) {
    return FairMapEngine.create(options);
  }

  constructor(options = {}) {
    this.options = options;
    this.analytics = new AnalyticsInterface(options.onAnalytics);
    this.state = new AppState();
    this.data = null;
    this.map2d = null;
    this.map3d = null;
    this.webglAvailable = true;
    this.router = null;
    this.searchEngine = null;
    this.studio = null;
    this.assistant = null;
    this.voice = null;
    this.ui = null;
    this.perfOverlay = null;

    // Phase 12 Hardware & Digital Twin Extension Registries
    this.extensions = {
      positioning: new PositioningProviderRegistry(),
      digitalTwin: new DigitalTwinTelemetryHub(),
      ar: ARWayfindingBridge,
    };

    this._onPopState = null;
    this._onHostMessage = null;
    this._initialized = false;
  }

  async init() {
    return this.initialize(this.options);
  }

  async initialize(options = this.options) {
    if (this._initialized) return this;
    this.options = { ...this.options, ...options };

    const { data, warnings } = await VenueLoader.load(this.options);
    this.data = data;
    this.state.initFromURL(data, [...warnings]);

    this.searchEngine = new DiscoveryEngine(data, {
      booksEndpoint: this.options.booksEndpoint ?? '/api/books',
    });
    this.router = new WayfindingEngine(data);
    this.voice = new VoiceController({ lang: this.state.lang });

    const callbacks = {
      onSelect: (target, ev) => this.ui?.selectTarget(target, true, ev),
      onMapPointPick: (x, y, ev) => this.ui?.handleMapPointPick(x, y, ev),
      onStudioDrag: (phase, target, pos) => this.ui?.handleStudioDrag(phase, target, pos),
      onTourUpdate: (tourState) => {
        this.ui?.renderTourBar(tourState);
        if (tourState && !tourState.active && tourState.progressPct >= 99) {
          this.state.emit('navigation.completed', { mode: 'guided-tour' });
        }
      },
    };

    this.map2d = new Map2DEngine(
      document.getElementById('map2d'),
      document.getElementById('scaleBar'),
      this.state,
      data,
      callbacks
    );

    // Phase 14 Automatic 2D Graceful Fallback when WebGL is unavailable or disabled
    const forceNoWebGL = new URLSearchParams(window.location.search).get('nowebgl') === '1' || this.options.force2DFallback;
    try {
      if (forceNoWebGL) throw new Error('WEBGL_DISABLED_BY_FLAG');
      this.map3d = new Map3DEngine(
        document.getElementById('glCanvas'),
        document.getElementById('labelLayer'),
        document.getElementById('compassBtn'),
        this.state,
        data,
        callbacks
      );
      this.webglAvailable = true;
    } catch (err) {
      this.map3d = null;
      this.webglAvailable = false;
      this.state.warnings = [...(this.state.warnings || []), { code: 'WEBGL_FALLBACK_2D', message: err.message }];
      this.state.setView('2d');
      const btn3d = document.getElementById('btn3d');
      if (btn3d) {
        btn3d.disabled = true;
        btn3d.style.opacity = '0.45';
      }
    }

    if (this.map3d) {
      this.perfOverlay = new PerformanceOverlay(
        document.getElementById('map'),
        () => this.map3d.getTelemetry()
      );
    }

    this.studio = new MapStudio({
      state: this.state,
      getData: () => this.data,
      applyDataChange: (nextData, selectId = null) => this.applyLiveVenueUpdate(nextData, selectId),
      publishEndpoint: this.options.publishEndpoint || '/api/studio/publish',
      getAdminToken: () => this.options.adminToken || null,
    });

    this.assistant = new SpatialAssistant({
      state: this.state,
      searchEngine: this.searchEngine,
      router: this.router,
      serverEndpoint: this.options.aiEndpoint ?? '/api/ai/guide',
      actions: {
        selectTarget: (target, focus) => this.ui?.selectTarget(target, focus),
        startRouteTo: (target) => this.ui?.startRouteTo(target),
        flyTo: (x, y, dist) => this.ui?.activeMap().flyTo(x, y, dist),
        startGuidedTour: (route) => {
          this.map3d?.cameraCtrl.startTour(route, 1.0);
          this.state.emit('navigation.started', { mode: 'guided-tour', distance: route?.distance || 0 });
        },
        openShareRouteModal: (url) => {
          this.ui?.openQRDialog(this.ui.els.routeQrDialog, 'Share Route', '', url);
        },
        openEntityQrModal: (target, url) => {
          this.ui?.openQRDialog(this.ui.els.locationQrDialog || this.ui.els.routeQrDialog, target.item?.code || target.id, '', url, target);
        },
      },
    });

    this.ui = new UIController({
      state: this.state,
      data: this.data,
      searchEngine: this.searchEngine,
      router: this.router,
      map2d: this.map2d,
      map3d: this.map3d,
      studio: this.studio,
      assistant: this.assistant,
      voice: this.voice,
      perfOverlay: this.perfOverlay,
      analytics: this.analytics,
      onSwitchVenue: (venueId) => this.switchVenue(venueId),
    });

    // Live Hardware Positioning provider hook -> updates origin when real BLE/UWB/Wi-Fi provider emits a fix
    this.extensions.positioning.addEventListener('positionfix', ({ detail }) => {
      const target = this.state.createCustomPointTarget(detail.x, detail.y, detail.floorId);
      this.state.setUserLocation(target, detail.source);
    });

    this.bindBrowserHistoryNavigation();
    this.bindIframeBridge();
    this.restoreInitialDeepLinks();

    this._initialized = true;
    const readyPayload = {
      venueId: this.state.venueId,
      venueType: data.venue.venueType,
      entities: data.booths.length + data.facilities.length,
      view: this.state.view,
      webglAvailable: this.webglAvailable,
    };
    this.state.emit('map.ready', readyPayload);
    this.analytics.track('engine_ready', readyPayload);
    return this;
  }

  bindBrowserHistoryNavigation() {
    this._onPopState = () => {
      if (!this.data) return;
      this.state.applyURLParameters(window.location.search, { isPopState: true });
      this.restoreInitialDeepLinks({ fromPopState: true });
      this.ui?.renderStaticChrome();
      this.ui?.renderFloorSwitcher();
      this.ui?.renderPanel();
    };
    window.addEventListener('popstate', this._onPopState);
  }

  /**
   * Secure Origin-Checked postMessage Bridge for Nazzem / Laravel Iframe Integration.
   */
  bindIframeBridge() {
    const allowedOrigins = Array.isArray(this.options.allowedParentOrigins)
      ? new Set(this.options.allowedParentOrigins)
      : new Set([window.location.origin]);

    this._onHostMessage = async (event) => {
      if (!allowedOrigins.has(event.origin) && !allowedOrigins.has('*')) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || msg.namespace !== 'nazzem-spatial-sdk') return;

      const reply = (payload) => {
        event.source?.postMessage?.({
          namespace: 'nazzem-spatial-sdk',
          requestId: msg.requestId || null,
          ...payload,
        }, event.origin === 'null' ? '*' : event.origin);
      };

      try {
        switch (msg.action) {
          case 'switchVenue':
            await this.switchVenue(msg.payload?.venueId);
            reply({ ok: true });
            break;
          case 'switchFloor':
            this.switchFloor(msg.payload?.floorId);
            reply({ ok: true });
            break;
          case 'selectEntity': {
            const res = this.selectEntity(msg.payload?.entityId, msg.payload?.focus !== false);
            reply({ ok: Boolean(res), entityId: res?.id || null });
            break;
          }
          case 'calculateRoute': {
            const r = this.calculateRoute(msg.payload?.fromId, msg.payload?.toId, msg.payload?.options);
            reply({ ok: Boolean(r), distance: r?.distance || null, minutes: r?.minutes || null });
            break;
          }
          case 'clearRoute':
            this.clearRoute();
            reply({ ok: true });
            break;
          default:
            reply({ ok: false, error: 'UNKNOWN_SDK_ACTION' });
        }
      } catch (err) {
        reply({ ok: false, error: err.message });
      }
    };
    window.addEventListener('message', this._onHostMessage);
  }

  restoreInitialDeepLinks({ fromPopState = false } = {}) {
    // 1. Apply optional camera viewport anchor (`?cam=x,y,span`)
    if (this.state._initialCam) {
      this.map2d.applyViewportState(this.state._initialCam, false);
      this.map3d?.applyViewportState(this.state._initialCam, false);
    }

    // 2. Explicit origin -> destination route deep link (`?from=...&to=...`)
    if (this.state.routeFromId && this.state.routeToId) {
      const fromT = this.state.resolveTarget(this.state.routeFromId);
      const toT = this.state.resolveTarget(this.state.routeToId);
      if (fromT && toT) {
        if (toT.item?.floorId) this.state.setFloor(toT.item.floorId);
        this.state.setUserLocation(fromT, 'manual');
        this.state.setSelected(toT, false);
        this.state.panelMode = 'route';
        this.ui.computeAndSetSingleRoute(fromT, toT, { pushHistory: false });
        return;
      }
      // Graceful handling of deleted/invalid route endpoint in shared URL
      this.state.lastRouteError = 'UNREACHABLE_DESTINATION';
      this.state.panelMode = 'route';
      this.state.setRoute(null);
      return;
    }

    // 3. Multi-stop itinerary deep link (`?stops=A-26,C-43` or `?visit=...`)
    const params = new URLSearchParams(window.location.search);
    if ((params.has('visit') || params.has('stops')) && this.state.visitList.length > 0) {
      const startT = this.state.resolveTarget(this.state.visitStartId) || this.state.getDefaultOriginTarget();
      const stopsT = this.state.visitList.map(id => this.state.resolveTarget(id)).filter(Boolean);
      if (startT && stopsT.length > 0) {
        const multiRoute = this.router.computeMultiStopRoute(startT, stopsT, this.state.visitRoundTrip, this.state.lang, this.ui.routeOptions());
        if (multiRoute) {
          this.state.panelMode = 'route';
          this.state.setRoute(multiRoute);
          return;
        }
      }
      this.state.panelMode = 'visit';
      this.ui.renderPanel();
      return;
    }

    // 4. Direct semantic entity deep link (`?booth=`, `?room=`, `?facility=`, `?entrance=`, `?exit=`, `?poi=`)
    if (this.state._initialEntityParam) {
      const target = this.state.resolveTarget(this.state._initialEntityParam);
      if (target) {
        this.ui.selectTarget(target, !this.state._initialCam);
        return;
      }
      this.ui.showToast(this.state.lang === 'ar'
        ? `الموقع المطلوب (${this.state._initialEntityParam}) غير موجود في هذه المنشأة.`
        : `Requested destination (${this.state._initialEntityParam}) was not found in this venue.`);
      return;
    }

    // 5. QR Checkpoint anchor (`?checkpoint=gate-2`)
    if (this.state.checkpointId) {
      const cp = this.state.resolveTarget(this.state.checkpointId);
      if (cp) {
        if (cp.item?.floorId) this.state.setFloor(cp.item.floorId);
        const [x, y] = this.state.getTargetCoords(cp);
        this.map2d.flyTo(x, y, 34);
        this.map3d?.flyTo(x, y, 28);
        if (!fromPopState) {
          this.ui.showToast(`${this.state.lang === 'ar' ? 'تم تأكيد موقعك عند' : 'Confirmed location at'}: ${this.state.getTargetName(cp)}`);
        }
      }
    }

    // 6. Search query deep link (`?q=...`)
    if (this.state.query) {
      this.ui.els.q.value = this.state.query;
      this.ui.els.clearSearchBtn.hidden = false;
      this.ui.runSearch(this.state.query, true);
    }
  }

  applyLiveVenueUpdate(nextData, selectId = null) {
    this.data = nextData;
    this.state.data = nextData;
    this.state.closedEdges = new Set(
      (nextData.navgraph?.edges || []).filter(e => e.closed).map(e => e.id)
    );

    if (this.state.userLocation) {
      const nextLoc = this.state.userLocation.kind === 'point'
        ? this.state.userLocation
        : (this.state.resolveTarget(this.state.userLocation.id) || this.state.getDefaultOriginTarget());
      this.state.userLocation = nextLoc;
    } else {
      this.state.userLocation = this.state.getDefaultOriginTarget();
    }

    const desiredSelId = selectId ?? this.state.selected?.id ?? null;
    this.state.selected = desiredSelId ? this.state.resolveTarget(desiredSelId) : null;

    this.searchEngine.setData(nextData);
    this.router.setData(nextData);
    this.map2d.rebuildScene(nextData);
    this.map3d?.rebuildScene(nextData);

    if (selectId && this.state.selected) {
      this.state.setSelected(this.state.selected, false);
    }

    if (this.state.route) {
      if (this.state.route.isMultiStop) {
        const startT = this.state.resolveTarget(this.state.visitStartId) || this.state.getDefaultOriginTarget();
        const stopsT = this.state.visitList.map(id => this.state.resolveTarget(id));
        const allValid = Boolean(startT) && stopsT.length > 0 && stopsT.every(Boolean);
        const nextMulti = allValid
          ? this.router.computeMultiStopRoute(startT, stopsT, this.state.visitRoundTrip, this.state.lang, this.ui.routeOptions())
          : null;
        this.state.setRoute(nextMulti);
      } else {
        const f = this.state.resolveTarget(this.state.routeFromId);
        const dest = this.state.resolveTarget(this.state.routeToId);
        if (f && dest) {
          this.ui.computeAndSetSingleRoute(f, dest, { pushHistory: false });
        } else {
          this.state.setRoute(null);
        }
      }
    }

    this.ui.setData(nextData);
    if (this.studio.showNavGraph) this.ui.syncStudio2DOverlay();
  }

  // =========================================================================
  // PHASE 13 PUBLIC SDK INTERFACE (v3 + 100% v2 Backwards-Compatible Aliases)
  // =========================================================================
  async loadVenue(venuePayloadOrOptions) {
    const opts = typeof venuePayloadOrOptions === 'string'
      ? { venueId: venuePayloadOrOptions }
      : ((venuePayloadOrOptions?.venue || venuePayloadOrOptions?.booths)
          ? { venueData: venuePayloadOrOptions }
          : venuePayloadOrOptions);
    const { data } = await VenueLoader.load(opts);
    if (opts?.venueId) this.state.venueId = opts.venueId;
    else if (data?.venue?.id) this.state.venueId = data.venue.id;

    this.state.setRoute(null);
    this.state.setSelected(null, false);
    this.state.activeFloor = data.venue.floors?.[0]?.id || 'F1';
    this.state.userLocation = null;
    this.studio?.resetHistory();
    this.applyLiveVenueUpdate(data);
    this.map2d.fitAll(false);
    this.map3d?.fitAll(false);
    this.state.syncURL({ push: true });
    this.state.emit('map.ready', { venueId: this.state.venueId, venueType: data.venue.venueType });
    return data;
  }

  async switchVenue(venueId) {
    return this.loadVenue({ venueId });
  }

  switchFloor(floorId) {
    this.state.setFloor(floorId);
    return this.state.activeFloor;
  }

  selectEntity(entityIdOrCode, focusCamera = true) {
    const target = this.state.resolveTarget(entityIdOrCode);
    if (target) this.ui.selectTarget(target, focusCamera);
    return target;
  }

  // v2 alias
  selectBooth(codeOrId, focusCamera = true) {
    return this.selectEntity(codeOrId, focusCamera);
  }

  focusEntity(entityIdOrCode, distance = 28) {
    const target = this.state.resolveTarget(entityIdOrCode);
    if (!target) return null;
    if (target.item?.floorId && target.item.floorId !== this.state.activeFloor) {
      this.state.setFloor(target.item.floorId);
    }
    const [x, y] = this.state.getTargetCoords(target);
    this.map2d.flyTo(x, y, distance + 10);
    this.map3d?.flyTo(x, y, distance);
    return target;
  }

  calculateRoute(fromId, toId, options = {}) {
    if (options.accessibleOnly !== undefined) this.state.accessibleOnly = Boolean(options.accessibleOnly);
    if (options.walkingSpeedMpm !== undefined) this.state.walkingSpeedMpm = Number(options.walkingSpeedMpm) || 75;
    const fromT = fromId ? this.state.resolveTarget(fromId) : (this.state.userLocation || this.state.getDefaultOriginTarget());
    const toT = this.state.resolveTarget(toId);
    if (!fromT || !toT) {
      this.state.emit('route.failed', { fromId, toId, reason: 'ENDPOINT_NOT_FOUND' });
      return null;
    }
    this.state.setUserLocation(fromT, 'manual');
    this.state.setSelected(toT, false);
    this.state.panelMode = 'route';
    return this.ui.computeAndSetSingleRoute(fromT, toT, { pushHistory: true });
  }

  // v2 alias
  navigate(fromId, toId, options = {}) {
    return this.calculateRoute(fromId, toId, options);
  }

  startNavigation({ guidedTour = false, speakDirections = false } = {}) {
    const route = this.state.route;
    if (!route) return false;
    if (guidedTour && this.map3d) {
      this.state.setView('3d');
      this.map3d.cameraCtrl.startTour(route, 1.0);
    }
    if (speakDirections && this.voice) {
      this.voice.speakRoutePreview(route);
    }
    this.state.emit('navigation.started', {
      distance: route.distance,
      minutes: route.minutes,
      guidedTour,
      speakDirections,
    });
    return true;
  }

  setOrigin(originIdOrCoords, floorId = 'F1') {
    let target = null;
    if (typeof originIdOrCoords === 'string') {
      target = this.state.resolveTarget(originIdOrCoords);
    } else if (Array.isArray(originIdOrCoords) && originIdOrCoords.length >= 2) {
      target = this.state.createCustomPointTarget(Number(originIdOrCoords[0]), Number(originIdOrCoords[1]), floorId);
    }
    if (!target) return null;
    this.state.setUserLocation(target, 'manual');
    return target;
  }

  clearRoute() {
    this.voice?.stop();
    this.state.setRoute(null);
  }

  generateShareLink(overrides = {}) {
    if (overrides.entityId) {
      const entityTarget = this.state.resolveTarget(overrides.entityId);
      return this.state.buildShareableURL({ ...overrides, entityTarget });
    }
    return this.state.buildShareableURL(overrides);
  }

  async generateQRCode(urlOrOverrides = {}, { format = 'svg', size = 220 } = {}) {
    const url = typeof urlOrOverrides === 'string'
      ? urlOrOverrides
      : this.generateShareLink(urlOrOverrides);
    const output = format === 'png'
      ? await generateQRPngDataUrl(url, size)
      : generateQRSvg(url, size);
    this.state.emit('qr.generated', { url, format });
    return { url, format, data: output };
  }

  updateEntity(entityId, patch = {}) {
    const target = this.state.resolveTarget(entityId);
    if (!target) return false;
    if (target.kind === 'booth') return this.studio.updateBooth(target.id, patch);
    if (target.kind === 'facility') return this.studio.updateFacility(target.id, patch);
    return false;
  }

  updateVenue(venuePatch = {}) {
    return this.studio.calibrateVenue(venuePatch);
  }

  async ingestFloorPlan(input) {
    return FloorPlanIngestionPipeline.ingest(input);
  }

  setView(view) {
    if (view === '3d' && !this.map3d) return;
    this.ui ? this.ui.switchViewSynchronized(view) : this.state.setView(view);
  }
  setFloor(floorId) { this.switchFloor(floorId); }
  setLanguage(lang) { if (lang !== this.state.lang) this.state.toggleLang(); }
  setQuality(mode) { this.map3d?.quality.setMode(mode); }
  getTelemetry() {
    return this.map3d
      ? this.map3d.getTelemetry()
      : { fps: 0, drawCalls: 0, triangles: 0, mode: '2d-fallback', webglAvailable: false };
  }
  on(event, handler) { this.state.addEventListener(event, handler); }
  off(event, handler) { this.state.removeEventListener(event, handler); }

  destroy() {
    if (this._onPopState) {
      window.removeEventListener('popstate', this._onPopState);
      this._onPopState = null;
    }
    if (this._onHostMessage) {
      window.removeEventListener('message', this._onHostMessage);
      this._onHostMessage = null;
    }
    this.extensions.positioning.deactivate();
    this.voice?.destroy?.();
    this.searchEngine?.abort?.();
    this.ui?.destroy?.();
    this.map2d?.destroy?.();
    this.perfOverlay?.destroy?.();
    this.map3d?.destroy?.();
    this._initialized = false;
  }
}

export { FairMapEngine as NazzemSpatialEngine };
