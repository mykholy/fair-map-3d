/**
 * RenderScheduler — Single Authoritative Frame-Rate-Independent Animation & Render Loop (Phase 1.1)
 * Features:
 * - Zero duplicate requestAnimationFrame loops
 * - On-demand render invalidation (0 RAF when scene is idle)
 * - Cached static shadow map invalidation (renderer.shadowMap.autoUpdate = false)
 * - Page Visibility API & IntersectionObserver offscreen suspension
 * - Reduced-motion media query awareness
 * - WebGL context loss & restoration handling
 */
export class RenderScheduler {
  constructor({ renderer, canvas, tracker, onFrame, onContextRestored }) {
    this.renderer = renderer;
    this.canvas = canvas;
    this.tracker = tracker;
    this.onFrame = onFrame;
    this.onContextRestored = onContextRestored;

    // Disable automatic per-frame shadow recalculation!
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;

    this.rafId = null;
    this.activeLoops = 0;
    this.dirty = true;
    this.isPageVisible = typeof document !== 'undefined' ? !document.hidden : true;
    this.isOnScreen = true;
    this.isContextLost = false;
    this.isEnabled = true; // false when in 2D mode
    this.reducedMotion = typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

    this.lastTimestamp = 0;
    this.frameTimes = [];
    this.maxSamples = 90;
    this.lastDrawCalls = 0;
    this.lastTriangles = 0;
    this.totalFramesRendered = 0;

    this.continuousTasks = new Set(); // string tags like 'camera-fly', 'route-flow', 'tour', 'fp-walk'
    this.bindLifecycle();
  }

  bindLifecycle() {
    if (typeof document !== 'undefined') {
      this.tracker.addListener(document, 'visibilitychange', () => {
        this.isPageVisible = !document.hidden;
        if (this.isPageVisible) {
          this.lastTimestamp = performance.now();
          this.invalidate('visibility-resume');
        } else {
          this.cancelLoop();
        }
      });
    }

    if (typeof window !== 'undefined') {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.tracker.addListener(mq, 'change', (e) => {
        this.reducedMotion = e.matches;
        this.invalidate('reduced-motion-change');
      });
    }

    if (typeof IntersectionObserver !== 'undefined' && this.canvas) {
      this.observer = new IntersectionObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        this.isOnScreen = entry.isIntersecting;
        if (this.isOnScreen) {
          this.lastTimestamp = performance.now();
          this.invalidate('onscreen-resume');
        } else {
          this.cancelLoop();
        }
      }, { threshold: 0.01 });
      this.observer.observe(this.canvas);
    }

    if (this.canvas) {
      this.tracker.addListener(this.canvas, 'webglcontextlost', (e) => {
        e.preventDefault();
        this.isContextLost = true;
        this.cancelLoop();
      });
      this.tracker.addListener(this.canvas, 'webglcontextrestored', () => {
        this.isContextLost = false;
        this.invalidateShadows();
        this.onContextRestored?.();
        this.invalidate('context-restored');
      });
    }
  }

  setEnabled(enabled) {
    this.isEnabled = Boolean(enabled);
    if (!this.isEnabled) {
      this.cancelLoop();
    } else {
      this.lastTimestamp = performance.now();
      this.invalidate('view-3d-enabled');
    }
  }

  setContinuousTask(tag, active) {
    if (active) this.continuousTasks.add(tag);
    else this.continuousTasks.delete(tag);
    if (active) this.schedule();
  }

  invalidateShadows() {
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.dirty = true;
    this.schedule();
  }

  invalidate() {
    this.dirty = true;
    this.schedule();
  }

  canRun() {
    return this.isEnabled && this.isPageVisible && this.isOnScreen && !this.isContextLost;
  }

  schedule() {
    if (this.rafId !== null || this.inFrame || !this.canRun()) return;
    this.activeLoops = 1;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame((now) => this.step(now));
  }

  cancelLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.inFrame = false;
    this.activeLoops = 0;
  }

  step(now) {
    this.rafId = null;
    this.activeLoops = 0;
    if (!this.canRun()) return;

    const rawDtMs = this.lastTimestamp > 0 ? Math.max(0.1, now - this.lastTimestamp) : 16.67;
    const dtSec = Math.min(0.06, rawDtMs / 1000);
    this.lastTimestamp = now;

    const frameStart = performance.now();
    let needsMoreFrames = false;
    let rendered = false;
    this.inFrame = true;
    try {
      const res = this.onFrame({
        now,
        dt: dtSec,
        dirty: this.dirty,
        reducedMotion: this.reducedMotion,
      }) || {};
      needsMoreFrames = Boolean(res.needsMoreFrames);
      rendered = Boolean(res.rendered);
    } finally {
      this.inFrame = false;
    }

    if (!this.canRun()) return;

    if (rendered) {
      const workMs = performance.now() - frameStart;
      // Record measured frame interval during continuous motion, or CPU render cost on single frame
      const sampleMs = this.continuousTasks.size > 0 && rawDtMs < 250 ? Math.max(workMs, rawDtMs) : workMs;
      this.frameTimes.push(sampleMs);
      if (this.frameTimes.length > this.maxSamples) this.frameTimes.shift();

      this.lastDrawCalls = this.renderer.info.render.calls;
      this.lastTriangles = this.renderer.info.render.triangles;
      this.totalFramesRendered++;
      this.dirty = false;
    }

    const hasDecorativeTasksOnly = this.reducedMotion &&
      [...this.continuousTasks].every(t => t === 'route-flow' || t === 'selection-pulse' || t === 'filter-pulse');

    if (this.rafId === null && (needsMoreFrames || (this.continuousTasks.size > 0 && !hasDecorativeTasksOnly) || this.dirty)) {
      this.activeLoops = 1;
      this.rafId = requestAnimationFrame((nextNow) => this.step(nextNow));
    }
  }

  getMetrics() {
    const samples = this.frameTimes;
    if (samples.length === 0) {
      return {
        fps: 60,
        avgFrameMs: 0,
        p95FrameMs: 0,
        drawCalls: this.lastDrawCalls,
        triangles: this.lastTriangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        activeLoops: this.activeLoops,
        totalFrames: this.totalFramesRendered,
      };
    }
    const avg = samples.reduce((s, v) => s + v, 0) / samples.length;
    const sorted = [...samples].sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    const fps = avg > 0 ? Math.min(120, Math.round(1000 / Math.max(avg, 8.33))) : 60;
    return {
      fps,
      avgFrameMs: +avg.toFixed(2),
      p95FrameMs: +p95.toFixed(2),
      drawCalls: this.lastDrawCalls,
      triangles: this.lastTriangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      activeLoops: this.activeLoops,
      totalFrames: this.totalFramesRendered,
    };
  }

  destroy() {
    this.cancelLoop();
    this.observer?.disconnect();
  }
}
