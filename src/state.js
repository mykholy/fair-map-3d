const VISIT_STORAGE_KEY = 'fair_map_3d_visit_plan_v2';

export class AppState extends EventTarget {
  constructor() {
    super();
    this.view = '3d'; // '3d' | '2d'
    this.themeMode = 'auto'; // 'auto' | 'light' | 'dark'
    this.resolvedTheme = 'light';
    this.lang = 'ar'; // 'ar' | 'en'
    this.activeFloor = 'F1'; // 'F1' | 'F2'
    this.qualityMode = 'auto'; // 'auto' | 'low' | 'medium' | 'high' | 'ultra'
    this.cameraMode = 'isometric'; // 'isometric' | 'top' | 'perspective' | 'closeup' | 'first-person' | 'tour'
    this.accessibleOnly = false;
    this.highContrast = false;
    this.kioskMode = false;
    this.studioMode = false;
    this.debugHud = false;
    this.mapPickMode = null; // 'origin' | 'dest' | null
    this.forcedLod = null;

    this.query = '';
    this.activeTab = 'all';
    this.activeFilter = null;
    this.selected = null;
    this.hovered = null;
    this.userLocation = null;
    this.route = null;
    this.routeFromId = null;
    this.routeToId = null;
    this.panelMode = 'home'; // 'home' | 'search' | 'filter' | 'detail' | 'route' | 'visit' | 'settings' | 'studio'
    this.visitList = [];
    this.visitedStops = new Set();
    this.visitStartId = 'gate-1';
    this.visitRoundTrip = false;
    this.closedEdges = new Set();
    this.warnings = [];
    this.data = null;
  }

  initFromURL(data, warnings = []) {
    this.data = data;
    this.warnings = warnings;
    const params = new URLSearchParams(window.location.search);

    const viewParam = params.get('view');
    if (viewParam === '2d' || viewParam === '3d') this.view = viewParam;

    const langParam = params.get('lang');
    if (langParam === 'en' || langParam === 'ar') this.lang = langParam;

    const themeParam = params.get('theme');
    if (['light', 'dark', 'auto'].includes(themeParam)) this.themeMode = themeParam;

    const floorParam = params.get('floor');
    if (floorParam && data.venue.floors?.some(f => f.id === floorParam)) {
      this.activeFloor = floorParam;
    }

    const qualParam = params.get('quality');
    if (['auto', 'low', 'medium', 'high', 'ultra'].includes(qualParam)) {
      this.qualityMode = qualParam;
    }

    if (params.get('a11y') === '1') this.accessibleOnly = true;
    if (params.get('hc') === '1') this.highContrast = true;
    if (params.get('kiosk') === '1') this.kioskMode = true;
    if (params.get('studio') === '1') this.studioMode = true;
    if (params.get('debug') === '1') this.debugHud = true;

    const q = params.get('q');
    if (q) this.query = q.trim();

    const from = params.get('from');
    const to = params.get('to');
    if (from) this.routeFromId = from;
    if (to) this.routeToId = to;

    // Support both ?visit=A-12,C-25 and reference-style ?visit=1&stops=A-12,C-25&back=1
    const stopsParam = params.get('stops') || (params.get('visit') !== '1' ? params.get('visit') : '');
    if (stopsParam) {
      this.visitList = stopsParam
        .split(',')
        .map(s => s.trim())
        .filter(id => this.resolveTarget(id));
    } else {
      this.restoreVisitFromStorage();
    }

    const start = params.get('start') || (params.get('visit') === '1' ? params.get('from') : null);
    if (start && this.resolveTarget(start)) this.visitStartId = start;
    if (params.get('round') === '1' || params.get('back') === '1') this.visitRoundTrip = true;

    // Support QR Location Anchor (?at=cafe-1 or ?at=A-12)
    const atAnchor = params.get('at');
    this.userLocation = this.resolveTarget(atAnchor || from || 'gate-1') || this.resolveTarget('gate-1');

    if (this.studioMode) this.panelMode = 'studio';
    this.applyDOMAttributes();
  }

  persistVisitToStorage() {
    try {
      localStorage.setItem(VISIT_STORAGE_KEY, JSON.stringify({
        list: this.visitList,
        visited: [...this.visitedStops],
        startId: this.visitStartId,
        roundTrip: this.visitRoundTrip,
      }));
    } catch { /* ignore */ }
  }

