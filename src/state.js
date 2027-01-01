/**
 * AppState v3.0 — Versioned Deep-Link Contract, History Navigation & Spatial State Store (Phases 2, 4, 11, 12, 13)
 */

const VISIT_STORAGE_KEY = 'nazzem_spatial_visit_v3';
const FAV_STORAGE_KEY = 'nazzem_spatial_favorites_v3';

function clampString(val, maxLen = 100) {
  if (val === null || val === undefined) return '';
  return String(val).replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function sanitizeEntityIdParam(val) {
  const clean = clampString(val, 80);
  if (!clean) return '';
  return /^[\w\u0600-\u06FF.:,-]+$/.test(clean) ? clean : '';
}

function getLocationSearch() {
  return typeof window !== 'undefined' && window.location ? window.location.search : '';
}

function getBaseHref() {
  if (typeof window !== 'undefined' && window.location) {
    return `${window.location.origin}${window.location.pathname}`;
  }
  return 'http://localhost:4173/';
}

export class AppState extends EventTarget {
  constructor() {
    super();
    this.venueId = 'riyadh';
    this.view = '3d'; // '3d' | '2d'
    this.themeMode = 'light'; // Daylight default matching Reference ('light' | 'dark' | 'auto')
    this.resolvedTheme = 'light';
    this.lang = 'ar'; // 'ar' | 'en'
    this.activeFloor = 'F1';
    this.qualityMode = 'auto';
    this.cameraMode = 'isometric';
    this.accessibleOnly = false;
    this.walkingSpeedMpm = 75;
    this.highContrast = false;
    this.kioskMode = false;
    this.studioMode = false;
    this.studioAuthorized = false;
    this.debugHud = false;
    this.sidebarCollapsed = false;
    this.autoRouteOnSelect = true;
    this.mapPickMode = null;
    this.forcedLod = null;

    // Layer visibility toggles (Phase 6)
    this.layers = {
      booths: true,
      facilities: true,
      zones: true,
      labels: true,
      routes: true,
      grid: true,
    };

    this.query = '';
    this.activeTab = 'all';
    this.activeFilter = null;
    this.selected = null;
    this.hovered = null;
    this.userLocation = null;
    this.originSource = 'default'; // 'default' | 'manual' | 'checkpoint' | 'ble' | 'uwb' | 'wifi'
    this.route = null;
    this.alternativeRoutes = [];
    this.activeRouteIndex = 0;
    this.routeErrorReason = null;
    this.lastRouteError = null;
    this.routeFromId = null;
    this.routeToId = null;
    this.cameraFocusParam = null;
    this._initialCam = null;
    this._initialEntityParam = null;
    this.deepLinkSelectId = '';
    this.checkpointId = null;
    this.checkpointActivatedId = null;
    this.panelMode = 'home';

    this.visitList = [];
    this.visitedStops = new Set();
    this.favorites = new Set();
    this.visitStartId = 'gate-1';
    this.visitRoundTrip = false;
    this.closedEdges = new Set();
    this.warnings = [];
    this.invalidDeepLinkTarget = null;
    this.data = null;
    this._suppressUrlSync = false;
  }

  storageKey(base) {
    return `${base}:${this.venueId || 'riyadh'}`;
  }

  getDefaultOriginTarget() {
    if (!this.data) return null;
    const defId = this.data.venue?.defaultOriginId || 'gate-1';
    return (
      this.resolveTarget(defId) ||
      this.resolveTarget('gate-1') ||
      (this.data.venue?.gates?.[0] ? this.resolveTarget(this.data.venue.gates[0].id) : null) ||
      (this.data.facilities?.[0] ? { kind: 'facility', id: this.data.facilities[0].id, item: this.data.facilities[0] } : null)
    );
  }

  initFromURL(data, warnings = [], options = {}) {
    this.data = data;
    this.venueId = data?.venue?.id || 'riyadh';
    this.warnings = [...warnings];
    this.closedEdges = new Set(
      (data?.navgraph?.edges || []).filter(e => e.closed).map(e => e.id)
    );
    this.autoRouteOnSelect = options.autoRouteOnSelect ?? (data?.venue?.routingRules?.autoRouteOnSelect !== false);
    this.studioAuthorized = Boolean(options.enableStudio);

    this.applyURLParameters(options.search ?? getLocationSearch(), { isPopState: false });
  }

  applyURLParameters(rawSearch = '', { isPopState = false } = {}) {
    const data = this.data;
    if (!data) return;
    const prevSuppress = this._suppressUrlSync;
    this._suppressUrlSync = true;

    try {
      const params = new URLSearchParams(rawSearch);

      const venueParam = sanitizeEntityIdParam(params.get('venue'));
      if (venueParam) this.venueId = venueParam;

      const viewParam = params.get('view');
      if (viewParam === '2d' || viewParam === '3d') this.view = viewParam;

      const langParam = params.get('lang');
      if (langParam === 'en' || langParam === 'ar') this.lang = langParam;

      const themeParam = params.get('theme');
      if (['light', 'dark', 'auto'].includes(themeParam)) this.themeMode = themeParam;

      const floorParam = sanitizeEntityIdParam(params.get('floor'));
      if (floorParam && data.venue.floors?.some(f => f.id === floorParam)) {
        this.activeFloor = floorParam;
      } else if (data.venue.floors?.length && !data.venue.floors.some(f => f.id === this.activeFloor)) {
        this.activeFloor = data.venue.floors[0].id;
      }

      const qualParam = params.get('quality');
      if (['auto', 'low', 'medium', 'high', 'ultra'].includes(qualParam)) {
        this.qualityMode = qualParam;
      }

      this.accessibleOnly = params.get('accessible') === '1' || params.get('a11y') === '1';
      if (params.get('hc') === '1') this.highContrast = true;
      if (params.get('kiosk') === '1') this.kioskMode = true;
      if (params.get('debug') === '1') this.debugHud = true;

      if (params.get('studio') === '1') {
        this.studioAuthorized = true;
        this.studioMode = true;
      }

      const speedParam = Number(params.get('speed'));
      if (Number.isFinite(speedParam) && speedParam >= 20 && speedParam <= 160) {
        this.walkingSpeedMpm = speedParam;
      }

      this._initialCam = null;
      this.cameraFocusParam = null;
      const camParam = clampString(params.get('cam'), 48);
      if (camParam) {
        const parts = camParam.split(',').map(Number);
        if (parts.length >= 2 && parts.every(Number.isFinite)) {
          const { width, depth } = data.venue.hall;
          const cx = Math.max(0, Math.min(width, parts[0]));
          const cy = Math.max(0, Math.min(depth, parts[1]));
          const span = parts[2] ? Math.max(12, Math.min(width * 2, parts[2])) : 38;
          this.cameraFocusParam = { x: cx, y: cy, cx, cy, span };
          this._initialCam = this.cameraFocusParam;
        }
      }

      this.query = clampString(params.get('q'), 120);

      this.deepLinkSelectId = sanitizeEntityIdParam(
        params.get('booth') ||
        params.get('room') ||
        params.get('facility') ||
        params.get('entrance') ||
        params.get('exit') ||
        params.get('poi') ||
        ''
      );
      this._initialEntityParam = this.deepLinkSelectId || null;

      const from = sanitizeEntityIdParam(params.get('from'));
      const to = sanitizeEntityIdParam(params.get('to'));
      this.routeFromId = from || null;
      this.routeToId = to || null;

      const rawStops = clampString(
        params.get('stops') || (params.get('visit') && params.get('visit') !== '1' ? params.get('visit') : ''),
        500
      );
      this.hasUrlStops = Boolean(rawStops);
      if (rawStops) {
        this.visitList = rawStops
          .split(',')
          .map(s => sanitizeEntityIdParam(s))
          .filter(Boolean)
          .slice(0, 30)
          .filter(id => Boolean(this.resolveTarget(id)));
      } else if (!isPopState) {
        this.visitList = [];
        this.restoreVisitFromStorage();
      }

      if (!isPopState) {
        this.restoreFavoritesFromStorage();
      }

      const defaultOrigin = this.getDefaultOriginTarget();
      const defaultOriginId = defaultOrigin?.id || 'gate-1';
      const start = sanitizeEntityIdParam(params.get('start')) || (params.get('visit') === '1' ? from : '') || defaultOriginId;
      this.visitStartId = this.resolveTarget(start) ? start : defaultOriginId;
      this.visitRoundTrip = params.get('round') === '1' || params.get('back') === '1';

      const cpId = sanitizeEntityIdParam(params.get('checkpoint') || params.get('at'));
      if (cpId && this.resolveTarget(cpId)) {
        this.userLocation = this.resolveTarget(cpId);
        this.originSource = 'checkpoint';
        this.checkpointActivatedId = cpId;
        this.checkpointId = cpId;
      } else if (from && this.resolveTarget(from)) {
        this.userLocation = this.resolveTarget(from);
        this.originSource = 'manual';
        this.checkpointActivatedId = null;
        this.checkpointId = null;
      } else {
        this.userLocation = defaultOrigin;
        this.originSource = 'default';
        this.checkpointActivatedId = null;
        this.checkpointId = null;
      }

      this.invalidDeepLinkTarget = null;
      for (const candidate of [this.deepLinkSelectId, this.routeToId]) {
        if (candidate && !this.resolveTarget(candidate)) {
          this.invalidDeepLinkTarget = candidate;
        }
      }

      if (this.studioMode && this.studioAuthorized) this.panelMode = 'studio';
      this.applyDOMAttributes();
    } finally {
      this._suppressUrlSync = prevSuppress;
    }
  }

  persistVisitToStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.storageKey(VISIT_STORAGE_KEY), JSON.stringify({
        list: this.visitList,
        visited: [...this.visitedStops],
        startId: this.visitStartId,
        roundTrip: this.visitRoundTrip,
      }));
    } catch { /* ignore private browsing quota */ }
  }

  restoreVisitFromStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.storageKey(VISIT_STORAGE_KEY));
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.list)) {
        this.visitList = parsed.list.filter(id => this.resolveTarget(id));
      }
      if (Array.isArray(parsed.visited)) {
        this.visitedStops = new Set(parsed.visited);
      }
      if (parsed.startId && this.resolveTarget(parsed.startId)) this.visitStartId = parsed.startId;
      this.visitRoundTrip = Boolean(parsed.roundTrip);
    } catch { /* ignore */ }
  }

  persistFavoritesToStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(this.storageKey(FAV_STORAGE_KEY), JSON.stringify([...this.favorites]));
    } catch { /* ignore */ }
  }

  restoreFavoritesFromStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.storageKey(FAV_STORAGE_KEY));
      if (!raw) {
        this.favorites = new Set();
        return;
      }
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        this.favorites = new Set(arr.filter(id => Boolean(this.resolveTarget(id))));
      }
    } catch {
      this.favorites = new Set();
    }
  }

  toggleFavorite(targetId) {
    if (!targetId) return false;
    const exists = this.favorites.has(targetId);
    if (exists) this.favorites.delete(targetId);
    else this.favorites.add(targetId);
    this.persistFavoritesToStorage();
    this.emit('favoriteschange', { id: targetId, active: !exists, favorites: [...this.favorites] });
    return !exists;
  }

  isFavorite(targetId) {
    return this.favorites.has(targetId);
  }

  setLayerVisibility(layerKey, visible) {
    if (!layerKey) return;
    this.layers[layerKey] = Boolean(visible);
    this.emit('layerchange', { layer: layerKey, visible: Boolean(visible), layers: { ...this.layers } });
  }

  resolveTarget(id) {
    if (!id || !this.data) return null;
    if (typeof id === 'object' && id.kind) return id;
    const clean = clampString(id, 80).replace(/^z:/i, '');
    if (!clean) return null;
    const upper = clean.toUpperCase();

    const booth = this.data.booths.find(b => b.id === clean || b.id.toUpperCase() === upper || b.code.toUpperCase() === upper);
    if (booth) return { kind: 'booth', id: booth.id, item: booth };

    const fac = this.data.facilities.find(f => f.id === clean || f.id.toUpperCase() === upper || f.code?.toUpperCase() === upper);
    if (fac) return { kind: 'facility', id: fac.id, item: fac };

    const gate = (this.data.venue?.gates || []).find(g => g.id === clean || g.id.toUpperCase() === upper);
    if (gate) {
      return {
        kind: 'facility',
        id: gate.id,
        item: {
          ...gate,
          type: 'gate',
          code: gate.code || `G-${gate.number || 1}`,
          entry: gate.entry || [gate.x, gate.y],
        },
      };
    }

    const zone = (this.data.venue?.zones || []).find(z => z.id === clean || z.id.toUpperCase() === upper || z.code?.toUpperCase() === upper);
    if (zone) return { kind: 'zone', id: zone.id, item: zone };

    const ptMatch = clean.match(/^pt:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,([A-Za-z0-9_-]+))?$/);
    if (ptMatch) {
      const rawX = Number(ptMatch[1]);
      const rawY = Number(ptMatch[2]);
      if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) return null;
      const { width, depth } = this.data.venue.hall;
      const x = +Math.max(0, Math.min(width, rawX)).toFixed(1);
      const y = +Math.max(0, Math.min(depth, rawY)).toFixed(1);
      const validFloors = new Set((this.data.venue.floors || []).map(f => f.id));
      const reqFloor = ptMatch[3] || (this.activeFloor || 'F1');
      const floorId = validFloors.size === 0 || validFloors.has(reqFloor) ? reqFloor : (this.data.venue.floors[0]?.id || 'F1');
      return this.createCustomPointTarget(x, y, floorId);
    }
    return null;
  }

  createCustomPointTarget(x, y, floorId = 'F1') {
    const id = `pt:${x},${y},${floorId}`;
    return {
      kind: 'point',
      id,
      item: {
        id,
        floorId,
        code: '📍',
        x,
        y,
        entry: [x, y],
        nameAr: `نقطة محددة (${Math.round(x)}, ${Math.round(y)})`,
        nameEn: `Pinned Point (${Math.round(x)}, ${Math.round(y)})`,
      },
    };
  }

  getTargetName(target) {
    if (!target) return '';
    const item = target.item || target;
    if (target.kind === 'booth') {
      const pub = this.lang === 'ar' ? (item.nameAr || item.publisherAr) : (item.nameEn || item.publisherEn);
      return pub && pub !== item.code ? `${item.code} · ${pub}` : item.code;
    }
    return this.lang === 'ar' ? (item.nameAr || item.code) : (item.nameEn || item.code);
  }

  getTargetShortName(target) {
    if (!target) return '';
    const item = target.item || target;
    if (target.kind === 'booth') return item.code;
    return this.lang === 'ar' ? (item.shortAr || item.nameAr) : (item.shortEn || item.nameEn);
  }

  getTargetCoords(target) {
    if (!target) return [75, 51];
    const item = target.item || target;
    if (target.kind === 'booth' || target.kind === 'zone') {
      return [item.x + item.w / 2, item.y + item.d / 2];
    }
    return [item.x, item.y];
  }

  resolveTheme() {
    if (this.themeMode === 'auto') {
      const hour = new Date().getHours();
      return (hour < 6 || hour >= 18) ? 'dark' : 'light';
    }
    return this.themeMode;
  }

  applyDOMAttributes() {
    this.resolvedTheme = this.resolveTheme();
    if (typeof document === 'undefined') return;
    if (document.body) {
      document.body.dataset.view = this.view;
      document.body.dataset.kiosk = this.kioskMode ? '1' : '0';
      document.body.dataset.hc = this.highContrast ? '1' : '0';
      document.body.dataset.sidebarCollapsed = this.sidebarCollapsed ? '1' : '0';
    }
    if (document.documentElement) {
      document.documentElement.dataset.theme = this.resolvedTheme;
      document.documentElement.lang = this.lang;
      document.documentElement.dir = this.lang === 'ar' ? 'rtl' : 'ltr';
    }
    const metaTheme = document.querySelector?.('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = this.resolvedTheme === 'dark' ? '#0b121b' : '#ffffff';
  }

  buildShareableURL(overrides = {}) {
    const baseHref = getBaseHref();
    const params = new URLSearchParams();

    const venue = overrides.venueId ?? overrides.venue ?? this.venueId;
    if (venue) params.set('venue', venue);

    const floor = overrides.floorId ?? overrides.floor ?? this.activeFloor;
    const defaultFloor = this.data?.venue?.floors?.[0]?.id || 'F1';
    if (floor && floor !== defaultFloor) params.set('floor', floor);

    const view = overrides.view ?? this.view;
    if (view === '2d') params.set('view', '2d');

    const lang = overrides.lang ?? this.lang;
    if (lang === 'en') params.set('lang', 'en');

    const acc = overrides.accessible ?? this.accessibleOnly;
    if (acc) params.set('accessible', '1');

    const cp = overrides.checkpointId ?? overrides.checkpoint;
    const fromId = overrides.fromId ?? overrides.from ?? (this.route && !this.route.isMultiStop ? this.routeFromId : null);
    const toId = overrides.toId ?? overrides.to ?? (this.route && !this.route.isMultiStop ? this.routeToId : null);
    const stops = overrides.stops ?? (this.route?.isMultiStop || this.panelMode === 'visit' ? this.visitList : null);

    if (cp) {
      params.set('checkpoint', cp);
    } else if (overrides.entityTarget) {
      const t = overrides.entityTarget;
      const key = t.kind === 'booth'
        ? (t.item?.entityType === 'room' || t.item?.entityType === 'clinic' ? 'room' : 'booth')
        : (t.kind === 'facility' ? (t.item?.type === 'gate' ? 'entrance' : 'facility') : 'poi');
      params.set(key, t.id);
    } else if (Array.isArray(stops) && stops.length > 0 && !fromId) {
      params.set('stops', stops.join(','));
      const start = overrides.start ?? this.visitStartId;
      if (start) params.set('start', start);
      if (overrides.round ?? this.visitRoundTrip) params.set('round', '1');
    } else if (fromId && toId) {
      params.set('from', fromId);
      params.set('to', toId);
    } else if (this.selected) {
      const t = this.selected;
      const key = t.kind === 'booth' ? 'booth' : (t.kind === 'facility' ? 'facility' : 'poi');
      params.set(key, t.id);
    }

    const qs = params.toString();
    return `${baseHref}${qs ? `?${qs}` : ''}`;
  }

  syncURL({ push = false } = {}) {
    if (this._suppressUrlSync || typeof window === 'undefined' || !window.history || !window.location) return;
    const url = new URL(window.location.href);
    const params = url.searchParams;

    if (this.venueId && this.venueId !== 'riyadh') params.set('venue', this.venueId);
    else params.delete('venue');

    if (this.query) params.set('q', this.query); else params.delete('q');
    if (this.view === '2d') params.set('view', '2d'); else params.delete('view');
    if (this.lang === 'en') params.set('lang', 'en'); else params.delete('lang');

    const defaultFloor = this.data?.venue?.floors?.[0]?.id || 'F1';
    if (this.activeFloor !== defaultFloor) params.set('floor', this.activeFloor); else params.delete('floor');

    params.delete('a11y');
    if (this.accessibleOnly) params.set('accessible', '1'); else params.delete('accessible');

    for (const k of ['booth', 'room', 'facility', 'entrance', 'exit', 'poi']) params.delete(k);

    if (this.route && !this.route.isMultiStop && this.routeFromId && this.routeToId) {
      params.set('from', this.routeFromId);
      params.set('to', this.routeToId);
    } else {
      params.delete('from');
      params.delete('to');
      if (this.selected && !this.route) {
        const key = this.selected.kind === 'booth' ? 'booth' : (this.selected.kind === 'facility' ? 'facility' : 'poi');
        params.set(key, this.selected.id);
      }
    }

    params.delete('stops');
    params.delete('back');
    if (this.visitList.length > 0) {
      params.set('visit', this.visitList.join(','));
      params.set('start', this.visitStartId);
      if (this.visitRoundTrip) params.set('round', '1'); else params.delete('round');
    } else {
      params.delete('visit');
      params.delete('start');
      params.delete('round');
    }

    const qs = params.toString();
    const nextHref = `${url.pathname}${qs ? `?${qs}` : ''}`;
    const curHref = `${window.location.pathname}${window.location.search}`;
    if (nextHref === curHref) return;

    if (push) {
      window.history.pushState(null, '', nextHref);
    } else {
      window.history.replaceState(null, '', nextHref);
    }
  }

  emit(type, detail = {}) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  setView(view) {
    if ((view !== '2d' && view !== '3d') || this.view === view) return;
    const prevView = this.view;
    this.view = view;
    this.applyDOMAttributes();
    this.syncURL({ push: true });
    this.emit('viewchange', { view, prevView });
    this.emit('view.changed', { view, prevView });
  }

  setFloor(floorId, pushHistory = true) {
    if (!floorId || this.activeFloor === floorId) return;
    const prevFloor = this.activeFloor;
    this.activeFloor = floorId;
    this.syncURL({ push: pushHistory });
    this.emit('floorchange', { floorId, prevFloor });
    this.emit('floor.changed', { floorId, prevFloor });
  }

  setSidebarCollapsed(collapsed) {
    this.sidebarCollapsed = Boolean(collapsed);
    this.applyDOMAttributes();
    this.emit('layoutchange', { sidebarCollapsed: this.sidebarCollapsed });
  }

  cycleTheme() {
    const order = ['light', 'dark', 'auto'];
    this.themeMode = order[(order.indexOf(this.themeMode) + 1) % order.length];
    this.applyDOMAttributes();
    this.emit('themechange', { mode: this.themeMode, resolved: this.resolvedTheme });
    return this.themeMode;
  }

  setTheme(mode) {
    if (!['light', 'dark', 'auto'].includes(mode)) return;
    this.themeMode = mode;
    this.applyDOMAttributes();
    this.emit('themechange', { mode: this.themeMode, resolved: this.resolvedTheme });
  }

  setHighContrast(enabled) {
    this.highContrast = Boolean(enabled);
    this.applyDOMAttributes();
    this.emit('themechange', { mode: this.themeMode, resolved: this.resolvedTheme, highContrast: this.highContrast });
  }

  setKioskMode(enabled) {
    this.kioskMode = Boolean(enabled);
    this.applyDOMAttributes();
    this.emit('kioskchange', { kioskMode: this.kioskMode });
  }

  toggleLang() {
    this.lang = this.lang === 'ar' ? 'en' : 'ar';
    this.applyDOMAttributes();
    this.syncURL({ push: false });
    this.emit('langchange', { lang: this.lang });
  }

  setQuery(q) {
    this.query = clampString(q, 120);
    this.syncURL({ push: false });
    this.emit('querychange', { query: this.query });
  }

  setSelected(target, focusCamera = true, pushHistory = false) {
    this.selected = target;
    if (target?.item?.floorId && target.item.floorId !== this.activeFloor) {
      this.activeFloor = target.item.floorId;
      this.emit('floorchange', { floorId: this.activeFloor });
      this.emit('floor.changed', { floorId: this.activeFloor });
    }
    this.syncURL({ push: pushHistory });
    this.emit('selectchange', { target, focusCamera });
    if (target) {
      this.emit('entity.selected', { kind: target.kind, id: target.id, entity: target.item });
    }
  }

  setFilter(filterType) {
    this.activeFilter = this.activeFilter === filterType ? null : filterType;
    this.panelMode = this.activeFilter ? 'filter' : 'home';
    this.emit('filterchange', { filter: this.activeFilter });
  }

  setUserLocation(target, source = 'manual') {
    this.userLocation = target;
    this.originSource = source;
    this.emit('locationchange', { target, source });
  }

  setRoute(routeObj, fromId = null, toId = null, { alternatives = null, errorReason = null, pushHistory = false } = {}) {
    this.route = routeObj;
    this.routeFromId = fromId;
    this.routeToId = toId;
    this.routeErrorReason = errorReason ?? this.lastRouteError ?? null;
    this.lastRouteError = this.routeErrorReason;
    if (Array.isArray(alternatives)) {
      this.alternativeRoutes = alternatives;
      const idx = alternatives.indexOf(routeObj);
      this.activeRouteIndex = idx >= 0 ? idx : 0;
    } else if (!routeObj) {
      this.alternativeRoutes = [];
      this.activeRouteIndex = 0;
    }
    this.syncURL({ push: pushHistory });
    this.emit('routechange', { route: routeObj, errorReason: this.routeErrorReason });
    if (routeObj) {
      this.emit('route.calculated', {
        fromId,
        toId,
        distance: routeObj.distance,
        minutes: routeObj.minutes,
        accessibleOnly: Boolean(routeObj.accessibleOnly),
        isMultiStop: Boolean(routeObj.isMultiStop),
      });
    }
  }

  addToVisit(targetId) {
    if (!this.visitList.includes(targetId)) {
      this.visitList.push(targetId);
      this.persistVisitToStorage();
      this.syncURL();
      this.emit('visitchange', { visitList: this.visitList });
    }
  }

  removeFromVisit(targetId) {
    this.visitList = this.visitList.filter(id => id !== targetId);
    this.visitedStops.delete(targetId);
    this.persistVisitToStorage();
    this.syncURL();
    this.emit('visitchange', { visitList: this.visitList });
  }

  toggleVisitedStop(targetId) {
    if (this.visitedStops.has(targetId)) this.visitedStops.delete(targetId);
    else this.visitedStops.add(targetId);
    this.persistVisitToStorage();
    this.emit('visitchange', { visitList: this.visitList });
  }

  removeVisitedStops() {
    this.visitList = this.visitList.filter(id => !this.visitedStops.has(id));
    this.visitedStops.clear();
    this.persistVisitToStorage();
    this.syncURL();
    this.emit('visitchange', { visitList: this.visitList });
  }

  moveVisitStop(index, delta) {
    const next = index + delta;
    if (next < 0 || next >= this.visitList.length) return;
    const copy = [...this.visitList];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    this.visitList = copy;
    this.persistVisitToStorage();
    this.syncURL();
    this.emit('visitchange', { visitList: this.visitList });
  }

  setVisitOrder(list) {
    this.visitList = list;
    this.persistVisitToStorage();
    this.syncURL();
    this.emit('visitchange', { visitList: this.visitList });
  }

  clearVisit() {
    this.visitList = [];
    this.visitedStops.clear();
    this.persistVisitToStorage();
    this.syncURL();
    this.emit('visitchange', { visitList: this.visitList });
  }
}
