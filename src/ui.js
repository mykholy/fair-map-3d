import { t } from './i18n.js';
import { generateQRSvg } from './qr.js';

const QUICK_FILTERS = [
  { type: 'gate', icon: '🚪' },
  { type: 'restroom', icon: '🚻' },
  { type: 'prayer', icon: '🕌' },
  { type: 'info', icon: 'ℹ️' },
  { type: 'cafe', icon: '☕' },
  { type: 'kids', icon: '🎈' },
  { type: 'stage', icon: '🎤' },
  { type: 'workshop', icon: '🛠️' },
  { type: 'signing', icon: '✍️' },
];

const NEAREST_TYPES = [
  { type: 'restroom', color: '#0d7a8c', icon: '🚻' },
  { type: 'prayer', color: '#273c75', icon: '🕌' },
  { type: 'info', color: '#1565d8', icon: 'ℹ️' },
  { type: 'cafe', color: '#8d5b3c', icon: '☕' },
  { type: 'gate', color: '#0b7a43', icon: '🚪' },
];

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class UIController {
  constructor({ state, data, searchEngine, router, map2d, map3d }) {
    this.state = state;
    this.data = data;
    this.searchEngine = searchEngine;
    this.router = router;
    this.map2d = map2d;
    this.map3d = map3d;

    this.searchResults = { publishers: [], facilities: [], books: [], booksLoading: false, booksError: false };
    this.toastTimer = null;

    this.els = {
      panel: document.getElementById('panel'),
      sheetHandle: document.getElementById('sheetHandle'),
      q: document.getElementById('q'),
      clearSearchBtn: document.getElementById('clearSearchBtn'),
      filterStrip: document.getElementById('filterStrip'),
      panelBody: document.getElementById('panelBody'),
      langBtn: document.getElementById('langBtn'),
      mobileLangBtn: document.getElementById('mobileLangBtn'),
      openVisitBtn: document.getElementById('openVisitBtn'),
      openFacilitiesBtn: document.getElementById('openFacilitiesBtn'),
      visitBadge: document.getElementById('visitBadge'),
      legendBtn: document.getElementById('legendBtn'),
      legendPanel: document.getElementById('legendPanel'),
      desktopQrSvg: document.getElementById('desktopQrSvg'),
      facilitiesDialog: document.getElementById('facilitiesDialog'),
      routeQrDialog: document.getElementById('routeQrDialog'),
      visitQrDialog: document.getElementById('visitQrDialog'),
      toast: document.getElementById('toast'),
    };

    this.secColors = new Map(data.venue.sections.map(s => [s.id, s.color]));

    this.bindStaticEvents();
    this.bindStateEvents();
    this.renderStaticChrome();
    this.renderDesktopQR();
    this.renderPanel();
  }

  activeMap() {
    return this.state.view === '3d' ? this.map3d : this.map2d;
  }

  showToast(msg) {
    this.els.toast.textContent = msg;
    this.els.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.els.toast.classList.remove('show'), 2400);
  }

  bindStaticEvents() {
    // Search input
    this.els.q.addEventListener('input', () => {
      const val = this.els.q.value;
      this.els.clearSearchBtn.hidden = !val;
      this.runSearch(val);
    });

    this.els.clearSearchBtn.addEventListener('click', () => {
      this.els.q.value = '';
      this.els.clearSearchBtn.hidden = true;
      this.state.setQuery('');
      this.state.activeFilter = null;
      this.state.panelMode = 'home';
      this.renderFilters();
      this.renderPanel();
    });

    // Language toggle
    const onLang = () => this.state.toggleLang();
    this.els.langBtn.addEventListener('click', onLang);
    this.els.mobileLangBtn.addEventListener('click', onLang);

    // 2D / 3D Switcher
    document.getElementById('btn2d').addEventListener('click', () => this.state.setView('2d'));
    document.getElementById('btn3d').addEventListener('click', () => this.state.setView('3d'));

    // Map Controls
    document.getElementById('zin').addEventListener('click', () => this.activeMap().zoomBy(0.76));
    document.getElementById('zout').addEventListener('click', () => this.activeMap().zoomBy(1.3));
    document.getElementById('rotl').addEventListener('click', () => this.map3d.rotateBy(-Math.PI / 6));
    document.getElementById('rotr').addEventListener('click', () => this.map3d.rotateBy(Math.PI / 6));
    document.getElementById('topBtn').addEventListener('click', () => this.map3d.setTopView());
    document.getElementById('compassBtn').addEventListener('click', () => this.map3d.resetNorth());
    document.getElementById('resetBtn').addEventListener('click', () => {
      this.map2d.fitAll(true);
      this.map3d.fitAll(true);
    });

    // Locate me
    document.getElementById('locBtn').addEventListener('click', () => {
      const gate1 = this.state.resolveTarget('gate-1');
      this.state.setUserLocation(gate1);
      const [x, y] = this.state.getTargetCoords(gate1);
      this.activeMap().flyTo(x, y, 42);
      this.showToast(`${t(this.state.lang, 'yourLocationNow')}: ${this.state.getTargetName(gate1)}`);
    });

    // Theme 3-state cycle
    document.getElementById('themeBtn').addEventListener('click', () => {
      const mode = this.state.cycleTheme();
      const key = mode === 'auto' ? 'themeAuto' : (mode === 'dark' ? 'themeDark' : 'themeLight');
      this.showToast(t(this.state.lang, key));
    });

    // Legend toggle
    this.els.legendBtn.addEventListener('click', () => {
      const open = this.els.legendPanel.hidden;
      this.els.legendPanel.hidden = !open;
      this.els.legendBtn.setAttribute('aria-expanded', String(open));
      if (open) this.renderLegend();
    });

    // Visit Plan & Facilities Modal
    this.els.openVisitBtn.addEventListener('click', () => {
      this.state.panelMode = this.state.panelMode === 'visit' ? 'home' : 'visit';
      this.renderPanel();
    });
    this.els.openFacilitiesBtn.addEventListener('click', () => this.openFacilitiesDialog());

    // Mobile Bottom Sheet Handle cycle: normal -> expanded -> collapsed
    this.els.sheetHandle.addEventListener('click', () => {
      const p = this.els.panel;
      if (p.classList.contains('expanded')) {
        p.classList.remove('expanded');
        p.classList.add('collapsed');
      } else if (p.classList.contains('collapsed')) {
        p.classList.remove('collapsed');
      } else {
        p.classList.add('expanded');
      }
    });

    // Close modals when clicking backdrop
    for (const dlg of [this.els.facilitiesDialog, this.els.routeQrDialog, this.els.visitQrDialog]) {
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
    }
  }

  bindStateEvents() {
    this.state.addEventListener('viewchange', ({ detail }) => {
      document.getElementById('btn2d').classList.toggle('active', detail.view === '2d');
      document.getElementById('btn3d').classList.toggle('active', detail.view === '3d');
      if (detail.view === '2d') {
        this.map2d.applyViewBox();
        if (this.state.route) this.map2d.fitPoints(this.state.route.points);
        else if (this.state.selected) {
          const [x, y] = this.state.getTargetCoords(this.state.selected);
          this.map2d.flyTo(x, y, 44);
        } else {
          this.map2d.fitAll(false);
        }
      } else {
        this.map3d.resize();
        this.map3d.projectLabels();
        this.map3d.requestRender();
      }
      this.renderDesktopQR();
    });

    this.state.addEventListener('themechange', () => {
      this.map3d.applyTheme();
    });

    this.state.addEventListener('langchange', () => {
      this.renderStaticChrome();
      this.map2d.updateLanguage();
      this.map3d.updateLanguage();
      if (this.state.route && !this.state.route.isMultiStop) {
        const refreshed = this.router.computeRoute(this.state.route.from, this.state.route.to, this.state.lang);
        this.state.route = refreshed;
      }
      this.renderPanel();
      if (!this.els.legendPanel.hidden) this.renderLegend();
      this.renderDesktopQR();
    });

    this.state.addEventListener('selectchange', ({ detail }) => {
      this.map2d.renderHighlight();
      this.map3d.renderHighlight();
      if (detail.target && detail.focusCamera) {
        const [x, y] = this.state.getTargetCoords(detail.target);
        this.map2d.flyTo(x, y, 42);
        this.map3d.flyTo(x, y, 32);
      }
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
      }
      this.renderDesktopQR();
      this.renderPanel();
    });

    this.state.addEventListener('visitchange', () => {
      this.updateVisitBadge();
      this.renderDesktopQR();
      this.renderPanel();
    });
  }

  renderStaticChrome() {
    const lang = this.state.lang;
    const v = this.data.venue;
    document.title = lang === 'ar'
      ? `${v.subtitleAr} · ${v.nameAr}`
      : `${v.subtitleEn} · ${v.nameEn}`;
    document.getElementById('skipLink').textContent = t(lang, 'skipToSearch');
    document.getElementById('brandTitle').textContent = lang === 'ar' ? v.nameAr : v.nameEn;
    document.getElementById('brandSub').textContent = lang === 'ar' ? v.subtitleAr : v.subtitleEn;
    document.getElementById('mobileTitle').textContent = lang === 'ar' ? v.nameAr : v.nameEn;
    document.getElementById('mobileSub').textContent = lang === 'ar' ? v.subtitleAr : v.subtitleEn;
    this.els.langBtn.textContent = t(lang, 'langToggle');
    this.els.mobileLangBtn.textContent = t(lang, 'langShort');
    this.els.q.placeholder = t(lang, 'searchPlaceholder');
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
    document.getElementById('btn2d').classList.toggle('active', this.state.view === '2d');
    document.getElementById('btn3d').classList.toggle('active', this.state.view === '3d');
    this.renderFilters();
    this.updateVisitBadge();
  }

  renderFilters() {
    const lang = this.state.lang;
    this.els.filterStrip.innerHTML = QUICK_FILTERS.map(f => `
      <button type="button" class="chip-btn ${this.state.activeFilter === f.type ? 'active' : ''}" data-filter="${f.type}">
        <span aria-hidden="true">${f.icon}</span>
        <span>${esc(t(lang, `filters.${f.type}`))}</span>
      </button>
    `).join('');

    this.els.filterStrip.querySelectorAll('[data-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.setFilter(btn.dataset.filter);
      });
    });
  }

  updateVisitBadge() {
    const n = this.state.visitList.length;
    this.els.visitBadge.hidden = n === 0;
    this.els.visitBadge.textContent = String(n);
    this.els.openVisitBtn.classList.toggle('active', this.state.panelMode === 'visit');
  }

  renderDesktopQR() {
    this.els.desktopQrSvg.innerHTML = generateQRSvg(window.location.href, 96);
  }

  // --- SEARCH FLOW ---
  runSearch(rawQuery, isInitialDeepLink = false) {
    const trimmed = rawQuery.trim();
    this.state.setQuery(trimmed);

    if (!trimmed) {
      this.state.panelMode = 'home';
      this.renderPanel();
      return;
    }

    const instant = this.searchEngine.searchInstant(trimmed);
    this.searchResults = {
      publishers: instant.publishers,
      facilities: instant.facilities,
      books: [],
      booksLoading: true,
      booksError: false,
    };

    // Exact single-booth query (e.g., ?q=A-12) highlights booth, frames camera & opens route/detail!
    if (instant.exactBooth && (isInitialDeepLink || instant.publishers.length === 1)) {
      const target = { kind: 'booth', id: instant.exactBooth.id, item: instant.exactBooth };
      this.state.setSelected(target, true);
      if (isInitialDeepLink) {
        this.startRouteTo(target, false);
        return;
      }
    }

    this.state.panelMode = 'search';
    this.state.activeTab = 'all';
    this.renderPanel();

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

  selectTarget(target, focusCamera = true) {
    this.state.setSelected(target, focusCamera);
    this.state.panelMode = 'detail';
    this.renderPanel();
  }

  startRouteTo(toTarget, autoCompute = true) {
    const fromTarget = this.state.userLocation || this.state.resolveTarget('gate-1');
    this.state.setSelected(toTarget, true);
    this.state.panelMode = 'route';
    this.state.routeFromId = fromTarget.id;
    this.state.routeToId = toTarget.id;
    if (autoCompute) {
      const route = this.router.computeRoute(fromTarget, toTarget, this.state.lang);
      this.state.setRoute(route, fromTarget.id, toTarget.id);
    } else {
      const route = this.router.computeRoute(fromTarget, toTarget, this.state.lang);
      this.state.setRoute(route, fromTarget.id, toTarget.id);
    }
  }

  // --- MAIN PANEL RENDERER ---
  renderPanel() {
    this.updateVisitBadge();
    const mode = this.state.panelMode;
    if (mode === 'search') return this.renderSearchView();
    if (mode === 'filter') return this.renderFilterView();
    if (mode === 'detail') return this.renderDetailView();
    if (mode === 'route') return this.renderRouteView();
    if (mode === 'visit') return this.renderVisitView();
    return this.renderHomeView();
  }

  renderHomeView() {
    const lang = this.state.lang;
    const loc = this.state.userLocation || this.state.resolveTarget('gate-1');
    const locName = this.state.getTargetName(loc);

    const nearestHtml = NEAREST_TYPES.map(nt => {
      const found = this.router.findNearestByType(loc, nt.type);
      const distTxt = found ? `${found.distance} ${t(lang, 'metersUnit')}` : '';
      return `
        <button type="button" class="nearest-card" data-nearest-type="${nt.type}">
          <span class="nearest-ico" style="background:${nt.color}">${nt.icon}</span>
          <span>${esc(t(lang, `nearestCards.${nt.type}`))}</span>
          <small>${esc(distTxt)}</small>
        </button>
      `;
    }).join('');

    const featuredZones = this.data.venue.zones.filter(z => ['stage', 'kids', 'signing', 'reading'].includes(z.type));
    const exploreHtml = featuredZones.map(z => `
      <button type="button" class="explore-card" style="--zc:${z.color}" data-zone-id="${z.id}">
        <span class="explore-dot"></span>
        <strong>${esc(lang === 'ar' ? z.nameAr : z.nameEn)}</strong>
      </button>
    `).join('');

    this.els.panelBody.innerHTML = `
      <p class="hint-text">${esc(t(lang, 'searchHint'))}</p>
      <div class="loc-banner">
        <div class="loc-meta">
          <span class="loc-dot-ico"></span>
          <div>
            <small>${esc(t(lang, 'yourLocationNow'))}</small>
            <strong>${esc(locName)}</strong>
          </div>
        </div>
        <select id="changeLocSelect" aria-label="${esc(t(lang, 'change'))}" style="max-width:118px;border:1px solid var(--line);border-radius:8px;padding:4px 6px;background:var(--glass-strong);font-size:11.5px;">
          ${this.data.venue.gates.map(g => `<option value="${g.id}" ${loc.id === g.id ? 'selected' : ''}>${esc(lang === 'ar' ? g.shortAr : g.shortEn)}</option>`).join('')}
        </select>
      </div>

      <div>
        <h2 class="sec-heading">${esc(t(lang, 'nearestToYou'))}</h2>
        <div class="nearest-grid">${nearestHtml}</div>
      </div>

      <div>
        <h2 class="sec-heading">${esc(t(lang, 'exploreFair'))}</h2>
        <div class="explore-grid">${exploreHtml}</div>
      </div>
    `;

    this.els.panelBody.querySelector('#changeLocSelect')?.addEventListener('change', (e) => {
      const target = this.state.resolveTarget(e.target.value);
      if (target) this.state.setUserLocation(target);
    });

    this.els.panelBody.querySelectorAll('[data-nearest-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        const res = this.router.findNearestByType(loc, btn.dataset.nearestType);
        if (res) this.startRouteTo({ kind: 'facility', id: res.facility.id, item: res.facility });
      });
    });

    this.els.panelBody.querySelectorAll('[data-zone-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = this.state.resolveTarget(btn.dataset.zoneId);
        if (target) this.selectTarget(target, true);
      });
    });
  }

  renderSearchView() {
    const lang = this.state.lang;
    const { publishers, facilities, books, booksLoading, booksError } = this.searchResults;
    const total = publishers.length + facilities.length + books.length;
    const tab = this.state.activeTab;

    let html = `
      <div class="tabs">
        <button type="button" class="tab-btn ${tab === 'all' ? 'active' : ''}" data-tab="all">${esc(t(lang, 'tabAll'))} (${total})</button>
        <button type="button" class="tab-btn ${tab === 'publishers' ? 'active' : ''}" data-tab="publishers">${esc(t(lang, 'tabPublishers'))} (${publishers.length})</button>
        <button type="button" class="tab-btn ${tab === 'books' ? 'active' : ''}" data-tab="books">${esc(t(lang, 'tabBooks'))} (${books.length})</button>
        <button type="button" class="tab-btn ${tab === 'facilities' ? 'active' : ''}" data-tab="facilities">${esc(t(lang, 'tabFacilities'))} (${facilities.length})</button>
      </div>
    `;

    if (booksLoading) {
      html += `<div class="banner-info">⏳ ${esc(t(lang, 'searchingBooks'))}</div>`;
    }
    if (booksError) {
      html += `<div class="banner-warn">⚠️ ${esc(t(lang, 'booksFallback'))}</div>`;
    }

    if (total === 0 && !booksLoading) {
      html += `<div class="card"><p class="hint-text">${esc(t(lang, 'noResults', this.state.query))}</p></div>`;
    }

    if (tab === 'all' || tab === 'publishers') {
      for (const b of publishers.slice(0, 25)) {
        const color = this.secColors.get(b.section) || '#1565d8';
        const inVisit = this.state.visitList.includes(b.id);
        html += `
          <article class="card">
            <div class="card-top">
              <div>
                <h3 class="card-title">${esc(lang === 'ar' ? b.publisherAr : b.publisherEn)}</h3>
                <p class="card-sub">${esc(lang === 'ar' ? b.categoryAr : b.categoryEn)} · ${esc(lang === 'ar' ? b.sizeLabelAr : b.sizeLabelEn)}</p>
              </div>
              <span class="code-pill" style="--c:${color}">${esc(b.code)}</span>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-primary" data-route-id="${b.id}">${esc(t(lang, 'routeToBooth', b.code))}</button>
              <button type="button" class="btn-secondary" data-visit-toggle="${b.id}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
              <button type="button" class="btn-secondary" data-focus-id="${b.id}">${esc(t(lang, 'showOnMap'))}</button>
            </div>
          </article>
        `;
      }
    }

    if (tab === 'all' || tab === 'books') {
      for (const bk of books) {
        const firstBoothCode = bk.booths[0];
        const boothObj = this.data.booths.find(b => b.code === firstBoothCode);
        const color = boothObj ? (this.secColors.get(boothObj.section) || '#1565d8') : '#1565d8';
        const inVisit = boothObj && this.state.visitList.includes(boothObj.id);
        html += `
          <article class="card">
            <div class="card-top">
              <div>
                <span class="note-tag" style="background:var(--surface);color:var(--ink-2)">${esc(t(lang, 'bookUnconfirmed'))}</span>
                <h3 class="card-title" style="margin-top:5px">${esc(lang === 'ar' ? bk.titleAr : bk.titleEn)}</h3>
                <p class="card-sub">${esc(lang === 'ar' ? bk.authorAr : bk.authorEn)} · ISBN ${esc(bk.isbn)}</p>
                <p class="card-sub">${esc(t(lang, 'availableAtPublishers', bk.booths.length))}${boothObj ? ` · ${esc(lang === 'ar' ? boothObj.publisherAr : boothObj.publisherEn)}` : ''}</p>
              </div>
              <span class="code-pill" style="--c:${color}">${esc(firstBoothCode)}</span>
            </div>
            ${boothObj ? `
            <div class="card-actions">
              <button type="button" class="btn-primary" data-route-id="${boothObj.id}">${esc(t(lang, 'routeToBooth', boothObj.code))}</button>
              <button type="button" class="btn-secondary" data-visit-toggle="${boothObj.id}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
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
          <article class="card">
            <div class="card-top">
              <div>
                <h3 class="card-title">${esc(lang === 'ar' ? f.nameAr : f.nameEn)}</h3>
                ${note ? `<span class="note-tag">${esc(note)}</span>` : ''}
              </div>
              <span class="code-pill" style="--c:#0b7a43">${esc(f.code)}</span>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-primary" data-route-id="${f.id}">${esc(t(lang, 'routeToHere'))}</button>
              <button type="button" class="btn-secondary" data-visit-toggle="${f.id}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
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
            <button type="button" class="btn-primary" data-route-id="${fac.id}">${esc(t(lang, 'routeToHere'))}</button>
            <button type="button" class="btn-secondary" data-visit-toggle="${fac.id}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
            <button type="button" class="btn-secondary" data-focus-id="${fac.id}">${esc(t(lang, 'locationCode'))}: ${esc(fac.code)}</button>
          </div>
        </article>
      `;
    }

    this.els.panelBody.innerHTML = html;
    this.els.panelBody.querySelector('#clearFilterBtn')?.addEventListener('click', () => {
      this.state.setFilter(fType);
    });
    this.bindCardActions();
  }

  renderDetailView() {
    const lang = this.state.lang;
    const sel = this.state.selected;
    if (!sel) return this.renderHomeView();
    const item = sel.item;
    const inVisit = this.state.visitList.includes(sel.id);

    let title, subtitle, code, color, note = '';
    if (sel.kind === 'booth') {
      title = lang === 'ar' ? item.publisherAr : item.publisherEn;
      subtitle = `${lang === 'ar' ? item.categoryAr : item.categoryEn} · ${lang === 'ar' ? item.sizeLabelAr : item.sizeLabelEn}`;
      code = item.code;
      color = this.secColors.get(item.section) || '#1565d8';
    } else {
      title = lang === 'ar' ? item.nameAr : item.nameEn;
      subtitle = item.type;
      code = item.code || '★';
      color = item.color || '#0b7a43';
      note = lang === 'ar' ? (item.noteAr || '') : (item.noteEn || '');
    }

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <span class="code-pill" style="--c:${color}">${esc(code)}</span>
        <button type="button" class="pill-btn" id="closeDetailBtn">${esc(t(lang, 'close'))}</button>
      </div>
      <div class="card">
        <h2 class="card-title" style="font-size:15.5px">${esc(title)}</h2>
        <p class="card-sub">${esc(subtitle)}</p>
        ${note ? `<span class="note-tag">${esc(note)}</span>` : ''}
        <div class="card-actions" style="margin-top:6px">
          <button type="button" class="btn-primary" data-route-id="${sel.id}">${esc(sel.kind === 'booth' ? t(lang, 'routeToBooth', code) : t(lang, 'routeToHere'))}</button>
          <button type="button" class="btn-secondary" data-visit-toggle="${sel.id}">${esc(inVisit ? t(lang, 'inVisitList') : t(lang, 'addToVisit'))}</button>
        </div>
      </div>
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
    const allOrigins = [
      ...this.data.facilities.map(f => ({ id: f.id, label: lang === 'ar' ? f.nameAr : f.nameEn })),
      ...this.data.booths.map(b => ({ id: b.id, label: `${b.code} · ${lang === 'ar' ? b.publisherAr : b.publisherEn}` })),
    ];

    const fromId = route?.from?.id || this.state.routeFromId || 'gate-1';
    const toId = route?.to?.id || this.state.routeToId || '';

    const stepIcons = { start: '🟢', straight: '⬆️', right: '↪️', left: '↩️', arrive: '📍', stop: '🚩' };

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0;font-size:14.5px;color:var(--ink)">${esc(t(lang, 'routeTitle'))}</h2>
        <div style="display:flex;gap:6px">
          ${!route?.isMultiStop ? `<button type="button" class="pill-btn" id="swapRouteBtn">⇅ ${esc(t(lang, 'swap'))}</button>` : ''}
          <button type="button" class="pill-btn" id="cancelRouteBtn">${esc(t(lang, 'cancelRoute'))}</button>
        </div>
      </div>

      ${!route?.isMultiStop ? `
      <div class="route-fields">
        <div class="field-row">
          <label for="routeFromSel">${esc(t(lang, 'fromLabel'))}</label>
          <select id="routeFromSel">
            ${allOrigins.map(o => `<option value="${o.id}" ${o.id === fromId ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
          </select>
        </div>
        <div class="field-row">
          <label for="routeToSel">${esc(t(lang, 'toLabel'))}</label>
          <select id="routeToSel">
            ${allOrigins.map(o => `<option value="${o.id}" ${o.id === toId ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
          </select>
        </div>
      </div>` : ''}

      ${route ? `
      <div class="route-summary">
        🚶 ${esc(t(lang, 'distanceApprox', route.distance, route.minutes))}
      </div>
      <div class="card-actions">
        <button type="button" class="btn-primary" id="mobileRouteQrBtn">📱 ${esc(t(lang, 'continueOnMobile'))}</button>
        <button type="button" class="btn-secondary" id="copyRouteLinkBtn">🔗 ${esc(t(lang, 'copyLink'))}</button>
      </div>
      <div>
        <h3 class="sec-heading">${esc(t(lang, 'stepsTitle'))}</h3>
        <ol class="steps-list">
          ${route.steps.map((st, idx) => `
            <li class="step-item" data-step-idx="${idx}">
              <span class="step-ico">${st.stopNum ? st.stopNum : (stepIcons[st.icon] || '•')}</span>
              <span>${esc(st.text)}</span>
            </li>
          `).join('')}
        </ol>
      </div>` : ''}
    `;

    const recompute = () => {
      const f = this.state.resolveTarget(this.els.panelBody.querySelector('#routeFromSel')?.value);
      const dest = this.state.resolveTarget(this.els.panelBody.querySelector('#routeToSel')?.value);
      if (f && dest) {
        this.state.setSelected(dest, false);
        const r = this.router.computeRoute(f, dest, this.state.lang);
        this.state.setRoute(r, f.id, dest.id);
      }
    };

    this.els.panelBody.querySelector('#routeFromSel')?.addEventListener('change', recompute);
    this.els.panelBody.querySelector('#routeToSel')?.addEventListener('change', recompute);
    this.els.panelBody.querySelector('#swapRouteBtn')?.addEventListener('click', () => {
      const f = this.state.resolveTarget(toId);
      const dest = this.state.resolveTarget(fromId);
      if (f && dest) {
        this.state.setSelected(dest, false);
        const r = this.router.computeRoute(f, dest, this.state.lang);
        this.state.setRoute(r, f.id, dest.id);
      }
    });
    this.els.panelBody.querySelector('#cancelRouteBtn')?.addEventListener('click', () => {
      this.state.setRoute(null);
      this.state.setSelected(null, false);
      this.state.panelMode = 'home';
      this.renderPanel();
    });
    this.els.panelBody.querySelector('#mobileRouteQrBtn')?.addEventListener('click', () => {
      this.openQRDialog(this.els.routeQrDialog, t(lang, 'mobileRouteQRTitle'), t(lang, 'mobileRouteQRDesc'));
    });
    this.els.panelBody.querySelector('#copyRouteLinkBtn')?.addEventListener('click', () => this.copyCurrentLink());

    this.els.panelBody.querySelectorAll('[data-step-idx]').forEach(li => {
      li.addEventListener('click', () => {
        const st = route?.steps[Number(li.dataset.stepIdx)];
        if (st?.pt) this.activeMap().flyTo(st.pt[0], st.pt[1], 32);
      });
    });
  }

  renderVisitView() {
    const lang = this.state.lang;
    const startTarget = this.state.resolveTarget(this.state.visitStartId) || this.state.resolveTarget('gate-1');
    const stopTargets = this.state.visitList.map(id => this.state.resolveTarget(id)).filter(Boolean);
    const previewRoute = stopTargets.length > 0
      ? this.router.computeMultiStopRoute(startTarget, stopTargets, this.state.visitRoundTrip, lang)
      : null;

    this.els.panelBody.innerHTML = `
      <div class="route-header">
        <h2 class="sec-heading" style="margin:0;font-size:14.5px;color:var(--ink)">${esc(t(lang, 'visitTitle'))} (${stopTargets.length})</h2>
        <button type="button" class="pill-btn" id="closeVisitBtn">${esc(t(lang, 'close'))}</button>
      </div>

      <div class="field-row">
        <label for="visitStartSel" style="min-width:74px">${esc(t(lang, 'visitStartPoint'))}</label>
        <select id="visitStartSel">
          ${this.data.venue.gates.map(g => `<option value="${g.id}" ${g.id === this.state.visitStartId ? 'selected' : ''}>${esc(lang === 'ar' ? g.nameAr : g.nameEn)}</option>`).join('')}
        </select>
      </div>

      <label class="check-row">
        <input type="checkbox" id="visitRoundChk" ${this.state.visitRoundTrip ? 'checked' : ''} />
        <span>${esc(t(lang, 'returnToStart'))}</span>
      </label>

      ${stopTargets.length === 0 ? `
        <div class="card"><p class="hint-text">${esc(t(lang, 'visitEmpty'))}</p></div>
      ` : `
        ${previewRoute ? `<div class="route-summary">🗺️ ${esc(t(lang, 'visitTotal', stopTargets.length, previewRoute.distance, previewRoute.minutes))}</div>` : ''}
        <div class="card-actions">
          <button type="button" class="btn-primary" id="showVisitRouteBtn">${esc(t(lang, 'startVisitRoute'))}</button>
          <button type="button" class="btn-secondary" id="optimizeVisitBtn">✨ ${esc(t(lang, 'suggestOrder'))}</button>
          <button type="button" class="btn-secondary" id="visitQrBtn">📱 ${esc(t(lang, 'visitQR'))}</button>
          <button type="button" class="btn-danger" id="clearVisitBtn">${esc(t(lang, 'clearVisit'))}</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px">
          ${stopTargets.map((st, idx) => `
            <div class="visit-stop">
              <div style="display:flex;align-items:center;gap:9px;min-width:0">
                <span class="stop-num">${idx + 1}</span>
                <span style="font-size:12.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(this.state.getTargetName(st))}</span>
              </div>
              <div class="stop-ctrls">
                <button type="button" class="mini-btn" data-up="${idx}" ${idx === 0 ? 'disabled' : ''}>▲</button>
                <button type="button" class="mini-btn" data-down="${idx}" ${idx === stopTargets.length - 1 ? 'disabled' : ''}>▼</button>
                <button type="button" class="mini-btn" data-del="${st.id}">✕</button>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    `;

    this.els.panelBody.querySelector('#closeVisitBtn')?.addEventListener('click', () => {
      this.state.panelMode = 'home';
      this.renderPanel();
    });
    this.els.panelBody.querySelector('#visitStartSel')?.addEventListener('change', (e) => {
      this.state.visitStartId = e.target.value;
      this.state.syncURL();
      this.renderVisitView();
    });
    this.els.panelBody.querySelector('#visitRoundChk')?.addEventListener('change', (e) => {
      this.state.visitRoundTrip = e.target.checked;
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
      const optimized = this.router.optimizeVisitOrder(startTarget, stopTargets, this.state.visitRoundTrip);
      this.state.setVisitOrder(optimized.map(s => s.id));
      this.showToast(t(lang, 'visitOptimized'));
    });
    this.els.panelBody.querySelector('#visitQrBtn')?.addEventListener('click', () => {
      this.openQRDialog(this.els.visitQrDialog, t(lang, 'visitQRTitle'), t(lang, 'visitQRDesc'));
    });
    this.els.panelBody.querySelector('#clearVisitBtn')?.addEventListener('click', () => {
      this.state.clearVisit();
      if (this.state.route?.isMultiStop) this.state.setRoute(null);
    });

    this.els.panelBody.querySelectorAll('[data-up]').forEach(b => b.addEventListener('click', () => this.state.moveVisitStop(Number(b.dataset.up), -1)));
    this.els.panelBody.querySelectorAll('[data-down]').forEach(b => b.addEventListener('click', () => this.state.moveVisitStop(Number(b.dataset.down), 1)));
    this.els.panelBody.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => this.state.removeFromVisit(b.dataset.del)));
  }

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
  }

  // --- LEGEND & DIALOGS ---
  renderLegend() {
    const lang = this.state.lang;
    const { gates, sections, zones } = this.data.venue;

    this.els.legendPanel.innerHTML = `
      <div>
        <h4>${esc(t(lang, 'legendGates'))}</h4>
        <div class="legend-list">
          ${gates.map(g => `
            <button type="button" class="legend-item" data-leg-id="${g.id}">
              <span class="legend-left"><span class="swatch" style="background:var(--go)"></span>${esc(lang === 'ar' ? g.nameAr : g.nameEn)}</span>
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
          ${zones.slice(0, 8).map(z => `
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
          this.map2d.flyTo(sec.center[0], sec.center[1], 56);
          this.map3d.flyTo(sec.center[0], sec.center[1], 44);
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
        <h3>${esc(t(lang, 'facilitiesList'))}</h3>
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
                  <button type="button" class="btn-secondary" data-dlg-show="${f.id}">${esc(t(lang, 'showOnMap'))}</button>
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

  openQRDialog(dialogEl, title, desc) {
    const lang = this.state.lang;
    const url = window.location.href;
    dialogEl.innerHTML = `
      <div class="modal-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="pill-btn" data-close-dlg>${esc(t(lang, 'close'))}</button>
      </div>
      <div class="modal-body qr-modal-box">
        ${generateQRSvg(url, 196)}
        <p class="hint-text">${esc(desc)}</p>
        <button type="button" class="btn-primary" data-copy-link>🔗 ${esc(t(lang, 'copyLink'))}</button>
      </div>
    `;
    dialogEl.querySelector('[data-close-dlg]').addEventListener('click', () => dialogEl.close());
    dialogEl.querySelector('[data-copy-link]').addEventListener('click', () => this.copyCurrentLink());
    dialogEl.showModal();
  }

  async copyCurrentLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      // Fallback for non-HTTPS local preview
      const ta = document.createElement('textarea');
      ta.value = window.location.href;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    this.showToast(t(this.state.lang, 'linkCopied'));
  }
}
