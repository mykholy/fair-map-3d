/**
 * Map3DEngine — Modular Next-Gen WebGL 3D Indoor Mapping Engine Facade
 * Coordinates lighting, cached static shadows, adaptive quality, 4-tier LOD,
 * instanced booths & facilities, camera modes, pooled selection, 3D route ribbon, and smart labels.
 */
import * as THREE from 'three';
import { ResourceTracker } from '../core/ResourceTracker.js';
import { RenderScheduler } from '../core/RenderScheduler.js';
import { GraphicsQualityManager } from '../core/GraphicsQualityManager.js';
import { AssetRegistry } from '../data/AssetRegistry.js';
import { LODManager, LOD_NAMES } from './LODManager.js';
import { ArchitectureBuilder } from './ArchitectureBuilder.js';
import { BoothFactory } from './BoothFactory.js';
import { FacilityFactory } from './FacilityFactory.js';
import { CameraController } from './CameraController.js';
import { SelectionHighlighter } from './SelectionHighlighter.js';
import { RouteRenderer3D } from './RouteRenderer3D.js';
import { SmartLabelManager } from './SmartLabelManager.js';

export class Map3DEngine {
  constructor(canvasEl, labelLayerEl, compassEl, state, data, callbacks = {}) {
    this.canvas = canvasEl;
    this.labelLayer = labelLayerEl;
    this.compassEl = compassEl;
    this.state = state;
    this.data = data;

    // Support legacy function callback or object callbacks
    if (typeof callbacks === 'function') {
      this.onSelect = callbacks;
      this.onHover = null;
      this.onMapPointPick = null;
      this.onTourUpdate = null;
      this.onViewportChange = null;
    } else {
      this.onSelect = callbacks.onSelect;
      this.onHover = callbacks.onHover;
      this.onMapPointPick = callbacks.onMapPointPick;
      this.onTourUpdate = callbacks.onTourUpdate;
      this.onViewportChange = callbacks.onViewportChange || null;
    }

    this.explodedView = false;
    this.importedModels = [];
    this.importedGroup = null;

    this.tracker = new ResourceTracker();
    this.scene = new THREE.Scene();

    this.renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 900);
    this.lodManager = new LODManager();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    this.quality = new GraphicsQualityManager({
      renderer: this.renderer,
      initialMode: state.qualityMode || 'auto',
      onTierChange: (preset) => this.handleQualityTierChange(preset),
    });
    this.quality.applyToRenderer();

    this.scheduler = new RenderScheduler({
      renderer: this.renderer,
      canvas: this.canvas,
      tracker: this.tracker,
      onFrame: (frame) => this.onFrame(frame),
      onContextRestored: () => this.applyTheme(),
    });

    this.cameraCtrl = new CameraController({
      camera: this.camera,
      canvas: this.canvas,
      data: this.data,
      scheduler: this.scheduler,
      tracker: this.tracker,
      onModeChange: (mode) => {
        this.state.cameraMode = mode;
        this.state.emit('cameramodechange', { mode });
      },
      onTourUpdate: (tourState) => this.onTourUpdate?.(tourState),
    });

