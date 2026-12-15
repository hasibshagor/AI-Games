class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxEnabled = true;
  private musicEnabled = true;
  private musicVolume = 0.35;
  private hasInteracted = false;
  private previewDucking = false;
  private autoplayBlocked = false;
  private autoplayListeners = new Set<(blocked: boolean) => void>();

  // Procedural default ambient music nodes
  private musicMasterGain: GainNode | null = null;
  private musicRunning = false;
  private musicNoteTimer: number | null = null;
  private windNoiseSource: AudioBufferSourceNode | null = null;
  private windLfo: OscillatorNode | null = null;

  // Custom cloud background music state
  private customTrackId: string | null = null;
  private customObjectUrl: string | null = null;
  private customAudioBuffer: AudioBuffer | null = null;
  private customSource: AudioBufferSourceNode | null = null;
  private customGain: GainNode | null = null;
  private customPlaying = false;
  private customStartedAt = 0;
  private customPausedAt = 0;
  private customAudioEl: HTMLAudioElement | null = null;
  private customLoadNonce = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getSfxContext(): AudioContext | null {
    if (!this.sfxEnabled) return null;
    return this.ensureContext();
  }

  private setAutoplayBlocked(blocked: boolean) {
    if (this.autoplayBlocked === blocked) return;
    this.autoplayBlocked = blocked;
    for (const listener of this.autoplayListeners) {
      listener(blocked);
    }
  }

  public onAutoplayBlockedChange(listener: (blocked: boolean) => void): () => void {
    this.autoplayListeners.add(listener);
    listener(this.autoplayBlocked);
    return () => {
      this.autoplayListeners.delete(listener);
    };
  }

  public isAutoplayBlocked(): boolean {
    return this.autoplayBlocked;
  }

  public notifyUserInteraction() {
    this.hasInteracted = true;
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        if (this.musicEnabled && !this.previewDucking) {
          this.startActiveMusic();
        }
      });
    }
    if (this.musicEnabled && !this.previewDucking) {
      this.startActiveMusic();
    }
  }

  public setSfxEnabled(enabled: boolean) {
    this.sfxEnabled = enabled;
  }

  public isSfxEnabled(): boolean {
    return this.sfxEnabled;
  }

  public setMusicEnabled(enabled: boolean) {
    if (this.musicEnabled === enabled) return;
    this.musicEnabled = enabled;
    if (!enabled) {
      this.pauseCustomTrack();
      this.setAutoplayBlocked(false);
    } else if (this.hasInteracted && !this.previewDucking) {
      this.startActiveMusic();
    } else if (this.customTrackId && !this.previewDucking) {
      this.startActiveMusic();
    }
    this.updateMusicGain();
  }

  public isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  public setMusicVolume(volume: number) {
    this.musicVolume = Math.max(0, Math.min(1, volume));
    this.updateMusicGain();
  }

  public getMusicVolume(): number {
    return this.musicVolume;
  }

  public setPreviewDucking(ducking: boolean) {
    if (this.previewDucking === ducking) return;
    this.previewDucking = ducking;
    if (ducking) {
      this.pauseCustomTrack();
    } else if (this.musicEnabled && (this.hasInteracted || this.customTrackId)) {
      this.startActiveMusic();
    }
    this.updateMusicGain();
  }

  public async setCustomMusicTrack(track: {
    trackId: string;
    blob: Blob;
    arrayBuffer: ArrayBuffer;
  }) {
    if (this.customTrackId === track.trackId) return;

    const nonce = ++this.customLoadNonce;
    this.stopAmbientMusic();
    this.stopCustomTrack(true);

    this.customTrackId = track.trackId;
    this.customPausedAt = 0;
    this.customObjectUrl = URL.createObjectURL(track.blob);

    const ctx = this.ensureContext();
    if (ctx) {
      try {
        const decoded = await ctx.decodeAudioData(track.arrayBuffer.slice(0));
        if (nonce !== this.customLoadNonce) return;
        this.customAudioBuffer = decoded;
      } catch {
        if (nonce !== this.customLoadNonce) return;
        this.customAudioBuffer = null;
      }
    }

    if (this.musicEnabled && !this.previewDucking) {
      this.startActiveMusic();
    }
  }

  public clearCustomMusicTrack() {
    this.customLoadNonce += 1;
    if (!this.customTrackId) return;
    this.stopCustomTrack(true);
    this.customTrackId = null;
    this.setAutoplayBlocked(false);

    if (this.musicEnabled && !this.previewDucking && this.hasInteracted) {
      this.startAmbientMusic();
    }
  }

  private getEffectiveCustomGain(): number {
    if (!this.musicEnabled || this.previewDucking) return 0;
    return this.musicVolume * 0.85;
  }

  private getEffectiveAmbientGain(): number {
    if (!this.musicEnabled || this.previewDucking || this.customTrackId) return 0;
    return this.musicVolume * 0.24;
  }

  private updateMusicGain() {
    if (this.ctx && this.musicMasterGain) {
      this.musicMasterGain.gain.setTargetAtTime(
        this.getEffectiveAmbientGain(),
        this.ctx.currentTime,
        0.1
      );
    }
    if (this.ctx && this.customGain) {
      this.customGain.gain.setTargetAtTime(
        this.getEffectiveCustomGain(),
        this.ctx.currentTime,
        0.04
      );
    }
    if (this.customAudioEl) {
      this.customAudioEl.volume = this.getEffectiveCustomGain();
      this.customAudioEl.muted = !this.musicEnabled || this.previewDucking;
    }
  }

  private startActiveMusic() {
    if (!this.musicEnabled || this.previewDucking) return;
    if (this.customTrackId) {
      this.stopAmbientMusic();
      this.startOrResumeCustomTrack();
    } else if (this.hasInteracted) {
      this.startAmbientMusic();
    }
  }

  private startOrResumeCustomTrack() {
    if (!this.customTrackId || this.customPlaying) return;

    if (this.customAudioBuffer) {
      const ctx = this.ensureContext();
      if (!ctx) return;

      if (ctx.state === 'suspended' && !this.hasInteracted) {
        this.setAutoplayBlocked(true);
        return;
      }

      if (!this.customGain) {
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(this.getEffectiveCustomGain(), ctx.currentTime);
        gain.connect(ctx.destination);
        this.customGain = gain;
      } else {
        this.customGain.gain.setValueAtTime(this.getEffectiveCustomGain(), ctx.currentTime);
      }

      const duration = Math.max(0.01, this.customAudioBuffer.duration);
      const offset = this.customPausedAt % duration;

      const source = ctx.createBufferSource();
      source.buffer = this.customAudioBuffer;
      source.loop = true;
      source.connect(this.customGain);
      source.start(0, offset);

      this.customSource = source;
      this.customStartedAt = ctx.currentTime - offset;
      this.customPlaying = true;
      this.setAutoplayBlocked(false);
      return;
    }

    // Fallback to HTMLAudioElement if Web Audio decodeAudioData was unsupported
    if (this.customObjectUrl) {
      if (!this.customAudioEl) {
        const el = new Audio(this.customObjectUrl);
        el.loop = true;
        this.customAudioEl = el;
      }
      this.customAudioEl.volume = this.getEffectiveCustomGain();
      this.customAudioEl.muted = !this.musicEnabled || this.previewDucking;
      this.customAudioEl
        .play()
        .then(() => {
          this.customPlaying = true;
          this.setAutoplayBlocked(false);
        })
        .catch(() => {
          this.customPlaying = false;
          this.setAutoplayBlocked(true);
        });
    }
  }

  private pauseCustomTrack() {
    if (!this.customPlaying) return;

    if (this.customSource && this.ctx && this.customAudioBuffer) {
      const duration = Math.max(0.01, this.customAudioBuffer.duration);
      this.customPausedAt = (this.ctx.currentTime - this.customStartedAt) % duration;
      try {
        this.customSource.stop();
        this.customSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.customSource = null;
      this.customPlaying = false;
      return;
    }

    if (this.customAudioEl) {
      this.customAudioEl.pause();
      this.customPausedAt = this.customAudioEl.currentTime;
      this.customPlaying = false;
    }
  }

  private stopCustomTrack(revokeUrl: boolean) {
    if (this.customSource) {
      try {
        this.customSource.stop();
        this.customSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.customSource = null;
    }
    if (this.customAudioEl) {
      try {
        this.customAudioEl.pause();
        this.customAudioEl.src = '';
      } catch {
        // Ignore media teardown errors
      }
      this.customAudioEl = null;
    }
    if (revokeUrl && this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
      this.customObjectUrl = null;
    }
    this.customAudioBuffer = null;
    this.customPlaying = false;
    this.customPausedAt = 0;
  }

  private startAmbientMusic() {
    if (this.musicRunning || !this.hasInteracted || this.customTrackId) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.musicRunning = true;

    const master = ctx.createGain();
    master.gain.setValueAtTime(this.getEffectiveAmbientGain(), ctx.currentTime);
    master.connect(ctx.destination);
    this.musicMasterGain = master;

    // 1. Calm forest breeze (looping soft filtered pink-ish noise)
    const bufferLen = ctx.sampleRate * 4;
    const noiseBuffer = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.04;
    }

    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.setValueAtTime(320, ctx.currentTime);
    windFilter.Q.value = 0.7;

    const windGain = ctx.createGain();
    windGain.gain.setValueAtTime(0.32, ctx.currentTime);

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.setValueAtTime(0.08, ctx.currentTime);
    lfoGain.gain.setValueAtTime(110, ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(windFilter.frequency);

    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);

    windSource.start();
    lfo.start();
    this.windNoiseSource = windSource;
    this.windLfo = lfo;

    // 2. Soft atmospheric pad notes (D major pentatonic)
    const notes = [146.83, 220.0, 293.66, 329.63, 369.99, 440.0, 493.88];
    let step = 0;

    const triggerPadNote = () => {
      if (!this.ctx || !this.musicMasterGain || !this.musicEnabled || this.customTrackId) return;
      if (this.ctx.state !== 'running') return;

      const now = this.ctx.currentTime;
      const freq = notes[(step * 3 + Math.floor(Math.random() * 2)) % notes.length];
      step += 1;

      const osc = this.ctx.createOscillator();
      const sub = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const noteGain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      sub.type = 'triangle';
      sub.frequency.setValueAtTime(freq * 0.5, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(680, now);

      noteGain.gain.setValueAtTime(0.0001, now);
      noteGain.gain.linearRampToValueAtTime(0.22, now + 1.1);
      noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 4.2);

      osc.connect(filter);
      sub.connect(filter);
      filter.connect(noteGain);
      noteGain.connect(this.musicMasterGain);

      osc.start(now);
      sub.start(now);
      osc.stop(now + 4.3);
      sub.stop(now + 4.3);
    };

    triggerPadNote();
    this.musicNoteTimer = window.setInterval(triggerPadNote, 3200);
  }

  private stopAmbientMusic() {
    if (this.musicNoteTimer !== null) {
      window.clearInterval(this.musicNoteTimer);
      this.musicNoteTimer = null;
    }
    try {
      this.windNoiseSource?.stop();
      this.windLfo?.stop();
    } catch {
      // Ignore already-stopped audio nodes
    }
    this.windNoiseSource = null;
    this.windLfo = null;
    if (this.musicMasterGain) {
      try {
        this.musicMasterGain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      this.musicMasterGain = null;
    }
    this.musicRunning = false;
  }

  public dispose() {
    this.stopAmbientMusic();
    this.stopCustomTrack(true);
  }

  public playShot() {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    const bufferSize = Math.floor(ctx.sampleRate * 0.18);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.035));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.16);
    filter.Q.value = 0.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);

    oscGain.gain.setValueAtTime(0.28, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playHit() {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.03;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(990, now + 0.09);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playHeadshot() {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const notes = [880, 1318.5];
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + 0.02 + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.19, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.19);
    });
  }

  public playWoodBlock() {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.02;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.07);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playLeafBlock() {
    const ctx = this.getSfxContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.02;
    const bufferSize = Math.floor(ctx.sampleRate * 0.08);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.025));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1600, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public playTick() {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playGameOver() {
    const ctx = this.getSfxContext();
    if (!ctx) return;
    const notes = [523.25, 440, 349.23];
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.12;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }
}

export const soundEngine = new SoundEngine();
