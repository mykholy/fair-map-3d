/**
 * MapStudio — Professional Visual Spatial Authoring, Topology Validator & Versioned Publisher (Phase 9)
 *
 * Capabilities:
 * - Venue / Building / Multi-Floor lifecycle: create venue, add buildings & floors, import calibrated background floor plans,
 *   calibrate metric dimensions (`coordinateScale`), coordinate origin, and north bearing.
 * - Full Geometry & Graph Drawing: walls, rectangular & polygon rooms/booths, walkable areas/corridors,
 *   entrances/exits, navigation nodes & edges (including `oneWay` corridors & temporary closures),
 *   multi-floor vertical connectors (`elevator`, `stairs`, `escalator`, `ramp`), facilities, and custom POIs.
 * - Precision Editing: 2D drag-and-drop with Grid Snap + Edge Snap + Alignment Guides, resize, rotate,
 *   duplicate, delete, multi-select, group/ungroup, copy/paste, layer lock/visibility, and 50-step Undo/Redo.
 * - Searchable 3D Asset & Template Library (19 multi-industry unit templates + 21 facility archetypes).
 * - 9-Rule Spatial & Topological Validator (`validate()`): overlaps, invalid polygons, missing entrances,
 *   duplicate IDs, disconnected navgraph, unreachable destinations, invalid floor links, obstacle-crossing edges,
 *   and missing scale calibration.
 * - Versioned Draft → Validate → Publish → Rollback workflow (honestly scoped to versioned browser draft storage
 *   unless an authenticated backend endpoint + admin token are configured).
 */
import { BOOTH_TEMPLATES, VENUE_TYPES, allocatePermanentQrId, normalizeVenueDataset, reserveStoredQrId, validateVenueDataset } from '../data/VenueSchema.js';
import { VenueLoader } from '../data/VenueLoader.js';
import { generateBulkQRPrintableHtml, generateBulkQRZipBytes } from '../qr.js';

const STUDIO_STORAGE_PREFIX = 'nazzem_studio_v3_';

function cloneDataset(data) {
  return JSON.parse(JSON.stringify({
    schemaVersion: data.schemaVersion || '3.1.0',
    coordinateScale: data.coordinateScale || 1.0,
    venue: data.venue,
    booths: data.booths,
    facilities: data.facilities,
    navgraph: data.navgraph,
    books: data.books || [],
  }));
}

export class MapStudio {
  constructor({
    state,
    getData,
    applyDataChange,
    onIncrementalDragPreview = null,
    publishEndpoint = null,
    getAdminToken = null,
  }) {
    this.state = state;
    this.getData = getData;
    this.applyDataChange = applyDataChange;
    this.onIncrementalDragPreview = onIncrementalDragPreview;
    this.publishEndpoint = publishEndpoint;
    this.getAdminToken = getAdminToken;

    this.undoStack = [];
    this.redoStack = [];
    this.maxHistory = 50;
    this.gridSnap = 0.5;
    this.edgeSnapTolerance = 0.65;
    this.showNavGraph = false;

    this.activeTool = 'select'; // 'select' | 'draw-wall' | 'draw-node' | 'connect-edge' | 'draw-corridor'
    this.pendingPoint = null;
    this.pendingNodeId = null;

    this.multiSelectedIds = new Set();
    this.clipboard = null;
    this.lockedLayers = new Set();
    this.activeGuides = [];
    this._dragSnapshotPushed = false;
    this._dragState = null;

    // Server revision state tracked outside undo/redo snapshots so Undo never reverts If-Match preconditions (#48)
    this._acknowledgedRevisions = new Map();
    this.lastConflict = null;
  }

  recordAcknowledgedRevision(venueId, revision) {
    const num = Number(revision);
    if (!venueId || !Number.isInteger(num) || num < 1) return;
    this._acknowledgedRevisions.set(String(venueId), num);
  }

  getAcknowledgedRevision(venueId) {
    if (!venueId) return null;
    return this._acknowledgedRevisions.has(String(venueId))
      ? this._acknowledgedRevisions.get(String(venueId))
      : null;
  }

  _stampAcknowledgedRevision(dataset) {
    const vid = dataset?.venue?.id;
    const ack = this.getAcknowledgedRevision(vid);
    if (ack !== null && dataset?.venue) {
      dataset.venue.revision = ack;
    }
    return dataset;
  }

  // -------------------------------------------------------------------------
  // SNAP, ALIGNMENT GUIDES & HISTORY
  // -------------------------------------------------------------------------
  snap(val) {
    if (!this.gridSnap || this.gridSnap <= 0) return +Number(val).toFixed(2);
    return +(Math.round(Number(val) / this.gridSnap) * this.gridSnap).toFixed(2);
  }

  computeEdgeSnapAndGuides(movingId, rawX, rawY, w = 3, d = 3, floorId = 'F1') {
    let x = this.snap(rawX);
    let y = this.snap(rawY);
    const guides = [];
    const data = this.getData();
    const tol = this.edgeSnapTolerance;

    for (const other of data.booths) {
      if (other.id === movingId || (other.floorId || 'F1') !== floorId) continue;
      if (Math.hypot(other.x - x, other.y - y) > 40) continue;

      if (Math.abs(x - other.x) <= tol) {
        x = other.x;
        guides.push({ x1: x, y1: Math.min(y, other.y) - 3, x2: x, y2: Math.max(y + d, other.y + other.d) + 3 });
      } else if (Math.abs(x - (other.x + other.w)) <= tol) {
        x = +(other.x + other.w).toFixed(2);
        guides.push({ x1: x, y1: Math.min(y, other.y) - 3, x2: x, y2: Math.max(y + d, other.y + other.d) + 3 });
      }

      if (Math.abs(y - other.y) <= tol) {
        y = other.y;
        guides.push({ x1: Math.min(x, other.x) - 3, y1: y, x2: Math.max(x + w, other.x + other.w) + 3, y2: y });
      } else if (Math.abs(y - (other.y + other.d)) <= tol) {
        y = +(other.y + other.d).toFixed(2);
        guides.push({ x1: Math.min(x, other.x) - 3, y1: y, x2: Math.max(x + w, other.x + other.w) + 3, y2: y });
      }
      if (guides.length >= 2) break;
    }
    this.activeGuides = guides;
    return { x, y, guides };
  }

  pushSnapshot() {
    this.undoStack.push(cloneDataset(this.getData()));
    if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
    this.redoStack = [];
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }

  resetHistory() {
    this.undoStack = [];
    this.redoStack = [];
    this.multiSelectedIds.clear();
    this.activeGuides = [];
    this._dragState = null;
    this._dragSnapshotPushed = false;
  }

  emitStudioChanged(action, detail = {}) {
    this.state.emit('studio.changed', { action, ...detail });
  }

  syncClosedEdges(dataset) {
    this.state.closedEdges = new Set(
      (dataset?.navgraph?.edges || []).filter(e => e.closed).map(e => e.id)
    );
  }

  _reconcileActiveFloor(dataset) {
    const validFloors = (dataset?.venue?.floors || []).map(f => f.id);
    if (validFloors.length > 0 && !validFloors.includes(this.state.activeFloor)) {
      this.state.setFloor(validFloors[0], false);
    }
  }

  computeBoothEntrance(b) {
    const open = Array.isArray(b.openSides) && b.openSides.length ? b.openSides : ['south'];
    const primary = open[0];
    if (primary === 'north') return [+(b.x + b.w / 2).toFixed(2), +(b.y - 1.5).toFixed(2)];
    if (primary === 'east') return [+(b.x + b.w + 1.5).toFixed(2), +(b.y + b.d / 2).toFixed(2)];
    if (primary === 'west') return [+(b.x - 1.5).toFixed(2), +(b.y + b.d / 2).toFixed(2)];
    return [+(b.x + b.w / 2).toFixed(2), +(b.y + b.d + 1.5).toFixed(2)];
  }

