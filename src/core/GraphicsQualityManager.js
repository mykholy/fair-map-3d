/**
 * GraphicsQualityManager — Adaptive Graphics Tier Controller (Phase 1.4)
 * Modes: 'auto' (default), 'low', 'medium', 'high', 'ultra'.
 * Uses frame-time hysteresis & 4.5s cooldown to prevent oscillation while preserving crisp readability on every tier.
 */
export const QUALITY_PRESETS = {
  low: {
    id: 'low',
    dprCap: 1.0,
    shadows: false,
    shadowMapSize: 512,
    floorTexScale: 0.65,
    showDecor: false,      // hides plants/chairs/spotlights
    showCeilingLights: false,
    labelBudget: 18,
    lodBias: 0.78,
  },
  medium: {
    id: 'medium',
    dprCap: 1.25,
    shadows: false,        // relies on baked floor AO + warm lightmap pools for super fast rendering!
    shadowMapSize: 1024,
    floorTexScale: 0.85,
    showDecor: true,
    showCeilingLights: true,
    labelBudget: 28,
    lodBias: 0.92,
  },
  high: {
    id: 'high',
    dprCap: 1.65,
    shadows: true,
    shadowMapSize: 1536,
    floorTexScale: 1.0,
    showDecor: true,
    showCeilingLights: true,
    labelBudget: 40,
    lodBias: 1.0,
  },
  ultra: {
    id: 'ultra',
    dprCap: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    floorTexScale: 1.25,
    showDecor: true,
    showCeilingLights: true,
    labelBudget: 56,
    lodBias: 1.15,
  },
};

const TIER_ORDER = ['low', 'medium', 'high', 'ultra'];

export class GraphicsQualityManager {
  constructor({ renderer, initialMode = 'auto', onTierChange }) {
    this.renderer = renderer;
    this.mode = QUALITY_PRESETS[initialMode] || initialMode === 'auto' ? initialMode : 'auto';
    this.onTierChange = onTierChange;
    this.lastSwitchTime = performance.now();
    this.cooldownMs = 4500;
    this.isSoftwareGL = this.detectSoftwareRenderer();
    this.resolvedTier = this.mode === 'auto' ? this.pickInitialAutoTier() : this.mode;
  }

  detectSoftwareRenderer() {
    try {
      const gl = this.renderer.getContext();
      const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
      const name = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : (gl?.getParameter(gl.RENDERER) || '');
      return /SwiftShader|llvmpipe|Software|Basic Render/i.test(String(name));
    } catch {
      return false;
    }
  }

  pickInitialAutoTier() {
    if (this.isSoftwareGL) return 'medium';
    const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 4;
    const mem = typeof navigator !== 'undefined' ? (navigator.deviceMemory || 4) : 4;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile) return (cores >= 6 && mem >= 6) ? 'medium' : 'low';
    if (cores >= 8 && mem >= 8) return 'high';
    return 'medium';
  }

  getPreset() {
    return QUALITY_PRESETS[this.resolvedTier] || QUALITY_PRESETS.high;
  }

  setMode(mode) {
    if (mode !== 'auto' && !QUALITY_PRESETS[mode]) return;
    this.mode = mode;
    const nextTier = mode === 'auto' ? this.pickInitialAutoTier() : mode;
    const changed = nextTier !== this.resolvedTier;
    this.resolvedTier = nextTier;
    this.lastSwitchTime = performance.now();
    this.applyToRenderer();
    if (changed) this.onTierChange?.(this.getPreset(), this.mode);
    else this.onTierChange?.(this.getPreset(), this.mode);
  }

  applyToRenderer() {
    const preset = this.getPreset();
    const deviceDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
    const targetDpr = Math.min(deviceDpr, preset.dprCap);
    if (this.renderer.getPixelRatio() !== targetDpr) {
      this.renderer.setPixelRatio(targetDpr);
    }
    this.renderer.shadowMap.enabled = preset.shadows;
    if (preset.shadows) {
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  /**
   * Evaluates measured rolling frame times in 'auto' mode with hysteresis & cooldown.
   */
  evaluateAutoQuality(metrics, now = performance.now()) {
    if (this.mode !== 'auto') return;
    if (now - this.lastSwitchTime < this.cooldownMs) return;
    if (!metrics || metrics.totalFrames < 18 || metrics.avgFrameMs <= 0) return;

    const idx = TIER_ORDER.indexOf(this.resolvedTier);
    // Downshift if sustained P95 > 42ms (below ~24fps); upshift only if avg < 11ms with generous margin
    if (metrics.p95FrameMs > 42 && idx > 0 && !this.isSoftwareGL) {
      this.resolvedTier = TIER_ORDER[idx - 1];
      this.lastSwitchTime = now;
      this.applyToRenderer();
      this.onTierChange?.(this.getPreset(), this.mode);
    } else if (metrics.avgFrameMs < 10.5 && metrics.p95FrameMs < 15.5 && idx < TIER_ORDER.length - 2 && !this.isSoftwareGL) {
      this.resolvedTier = TIER_ORDER[idx + 1];
      this.lastSwitchTime = now;
      this.applyToRenderer();
      this.onTierChange?.(this.getPreset(), this.mode);
    }
  }
}
