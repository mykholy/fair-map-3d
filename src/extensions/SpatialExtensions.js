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
    this._activationSeq = 0;
    this._activeToken = 0;
    this._pendingSession = null; // { id, token, provider, stopped, startPromise, settledPromise }
    this._pendingByProvider = new Map(); // providerObj -> session
    this._providerOwnerToken = new Map(); // providerObj -> token currently owning provider runtime
  }

  registerProvider(id, adapter) {
    if (!id || !adapter || !['ble', 'uwb', 'wifi', 'qr-checkpoint'].includes(adapter.type)) {
      throw new Error('INVALID_POSITIONING_PROVIDER: Expected type ble | uwb | wifi | qr-checkpoint');
    }
    this.providers.set(id, adapter);
    return true;
  }

  _stopProviderIfOwned(provider, token, { releaseOwnership = true } = {}) {
    if (!provider) return;
    if (this._providerOwnerToken.get(provider) === token) {
      if (releaseOwnership) {
        this._providerOwnerToken.delete(provider);
      }
      try {
        provider?.stop?.();
      } catch {
        // Ignore adapter teardown errors
      }
    }
  }

  async activate(id) {
    const provider = this.providers.get(id);
    if (!provider) return { ok: false, status: 'provider_not_registered' };

    const token = ++this._activationSeq;

    // Stop any currently active provider session (different or same adapter) before starting a new session
    if (this.activeProviderId) {
      const prevId = this.activeProviderId;
      const prevToken = this._activeToken;
      this.activeProviderId = null;
      this._activeToken = 0;
      this._stopProviderIfOwned(this.providers.get(prevId), prevToken, { releaseOwnership: true });
    }

    // Stop any in-flight pending session immediately (keeping ownership token until its startPromise settles)
    if (this._pendingSession) {
      const prevPending = this._pendingSession;
      this._pendingSession = null;
      prevPending.stopped = true;
      this._stopProviderIfOwned(prevPending.provider, prevPending.token, { releaseOwnership: false });
    }

    // Serialize by adapter object identity so shared-adapter aliases wait for unsettled post-settle cleanup first (R3 #4)
    const samePending = this._pendingByProvider.get(provider);
    if (samePending?.settledPromise) {
      await samePending.settledPromise;
      if (token !== this._activationSeq) {
        return { ok: false, status: 'superseded' };
      }
    }

    let resolveSettled;
    const settledPromise = new Promise((r) => { resolveSettled = r; });
    const session = { id, token, provider, stopped: false, startPromise: null, settledPromise };
    this._pendingSession = session;
    this._pendingByProvider.set(provider, session);
    this._providerOwnerToken.set(provider, token);
    let started = false;

    try {
      const startTask = Promise.resolve(provider.start?.((fix) => {
        if (session.stopped || token !== this._activationSeq) return;
        if (started && (this.activeProviderId !== id || this._activeToken !== token)) return;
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
      }));
      session.startPromise = startTask;
      await startTask;

      if (this._pendingSession === session) this._pendingSession = null;

      if (session.stopped || token !== this._activationSeq) {
        this._stopProviderIfOwned(provider, token, { releaseOwnership: true });
        return { ok: false, status: 'superseded' };
      }

      started = true;
      this.activeProviderId = id;
      this._activeToken = token;
      return { ok: true, status: 'active', type: provider.type };
    } catch (err) {
      if (this._pendingSession === session) this._pendingSession = null;
      session.stopped = true;
      // Release any partially allocated adapter resources without disturbing a newer activation
      this._stopProviderIfOwned(provider, token, { releaseOwnership: true });
      if (this._activationSeq === token) {
        this._activationSeq++;
        if (this.activeProviderId === id && this._activeToken === token) {
          this.activeProviderId = null;
          this._activeToken = 0;
        }
      }
      throw err;
    } finally {
      if (this._pendingByProvider.get(provider) === session) this._pendingByProvider.delete(provider);
      resolveSettled();
    }
  }

  deactivate() {
    this._activationSeq++;
    if (this._pendingSession) {
      const pending = this._pendingSession;
      this._pendingSession = null;
      pending.stopped = true;
      // Call stop() immediately AND retain ownership token so post-settle cleanup stops resources allocated after an await
      this._stopProviderIfOwned(pending.provider, pending.token, { releaseOwnership: false });
    }
    if (this.activeProviderId) {
      const prevId = this.activeProviderId;
      const prevToken = this._activeToken;
      this.activeProviderId = null;
      this._activeToken = 0;
      this._stopProviderIfOwned(this.providers.get(prevId), prevToken, { releaseOwnership: true });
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
  static exportARWaypoints(route, floors = [], coordinateScale = null) {
    if (!route || !Array.isArray(route.points) || route.points.length < 2) {
      return { status: 'no_active_route', webxrSupported: this.isWebXRSupported(), waypoints: [] };
    }
    // Finding #70: Apply venue coordinateScale (from explicit argument or route.coordinateScale)
    const scale = (Number.isFinite(coordinateScale) && coordinateScale > 0)
      ? coordinateScale
      : ((Number.isFinite(route.coordinateScale) && route.coordinateScale > 0) ? route.coordinateScale : 1);
    const elevMap = new Map((floors || []).map(f => [f.id, Number(f.elevation) || 0]));
    const waypoints = route.points.map((pt, idx) => {
      const next = route.points[Math.min(route.points.length - 1, idx + 1)];
      const headingRad = Math.atan2(next[1] - pt[1], next[0] - pt[0]);
      return {
        index: idx,
        xMeters: +(pt[0] * scale).toFixed(3),
        zMeters: +(pt[1] * scale).toFixed(3),
        yElevationMeters: elevMap.get(pt[2] || 'F1') ?? 0,
        floorId: pt[2] || 'F1',
        headingRad: +headingRad.toFixed(4),
      };
    });
    return {
      status: this.isWebXRSupported() ? 'ready_for_xr_session' : 'awaiting_ar_host_device',
      webxrSupported: this.isWebXRSupported(),
      coordinateScale: scale,
      waypoints,
    };
  }
}

export function createSpatialExtensionRegistry() {
  return {
    positioning: new PositioningProviderRegistry(),
    digitalTwin: new DigitalTwinTelemetryHub(),
    ar: ARWayfindingBridge,
  };
}

export function validateIframeMessage(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return { valid: false, ignore: true };
  if (msg.namespace !== 'nazzem-spatial-sdk') return { valid: false, ignore: true };
  if (msg.requestId !== undefined && msg.requestId !== null && typeof msg.requestId !== 'string' && typeof msg.requestId !== 'number') {
    return { valid: false, error: 'INVALID_REQUEST_ID' };
  }
  if (typeof msg.action !== 'string' || !msg.action) {
    return { valid: false, error: 'MISSING_ACTION' };
  }
  const p = msg.payload ?? {};
  if (typeof p !== 'object' || Array.isArray(p)) {
    return { valid: false, error: 'INVALID_PAYLOAD_OBJECT' };
  }
  switch (msg.action) {
    case 'switchVenue':
      if (typeof p.venueId !== 'string' || !p.venueId.trim() || p.venueId.length > 64) {
        return { valid: false, error: 'INVALID_VENUE_ID' };
      }
      return { valid: true };
    case 'switchFloor':
      if (typeof p.floorId !== 'string' || !p.floorId.trim() || p.floorId.length > 32) {
        return { valid: false, error: 'INVALID_FLOOR_ID' };
      }
      return { valid: true };
    case 'selectEntity':
    case 'focusEntity':
      if (typeof p.entityId !== 'string' || !p.entityId.trim() || p.entityId.length > 80) {
        return { valid: false, error: 'INVALID_ENTITY_ID' };
      }
      return { valid: true };
    case 'calculateRoute':
      if (p.fromId !== undefined && p.fromId !== null && (typeof p.fromId !== 'string' || p.fromId.length > 80)) {
        return { valid: false, error: 'INVALID_FROM_ID' };
      }
      if (typeof p.toId !== 'string' || !p.toId.trim() || p.toId.length > 80) {
        return { valid: false, error: 'INVALID_TO_ID' };
      }
      return { valid: true };
    case 'setOrigin': {
      if (typeof p.origin === 'string') {
        if (!p.origin.trim() || p.origin.length > 80) {
          return { valid: false, error: 'INVALID_ORIGIN' };
        }
        return { valid: true };
      }
      if (Array.isArray(p.origin) && p.origin.length >= 2) {
        const ox = p.origin[0];
        const oy = p.origin[1];
        if (typeof ox !== 'number' || typeof oy !== 'number' || !Number.isFinite(ox) || !Number.isFinite(oy)) {
          return { valid: false, error: 'INVALID_ORIGIN' };
        }
        return { valid: true };
      }
      return { valid: false, error: 'INVALID_ORIGIN' };
    }
    case 'clearRoute':
      return { valid: true };
    default:
      return { valid: false, error: 'UNKNOWN_SDK_ACTION' };
  }
}