  _translateBoothGeometryAndEntrances(b, dx, dy, nodes = []) {
    if ((dx !== 0 || dy !== 0) && Array.isArray(b.polygon)) {
      b.polygon = b.polygon.map(pt => [+(pt[0] + dx).toFixed(2), +(pt[1] + dy).toFixed(2)]);
    }
    if (Array.isArray(b.entrances)) {
      const floorId = b.floorId || 'F1';
      const keptAuthored = [];
      for (const ent of b.entrances) {
        if (!ent.generated) {
          const nx = +(ent.x + dx).toFixed(2);
          const ny = +(ent.y + dy).toFixed(2);
          keptAuthored.push({
            ...ent,
            x: nx,
            y: ny,
            navNodeId: nodes.length ? this.findClosestNodeId(nodes, nx, ny, floorId) : '',
          });
        }
      }
      b.entrances = keptAuthored.length > 0 ? keptAuthored : undefined;
    }
  }

  undo() {
    if (!this.canUndo()) return false;
    this.redoStack.push(cloneDataset(this.getData()));
    const prev = this._stampAcknowledgedRevision(normalizeVenueDataset(this.undoStack.pop()));
    this.syncClosedEdges(prev);
    // Finding #87: Reconcile activeFloor with restored floors
    this._reconcileActiveFloor(prev);
    this.applyDataChange(prev);
    this.emitStudioChanged('undo');
    return true;
  }

  redo() {
    if (!this.canRedo()) return false;
    this.undoStack.push(cloneDataset(this.getData()));
    const next = this._stampAcknowledgedRevision(normalizeVenueDataset(this.redoStack.pop()));
    this.syncClosedEdges(next);
    // Finding #87: Reconcile activeFloor with restored floors
    this._reconcileActiveFloor(next);
    this.applyDataChange(next);
    this.emitStudioChanged('redo');
    return true;
  }

  // -------------------------------------------------------------------------
  // VENUE, BUILDING, FLOOR & CALIBRATION AUTHORING
  // -------------------------------------------------------------------------
  createNewVenue({ nameAr = 'منشأة جديدة', nameEn = 'New Spatial Venue', venueType = 'exhibition', width = 96, depth = 64 } = {}) {
    this.pushSnapshot();
    const validType = VENUE_TYPES.includes(venueType) ? venueType : 'exhibition';
    const w = Math.max(24, Number(width) || 96);
    const d = Math.max(20, Number(depth) || 64);

    const raw = {
      schemaVersion: '3.1.0',
      coordinateScale: 1.0,
      venue: {
        id: `venue-${Date.now().toString(36)}`,
        venueType: validType,
        scaleCalibrated: true,
        revision: 1,
        northBearingDeg: 0,
        origin: [0, 0],
        defaultOriginId: 'gate-1',
        nameAr,
        nameEn,
        subtitleAr: 'خريطة نَظِّم المكانية',
        subtitleEn: 'Nazzem Spatial Map',
        buildings: [{ id: 'bldg-main', nameAr: 'المبنى الرئيسي', nameEn: 'Main Building', floors: ['F1'] }],
        hall: { width: w, depth: d, wallHeight: 7.5 },
        floors: [{ id: 'F1', level: 0, elevation: 0, nameAr: 'الطابق الأرضي', nameEn: 'Ground Floor' }],
        sections: [{ id: 'A', floorId: 'F1', nameAr: 'النطاق A', nameEn: 'Zone A', color: '#6495c4', center: [w / 2, d / 2], count: 0 }],
        zones: [],
        gates: [{ id: 'gate-1', number: '1', floorId: 'F1', nameAr: 'المدخل الرئيسي 1', nameEn: 'Main Entrance 1', shortAr: 'مدخل 1', shortEn: 'Gate 1', x: +(w / 2).toFixed(2), y: +(d - 2).toFixed(2), side: 'south', main: true }],
        walls: [],
        walkableAreas: [],
        mainAisles: [{ x1: 6, y1: +(d / 2).toFixed(2), x2: w - 6, y2: +(d / 2).toFixed(2), width: 5 }],
      },
      booths: [],
      facilities: [{
        id: 'gate-1',
        floorId: 'F1',
        type: 'gate',
        code: 'G-1',
        nameAr: 'المدخل الرئيسي 1',
        nameEn: 'Main Entrance 1',
        x: +(w / 2).toFixed(2),
        y: +(d - 2).toFixed(2),
        entry: [+(w / 2).toFixed(2), +(d - 2).toFixed(2)],
        navNodeId: 'F1-n1',
      }],
      navgraph: {
        nodes: [
          { id: 'F1-n1', x: +(w / 2).toFixed(2), y: +(d - 4).toFixed(2), floorId: 'F1', type: 'gate' },
          { id: 'F1-n2', x: +(w / 2).toFixed(2), y: +(d / 2).toFixed(2), floorId: 'F1', type: 'junction' },
          { id: 'F1-n3', x: +(w * 0.25).toFixed(2), y: +(d / 2).toFixed(2), floorId: 'F1', type: 'aisle' },
          { id: 'F1-n4', x: +(w * 0.75).toFixed(2), y: +(d / 2).toFixed(2), floorId: 'F1', type: 'aisle' },
        ],
        edges: [
          { id: 'F1-e1', from: 'F1-n1', to: 'F1-n2', floorId: 'F1', aisleWidth: 5 },
          { id: 'F1-e2', from: 'F1-n2', to: 'F1-n3', floorId: 'F1', aisleWidth: 5 },
          { id: 'F1-e3', from: 'F1-n2', to: 'F1-n4', floorId: 'F1', aisleWidth: 5 },
        ],
      },
      books: [],
    };
    const normalized = normalizeVenueDataset(raw);
    // Finding #40: Keep state.venueId synchronized with replacement venue
    this.state.venueId = normalized.venue.id;
    this.state.setFloor('F1', false);
    this.applyDataChange(normalized);
    this.state.syncURL?.();
    this.emitStudioChanged('create_venue', { venueId: normalized.venue.id });
    return normalized;
  }

  addBuilding({ nameAr = 'مبنى إضافي', nameEn = 'Annex Building' } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    copy.venue.buildings = copy.venue.buildings || [];
    const id = `bldg-${copy.venue.buildings.length + 1}`;
    copy.venue.buildings.push({ id, nameAr, nameEn, floors: copy.venue.floors.map(f => f.id) });
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('add_building', { id });
    return id;
  }

  addFloor({ id, nameAr, nameEn, elevation } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    const idx = copy.venue.floors.length;
    const floorId = id || `F${idx + 1}`;
    if (copy.venue.floors.some(f => f.id === floorId)) return floorId;

    const elev = elevation !== undefined ? Number(elevation) : +(idx * 5.5).toFixed(2);
    copy.venue.floors.push({
      id: floorId,
      level: idx,
      elevation: elev,
      nameAr: nameAr || `الطابق ${floorId}`,
      nameEn: nameEn || `Floor ${floorId}`,
    });

    const { width, depth } = copy.venue.hall;
    const n1 = `${floorId}-n1`, n2 = `${floorId}-n2`;
    copy.navgraph.nodes.push(
      { id: n1, x: +(width * 0.3).toFixed(2), y: +(depth * 0.5).toFixed(2), floorId, type: 'aisle' },
      { id: n2, x: +(width * 0.7).toFixed(2), y: +(depth * 0.5).toFixed(2), floorId, type: 'aisle' }
    );
    copy.navgraph.edges.push({ id: `${floorId}-e1`, from: n1, to: n2, floorId, aisleWidth: 4.5 });

    const normalized = normalizeVenueDataset(copy);
    this.state.setFloor(floorId);
    this.applyDataChange(normalized);
    this.emitStudioChanged('add_floor', { floorId });
    return floorId;
  }

