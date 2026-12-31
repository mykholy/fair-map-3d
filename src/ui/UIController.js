/**
 * UIController — Cohesive Desktop, Mobile Bottom-Sheet, Accessibility, Tour, Kiosk & Map Studio UI (Phases 10–14)
 */
import { t } from '../i18n.js';
import { generateQRSvg } from '../qr.js';
import { highlightText } from '../search/DiscoveryEngine.js';
import { BOOTH_TEMPLATES } from '../data/VenueSchema.js';

const QUICK_FILTERS = [
  { type: 'gate', svg: '<path d="M4 3h9v14H4v-2h7V5H4V3zm5 7l-3-3v2H2v2h4v2l3-3z"/>' },
  { type: 'restroom', svg: '<path d="M7 3a1.8 1.8 0 110 3.6A1.8 1.8 0 017 3zm6 0a1.8 1.8 0 110 3.6A1.8 1.8 0 0113 3zM5 8h4v5H8v4H6v-4H5V8zm6 0h4l1 5h-2v4h-2v-4h-2l1-5z"/>' },
  { type: 'prayer', svg: '<path d="M10 2c2 2.4 5 4 5 7v8H5V9c0-3 3-4.6 5-7zm0 4.2c-1.4 1.4-2.3 2.4-2.3 3.8v5h4.6v-5c0-1.4-.9-2.4-2.3-3.8z"/>' },
  { type: 'info', svg: '<path d="M10 2a8 8 0 100 16 8 8 0 000-16zm1 12H9V9h2v5zm0-7H9V5h2v2z"/>' },
  { type: 'cafe', svg: '<path d="M4 5h10v5.5a4 4 0 01-4 4H8a4 4 0 01-4-4V5zm10 1h1.8a1.8 1.8 0 010 3.6H14V6zM3 16h12v1.5H3V16z"/>' },
  { type: 'kids', svg: '<path d="M10 2.5a2.8 2.8 0 110 5.6 2.8 2.8 0 010-5.6zM5.5 11a4.5 4.5 0 019 0v5.5H12v-3H8v3H5.5V11z"/>' },
  { type: 'stage', svg: '<path d="M10 3a2.8 2.8 0 012.8 2.8v3a2.8 2.8 0 01-5.6 0v-3A2.8 2.8 0 0110 3zm-4.8 5.8h1.5a3.3 3.3 0 006.6 0h1.5a4.8 4.8 0 01-4 4.7V16h2.2v1.5H7V16h2.2v-2.5a4.8 4.8 0 01-4-4.7z"/>' },
  { type: 'workshop', svg: '<path d="M3 4h14v9H3V4zm2 2v5h10V6H5zm2 9h6v1.8H7V15z"/>' },
  { type: 'signing', svg: '<path d="M14.2 2.8l3 3L7 16H4v-3L14.2 2.8z"/>' },
];

const NEAREST_TYPES = [
  { type: 'restroom', color: '#0e7490', svg: QUICK_FILTERS[1].svg },
  { type: 'prayer', color: '#1e3a8a', svg: QUICK_FILTERS[2].svg },
  { type: 'info', color: '#1565d8', svg: QUICK_FILTERS[3].svg },
  { type: 'cafe', color: '#8d5b3c', svg: QUICK_FILTERS[4].svg },
  { type: 'gate', color: '#0b7a43', svg: QUICK_FILTERS[0].svg },
];

