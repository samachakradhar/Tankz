// Dolby "Beast" Web Audio API Synthesizer for TKP games
// Zero external audio files — multi-frequency sub-bass, soft-clip saturation, resonant low-pass rumble,
// stereo panning, dynamic rocket flight roar, biome-matched seismic detonations & unique missile arming sounds.

function makeSaturationCurve(amount = 24) {
  const n = 256;
  const curve = new Float32Array(n);
  const deg = Math.PI / 180;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/**
 * Safe mobile phone haptic blast helper (never throws on desktop or iOS Safari).
 * When preview=true (MissilesPage card tap): [140] for Acid/Nuke, [60] for normal missiles.
 */
export function triggerHapticBlast(missileId = 'standard', preview = false) {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return false;
    }
    const id = String(missileId || 'standard').toLowerCase();
    if (preview) {
      return Boolean(navigator.vibrate(id === 'acid' || id === 'nuke' ? [140] : [60]));
    }
    if (id === 'nuke') {
      // Atomic bomb earthquake shake
      return Boolean(navigator.vibrate([280, 60, 220, 50, 160, 40, 120]));
    }
    if (id === 'acid') {
      // Monster heavy vibrating sizzle rumble
      return Boolean(navigator.vibrate([180, 40, 120, 40, 90]));
    }
    if (id === 'ice' || id === 'frost' || id === 'electric' || id === 'volt') {
      return Boolean(navigator.vibrate([90, 30, 60]));
    }
    if (id === 'basic-large' || id === 'heavy' || id === 'boss') {
      return Boolean(navigator.vibrate([140, 40, 90]));
    }
    if (id === 'basic-medium' || id === 'standard') {
      return Boolean(navigator.vibrate([85]));
    }
    // Small / Volley quick sharp kick
    return Boolean(navigator.vibrate([45]));
  } catch {
    return false;
  }
}

class BeastAudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.enabled = true;
    this.noiseBuffer = null;
    this.pinkNoiseBuffer = null;

    // Pooled single dynamic rocket flight roar bus
    this.roarSrc = null;
    this.roarFilter = null;
    this.roarOsc = null;
    this.roarOscGain = null;
    this.roarGain = null;
    this.roarPanner = null;
    this.roarActive = false;
  }

  attachContext(ctx) {
    if (!ctx) return;
    if (this.ctx === ctx && this.master) return;
    this.ctx = ctx;
    try {
      const isMobileSpeaker =
        typeof navigator !== 'undefined' &&
        /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(isMobileSpeaker ? -11 : -14, ctx.currentTime);
      this.compressor.knee.setValueAtTime(12, ctx.currentTime);
      this.compressor.ratio.setValueAtTime(isMobileSpeaker ? 7 : 5.5, ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.002, ctx.currentTime);
      this.compressor.release.setValueAtTime(0.16, ctx.currentTime);

      this.master = ctx.createGain();
      this.master.gain.setValueAtTime(this.enabled ? (isMobileSpeaker ? 0.78 : 0.85) : 0, ctx.currentTime);

      if (isMobileSpeaker && typeof ctx.createBiquadFilter === 'function') {
        // Mobile speaker clarity EQ: roll off sub-68Hz rattle & gently lift 240Hz punch
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(68, ctx.currentTime);
        hp.Q.setValueAtTime(0.7, ctx.currentTime);

        const punch = ctx.createBiquadFilter();
        punch.type = 'peaking';
        punch.frequency.setValueAtTime(240, ctx.currentTime);
        punch.Q.setValueAtTime(1.0, ctx.currentTime);
        punch.gain.setValueAtTime(2.5, ctx.currentTime);

        this.compressor.connect(hp);
        hp.connect(punch);
        punch.connect(this.master);
      } else {
        this.compressor.connect(this.master);
      }
      this.master.connect(ctx.destination);

      // Pre-generate 2s reusable white & pink noise buffers (zero GC churn!)
      const len = ctx.sampleRate * 2;
      const whiteBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const whiteData = whiteBuf.getChannelData(0);
      const pinkBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const pinkData = pinkBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        whiteData[i] = w;
        b0 = 0.997 * b0 + w * 0.02904;
        b1 = 0.985 * b1 + w * 0.03285;
        b2 = 0.95 * b2 + w * 0.04844;
        pinkData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.184) * 1.45));
      }
      this.noiseBuffer = whiteBuf;
      this.pinkNoiseBuffer = pinkBuf;
    } catch {
      this.master = null;
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (this.master && this.ctx) {
      try {
        this.master.gain.cancelScheduledValues(this.ctx.currentTime);
        this.master.gain.setValueAtTime(this.enabled ? 0.85 : 0, this.ctx.currentTime);
      } catch {
        // Ignore
      }
    }
    if (!this.enabled) {
      this.stopRocketRoar();
    }
  }

  unlock(sharedCtx = null) {
    try {
      if (sharedCtx) {
        this.attachContext(sharedCtx);
      } else if (!this.ctx) {
        const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (!AudioCtx) return null;
        const isMobile =
          typeof navigator !== 'undefined' &&
          /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
        try {
          this.attachContext(new AudioCtx(isMobile ? { latencyHint: 'playback' } : undefined));
        } catch {
          this.attachContext(new AudioCtx());
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  _canPlay(allowSuspended = false) {
    if (!this.enabled || !this.ctx || !this.compressor) return false;
    return allowSuspended ? this.ctx.state !== 'closed' : this.ctx.state === 'running';
  }

  _makeOut(pan = 0) {
    const ctx = this.ctx;
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), ctx.currentTime);
      p.connect(this.compressor);
      return p;
    }
    return this.compressor;
  }

  _tone({ dest, freq, endFreq = null, type = 'sine', start = 0, dur = 0.2, vol = 0.2, saturate = 0 }) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(18, freq), t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(18, endFreq), t0 + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.015, dur * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    if (saturate > 0 && typeof ctx.createWaveShaper === 'function') {
      const shaper = ctx.createWaveShaper();
      shaper.curve = makeSaturationCurve(saturate);
      osc.connect(shaper);
      shaper.connect(gain);
    } else {
      osc.connect(gain);
    }
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  _noise({ dest, start = 0, dur = 0.25, vol = 0.2, filterType = 'lowpass', freq = 1000, endFreq = null, Q = 1.2, pink = false }) {
    const chosenBuf = pink && this.pinkNoiseBuffer ? this.pinkNoiseBuffer : this.noiseBuffer;
    if (!chosenBuf) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + start;
    const src = ctx.createBufferSource();
    src.buffer = chosenBuf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freq), t0);
    filter.Q.setValueAtTime(Q, t0);
    if (endFreq !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + dur);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.15));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    const bufDur = chosenBuf.duration || 2;
    const offset = Math.random() * 0.55;
    if (dur + offset + 0.05 > bufDur) {
      src.loop = true;
    }
    src.start(t0, offset);
    src.stop(t0 + dur + 0.04);
  }

  /**
   * 5 Signature Tanker Tier Dolby "Beast" Firing Sounds:
   *  1: Viper Snap | 2: Incendiary Boom | 3: Plasma Rail Burst | 4: Heavy Barrage Thunder | 5: Doomsday Juggernaut
   */
  playTankFire(tier = 1, pan = 0) {
    this.unlock();
    if (!this._canPlay(true)) return;
    const out = this._makeOut(pan);

    if (tier === 1) {
      // Tier 1 (Green Scout): "Viper Snap" — high-pressure punch, medium metal rattle, crisp whistle
      this._tone({ dest: out, freq: 290, endFreq: 68, type: 'triangle', dur: 0.19, vol: 0.28, saturate: 14 });
      this._noise({ dest: out, dur: 0.14, vol: 0.2, filterType: 'bandpass', freq: 1400, endFreq: 520, Q: 2.2 });
      this._noise({ dest: out, start: 0.03, dur: 0.09, vol: 0.09, filterType: 'highpass', freq: 2600, Q: 1.5 }); // metal rattle
      this._tone({ dest: out, freq: 1480, endFreq: 680, type: 'sine', start: 0.02, dur: 0.16, vol: 0.05 }); // crisp whistle
    } else if (tier === 2) {
      // Tier 2 (Blaze Raider): "Incendiary Boom" — low 55Hz thud, roaring crackling fire tail, sweeping whistle
      this._tone({ dest: out, freq: 140, endFreq: 55, type: 'sine', dur: 0.34, vol: 0.36, saturate: 22 });
      this._tone({ dest: out, freq: 220, endFreq: 62, type: 'sawtooth', dur: 0.24, vol: 0.14, saturate: 18 });
      this._noise({ dest: out, dur: 0.42, vol: 0.24, filterType: 'lowpass', freq: 1800, endFreq: 260, Q: 1.8 }); // fire ignition tail
      this._noise({ dest: out, start: 0.06, dur: 0.28, vol: 0.1, filterType: 'bandpass', freq: 3200, endFreq: 1400, Q: 2.4 }); // crackle
      this._tone({ dest: out, freq: 1120, endFreq: 360, type: 'sine', start: 0.02, dur: 0.26, vol: 0.06 }); // sweeping whistle
    } else if (tier === 3) {
      // Tier 3 (Cyber Blaster): "Plasma Rail Burst" — charging hum, electric laser crackle, supersonic shockwave
      this._tone({ dest: out, freq: 240, endFreq: 960, type: 'sawtooth', dur: 0.09, vol: 0.1 }); // fast charge hum
      this._tone({ dest: out, start: 0.06, freq: 140, endFreq: 36, type: 'sine', dur: 0.36, vol: 0.36, saturate: 26 }); // supersonic sub drop
      this._tone({ dest: out, start: 0.06, freq: 1850, endFreq: 190, type: 'sawtooth', dur: 0.2, vol: 0.13, saturate: 14 }); // laser burst
      this._noise({ dest: out, start: 0.06, dur: 0.26, vol: 0.22, filterType: 'bandpass', freq: 4200, endFreq: 750, Q: 3.0 }); // electric crackle
    } else if (tier === 4) {
      // Tier 4 (Rocket Striker): "Heavy Barrage Thunder" — latch drop, double detonate, roaring rocket jet rush
      this._noise({ dest: out, dur: 0.04, vol: 0.18, filterType: 'highpass', freq: 1800, Q: 4 }); // mechanical latch drop
      this._tone({ dest: out, start: 0.03, freq: 165, endFreq: 42, type: 'sine', dur: 0.32, vol: 0.36, saturate: 28 }); // detonate 1
      this._tone({ dest: out, start: 0.11, freq: 150, endFreq: 38, type: 'triangle', dur: 0.38, vol: 0.32, saturate: 22 }); // detonate 2
      this._noise({ dest: out, start: 0.03, dur: 0.56, vol: 0.28, filterType: 'bandpass', freq: 340, endFreq: 1850, Q: 1.1 }); // jet rush up
      this._noise({ dest: out, start: 0.25, dur: 0.38, vol: 0.2, filterType: 'lowpass', freq: 1500, endFreq: 240, Q: 1.5 });
    } else {
      // Tier 5 (Supreme Juggernaut): "Doomsday Juggernaut" — ultra 38Hz drop, frame rattle, roaring shockwave, long rumble
      this._tone({ dest: out, freq: 118, endFreq: 38, type: 'sine', dur: 0.68, vol: 0.44, saturate: 36 }); // ultra sub drop
      this._tone({ dest: out, freq: 84, endFreq: 32, type: 'sawtooth', dur: 0.48, vol: 0.18, saturate: 30 });
      this._noise({ dest: out, dur: 0.07, vol: 0.22, filterType: 'bandpass', freq: 1900, Q: 3.5 }); // metal frame rattle
      this._noise({ dest: out, start: 0.03, dur: 0.85, vol: 0.32, filterType: 'lowpass', freq: 2400, endFreq: 110, Q: 2.2 }); // roaring shockwave + rumble
      this._noise({ dest: out, start: 0.12, dur: 0.65, vol: 0.14, filterType: 'bandpass', freq: 3400, endFreq: 680, Q: 2.0 }); // crackling ground tail
    }
  }

  /**
   * Combined Tank Tier Beast sound + Special Missile signature layer!
   */
  playMissileFire(missileId = 'basic-small', tankTier = 1, pan = 0) {
    this.unlock();
    if (!this._canPlay(true)) return;
    const out = this._makeOut(pan);

    // Layer the tanker's signature Dolby Beast shot
    this.playTankFire(tankTier, pan);

    if (missileId === 'ice') {
      // Sub-zero icy shatter hiss + crystalline chime
      this._noise({ dest: out, dur: 0.42, vol: 0.24, filterType: 'highpass', freq: 3200, endFreq: 5200, Q: 2.5 });
      this._tone({ dest: out, freq: 2650, endFreq: 1180, type: 'sine', dur: 0.22, vol: 0.08 });
      this._tone({ dest: out, start: 0.04, freq: 3150, endFreq: 1620, type: 'triangle', dur: 0.18, vol: 0.06 });
    } else if (missileId === 'electric') {
      // High-voltage Tesla zap crackle
      [0, 0.045, 0.095].forEach((off, i) => {
        this._tone({ dest: out, start: off, freq: 1200 + i * 320, endFreq: 210, type: 'sawtooth', dur: 0.08, vol: 0.14, saturate: 28 });
        this._noise({ dest: out, start: off, dur: 0.06, vol: 0.16, filterType: 'bandpass', freq: 4800, Q: 4 });
      });
    } else if (missileId === 'acid') {
      // Bubbling chemical pressurized burst
      this._noise({ dest: out, dur: 0.34, vol: 0.2, filterType: 'bandpass', freq: 1500, endFreq: 600, Q: 1.8 });
      [0.02, 0.08, 0.15, 0.22].forEach((off, i) => {
        this._tone({ dest: out, start: off, freq: 220 + i * 65, endFreq: 540 + i * 80, type: 'sine', dur: 0.07, vol: 0.1 });
      });
    } else if (missileId === 'nuke') {
      // Grand charging siren hum + deafening seismic boom
      this._tone({ dest: out, freq: 210, endFreq: 640, type: 'sawtooth', dur: 0.26, vol: 0.12 });
      this._tone({ dest: out, start: 0.12, freq: 92, endFreq: 28, type: 'sine', dur: 0.95, vol: 0.45, saturate: 40 });
      this._noise({ dest: out, start: 0.12, dur: 1.05, vol: 0.34, filterType: 'lowpass', freq: 1600, endFreq: 85, Q: 2.0 });
    } else if (missileId === 'multi') {
      // Rapid stereo-spread rocket whoosh volley
      [-0.28, 0, 0.28].forEach((p, idx) => {
        const pOut = this._makeOut(Math.max(-1, Math.min(1, pan + p)));
        this._noise({ dest: pOut, start: idx * 0.055, dur: 0.2, vol: 0.14, filterType: 'bandpass', freq: 900 + idx * 240, endFreq: 2200, Q: 1.8 });
      });
    } else if (missileId === 'heavy') {
      // Extra blazing fire roar
      this._noise({ dest: out, start: 0.04, dur: 0.5, vol: 0.22, filterType: 'lowpass', freq: 1400, endFreq: 180, Q: 1.6 });
    }
  }

  /**
   * Dynamic rocket flight roar bus panning & pitching smoothly with projectile position & velocity!
   */
  updateRocketRoar(pan = 0, velRatio = 0.6, active = false) {
    if (!active || !this._canPlay()) {
      this.stopRocketRoar();
      return;
    }
    try {
      const ctx = this.ctx;
      if (!this.roarActive && this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(620, ctx.currentTime);
        filter.Q.setValueAtTime(1.4, ctx.currentTime);

        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(84, ctx.currentTime);

        const oscGain = ctx.createGain();
        oscGain.gain.setValueAtTime(0.02, ctx.currentTime);

        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);

        const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

        src.connect(filter);
        filter.connect(gain);
        osc.connect(oscGain);
        oscGain.connect(gain);
        if (panner) {
          gain.connect(panner);
          panner.connect(this.compressor);
        } else {
          gain.connect(this.compressor);
        }

        src.start();
        osc.start();
        this.roarSrc = src;
        this.roarFilter = filter;
        this.roarOsc = osc;
        this.roarOscGain = oscGain;
        this.roarGain = gain;
        this.roarPanner = panner;
        this.roarActive = true;
      }

      const now = ctx.currentTime;
      const v = Math.max(0.15, Math.min(1.5, velRatio));
      this.roarFilter?.frequency.setTargetAtTime(380 + v * 780, now, 0.06);
      this.roarOsc?.frequency.setTargetAtTime(68 + v * 68, now, 0.06);
      this.roarGain?.gain.setTargetAtTime(0.035 + Math.min(0.08, v * 0.05), now, 0.06);
      this.roarPanner?.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, pan)), now, 0.05);
    } catch {
      // Ignore audio bus errors on restricted devices
    }
  }

  stopRocketRoar() {
    if (!this.roarActive) return;
    try {
      this.roarSrc?.stop();
      this.roarOsc?.stop();
      this.roarSrc?.disconnect();
      this.roarFilter?.disconnect();
      this.roarOsc?.disconnect();
      this.roarOscGain?.disconnect();
      this.roarGain?.disconnect();
      this.roarPanner?.disconnect();
    } catch {
      // Ignore
    }
    this.roarSrc = null;
    this.roarFilter = null;
    this.roarOsc = null;
    this.roarOscGain = null;
    this.roarGain = null;
    this.roarPanner = null;
    this.roarActive = false;
  }

  /**
   * Dedicated Atomic Bomb & Monster Destruction Impact Blast Synthesizer!
   *  - Sub-Bass Seismic Shockwave (120Hz -> 28Hz through soft-clip WaveShaper distortion)
   *  - 40ms sharp metallic crack + 900ms–1800ms rolling pink-noise thunder tail
   *  - Special Monster Acid (95Hz->32Hz + melting sizzle + 1.2s wet pops)
   *  - Atomic Nuke (180ms vacuum suck-in hush -> blinding crack + 24–45Hz rumble + 2.4s canyon reverb tail)
   *  - Frost glass-shatter chime & Volt thunderclap whip-crack
   */
  playImpactBlast(missileId = 'standard', isDirectHit = false, { biomeId = 'forest', pan = 0 } = {}) {
    if (!this._canPlay()) return;
    const id = String(missileId || 'standard').toLowerCase();
    const out = this._makeOut(pan);
    const hitBoost = isDirectHit ? 1.16 : 1.0;

    // Biome metallic/earth crack resonance
    const crackFreq =
      biomeId === 'snow' ? 3200 : biomeId === 'city' || biomeId === 'military' ? 2250 : biomeId === 'desert' ? 1200 : 1550;
    const debrisFreq = biomeId === 'snow' ? 3900 : biomeId === 'city' ? 2500 : 1250;

    if (id === 'nuke') {
      // === ATOMIC BOMB DETONATION ===
      // Phase 1 (0–180ms): brief vacuum suck-in hush before the blinding shockwave!
      this._noise({ dest: out, start: 0, dur: 0.175, vol: 0.11, filterType: 'bandpass', freq: 180, endFreq: 980, Q: 2.2, pink: true });
      this._tone({ dest: out, start: 0, freq: 180, endFreq: 42, type: 'sine', dur: 0.17, vol: 0.14 });

      // Phase 2 (at 180ms): blinding 40ms shockwave crack + ultra-deep 24Hz–45Hz atomic sub-bass rumble!
      const t = 0.18;
      this._noise({ dest: out, start: t, dur: 0.045, vol: 0.42 * hitBoost, filterType: 'bandpass', freq: 2900, endFreq: 1100, Q: 1.5 });
      this._tone({ dest: out, start: t, freq: 45, endFreq: 24, type: 'sine', dur: 1.9, vol: 0.52 * hitBoost, saturate: 44 });
      this._tone({ dest: out, start: t, freq: 120, endFreq: 28, type: 'sine', dur: 1.25, vol: 0.36 * hitBoost, saturate: 36 });
      this._tone({ dest: out, start: t, freq: 72, endFreq: 24, type: 'sawtooth', dur: 0.95, vol: 0.18, saturate: 32 });

      // Phase 3: echoing canyon reverb tail (2.4s pink-noise thunder + staggered canyon slapbacks!)
      this._noise({ dest: out, start: t + 0.02, dur: 2.4, vol: 0.36 * hitBoost, filterType: 'lowpass', freq: 1850, endFreq: 85, Q: 1.6, pink: true });
      this._noise({ dest: out, start: t + 0.55, dur: 1.45, vol: 0.2, filterType: 'lowpass', freq: 920, endFreq: 110, Q: 1.3, pink: true });
      this._noise({ dest: out, start: t + 1.05, dur: 1.35, vol: 0.14, filterType: 'lowpass', freq: 620, endFreq: 75, Q: 1.2, pink: true });

      // Falling debris scatter cascading across the canyon
      for (let i = 0; i < 8; i++) {
        this._noise({
          dest: out,
          start: t + 0.16 + i * (0.11 + Math.random() * 0.08),
          dur: 0.075,
          vol: 0.095,
          filterType: 'bandpass',
          freq: debrisFreq + (Math.random() - 0.5) * 900,
          Q: 3.0,
        });
      }
      return;
    }

    if (id === 'acid') {
      // === MONSTER CORROSIVE ACID BLAST ===
      // Deep heavy sub-bass slam (95Hz -> 32Hz)
      this._tone({ dest: out, freq: 95, endFreq: 32, type: 'sine', dur: 0.95, vol: 0.48 * hitBoost, saturate: 36 });
      this._noise({ dest: out, dur: 0.045, vol: 0.28 * hitBoost, filterType: 'bandpass', freq: 1950, Q: 1.8 });
      // Resonant sweeping filter hiss (melting metal sizzle!)
      this._noise({ dest: out, start: 0.02, dur: 1.25, vol: 0.28 * hitBoost, filterType: 'bandpass', freq: 3800, endFreq: 420, Q: 4.5 });
      this._noise({ dest: out, start: 0.04, dur: 1.15, vol: 0.22, filterType: 'lowpass', freq: 1100, endFreq: 140, Q: 1.6, pink: true });
      // Bubbling low-mid wet pops echoing for 1.2s!
      for (let i = 0; i < 9; i++) {
        const off = 0.05 + i * 0.125 + Math.random() * 0.03;
        const startF = 190 + Math.random() * 240;
        this._tone({
          dest: out,
          start: off,
          freq: startF,
          endFreq: startF * (2.1 + Math.random() * 0.6),
          type: 'sine',
          dur: 0.08 + Math.random() * 0.04,
          vol: Math.max(0.05, 0.14 - i * 0.008),
        });
      }
      return;
    }

    const isHeavy = id === 'basic-large' || id === 'heavy' || id === 'boss';
    const isSmall = id === 'basic-small' || id === 'multi';
    const isFrost = id === 'ice' || id === 'frost';
    const isVolt = id === 'electric' || id === 'volt';

    // Core 40ms sharp metallic crack
    this._noise({
      dest: out,
      dur: 0.042,
      vol: (isHeavy ? 0.34 : isSmall ? 0.2 : 0.27) * hitBoost,
      filterType: 'bandpass',
      freq: crackFreq,
      endFreq: crackFreq * 0.45,
      Q: 1.7,
    });

    // Sub-Bass Seismic Shockwave (120Hz -> 28Hz through soft-clipping WaveShaper!)
    this._tone({
      dest: out,
      freq: isHeavy ? 120 : isSmall ? 128 : 122,
      endFreq: isHeavy ? 28 : isSmall ? 48 : 34,
      type: 'sine',
      dur: isHeavy ? 1.15 : isSmall ? 0.36 : 0.72,
      vol: (isHeavy ? 0.46 : isSmall ? 0.26 : 0.36) * hitBoost,
      saturate: isHeavy ? 36 : isSmall ? 18 : 26,
    });

    // Rolling pink-noise thunder tail (900ms–1,800ms on heavy/large/blaze/elemental!)
    const tailDur = isHeavy ? 1.55 : isSmall ? 0.45 : isFrost || isVolt ? 1.05 : 0.92;
    this._noise({
      dest: out,
      start: 0.02,
      dur: tailDur,
      vol: (isHeavy ? 0.32 : isSmall ? 0.16 : 0.24) * hitBoost,
      filterType: 'lowpass',
      freq: isHeavy ? 1500 : 1050,
      endFreq: 88,
      Q: 1.5,
      pink: true,
    });

    if (isHeavy) {
      // Booming double-low-end roar + crackling fire-ember tail for Large / Blaze / Boss!
      this._tone({ dest: out, start: 0.095, freq: 108, endFreq: 28, type: 'triangle', dur: 0.95, vol: 0.32 * hitBoost, saturate: 28 });
      for (let e = 0; e < 6; e++) {
        this._noise({
          dest: out,
          start: 0.12 + e * 0.16 + Math.random() * 0.05,
          dur: 0.055,
          vol: 0.095,
          filterType: 'bandpass',
          freq: 2900 + Math.random() * 1600,
          Q: 2.8,
        });
      }
    }

    // Debris scatter pebbles
    const scatterCount = isHeavy ? 5 : isSmall ? 2 : 3;
    for (let i = 0; i < scatterCount; i++) {
      this._noise({
        dest: out,
        start: 0.09 + i * (0.07 + Math.random() * 0.05),
        dur: 0.06,
        vol: 0.075,
        filterType: 'bandpass',
        freq: debrisFreq + (Math.random() - 0.5) * 700,
        Q: 3.1,
      });
    }

    // Special Frost glass-shatter chime layer!
    if (isFrost) {
      [2550, 3250, 4120, 2980].forEach((f, idx) => {
        this._tone({
          dest: out,
          start: idx * 0.025,
          freq: f,
          endFreq: f * 0.42,
          type: 'triangle',
          dur: 0.24,
          vol: 0.09 * hitBoost,
        });
      });
      this._noise({ dest: out, dur: 0.35, vol: 0.2, filterType: 'highpass', freq: 4200, Q: 2.6 });
    }

    // Special Volt loud thunderclap whip-crack layer!
    if (isVolt) {
      this._tone({ dest: out, freq: 1620, endFreq: 120, type: 'sawtooth', dur: 0.16, vol: 0.16 * hitBoost, saturate: 32 });
      this._noise({ dest: out, dur: 0.11, vol: 0.28 * hitBoost, filterType: 'bandpass', freq: 4600, endFreq: 950, Q: 3.2 });
    }
  }

  /**
   * Multi-layered seismic detonation matched to missile class & biome!
   * Delegates directly into the atomic/monster playImpactBlast engine.
   */
  playDetonation({ missileType = 'standard', biomeId = 'forest', pan = 0, intensity = 1.0 } = {}) {
    this.playImpactBlast(missileType, intensity >= 1.15, { biomeId, pan });
  }

  /**
   * Unique mechanical arming / lock sound for each missile card in MissilesPage.jsx!
   */
  playMissileArm(missileId = 'basic-small') {
    this.unlock();
    if (!this._canPlay(true)) return;
    const out = this._makeOut(0);

    switch (missileId) {
      case 'ice':
        this._tone({ dest: out, freq: 2800, endFreq: 1950, type: 'sine', dur: 0.11, vol: 0.1 });
        this._noise({ dest: out, dur: 0.1, vol: 0.11, filterType: 'highpass', freq: 4400, Q: 3 });
        break;
      case 'electric':
        this._tone({ dest: out, freq: 620, endFreq: 1280, type: 'sawtooth', dur: 0.11, vol: 0.09 });
        this._noise({ dest: out, start: 0.04, dur: 0.05, vol: 0.08, filterType: 'bandpass', freq: 5200, Q: 4 });
        break;
      case 'acid':
        this._tone({ dest: out, freq: 240, endFreq: 520, type: 'sine', dur: 0.1, vol: 0.11 });
        this._tone({ dest: out, start: 0.07, freq: 340, endFreq: 640, type: 'sine', dur: 0.08, vol: 0.08 });
        break;
      case 'heavy':
        // Heavy metal latch clunk!
        this._tone({ dest: out, freq: 180, endFreq: 64, type: 'triangle', dur: 0.14, vol: 0.18, saturate: 16 });
        this._noise({ dest: out, dur: 0.06, vol: 0.16, filterType: 'bandpass', freq: 1200, Q: 3.5 });
        break;
      case 'nuke':
        // Radioactive Geiger ping + low warning hum!
        this._tone({ dest: out, freq: 1520, endFreq: 1480, type: 'sine', dur: 0.12, vol: 0.1 });
        this._tone({ dest: out, start: 0.08, freq: 120, endFreq: 95, type: 'sawtooth', dur: 0.22, vol: 0.08 });
        break;
      case 'multi':
        [0, 0.045, 0.09].forEach((off, i) => {
          this._tone({ dest: out, start: off, freq: 680 + i * 140, type: 'triangle', dur: 0.06, vol: 0.09 });
        });
        break;
      case 'standard':
        this._tone({ dest: out, freq: 440, endFreq: 880, type: 'triangle', dur: 0.11, vol: 0.1 });
        break;
      default:
        this._tone({ dest: out, freq: 360, endFreq: 520, type: 'triangle', dur: 0.08, vol: 0.1 });
        this._noise({ dest: out, dur: 0.04, vol: 0.08, filterType: 'highpass', freq: 2100, Q: 3 });
    }
  }

  /**
   * Triumphant arcade gear-lock chime when equipping (ticking) a missile!
   */
  playEquipChime() {
    this.unlock();
    if (!this._canPlay(true)) return;
    const out = this._makeOut(0);
    this._noise({ dest: out, dur: 0.045, vol: 0.14, filterType: 'bandpass', freq: 2200, Q: 4 }); // crisp gear lock
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone({ dest: out, start: 0.02 + i * 0.048, freq: f, type: 'triangle', dur: 0.14, vol: 0.1 });
    });
  }
}

export const beastAudio = new BeastAudioEngine();
