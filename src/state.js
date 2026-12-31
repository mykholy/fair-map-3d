export class AppState extends EventTarget {
  constructor() {
    super();
    this.view = '3d'; // '3d' | '2d'
    this.themeMode = 'auto'; // 'auto' | 'light' | 'dark'
    this.resolvedTheme = 'light';
    this.lang = 'ar'; // 'ar' | 'en'
    this.query = '';
    this.activeTab = 'all'; // 'all' | 'publishers' | 'books' | 'facilities'
    this.activeFilter = null; // quick filter facility type
    this.selected = null; // { kind: 'booth'|'facility'|'zone', item }
    this.userLocation = null; // facility/gate/booth object representing current position
    this.route = null; // computed route object (single or multi-stop)
    this.routeFromId = null;
    this.routeToId = null;
    this.panelMode = 'home'; // 'home' | 'search' | 'filter' | 'detail' | 'route' | 'visit'
    this.visitList = []; // array of target IDs (booth code or facility id)
    this.visitStartId = 'gate-1';
    this.visitRoundTrip = false;
    this.data = null;
  }

  initFromURL(data) {
    this.data = data;
    const params = new URLSearchParams(window.location.search);

    const viewParam = params.get('view');
    if (viewParam === '2d' || viewParam === '3d') this.view = viewParam;

    const langParam = params.get('lang');
    if (langParam === 'en' || langParam === 'ar') this.lang = langParam;

    const themeParam = params.get('theme');
    if (themeParam === 'light' || themeParam === 'dark' || themeParam === 'auto') {
      this.themeMode = themeParam;
    }

    const q = params.get('q');
    if (q) this.query = q.trim();

    const from = params.get('from');
    const to = params.get('to');
    if (from) this.routeFromId = from;
    if (to) this.routeToId = to;

    const visit = params.get('visit');
    if (visit) {
      this.visitList = visit
        .split(',')
        .map(s => s.trim())
        .filter(id => this.resolveTarget(id));
    }
    const start = params.get('start');
    if (start && this.resolveTarget(start)) this.visitStartId = start;
    if (params.get('round') === '1') this.visitRoundTrip = true;

    // Default user location to Gate 1 if route/visit starts there
    this.userLocation = this.resolveTarget(from || 'gate-1');

    this.applyDOMAttributes();
  }

  resolveTarget(id) {
    if (!id || !this.data) return null;
    const upper = id.toUpperCase();
    const booth = this.data.booths.find(b => b.id === id || b.code.toUpperCase() === upper);
    if (booth) return { kind: 'booth', id: booth.id, item: booth };
    const fac = this.data.facilities.find(f => f.id === id || f.code?.toUpperCase() === upper);
    if (fac) return { kind: 'facility', id: fac.id, item: fac };
    const zone = this.data.venue.zones.find(z => z.id === id);
    if (zone) return { kind: 'zone', id: zone.id, item: zone };
    return null;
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
      params.delete('start');
      params.delete('round');
    }
    const qs = params.toString();
    const nextUrl = `${url.pathname}${qs ? `?${qs}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
  }

  emit(type, detail = {}) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  setView(view) {
    if (view !== '2d' && view !== '3d') return;
    if (this.view === view) return;
    this.view = view;
    this.applyDOMAttributes();
    this.syncURL();
    this.emit('viewchange', { view });
  }

  cycleTheme() {
    const order = ['auto', 'light', 'dark'];
    const idx = order.indexOf(this.themeMode);
    this.themeMode = order[(idx + 1) % order.length];
    this.applyDOMAttributes();
    this.emit('themechange', { mode: this.themeMode, resolved: this.resolvedTheme });
    return this.themeMode;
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
      this.syncURL();
      this.emit('visitchange', { visitList: this.visitList });
    }
  }

  removeFromVisit(targetId) {
    this.visitList = this.visitList.filter(id => id !== targetId);
    this.syncURL();
    this.emit('visitchange', { visitList: this.visitList });
  }

  moveVisitStop(index, delta) {
    const next = index + delta;
    if (next < 0 || next >= this.visitList.length) return;
    const copy = [...this.visitList];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    this.visitList = copy;
    this.syncURL();
    this.emit('visitchange', { visitList: this.visitList });
  }

  setVisitOrder(list) {
    this.visitList = list;
    this.syncURL();
    this.emit('visitchange', { visitList: this.visitList });
  }

  clearVisit() {
    this.visitList = [];
    this.syncURL();
    this.emit('visitchange', { visitList: this.visitList });
  }
}
