/**
 * LODManager — 4-Level Screen-Space Dynamic Level-of-Detail Controller (Phase 2)
 *
 * Uses projected screen-space pixel size of a canonical 3m booth footprint rather than raw distance alone,
 * paired with +-12% hysteresis deadbands to eliminate visual popping during zoom.
 *
 * LOD 0: Exhibition Overview  — Colored booth blocks, major section badges, primary gates & key facilities, active route/dest.
 * LOD 1: Section Overview     — Booth outlines, outer walls, overhead 3D section cubes, simplified facility structures.
 * LOD 2: Detailed Booth View  — Structural frames, dark-navy shelves, counters, fascia signboards, booth numbers.
 * LOD 3: Close-Up Experience  — Detailed book-spine shelves, display tables, chairs, potted plants, track spotlights, gallery panels.
 */
export const LOD_NAMES = ['Overview', 'Section', 'Booth Detail', 'Close-Up'];

// Screen-space pixel width thresholds for a 3.0m booth (calibrated for 720p–1080p viewports)
const UP_THRESHOLDS = [0, 29, 52, 88];     // thresholds to upgrade LOD (0->1, 1->2, 2->3)
const DOWN_THRESHOLDS = [0, 24.5, 44, 74]; // lower thresholds to downgrade LOD (hysteresis deadband)

export class LODManager {
  constructor() {
    this.currentLevel = 0;
    this.lastBoothPx = 0;
  }

  computeBoothScreenPx(camera, target, viewportHeight, lodBias = 1.0) {
    const dist = Math.max(4, camera.position.distanceTo(target));
    const vFovRad = (camera.fov * Math.PI) / 180;
    const visibleWorldHeight = 2 * dist * Math.tan(vFovRad * 0.5);
    const pxPer3m = (3.0 / Math.max(1, visibleWorldHeight)) * Math.max(320, viewportHeight) * lodBias;
    return pxPer3m;
  }

  update(camera, target, viewportHeight, lodBias = 1.0, forceLevel = null) {
    if (forceLevel !== null && forceLevel >= 0 && forceLevel <= 3) {
      const changed = forceLevel !== this.currentLevel;
      this.currentLevel = forceLevel;
      return { level: this.currentLevel, name: LOD_NAMES[this.currentLevel], changed, boothPx: this.lastBoothPx };
    }

    const px = this.computeBoothScreenPx(camera, target, viewportHeight, lodBias);
    this.lastBoothPx = +px.toFixed(1);

    let next = this.currentLevel;
    // Check upgrades
    while (next < 3 && px >= UP_THRESHOLDS[next + 1]) {
      next++;
    }
    // Check downgrades with hysteresis margin
    while (next > 0 && px < DOWN_THRESHOLDS[next]) {
      next--;
    }

    const changed = next !== this.currentLevel;
    this.currentLevel = next;
    return {
      level: this.currentLevel,
      name: LOD_NAMES[this.currentLevel],
      changed,
      boothPx: this.lastBoothPx,
    };
  }
}
