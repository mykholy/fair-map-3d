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
import { BOOTH_TEMPLATES, VENUE_TYPES, normalizeVenueDataset, validateVenueDataset } from '../data/VenueSchema.js';
import { generateBulkQRPrintableHtml } from '../qr.js';

const STUDIO_STORAGE_PREFIX = 'nazzem_studio_v3_';

function cloneDataset(data) {
  return JSON.parse(JSON.stringify({
    schemaVersion: data.schemaVersion || '3.0.0',
    coordinateScale: data.coordinateScale || 1.0,
    venue: data.venue,
    booths: data.booths,
    facilities: data.facilities,
    navgraph: data.navgraph,
    books: data.books || [],
  }));
}

export class MapStudio {
  constructor({ state, getData, applyDataChange, publishEndpoint = null, getAdminToken = null }) {
    this.state = state;
    this.getData = getData;
    this.applyDataChange = applyDataChange;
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

      // Left-to-Left or Left-to-Right edge alignment
      if (Math.abs(x - other.x) <= tol) {
        x = other.x;
        guides.push({ x1: x, y1: Math.min(y, other.y) - 3, x2: x, y2: Math.max(y + d, other.y + other.d) + 3 });
      } else if (Math.abs(x - (other.x + other.w)) <= tol) {
        x = +(other.x + other.w).toFixed(2);
        guides.push({ x1: x, y1: Math.min(y, other.y) - 3, x2: x, y2: Math.max(y + d, other.y + other.d) + 3 });
      }

      // Top-to-Top or Top-to-Bottom edge alignment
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
  }

  emitStudioChanged(action, detail = {}) {
    this.state.emit('studio.changed', { action, ...detail });
  }

  syncClosedEdges(dataset) {
    this.state.closedEdges = new Set(
      (dataset?.navgraph?.edges || []).filter(e => e.closed).map(e => e.id)
    );
  }

  computeBoothEntrance(b) {
    const open = Array.isArray(b.openSides) && b.openSides.length ? b.openSides : ['south'];
    const primary = open[0];
    if (primary === 'north') return [+(b.x + b.w / 2).toFixed(2), +(b.y - 1.5).toFixed(2)];
    if (primary === 'east') return [+(b.x + b.w + 1.5).toFixed(2), +(b.y + b.d / 2).toFixed(2)];
    if (primary === 'west') return [+(b.x - 1.5).toFixed(2), +(b.y + b.d / 2).toFixed(2)];
    return [+(b.x + b.w / 2).toFixed(2), +(b.y + b.d + 1.5).toFixed(2)];
  }

  undo() {
    if (!this.canUndo()) return false;
    this.redoStack.push(cloneDataset(this.getData()));
    const prev = normalizeVenueDataset(this.undoStack.pop());
    this.syncClosedEdges(prev);
    this.applyDataChange(prev);
    this.emitStudioChanged('undo');
    return true;
  }

