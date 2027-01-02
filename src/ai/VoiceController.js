/**
 * VoiceController — Browser Speech-to-Text (STT) & Text-to-Speech (TTS) Navigation Adapter (Phase 8)
 *
 * Capabilities:
 * - Speech-to-text adapter over Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`)
 *   with Arabic (`ar-SA` / `ar-EG`) & English (`en-US`) recognition and clean error fallbacks.
 * - Text-to-speech adapter over `window.speechSynthesis` supporting:
 *   - Speak full route summary & first step
 *   - Speak next step based on confirmed user step progression (never fabricates live indoor GPS)
 *   - Repeat current step, Pause / Resume, Mute / Unmute, and Language selection.
 */
export class VoiceController extends EventTarget {
  constructor({ lang = 'ar' } = {}) {
    super();
    this.lang = lang === 'en' ? 'en' : 'ar';
    this.dialect = 'ar-SA'; // Supports ar-SA, ar-EG, en-US
    this.muted = false;
    this.paused = false;
    this.listening = false;
    this.currentSteps = [];
    this.currentStepIndex = 0;
    this.lastSpokenText = '';

    const SpeechRec = typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition || null)
      : null;
    this.sttSupported = Boolean(SpeechRec);
    this.ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
    this._SpeechRec = SpeechRec;
    this._recognition = null;
  }

  emit(name, detail = {}) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }

  setLanguage(lang, dialect = null) {
    this.lang = lang === 'en' ? 'en' : 'ar';
    if (dialect) {
      this.dialect = dialect;
    } else {
      this.dialect = this.lang === 'en' ? 'en-US' : 'ar-SA';
    }
  }

  getCapabilities() {
    return {
      sttSupported: this.sttSupported,
      ttsSupported: this.ttsSupported,
      muted: this.muted,
      paused: this.paused,
      listening: this.listening,
      lang: this.lang,
      dialect: this.dialect,
    };
  }

  /**
   * Starts a single voice recognition utterance and resolves with transcript (or null on cancel/unsupported).
   */
  startListening({ onInterim, onResult, onError } = {}) {
    if (!this.sttSupported) {
      const err = { code: 'STT_UNSUPPORTED', message: this.lang === 'ar' ? 'الإدخال الصوتي غير مدعوم في هذا المتصفح؛ يمكنك الكتابة مباشرة.' : 'Voice recognition is not supported in this browser; please type your request.' };
      onError?.(err);
      this.emit('stterror', err);
      return false;
    }

    if (this.listening && this._recognition) {
      this.stopListening();
      return false;
    }

    try {
      const rec = new this._SpeechRec();
      rec.lang = this.lang === 'en' ? 'en-US' : this.dialect;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.continuous = false;

      rec.onstart = () => {
        if (this._recognition !== rec) return;
        this.listening = true;
        this.emit('sttstate', { listening: true });
      };

      rec.onresult = (event) => {
        if (this._recognition !== rec) return;
        let finalTxt = '';
        let interimTxt = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const r = event.results[i];
          if (r.isFinal) finalTxt += r[0].transcript;
          else interimTxt += r[0].transcript;
        }
        if (interimTxt) onInterim?.(interimTxt.trim());
        if (finalTxt.trim()) {
          const clean = finalTxt.trim();
          onResult?.(clean);
          this.emit('sttresult', { transcript: clean });
        }
      };

      rec.onerror = (ev) => {
        if (this._recognition !== rec) return;
        this.listening = false;
        this._recognition = null;
        this.emit('sttstate', { listening: false });
        const err = { code: ev.error || 'STT_ERROR', message: ev.message || ev.error || 'Voice recognition failed' };
        onError?.(err);
        this.emit('stterror', err);
      };

      rec.onend = () => {
        if (this._recognition !== rec) return;
        this.listening = false;
        this._recognition = null;
        this.emit('sttstate', { listening: false });
      };

      this._recognition = rec;
      rec.start();
      return true;
    } catch (e) {
      this.listening = false;
      const err = { code: 'STT_START_FAILED', message: e.message };
      onError?.(err);
      return false;
    }
  }

  stopListening() {
    if (this._recognition) {
      try { this._recognition.stop(); } catch {}
      this._recognition = null;
    }
    this.listening = false;
    this.emit('sttstate', { listening: false });
  }

  // -------------------------------------------------------------------------
  // TEXT-TO-SPEECH ROUTE GUIDANCE
  // -------------------------------------------------------------------------
  setRouteSteps(steps = []) {
    this.currentSteps = Array.isArray(steps) ? steps.map(s => String(s?.text || s || '')).filter(Boolean) : [];
    this.currentStepIndex = 0;
  }

  speak(text) {
    const clean = String(text || '').trim();
    if (!clean) return false;
    this.lastSpokenText = clean;
    this.paused = false;
    this.emit('ttsspoken', { text: clean, muted: this.muted, supported: this.ttsSupported, stepIndex: this.currentStepIndex });

    if (this.muted || !this.ttsSupported) return false;

    try {
      window.speechSynthesis.cancel();
      const utter = new window.SpeechSynthesisUtterance(clean);
      utter.lang = this.lang === 'en' ? 'en-US' : 'ar-SA';
      utter.rate = 1.0;
      utter.pitch = 1.0;
      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      return false;
    }
  }

  speakRoutePreview(route) {
    if (!route || !Array.isArray(route.steps) || route.steps.length === 0) return false;
    this.setRouteSteps(route.steps);
    const intro = this.lang === 'ar'
      ? `المسار طوله نحو ${route.distance} متر، ويستغرق ${route.minutes} دقائق مشيًا. `
      : `Route distance is approximately ${route.distance} meters, about ${route.minutes} minutes walk. `;
    const preview = this.currentSteps.slice(0, 4).join('. ');
    return this.speak(intro + preview);
  }

  speakStepAt(index) {
    if (!this.currentSteps.length) return false;
    const clamped = Math.max(0, Math.min(this.currentSteps.length - 1, Number(index) || 0));
    this.currentStepIndex = clamped;
    return this.speak(this.currentSteps[clamped]);
  }

  speakNextStep() {
    if (!this.currentSteps.length) return false;
    if (this.currentStepIndex < this.currentSteps.length - 1) {
      this.currentStepIndex += 1;
    }
    return this.speak(this.currentSteps[this.currentStepIndex]);
  }

  repeatCurrentStep() {
    if (this.currentSteps.length > 0) {
      return this.speak(this.currentSteps[this.currentStepIndex]);
    }
    if (this.lastSpokenText) {
      return this.speak(this.lastSpokenText);
    }
    return false;
  }

  pause() {
    if (this.ttsSupported) {
      try { window.speechSynthesis.pause(); } catch {}
    }
    this.paused = true;
    this.emit('ttsstate', { paused: true, muted: this.muted });
  }

  resume() {
    if (this.ttsSupported) {
      try { window.speechSynthesis.resume(); } catch {}
    }
    this.paused = false;
    this.emit('ttsstate', { paused: false, muted: this.muted });
  }

  stop() {
    if (this.ttsSupported) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    this.paused = false;
  }

  toggleMute(force) {
    this.muted = force !== undefined ? Boolean(force) : !this.muted;
    if (this.muted) this.stop();
    this.emit('ttsstate', { paused: this.paused, muted: this.muted });
    return this.muted;
  }

  destroy() {
    this.stopListening();
    this.stop();
  }
}
