/**
 * AppState v3.0 — Versioned Deep-Link Contract, History Navigation & Spatial State Store (Phases 2, 4, 11, 12, 13)
 */
import { allocatePermanentQrId } from './data/VenueSchema.js';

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
    if (arguments[0] && typeof arguments[0] === 'object' && arguments[0].venue) {
      this.setData(arguments[0]);
    }
  }

  setData(data) {
    this.data = data;
    if (data?.venue?.id) this.venueId = data.venue.id;
    const floors = data?.venue?.floors || [];
    if (floors.length > 0 && !floors.some(f => f.id === this.activeFloor)) {
      this.activeFloor = floors[0].id;
    }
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

  withUrlSyncSuppressed(fn) {
    const prev = this._suppressUrlSync;
    this._suppressUrlSync = true;
    try {
      const res = fn();
      if (res && typeof res.then === 'function') {
        return res.finally(() => {
          this._suppressUrlSync = prev;
        });
      }
      this._suppressUrlSync = prev;
      return res;
    } catch (err) {
      this._suppressUrlSync = prev;
      throw err;
    }
  }

  applyURLParameters(rawSearch = '', { isPopState = false } = {}) {
    const data = this.data;
    if (!data) return;
    const prevSuppress = this._suppressUrlSync;
    this._suppressUrlSync = true;

    try {
      const params = new URLSearchParams(rawSearch);

      const venueParam = sanitizeEntityIdParam(params.get('venue'));
      this.requestedVenueParam = venueParam || null;
      // Finding #64: Always keep state.venueId aligned with the actually loaded dataset
      this.venueId = data.venue?.id || venueParam || 'riyadh';

      const viewParam = params.get('view');
      if (viewParam === '2d' || viewParam === '3d') this.view = viewParam;
      else if (isPopState) this.view = '3d';

      const langParam = params.get('lang');
      if (langParam === 'en' || langParam === 'ar') this.lang = langParam;
      else if (isPopState) this.lang = 'ar';

      const themeParam = params.get('theme');
      if (['light', 'dark', 'auto'].includes(themeParam)) this.themeMode = themeParam;
      else if (isPopState) this.themeMode = 'light';

      const defaultFloorId = data.venue.floors?.[0]?.id || 'F1';
      const floorParam = sanitizeEntityIdParam(params.get('floor'));
      if (floorParam && data.venue.floors?.some(f => f.id === floorParam)) {
        this.activeFloor = floorParam;
      } else if (isPopState || (data.venue.floors?.length && !data.venue.floors.some(f => f.id === this.activeFloor))) {
        this.activeFloor = defaultFloorId;
      }

      const qualParam = params.get('quality');
      if (['auto', 'low', 'medium', 'high', 'ultra'].includes(qualParam)) {
        this.qualityMode = qualParam;
      } else if (isPopState) {
        this.qualityMode = 'auto';
      }

      this.accessibleOnly = params.get('accessible') === '1' || params.get('a11y') === '1';
      this.highContrast = params.get('hc') === '1' ? true : (isPopState ? false : this.highContrast);
      this.kioskMode = params.get('kiosk') === '1' ? true : (isPopState ? false : this.kioskMode);
      this.debugHud = params.get('debug') === '1' ? true : (isPopState ? false : this.debugHud);

      if (params.get('studio') === '1') {
        this.studioAuthorized = true;
        this.studioMode = true;
      } else if (isPopState) {
        this.studioMode = false;
      }

      const speedParam = Number(params.get('speed'));
      if (Number.isFinite(speedParam) && speedParam >= 20 && speedParam <= 160) {
        this.walkingSpeedMpm = speedParam;
      } else if (isPopState) {
        this.walkingSpeedMpm = 75;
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

      const rawQrParam = sanitizeEntityIdParam(params.get('qr') || '');
      this._initialEntityIsQr = Boolean(rawQrParam);
      this.deepLinkSelectId = rawQrParam || sanitizeEntityIdParam(
        params.get('entity') ||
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
      let restoredVisit = false;
      if (rawStops) {
        this.visitList = rawStops
          .split(',')
          .map(s => sanitizeEntityIdParam(s))
          .filter(Boolean)
          .slice(0, 30)
          .filter(id => Boolean(this.resolveTarget(id)));
      } else if (!isPopState) {
        this.visitList = [];
        restoredVisit = this.restoreVisitFromStorage();
      } else {
        this.visitList = [];
      }

      if (!isPopState) {
        this.restoreFavoritesFromStorage();
      }

      // Finding #63: Only override saved visitStartId / visitRoundTrip when URL explicitly supplies them
      const defaultOrigin = this.getDefaultOriginTarget();
      const defaultOriginId = defaultOrigin?.id || 'gate-1';
      const explicitStart = sanitizeEntityIdParam(params.get('start')) || (params.get('visit') === '1' ? from : '');
      if (explicitStart) {
        this.visitStartId = this.resolveTarget(explicitStart) ? explicitStart : defaultOriginId;
      } else if (!restoredVisit || !this.resolveTarget(this.visitStartId)) {
        this.visitStartId = defaultOriginId;
      }

      if (params.has('round') || params.has('back')) {
        this.visitRoundTrip = params.get('round') === '1' || params.get('back') === '1';
      } else if (!restoredVisit) {
        this.visitRoundTrip = false;
      }

      const cpId = sanitizeEntityIdParam(params.get('checkpoint') || params.get('at'));
      const resolvedCp = cpId ? this.resolveTarget(cpId, { qrMode: true }) : null;
      if (cpId && resolvedCp) {
        this.userLocation = resolvedCp;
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
      if (this.deepLinkSelectId && !this.resolveTarget(this.deepLinkSelectId, { qrMode: this._initialEntityIsQr })) {
        this.invalidDeepLinkTarget = this.deepLinkSelectId;
      }
      if (this.routeToId && !this.resolveTarget(this.routeToId)) {
        this.invalidDeepLinkTarget = this.routeToId;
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
    if (typeof localStorage === 'undefined') return false;
    try {
      const raw = localStorage.getItem(this.storageKey(VISIT_STORAGE_KEY));
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.list)) {
        this.visitList = parsed.list.filter(id => this.resolveTarget(id));
      }
      if (Array.isArray(parsed.visited)) {
        this.visitedStops = new Set(parsed.visited);
      }
      if (parsed.startId && this.resolveTarget(parsed.startId)) {
        this.visitStartId = parsed.startId;
      }
      if (parsed.roundTrip !== undefined) {
        this.visitRoundTrip = Boolean(parsed.roundTrip);
      }
      return true;
    } catch {
      return false;
    }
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

  resolveTarget(id, { qrMode = false } = {}) {
    if (!id || !this.data) return null;
    if (typeof id === 'object' && id.kind) return id;
    const clean = clampString(id, 80).replace(/^z:/i, '');
    if (!clean) return null;
    const upper = clean.toUpperCase();
    const venuePrefix = `QR-${String(this.data.venue?.id || this.venueId || 'riyadh').toUpperCase()}-`;
    const strippedQrUpper = upper.startsWith(venuePrefix) ? upper.slice(venuePrefix.length) : null;

    const matchExactQr = (item) => Boolean(
      item.qrId && (item.qrId === clean || item.qrId.toUpperCase() === upper)
    );
    const matchCanonicalEntity = (item) => Boolean(
      item.id === clean ||
      item.id.toUpperCase() === upper ||
      item.code?.toUpperCase() === upper
    );
    const matchLegacyPrefixAlias = (item) => Boolean(
      strippedQrUpper && item.id.toUpperCase() === strippedQrUpper
    );
    const wrapGate = (gate) => ({
      kind: 'facility',
      id: gate.id,
      item: {
        ...gate,
        type: 'gate',
        code: gate.code || `G-${gate.number || 1}`,
        entry: gate.entry || [gate.x, gate.y],
      },
    });

    const findByPredicate = (pred, gatePred = pred) => {
      const b = this.data.booths.find(pred);
      if (b) return { kind: 'booth', id: b.id, item: b };
      const f = this.data.facilities.find(pred);
      if (f) return { kind: 'facility', id: f.id, item: f };
      const g = (this.data.venue?.gates || []).find(gatePred);
      if (g) return wrapGate(g);
      const z = (this.data.venue?.zones || []).find(pred);
      if (z) return { kind: 'zone', id: z.id, item: z };
      return null;
    };

    const matchCanonicalGate = (g) => Boolean(g.id === clean || g.id.toUpperCase() === upper);

    if (qrMode) {
      // Explicit QR-token lookup (?qr=, ?checkpoint=, qrId overrides): stored permanent qrId wins first
      const byQr = findByPredicate(matchExactQr);
      if (byQr) return byQr;
      const byCanon = findByPredicate(matchCanonicalEntity, matchCanonicalGate);
      if (byCanon) return byCanon;
    } else {
      // Canonical entity-ID lookup (selectEntity, calculateRoute, ?booth=, ?to=): canonical id/code wins first,
      // then exact stored permanent qrId (before legacy stripped qr-<venue>- prefix aliases!) (R2 #15 & R3 #9)
      const byCanon = findByPredicate(matchCanonicalEntity, matchCanonicalGate);
      if (byCanon) return byCanon;
      const byQr = findByPredicate(matchExactQr);
      if (byQr) return byQr;
    }

    if (strippedQrUpper) {
      const byLegacy = findByPredicate(matchLegacyPrefixAlias);
      if (byLegacy) return byLegacy;
    }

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

  /**
   * Generates a canonical permanent QR link bound to the entity's immutable qrId / id
   * so printed QR signage survives map revisions, booth renumbering, and metadata edits.
   */
  buildPermanentQRUrl(targetOrId, { venueId = null, isCheckpoint = false, qrId = null } = {}) {
    const baseHref = getBaseHref();
    const target = typeof targetOrId === 'object' ? targetOrId : (targetOrId ? this.resolveTarget(targetOrId) : null);
    const venue = venueId || this.data?.venue?.id || this.venueId || 'riyadh';
    const params = new URLSearchParams();
    params.set('venue', venue);
    const cleanQrOverride = typeof qrId === 'string' && qrId.trim() ? sanitizeEntityIdParam(qrId) : '';
    if (!target) {
      if (cleanQrOverride) params.set('qr', cleanQrOverride);
      return `${baseHref}?${params.toString()}`;
    }
    if (isCheckpoint) {
      params.set('checkpoint', target.id);
    } else {
      const qrToken = cleanQrOverride
        || target.item?.qrId
        || allocatePermanentQrId(venue, target.kind || 'entity', target.id);
      params.set('qr', qrToken);
    }
    return `${baseHref}?${params.toString()}`;
  }

  buildShareableURL(overrides = {}) {
    const cpExplicitId = overrides.checkpointId
      ?? (typeof overrides.checkpoint === 'string' && overrides.checkpoint.trim() ? overrides.checkpoint.trim() : null);
    const isCpFlag = Boolean(cpExplicitId || overrides.checkpoint === true);
    const qrOverride = typeof overrides.qrId === 'string' && overrides.qrId.trim()
      ? sanitizeEntityIdParam(overrides.qrId)
      : '';

    if (overrides.permanentQr && (cpExplicitId || overrides.entityTarget || overrides.entityId || qrOverride || this.selected)) {
      let target = null;
      if (cpExplicitId) {
        target = this.resolveTarget(cpExplicitId) || { id: sanitizeEntityIdParam(cpExplicitId) };
      } else if (overrides.entityTarget) {
        target = overrides.entityTarget;
      } else if (overrides.entityId) {
        target = this.resolveTarget(overrides.entityId);
      } else if (qrOverride) {
        target = this.resolveTarget(qrOverride, { qrMode: true });
      } else {
        target = this.selected;
      }
      return this.buildPermanentQRUrl(target, {
        venueId: overrides.venueId ?? overrides.venue,
        isCheckpoint: isCpFlag,
        qrId: qrOverride || null,
      });
    }

    const baseHref = getBaseHref();
    const params = new URLSearchParams();

    const venue = overrides.venueId ?? overrides.venue ?? this.data?.venue?.id ?? this.venueId;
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

    const cp = cpExplicitId ?? (overrides.checkpoint === true ? this.selected?.id : null);
    const fromId = overrides.fromId ?? overrides.from ?? (this.route && !this.route.isMultiStop ? this.routeFromId : null);
    const toId = overrides.toId ?? overrides.to ?? (this.route && !this.route.isMultiStop ? this.routeToId : null);
    const stops = overrides.stops ?? (this.route?.isMultiStop || this.panelMode === 'visit' ? this.visitList : null);

    if (cp) {
      params.set('checkpoint', cp);
    } else if (qrOverride) {
      params.set('qr', qrOverride);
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

    for (const k of ['qr', 'entity', 'booth', 'room', 'facility', 'entrance', 'exit', 'poi']) params.delete(k);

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