  calibrateVenue({
    coordinateScale,
    calibratedWidthMeters,
    scaleCalibrated,
    northBearingDeg,
    originX,
    originY,
    hallWidth,
    hallDepth,
    venueType,
    nameAr,
    nameEn,
  } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    let appliedCalibration = false;

    if (Number(hallWidth) >= 16) copy.venue.hall.width = Number(hallWidth);
    if (Number(hallDepth) >= 16) copy.venue.hall.depth = Number(hallDepth);

    if (Number(coordinateScale) > 0) {
      copy.coordinateScale = +Number(coordinateScale).toFixed(4);
      copy.venue.scaleCalibrated = true;
      appliedCalibration = true;
    } else if (Number(calibratedWidthMeters) > 0 && copy.venue.hall?.width > 0) {
      copy.coordinateScale = +(Number(calibratedWidthMeters) / copy.venue.hall.width).toFixed(4);
      copy.venue.scaleCalibrated = true;
      appliedCalibration = true;
    } else if (scaleCalibrated !== undefined) {
      copy.venue.scaleCalibrated = Boolean(scaleCalibrated);
      appliedCalibration = Boolean(scaleCalibrated);
    }

    if (northBearingDeg !== undefined && Number.isFinite(Number(northBearingDeg))) {
      copy.venue.northBearingDeg = Number(northBearingDeg);
    }
    if (originX !== undefined && originY !== undefined) {
      copy.venue.origin = [Number(originX) || 0, Number(originY) || 0];
    }
    if (venueType && VENUE_TYPES.includes(venueType)) copy.venue.venueType = venueType;
    if (nameAr) copy.venue.nameAr = String(nameAr).trim();
    if (nameEn) copy.venue.nameEn = String(nameEn).trim();

    const prevCalibrated = copy.venue.scaleCalibrated;
    const normalized = normalizeVenueDataset(copy);
    // Finding #85: Only mark calibrated when a valid calibration value was actually applied
    if (!appliedCalibration && prevCalibrated === false) {
      normalized.venue.scaleCalibrated = false;
    }
    this.applyDataChange(normalized);
    this.emitStudioChanged('calibrate_venue');
    return normalized;
  }

  setFloorBackgroundPlan(floorId, { url, opacity = 0.42, width, height, depth, x = 0, y = 0 } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    const fl = copy.venue.floors.find(f => f.id === floorId);
    if (!fl) return false;
    const resolvedH = Number(height ?? depth) || copy.venue.hall.depth;
    fl.backgroundPlan = url
      ? {
          url,
          opacity: Number.isFinite(Number(opacity)) ? Number(opacity) : 0.42,
          width: Number(width) || copy.venue.hall.width,
          height: resolvedH,
          x: Number(x) || 0,
          y: Number(y) || 0,
        }
      : null;
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('background_plan', { floorId });
    return true;
  }