const SUGGESTED_QUERIES = {
  ar: ['A-12', 'A-26', 'جورس', 'رياض', 'C-43'],
  en: ['A-12', 'A-26', 'Jors', 'Riyadh', 'C-43'],
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ico(pathHtml, size = 15) {
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" fill="currentColor" aria-hidden="true">${pathHtml}</svg>`;
}

export class UIController {
  constructor({ state, data, searchEngine, router, map2d, map3d, studio, perfOverlay, analytics }) {
    this.state = state;
    this.data = data;
    this.searchEngine = searchEngine;
    this.router = router;
    this.map2d = map2d;
    this.map3d = map3d;
    this.studio = studio;
    this.perfOverlay = perfOverlay;
    this.analytics = analytics;

    this.searchResults = { publishers: [], facilities: [], sections: [], books: [], booksLoading: false, booksError: false };
    this.activeResultIdx = -1;
    this.stepsExpanded = false;
    this.studioValidation = null;
    this.toastTimer = null;
    this.kioskTimer = null;
    this.windowListeners = [];

    this.els = {
      panel: document.getElementById('panel'),
      sheetHandle: document.getElementById('sheetHandle'),
      q: document.getElementById('q'),
      clearSearchBtn: document.getElementById('clearSearchBtn'),
      filterStrip: document.getElementById('filterStrip'),
      panelBody: document.getElementById('panelBody'),
      langBtn: document.getElementById('langBtn'),
      mobileLangBtn: document.getElementById('mobileLangBtn'),
      mobileSettingsBtn: document.getElementById('mobileSettingsBtn'),
      settingsBtn: document.getElementById('settingsBtn'),
      openVisitBtn: document.getElementById('openVisitBtn'),
      openFacilitiesBtn: document.getElementById('openFacilitiesBtn'),
      visitBadge: document.getElementById('visitBadge'),
      legendBtn: document.getElementById('legendBtn'),
      legendPanel: document.getElementById('legendPanel'),
      floorSwitch: document.getElementById('floorSwitch'),
      desktopQrSvg: document.getElementById('desktopQrSvg'),
      facilitiesDialog: document.getElementById('facilitiesDialog'),
      routeQrDialog: document.getElementById('routeQrDialog'),
      visitQrDialog: document.getElementById('visitQrDialog'),
      locationQrDialog: document.getElementById('locationQrDialog'),
      tourBar: document.getElementById('tourBar'),
      fpBar: document.getElementById('fpBar'),
      srAnnouncer: document.getElementById('srAnnouncer'),
      toast: document.getElementById('toast'),
    };

    this.refreshSectionColors();
    this.bindStaticEvents();
    this.bindStateEvents();
    this.setupKioskIdleReset();
    this.renderStaticChrome();
    this.renderFloorSwitcher();
    this.renderDesktopQR();
    this.renderPanel();

    if (this.state.debugHud) {
      this.perfOverlay?.setEnabled(true);
    }
  }

  addWindowListener(type, fn, options) {
    window.addEventListener(type, fn, options);
    this.windowListeners.push({ type, fn, options });
  }

  recomputeActiveRoute() {
    const route = this.state.route;
    if (!route) return;
    if (route.isMultiStop) {
      const startT = this.state.resolveTarget(this.state.visitStartId) || this.state.resolveTarget('gate-1');
      const stopsT = this.state.visitList.map(id => this.state.resolveTarget(id));
      const allValid = Boolean(startT) && stopsT.length > 0 && stopsT.every(Boolean);
      const nextMulti = allValid
        ? this.router.computeMultiStopRoute(startT, stopsT, this.state.visitRoundTrip, this.state.lang, this.routeOptions())
        : null;
      this.state.setRoute(nextMulti);
    } else {
      const f = this.state.resolveTarget(this.state.routeFromId || route.from?.id);
      const dest = this.state.resolveTarget(this.state.routeToId || route.to?.id);
      if (f && dest) {
        const nextRoute = this.router.computeRoute(f, dest, this.state.lang, this.routeOptions());
        this.state.setRoute(nextRoute, nextRoute ? f.id : null, nextRoute ? dest.id : null);
      } else {
        this.state.setRoute(null);
      }
    }
  }

  refreshSectionColors() {
    this.secColors = new Map((this.data.venue.sections || []).map(s => [s.id, s.color]));
  }

  setData(newData) {
    this.data = newData;
    this.refreshSectionColors();
    this.renderFloorSwitcher();
    if (!this.els.legendPanel.hidden) this.renderLegend();
    this.renderPanel();
  }

  activeMap() {
    return this.state.view === '3d' ? this.map3d : this.map2d;
  }

  announceSR(msg) {
    if (this.els.srAnnouncer) this.els.srAnnouncer.textContent = msg;
  }

  showToast(msg) {
    this.els.toast.textContent = msg;
    this.els.toast.classList.add('show');
    this.announceSR(msg);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.els.toast.classList.remove('show'), 2500);
  }

  routeOptions() {
    return {
      accessibleOnly: this.state.accessibleOnly,
      closedEdges: this.state.closedEdges,
    };
  }

  // -------------------------------------------------------------------------
  // KIOSK MODE IDLE AUTO-RESET (Phase 12)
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
        this.state.setFloor('F1');
        this.state.setUserLocation(this.state.resolveTarget('gate-1'));
        this.state.panelMode = 'home';
        this.map3d.cameraCtrl.stopTour(false);
        if (this.map3d.cameraCtrl.mode === 'first-person') this.map3d.cameraCtrl.setMode('isometric', true);
        this.map2d.fitAll(true);
        this.map3d.fitAll(true);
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
  // STATIC DOM & MOBILE SHEET GESTURE EVENTS
  // -------------------------------------------------------------------------
  bindStaticEvents() {
    // Search input + keyboard arrow navigation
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
        const primaryBtn = card?.querySelector('[data-route-id], [data-focus-id]');
        primaryBtn?.click();
      }
    });

    this.els.clearSearchBtn.addEventListener('click', () => this.clearSearch());

    // Language & Settings (Desktop + Mobile Header)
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

    // 2D / 3D Switcher
    document.getElementById('btn2d').addEventListener('click', () => this.state.setView('2d'));
    document.getElementById('btn3d').addEventListener('click', () => this.state.setView('3d'));

    // Map Toolbar Controls
    document.getElementById('zin').addEventListener('click', () => this.activeMap().zoomBy(0.76));
    document.getElementById('zout').addEventListener('click', () => this.activeMap().zoomBy(1.3));
    document.getElementById('rotl').addEventListener('click', () => this.map3d.rotateBy(-Math.PI / 6));
    document.getElementById('rotr').addEventListener('click', () => this.map3d.rotateBy(Math.PI / 6));
    document.getElementById('topBtn').addEventListener('click', () => {
      const next = this.map3d.cameraCtrl.mode === 'top' ? 'isometric' : 'top';
      this.map3d.cameraCtrl.setMode(next, true);
    });
    document.getElementById('compassBtn').addEventListener('click', () => this.map3d.resetNorth());
    document.getElementById('resetBtn').addEventListener('click', () => {
      this.map2d.fitAll(true);
      this.map3d.fitAll(true);
    });

    // Fullscreen Toggle
    document.getElementById('fsBtn')?.addEventListener('click', () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    // Locate Me
    document.getElementById('locBtn').addEventListener('click', () => {
      const loc = this.state.userLocation || this.state.resolveTarget('gate-1');
      this.state.setUserLocation(loc);
      const [x, y] = this.state.getTargetCoords(loc);
      this.activeMap().flyTo(x, y, 36);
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

    // Mobile Bottom Sheet tap & touch-drag support!
    this.bindMobileSheetGestures();

    // Backdrop close on all native dialogs
    for (const dlg of [this.els.facilitiesDialog, this.els.routeQrDialog, this.els.visitQrDialog, this.els.locationQrDialog]) {
      dlg?.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
    }

    // Undo / Redo keyboard shortcuts in Map Studio
    this.addWindowListener('keydown', (e) => {
      if (this.state.panelMode !== 'studio') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        if (this.studio?.undo()) this.renderPanel();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        if (this.studio?.redo()) this.renderPanel();
      }
    });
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
    this.map3d.renderSearchHighlights([]);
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
      const is3D = detail.view === '3d';
      document.getElementById('btn2d').classList.toggle('active', !is3D);
      document.getElementById('btn3d').classList.toggle('active', is3D);
      this.map3d.scheduler.setEnabled(is3D);

      if (!is3D) {
        this.map2d.applyViewBox();
        if (this.state.route) this.map2d.fitPoints(this.state.route.points);
        else if (this.state.selected) {
          const [x, y] = this.state.getTargetCoords(this.state.selected);
          this.map2d.flyTo(x, y, 42);
        } else {
          this.map2d.fitAll(false);
        }
      } else {
        this.map3d.resize();
        this.map3d.requestRender();
      }
      this.renderDesktopQR();
      this.analytics?.track('view_switch', { view: detail.view });
    });

    this.state.addEventListener('floorchange', ({ detail }) => {
      this.map2d.setActiveFloor(detail.floorId);
      this.map3d.setActiveFloor(detail.floorId);
      this.renderFloorSwitcher();
      if (this.studio?.showNavGraph) this.map2d.renderStudioOverlay(true, this.state.closedEdges);
    });

    this.state.addEventListener('themechange', () => {
      this.map3d.applyTheme();
    });

    this.state.addEventListener('langchange', () => {
      this.renderStaticChrome();
      this.renderFloorSwitcher();
      this.map2d.updateLanguage();
      this.map3d.updateLanguage();
      if (this.state.route && !this.state.route.isMultiStop) {
        this.state.route = this.router.computeRoute(this.state.route.from, this.state.route.to, this.state.lang, this.routeOptions());
      }
      this.renderPanel();
      this.renderFirstPersonBar();
      if (!this.els.legendPanel.hidden) this.renderLegend();
      this.renderDesktopQR();
    });

    this.state.addEventListener('selectchange', ({ detail }) => {
      this.map2d.renderHighlight();
      this.map3d.renderHighlight();
      if (detail.target && detail.focusCamera) {
        const [x, y] = this.state.getTargetCoords(detail.target);
        this.map2d.flyTo(x, y, 40);
        this.map3d.flyTo(x, y, 30);
      }
      if (detail.target) this.analytics?.track('select_object', { kind: detail.target.kind, id: detail.target.id });
    });

    this.state.addEventListener('filterchange', () => {
      this.map2d.renderFilter();
      this.map3d.renderFilter();
      this.renderFilters();
      this.renderPanel();
    });

    this.state.addEventListener('locationchange', () => {
      this.map2d.renderUserLocation();
      this.map3d.renderUserLocation();
      this.renderPanel();
    });

    this.state.addEventListener('routechange', () => {
      this.map2d.renderRoute();
      this.map3d.renderRoute();
      if (this.state.route?.points?.length) {
        this.map2d.fitPoints(this.state.route.points);
        this.map3d.fitPoints(this.state.route.points);
        if (window.innerWidth <= 760) this.setMobileSheetState('nav-on');
      } else {
        this.map3d.cameraCtrl.stopTour(false);
        this.renderTourBar(this.map3d.cameraCtrl.getTourState());
      }
      this.renderDesktopQR();
      this.renderPanel();
    });

    this.state.addEventListener('visitchange', () => {
      this.updateVisitBadge();
      this.renderDesktopQR();
      this.renderPanel();
    });

    this.state.addEventListener('cameramodechange', ({ detail }) => {
      document.getElementById('topBtn')?.setAttribute('aria-pressed', String(detail.mode === 'top'));
      this.renderFirstPersonBar();
      if (this.state.panelMode === 'settings') this.renderSettingsView();
    });

    this.state.addEventListener('studioedgeclick', ({ detail }) => {
      if (this.studio) {
        this.studio.toggleEdgeClosed(detail.edgeId);
        this.map2d.renderStudioOverlay(this.studio.showNavGraph, this.state.closedEdges);
      }
    });
  }

  handleMapPointPick(x, y) {
    const pickRole = this.state.mapPickMode;
    this.state.mapPickMode = null;
    const customTarget = this.state.createCustomPointTarget(x, y, this.state.activeFloor || 'F1');

    if (pickRole === 'origin') {
      this.state.setUserLocation(customTarget);
      if (this.state.routeToId || this.state.selected) {
        const dest = this.state.resolveTarget(this.state.routeToId) || this.state.selected;
        if (dest) {
          this.state.panelMode = 'route';
          const r = this.router.computeRoute(customTarget, dest, this.state.lang, this.routeOptions());
          this.state.setRoute(r, customTarget.id, dest.id);
          return;
        }
      }
      this.renderPanel();
    }
  }

  // -------------------------------------------------------------------------
  // CHROME, FILTERS, FLOOR SWITCHER, TOUR & FIRST-PERSON BARS
  // -------------------------------------------------------------------------
  renderStaticChrome() {
    const lang = this.state.lang;
    const v = this.data.venue;
    document.title = lang === 'ar' ? `${v.subtitleAr} · ${v.nameAr}` : `${v.subtitleEn} · ${v.nameEn}`;
    document.getElementById('skipLink').textContent = t(lang, 'skipToSearch');
    document.getElementById('brandTitle').textContent = lang === 'ar' ? v.nameAr : v.nameEn;
    document.getElementById('brandSub').textContent = lang === 'ar' ? v.subtitleAr : v.subtitleEn;
    document.getElementById('mobileTitle').textContent = lang === 'ar' ? v.nameAr : v.nameEn;
    document.getElementById('mobileSub').textContent = lang === 'ar' ? v.subtitleAr : v.subtitleEn;
    this.els.langBtn.textContent = t(lang, 'langToggle');
    this.els.mobileLangBtn.textContent = t(lang, 'langShort');
    this.els.q.placeholder = t(lang, 'searchPlaceholder');
    this.els.clearSearchBtn.setAttribute('aria-label', t(lang, 'clearSearch'));
    this.els.filterStrip.setAttribute('aria-label', t(lang, 'quickFilters'));
    this.els.sheetHandle.setAttribute('aria-label', t(lang, 'expandPanel'));
    document.getElementById('visitBtnLabel').textContent = t(lang, 'myVisitList');
    document.getElementById('facilitiesBtnLabel').textContent = t(lang, 'facilitiesList');
    document.getElementById('legendBtnText').textContent = t(lang, 'mapKey');
    document.getElementById('desktopQrCaption').textContent = t(lang, 'scanForMobile');

    const setBtnLabel = (id, key) => {
      const b = document.getElementById(id);
      if (!b) return;
      const txt = t(lang, key);
      b.title = txt;
      b.setAttribute('aria-label', txt);
    };
    setBtnLabel('zin', 'zoomIn');
    setBtnLabel('zout', 'zoomOut');
    setBtnLabel('rotl', 'rotateLeft');
    setBtnLabel('rotr', 'rotateRight');
    setBtnLabel('topBtn', 'topView');
    setBtnLabel('compassBtn', 'resetNorth');
    setBtnLabel('locBtn', 'locateMe');
    setBtnLabel('themeBtn', 'themeToggle');
    setBtnLabel('resetBtn', 'showWholeFair');
    setBtnLabel('fsBtn', 'fullscreen');
    setBtnLabel('settingsBtn', 'settingsTitle');

    document.getElementById('btn2d').classList.toggle('active', this.state.view === '2d');
    document.getElementById('btn3d').classList.toggle('active', this.state.view === '3d');
    this.renderFilters();
    this.updateVisitBadge();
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
    this.els.filterStrip.innerHTML = QUICK_FILTERS.map(f => `
      <button type="button" class="chip-btn ${this.state.activeFilter === f.type ? 'active' : ''}" data-filter="${f.type}">
        ${ico(f.svg, 14)}
        <span>${esc(t(lang, `filters.${f.type}`))}</span>
      </button>
    `).join('');

    this.els.filterStrip.querySelectorAll('[data-filter]').forEach(btn => {
      btn.addEventListener('click', () => this.state.setFilter(btn.dataset.filter));
    });
  }

  renderTourBar(tourState) {
    if (!this.els.tourBar) return;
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
    if (!this.els.fpBar) return;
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
      this.map3d.cameraCtrl.setMode('perspective', true);
    });
  }

  updateVisitBadge() {
    const n = this.state.visitList.length;
    this.els.visitBadge.hidden = n === 0;
    this.els.visitBadge.textContent = String(n);
    this.els.openVisitBtn.classList.toggle('active', this.state.panelMode === 'visit');
    this.els.settingsBtn?.classList.toggle('active', this.state.panelMode === 'settings' || this.state.panelMode === 'studio');
  }

  renderDesktopQR() {
    this.els.desktopQrSvg.innerHTML = generateQRSvg(window.location.href, 96);
  }

  // -------------------------------------------------------------------------
  // SEARCH & ROUTING WORKFLOWS
  // -------------------------------------------------------------------------
  runSearch(rawQuery, isInitialDeepLink = false) {
    const trimmed = rawQuery.trim();
    this.state.setQuery(trimmed);

    if (!trimmed) {
      this.map2d.renderSearchHighlights([]);
      this.map3d.renderSearchHighlights([]);
      this.state.panelMode = 'home';
      this.renderPanel();
      return;
    }

    const instant = this.searchEngine.searchInstant(trimmed);
    this.searchResults = {
      publishers: instant.publishers,
      facilities: instant.facilities,
      sections: instant.sections,
      books: [],
      booksLoading: this.searchEngine.hasBookCatalog,
      booksError: false,
    };

    this.map2d.renderSearchHighlights(instant.publishers);
    this.map3d.renderSearchHighlights(instant.publishers);
    this.analytics?.track('search', { query: trimmed, instantHits: instant.publishers.length });

    if (instant.exactBooth && (isInitialDeepLink || instant.publishers.length === 1)) {
      this.searchEngine.saveRecentSearch(trimmed);
      const target = { kind: 'booth', id: instant.exactBooth.id, item: instant.exactBooth };
      this.state.setSelected(target, true);
      if (isInitialDeepLink) {
        this.startRouteTo(target);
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

  selectTarget(target, focusCamera = true) {
    this.state.setSelected(target, focusCamera);
    if (this.state.panelMode === 'studio') {
      this.renderStudioView();
      return;
    }
    this.state.panelMode = 'detail';
    this.renderPanel();
  }

  startRouteTo(toTarget) {
    const fromTarget = this.state.userLocation || this.state.resolveTarget('gate-1');
    this.state.setSelected(toTarget, false);
    this.state.panelMode = 'route';
    const route = this.router.computeRoute(fromTarget, toTarget, this.state.lang, this.routeOptions());
    this.state.setRoute(route, fromTarget.id, toTarget.id);
    this.analytics?.track('route_created', {
      from: fromTarget.id,
      to: toTarget.id,
      distance: route?.distance || 0,
      accessibleOnly: this.state.accessibleOnly,
    });
  }

  // -------------------------------------------------------------------------
  // PANEL VIEWS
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
    return this.renderHomeView();
  }

  renderWarningBanners() {
    if (!this.state.warnings?.length && !this.state.mapPickMode) return '';
    const lang = this.state.lang;
    let html = '';
    if (this.state.mapPickMode) {
      html += `<div class="banner-info">${esc(t(lang, 'pickOnMapPrompt'))}</div>`;
    }
    for (const w of (this.state.warnings || [])) {
      const msg = w.code === 'OFFLINE_CACHE_RESTORED' ? t(lang, 'offlineRestoredWarn') : t(lang, 'dataFallbackWarn');
      html += `<div class="banner-warn">${esc(msg)}</div>`;
    }
    return html;
  }

  renderHomeView() {
    const lang = this.state.lang;
    const loc = this.state.userLocation || this.state.resolveTarget('gate-1');
    const locName = this.state.getTargetName(loc);
    const recents = this.searchEngine.getRecentSearches();

    const suggestionsHtml = `
      <div class="chip-cloud">
        ${(recents.length > 0 ? recents : (SUGGESTED_QUERIES[lang] || SUGGESTED_QUERIES.ar)).map(q => `
          <button type="button" class="mini-chip" data-quick-q="${esc(q)}">${esc(q)}</button>
        `).join('')}
        ${recents.length > 0 ? `<button type="button" class="mini-chip muted" id="clearRecentsBtn">${esc(t(lang, 'clearRecent'))}</button>` : ''}
      </div>
    `;

    const nearestHtml = NEAREST_TYPES.map(nt => {
      const found = this.router.findNearestByType(loc, nt.type, this.routeOptions());
      const distTxt = found ? `${found.distance} ${t(lang, 'metersUnit')}` : '—';
      return `
        <button type="button" class="nearest-card" data-nearest-type="${nt.type}">
          <span class="nearest-ico" style="background:${nt.color}">${ico(nt.svg, 17)}</span>
          <span>${esc(t(lang, `nearestCards.${nt.type}`))}</span>
          <small>${esc(distTxt)}</small>
        </button>
      `;
    }).join('');

    const featuredZones = this.data.venue.zones
      .filter(z => ['stage', 'kids', 'companion', 'honor', 'author', 'signing', 'vip', 'reading'].includes(z.type))
      .slice(0, 8);
    const exploreHtml = featuredZones.map(z => `
      <button type="button" class="explore-card" style="--zc:${z.color}" data-zone-id="${z.id}">
        <span class="explore-dot"></span>
        <strong>${esc(lang === 'ar' ? z.nameAr : z.nameEn)}</strong>
      </button>
    `).join('');

    const sectionsHtml = (this.data.venue.sections || []).map(s => `
      <button type="button" class="sec-card" data-jump-sec="${s.id}">
        <span class="code-pill" style="--c:${s.color}">${esc(s.id)}</span>
        <span class="sec-card-meta">
          <strong>${esc(lang === 'ar' ? s.nameAr : s.nameEn)}</strong>
          <small>${esc(t(lang, 'boothCount', s.count))}</small>
        </span>
      </button>
    `).join('');

    this.els.panelBody.innerHTML = `
      ${this.renderWarningBanners()}
      <p class="hint-text">${esc(t(lang, 'searchHint'))}</p>
      ${suggestionsHtml}

      <div class="loc-banner">
        <div class="loc-meta">
          <span class="loc-dot-ico"></span>
          <div style="min-width:0">
            <small>${esc(t(lang, 'yourLocationNow'))}</small>
            <strong>${esc(locName)}</strong>
          </div>
        </div>
        <div style="display:flex;gap:5px;align-items:center;flex-shrink:0">
          <select id="changeLocSelect" aria-label="${esc(t(lang, 'change'))}" class="compact-select">
            ${this.data.venue.gates.filter(g => !g.emergency).map(g => `<option value="${g.id}" ${loc.id === g.id ? 'selected' : ''}>${esc(lang === 'ar' ? g.shortAr : g.shortEn)}</option>`).join('')}
          </select>
          <button type="button" class="mini-btn" id="pickLocMapBtn" title="${esc(t(lang, 'pickOnMap'))}">📍</button>
        </div>
      </div>

      <div>
        <h2 class="sec-heading">${esc(t(lang, 'nearestToYou'))}</h2>
        <div class="nearest-grid">${nearestHtml}</div>
      </div>

      <div>
        <h2 class="sec-heading">${esc(t(lang, 'exploreFair'))}</h2>
        <div class="explore-grid">${exploreHtml}</div>
      </div>

      <div>
        <h2 class="sec-heading">${esc(t(lang, 'publisherSections'))}</h2>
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
      if (target) this.state.setUserLocation(target);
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
          this.map3d.flyTo(sec.center[0], sec.center[1], 42);
        }
      });
    });
  }

  renderSearchView() {
    const lang = this.state.lang;
    const q = this.state.query;
    const { publishers, facilities, books, booksLoading, booksError } = this.searchResults;
    const showBooksTab = this.searchEngine.hasBookCatalog;
    const total = publishers.length + facilities.length + (showBooksTab ? books.length : 0);
    const tab = this.state.activeTab;

    let html = `
      <div class="tabs">
        <button type="button" class="tab-btn ${tab === 'all' ? 'active' : ''}" data-tab="all">${esc(t(lang, 'tabAll'))} (${total})</button>
        <button type="button" class="tab-btn ${tab === 'publishers' ? 'active' : ''}" data-tab="publishers">${esc(t(lang, 'tabPublishers'))} (${publishers.length})</button>
        ${showBooksTab ? `<button type="button" class="tab-btn ${tab === 'books' ? 'active' : ''}" data-tab="books">${esc(t(lang, 'tabBooks'))} (${books.length})</button>` : ''}
        <button type="button" class="tab-btn ${tab === 'facilities' ? 'active' : ''}" data-tab="facilities">${esc(t(lang, 'tabFacilities'))} (${facilities.length})</button>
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
      for (const b of publishers.slice(0, 30)) {
        const color = this.secColors.get(b.section) || '#1565d8';
        const inVisit = this.state.visitList.includes(b.id);
        const pubTitle = lang === 'ar' ? b.publisherAr : b.publisherEn;
        html += `
          <article class="card result-card" data-card-id="${esc(b.id)}">
            <div class="card-top">
              <div>
                <h3 class="card-title">${highlightText(pubTitle, q)}</h3>
                <p class="card-sub">${esc(lang === 'ar' ? b.categoryAr : b.categoryEn)} · ${esc(lang === 'ar' ? b.sizeLabelAr : b.sizeLabelEn)}</p>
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
        const color = boothObj ? (this.secColors.get(boothObj.section) || '#1565d8') : '#1565d8';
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
                ${note ? `<span class="note-tag">${esc(note)}</span>` : ''}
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
    }

    this.els.panelBody.innerHTML = html;
    this.bindCardActions();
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

  buildSelectedCardHTML(sel) {
    if (!sel) return '';
    const lang = this.state.lang;
    const item = sel.item;
    const inVisit = this.state.visitList.includes(sel.id);

    let title, subtitle, code, color, note = '';
    if (sel.kind === 'booth') {
      title = lang === 'ar' ? item.publisherAr : item.publisherEn;
      subtitle = `${lang === 'ar' ? `جناح · القسم ${item.section}` : `Booth · Section ${item.section}`} · ${lang === 'ar' ? item.sizeLabelAr : item.sizeLabelEn}`;
      code = item.code;
      color = this.secColors.get(item.section) || '#1565d8';
    } else {
      title = lang === 'ar' ? item.nameAr : item.nameEn;
      subtitle = t(lang, `filters.${item.type}`) || item.type;
      code = item.code || '★';
      color = item.color || '#0b7a43';
      note = lang === 'ar' ? (item.noteAr || '') : (item.noteEn || '');
    }

    return `
      <div class="card selected-card">
        <div class="card-top">
          <div>
            <p class="card-sub" style="margin:0 0 3px">${esc(subtitle)}</p>
            <h3 class="card-title" style="font-size:15px">${esc(title)}</h3>
          </div>
          <span class="code-pill" style="--c:${color}">${esc(code)}</span>
        </div>
        ${note ? `<span class="note-tag">${esc(note)}</span>` : ''}
        <div class="card-actions">
          <button type="button" class="btn-primary" data-route-id="${esc(sel.id)}">${esc(sel.kind === 'booth' ? t(lang, 'routeToBooth', code) : t(lang, 'routeToHere'))}</button>
          <button type="button" class="btn-secondary" data-visit-toggle="${esc(sel.id)}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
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

    if (route?.from?.kind === 'point') pushOption(route.from.id, this.state.getTargetName(route.from));
    if (route?.to?.kind === 'point') pushOption(route.to.id, this.state.getTargetName(route.to));
    for (const f of this.data.facilities) pushOption(f.id, lang === 'ar' ? f.nameAr : f.nameEn);
    for (const z of (this.data.venue?.zones || [])) pushOption(z.id, lang === 'ar' ? z.nameAr : z.nameEn);
    for (const b of this.data.booths) pushOption(b.id, `${b.code} · ${lang === 'ar' ? b.publisherAr : b.publisherEn}`);

    const fromId = route?.from?.id || this.state.routeFromId || 'gate-1';
    const toId = route?.to?.id || this.state.routeToId || '';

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
            <span class="ep-dot dest-dot"></span>
            <div style="flex:1;min-width:0">
              <small>${esc(t(lang, 'destinationLabel'))}</small>
              <select id="routeToSel" aria-label="${esc(t(lang, 'toLabel'))}">
                ${allTargets.map(o => `<option value="${esc(o.id)}" ${o.id === toId ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="endpoint-row">
            <span class="ep-dot orig-dot"></span>
            <div style="flex:1;min-width:0">
              <small>${esc(t(lang, 'originLabel'))}</small>
              <div style="display:flex;gap:5px">
                <select id="routeFromSel" aria-label="${esc(t(lang, 'fromLabel'))}">
                  ${allTargets.map(o => `<option value="${esc(o.id)}" ${o.id === fromId ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
                </select>
                <button type="button" class="mini-btn" id="routePickMapBtn" title="${esc(t(lang, 'pickOnMap'))}">📍</button>
              </div>
            </div>
          </div>
        </div>` : ''}

        <label class="check-row" style="font-size:12px">
          <input type="checkbox" id="a11yRouteChk" ${this.state.accessibleOnly ? 'checked' : ''} />
          <span>♿ ${esc(t(lang, 'accessibleRouteLabel'))}</span>
        </label>

        ${route ? `
        <div class="route-summary">
          <span>🚶 ${esc(t(lang, 'distanceApprox', route.distance, route.minutes))}</span>
        </div>

        <button type="button" class="btn-cta-mobile" id="mobileRouteQrBtn">
          ${esc(t(lang, 'continueOnMobile'))}
        </button>

        <div class="card-actions">
          ${this.state.view === '3d' ? `<button type="button" class="btn-secondary" id="startTourBtn">▶ ${esc(t(lang, 'guidedTourBtn'))}</button>` : ''}
          <button type="button" class="btn-secondary" id="copyRouteLinkBtn">${esc(t(lang, 'copyLink'))}</button>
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
        this.state.setSelected(dest, false);
        const r = this.router.computeRoute(f, dest, this.state.lang, this.routeOptions());
        this.state.setRoute(r, f.id, dest.id);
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
        const startT = this.state.resolveTarget(this.state.visitStartId) || this.state.resolveTarget('gate-1');
        const stopsT = this.state.visitList.map(id => this.state.resolveTarget(id)).filter(Boolean);
        this.state.setRoute(this.router.computeMultiStopRoute(startT, stopsT, this.state.visitRoundTrip, this.state.lang, this.routeOptions()));
      } else {
        recompute();
      }
    });

    this.els.panelBody.querySelector('#swapRouteBtn')?.addEventListener('click', () => {
      const f = this.state.resolveTarget(toId);
      const dest = this.state.resolveTarget(fromId);
      if (f && dest) {
        this.state.setSelected(dest, false);
        const r = this.router.computeRoute(f, dest, this.state.lang, this.routeOptions());
        this.state.setRoute(r, f.id, dest.id);
      }
    });

    const cancelRoute = () => {
      this.state.setRoute(null);
      this.state.setSelected(null, false);
      this.state.panelMode = 'home';
      if (window.innerWidth <= 760) this.setMobileSheetState('collapsed');
      this.renderPanel();
    };
    this.els.panelBody.querySelector('#cancelRouteBtn')?.addEventListener('click', cancelRoute);
    this.els.panelBody.querySelector('#cancelRouteTopBtn')?.addEventListener('click', cancelRoute);

    this.els.panelBody.querySelector('#mobileRouteQrBtn')?.addEventListener('click', () => {
      this.openQRDialog(this.els.routeQrDialog, t(lang, 'mobileRouteQRTitle'), t(lang, 'mobileRouteQRDesc'), window.location.href);
    });
    this.els.panelBody.querySelector('#startTourBtn')?.addEventListener('click', () => {
      this.map3d.cameraCtrl.startTour(route, 1.0);
    });
    this.els.panelBody.querySelector('#copyRouteLinkBtn')?.addEventListener('click', () => this.copyLink(window.location.href));
    this.els.panelBody.querySelector('.steps-accordion')?.addEventListener('toggle', (e) => {
      this.stepsExpanded = e.target.open;
    });

    this.els.panelBody.querySelectorAll('[data-step-idx]').forEach(li => {
      li.addEventListener('click', () => {
        const st = route?.steps[Number(li.dataset.stepIdx)];
        if (st?.pt) {
          if (st.pt[2] && st.pt[2] !== this.state.activeFloor) this.state.setFloor(st.pt[2]);
          this.activeMap().flyTo(st.pt[0], st.pt[1], 28);
        }
      });
    });

    this.bindCardActions();
  }

  renderVisitView() {
    const lang = this.state.lang;
    const startTarget = this.state.resolveTarget(this.state.visitStartId) || this.state.resolveTarget('gate-1');
    const stopTargets = this.state.visitList.map(id => this.state.resolveTarget(id)).filter(Boolean);
    const previewRoute = stopTargets.length > 0
      ? this.router.computeMultiStopRoute(startTarget, stopTargets, this.state.visitRoundTrip, lang, this.routeOptions())
      : null;

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0;font-size:14.5px;color:var(--ink)">${esc(t(lang, 'visitTitle'))} (${stopTargets.length})</h2>
        <button type="button" class="pill-btn" id="closeVisitBtn">${esc(t(lang, 'close'))}</button>
      </div>

      <div class="field-row">
        <label for="visitStartSel" style="min-width:74px">${esc(t(lang, 'visitStartPoint'))}</label>
        <select id="visitStartSel">
          ${this.data.venue.gates.filter(g => !g.emergency).map(g => `<option value="${g.id}" ${g.id === this.state.visitStartId ? 'selected' : ''}>${esc(lang === 'ar' ? g.nameAr : g.nameEn)}</option>`).join('')}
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
    this.els.panelBody.querySelector('#showVisitRouteBtn')?.addEventListener('click', () => {
      if (previewRoute) {
        this.state.panelMode = 'route';
        this.state.setRoute(previewRoute);
      }
    });
    this.els.panelBody.querySelector('#optimizeVisitBtn')?.addEventListener('click', () => {
      const optimized = this.router.optimizeVisitOrder(startTarget, stopTargets, this.state.visitRoundTrip, this.routeOptions());
      this.state.setVisitOrder(optimized.map(s => s.id));
      this.showToast(t(lang, 'visitOptimized'));
    });
    this.els.panelBody.querySelector('#removeVisitedBtn')?.addEventListener('click', () => {
      this.state.removeVisitedStops();
    });
    this.els.panelBody.querySelector('#visitQrBtn')?.addEventListener('click', () => {
      this.openQRDialog(this.els.visitQrDialog, t(lang, 'visitQRTitle'), t(lang, 'visitQRDesc'), window.location.href);
    });
    this.els.panelBody.querySelector('#clearVisitBtn')?.addEventListener('click', () => {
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
  // GRAPHICS, CAMERA MODES & ACCESSIBILITY SETTINGS VIEW
  // -------------------------------------------------------------------------
  renderSettingsView() {
    const lang = this.state.lang;
    const qMode = this.map3d.quality.mode;
    const camMode = this.map3d.cameraCtrl.mode;

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0;font-size:14.5px;color:var(--ink)">${esc(t(lang, 'settingsTitle'))}</h2>
        <button type="button" class="pill-btn" id="closeSettingsBtn">${esc(t(lang, 'close'))}</button>
      </div>

      <div class="card">
        <label class="sec-heading" for="qualityModeSel">${esc(t(lang, 'graphicsQuality'))}</label>
        <select id="qualityModeSel" class="full-select">
          <option value="auto" ${qMode === 'auto' ? 'selected' : ''}>${esc(t(lang, 'qualityAuto'))} — ${esc(this.map3d.quality.resolvedTier.toUpperCase())}</option>
          <option value="low" ${qMode === 'low' ? 'selected' : ''}>${esc(t(lang, 'qualityLow'))}</option>
          <option value="medium" ${qMode === 'medium' ? 'selected' : ''}>${esc(t(lang, 'qualityMedium'))}</option>
          <option value="high" ${qMode === 'high' ? 'selected' : ''}>${esc(t(lang, 'qualityHigh'))}</option>
          <option value="ultra" ${qMode === 'ultra' ? 'selected' : ''}>${esc(t(lang, 'qualityUltra'))}</option>
        </select>

        <label class="sec-heading" for="camModeSel" style="margin-top:8px">${esc(t(lang, 'cameraModeLabel'))}</label>
        <select id="camModeSel" class="full-select">
          <option value="isometric" ${camMode === 'isometric' ? 'selected' : ''}>${esc(t(lang, 'camIsometric'))}</option>
          <option value="top" ${camMode === 'top' ? 'selected' : ''}>${esc(t(lang, 'camTop'))}</option>
          <option value="perspective" ${camMode === 'perspective' ? 'selected' : ''}>${esc(t(lang, 'camPerspective'))}</option>
          <option value="closeup" ${camMode === 'closeup' ? 'selected' : ''}>${esc(t(lang, 'camCloseup'))}</option>
          <option value="first-person" ${camMode === 'first-person' ? 'selected' : ''}>${esc(t(lang, 'camFirstPerson'))}</option>
        </select>
      </div>

      <div class="card">
        <label class="check-row">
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
          <input type="checkbox" id="setPerfHudChk" ${this.perfOverlay?.enabled ? 'checked' : ''} />
          <span>⚡ ${esc(t(lang, 'perfHudLabel'))}</span>
        </label>
      </div>

      <button type="button" class="btn-primary" id="launchStudioBtn" style="padding:11px">
        🛠️ ${esc(t(lang, 'openStudioBtn'))}
      </button>
    `;

    this.els.panelBody.querySelector('#closeSettingsBtn')?.addEventListener('click', () => {
      this.state.panelMode = 'home';
      this.renderPanel();
    });
    this.els.panelBody.querySelector('#qualityModeSel')?.addEventListener('change', (e) => {
      this.state.qualityMode = e.target.value;
      this.map3d.quality.setMode(e.target.value);
      this.analytics?.track('quality_change', { mode: e.target.value });
      this.renderSettingsView();
    });
    this.els.panelBody.querySelector('#camModeSel')?.addEventListener('change', (e) => {
      this.state.setView('3d');
      const coords = this.state.selected ? this.state.getTargetCoords(this.state.selected) : null;
      this.map3d.cameraCtrl.setMode(e.target.value, true, coords);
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
    this.els.panelBody.querySelector('#setPerfHudChk')?.addEventListener('change', (e) => {
      this.state.debugHud = e.target.checked;
      this.perfOverlay?.setEnabled(e.target.checked);
    });
    this.els.panelBody.querySelector('#launchStudioBtn')?.addEventListener('click', () => {
      this.state.studioMode = true;
      this.state.panelMode = 'studio';
      this.renderPanel();
    });
  }

  // -------------------------------------------------------------------------
  // MAP STUDIO AUTHORING VIEW (Phase 14)
  // -------------------------------------------------------------------------
  renderStudioView() {
    if (!this.studio) return this.renderHomeView();
    const lang = this.state.lang;
    const selBooth = this.state.selected?.kind === 'booth' ? this.state.selected.item : null;
    const vReport = this.studioValidation || this.studio.validate();

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0;font-size:14px;color:var(--ink)">🛠️ ${esc(t(lang, 'studioTitle'))}</h2>
        <button type="button" class="pill-btn" id="closeStudioBtn">${esc(t(lang, 'close'))}</button>
      </div>

      <div class="card-actions">
        <button type="button" class="btn-secondary" id="stUndoBtn" ${this.studio.canUndo() ? '' : 'disabled'}>↩ ${esc(t(lang, 'studioUndo'))}</button>
        <button type="button" class="btn-secondary" id="stRedoBtn" ${this.studio.canRedo() ? '' : 'disabled'}>↪ ${esc(t(lang, 'studioRedo'))}</button>
        <button type="button" class="btn-primary" id="stAddBoothBtn">${esc(t(lang, 'studioAddBooth'))}</button>
        <button type="button" class="btn-secondary" id="stAddFacBtn">${esc(t(lang, 'studioAddFacility'))}</button>
      </div>

      <div class="card">
        <div class="field-row">
          <label for="stSnapSel">Grid Snap</label>
          <select id="stSnapSel" dir="ltr">
            <option value="0.5" ${this.studio.gridSnap === 0.5 ? 'selected' : ''}>0.5 m</option>
            <option value="1" ${this.studio.gridSnap === 1 ? 'selected' : ''}>1.0 m</option>
            <option value="0" ${this.studio.gridSnap === 0 ? 'selected' : ''}>Off</option>
          </select>
        </div>
        <label class="check-row">
          <input type="checkbox" id="stGraphChk" ${this.studio.showNavGraph ? 'checked' : ''} />
          <span>${esc(t(lang, 'studioToggleGraph'))} (2D)</span>
        </label>
      </div>

      ${selBooth ? `
      <form class="card" id="studioBoothForm">
        <strong style="font-size:13px">Edit Booth: ${esc(selBooth.code)}</strong>
        <div class="studio-grid">
          <label>Code <input name="code" value="${esc(selBooth.code)}" /></label>
          <label>Section
            <select name="section">
              ${this.data.venue.sections.map(s => `<option value="${s.id}" ${s.id === selBooth.section ? 'selected' : ''}>${s.id}</option>`).join('')}
            </select>
          </label>
          <label style="grid-column:span 2">Template
            <select name="template">
              ${Object.keys(BOOTH_TEMPLATES).map(k => `<option value="${k}" ${k === selBooth.template ? 'selected' : ''}>${k}</option>`).join('')}
            </select>
          </label>
          <label style="grid-column:span 2">Publisher (AR) <input name="publisherAr" value="${esc(selBooth.publisherAr)}" /></label>
          <label style="grid-column:span 2">Publisher (EN) <input name="publisherEn" value="${esc(selBooth.publisherEn)}" /></label>
          <label>X (m) <input type="number" step="0.5" name="x" value="${selBooth.x}" /></label>
          <label>Y (m) <input type="number" step="0.5" name="y" value="${selBooth.y}" /></label>
          <label>W (m) <input type="number" step="0.5" min="1.5" name="w" value="${selBooth.w}" /></label>
          <label>D (m) <input type="number" step="0.5" min="1.5" name="d" value="${selBooth.d}" /></label>
          <label>Rot (°) <input type="number" step="15" name="rotation" value="${selBooth.rotation || 0}" /></label>
        </div>
        <button type="submit" class="btn-primary">Apply Changes</button>
      </form>
      ` : `<div class="card"><p class="hint-text">${esc(t(lang, 'studioSelectHint'))}</p></div>`}

      <div class="card">
        <strong style="font-size:12.5px">Section Palette</strong>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          ${this.data.venue.sections.map(s => `
            <label style="display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:700">
              ${esc(s.id)}
              <input type="color" value="${esc(s.color)}" data-sec-color="${s.id}" style="width:24px;height:24px;border:0;padding:0;background:none;cursor:pointer" />
            </label>
          `).join('')}
        </div>
      </div>

      <div class="${vReport.valid ? 'banner-info' : 'banner-warn'}">
        ${vReport.valid
          ? `✅ Valid: 0 overlaps, 0 disconnected nodes (${this.data.booths.length} booths)`
          : `⚠️ Overlaps: ${vReport.overlaps.length} | Out-of-bounds: ${vReport.outOfBounds.length} | Disconnected nodes: ${vReport.disconnectedNodes.length}`}
      </div>

      <div class="card-actions">
        <button type="button" class="btn-secondary" id="stValidateBtn">✓ ${esc(t(lang, 'studioValidate'))}</button>
        <button type="button" class="btn-primary" id="stExportBtn">⬇ ${esc(t(lang, 'studioExport'))}</button>
        <label class="btn-secondary" style="cursor:pointer">
          ⬆ ${esc(t(lang, 'studioImport'))}
          <input type="file" id="stImportInput" accept="application/json" hidden />
        </label>
      </div>
    `;

    this.els.panelBody.querySelector('#closeStudioBtn')?.addEventListener('click', () => {
      this.state.studioMode = false;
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
      const code = this.studio.addBooth('A');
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
    this.els.panelBody.querySelector('#stSnapSel')?.addEventListener('change', (e) => {
      this.studio.gridSnap = Number(e.target.value);
    });
    this.els.panelBody.querySelector('#stGraphChk')?.addEventListener('change', (e) => {
      this.studio.showNavGraph = e.target.checked;
      if (e.target.checked) this.state.setView('2d');
      this.map2d.renderStudioOverlay(e.target.checked, this.state.closedEdges);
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

    this.els.panelBody.querySelector('#stExportBtn')?.addEventListener('click', () => {
      const json = this.studio.exportJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'venue-v2-export.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    this.els.panelBody.querySelector('#stImportInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        this.studioValidation = this.studio.importJSON(text);
        this.renderStudioView();
      } catch (err) {
        this.showToast(`Invalid JSON: ${err.message}`);
      }
    });
  }

  // -------------------------------------------------------------------------
  // SHARED CARD ACTIONS, LEGEND & DIALOGS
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
    this.els.panelBody.querySelectorAll('[data-focus-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = this.state.resolveTarget(btn.dataset.focusId);
        if (target) this.selectTarget(target, true);
      });
    });
    this.els.panelBody.querySelectorAll('[data-loc-qr]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.locQr;
        const shareUrl = new URL(window.location.href);
        shareUrl.search = `?q=${encodeURIComponent(id)}`;
        this.openQRDialog(
          this.els.locationQrDialog || this.els.routeQrDialog,
          `${t(this.state.lang, 'locationQRTitle')} (${id})`,
          t(this.state.lang, 'locationQRDesc'),
          shareUrl.toString()
        );
      });
    });
  }

  renderLegend() {
    const lang = this.state.lang;
    const { gates, sections, zones } = this.data.venue;

    this.els.legendPanel.innerHTML = `
      <div>
        <h4>${esc(t(lang, 'legendGates'))}</h4>
        <div class="legend-list">
          ${gates.map(g => `
            <button type="button" class="legend-item" data-leg-id="${g.id}">
              <span class="legend-left"><span class="swatch" style="background:${g.emergency ? '#d9534f' : 'var(--go)'}"></span>${esc(lang === 'ar' ? g.nameAr : g.nameEn)}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div>
        <h4>${esc(t(lang, 'legendSections'))}</h4>
        <div class="legend-list">
          ${sections.map(s => `
            <button type="button" class="legend-item" data-leg-sec="${s.id}">
              <span class="legend-left"><span class="swatch" style="background:${s.color}"></span>${esc(lang === 'ar' ? s.nameAr : s.nameEn)}</span>
              <span style="color:var(--ink-2);font-size:11px">${esc(t(lang, 'boothCount', s.count))}</span>
            </button>
          `).join('')}
        </div>
      </div>

      <div class="legend-item" style="cursor:default">
        <span class="legend-left"><span class="swatch-aisle"></span>${esc(t(lang, 'legendAisles'))}</span>
      </div>

      <div>
        <h4>${esc(t(lang, 'legendZones'))}</h4>
        <div class="legend-list">
          ${zones.slice(0, 12).map(z => `
            <button type="button" class="legend-item" data-leg-id="${z.id}">
              <span class="legend-left"><span class="swatch" style="background:${z.color}"></span>${esc(lang === 'ar' ? z.nameAr : z.nameEn)}</span>
            </button>
          `).join('')}
        </div>
      </div>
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
          this.map3d.flyTo(sec.center[0], sec.center[1], 42);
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
                    <div style="font-size:13px;font-weight:700">${esc(lang === 'ar' ? f.nameAr : f.nameEn)}</div>
                    ${(lang === 'ar' ? f.noteAr : f.noteEn) ? `<div style="font-size:11px;color:var(--ink-2)">${esc(lang === 'ar' ? f.noteAr : f.noteEn)}</div>` : ''}
                  </div>
                  <button type="button" class="btn-secondary" data-dlg-show="${esc(f.id)}">${esc(t(lang, 'showOnMap'))}</button>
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

  openQRDialog(dialogEl, title, desc, targetUrl) {
    const lang = this.state.lang;
    const url = targetUrl || window.location.href;
    dialogEl.innerHTML = `
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="pill-btn" data-close-dlg>${esc(t(lang, 'close'))}</button>
      </div>
      <div class="modal-body qr-modal-box">
        ${generateQRSvg(url, 196)}
        <p class="hint-text">${esc(desc)}</p>
        <button type="button" class="btn-primary" data-copy-link>${esc(t(lang, 'copyLink'))}</button>
      </div>
    `;
    dialogEl.querySelector('[data-close-dlg]').addEventListener('click', () => dialogEl.close());
    dialogEl.querySelector('[data-copy-link]').addEventListener('click', () => this.copyLink(url));
    dialogEl.showModal();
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
    clearTimeout(this.kioskTimer);
    clearTimeout(this.toastTimer);
    for (const { type, fn, options } of this.windowListeners) {
      window.removeEventListener(type, fn, options);
    }
    this.windowListeners = [];
  }
}