    this.setupLighting();
    this.buildSceneGraph();
    this.bindPickingEvents();
    this.resize();
    this.fitAll(false);
    this.scheduler.setEnabled(this.state.view === '3d');
  }

  setupLighting() {
    this.hemi = new THREE.HemisphereLight(0xfffcf5, 0xb8c7d9, 0.86);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff7e8, 1.04);
    const { width, depth } = this.data.venue.hall;
    this.sun.position.set(width * 0.78, 105, depth * 1.05);
    this.sun.target.position.set(width * 0.5, 0, depth * 0.5);
    this.sun.castShadow = true;
    const mapSize = this.quality.getPreset().shadowMapSize;
    this.sun.shadow.mapSize.set(mapSize, mapSize);
    this.sun.shadow.camera.near = 15;
    this.sun.shadow.camera.far = Math.max(320, width * 2.2);
    const span = Math.max(95, Math.max(width, depth) * 0.65);
    this.sun.shadow.camera.left = -span;
    this.sun.shadow.camera.right = span;
    this.sun.shadow.camera.top = span;
    this.sun.shadow.camera.bottom = -span;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun, this.sun.target);

    this.fillLight = new THREE.DirectionalLight(0xd8e6f8, 0.34);
    this.fillLight.position.set(-45, 65, -35);
    this.scene.add(this.fillLight);
  }

  buildSceneGraph() {
    this._cancelDeferredDetailWarmup();
    this.assets = new AssetRegistry(this.tracker);
    const isDark = this.state.resolvedTheme === 'dark';
    const preset = this.quality.getPreset();
    const deferInitialDetail = this._initialProgressiveBoot !== false;
    this._initialProgressiveBoot = false;

    this.arch = new ArchitectureBuilder({ data: this.data, assets: this.assets, tracker: this.tracker });
    this.booths = new BoothFactory({ data: this.data, assets: this.assets, tracker: this.tracker });
    this.facilities = new FacilityFactory({ data: this.data, assets: this.assets, tracker: this.tracker });
    this.highlighter = new SelectionHighlighter({
      assets: this.assets,
      tracker: this.tracker,
      branding: this.data.venue.branding,
      floors: this.data.venue?.floors || [],
    });
    this.routeRenderer = new RouteRenderer3D({
      assets: this.assets,
      tracker: this.tracker,
      floors: this.data.venue?.floors || [],
    });
    this.labels = new SmartLabelManager({ labelLayerEl: this.labelLayer, state: this.state, data: this.data });

    this.importedGroup = new THREE.Group();
    this.importedGroup.name = 'ImportedGLBAssets';
    this._syncImportedGLBGroup();

    this.worldGroup = new THREE.Group();
    this.worldGroup.add(
      this.arch.build(isDark, preset.floorTexScale),
      this.booths.build({ deferDetail: deferInitialDetail }),
      this.facilities.build(),
      this.importedGroup,
      this.highlighter.root,
      this.routeRenderer.root
    );
    this.scene.add(this.worldGroup);

    this.canvas.dataset.engine = 'three.js r170';
    this.canvas.dataset.customBooths = String(this.data.booths.length);
    this.canvas.dataset.boothBannerCount = String(this.booths.bannerCount || this.data.booths.length);
    this.canvas.dataset.progressiveDetail = deferInitialDetail ? 'warming' : 'ready';

    const activeFloor = this.state.activeFloor || 'F1';
    const elev = this.getFloorElevation(activeFloor);
    this.applyTheme();
    this.arch.setActiveFloor(activeFloor);
    this.cameraCtrl.setActiveFloor(activeFloor, elev);
    this.groundPlane.constant = -elev;
    if (this.explodedView) {
      this.arch.setExploded(true, 8.0);
      this.booths.setExploded(true, 8.0);
      this.highlighter.setExploded(true, 8.0);
      this.labels.setExploded(true, 8.0);
      if (this.routeRenderer) this.routeRenderer.explodedOffset = 8.0;
    }
    this.applyLayerVisibility(this.state.layers);
    this.renderUserLocation();
    this.renderHighlight();
    this.renderRoute();
    this.renderFilter();
    this.scheduler.invalidateShadows();

    if (deferInitialDetail) {
      this._scheduleDeferredDetailWarmup();
    }
  }

  _cancelDeferredDetailWarmup() {
    if (this._detailWarmupHandle) {
      if (this._detailWarmupIsIdle && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(this._detailWarmupHandle);
      } else {
        clearTimeout(this._detailWarmupHandle);
      }
      this._detailWarmupHandle = null;
    }
  }

  _scheduleDeferredDetailWarmup() {
    const schedule = (fn, delay = 24) => {
      if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        this._detailWarmupIsIdle = true;
        this._detailWarmupHandle = window.requestIdleCallback(fn, { timeout: 280 });
      } else {
        this._detailWarmupIsIdle = false;
        this._detailWarmupHandle = setTimeout(fn, delay);
      }
    };
    schedule(() => {
      this._detailWarmupHandle = null;
      if (!this.booths || this.booths._lod2Built) {
        if (this.booths && !this.booths._lod3Built) {
          this.booths.ensureDetailBuilt(3);
          this.canvas.dataset.progressiveDetail = 'ready';
        }
        return;
      }
      this.booths.ensureDetailBuilt(2);
      if (this.lodManager.currentLevel >= 2) this.scheduler.invalidate('progressive-lod2');
      schedule(() => {
        this._detailWarmupHandle = null;
        if (!this.booths) return;
        this.booths.ensureDetailBuilt(3);
        this.canvas.dataset.progressiveDetail = 'ready';
        if (this.lodManager.currentLevel >= 3) {
          this.booths.updateNearCameraChunks?.(this.cameraCtrl.controls.target, this.lodManager.currentLevel, 58);
          this.scheduler.invalidate('progressive-lod3');
        }
      }, 32);
    }, 20);
  }

  _disposeImportedGLBSpec(spec) {
    if (!spec?.scene) return;
    if (spec.scene.parent) spec.scene.parent.remove(spec.scene);
    spec.scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => {
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
            if (m[key]?.dispose) m[key].dispose();
          }
          m.dispose();
        });
      }
    });
  }

  _syncImportedGLBGroup() {
    if (!this.importedGroup) return;
    this.importedGroup.clear();
    const floors = this.data.venue?.floors || [];
    const defaultFloorId = floors[0]?.id || 'F1';
    const baseFloorId = floors.some(f => f.id === 'F1') ? 'F1' : defaultFloorId;
    const activeFloor = this.state.activeFloor || defaultFloorId;
    for (const spec of this.importedModels) {
      if (!spec?.scene) continue;
      const specFloor = spec.floorId || defaultFloorId;
      const onUpper = specFloor !== baseFloorId;
      const baseElev = this.getFloorElevation(specFloor);
      const extra = (this.explodedView && onUpper) ? 8.0 : 0;
      spec.scene.position.set(spec.x || 0, baseElev + extra, spec.y || 0);
      spec.scene.rotation.y = ((spec.rotationDeg || 0) * Math.PI) / 180;
      const s = Number(spec.scale) > 0 ? Number(spec.scale) : 1;
      spec.scene.scale.set(s, s, s);
      spec.scene.visible = this.explodedView || specFloor === activeFloor;
      this.importedGroup.add(spec.scene);
    }
  }

  attachImportedGLB({ id, scene, x = null, y = null, floorId = null, scale = 1, rotationDeg = 0 }) {
    if (!scene) return null;
    const { hall } = this.data.venue;
    const spec = {
      id: id || `glb-${Date.now()}`,
      scene,
      x: Number.isFinite(x) ? x : hall.width * 0.5,
      y: Number.isFinite(y) ? y : hall.depth * 0.5,
      floorId: floorId || this.state.activeFloor || 'F1',
      scale: Number(scale) > 0 ? Number(scale) : 1,
      rotationDeg: Number(rotationDeg) || 0,
    };
    const replaced = this.importedModels.filter(m => m.id === spec.id);
    for (const old of replaced) {
      if (old.scene !== scene) this._disposeImportedGLBSpec(old);
    }
    this.importedModels = this.importedModels.filter(m => m.id !== spec.id);
    this.importedModels.push(spec);
    this._syncImportedGLBGroup();
    this.scheduler.invalidateShadows();
    this.scheduler.invalidate('glb-attach');
    return spec;
  }

  removeImportedGLB(id) {
    const existing = this.importedModels.filter(m => m.id === id);
    if (existing.length === 0) return false;
    for (const old of existing) this._disposeImportedGLBSpec(old);
    this.importedModels = this.importedModels.filter(m => m.id !== id);
    this._syncImportedGLBGroup();
    this.scheduler.invalidateShadows();
    this.scheduler.invalidate('glb-remove');
    return true;
  }

  getFloorElevation(floorId = 'F1') {
    const f = (this.data?.venue?.floors || []).find(fl => fl.id === floorId);
    if (f && f.elevation !== undefined) return Number(f.elevation);
    return floorId === 'F2' ? 5.5 : 0;
  }

  /**
   * Rebuilds 3D scene cleanly in-place (used by Map Studio live edits & FairMapEngine.loadVenue).
   */
  rebuildScene(newData = this.data) {
    if (!newData) return;
    this._cancelDeferredDetailWarmup();
    const venueChanged = newData?.venue?.id && this.data?.venue?.id && newData.venue.id !== this.data.venue.id;
    if (venueChanged) {
      for (const spec of this.importedModels) this._disposeImportedGLBSpec(spec);
      this.importedModels = [];
      this.explodedView = false;
    }
    this.data = newData;
    this.cameraCtrl.data = newData;
    this.cameraCtrl.setActiveFloor(this.state.activeFloor || 'F1', this.getFloorElevation(this.state.activeFloor || 'F1'));

    if (this.worldGroup) {
      if (this.importedGroup) this.worldGroup.remove(this.importedGroup);
      this.scene.remove(this.worldGroup);
      this.tracker.disposeObjectTree(this.worldGroup);
      this.worldGroup = null;
    }
    this.tracker.disposeSceneResources();
    this.buildSceneGraph();
    this.scheduler.invalidateShadows();
  }

  setExplodedView(enabled, animateCamera = true) {
    this.explodedView = Boolean(enabled);
    this.arch?.setExploded?.(this.explodedView, 8.0);
    this.booths?.setExploded?.(this.explodedView, 8.0);
    this.highlighter?.setExploded?.(this.explodedView, 8.0);
    this.labels?.setExploded?.(this.explodedView, 8.0);
    if (this.routeRenderer) {
      this.routeRenderer.explodedOffset = this.explodedView ? 8.0 : 0;
      this.renderRoute();
    }
    this._syncImportedGLBGroup();
    if (animateCamera) {
      this.cameraCtrl.setMode(this.explodedView ? 'exploded' : 'isometric', true);
    }
    this.labels?.invalidate();
    this.scheduler.invalidateShadows();
    this.scheduler.invalidate('exploded-view');
  }

  previewEntityDrag(target, newPos) {
    if (!target || !newPos) return;
    if (target.kind === 'booth') {
      this.booths?.previewBoothDrag?.(target.id, newPos.x, newPos.y);
    }
    if (this.state.selected?.id === target.id) {
      this.highlighter.setSelected({
        ...target,
        item: { ...target.item, x: newPos.x, y: newPos.y },
      });
    }
    this.labels?.invalidate();
    this.scheduler.invalidate('studio-drag-preview');
  }

  handleQualityTierChange(preset) {
    if (this.sun.shadow.mapSize.width !== preset.shadowMapSize) {
      this.sun.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.sun.castShadow = preset.shadows;
    this.resize();
    this.applyLODState(true);
    this.labels.invalidate();
    this.scheduler.invalidateShadows();
  }

  applyLODState(force = false) {
    const preset = this.quality.getPreset();
    const h = this.canvas.clientHeight || window.innerHeight;
    const res = this.lodManager.update(
      this.camera,
      this.cameraCtrl.controls.target,
      h,
      preset.lodBias,
      this.state.forcedLod ?? null
    );
    if (res.changed || force) {
      const isDark = this.state.resolvedTheme === 'dark';
      this.arch.applyLOD(res.level, preset);
      this.booths.applyLOD(res.level, preset, isDark);
      this.booths.updateNearCameraChunks?.(this.cameraCtrl.controls.target, res.level, 58);
      this.facilities.applyLOD(res.level, preset);
      this.canvas.dataset.lod = String(res.level);
      this.labels.invalidate();
    }
    return res;
  }

  onFrame({ now, dt, dirty, reducedMotion }) {
    const camMoved = this.cameraCtrl.update(now, dt);
    const lodRes = this.applyLODState(false);

    if (dirty || camMoved || lodRes.changed) {
      this.booths?.updateNearCameraChunks?.(this.cameraCtrl.controls.target, lodRes.level, 58);
    }

    let animDirty = false;
    if (!reducedMotion) {
      if (this.state.route) {
        this.routeRenderer.animate(dt);
        animDirty = true;
      }
      if (this.state.selected || this.state.activeFilter) {
        this.highlighter.animate(now);
        animDirty = true;
      }
    }

    const shouldRender = dirty || camMoved || lodRes.changed || animDirty;
    if (shouldRender) {
      this.renderer.render(this.scene, this.camera);
      this.updateCompass();
      this.labels.update(this.camera, this.cameraCtrl.controls.target, lodRes.level, this.quality.getPreset());
      this.quality.evaluateAutoQuality(this.scheduler.getMetrics(), now);
      if (camMoved || dirty) {
        this.onViewportChange?.(this.getViewportState());
      }
    }

    return {
      rendered: shouldRender,
      needsMoreFrames: camMoved,
    };
  }

  applyTheme() {
    const isDark = this.state.resolvedTheme === 'dark';
    const highContrast = Boolean(this.state.highContrast);
    const bgHex = highContrast ? (isDark ? 0x05080d : 0xf8fafc) : (isDark ? 0x1a212b : 0xe2e7ee);

    this.scene.background = new THREE.Color(bgHex);
    this.scene.fog = new THREE.Fog(bgHex, Math.max(180, this.data.venue.hall.width * 1.15), Math.max(380, this.data.venue.hall.width * 2.4));

    this.hemi.intensity = isDark ? 0.50 : 0.88;
    this.sun.intensity = isDark ? 0.68 : 1.05;
    this.sun.color.setHex(isDark ? 0xffdfb0 : 0xfff8eb);

    this.arch?.applyTheme(isDark, this.quality.getPreset().floorTexScale);
    this.booths?.applyLOD(this.lodManager.currentLevel, this.quality.getPreset(), isDark);
    this.scheduler.invalidateShadows();
  }

  setActiveFloor(floorId) {
    this.arch?.setActiveFloor(floorId);
    const elev = this.getFloorElevation(floorId);
    this.groundPlane.constant = -elev;
    this.cameraCtrl.setActiveFloor(floorId, elev);
    this._syncImportedGLBGroup();
    if (this.cameraCtrl.mode !== 'first-person' && !this.explodedView) {
      this.cameraCtrl.fitAll(true, elev);
    }
    this.labels?.invalidate();
    this.scheduler.invalidate('floor-switch');
  }

  updateLanguage() {
    this.labels?.syncLanguageText();
    this.scheduler.invalidate('lang-switch');
  }

  updateCompass() {
    if (!this.compassEl) return;
    const az = this.cameraCtrl.getAzimuth();
    const span = this.compassEl.querySelector('span');
    if (span) span.style.transform = `rotate(${(-az).toFixed(4)}rad)`;
  }

  // Camera passthrough API (maintains full backwards compatibility with UIController)
  fitAll(animate = true) {
    const elev = this.getFloorElevation(this.state.activeFloor || 'F1');
    this.cameraCtrl.fitAll(animate, elev);
  }
  flyTo(cx, cy, distance = 30) {
    const elev = this.getFloorElevation(this.state.activeFloor || 'F1') + 0.8;
    this.cameraCtrl.flyTo(cx, cy, distance, elev);
  }
  fitPoints(points) {
    const elev = this.getFloorElevation(this.state.activeFloor || 'F1') + 0.4;
    this.cameraCtrl.fitPoints(points, elev);
  }
  rotateBy(deltaRad) { this.cameraCtrl.rotateBy(deltaRad); }
  setTopView() { this.cameraCtrl.setMode('top-down', true); }
  resetNorth() { this.cameraCtrl.resetNorth(); }
  zoomBy(factor) { this.cameraCtrl.zoomBy(factor); }
  requestRender() { this.scheduler.invalidate('manual'); }

  getViewportState() {
    return this.cameraCtrl.getViewportState();
  }

  applyViewportState(vp, animate = false) {
    this.cameraCtrl.applyViewportState(vp, animate);
  }

  applyLayerVisibility(layers = this.state.layers) {
    if (!layers) return;
    if (this.booths?.root) this.booths.root.visible = layers.booths !== false;
    if (this.facilities?.setFacilitiesVisible) {
      this.facilities.setFacilitiesVisible(layers.facilities !== false);
    } else if (this.facilities?.root) {
      this.facilities.root.visible = layers.facilities !== false;
    }
    if (this.facilities?.setZonesVisible) {
      this.facilities.setZonesVisible(layers.zones !== false);
    }
    if (this.arch?.setZonesVisible) {
      this.arch.setZonesVisible(layers.zones !== false);
    } else if (this.arch?.zonesGroup) {
      this.arch.zonesGroup.visible = layers.zones !== false;
    }
    if (this.labelLayer) this.labelLayer.style.display = layers.labels === false ? 'none' : '';
    if (this.routeRenderer?.root) this.routeRenderer.root.visible = layers.routes !== false;
    this.scheduler.invalidate('layers');
  }

  // Dynamic overlay updaters
  renderHighlight() {
    this.highlighter.setSelected(this.state.selected);
    this.scheduler.setContinuousTask('selection-pulse', Boolean(this.state.selected));
    this.labels.invalidate();
    this.scheduler.invalidate('highlight');
  }

  renderHover(target) {
    this.highlighter.setHovered(target, this.state.selected?.id);
    this.scheduler.invalidate('hover');
  }

  renderSearchHighlights(booths) {
    this.highlighter.setSearchMatches(booths, this.state.selected?.id);
    this.scheduler.invalidate('search-hl');
  }

  renderRoute() {
    this.routeRenderer.render(this.state.route);
    this.labels.setMultiStopTargets(this.state.route?.isMultiStop ? this.state.route.stops : null);
    this.scheduler.setContinuousTask('route-flow', Boolean(this.state.route));
    this.labels.invalidate();
    this.scheduler.invalidate('route');
  }

  renderFilter() {
    const filter = this.state.activeFilter;
    const matches = filter ? this.data.facilities.filter(f => f.type === filter && (f.floorId || 'F1') === (this.state.activeFloor || 'F1')) : [];
    this.highlighter.setFilterMatches(matches);
    this.scheduler.setContinuousTask('filter-pulse', Boolean(filter));
    this.labels.invalidate();
    this.scheduler.invalidate('filter');
  }

  renderUserLocation() {
    this.highlighter.setUserLocation(this.state.userLocation);
    this.labels.invalidate();
    this.scheduler.invalidate('user-loc');
  }

  // O(1) Instanced Booth + Facility Raycast Picking (Floor-Aware across F1 & F2, including Exploded View)
  pickAtClientPos(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const activeFloor = this.state.activeFloor || 'F1';
    const targets = [];
    if (this.booths?.baseBlocksInst && this.booths?.root?.visible !== false) {
      targets.push(this.booths.baseBlocksInst);
    }
    if (this.facilities?.getActivePickables) {
      targets.push(...this.facilities.getActivePickables());
    } else if (this.facilities?.pickables && this.facilities?.root?.visible !== false) {
      targets.push(...this.facilities.pickables);
    }
    if (this.highlighter?.activeFilterPickables?.length) targets.push(...this.highlighter.activeFilterPickables);
    if (this.arch?.f2Group?.visible && this.arch?.f2ZonesGroup?.visible) {
      targets.push(...this.arch.f2ZonesGroup.children);
    }

    const hits = this.raycaster.intersectObjects(targets, false);
    for (const hit of hits) {
      if (hit.object === this.booths?.baseBlocksInst && hit.instanceId !== undefined) {
        const b = this.data.booths[hit.instanceId];
        if (b && (this.explodedView || (b.floorId || 'F1') === activeFloor)) {
          return { kind: 'booth', id: b.id, item: b };
        }
        continue;
      }
      const target = hit.object.userData?.target;
      if (target && (this.explodedView || (target.item?.floorId || 'F1') === activeFloor)) {
        return target;
      }
    }
    return null;
  }

  intersectFloorAtClientPos(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const pt = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, pt) ? pt : null;
  }

  bindPickingEvents() {
    let downPt = null;
    this.tracker.addListener(this.canvas, 'pointerdown', (e) => {
      // Only allow primary left-button (or touch/pen) without Shift-tilt to initiate entity selection
      if (e.pointerType === 'mouse' && (e.button !== 0 || e.shiftKey)) {
        downPt = null;
        return;
      }
      downPt = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    });

    this.tracker.addListener(this.canvas, 'pointerup', (e) => {
      if (!downPt || downPt.pointerId !== e.pointerId) return;
      const movedDist = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
      downPt = null;
      if (movedDist > 6) return;

      // Custom map-click point picker mode (origin or Studio drawing tool)
      if (this.state.mapPickMode && this.onMapPointPick) {
        const pt = this.intersectFloorAtClientPos(e.clientX, e.clientY);
        if (pt) {
          this.onMapPointPick(+pt.x.toFixed(2), +pt.z.toFixed(2), e);
          return;
        }
      }

      const picked = this.pickAtClientPos(e.clientX, e.clientY);
      if (picked) this.onSelect?.(picked, e);
    });

    this.tracker.addListener(this.canvas, 'pointercancel', () => {
      downPt = null;
    });

    // Double-click smooth focus (focus hit entity closely or zoom smoothly toward floor hit point)
    this.tracker.addListener(this.canvas, 'dblclick', (e) => {
      if (e.button !== 0) return;
      const picked = this.pickAtClientPos(e.clientX, e.clientY);
      if (picked) {
        this.onSelect?.(picked, e);
        const [cx, cy] = this.state.getTargetCoords(picked);
        this.flyTo(cx, cy, 22);
        return;
      }
      const pt = this.intersectFloorAtClientPos(e.clientX, e.clientY);
      if (pt) {
        const curDist = this.camera.position.distanceTo(this.cameraCtrl.controls.target);
        this.flyTo(+pt.x.toFixed(2), +pt.z.toFixed(2), Math.max(16, curDist * 0.62));
      }
    });

    // Throttled pointermove hover picking
    let lastHoverCheck = 0;
    this.tracker.addListener(this.canvas, 'pointermove', (e) => {
      if (e.buttons !== 0 || this.cameraCtrl.mode === 'first-person') return;
      const now = performance.now();
      if (now - lastHoverCheck < 55) return;
      lastHoverCheck = now;
      const picked = this.pickAtClientPos(e.clientX, e.clientY);
      this.canvas.style.cursor = (picked || this.state.mapPickMode) ? 'pointer' : 'grab';
      this.renderHover(picked);
      this.onHover?.(picked);
    });

    this.tracker.addListener(window, 'resize', () => this.resize());
  }

  resize() {
    const w = this.canvas.parentElement?.clientWidth || window.innerWidth;
    const h = this.canvas.parentElement?.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(h, 1);
    this.camera.updateProjectionMatrix();
    this.quality.applyToRenderer();
    this.renderer.setSize(w, h, false);
    this.labels?.invalidate();
    this.scheduler.invalidate('resize');
  }

  getTelemetry() {
    const m = this.scheduler.getMetrics();
    let visibleObjects = 0;
    this.scene.traverseVisible(() => { visibleObjects++; });
    const chunks = this.booths?.spatialChunks || [];
    const totalFurnitureChunks = chunks.length;
    const visibleFurnitureChunks = (this.booths?.root?.visible && this.booths?.lod3Group?.visible)
      ? chunks.filter(c => c.group.visible).length
      : 0;
    return {
      ...m,
      visibleObjects,
      lodLevel: this.lodManager.currentLevel,
      lodName: LOD_NAMES[this.lodManager.currentLevel],
      dpr: +this.renderer.getPixelRatio().toFixed(2),
      qualityLabel: `${this.quality.mode.toUpperCase()} (${this.quality.resolvedTier})`,
      totalFurnitureChunks,
      visibleFurnitureChunks,
    };
  }

  destroy() {
    this._cancelDeferredDetailWarmup();
    this.scheduler.destroy();
    for (const spec of this.importedModels) {
      this._disposeImportedGLBSpec(spec);
    }
    this.importedModels = [];
    if (this.worldGroup) {
      this.tracker.disposeObjectTree(this.worldGroup);
    }
    this.tracker.disposeAll();
    this.renderer.dispose();
  }
}
