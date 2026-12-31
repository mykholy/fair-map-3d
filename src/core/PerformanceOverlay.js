/**
 * PerformanceOverlay — Optional Developer Telemetry HUD (Phase 1.6)
 * Enabled via ?debug=1 query parameter or developer toggle in Graphics Settings.
 * Disabled by default; updates on a throttled 400ms timer so it never degrades map FPS.
 */
export class PerformanceOverlay {
  constructor(container, getTelemetry) {
    this.container = container;
    this.getTelemetry = getTelemetry;
    this.enabled = false;
    this.timer = null;

    this.el = document.createElement('div');
    this.el.id = 'perfOverlay';
    this.el.className = 'perf-hud glass';
    this.el.hidden = true;
    this.el.setAttribute('aria-live', 'off');
    this.container.appendChild(this.el);
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    this.el.hidden = !this.enabled;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.enabled) {
      this.render();
      this.timer = setInterval(() => this.render(), 400);
    }
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  render() {
    if (!this.enabled) return;
    const m = this.getTelemetry();
    if (!m) return;
    this.el.innerHTML = `
      <div class="perf-title">FAIR MAP 3D · TELEMETRY</div>
      <div class="perf-grid">
        <span>FPS</span><strong>${m.fps}</strong>
        <span>Avg / P95</span><strong>${m.avgFrameMs} / ${m.p95FrameMs} ms</strong>
        <span>Draw Calls</span><strong>${m.drawCalls}</strong>
        <span>Triangles</span><strong>${m.triangles.toLocaleString()}</strong>
        <span>Visible Objs</span><strong>${m.visibleObjects}</strong>
        <span>Active LOD</span><strong>LOD ${m.lodLevel} (${m.lodName})</strong>
        <span>Textures / Geos</span><strong>${m.textures} / ${m.geometries}</strong>
        <span>DPR / Quality</span><strong>${m.dpr}× · ${m.qualityLabel}</strong>
        <span>Active Loops</span><strong>${m.activeLoops}</strong>
      </div>
    `;
  }

  destroy() {
    if (this.timer) clearInterval(this.timer);
    this.el.remove();
  }
}
