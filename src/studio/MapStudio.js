/**
 * MapStudio — Interactive Venue Authoring & Validation Toolset (Phase 14)
 *
 * Functional authoring capabilities:
 * - Select & edit any booth/facility/gate (move X/Y with grid snapping, resize W/D, rotate, edit publisher/code/section/template)
 * - Add new Booths & Service Facilities snapped to the walkable navigation graph
 * - Toggle navigation graph overlay & mark aisle edges Open vs Temporarily Closed / Restricted
 * - Edit Section A–G palette colors live across 2D & 3D
 * - 25-step Undo / Redo history stack
 * - Live venue geometry & graph connectivity validator (overlaps, out-of-bounds, disconnected nodes)
 * - Import & Export versioned v2.0 Venue JSON
 */
import { BOOTH_TEMPLATES, normalizeVenueDataset, validateVenueDataset } from '../data/VenueSchema.js';

function cloneDataset(data) {
  return JSON.parse(JSON.stringify({
    schemaVersion: data.schemaVersion,
    coordinateScale: data.coordinateScale,
    venue: data.venue,
    booths: data.booths,
    facilities: data.facilities,
    navgraph: data.navgraph,
    books: data.books,
  }));
}

export class MapStudio {
  constructor({ state, getData, applyDataChange }) {
    this.state = state;
    this.getData = getData;
    this.applyDataChange = applyDataChange;

    this.undoStack = [];
    this.redoStack = [];
    this.maxHistory = 25;
    this.gridSnap = 0.5;
    this.showNavGraph = false;
  }

  snap(val) {
    if (!this.gridSnap || this.gridSnap <= 0) return +Number(val).toFixed(2);
    return +(Math.round(Number(val) / this.gridSnap) * this.gridSnap).toFixed(2);
  }

  pushSnapshot() {
    this.undoStack.push(cloneDataset(this.getData()));
    if (this.undoStack.length > this.maxHistory) this.undoStack.shift();
    this.redoStack = [];
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }

  undo() {
    if (!this.canUndo()) return false;
    this.redoStack.push(cloneDataset(this.getData()));
    const prev = normalizeVenueDataset(this.undoStack.pop());
    this.applyDataChange(prev);
    return true;
  }

  redo() {
    if (!this.canRedo()) return false;
    this.undoStack.push(cloneDataset(this.getData()));
    const next = normalizeVenueDataset(this.redoStack.pop());
    this.applyDataChange(next);
    return true;
  }

  updateBooth(boothId, patch) {
    const current = this.getData();
    const idx = current.booths.findIndex(b => b.id === boothId);
    if (idx === -1) return false;
    this.pushSnapshot();

    const copy = cloneDataset(current);
    const b = copy.booths[idx];
    if (patch.x !== undefined) b.x = this.snap(patch.x);
    if (patch.y !== undefined) b.y = this.snap(patch.y);
    if (patch.w !== undefined) b.w = Math.max(1.5, this.snap(patch.w));
    if (patch.d !== undefined) b.d = Math.max(1.5, this.snap(patch.d));
    if (patch.rotation !== undefined) b.rotation = Number(patch.rotation) || 0;
    if (patch.code !== undefined && patch.code.trim()) {
      b.code = patch.code.trim().toUpperCase();
      b.id = b.code;
    }
    if (patch.publisherAr !== undefined) b.publisherAr = patch.publisherAr;
    if (patch.publisherEn !== undefined) b.publisherEn = patch.publisherEn;
    if (patch.section !== undefined) {
      b.section = patch.section;
      const secObj = copy.venue.sections.find(s => s.id === patch.section);
      if (secObj) b.color = secObj.color;
    }
    if (patch.template !== undefined && BOOTH_TEMPLATES[patch.template]) {
      b.template = patch.template;
      b.height = BOOTH_TEMPLATES[patch.template].wallH;
    }

    // Recompute entry & snap navNodeId to nearest walkable node on same floor
    const cx = +(b.x + b.w / 2).toFixed(2);
    const cy = b.openSides?.includes('north') ? +(b.y - 1.5).toFixed(2) : +(b.y + b.d + 1.5).toFixed(2);
    b.entry = [cx, cy];
    b.navNodeId = this.findClosestNodeId(copy.navgraph.nodes, cx, cy, b.floorId || 'F1');

    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized, b.id);
    return true;
  }

  addBooth(sectionId = 'A') {
    const current = this.getData();
    this.pushSnapshot();
    const copy = cloneDataset(current);
    const num = copy.booths.filter(b => b.section === sectionId).length + 1;
    const code = `${sectionId}-${String(num + 50).padStart(2, '0')}`;
    const x = 66, y = 44, w = 3, d = 3;
    const navNodeId = this.findClosestNodeId(copy.navgraph.nodes, x + 1.5, y + 4.5, 'F1');
    copy.booths.push({
      id: code,
      code,
      floorId: this.state.activeFloor || 'F1',
      section: sectionId,
      x,
      y,
      w,
      d,
      template: 'standard',
      openSides: ['south'],
      entry: [x + 1.5, y + 4.5],
      navNodeId,
      publisherAr: `عارض جديد ${code}`,
      publisherEn: `New Exhibitor ${code}`,
      categoryAr: 'دور النشر',
      categoryEn: 'Publishers',
    });
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized, code);
    return code;
  }

  addFacility(type = 'info') {
    const current = this.getData();
    this.pushSnapshot();
    const copy = cloneDataset(current);
    const idx = copy.facilities.filter(f => f.type === type).length + 1;
    const id = `${type}-custom-${idx}`;
    const x = 75, y = 66;
    const floorId = this.state.activeFloor || 'F1';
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
    return id;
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
    return true;
  }

  toggleEdgeClosed(edgeId) {
    const current = this.getData();
    this.pushSnapshot();
    const copy = cloneDataset(current);
    const edge = copy.navgraph.edges.find(e => e.id === edgeId);
    if (!edge) return false;
    edge.closed = !edge.closed;
    if (edge.closed) this.state.closedEdges.add(edgeId);
    else this.state.closedEdges.delete(edgeId);
    const normalized = normalizeVenueDataset(copy);
    this.applyDataChange(normalized);
    return edge.closed;
  }

  findClosestNodeId(nodes, x, y, floorId = 'F1') {
    let best = nodes[0];
    let bestD = Infinity;
    for (const n of nodes) {
      if ((n.floorId || 'F1') !== floorId) continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bestD) { bestD = d; best = n; }
    }
    return best?.id || '';
  }

  validate() {
    return validateVenueDataset(this.getData());
  }

  exportJSON() {
    const data = this.getData();
    return JSON.stringify({
      schemaVersion: data.schemaVersion,
      coordinateScale: data.coordinateScale,
      venue: data.venue,
      booths: data.booths,
      facilities: data.facilities,
      navgraph: data.navgraph,
      books: data.books,
    }, null, 2);
  }

  importJSON(jsonText) {
    const parsed = JSON.parse(jsonText);
    this.pushSnapshot();
    const normalized = normalizeVenueDataset(parsed);
    this.applyDataChange(normalized);
    return this.validate();
  }
}
