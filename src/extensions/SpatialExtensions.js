/**
 * SpatialExtensions — Hardware Positioning, AR Wayfinding, Occupancy, Schedule & Digital Twin Interfaces (Phase 12)
 *
 * Honesty & Safety Contract:
 * - Never fabricates live indoor GPS, BLE/UWB coordinates, or fake visitor occupancy numbers.
 * - Every hardware or external telemetry capability reports `status: 'awaiting_provider'` until a real
 *   authenticated provider adapter is registered via the SDK.
 */

export class PositioningProviderRegistry extends EventTarget {
  constructor() {
    super();
    this.providers = new Map(); // id -> { type: 'ble'|'uwb'|'wifi'|'qr-checkpoint', start, stop }
    this.activeProviderId = null;
    this.lastFix = null;
  }

  registerProvider(id, adapter) {
    if (!id || !adapter || !['ble', 'uwb', 'wifi', 'qr-checkpoint'].includes(adapter.type)) {
      throw new Error('INVALID_POSITIONING_PROVIDER: Expected type ble | uwb | wifi | qr-checkpoint');
    }
    this.providers.set(id, adapter);
    return true;
  }

  async activate(id) {
    const provider = this.providers.get(id);
    if (!provider) return { ok: false, status: 'provider_not_registered' };
    this.activeProviderId = id;
    await provider.start?.((fix) => {
      if (!fix || !Number.isFinite(fix.x) || !Number.isFinite(fix.y)) return;
      this.lastFix = {
        x: Number(fix.x),
        y: Number(fix.y),
        floorId: fix.floorId || 'F1',
        accuracyMeters: Number(fix.accuracyMeters) || null,
        source: provider.type,
        timestamp: Date.now(),
      };
      this.dispatchEvent(new CustomEvent('positionfix', { detail: this.lastFix }));
    });
    return { ok: true, status: 'active', type: provider.type };
  }

  deactivate() {
    if (this.activeProviderId) {
      this.providers.get(this.activeProviderId)?.stop?.();
      this.activeProviderId = null;
    }
  }

  getStatus() {
    return {
      hardwareAvailable: this.providers.size > 0,
      status: this.activeProviderId ? 'active' : 'awaiting_provider',
      registeredProviders: [...this.providers.keys()],
      activeProviderId: this.activeProviderId,
      lastFix: this.lastFix,
    };
  }
}

export class DigitalTwinTelemetryHub extends EventTarget {
  constructor() {
    super();
    this.occupancyProvider = null;
    this.sensorProvider = null;
    this.scheduleProvider = null;
  }

  registerOccupancyProvider(provider) {
    this.occupancyProvider = provider;
  }

  registerSensorProvider(provider) {
    this.sensorProvider = provider;
  }

  registerScheduleProvider(provider) {
    this.scheduleProvider = provider;
  }

  async getZoneOccupancy(zoneOrEntityId) {
    if (!this.occupancyProvider?.fetchOccupancy) {
      return { status: 'awaiting_provider', simulated: false, occupancy: null };
    }
    const data = await this.occupancyProvider.fetchOccupancy(zoneOrEntityId);
    return { status: 'live', simulated: false, occupancy: data };
  }

  async getSensorReadings(entityId) {
    if (!this.sensorProvider?.fetchSensors) {
      return { status: 'awaiting_provider', simulated: false, readings: [] };
    }
    const readings = await this.sensorProvider.fetchSensors(entityId);
    return { status: 'live', simulated: false, readings };
  }

  async getLiveSchedule(venueId) {
    if (!this.scheduleProvider?.fetchSchedule) {
      return { status: 'awaiting_provider', events: [] };
    }
    const events = await this.scheduleProvider.fetchSchedule(venueId);
    return { status: 'live', events };
  }
}

export class ARWayfindingBridge {
  static isWebXRSupported() {
    return typeof navigator !== 'undefined' && 'xr' in navigator;
  }

  /**
   * Exports calibrated metric waypoints from an active route for WebXR / Native Mobile AR overlays.
   */
  static exportARWaypoints(route, floors = []) {
    if (!route || !Array.isArray(route.points) || route.points.length < 2) {
      return { status: 'no_active_route', webxrSupported: this.isWebXRSupported(), waypoints: [] };
    }
    const elevMap = new Map((floors || []).map(f => [f.id, Number(f.elevation) || 0]));
    const waypoints = route.points.map((pt, idx) => {
      const next = route.points[Math.min(route.points.length - 1, idx + 1)];
      const headingRad = Math.atan2(next[1] - pt[1], next[0] - pt[0]);
      return {
        index: idx,
        xMeters: pt[0],
        zMeters: pt[1],
        yElevationMeters: elevMap.get(pt[2] || 'F1') ?? 0,
        floorId: pt[2] || 'F1',
        headingRad: +headingRad.toFixed(4),
      };
    });
    return {
      status: this.isWebXRSupported() ? 'ready_for_xr_session' : 'awaiting_ar_host_device',
      webxrSupported: this.isWebXRSupported(),
      waypoints,
    };
  }
}
