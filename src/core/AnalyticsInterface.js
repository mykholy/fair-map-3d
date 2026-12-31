/**
 * Pluggable Analytics & Telemetry Interface for Nazzem / Enterprise Host Integration.
 */
export class AnalyticsInterface {
  constructor(handler = null) {
    this.handler = typeof handler === 'function' ? handler : null;
    this.events = [];
    this.maxBuffer = 200;
  }

  setHandler(fn) {
    this.handler = typeof fn === 'function' ? fn : null;
  }

  track(eventName, payload = {}) {
    const record = {
      event: eventName,
      timestamp: Date.now(),
      ...payload,
    };
    this.events.push(record);
    if (this.events.length > this.maxBuffer) this.events.shift();
    if (this.handler) {
      try {
        this.handler(record);
      } catch (err) {
        console.warn('[FairMapEngine Analytics] Handler error:', err);
      }
    }
  }

  getRecentEvents() {
    return [...this.events];
  }
}
