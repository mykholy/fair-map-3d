/**
 * FairMapEngine — Reusable Public Indoor Mapping & Wayfinding SDK (Phase 13)
 *
 * Designed for standalone deployments and host platform embedding (e.g. Nazzem / Laravel backends).
 *
 * Example Nazzem Embedding:
 *   const engine = await FairMapEngine.create({
 *     apiUrl: '/api/v1/venues/ribf-2026/map',
 *     booksEndpoint: '/api/v1/venues/ribf-2026/books',
 *     onAnalytics: (event) => window.NazzemTelemetry?.push(event),
 *   });
 *   engine.selectBooth('A-12');
 *   engine.navigate('gate-1', 'A-12', { accessibleOnly: true });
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
import { UIController } from './ui/UIController.js';

export class FairMapEngine {
  static async create(options = {}) {
    const instance = new FairMapEngine(options);
    await instance.init();
    return instance;
  }

  constructor(options = {}) {
    this.options = options;
    this.analytics = new AnalyticsInterface(options.onAnalytics);
    this.state = new AppState();
    this.data = null;
    this.map2d = null;
    this.map3d = null;
    this.router = null;
    this.searchEngine = null;
    this.studio = null;
    this.ui = null;
    this.perfOverlay = null;
  }

  async init() {
    const { data, warnings } = await VenueLoader.load(this.options);
    this.data = data;
    this.state.initFromURL(data, warnings);

    this.searchEngine = new DiscoveryEngine(data, {
      booksEndpoint: this.options.booksEndpoint ?? '/api/books',
    });
    this.router = new WayfindingEngine(data);

    const callbacks = {
      onSelect: (target) => this.ui?.selectTarget(target, true),
      onMapPointPick: (x, y) => this.ui?.handleMapPointPick(x, y),
      onTourUpdate: (tourState) => this.ui?.renderTourBar(tourState),
    };

    this.map2d = new Map2DEngine(
      document.getElementById('map2d'),
      document.getElementById('scaleBar'),
      this.state,
      data,
      callbacks
    );

    this.map3d = new Map3DEngine(
      document.getElementById('glCanvas'),
      document.getElementById('labelLayer'),
      document.getElementById('compassBtn'),
      this.state,
      data,
      callbacks
    );

    this.perfOverlay = new PerformanceOverlay(
      document.getElementById('map'),
      () => this.map3d.getTelemetry()
    );

    this.studio = new MapStudio({
      state: this.state,
      getData: () => this.data,
      applyDataChange: (nextData, selectId = null) => this.applyLiveVenueUpdate(nextData, selectId),
    });

    this.ui = new UIController({
      state: this.state,
      data: this.data,
      searchEngine: this.searchEngine,
      router: this.router,
      map2d: this.map2d,
      map3d: this.map3d,
      studio: this.studio,
      perfOverlay: this.perfOverlay,
      analytics: this.analytics,
    });

    this.restoreInitialDeepLinks();
    this.analytics.track('engine_ready', { booths: data.booths.length, view: this.state.view });
    return this;
  }

  restoreInitialDeepLinks() {
    if (this.state.routeFromId && this.state.routeToId) {
      const fromT = this.state.resolveTarget(this.state.routeFromId);
      const toT = this.state.resolveTarget(this.state.routeToId);
      if (fromT && toT) {
        this.state.setSelected(toT, false);
        this.state.panelMode = 'route';
        const route = this.router.computeRoute(fromT, toT, this.state.lang, this.ui.routeOptions());
        this.state.setRoute(route, fromT.id, toT.id);
        return;
      }
    }

    const params = new URLSearchParams(window.location.search);
    if ((params.has('visit') || params.has('stops')) && this.state.visitList.length > 0) {
      this.state.panelMode = 'visit';
      this.ui.renderPanel();
      return;
    }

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

    // Rebind retained venue-owned targets against nextData BEFORE rebuilding maps
    if (this.state.userLocation) {
      const nextLoc = this.state.userLocation.kind === 'point'
        ? this.state.userLocation
        : (this.state.resolveTarget(this.state.userLocation.id) || this.state.resolveTarget('gate-1'));
      this.state.userLocation = nextLoc;
    }

    const desiredSelId = selectId ?? this.state.selected?.id ?? null;
    this.state.selected = desiredSelId ? this.state.resolveTarget(desiredSelId) : null;

    this.searchEngine.setData(nextData);
    this.router.setData(nextData);
    this.map2d.rebuildScene(nextData);
    this.map3d.rebuildScene(nextData);

    if (selectId && this.state.selected) {
      this.state.setSelected(this.state.selected, false);
    }

    if (this.state.route) {
      if (this.state.route.isMultiStop) {
        const startT = this.state.resolveTarget(this.state.visitStartId) || this.state.resolveTarget('gate-1');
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
          const nextRoute = this.router.computeRoute(f, dest, this.state.lang, this.ui.routeOptions());
          this.state.setRoute(nextRoute, nextRoute ? f.id : null, nextRoute ? dest.id : null);
        } else {
          this.state.setRoute(null);
        }
      }
    }

    this.ui.setData(nextData);
    if (this.studio.showNavGraph) this.map2d.renderStudioOverlay(true, this.state.closedEdges);
  }

  // --- PUBLIC INTEGRATION METHODS FOR NAZZEM / HOST APPS ---
  async loadVenue(venuePayloadOrOptions) {
    const opts = venuePayloadOrOptions?.venue || venuePayloadOrOptions?.booths
      ? { venueData: venuePayloadOrOptions }
      : venuePayloadOrOptions;
    const { data } = await VenueLoader.load(opts);
    this.studio?.resetHistory();
    this.applyLiveVenueUpdate(data);
    return data;
  }

  selectBooth(codeOrId, focusCamera = true) {
    const target = this.state.resolveTarget(codeOrId);
    if (target) this.ui.selectTarget(target, focusCamera);
    return target;
  }

  navigate(fromId, toId, options = {}) {
    if (options.accessibleOnly !== undefined) this.state.accessibleOnly = Boolean(options.accessibleOnly);
    const fromT = this.state.resolveTarget(fromId);
    const toT = this.state.resolveTarget(toId);
    if (!fromT || !toT) return null;
    this.state.setUserLocation(fromT);
    this.state.setSelected(toT, false);
    this.state.panelMode = 'route';
    const route = this.router.computeRoute(fromT, toT, this.state.lang, this.ui.routeOptions());
    this.state.setRoute(route, fromT.id, toT.id);
    return route;
  }

  setView(view) { this.state.setView(view); }
  setFloor(floorId) { this.state.setFloor(floorId); }
  setLanguage(lang) { if (lang !== this.state.lang) this.state.toggleLang(); }
  setQuality(mode) { this.map3d.quality.setMode(mode); }
  getTelemetry() { return this.map3d.getTelemetry(); }
  on(event, handler) { this.state.addEventListener(event, handler); }
  off(event, handler) { this.state.removeEventListener(event, handler); }

  destroy() {
    this.searchEngine?.abort?.();
    this.ui?.destroy?.();
    this.map2d?.destroy?.();
    this.perfOverlay?.destroy?.();
    this.map3d?.destroy?.();
  }
}
