import { beastAudio } from '../audio/BeastAudio.js';

// Hybrid audio engine for TKP games:
// - Lobby-only soft looping MP3 (./assets/audio/lobby-theme.mp3, volume 0.32) on non-combat menu screens
// - Smooth 150ms fade-out + hard stop/disconnect when entering battle (GameCanvas) so Dolby Beast SFX cut through cleanly
// - Automatic Web Audio decodeAudioData fallback if HTML5 <audio> fails
// - Dedicated musicGain & sfxGain Web Audio buses so Music & SFX mute/unmute INSTANTLY with zero bleed!

const TRACK_CONFIGS = {
  lobby: { url: './assets/audio/lobby-theme.mp3', volume: 0.32 },
};

const FADE_OUT_MS = 150;

function makeTrackState(key) {
  const cfg = TRACK_CONFIGS[key];
  return {
    key,
    url: cfg.url,
    volume: cfg.volume,
    audio: null,
    buffer: null,
    loading: false,
    source: null,
    fallbackGain: null,
    fallbackActive: false,
    pending: false,
    fadeTimer: null,
  };
}

class SoundManager {
  constructor() {
    this.ctx = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.musicEnabled = true;
    this.sfxEnabled = true;
    this.mode = 'splash'; // 'splash' | 'lobby' | 'battle'

    // Single persistent looping HTML5 + Web Audio fallback track for Lobby/menu screens only
    this.tracks = {
      lobby: makeTrackState('lobby'),
    };

    // Continuous subtle tank engine hum nodes
    this.engineOsc = null;
    this.engineSubOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.engineRunning = false;

    if (typeof window !== 'undefined') {
      window.__tkpAudioDebug = () => {
        const t = this.tracks.lobby;
        return {
          mode: this.mode,
          musicEnabled: this.musicEnabled,
          sfxEnabled: this.sfxEnabled,
          ctxState: this.ctx?.state || 'none',
          lobby: {
            url: t.url,
            paused: t.audio?.paused ?? null,
            readyState: t.audio?.readyState ?? null,
            networkState: t.audio?.networkState ?? null,
            time: t.audio?.currentTime ?? null,
            volume: t.audio?.volume ?? null,
            muted: t.audio?.muted ?? null,
            error: t.audio?.error?.code ?? null,
            errorMessage: t.audio?.error?.message ?? null,
            pending: t.pending,
            fading: Boolean(t.fadeTimer),
            fallbackActive: t.fallbackActive,
            fallbackLoading: t.loading,
            hasBuffer: Boolean(t.buffer),
          },
          beastEnabled: beastAudio.enabled,
          beastMasterGain: beastAudio.master?.gain?.value ?? null,
        };
      };
    }
  }

  get lobbyAudio() {
    return this.tracks.lobby.audio;
  }