  // -------------------------------------------------------------------------
  // ENTITY, WALL, CORRIDOR & GRAPH AUTHORING
  // -------------------------------------------------------------------------
  updateBooth(boothId, patch) {
    if (this.lockedLayers.has('booths')) return false;
    const current = this.getData();
    const idx = current.booths.findIndex(b => b.id === boothId);
    if (idx === -1) return false;

    const existing = current.booths[idx];
    let nextCode = null;
    if (patch.code !== undefined && String(patch.code).trim()) {
      nextCode = String(patch.code).trim().toUpperCase();
      if (nextCode !== existing.code.toUpperCase()) {
        const duplicate = current.booths.some((other, i) =>
          i !== idx && (other.code.toUpperCase() === nextCode || String(other.id).toUpperCase() === nextCode)
        );
        if (duplicate) return false;
      }
    }

    this.pushSnapshot();
    const copy = cloneDataset(current);
    const b = copy.booths[idx];
    const prevX = b.x;
    const prevY = b.y;
    const geomChanged = (
      (patch.x !== undefined && this.snap(patch.x) !== b.x) ||
      (patch.y !== undefined && this.snap(patch.y) !== b.y) ||
      (patch.w !== undefined && Math.max(1.5, this.snap(patch.w)) !== b.w) ||
      (patch.d !== undefined && Math.max(1.5, this.snap(patch.d)) !== b.d) ||
      (patch.rotation !== undefined && (Number(patch.rotation) || 0) !== (b.rotation || 0)) ||
      patch.openSides !== undefined
    );

    if (patch.x !== undefined) b.x = this.snap(patch.x);
    if (patch.y !== undefined) b.y = this.snap(patch.y);
    if (patch.w !== undefined) b.w = Math.max(1.5, this.snap(patch.w));
    if (patch.d !== undefined) b.d = Math.max(1.5, this.snap(patch.d));
    if (patch.rotation !== undefined) b.rotation = Number(patch.rotation) || 0;
    if (Array.isArray(patch.openSides) && patch.openSides.length) b.openSides = patch.openSides;
    if (Array.isArray(patch.polygon)) b.polygon = patch.polygon;
    if (nextCode) b.code = nextCode;

    if (geomChanged) {
      const dx = b.x - prevX;
      const dy = b.y - prevY;
      if (!Array.isArray(patch.polygon)) {
        this._translateBoothGeometryAndEntrances(b, dx, dy, copy.navgraph.nodes);
      }
    }

    // Finding #35: Keep canonical nameAr/nameEn synchronized with publisherAr/publisherEn edits
    const editableStrings = ['nameAr', 'nameEn', 'publisherAr', 'publisherEn', 'categoryAr', 'categoryEn', 'descriptionAr', 'descriptionEn', 'hoursAr', 'hoursEn', 'website', 'availability', 'color'];
    for (const field of editableStrings) {
      if (patch[field] !== undefined) b[field] = patch[field];
    }
    if (patch.publisherAr !== undefined && patch.nameAr === undefined) b.nameAr = patch.publisherAr;
    if (patch.nameAr !== undefined && patch.publisherAr === undefined) b.publisherAr = patch.nameAr;
    if (patch.publisherEn !== undefined && patch.nameEn === undefined) b.nameEn = patch.publisherEn;
    if (patch.nameEn !== undefined && patch.publisherEn === undefined) b.publisherEn = patch.nameEn;

    if (patch.section !== undefined) {
      b.section = patch.section;
      const secObj = copy.venue.sections.find(s => s.id === patch.section);
      if (secObj && !patch.color) b.color = secObj.color;
    }
    if (patch.template !== undefined && BOOTH_TEMPLATES[patch.template]) {
      b.template = patch.template;
      b.height = BOOTH_TEMPLATES[patch.template].wallH;
    }
    if (patch.validationStatus !== undefined) b.validationStatus = patch.validationStatus;

    if (geomChanged || !Array.isArray(b.entry) || b.entry.length !== 2) {
      b.entry = this.computeBoothEntrance(b);
      b.navNodeId = this.findClosestNodeId(copy.navgraph.nodes, b.entry[0], b.entry[1], b.floorId || 'F1');
    } else if (!b.navNodeId) {
      b.navNodeId = this.findClosestNodeId(copy.navgraph.nodes, b.entry[0], b.entry[1], b.floorId || 'F1');
    }

    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized, b.id);
    this.emitStudioChanged('update_booth', { id: b.id });
    return true;
  }

  updateFacility(facId, patch) {
    if (this.lockedLayers.has('facilities')) return false;
    const current = this.getData();
    const idx = current.facilities.findIndex(f => f.id === facId);
    if (idx === -1) return false;
    this.pushSnapshot();
    const copy = cloneDataset(current);
    const f = copy.facilities[idx];
    if (patch.x !== undefined) f.x = this.snap(patch.x);
    if (patch.y !== undefined) f.y = this.snap(patch.y);
    if (patch.nameAr !== undefined) f.nameAr = patch.nameAr;
    if (patch.nameEn !== undefined) f.nameEn = patch.nameEn;
    if (patch.type !== undefined) f.type = patch.type;
    if (patch.code !== undefined) f.code = patch.code;
    f.entry = [f.x, f.y];
    f.navNodeId = this.findClosestNodeId(copy.navgraph.nodes, f.x, f.y, f.floorId || 'F1');

    const gate = copy.venue.gates?.find(g => g.id === facId);
    if (gate) {
      gate.x = f.x;
      gate.y = f.y;
      if (patch.nameAr) gate.nameAr = patch.nameAr;
      if (patch.nameEn) gate.nameEn = patch.nameEn;
    }

    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized, f.id);
    this.emitStudioChanged('update_facility', { id: f.id });
    return true;
  }

  /**
   * Findings #41 & #42: O(1) Incremental Drag Preview!
   * Updates only the single dragged entity + polygon vertices + alignment guides without cloning
   * or normalizing the full 5,000-unit dataset or rebuilding the 2D/3D scenes per pointermove.
   */
  previewDragMove(target, newPos) {
    if (!target || !newPos) return;
    if (this.lockedLayers.has(target.kind === 'booth' ? 'booths' : 'facilities')) return;

    const liveData = this.getData();
    if (!this._dragSnapshotPushed) {
      this.pushSnapshot();
      this._dragSnapshotPushed = true;
      this._dragState = {
        targetId: target.id,
        kind: target.kind,
        moved: false,
      };
    }

    const posX = Array.isArray(newPos) ? Number(newPos[0]) : Number(newPos.x);
    const posY = Array.isArray(newPos) ? Number(newPos[1]) : Number(newPos.y);
    if (!Number.isFinite(posX) || !Number.isFinite(posY)) return;

    const floorId = target.item?.floorId || 'F1';
    let previewPayload = null;

    if (target.kind === 'booth') {
      const b = liveData.booths.find(item => item.id === target.id);
      if (!b) return;
      const snapped = this.computeEdgeSnapAndGuides(b.id, posX, posY, b.w, b.d, floorId);
      const dx = snapped.x - b.x;
      const dy = snapped.y - b.y;
      b.x = snapped.x;
      b.y = snapped.y;
      this._translateBoothGeometryAndEntrances(b, dx, dy, []);
      b.entry = this.computeBoothEntrance(b);
      previewPayload = { x: b.x, y: b.y, dx, dy, polygon: b.polygon };
    } else if (target.kind === 'facility') {
      const f = liveData.facilities.find(item => item.id === target.id);
      if (!f) return;
      f.x = this.snap(posX);
      f.y = this.snap(posY);
      f.entry = [f.x, f.y];
      const gate = liveData.venue.gates?.find(g => g.id === f.id);
      if (gate) { gate.x = f.x; gate.y = f.y; }
      this.activeGuides = [];
      previewPayload = { x: f.x, y: f.y };
    } else if (target.kind === 'zone') {
      const z = liveData.venue.zones?.find(item => item.id === target.id);
      if (!z) return;
      z.x = this.snap(posX);
      z.y = this.snap(posY);
      this.activeGuides = [];
      previewPayload = { x: z.x, y: z.y };
    }

    if (this._dragState) this._dragState.moved = true;
    if (previewPayload && this.onIncrementalDragPreview) {
      this.onIncrementalDragPreview(target, previewPayload, this.activeGuides);
    }
  }

  commitDragMove() {
    const dragInfo = this._dragState;
    this._dragSnapshotPushed = false;
    this._dragState = null;
    this.activeGuides = [];

    if (dragInfo?.moved) {
      const copy = cloneDataset(this.getData());
      if (dragInfo.kind === 'booth') {
        const b = copy.booths.find(item => item.id === dragInfo.targetId);
        if (b) {
          b.entry = this.computeBoothEntrance(b);
          b.navNodeId = this.findClosestNodeId(copy.navgraph.nodes, b.entry[0], b.entry[1], b.floorId || 'F1');
          if (Array.isArray(b.entrances)) {
            for (const ent of b.entrances) {
              ent.navNodeId = this.findClosestNodeId(copy.navgraph.nodes, ent.x, ent.y, b.floorId || 'F1');
            }
          }
        }
      } else if (dragInfo.kind === 'facility') {
        const f = copy.facilities.find(item => item.id === dragInfo.targetId);
        if (f) {
          f.navNodeId = this.findClosestNodeId(copy.navgraph.nodes, f.x, f.y, f.floorId || 'F1');
        }
      }
      const normalized = normalizeVenueDataset(copy);
      this.applyDataChange(normalized, dragInfo.targetId);
    }
    this.emitStudioChanged('drag_move');
  }

  addBooth(sectionId = 'A', overrides = {}) {
    if (this.lockedLayers.has('booths')) return null;
    const current = this.getData();
    this.pushSnapshot();
    const copy = cloneDataset(current);
    const floorId = overrides.floorId || this.state.activeFloor || 'F1';
    const secId = copy.venue.sections.some(s => s.id === sectionId)
      ? sectionId
      : (copy.venue.sections[0]?.id || 'A');

    const used = new Set(copy.booths.flatMap(b => [String(b.id).toUpperCase(), String(b.code).toUpperCase()]));
    let seq = copy.booths.filter(b => b.section === secId).length + 51;
    let code = `${secId}-${String(seq).padStart(2, '0')}`;
    while (used.has(code.toUpperCase())) {
      seq++;
      code = `${secId}-${String(seq).padStart(2, '0')}`;
    }

    const x = overrides.x !== undefined ? this.snap(overrides.x) : 66;
    const y = overrides.y !== undefined ? this.snap(overrides.y) : 44;
    const w = overrides.w !== undefined ? Math.max(1.5, this.snap(overrides.w)) : 3;
    const d = overrides.d !== undefined ? Math.max(1.5, this.snap(overrides.d)) : 3;
    const openSides = Array.isArray(overrides.openSides) && overrides.openSides.length ? [...overrides.openSides] : ['south'];
    const entry = this.computeBoothEntrance({ x, y, w, d, openSides });
    const navNodeId = this.findClosestNodeId(copy.navgraph.nodes, entry[0], entry[1], floorId);
    const vType = copy.venue.venueType || 'exhibition';
    const defaultTpl = vType === 'mall' ? 'retail-store' : (vType === 'hospital' ? 'clinic-room' : (vType === 'office' ? 'office-pod' : 'standard'));
    const pubAr = overrides.publisherAr || overrides.nameAr || `وحدة جديدة ${code}`;
    const pubEn = overrides.publisherEn || overrides.nameEn || `New Unit ${code}`;

    copy.booths.push({
      id: code,
      code,
      floorId,
      section: secId,
      x,
      y,
      w,
      d,
      rotation: Number(overrides.rotation) || 0,
      ...(Array.isArray(overrides.polygon) ? { polygon: overrides.polygon } : {}),
      ...(Array.isArray(overrides.entrances) && overrides.entrances.length ? { entrances: overrides.entrances } : {}),
      ...(overrides.color ? { color: overrides.color } : {}),
      ...(overrides.entityType ? { entityType: overrides.entityType } : {}),
      ...(overrides.category ? { category: overrides.category } : {}),
      template: overrides.template || defaultTpl,
      openSides,
      entry,
      navNodeId,
      nameAr: pubAr,
      nameEn: pubEn,
      publisherAr: pubAr,
      publisherEn: pubEn,
      categoryAr: overrides.categoryAr || 'وحدات',
      categoryEn: overrides.categoryEn || 'Units',
    });
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized, code);
    this.emitStudioChanged('add_booth', { code });
    return code;
  }

  addFacility(type = 'info', coords = null) {
    if (this.lockedLayers.has('facilities')) return null;
    const current = this.getData();
    this.pushSnapshot();
    const copy = cloneDataset(current);
    const usedIds = new Set([
      ...copy.facilities.map(f => String(f.id).toLowerCase()),
      ...(copy.venue.gates || []).map(g => String(g.id).toLowerCase()),
    ]);
    let idx = copy.facilities.filter(f => f.type === type).length + 1;
    let id = `${type}-custom-${idx}`;
    while (usedIds.has(id.toLowerCase())) {
      idx++;
      id = `${type}-custom-${idx}`;
    }
    const x = coords?.x !== undefined ? this.snap(coords.x) : +(copy.venue.hall.width * 0.5).toFixed(2);
    const y = coords?.y !== undefined ? this.snap(coords.y) : +(copy.venue.hall.depth * 0.65).toFixed(2);
    const floorId = this.state.activeFloor || 'F1';

    if (type === 'gate') {
      // Finding #39: Allocate an unused gate-{n} ID checking both gates and facilities
      let gSeq = (copy.venue.gates?.length || 0) + 1;
      while (usedIds.has(`gate-${gSeq}`)) {
        gSeq++;
      }
      const gNum = String(gSeq);
      id = `gate-${gNum}`;
      copy.venue.gates = copy.venue.gates || [];
      copy.venue.gates.push({
        id,
        number: gNum,
        floorId,
        nameAr: `مدخل ${gNum}`,
        nameEn: `Entrance ${gNum}`,
        shortAr: `مدخل ${gNum}`,
        shortEn: `Gate ${gNum}`,
        x,
        y,
        side: 'south',
        main: false,
      });
    }

    copy.facilities.push({
      id,
      floorId,
      type,
      code: type === 'gate' ? `G-${id.replace('gate-', '')}` : `${type.slice(0, 3).toUpperCase()}-${idx + 9}`,
      nameAr: type === 'gate' ? `مدخل ${id.replace('gate-', '')}` : `مرفق جديد (${type})`,
      nameEn: type === 'gate' ? `Entrance ${id.replace('gate-', '')}` : `New Facility (${type})`,
      x,
      y,
      entry: [x, y],
      navNodeId: this.findClosestNodeId(copy.navgraph.nodes, x, y, floorId),
    });
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized, id);
    this.emitStudioChanged('add_facility', { id, type });
    return id;
  }

  addWall({ x1, y1, x2, y2, thickness = 0.25, height = 3.2, floorId } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    copy.venue.walls = copy.venue.walls || [];
    const fl = floorId || this.state.activeFloor || 'F1';
    const id = `${fl}-wall-${copy.venue.walls.length + 1}-${Date.now().toString(36).slice(-3)}`;
    copy.venue.walls.push({
      id,
      floorId: fl,
      x1: this.snap(x1),
      y1: this.snap(y1),
      x2: this.snap(x2),
      y2: this.snap(y2),
      thickness: Number(thickness) || 0.25,
      height: Number(height) || 3.2,
    });
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('add_wall', { id });
    return id;
  }

  addWalkableArea({ x, y, w = 12, d = 4, floorId } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    copy.venue.walkableAreas = copy.venue.walkableAreas || [];
    const fl = floorId || this.state.activeFloor || 'F1';
    const id = `${fl}-corridor-${copy.venue.walkableAreas.length + 1}`;
    copy.venue.walkableAreas.push({
      id,
      floorId: fl,
      x: this.snap(x),
      y: this.snap(y),
      w: Math.max(1.5, this.snap(w)),
      d: Math.max(1.5, this.snap(d)),
    });
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('add_walkable', { id });
    return id;
  }

  addNavNode(x, y, { floorId, connectNearest = true, type = 'aisle' } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    const fl = floorId || this.state.activeFloor || 'F1';
    const sx = this.snap(x), sy = this.snap(y);
    const nearest = connectNearest ? this.findClosestNodeId(copy.navgraph.nodes, sx, sy, fl) : '';
    const id = `${fl}-st-n${copy.navgraph.nodes.length + 1}`;
    copy.navgraph.nodes.push({ id, x: sx, y: sy, floorId: fl, type });
    if (nearest) {
      copy.navgraph.edges.push({
        id: `${fl}-st-e${copy.navgraph.edges.length + 1}`,
        from: nearest,
        to: id,
        floorId: fl,
        aisleWidth: 4.0,
      });
    }
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('add_nav_node', { id });
    return id;
  }

  addNavEdge(fromId, toId, { oneWay = false, type = 'aisle', aisleWidth = 4.0 } = {}) {
    if (!fromId || !toId || fromId === toId) return null;
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    const a = copy.navgraph.nodes.find(n => n.id === fromId);
    const b = copy.navgraph.nodes.find(n => n.id === toId);
    if (!a || !b) return null;
    const isCrossFloor = (a.floorId || 'F1') !== (b.floorId || 'F1');
    const resolvedType = isCrossFloor && type === 'aisle' ? 'elevator' : type;
    const id = `edge-${fromId}-${toId}`;
    copy.navgraph.edges.push({
      id,
      from: fromId,
      to: toId,
      floorId: a.floorId || 'F1',
      type: resolvedType,
      ...(isCrossFloor ? { transitionType: resolvedType } : {}),
      oneWay: Boolean(oneWay),
      accessible: resolvedType !== 'stairs' && resolvedType !== 'escalator',
      aisleWidth,
    });
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('add_nav_edge', { id });
    return id;
  }

  addVerticalTransition({ type = 'elevator', x, y, fromFloor = 'F1', toFloor = 'F2' } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    const sx = x !== undefined ? this.snap(x) : +(copy.venue.hall.width * 0.5).toFixed(2);
    const sy = y !== undefined ? this.snap(y) : +(copy.venue.hall.depth * 0.5).toFixed(2);

    const nFrom = `${fromFloor}-${type}-n${Date.now().toString(36).slice(-3)}`;
    const nTo = `${toFloor}-${type}-n${Date.now().toString(36).slice(-3)}`;
    const nearFrom = this.findClosestNodeId(copy.navgraph.nodes, sx, sy, fromFloor);
    const nearTo = this.findClosestNodeId(copy.navgraph.nodes, sx, sy, toFloor);

    copy.navgraph.nodes.push(
      { id: nFrom, x: sx, y: sy, floorId: fromFloor, type },
      { id: nTo, x: sx, y: sy, floorId: toFloor, type }
    );
    if (nearFrom) copy.navgraph.edges.push({ id: `e-${nearFrom}-${nFrom}`, from: nearFrom, to: nFrom, floorId: fromFloor, aisleWidth: 3.5 });
    if (nearTo) copy.navgraph.edges.push({ id: `e-${nearTo}-${nTo}`, from: nearTo, to: nTo, floorId: toFloor, aisleWidth: 3.5 });
    // Finding #37: Set transitionType on cross-floor edges so validator recognizes the floor connection
    copy.navgraph.edges.push({
      id: `vlink-${nFrom}-${nTo}`,
      from: nFrom,
      to: nTo,
      floorId: fromFloor,
      type,
      transitionType: type,
      accessible: type === 'elevator' || type === 'ramp',
      weight: type === 'elevator' ? 14 : 18,
    });

    const facId = `${type}-${fromFloor}-${toFloor}-${copy.facilities.length + 1}`;
    copy.facilities.push({
      id: facId,
      floorId: fromFloor,
      type,
      code: `${type.slice(0, 3).toUpperCase()}-${copy.facilities.length + 1}`,
      nameAr: `${type === 'elevator' ? 'مصعد' : (type === 'ramp' ? 'منحدر' : 'سلم')} (${fromFloor}↔${toFloor})`,
      nameEn: `${type.toUpperCase()} (${fromFloor}↔${toFloor})`,
      x: sx,
      y: sy,
      entry: [sx, sy],
      navNodeId: nFrom,
    });

    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized, facId);
    this.emitStudioChanged('add_vertical_transition', { facId, type });
    return facId;
  }

  // -------------------------------------------------------------------------
  // DUPLICATE, DELETE, MULTI-SELECT, GROUP/UNGROUP & COPY/PASTE
  // -------------------------------------------------------------------------
  duplicateEntity(entityId) {
    const current = this.getData();
    const booth = current.booths.find(b => b.id === entityId);
    if (booth) {
      // Finding #89: Preserve polygon, rotation, openSides, and authored entrances translated by snapped delta
      const nextX = this.snap(booth.x + booth.w + 1.0);
      const nextY = this.snap(booth.y);
      const dx = nextX - booth.x;
      const dy = nextY - booth.y;
      const translatedPoly = Array.isArray(booth.polygon)
        ? booth.polygon.map(pt => [+(pt[0] + dx).toFixed(2), +(pt[1] + dy).toFixed(2)])
        : undefined;
      const translatedEntrances = Array.isArray(booth.entrances)
        ? booth.entrances.filter(e => !e.generated).map(e => ({
            ...e,
            x: +(e.x + dx).toFixed(2),
            y: +(e.y + dy).toFixed(2),
            navNodeId: '',
          }))
        : undefined;
      return this.addBooth(booth.section, {
        floorId: booth.floorId,
        x: nextX,
        y: nextY,
        w: booth.w,
        d: booth.d,
        rotation: booth.rotation || 0,
        polygon: translatedPoly,
        entrances: translatedEntrances,
        openSides: booth.openSides,
        color: booth.color,
        entityType: booth.entityType,
        category: booth.category,
        template: booth.template,
        publisherAr: `${booth.publisherAr} (نسخة)`,
        publisherEn: `${booth.publisherEn} (Copy)`,
      });
    }
    const fac = current.facilities.find(f => f.id === entityId);
    if (fac) {
      return this.addFacility(fac.type, { x: fac.x + 3, y: fac.y });
    }
    return null;
  }

  deleteEntity(entityId) {
    const current = this.getData();
    const hasBooth = current.booths.some(b => b.id === entityId);
    const hasFac = current.facilities.some(f => f.id === entityId);
    if (!hasBooth && !hasFac) return false;
    // Finding #88: Honor matching layer locks before taking a snapshot or deleting
    if (hasBooth && this.lockedLayers.has('booths')) return false;
    if (hasFac && this.lockedLayers.has('facilities')) return false;

    this.pushSnapshot();
    const copy = cloneDataset(current);
    copy.booths = copy.booths.filter(b => b.id !== entityId);
    copy.facilities = copy.facilities.filter(f => f.id !== entityId);
    copy.venue.gates = (copy.venue.gates || []).filter(g => g.id !== entityId);
    this.multiSelectedIds.delete(entityId);

    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized, null);
    this.emitStudioChanged('delete_entity', { id: entityId });
    return true;
  }

  toggleMultiSelect(entityId) {
    if (!entityId) return;
    if (this.multiSelectedIds.has(entityId)) this.multiSelectedIds.delete(entityId);
    else this.multiSelectedIds.add(entityId);
  }

  clearMultiSelect() {
    this.multiSelectedIds.clear();
  }

  getMultiSelectedBooths() {
    const data = this.getData();
    return data.booths.filter(b => this.multiSelectedIds.has(b.id));
  }

  groupSelected(groupName = null) {
    if (this.multiSelectedIds.size < 2) return null;
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    const gid = groupName || `grp-${Date.now().toString(36).slice(-4)}`;
    for (const b of copy.booths) {
      if (this.multiSelectedIds.has(b.id)) {
        b.customMetadata = { ...(b.customMetadata || {}), groupId: gid };
      }
    }
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('group', { groupId: gid, count: this.multiSelectedIds.size });
    return gid;
  }

  ungroupSelected() {
    if (this.multiSelectedIds.size === 0) return false;
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    for (const b of copy.booths) {
      if (this.multiSelectedIds.has(b.id) && b.customMetadata?.groupId) {
        delete b.customMetadata.groupId;
      }
    }
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('ungroup');
    return true;
  }

  copySelection(fallbackSelectedId = null) {
    const ids = this.multiSelectedIds.size > 0
      ? [...this.multiSelectedIds]
      : (fallbackSelectedId ? [fallbackSelectedId] : []);
    if (ids.length === 0) return 0;
    const data = this.getData();
    this.clipboard = data.booths
      .filter(b => ids.includes(b.id))
      .map(b => JSON.parse(JSON.stringify(b)));
    return this.clipboard.length;
  }

  pasteSelection(offsetX = 4, offsetY = 4) {
    if (!this.clipboard || this.clipboard.length === 0) return [];
    const created = [];
    for (const item of this.clipboard) {
      // Finding #89: Preserve polygon, rotation, openSides, and authored entrances translated by snapped offset
      const nextX = this.snap(item.x + offsetX);
      const nextY = this.snap(item.y + offsetY);
      const dx = nextX - item.x;
      const dy = nextY - item.y;
      const translatedPoly = Array.isArray(item.polygon)
        ? item.polygon.map(pt => [+(pt[0] + dx).toFixed(2), +(pt[1] + dy).toFixed(2)])
        : undefined;
      const translatedEntrances = Array.isArray(item.entrances)
        ? item.entrances.filter(e => !e.generated).map(e => ({
            ...e,
            x: +(e.x + dx).toFixed(2),
            y: +(e.y + dy).toFixed(2),
            navNodeId: '',
          }))
        : undefined;
      const code = this.addBooth(item.section, {
        floorId: this.state.activeFloor || item.floorId,
        x: nextX,
        y: nextY,
        w: item.w,
        d: item.d,
        rotation: item.rotation || 0,
        polygon: translatedPoly,
        entrances: translatedEntrances,
        openSides: item.openSides,
        color: item.color,
        entityType: item.entityType,
        category: item.category,
        template: item.template,
        publisherAr: item.publisherAr,
        publisherEn: item.publisherEn,
      });
      if (code) created.push(code);
    }
    return created;
  }

  setLayerLocked(layerName, locked) {
    if (locked) this.lockedLayers.add(layerName);
    else this.lockedLayers.delete(layerName);
  }

  updateSectionColor(sectionId, hexColor) {
    const current = this.getData();
    this.pushSnapshot();
    const copy = cloneDataset(current);
    const sec = copy.venue.sections.find(s => s.id === sectionId);
    if (!sec) return false;
    sec.color = hexColor;
    for (const b of copy.booths) {
      if (b.section === sectionId) b.color = hexColor;
    }
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('section_color', { sectionId, hexColor });
    return true;
  }

  toggleEdgeClosed(edgeId) {
    const current = this.getData();
    this.pushSnapshot();
    const copy = cloneDataset(current);
    const edge = copy.navgraph.edges.find(e => e.id === edgeId);
    if (!edge) return false;
    edge.closed = !edge.closed;
    this.syncClosedEdges(copy);
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('toggle_edge_closed', { edgeId, closed: edge.closed });
    return edge.closed;
  }

  toggleEdgeOneWay(edgeId) {
    const current = this.getData();
    this.pushSnapshot();
    const copy = cloneDataset(current);
    const edge = copy.navgraph.edges.find(e => e.id === edgeId);
    if (!edge) return false;
    edge.oneWay = !edge.oneWay;
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    this.emitStudioChanged('toggle_edge_oneway', { edgeId, oneWay: edge.oneWay });
    return edge.oneWay;
  }

  getAssetLibrary(searchQuery = '') {
    const q = String(searchQuery || '').trim().toLowerCase();
    const items = Object.entries(BOOTH_TEMPLATES).map(([id, cfg]) => ({
      id,
      kind: 'unit-template',
      wallH: cfg.wallH,
      fixture: cfg.fixture,
      hasCounter: cfg.hasCounter,
    }));
    const facTypes = ['gate', 'restroom', 'prayer', 'info', 'cafe', 'restaurant', 'medical', 'elevator', 'stairs', 'escalator', 'ramp', 'vip', 'conference', 'kids', 'stage'];
    for (const ft of facTypes) {
      items.push({ id: ft, kind: 'facility-archetype' });
    }
    return q ? items.filter(it => it.id.toLowerCase().includes(q) || it.kind.includes(q)) : items;
  }

  findClosestNodeId(nodes, x, y, floorId = 'F1') {
    let best = null;
    let bestD = Infinity;
    for (const n of nodes) {
      if ((n.floorId || 'F1') !== floorId) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bestD) { bestD = d; best = n; }
    }
    if (!best && nodes.length > 0) best = nodes[0];
    return best?.id || '';
  }

  validate() {
    return validateVenueDataset(this.getData());
  }

  // -------------------------------------------------------------------------
  // VERSIONED DRAFT -> VALIDATE -> PUBLISH (OCC) -> ROLLBACK WORKFLOW
  // -------------------------------------------------------------------------
  getStorageKey(venueIdOverride = null) {
    const vid = venueIdOverride || this.getData()?.venue?.id || this.state.venueId || 'default';
    return `${STUDIO_STORAGE_PREFIX}${vid}`;
  }

  getPublishedVersions(storageKeyOverride = null) {
    try {
      const raw = localStorage.getItem(storageKeyOverride || this.getStorageKey());
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async publishVersion({ label = '', requireValid = true, expectedRevision = null } = {}) {
    const report = this.validate();
    // Phase 5: Reject invalid or uncalibrated maps before publishing
    if (requireValid && !report.valid) {
      return { ok: false, error: 'VALIDATION_FAILED', report };
    }

    const snapshot = cloneDataset(this.getData());
    const targetVenueId = snapshot.venue?.id || this.state.venueId || 'default';
    // Finding #36: Capture immutable storageKey alongside venue snapshot before awaiting server request
    const capturedStorageKey = this.getStorageKey(targetVenueId);
    const ackRev = this.getAcknowledgedRevision(targetVenueId);
    const baseRevision = expectedRevision !== null && expectedRevision !== undefined
      ? Number(expectedRevision)
      : (ackRev !== null ? ackRev : (snapshot.venue?.revision !== undefined ? Number(snapshot.venue.revision) : null));

    const versionMeta = {
      versionId: `v${Date.now()}`,
      venueId: targetVenueId,
      revision: (Number.isFinite(baseRevision) && baseRevision >= 1 ? baseRevision : (Number(snapshot.venue?.revision) || 1)),
      label: label || `Version ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
      publishedAt: new Date().toISOString(),
      persistenceMode: 'browser-local-draft',
      entityCount: snapshot.booths.length + snapshot.facilities.length,
      valid: report.valid,
      dataset: snapshot,
    };

    let serverPersisted = false;
    const adminToken = this.getAdminToken?.() || null;
    if (this.publishEndpoint && adminToken) {
      try {
        const headers = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        };
        if (baseRevision !== null && Number.isFinite(baseRevision)) {
          headers['If-Match'] = String(baseRevision);
        }
        const res = await fetch(this.publishEndpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            venueId: targetVenueId,
            label: versionMeta.label,
            expectedRevision: baseRevision,
            dataset: snapshot,
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (res.ok && payload.ok) {
          serverPersisted = true;
          this.lastConflict = null;
          versionMeta.persistenceMode = payload.persistenceMode || 'server-persisted';
          if (payload.version?.versionId) versionMeta.versionId = payload.version.versionId;
          if (Number.isFinite(payload.revision)) {
            versionMeta.revision = payload.revision;
            snapshot.venue.revision = payload.revision;
            this.recordAcknowledgedRevision(targetVenueId, payload.revision);
            if (this.getData()?.venue?.id === targetVenueId) {
              this.getData().venue.revision = payload.revision;
            }
          }
          VenueLoader.saveOfflineSnapshot(snapshot, `published:${targetVenueId}`);
        } else if (res.status === 401 || res.status === 403) {
          return { ok: false, status: res.status, error: 'UNAUTHORIZED_PUBLISH' };
        } else if (res.status === 409) {
          this.lastConflict = {
            venueId: targetVenueId,
            currentRevision: payload.currentRevision ?? null,
            error: payload.error || 'REVISION_CONFLICT',
            detectedAt: new Date().toISOString(),
          };
          return {
            ok: false,
            status: 409,
            error: payload.error || 'REVISION_CONFLICT',
            currentRevision: payload.currentRevision ?? null,
          };
        } else if (res.status === 422) {
          return {
            ok: false,
            status: 422,
            error: 'VALIDATION_FAILED',
            report: payload.report || report,
          };
        } else if (res.status !== 404) {
          // Never mask 400 / 413 / 429 / 500 server failures as a successful browser-local-draft publish
          return {
            ok: false,
            status: res.status,
            error: payload.error || `HTTP_${res.status}`,
          };
        }
      } catch {
        // Network offline / static host: fall back to browser-local-draft if localStorage succeeds
      }
    }

    let localSaved = false;
    try {
      const versions = this.getPublishedVersions(capturedStorageKey);
      versions.unshift(versionMeta);
      localStorage.setItem(capturedStorageKey, JSON.stringify(versions.slice(0, 8)));
      if (!serverPersisted) {
        localStorage.setItem('nazzem_studio_last_local_venue', targetVenueId);
      } else if (localStorage.getItem('nazzem_studio_last_local_venue') === targetVenueId) {
        localStorage.removeItem('nazzem_studio_last_local_venue');
      }
      localSaved = true;
    } catch {
      localSaved = false;
    }

    // Finding #38: Never report ok: true when neither server nor localStorage persisted the snapshot!
    if (!serverPersisted && !localSaved) {
      return { ok: false, error: 'PERSISTENCE_FAILED' };
    }

    this.emitStudioChanged('publish_version', {
      venueId: targetVenueId,
      versionId: versionMeta.versionId,
      revision: versionMeta.revision,
      persistenceMode: versionMeta.persistenceMode,
      auditSynced: true,
    });
    return { ok: true, version: versionMeta, revision: versionMeta.revision, report };
  }

  rollbackVersion(versionId = null) {
    const versions = this.getPublishedVersions();
    if (versions.length === 0) return false;
    const target = versionId
      ? versions.find(v => v.versionId === versionId)
      : (versions[1] || versions[0]);
    if (!target?.dataset) return false;

    this.pushSnapshot();
    const normalized = this._stampAcknowledgedRevision(normalizeVenueDataset(target.dataset));
    this.syncClosedEdges(normalized);
    this._reconcileActiveFloor(normalized);
    this.applyDataChange(normalized);
    this.emitStudioChanged('rollback_version', { versionId: target.versionId });
    return true;
  }

  async rollbackServerVersion(versionId = null, { revision = null, expectedRevision = null } = {}) {
    const adminToken = this.getAdminToken?.() || null;
    const originVenueId = this.getData()?.venue?.id || this.state.venueId || 'riyadh';
    if (!adminToken) {
      return { ok: false, error: 'UNAUTHORIZED_ROLLBACK' };
    }
    const ackRev = expectedRevision !== null && expectedRevision !== undefined
      ? Number(expectedRevision)
      : (this.getAcknowledgedRevision(originVenueId) ?? (this.getData()?.venue?.revision !== undefined ? Number(this.getData().venue.revision) : null));

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    };
    if (ackRev !== null && Number.isFinite(ackRev)) {
      headers['If-Match'] = String(ackRev);
    }

    const res = await fetch(`./api/venues/${encodeURIComponent(originVenueId)}/rollback`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        versionId,
        ...(revision !== null && revision !== undefined ? { revision: Number(revision) } : {}),
        ...(ackRev !== null && Number.isFinite(ackRev) ? { expectedRevision: ackRev } : {}),
      }),
    });
    const payload = await res.json().catch(() => ({}));
    if (res.status === 409) {
      this.lastConflict = {
        venueId: originVenueId,
        currentRevision: payload.currentRevision ?? null,
        error: payload.error || 'REVISION_CONFLICT',
        detectedAt: new Date().toISOString(),
      };
      return {
        ok: false,
        status: 409,
        error: payload.error || 'REVISION_CONFLICT',
        currentRevision: payload.currentRevision ?? null,
      };
    }
    if (!res.ok || !payload.ok || !payload.dataset) {
      return { ok: false, status: res.status, error: payload.error || `HTTP_${res.status}` };
    }

    this.lastConflict = null;
    this.recordAcknowledgedRevision(originVenueId, payload.revision);
    const normalized = this._stampAcknowledgedRevision(normalizeVenueDataset(payload.dataset));
    VenueLoader.saveOfflineSnapshot(normalized, `published:${originVenueId}`);

    // Finding #49: Do not overwrite another venue's active state if the operator switched venues while rollback was in flight!
    const activeVenueId = this.getData()?.venue?.id || this.state.venueId || 'riyadh';
    if (activeVenueId !== originVenueId) {
      return {
        ok: true,
        appliedLocally: false,
        venueId: originVenueId,
        revision: payload.revision,
        versionId: payload.versionId,
        dataset: normalized,
      };
    }

    this.pushSnapshot();
    this.syncClosedEdges(normalized);
    this._reconcileActiveFloor(normalized);
    this.applyDataChange(normalized);
    this.emitStudioChanged('rollback_server_version', {
      venueId: originVenueId,
      versionId: payload.versionId,
      revision: payload.revision,
    });
    return {
      ok: true,
      appliedLocally: true,
      venueId: originVenueId,
      revision: payload.revision,
      versionId: payload.versionId,
      dataset: normalized,
    };
  }

  /**
   * Resolves a 409 REVISION_CONFLICT by fetching the latest committed server revision for the venue,
   * preserving the operator's local edits on the undo stack before syncing to server head.
   */
  async syncWithServerHead(venueIdOverride = null) {
    const targetVenueId = venueIdOverride || this.getData()?.venue?.id || this.state.venueId || 'riyadh';
    try {
      const res = await fetch(`./api/venues/${encodeURIComponent(targetVenueId)}/published`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.published || !payload?.dataset) {
        return { ok: false, error: payload?.error || `HTTP_${res.status}` };
      }
      const normalized = normalizeVenueDataset(payload.dataset);
      if (Number.isFinite(payload.revision)) {
        normalized.venue.revision = payload.revision;
      }
      this.recordAcknowledgedRevision(targetVenueId, normalized.venue.revision);
      this.lastConflict = null;
      VenueLoader.saveOfflineSnapshot(normalized, `published:${targetVenueId}`);

      const activeVenueId = this.getData()?.venue?.id || this.state.venueId || 'riyadh';
      if (activeVenueId !== targetVenueId) {
        return { ok: true, appliedLocally: false, revision: normalized.venue.revision, dataset: normalized };
      }

      this.pushSnapshot();
      this.syncClosedEdges(normalized);
      this._reconcileActiveFloor(normalized);
      this.applyDataChange(normalized);
      this.emitStudioChanged('sync_server_head', {
        venueId: targetVenueId,
        revision: normalized.venue.revision,
      });
      return { ok: true, appliedLocally: true, revision: normalized.venue.revision, dataset: normalized };
    } catch (err) {
      return { ok: false, error: err?.message || 'NETWORK_ERROR' };
    }
  }

  async fetchServerRevisions() {
    const adminToken = this.getAdminToken?.() || null;
    const venueId = this.getData()?.venue?.id || this.state.venueId || 'riyadh';
    const headers = adminToken ? { Authorization: `Bearer ${adminToken}` } : {};
    const res = await fetch(`./api/venues/${encodeURIComponent(venueId)}/revisions`, { headers });
    if (!res.ok) return { ok: false, revisions: [] };
    return res.json();
  }

  restoreLatestPublishedDraftIfAny(venueIdOverride = null) {
    const versions = this.getPublishedVersions(this.getStorageKey(venueIdOverride));
    if (!versions.length || !versions[0]?.dataset) return null;
    if (versions[0].persistenceMode !== 'browser-local-draft') return null;
    return normalizeVenueDataset(versions[0].dataset);
  }

  /**
   * Collects ALL navigable QR items for the authored venue (checkpoints, booths/rooms, and facilities)
   * using permanent dynamic QR identifiers (`?venue=<id>&qr=<qrId>`) with ZERO silent 120-unit truncation!
   */
  collectBulkQRItems(baseUrl = (typeof window !== 'undefined' ? window.location.origin + window.location.pathname : 'http://localhost:4173/')) {
    const data = this.getData();
    // Finding #40: Always resolve against the authored dataset's venue.id first
    const venueId = data.venue?.id || this.state.venueId || 'riyadh';
    const floorNames = new Map((data.venue.floors || []).map(f => [f.id, `${f.nameAr} / ${f.nameEn}`]));
    const items = [];
    const gateIds = new Set();
    const usedQrIds = new Map();
    for (const g of (data.venue.gates || [])) {
      reserveStoredQrId(usedQrIds, 'gate', g.id, g.qrId);
    }
    for (const z of (data.venue.zones || [])) {
      reserveStoredQrId(usedQrIds, 'zone', z.id, z.qrId);
    }
    for (const b of data.booths) {
      reserveStoredQrId(usedQrIds, 'booth', b.id, b.qrId);
    }
    for (const f of data.facilities) {
      if (f.type === 'gate') continue;
      reserveStoredQrId(usedQrIds, 'facility', f.id, f.qrId);
    }

    for (const g of (data.venue.gates || [])) {
      gateIds.add(g.id);
      const qrId = allocatePermanentQrId(venueId, 'gate', g.id, g.qrId, usedQrIds);
      items.push({
        id: g.id,
        qrId,
        title: `${g.nameAr} / ${g.nameEn}`,
        code: g.shortEn || g.id,
        floorName: floorNames.get(g.floorId || 'F1') || (g.floorId || 'F1'),
        subtitle: 'QR Checkpoint — أنت هنا / You Are Here',
        isCheckpoint: true,
        url: `${baseUrl}?venue=${encodeURIComponent(venueId)}&checkpoint=${encodeURIComponent(g.id)}`,
      });
    }

    // Finding #86: Export ALL units (no silent .slice(0, 120) cap!)
    for (const b of data.booths) {
      const qrId = allocatePermanentQrId(venueId, 'booth', b.id, b.qrId, usedQrIds);
      items.push({
        id: b.id,
        qrId,
        title: `${b.nameAr || b.publisherAr} / ${b.nameEn || b.publisherEn}`,
        code: b.code,
        floorName: floorNames.get(b.floorId || 'F1') || (b.floorId || 'F1'),
        subtitle: `${data.venue.nameEn} · ${b.floorId || 'F1'}`,
        isCheckpoint: false,
        url: `${baseUrl}?venue=${encodeURIComponent(venueId)}&qr=${encodeURIComponent(qrId)}`,
      });
    }

    for (const f of data.facilities) {
      if (gateIds.has(f.id)) continue;
      const qrId = allocatePermanentQrId(venueId, 'facility', f.id, f.qrId, usedQrIds);
      items.push({
        id: f.id,
        qrId,
        title: `${f.nameAr} / ${f.nameEn}`,
        code: f.code || f.id,
        floorName: floorNames.get(f.floorId || 'F1') || (f.floorId || 'F1'),
        subtitle: `${data.venue.nameEn} · ${f.floorId || 'F1'}`,
        isCheckpoint: false,
        url: `${baseUrl}?venue=${encodeURIComponent(venueId)}&qr=${encodeURIComponent(qrId)}`,
      });
    }

    return { venueId, venueName: data.venue.nameEn || venueId, items };
  }

  exportBulkPrintableQRCards(baseUrl = undefined, { pageSize = 48 } = {}) {
    const { venueName, items } = this.collectBulkQRItems(baseUrl);
    return generateBulkQRPrintableHtml(items, `${venueName} — QR Directory`, { pageSize });
  }

  exportBulkQRZip(baseUrl = undefined, { pageSize = 48 } = {}) {
    const { venueName, items } = this.collectBulkQRItems(baseUrl);
    return generateBulkQRZipBytes(items, { venueName: `${venueName} — QR Directory`, pageSize });
  }

  exportJSON() {
    const data = this.getData();
    return JSON.stringify({
      schemaVersion: data.schemaVersion || '3.1.0',
      coordinateScale: data.coordinateScale || 1.0,
      venue: data.venue,
      booths: data.booths,
      facilities: data.facilities,
      navgraph: data.navgraph,
      books: data.books,
    }, null, 2);
  }

  importJSON(jsonText) {
    const parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    this.pushSnapshot();
    const normalized = normalizeVenueDataset(parsed);
    // Finding #40: Keep state.venueId and activeFloor aligned with imported dataset
    this.state.venueId = normalized.venue.id;
    this._reconcileActiveFloor(normalized);
    this.syncClosedEdges(normalized);
    this.applyDataChange(normalized);
    this.state.syncURL?.();
    this.emitStudioChanged('import_json', { venueId: normalized.venue.id, booths: normalized.booths.length });
    return this.validate();
  }
}
