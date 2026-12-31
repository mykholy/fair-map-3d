/**
 * ResourceTracker — Deterministic GPU & Event Lifecycle Manager (Phase 1.5)
 * Ensures zero memory leaks across repeated routing, selection, 2D/3D switches, and Map Studio edits.
 */
export class ResourceTracker {
  constructor() {
    this.geometries = new Set();
    this.materials = new Set();
    this.textures = new Set();
    this.listeners = [];
  }

  trackGeometry(geo) {
    if (geo) this.geometries.add(geo);
    return geo;
  }

  trackMaterial(mat) {
    if (mat) this.materials.add(mat);
    return mat;
  }

  trackTexture(tex) {
    if (tex) this.textures.add(tex);
    return tex;
  }

  addListener(target, type, fn, options) {
    if (!target) return;
    target.addEventListener(type, fn, options);
    this.listeners.push({ target, type, fn, options });
  }

  /**
   * Safely disposes transient child meshes inside a dynamic Group (e.g. route ribbon)
   * unless marked `userData.shared = true`.
   */
  disposeGroupChildren(group) {
    if (!group) return;
    for (let i = group.children.length - 1; i >= 0; i--) {
      const child = group.children[i];
      group.remove(child);
      child.traverse?.((obj) => {
        if (obj.geometry && !obj.userData?.sharedGeometry && !this.geometries.has(obj.geometry)) {
          obj.geometry.dispose();
        }
        if (obj.material && !obj.userData?.sharedMaterial) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!this.materials.has(m)) m.dispose();
          }
        }
      });
    }
  }

  disposeObjectTree(root) {
    if (!root) return;
    root.traverse?.((obj) => {
      if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
        obj.dispose();
      }
      if (obj.geometry && !obj.userData?.sharedGeometry && !this.geometries.has(obj.geometry)) {
        obj.geometry.dispose();
      }
      if (obj.material && !obj.userData?.sharedMaterial) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !this.materials.has(m)) m.dispose();
        }
      }
    });
  }

  disposeSceneResources() {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();
  }

  disposeAll() {
    this.disposeSceneResources();
    for (const { target, type, fn, options } of this.listeners) {
      target.removeEventListener(type, fn, options);
    }
    this.listeners = [];
  }
}