  restoreVisitFromStorage() {
    try {
      const raw = localStorage.getItem(VISIT_STORAGE_KEY);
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

  resolveTarget(id) {
    if (!id || !this.data) return null;
    if (typeof id === 'object' && id.kind) return id;
    const clean = String(id).replace(/^z:/i, '');
    const upper = clean.toUpperCase();
    const booth = this.data.booths.find(b => b.id === clean || b.code.toUpperCase() === upper);
    if (booth) return { kind: 'booth', id: booth.id, item: booth };
    const fac = this.data.facilities.find(f => f.id === clean || f.code?.toUpperCase() === upper);
    if (fac) return { kind: 'facility', id: fac.id, item: fac };
    const zone = this.data.venue.zones.find(z => z.id === clean);
    if (zone) return { kind: 'zone', id: zone.id, item: zone };
    // Custom coordinate target: "pt:75.0,81.0,F1"
    const ptMatch = clean.match(/^pt:([\d.-]+),([\d.-]+)(?:,([A-Za-z0-9]+))?$/);
    if (ptMatch) {
      const x = Number(ptMatch[1]), y = Number(ptMatch[2]), floorId = ptMatch[3] || 'F1';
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
      const pub = this.lang === 'ar' ? item.publisherAr : item.publisherEn;
      return `${item.code} · ${pub}`;
    }
    return this.lang === 'ar' ? item.nameAr : item.nameEn;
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
    document.body.dataset.view = this.view;
    document.body.dataset.kiosk = this.kioskMode ? '1' : '0';
    document.body.dataset.hc = this.highContrast ? '1' : '0';
    document.documentElement.dataset.theme = this.resolvedTheme;
    document.documentElement.lang = this.lang;
    document.documentElement.dir = this.lang === 'ar' ? 'rtl' : 'ltr';
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = this.resolvedTheme === 'dark' ? '#0b121b' : '#ffffff';
  }

  syncURL() {
    const url = new URL(window.location.href);
    const params = url.searchParams;
    if (this.query) params.set('q', this.query); else params.delete('q');
    if (this.view === '2d') params.set('view', '2d'); else params.delete('view');
    if (this.lang === 'en') params.set('lang', 'en'); else params.delete('lang');
    if (this.activeFloor !== 'F1') params.set('floor', this.activeFloor); else params.delete('floor');
    if (this.accessibleOnly) params.set('a11y', '1'); else params.delete('a11y');

    if (this.route && !this.route.isMultiStop && this.routeFromId && this.routeToId) {
      params.set('from', this.routeFromId);
      params.set('to', this.routeToId);
    } else {
      params.delete('from');
      params.delete('to');
    }

    if (this.visitList.length > 0) {
      params.set('visit', this.visitList.join(','));
      params.set('start', this.visitStartId);
      if (this.visitRoundTrip) params.set('round', '1'); else params.delete('round');
    } else {
      params.delete('visit');
      params.delete('stops');
      params.delete('start');
      params.delete('round');
      params.delete('back');
    }

    const qs = params.toString();
    window.history.replaceState(null, '', `${url.pathname}${qs ? `?${qs}` : ''}`);
  }

  emit(type, detail = {}) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  setView(view) {
    if ((view !== '2d' && view !== '3d') || this.view === view) return;
    this.view = view;
    this.applyDOMAttributes();
    this.syncURL();
    this.emit('viewchange', { view });
  }

  setFloor(floorId) {
    if (!floorId || this.activeFloor === floorId) return;
    this.activeFloor = floorId;
    this.syncURL();
    this.emit('floorchange', { floorId });
  }

  cycleTheme() {
    const order = ['auto', 'light', 'dark'];
    this.themeMode = order[(order.indexOf(this.themeMode) + 1) % order.length];
    this.applyDOMAttributes();
    this.emit('themechange', { mode: this.themeMode, resolved: this.resolvedTheme });
    return this.themeMode;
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
    this.syncURL();
    this.emit('langchange', { lang: this.lang });
  }

  setQuery(q) {
    this.query = q;
    this.syncURL();
    this.emit('querychange', { query: q });
  }

  setSelected(target, focusCamera = true) {
    this.selected = target;
    if (target?.item?.floorId && target.item.floorId !== this.activeFloor) {
      this.activeFloor = target.item.floorId;
      this.emit('floorchange', { floorId: this.activeFloor });
    }
    this.emit('selectchange', { target, focusCamera });
  }

  setFilter(filterType) {
    this.activeFilter = this.activeFilter === filterType ? null : filterType;
    this.panelMode = this.activeFilter ? 'filter' : 'home';
    this.emit('filterchange', { filter: this.activeFilter });
  }

  setUserLocation(target) {
    this.userLocation = target;
    this.emit('locationchange', { target });
  }

  setRoute(routeObj, fromId = null, toId = null) {
    this.route = routeObj;
    this.routeFromId = fromId;
    this.routeToId = toId;
    this.syncURL();
    this.emit('routechange', { route: routeObj });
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