  _ensureBuses() {
    if (!this.ctx) return;
    if (!this.musicGain) {
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.setValueAtTime(this.musicEnabled ? 1 : 0, this.ctx.currentTime);
      this.musicGain.connect(this.ctx.destination);
    }
    if (!this.sfxGain) {
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(this.sfxEnabled ? 1 : 0, this.ctx.currentTime);
      // Route regular SFX & engine hum through a soft limiter so phone speakers never clip/distort!
      if (typeof this.ctx.createDynamicsCompressor === 'function') {
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-12, this.ctx.currentTime);
        comp.knee.setValueAtTime(10, this.ctx.currentTime);
        comp.ratio.setValueAtTime(8, this.ctx.currentTime);
        comp.attack.setValueAtTime(0.003, this.ctx.currentTime);
        comp.release.setValueAtTime(0.14, this.ctx.currentTime);
        this.sfxGain.connect(comp);
        comp.connect(this.ctx.destination);
      } else {
        this.sfxGain.connect(this.ctx.destination);
      }
    }
  }

  _ensureTrackAudio(track) {
    if (track.audio || typeof Audio === 'undefined') return track.audio;
    try {
      const a = new Audio(track.url);
      a.loop = true;
      a.preload = 'auto';
      a.volume = track.volume;
      a.setAttribute('playsinline', '');
      a.addEventListener('error', () => {
        console.warn(`[TKP Audio] ${track.key} MP3 error, falling back to Web Audio buffer:`, a.error);
        if (this.musicEnabled && this.mode === 'lobby') {
          track.pending = true;
          this._startTrackFallback(track);
        }
      });
      a.addEventListener('ended', () => {
        // Safety net in case a browser drops native MP3 looping
        if (this.musicEnabled && this.mode === 'lobby' && !track.fallbackActive && !track.fadeTimer) {
          try {
            a.currentTime = 0;
            const p = a.play();
            if (p && typeof p.catch === 'function') {
              p.catch(() => {
                track.pending = true;
              });
            }
          } catch {
            track.pending = true;
          }
        }
      });
      track.audio = a;
    } catch (err) {
      console.warn(`[TKP Audio] Audio() unavailable for ${track.key}, using Web Audio buffer:`, err);
      track.audio = null;
    }
    return track.audio;
  }

  /**
   * Silently prepares the lobby MP3 during the splash screen without playing it,
   * so music starts immediately when the player enters the Lobby.
   */
  preloadLobbyMusic() {
    if (!this.musicEnabled) return;
    const track = this.tracks.lobby;
    if (track.audio || track.fallbackActive) return;
    this._ensureTrackAudio(track);
  }

  _cancelFade(track) {
    if (track.fadeTimer) {
      clearInterval(track.fadeTimer);
      track.fadeTimer = null;
    }
  }

  _stopTrackFallback(track) {
    if (track.source) {
      try {
        track.source.stop();
        track.source.disconnect();
      } catch {
        // Ignore
      }
      track.source = null;
    }
    if (track.fallbackGain) {
      try {
        track.fallbackGain.disconnect();
      } catch {
        // Ignore
      }
      track.fallbackGain = null;
    }
    track.fallbackActive = false;
  }

  _startTrackFallback(track) {
    if (!this.musicEnabled || this.mode !== 'lobby') return;
    if (!this.ctx || this.ctx.state === 'closed') {
      track.pending = true;
      return;
    }
    if (track.fallbackActive) return;
    const playDecoded = (buf) => {
      if (!this.musicEnabled || this.mode !== 'lobby' || !this.ctx || this.ctx.state === 'closed') return;
      this._ensureBuses();
      this._cancelFade(track);
      this._stopTrackFallback(track);
      try {
        if (this.musicGain) {
          this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
          this.musicGain.gain.setValueAtTime(1, this.ctx.currentTime);
        }
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(track.volume, this.ctx.currentTime);
        src.connect(g);
        g.connect(this.musicGain);
        src.start(0);
        track.source = src;
        track.fallbackGain = g;
        track.fallbackActive = true;
        track.pending = this.ctx.state === 'suspended';
        if (this.ctx.state === 'suspended') {
          this.ctx
            .resume()
            .then(() => {
              if (this.musicEnabled && this.mode === 'lobby') {
                track.pending = false;
              }
            })
            .catch(() => {});
        }
      } catch (err) {
        track.pending = true;
        console.warn(`[TKP Audio] Web Audio ${track.key} fallback failed:`, err);
      }
    };
    if (track.buffer) {
      playDecoded(track.buffer);
      return;
    }
    if (track.loading || typeof fetch !== 'function') return;
    track.loading = true;
    fetch(track.url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((decoded) => {
        track.buffer = decoded;
        track.loading = false;
        playDecoded(decoded);
      })
      .catch((err) => {
        track.loading = false;
        console.warn(`[TKP Audio] ${track.key} fallback fetch/decode failed:`, err);
      });
  }

  /**
   * Idempotently starts/resumes the soft looping Lobby music (non-combat screens only).
   * Safe under React StrictMode double-mounts — never spawns overlapping tracks.
   */
  startLobbyMusic() {
    this.mode = 'lobby';
    const track = this.tracks.lobby;
    this._cancelFade(track);
    if (!this.musicEnabled) {
      this._finishStopTrack(track, false);
      return;
    }
    if (this.ctx && this.musicGain) {
      try {
        this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.musicGain.gain.setValueAtTime(1, this.ctx.currentTime);
      } catch {
        // Ignore
      }
    }
    const a = this._ensureTrackAudio(track);
    if (!a || a.error) {
      this._startTrackFallback(track);
      return;
    }
    if (track.fallbackActive) return;
    // Already playing cleanly — keep looping seamlessly without restarting or overlapping!
    if (!a.paused) {
      a.muted = false;
      a.volume = track.volume;
      track.pending = false;
      return;
    }
    try {
      a.muted = false;
      a.volume = track.volume;
      const p = a.play();
      track.pending = false;
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          if (!this.musicEnabled || this.mode !== 'lobby') return;
          track.pending = true;
          if (err && err.name && err.name !== 'NotAllowedError' && err.name !== 'AbortError') {
            console.warn('[TKP Audio] lobby.play() failed, trying Web Audio fallback:', err);
            this._startTrackFallback(track);
          }
        });
      }
    } catch (err) {
      if (!this.musicEnabled || this.mode !== 'lobby') return;
      track.pending = true;
      console.warn('[TKP Audio] lobby.play() threw, trying Web Audio fallback:', err);
      this._startTrackFallback(track);
    }
  }

  _finishStopTrack(track, reset = false) {
    this._cancelFade(track);
    track.pending = false;
    this._stopTrackFallback(track);
    if (!track.audio) return;
    try {
      if (!track.audio.paused) {
        track.audio.pause();
      }
      track.audio.muted = true;
      track.audio.volume = track.volume;
      if (reset && track.audio.currentTime !== 0) {
        track.audio.currentTime = 0;
      }
    } catch {
      // Ignore
    }
  }

  /**
   * Smoothly fades out (150ms) and stops/disconnects Lobby music so zero music leaks into gameplay!
   */
  stopLobbyMusic({ reset = false, immediate = false } = {}) {
    const track = this.tracks.lobby;
    track.pending = false;
    const htmlPlaying = Boolean(track.audio && !track.audio.paused);
    const fbPlaying = Boolean(track.fallbackActive);

    if (immediate || (!htmlPlaying && !fbPlaying)) {
      this._finishStopTrack(track, reset);
      return;
    }
    // If already fading out, let the current short fade finish (update reset behavior if needed)
    if (track.fadeTimer) return;

    // Fade Web Audio fallback gain smoothly if active
    if (fbPlaying && this.ctx && track.fallbackGain) {
      try {
        const now = this.ctx.currentTime;
        track.fallbackGain.gain.cancelScheduledValues(now);
        track.fallbackGain.gain.setValueAtTime(track.fallbackGain.gain.value || track.volume, now);
        track.fallbackGain.gain.linearRampToValueAtTime(0, now + FADE_OUT_MS / 1000);
      } catch {
        // Ignore
      }
    }

    const startVol = track.audio ? track.audio.volume : track.volume;
    const steps = 6;
    const stepMs = Math.max(16, Math.round(FADE_OUT_MS / steps));
    let curStep = 0;

    track.fadeTimer = setInterval(() => {
      curStep += 1;
      const frac = Math.max(0, 1 - curStep / steps);
      if (track.audio && !track.audio.paused) {
        try {
          track.audio.volume = startVol * frac;
        } catch {
          // Ignore
        }
      }
      if (curStep >= steps) {
        this._finishStopTrack(track, reset);
      }
    }, stepMs);
  }

  stopLobbyTheme(opts = {}) {
    this.stopLobbyMusic(opts);
  }

  needsUnlock() {
    if (this.ctx && this.ctx.state === 'suspended') return true;
    if (this.musicEnabled && this.mode === 'lobby') {
      const t = this.tracks.lobby;
      if (t.pending) return true;
      if (!t.fallbackActive && (!t.audio || t.audio.paused || t.audio.muted || t.audio.error)) {
        return true;
      }
    }
    return false;
  }

  setMode(mode = 'lobby') {
    if (mode === 'battle') {
      this.mode = 'battle';
      // Zero background music during combat — keep Dolby Beast SFX bus at full priority!
      this.stopLobbyMusic({ reset: true });
      return;
    }
    if (mode === 'lobby') {
      this.startLobbyMusic();
      return;
    }
    // 'splash' or anything else: stay silent until Lobby appears
    this.mode = mode;
    this.stopLobbyMusic({ reset: false, immediate: true });
  }

  setPreferences({ music, sfx }) {
    this.musicEnabled = Boolean(music);
    this.sfxEnabled = Boolean(sfx);

    if (this.ctx) {
      this._ensureBuses();
      const now = this.ctx.currentTime;
      try {
        this.musicGain.gain.cancelScheduledValues(now);
        this.musicGain.gain.setValueAtTime(this.musicEnabled && this.mode === 'lobby' ? 1 : 0, now);
        this.sfxGain.gain.cancelScheduledValues(now);
        this.sfxGain.gain.setValueAtTime(this.sfxEnabled ? 1 : 0, now);
      } catch {
        // Ignore
      }
    }

    if (!this.musicEnabled) {
      this.stopLobbyMusic({ reset: false, immediate: true });
    } else if (this.mode === 'lobby') {
      this.startLobbyMusic();
    } else {
      // Battle mode stays strictly music-free!
      this.stopLobbyMusic({ reset: true, immediate: true });
    }

    if (!this.sfxEnabled) {
      this.stopEngine();
      beastAudio.setEnabled(false);
    } else {
      beastAudio.setEnabled(true);
    }
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const isMobile =
            typeof navigator !== 'undefined' &&
            /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
          try {
            // 'playback' latency hint prevents crackling buffer underruns on mobile Chrome during battles
            this.ctx = new AudioCtx(isMobile ? { latencyHint: 'playback' } : undefined);
          } catch {
            this.ctx = new AudioCtx();
          }
        }
      }
      if (this.ctx) {
        this._ensureBuses();
        if (this.ctx.state === 'suspended') {
          this.ctx
            .resume()
            .then(() => {
              if (this.musicEnabled && this.mode === 'lobby' && this.tracks.lobby.pending) {
                this.startLobbyMusic();
              }
            })
            .catch(() => {});
        }
        beastAudio.attachContext(this.ctx);
      }
      beastAudio.setEnabled(this.sfxEnabled);

      if (this.musicEnabled && this.mode === 'lobby') {
        const t = this.tracks.lobby;
        if (!t.fallbackActive && (!t.audio || t.audio.paused || t.audio.muted || t.audio.error || t.pending)) {
          this.startLobbyMusic();
        }
      }
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  startMusic(mode = 'lobby') {
    this.setMode(mode);
  }

  stopMusic() {
    this.stopLobbyMusic({ reset: false, immediate: true });
  }

  destroy() {
    this._finishStopTrack(this.tracks.lobby, true);
    this.stopEngine();
    beastAudio.stopRocketRoar();
  }

  // Subtle continuous tank engine hum tied directly to player movement speed (0..1)
  updateEngine(speedRatio = 0, active = true) {
    if (!active || !this.sfxEnabled || !this.ctx || this.ctx.state !== 'running') {
      if (this.engineGain && this.ctx) {
        try {
          this.engineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
        } catch {
          // Ignore
        }
      }
      return;
    }

    try {
      if (!this.engineRunning) {
        const osc = this.ctx.createOscillator();
        const sub = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        sub.type = 'triangle';
        osc.frequency.setValueAtTime(52, this.ctx.currentTime);
        sub.frequency.setValueAtTime(26, this.ctx.currentTime);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(160, this.ctx.currentTime);

        gain.gain.setValueAtTime(0.0001, this.ctx.currentTime);

        this._ensureBuses();
        osc.connect(filter);
        sub.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain || this.ctx.destination);

        osc.start();
        sub.start();

        this.engineOsc = osc;
        this.engineSubOsc = sub;
        this.engineFilter = filter;
        this.engineGain = gain;
        this.engineRunning = true;
      }

      const clamped = Math.max(0, Math.min(1, speedRatio));
      const now = this.ctx.currentTime;
      const baseFreq = 46 + clamped * 44;
      const cutoff = 135 + clamped * 170;
      const targetGain = 0.008 + clamped * 0.032;

      this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.08);
      this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.08);
      this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
      this.engineGain.gain.setTargetAtTime(targetGain, now, 0.06);
    } catch {
      // Ignore engine audio setup errors
    }
  }

  stopEngine() {
    if (this.engineRunning) {
      try {
        this.engineOsc?.stop();
        this.engineSubOsc?.stop();
        this.engineOsc?.disconnect();
        this.engineSubOsc?.disconnect();
        this.engineFilter?.disconnect();
        this.engineGain?.disconnect();
      } catch {
        // Ignore already stopped oscillators
      }
      this.engineOsc = null;
      this.engineSubOsc = null;
      this.engineFilter = null;
      this.engineGain = null;
      this.engineRunning = false;
    }
  }

  _tone(freq, type, startTime, duration, volume, endFreq = null, bus = 'sfx') {
    if (!this.ctx) return;
    try {
      this._ensureBuses();
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);
      }
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      osc.connect(gain);
      gain.connect((bus === 'music' ? this.musicGain : this.sfxGain) || this.ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.025);
    } catch {
      // Ignore
    }
  }

  _noise(startTime, duration, volume, filterFreq = 800, bus = 'sfx') {
    if (!this.ctx) return;
    try {
      this._ensureBuses();
      const sampleRate = this.ctx.sampleRate;
      const length = Math.max(1, Math.floor(sampleRate * duration));
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, startTime);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(volume, startTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect((bus === 'music' ? this.musicGain : this.sfxGain) || this.ctx.destination);
      src.start(startTime);
    } catch {
      // Ignore
    }
  }

  playClick() {
    if (!this.sfxEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this._tone(540, 'triangle', now, 0.075, 0.095, 840);
    this._tone(780, 'sine', now + 0.015, 0.045, 0.045, 980);
  }

  playFire(type = 'standard') {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (type === 'heavy') {
      // Punchy cannon mortar thump
      this._tone(185, 'sawtooth', now, 0.28, 0.16, 36);
      this._tone(92, 'sine', now, 0.3, 0.18, 28);
      this._noise(now, 0.24, 0.16, 560);
    } else if (type === 'multi') {
      // Snappy triple-rocket pew volley
      [0, 0.045, 0.09].forEach((offset, idx) => {
        this._tone(520 + idx * 90, 'square', now + offset, 0.095, 0.065, 190 + idx * 35);
      });
      this._noise(now, 0.14, 0.08, 1500);
    } else {
      // Classic snappy shell pop
      this._tone(260, 'triangle', now, 0.15, 0.12, 72);
      this._noise(now, 0.11, 0.095, 1020);
    }
  }

  playExplosion(level = 'small') {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Accept boolean legacy args cleanly too
    const kind = level === true ? 'heavy' : level === false ? 'small' : level;

    if (kind === 'boss') {
      // Dramatic layered Boss destruction boom!
      this._noise(now, 0.72, 0.24, 460);
      this._tone(120, 'sawtooth', now, 0.62, 0.16, 22);
      this._tone(68, 'sine', now, 0.72, 0.2, 20);
      this._noise(now + 0.16, 0.48, 0.16, 900);
      this._tone(160, 'triangle', now + 0.22, 0.32, 0.1, 32);
    } else if (kind === 'heavy') {
      this._noise(now, 0.42, 0.2, 540);
      this._tone(115, 'sawtooth', now, 0.34, 0.13, 28);
      this._tone(74, 'sine', now, 0.28, 0.14, 24);
    } else {
      this._noise(now, 0.22, 0.12, 800);
      this._tone(155, 'sawtooth', now, 0.16, 0.075, 34);
    }
  }

  playPlayerHit() {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    this._tone(220, 'sawtooth', now, 0.2, 0.14, 58);
    this._noise(now, 0.16, 0.12, 650);
  }

  playEnemyWarning() {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Crisp double warning chirp right before enemy fires
    this._tone(680, 'sine', now, 0.065, 0.04, 860);
    this._tone(860, 'sine', now + 0.08, 0.065, 0.036, 980);
  }

  playUpgrade() {
    if (!this.sfxEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone(f, 'triangle', now + i * 0.065, 0.15, 0.095);
    });
  }

  playCoinPurchase() {
    if (!this.sfxEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Sparkling arcade coin-register chime!
    [987.77, 1318.51, 1567.98, 2093.0].forEach((f, i) => {
      this._tone(f, 'sine', now + i * 0.055, i === 3 ? 0.34 : 0.14, 0.11);
      this._tone(f * 0.5, 'triangle', now + i * 0.055, 0.1, 0.04);
    });
  }

  playError() {
    if (!this.sfxEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this._tone(180, 'sawtooth', now, 0.09, 0.08, 120);
    this._tone(145, 'sawtooth', now + 0.095, 0.11, 0.075, 95);
  }

  playVictory() {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 659.25, 1046.5];
    notes.forEach((f, i) => {
      this._tone(f, 'triangle', now + i * 0.11, i === 4 ? 0.55 : 0.15, 0.115);
    });
    // Celebratory C-major triad shimmer
    [523.25, 659.25, 783.99].forEach((f) => {
      this._tone(f, 'sine', now + 0.44, 0.6, 0.055);
    });
  }

  playWinnerVoice(isFinal = false) {
    if (!this.sfxEnabled) return;
    // Play a big resonant impact thump + chime right underneath the spoken "WINNER!"
    this.unlock();
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this._tone(110, 'sine', now, 0.34, 0.2, 42);
      this._noise(now, 0.12, 0.1, 700);
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
        this._tone(f, 'triangle', now + 0.1 + i * 0.08, i === 4 ? 0.7 : 0.18, 0.09);
      });
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(isFinal ? 'Winner! Champion!' : 'Winner!');
        utter.lang = 'en-US';
        utter.volume = 1.0;
        utter.rate = 0.88;
        utter.pitch = 1.04;
        const voices = window.speechSynthesis.getVoices?.() || [];
        const preferred = voices.find((v) => /en/i.test(v.lang) && /david|mark|daniel|google|alex|fred/i.test(v.name))
          || voices.find((v) => /en/i.test(v.lang));
        if (preferred) utter.voice = preferred;
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // Safe fallback when SpeechSynthesis is unavailable
    }
  }

  playStarPop(starIndex = 1) {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const base = 660 + starIndex * 185;
    this._tone(base, 'triangle', now, 0.18, 0.11, base * 1.18);
    this._tone(base * 1.5, 'sine', now + 0.04, 0.26, 0.065);
  }

  playDefeat() {
    if (!this.sfxEnabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [392, 349.23, 311.13, 261.63];
    notes.forEach((f, i) => {
      this._tone(f, 'sawtooth', now + i * 0.15, i === 3 ? 0.4 : 0.2, 0.075);
    });
  }
}

// Ensure HMR reloads never leave an orphaned lobby/battle MP3 looping behind the scenes
if (typeof window !== 'undefined' && typeof window.__tkpDestroyAudio === 'function') {
  try {
    window.__tkpDestroyAudio();
  } catch {
    // Ignore
  }
}

export const soundManager = new SoundManager();

if (typeof window !== 'undefined') {
  window.__tkpDestroyAudio = () => soundManager.destroy();
}
if (typeof import.meta !== 'undefined' && import.meta.hot) {
  import.meta.hot.dispose(() => soundManager.destroy());
}