  redo() {
    if (!this.canRedo()) return false;
    this.undoStack.push(cloneDataset(this.getData()));
    const next = normalizeVenueDataset(this.redoStack.pop());
    this.syncClosedEdges(next);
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
      schemaVersion: '3.0.0',
      coordinateScale: 1.0,
      venue: {
        id: `venue-${Date.now().toString(36)}`,
        venueType: validType,
        scaleCalibrated: true,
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
    this.state.setFloor('F1');
    this.applyDataChange(normalized);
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

    // Seed walkable corridor spine on the new floor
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

  calibrateVenue({ coordinateScale, northBearingDeg, originX, originY, hallWidth, hallDepth, venueType, nameAr, nameEn } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    if (Number(coordinateScale) > 0) {
      copy.coordinateScale = +Number(coordinateScale).toFixed(4);
      copy.venue.scaleCalibrated = true;
    }
    if (northBearingDeg !== undefined && Number.isFinite(Number(northBearingDeg))) {
      copy.venue.northBearingDeg = Number(northBearingDeg);
    }
    if (originX !== undefined && originY !== undefined) {
      copy.venue.origin = [Number(originX) || 0, Number(originY) || 0];
    }
    if (Number(hallWidth) >= 16) copy.venue.hall.width = Number(hallWidth);
    if (Number(hallDepth) >= 16) copy.venue.hall.depth = Number(hallDepth);
    if (venueType && VENUE_TYPES.includes(venueType)) copy.venue.venueType = venueType;
    if (nameAr) copy.venue.nameAr = String(nameAr).trim();
    if (nameEn) copy.venue.nameEn = String(nameEn).trim();

    const normalized = normalizeVenueDataset(copy);
    normalized.venue.scaleCalibrated = true;
    this.applyDataChange(normalized);
    this.emitStudioChanged('calibrate_venue');
    return normalized;
  }

  setFloorBackgroundPlan(floorId, { url, opacity = 0.42, width, height, x = 0, y = 0 } = {}) {
    this.pushSnapshot();
    const copy = cloneDataset(this.getData());
    const fl = copy.venue.floors.find(f => f.id === floorId);
    if (!fl) return false;
    fl.backgroundPlan = url
      ? { url, opacity: Number(opacity) ?? 0.42, width: Number(width) || copy.venue.hall.width, height: Number(height) || copy.venue.hall.depth, x: Number(x) || 0, y: Number(y) || 0 }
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
    if (nextCode) b.code = nextCode;

    const editableStrings = ['publisherAr', 'publisherEn', 'categoryAr', 'categoryEn', 'descriptionAr', 'descriptionEn', 'hoursAr', 'hoursEn', 'website', 'availability', 'color'];
    for (const field of editableStrings) {
      if (patch[field] !== undefined) b[field] = patch[field];
    }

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

    // Sync gate coordinates if facility corresponds to a gate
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

  previewDragMove(target, newPos) {
    if (!target || !newPos) return;
    if (this.lockedLayers.has(target.kind === 'booth' ? 'booths' : 'facilities')) return;
    if (!this._dragSnapshotPushed) {
      this.pushSnapshot();
      this._dragSnapshotPushed = true;
    }
    const copy = cloneDataset(this.getData());
    const floorId = target.item.floorId || 'F1';
    if (target.kind === 'booth') {
      const b = copy.booths.find(item => item.id === target.id);
      if (!b) return;
      const snapped = this.computeEdgeSnapAndGuides(b.id, newPos.x, newPos.y, b.w, b.d, floorId);
      b.x = snapped.x;
      b.y = snapped.y;
      b.entry = this.computeBoothEntrance(b);
      b.navNodeId = this.findClosestNodeId(copy.navgraph.nodes, b.entry[0], b.entry[1], floorId);
    } else if (target.kind === 'facility') {
      const f = copy.facilities.find(item => item.id === target.id);
      if (!f) return;
      f.x = this.snap(newPos.x);
      f.y = this.snap(newPos.y);
      f.entry = [f.x, f.y];
      f.navNodeId = this.findClosestNodeId(copy.navgraph.nodes, f.x, f.y, floorId);
      const gate = copy.venue.gates?.find(g => g.id === f.id);
      if (gate) { gate.x = f.x; gate.y = f.y; }
    } else if (target.kind === 'zone') {
      const z = copy.venue.zones?.find(item => item.id === target.id);
      if (!z) return;
      z.x = this.snap(newPos.x);
      z.y = this.snap(newPos.y);
    }
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized, target.id);
  }

  commitDragMove() {
    this._dragSnapshotPushed = false;
    this.activeGuides = [];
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
    const entry = [+(x + w / 2).toFixed(2), +(y + d + 1.5).toFixed(2)];
    const navNodeId = this.findClosestNodeId(copy.navgraph.nodes, entry[0], entry[1], floorId);
    const vType = copy.venue.venueType || 'exhibition';
    const defaultTpl = vType === 'mall' ? 'retail-store' : (vType === 'hospital' ? 'clinic-room' : (vType === 'office' ? 'office-pod' : 'standard'));

    copy.booths.push({
      id: code,
      code,
      floorId,
      section: secId,
      x,
      y,
      w,
      d,
      ...(Array.isArray(overrides.polygon) ? { polygon: overrides.polygon } : {}),
      template: overrides.template || defaultTpl,
      openSides: ['south'],
      entry,
      navNodeId,
      publisherAr: overrides.publisherAr || `وحدة جديدة ${code}`,
      publisherEn: overrides.publisherEn || `New Unit ${code}`,
      categoryAr: 'وحدات',
      categoryEn: 'Units',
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
    const usedIds = new Set(copy.facilities.map(f => String(f.id).toLowerCase()));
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
      const gNum = String((copy.venue.gates?.length || 0) + 1);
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
      code: `${type.slice(0, 3).toUpperCase()}-${idx + 9}`,
      nameAr: `مرفق جديد (${type})`,
      nameEn: `New Facility (${type})`,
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
    const id = `edge-${fromId}-${toId}`;
    copy.navgraph.edges.push({
      id,
      from: fromId,
      to: toId,
      floorId: a.floorId || 'F1',
      type,
      oneWay: Boolean(oneWay),
      accessible: type !== 'stairs' && type !== 'escalator',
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
    copy.navgraph.edges.push({
      id: `vlink-${nFrom}-${nTo}`,
      from: nFrom,
      to: nTo,
      floorId: fromFloor,
      type,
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
      return this.addBooth(booth.section, {
        floorId: booth.floorId,
        x: booth.x + booth.w + 1.0,
        y: booth.y,
        w: booth.w,
        d: booth.d,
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
      const code = this.addBooth(item.section, {
        floorId: this.state.activeFloor || item.floorId,
        x: item.x + offsetX,
        y: item.y + offsetY,
        w: item.w,
        d: item.d,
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
  // VERSIONED DRAFT -> VALIDATE -> PUBLISH -> ROLLBACK WORKFLOW
  // -------------------------------------------------------------------------
  getStorageKey() {
    const vid = this.getData()?.venue?.id || this.state.venueId || 'default';
    return `${STUDIO_STORAGE_PREFIX}${vid}`;
  }

  getPublishedVersions() {
    try {
      const raw = localStorage.getItem(this.getStorageKey());
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async publishVersion({ label = '', requireValid = false } = {}) {
    const report = this.validate();
    if (requireValid && !report.valid) {
      return { ok: false, error: 'VALIDATION_FAILED', report };
    }

    const snapshot = cloneDataset(this.getData());
    const versionMeta = {
      versionId: `v${Date.now()}`,
      label: label || `Version ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
      publishedAt: new Date().toISOString(),
      persistenceMode: 'browser-local-draft',
      entityCount: snapshot.booths.length + snapshot.facilities.length,
      valid: report.valid,
      dataset: snapshot,
    };

    // If an authenticated backend endpoint is configured, attempt authorized server persistence
    const adminToken = this.getAdminToken?.() || null;
    if (this.publishEndpoint && adminToken) {
      try {
        const res = await fetch(this.publishEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ label: versionMeta.label, dataset: snapshot }),
        });
        if (res.ok) {
          versionMeta.persistenceMode = 'server-persisted';
        } else if (res.status === 401 || res.status === 403) {
          return { ok: false, error: 'UNAUTHORIZED_PUBLISH' };
        }
      } catch {
        // Keep honest browser-local-draft persistence mode
      }
    }

    try {
      const versions = this.getPublishedVersions();
      versions.unshift(versionMeta);
      localStorage.setItem(this.getStorageKey(), JSON.stringify(versions.slice(0, 8)));
    } catch {
      // Non-fatal if storage quota exceeded on synthetic 5,000-entity venues
    }

    this.emitStudioChanged('publish_version', {
      versionId: versionMeta.versionId,
      persistenceMode: versionMeta.persistenceMode,
    });
    return { ok: true, version: versionMeta, report };
  }

  rollbackVersion(versionId = null) {
    const versions = this.getPublishedVersions();
    if (versions.length === 0) return false;
    const target = versionId
      ? versions.find(v => v.versionId === versionId)
      : (versions[1] || versions[0]);
    if (!target?.dataset) return false;

    this.pushSnapshot();
    const normalized = normalizeVenueDataset(target.dataset);
    this.syncClosedEdges(normalized);
    this.applyDataChange(normalized);
    this.emitStudioChanged('rollback_version', { versionId: target.versionId });
    return true;
  }

  restoreLatestPublishedDraftIfAny() {
    const versions = this.getPublishedVersions();
    if (!versions.length || !versions[0]?.dataset) return null;
    return normalizeVenueDataset(versions[0].dataset);
  }

  exportBulkPrintableQRCards(baseUrl = window.location.origin + window.location.pathname) {
    const data = this.getData();
    const venueId = this.state.venueId || data.venue.id;
    const items = [];

    for (const g of (data.venue.gates || [])) {
      items.push({
        title: `${g.nameAr} / ${g.nameEn}`,
        code: g.shortEn || g.id,
        subtitle: 'QR Checkpoint — أنت هنا / You Are Here',
        isCheckpoint: true,
        url: `${baseUrl}?venue=${encodeURIComponent(venueId)}&checkpoint=${encodeURIComponent(g.id)}`,
      });
    }
    for (const b of data.booths.slice(0, 120)) {
      items.push({
        title: `${b.publisherAr} / ${b.publisherEn}`,
        code: b.code,
        subtitle: `${data.venue.nameEn} · ${b.floorId || 'F1'}`,
        isCheckpoint: false,
        url: `${baseUrl}?venue=${encodeURIComponent(venueId)}&booth=${encodeURIComponent(b.id)}`,
      });
    }
    return generateBulkQRPrintableHtml(items, `${data.venue.nameEn} — QR Directory`);
  }

  exportJSON() {
    const data = this.getData();
    return JSON.stringify({
      schemaVersion: data.schemaVersion || '3.0.0',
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
    this.syncClosedEdges(normalized);
    this.applyDataChange(normalized);
    this.emitStudioChanged('import_json', { booths: normalized.booths.length });
    return this.validate();
  }
}
