import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, Crosshair, Maximize2, Medal, Settings, Shield, Star, Trophy, X } from 'lucide-react';
import {
  enterLandscapeFullscreen,
  isFullscreenActive,
  subscribeFullscreen,
} from '../../utils/mobileFullscreen';
import GoldCoin from '../ui/GoldCoin';
import {
  ALL_LEVEL_IDS,
  MAX_EQUIPPED_MISSILES,
  MISSILES,
  STAGES,
  TANKS,
  getMainStageCompletion,
  getStageAndLevel,
  getTankStats,
} from '../../data/gameData';
import { USE_CUSTOM_TANK_SPRITES, drawPlayerTank } from '../../utils/tankRenderer';
import { soundManager } from '../../utils/soundManager';
import { beastAudio } from '../../audio/BeastAudio';
import CannonLaunchFX from '../game/CannonLaunchFX';

function CommanderAvatarSvg() {
  return (
    <svg viewBox="0 0 48 48" className="h-full w-full">
      <circle cx="24" cy="24" r="24" fill="#1e293b" />
      <circle cx="24" cy="18" r="8.5" fill="#cbd5e1" />
      <path d="M9 42 C10 31, 38 31, 39 42 Z" fill="#475569" />
      <path d="M13 17 C13 9, 35 9, 35 17 L36 19.5 L12 19.5 Z" fill="#334155" stroke="#0f172a" strokeWidth="1.8" />
      <rect x="16" y="13.5" width="16" height="4" rx="1.5" fill="#38bdf8" opacity="0.85" />
      <polygon points="24,8 25.3,11 28.5,11 25.9,12.8 26.9,15.8 24,14 21.1,15.8 22.1,12.8 19.5,11 22.7,11" fill="#facc15" />
    </svg>
  );
}

const AVATAR_STORAGE_KEY = 'tkp_profile_avatar';

const PROFILE_AVATARS = [
  { id: 'default', label: 'Default', src: null },
  { id: 'pig', label: 'Swimmer', src: './assets/avatars/avatar-pig.webp' },
  { id: 'duck', label: 'Cool Duck', src: './assets/avatars/avatar-duck.webp' },
  { id: 'cat-cool', label: 'Boss Cat', src: './assets/avatars/avatar-cat-cool.webp' },
  { id: 'dog', label: 'Chill Pup', src: './assets/avatars/avatar-dog.webp' },
  { id: 'general-cat', label: 'General', src: './assets/avatars/avatar-general-cat.webp' },
  { id: 'capybara', label: 'Capybara', src: './assets/avatars/avatar-capybara.webp' },
  { id: 'hamster', label: 'Pilot', src: './assets/avatars/avatar-hamster.webp' },
];

function ProfileAvatar({ avatarId, alt = 'Commander Avatar' }) {
  const [broken, setBroken] = useState(false);
  const entry = PROFILE_AVATARS.find((a) => a.id === avatarId);
  useEffect(() => setBroken(false), [avatarId]);
  if (!entry || !entry.src || broken) {
    return <CommanderAvatarSvg />;
  }
  return (
    <img
      src={entry.src}
      alt={alt}
      draggable={false}
      onError={() => setBroken(true)}
      className="h-full w-full object-cover object-center"
    />
  );
}

const RANK_TIERS = [
  { title: 'RECRUIT', score: 0, clears: 0 },
  { title: 'SERGEANT', score: 400, clears: 2 },
  { title: 'CAPTAIN', score: 1500, clears: 6 },
  { title: 'MAJOR', score: 4000, clears: 12 },
  { title: 'GENERAL', score: 7500, clears: 18 },
  { title: 'MARSHAL', score: 12000, clears: 25 },
];

export default function Lobby({
  progress,
  playerName = 'Commander',
  onOpenStages,
  onOpenGarage,
  onOpenMissiles,
  onOpenSettings,
  onStartBattle,
  onPrefetch,
}) {
  const fxCanvasRef = useRef(null);
  const tankCanvasRef = useRef(null);
  const tankImgRef = useRef(null);
  const tankRecoilRef = useRef(null);
  const sceneShakeRef = useRef(null);
  const launchFxRef = useRef(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());

  useEffect(() => subscribeFullscreen(setIsFullscreen), []);
  const [avatarId, setAvatarId] = useState(() => {
    try {
      const saved = window.localStorage.getItem(AVATAR_STORAGE_KEY);
      return saved && PROFILE_AVATARS.some((a) => a.id === saved) ? saved : 'default';
    } catch {
      return 'default';
    }
  });

  const handleSelectAvatar = (id) => {
    soundManager.playClick();
    setAvatarId(id);
    try {
      window.localStorage.setItem(AVATAR_STORAGE_KEY, id);
    } catch {
      // Ignore storage errors
    }
    setShowAvatarPicker(false);
  };

  useEffect(() => {
    if (!showProfile) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (showAvatarPicker) setShowAvatarPicker(false);
        else setShowProfile(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showProfile, showAvatarPicker]);

  const selectedTankId = progress.selectedTank;
  const upgradeLevel = progress.tankUpgrades?.[selectedTankId] || 1;
  const tankInfo = getTankStats(selectedTankId, upgradeLevel);
  const equippedIds = progress.equippedMissiles || ['basic-small', 'basic-medium', 'basic-large'];
  const activeMissile = MISSILES.find((m) => m.id === equippedIds[0]) || MISSILES[0];

  const handleFireTank = useCallback(() => {
    soundManager.unlock();
    beastAudio.playMissileFire(activeMissile.id, tankInfo.tank.index, -0.12);
    launchFxRef.current?.fire({
      tankEl: tankImgRef.current || tankCanvasRef.current,
      recoilEl: tankRecoilRef.current,
      shakeEl: sceneShakeRef.current,
      tankIndex: tankInfo.tank.index,
      missileId: activeMissile.id,
      missileImage: activeMissile.image,
    });
  }, [activeMissile.id, activeMissile.image, tankInfo.tank.index]);
  const { stage, level } = getStageAndLevel(
    progress.selectedStage,
    progress.selectedLevel
  );

  const coins = Math.max(0, Math.floor(progress.coins || 0));
  const totalScore = Math.max(0, Math.floor(progress.totalScore || 0));
  const completedMap = progress.completedLevels || {};
  const clearedCount = Object.keys(completedMap).length;
  const totalLevels = ALL_LEVEL_IDS.length;
  const totalStars = Object.values(completedMap).reduce(
    (sum, entry) => sum + Math.max(2, Math.min(3, Number(entry?.stars || 3))),
    0
  );
  const maxStars = totalLevels * 3;
  const unlockedTanksCount = progress.unlockedTanks?.length || 1;
  const unlockedMissilesCount = progress.unlockedMissiles?.length || 3;

  let rankIndex = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    if (clearedCount >= RANK_TIERS[i].clears || totalScore >= RANK_TIERS[i].score) {
      rankIndex = i;
    }
  }
  const rankTitle = RANK_TIERS[rankIndex].title;
  const nextRank = RANK_TIERS[rankIndex + 1] || null;
  const rankProgressPct = nextRank
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            Math.max(
              ((totalScore - RANK_TIERS[rankIndex].score) / Math.max(1, nextRank.score - RANK_TIERS[rankIndex].score)) * 100,
              ((clearedCount - RANK_TIERS[rankIndex].clears) / Math.max(1, nextRank.clears - RANK_TIERS[rankIndex].clears)) * 100
            )
          )
        )
      )
    : 100;
  const stageStatus = getMainStageCompletion(progress.completedLevels);
  const hasNewTankAffordable = TANKS.some(
    (t) =>
      t.cost > 0 &&
      !progress.unlockedTanks?.includes(t.id) &&
      (!t.requiresAllFiveStages || stageStatus.allDone) &&
      coins >= t.cost
  );
  const canUpgradeCurrent =
    tankInfo.upgradeCost !== null && coins >= tankInfo.upgradeCost;

  // Subtle live Canvas overlay: warm hangar spotlight beams + cool door backlight + floating dust motes
  useEffect(() => {
    const canvas = fxCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animId = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (
        canvas.width !== Math.round(w * dpr) ||
        canvas.height !== Math.round(h * dpr)
      ) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const motes = Array.from({ length: 30 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 1 + Math.random() * 2.5,
      vx: (Math.random() - 0.5) * 0.3,
      vy: -0.15 - Math.random() * 0.25,
      alpha: 0.16 + Math.random() * 0.36,
    }));

    let tick = 0;

    const loop = () => {
      if (document.hidden) {
        animId = 0;
        return;
      }
      tick++;
      const w = window.innerWidth;
      const h = window.innerHeight;

      ctx.clearRect(0, 0, w, h);

      // Warm overhead hangar spotlight beams
      const pulse = 0.08 + Math.sin(tick * 0.025) * 0.025;
      const beam1 = ctx.createLinearGradient(w * 0.3, 0, w * 0.48, h * 0.88);
      beam1.addColorStop(0, `rgba(255, 224, 130, ${pulse + 0.07})`);
      beam1.addColorStop(1, 'rgba(255, 224, 130, 0)');

      ctx.fillStyle = beam1;
      ctx.beginPath();
      ctx.moveTo(w * 0.22, 0);
      ctx.lineTo(w * 0.38, 0);
      ctx.lineTo(w * 0.64, h * 0.92);
      ctx.lineTo(w * 0.24, h * 0.92);
      ctx.closePath();
      ctx.fill();

      // Secondary subtle floor glow right beneath the tank spot
      const floorPool = ctx.createRadialGradient(
        w * 0.44,
        h * 0.8,
        12,
        w * 0.44,
        h * 0.8,
        w * 0.24
      );
      floorPool.addColorStop(0, `rgba(254, 240, 138, ${0.12 + Math.sin(tick * 0.03) * 0.03})`);
      floorPool.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = floorPool;
      ctx.fillRect(0, 0, w, h);

      // Subtle cool backlight from the open hangar door on the right
      const doorGlow = ctx.createRadialGradient(
        w * 0.74,
        h * 0.46,
        10,
        w * 0.74,
        h * 0.46,
        w * 0.28
      );
      doorGlow.addColorStop(0, 'rgba(96, 165, 250, 0.16)');
      doorGlow.addColorStop(1, 'rgba(96, 165, 250, 0)');
      ctx.fillStyle = doorGlow;
      ctx.fillRect(0, 0, w, h);

      // Floating dust motes drifting inside the hangar light
      motes.forEach((m) => {
        m.x += m.vx;
        m.y += m.vy;
        if (m.y < -10) {
          m.y = h + 10;
          m.x = Math.random() * w;
        }
        if (m.x < -10) m.x = w + 10;
        if (m.x > w + 10) m.x = -10;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(254, 240, 138, ${m.alpha})`;
        ctx.fill();
      });

      animId = requestAnimationFrame(loop);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (animId) {
          cancelAnimationFrame(animId);
          animId = 0;
        }
      } else if (!animId) {
        animId = requestAnimationFrame(loop);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      animId = requestAnimationFrame(loop);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (animId) cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const tankSpriteSrc =
    tankInfo.tank.image ||
    (USE_CUSTOM_TANK_SPRITES ? `/assets/tanks/tank${tankInfo.tank.index}.webp` : null);

  // Open-air transparent animated tank on the hangar floor (no box/card!)
  useEffect(() => {
    if (tankSpriteSrc) return;
    const canvas = tankCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    const start = performance.now();

    const renderTank = (now) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const t = (now - start) / 1000;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w > 0 && h > 0) {
        if (
          canvas.width !== Math.round(w * dpr) ||
          canvas.height !== Math.round(h * dpr)
        ) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // Gentle exhaust puffs in the warm hangar light
        for (let i = 0; i < 3; i++) {
          const pt = (t * 0.8 + i * 0.33) % 1;
          ctx.fillStyle = `rgba(254, 249, 195, ${(1 - pt) * 0.38})`;
          ctx.beginPath();
          ctx.arc(
            w * 0.5 - Math.min(92, w * 0.24) - pt * 36,
            h * 0.72 - pt * 26,
            6 + pt * 12,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }

        const scale = Math.min(2.15, Math.max(1.25, h / 118));
        drawPlayerTank(ctx, {
          tankId: selectedTankId,
          x: w * 0.5,
          y: h * 0.89,
          angle: -0.012 + Math.sin(t * 1.4) * 0.008,
          wheelPhase: t * 0.3,
          turretAngle: -0.2 + Math.sin(t * 1.8) * 0.075,
          recoil: 0,
          time: t,
          scale,
          idleBounce: Math.abs(Math.sin(t * 6.8)) * 2.0,
          shieldGlow: 0,
          upgradeLevel,
        });
      }
      rafId = requestAnimationFrame(renderTank);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        rafId = requestAnimationFrame(renderTank);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(renderTank);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [tankSpriteSrc, selectedTankId, upgradeLevel]);

  return (
    <div
      ref={sceneShakeRef}
      className="relative h-dvh w-screen overflow-hidden bg-slate-950 select-none will-change-transform"
    >
      {/* Physical Canvas2D Missile Launch Layer (no full-screen flash overlays!) */}
      <CannonLaunchFX ref={launchFxRef} />
      {/* Military Hangar Background Image (with smooth dark hangar gradient fallback) */}
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: `url('/assets/lobby-hangar.webp'), linear-gradient(180deg, #1e1b2e 0%, #2d2638 45%, #1c1926 100%)`,
        }}
      />

      {/* Light vignette so thick black-bordered arcade UI pops cleanly */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/45" />

      {/* Subtle Live Animation Layer (Spotlight Beams + Door Backlight + Dust Motes) */}
      <canvas
        ref={fxCanvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* TOP BAR */}
      <header className="lobby-safe-top relative z-20 flex items-start justify-between gap-2">
        {/* Top-Left: Circular Default Profile Avatar + Score + Rank + Coins */}
        <div className="lobby-topbar-badges flex flex-wrap items-center gap-1.5 sm:gap-2.5 max-w-[66vw] sm:max-w-none">
          {/* User Profile Photo / Avatar (Click to open Commander Profile!) */}
          <button
            type="button"
            onClick={() => {
              soundManager.playClick();
              setShowAvatarPicker(false);
              setShowProfile(true);
            }}
            title="View Commander Profile"
            aria-label="Open Commander Profile"
            className="arcade-btn relative flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full border-[3px] border-amber-300 bg-gradient-to-b from-slate-700 via-slate-800 to-slate-950 shadow-[0_5px_16px_rgba(0,0,0,0.65)] ring-2 ring-black overflow-hidden shrink-0 cursor-pointer"
          >
            <ProfileAvatar avatarId={avatarId} alt={playerName} />
          </button>

          {/* Score Badge */}
          <div
            className="flex items-center border-2 border-black border-b-[4px] sm:border-b-[5px] bg-gradient-to-r from-orange-600 via-amber-500 to-orange-400 px-2.5 sm:px-4 py-1 sm:py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
            style={{ transform: 'skewX(-14deg)' }}
          >
            <div
              style={{ transform: 'skewX(14deg)' }}
              className="flex items-center gap-1.5 sm:gap-2"
            >
              <div className="flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded-full border-2 border-black bg-amber-300 text-slate-950 shrink-0">
                <Star className="h-3.5 w-3.5 sm:h-4 sm:w-4 fill-slate-950" />
              </div>
              <div className="leading-tight">
                <div className="text-[8px] sm:text-[10px] font-black tracking-wider text-slate-950 uppercase">
                  Score
                </div>
                <div className="font-display text-sm sm:text-lg tracking-wide text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.8)] tabular-nums">
                  {totalScore.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          {/* Rank Badge */}
          <div
            className="flex items-center border-2 border-black border-b-[4px] sm:border-b-[5px] bg-gradient-to-r from-sky-600 via-blue-500 to-cyan-400 px-2.5 sm:px-4 py-1 sm:py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
            style={{ transform: 'skewX(-14deg)' }}
          >
            <div
              style={{ transform: 'skewX(14deg)' }}
              className="flex items-center gap-1.5 sm:gap-2"
            >
              <div className="flex h-6 w-6 sm:h-8 sm:w-8 items-center justify-center rounded-full border-2 border-black bg-sky-200 text-slate-950 shrink-0">
                <Medal className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-slate-950" strokeWidth={2.5} />
              </div>
              <div className="leading-tight">
                <div className="text-[8px] sm:text-[10px] font-black tracking-wider text-slate-950 uppercase">
                  Rank
                </div>
                <div className="font-display text-xs sm:text-base tracking-wide text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.8)]">
                  {rankTitle}
                </div>
              </div>
            </div>
          </div>

          {/* Coins / Money Parallelogram Box */}
          <div
            className="flex items-center border-2 border-black border-b-[4px] sm:border-b-[5px] bg-gradient-to-b from-yellow-300 via-amber-400 to-yellow-500 px-2.5 sm:px-4 py-1 sm:py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
            style={{ transform: 'skewX(-14deg)' }}
          >
            <div
              style={{ transform: 'skewX(14deg)' }}
              className="flex items-center gap-1.5 sm:gap-2"
            >
              <GoldCoin size={28} spin className="shrink-0" />
              <div className="leading-tight">
                <div className="text-[8px] sm:text-[10px] font-black tracking-widest text-slate-950 uppercase">
                  Coins
                </div>
                <div className="font-display text-sm sm:text-lg tracking-wide text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.85)] tabular-nums">
                  {coins.toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Top-Right Fullscreen (mobile non-fullscreen only) + Settings Button */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!isFullscreen && (
            <button
              type="button"
              onClick={() => {
                soundManager.unlock();
                soundManager.playClick();
                enterLandscapeFullscreen();
              }}
              aria-label="Enter Fullscreen Landscape"
              title="Fullscreen Landscape"
              className="mobile-only-fs relative overflow-hidden border-2 border-black border-b-[5px] bg-gradient-to-b from-amber-300 to-orange-500 px-2.5 py-2 text-slate-950 shadow-[0_6px_15px_rgba(0,0,0,0.5)] transition hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer"
              style={{ transform: 'skewX(-14deg)' }}
            >
              <span className="flex items-center gap-1 font-display text-[11px]" style={{ transform: 'skewX(14deg)' }}>
                <Maximize2 className="h-4 w-4" strokeWidth={2.8} />
                <span className="hidden xs:inline">FULL</span>
              </span>
            </button>
          )}
          <button
            onClick={onOpenSettings}
            aria-label="Settings"
            className="lobby-settings-btn group relative overflow-hidden border-2 border-black border-b-[5px] bg-gradient-to-b from-slate-200 to-slate-400 px-3.5 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-black tracking-wider text-slate-950 uppercase shadow-[0_6px_15px_rgba(0,0,0,0.5)] transition hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer"
            style={{ transform: 'skewX(-14deg)' }}
          >
            <span
              className="relative z-10 flex items-center gap-1.5 font-display"
              style={{ transform: 'skewX(14deg)' }}
            >
              <Settings className="h-4 w-4" strokeWidth={2.6} />
              <span>Settings</span>
            </span>
            <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/45" />
          </button>
        </div>
      </header>

      {/* CENTER HERO TANK (Massive, Grounded, Open-Air with Live Action Animations!) */}
      <div className="lobby-hero-wrap pointer-events-none absolute inset-x-0 bottom-[6%] sm:bottom-[7%] lg:bottom-[6%] z-10 flex flex-col items-center justify-end pl-[12%] md:pl-[10%] lg:pl-0">
        <div
          onClick={handleFireTank}
          title="Tap to fire cannon!"
          className="pointer-events-auto relative flex flex-col items-center cursor-pointer"
        >
          {/* Pulsing floor spotlight pool tinted to selected tank */}
          <div
            className="lobby-floor-glow pointer-events-none absolute bottom-5 sm:bottom-6 left-1/2 -translate-x-1/2 h-14 sm:h-20 w-[86%] max-w-[540px] rounded-[50%] blur-2xl"
            style={{ backgroundColor: tankInfo.tank.palette.glow }}
          />

          {/* Heavy multi-layered realistic ground contact shadow */}
          <div className="pointer-events-none absolute bottom-6 sm:bottom-7 left-1/2 -translate-x-1/2 h-5 sm:h-7 w-[88%] max-w-[520px] rounded-[50%] bg-black/70 blur-md" />
          <div className="pointer-events-none absolute bottom-7 sm:bottom-8 left-1/2 -translate-x-1/2 h-3 w-[74%] max-w-[430px] rounded-[50%] bg-black/88 blur-[2px]" />

          {/* Physical spring-damper recoil wrapper driven directly by CannonLaunchFX */}
          <div
            ref={tankRecoilRef}
            className="relative z-10 flex items-end justify-center will-change-transform"
          >
            {/* Grounded lively mechanical engine chug (NO tiny floating!) */}
            <div className="animate-tank-engine-pulse relative flex items-end justify-center">
              {/* Continuous exhaust smoke puffs behind tank */}
              <div className="pointer-events-none absolute left-[7%] bottom-[34%] z-0">
                <span className="exhaust-puff absolute w-6 h-6 rounded-full bg-amber-100/55 blur-[2px]" />
                <span
                  className="exhaust-puff absolute w-5 h-5 rounded-full bg-white/45 blur-[2px]"
                  style={{ animationDelay: '0.38s' }}
                />
                <span
                  className="exhaust-puff absolute w-7 h-7 rounded-full bg-slate-200/40 blur-[3px]"
                  style={{ animationDelay: '0.76s' }}
                />
              </div>

              {tankSpriteSrc ? (
                <img
                  ref={tankImgRef}
                  src={tankSpriteSrc}
                  alt={tankInfo.tank.name}
                  className="lobby-hero-tank relative z-10 h-[50vh] sm:h-[60vh] lg:h-[68vh] max-h-[480px] w-auto max-w-[66vw] object-contain object-bottom drop-shadow-[0_18px_24px_rgba(0,0,0,0.82)]"
                />
              ) : (
                <canvas
                  ref={tankCanvasRef}
                  className="relative z-10 h-[220px] w-[420px] sm:h-[290px] sm:w-[540px] md:h-[360px] md:w-[660px] drop-shadow-[0_20px_24px_rgba(0,0,0,0.75)]"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* LEFT-SIDE MIDDLE PARALLELOGRAM BUTTONS */}
      <aside className="lobby-safe-left lobby-nav-stack absolute top-1/2 z-20 flex -translate-y-1/2 flex-col items-stretch gap-3.5 sm:gap-5">
        <button
          onClick={onOpenStages}
          onPointerEnter={() => onPrefetch?.('stages')}
          onPointerDown={() => onPrefetch?.('stages')}
          onFocus={() => onPrefetch?.('stages')}
          className="lobby-nav-btn group relative overflow-hidden border-2 border-black border-b-[5px] ring-2 ring-inset ring-sky-400 bg-slate-900 py-2.5 sm:py-3.5 text-center shadow-[0_8px_20px_rgba(0,0,0,0.65)] transition hover:translate-x-1 hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer"
          style={{ transform: 'skewX(-14deg)' }}
        >
          <span className="pointer-events-none absolute inset-0" style={{ transform: 'skewX(14deg)' }}>
            <img
              src="/assets/backgrounds/bg-military.webp"
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover object-[center_58%] scale-[1.28] transition-transform duration-300 group-hover:scale-[1.36]"
            />
          </span>
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/35 via-black/38 to-slate-950/62 ring-2 ring-inset ring-sky-400/90" />
          <span
            className="relative z-10 inline-flex flex-col items-center leading-tight"
            style={{ transform: 'skewX(14deg)' }}
          >
            <span className="font-display text-sm sm:text-base tracking-widest text-white uppercase drop-shadow-[0_2px_0_rgba(0,0,0,0.9)]">
              Stages
            </span>
            <span className="text-[10px] font-bold text-amber-100 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              {stage.theme.badge} {stage.shortName} • L{level.levelNumber}
            </span>
          </span>
          <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/30" />
        </button>

        <button
          onClick={onOpenGarage}
          onPointerEnter={() => onPrefetch?.('garage')}
          onPointerDown={() => onPrefetch?.('garage')}
          onFocus={() => onPrefetch?.('garage')}
          aria-label="Tankers — 5 Tanks • Upgrade"
          className="lobby-tankers-btn group relative flex items-center justify-center overflow-visible bg-transparent border-0 p-0 transition hover:translate-x-1 hover:brightness-110 active:translate-y-1 cursor-pointer"
        >
          <img
            src="/assets/lobby-tankers-btn.webp"
            alt="Tankers — 5 Tanks • Upgrade"
            draggable={false}
            className="lobby-tankers-img block w-full h-auto drop-shadow-[0_10px_22px_rgba(0,0,0,0.68)]"
          />
          {(hasNewTankAffordable || canUpgradeCurrent) && (
            <span
              className="absolute top-[16%] -right-2 z-30 rounded-full border-[2.5px] border-black bg-gradient-to-b from-yellow-200 to-amber-400 px-2.5 py-0.5 font-display text-[10px] sm:text-[11px] text-slate-950 shadow-lg animate-bounce"
              style={{ transform: 'skewX(-10deg)' }}
            >
              {hasNewTankAffordable ? 'NEW!' : 'UP!'}
            </span>
          )}
        </button>

        {/* Dashing MISSILES Loadout Button — Exact same shape, size, ring & centered layout as Stages! */}
        <button
          onClick={onOpenMissiles}
          onPointerEnter={() => onPrefetch?.('missiles')}
          onPointerDown={() => onPrefetch?.('missiles')}
          onFocus={() => onPrefetch?.('missiles')}
          className="lobby-nav-btn group relative overflow-hidden border-2 border-black border-b-[5px] ring-2 ring-inset ring-orange-400 bg-slate-900 py-2.5 sm:py-3.5 text-center shadow-[0_8px_20px_rgba(0,0,0,0.65)] transition hover:translate-x-1 hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer"
          style={{ transform: 'skewX(-14deg)' }}
        >
          <span className="pointer-events-none absolute inset-0" style={{ transform: 'skewX(14deg)' }}>
            <img
              src="/assets/vfx/cards/card-blaze.webp"
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover object-[center_46%] scale-[1.32] transition-transform duration-300 group-hover:scale-[1.42]"
            />
          </span>
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/35 via-black/38 to-slate-950/62 ring-2 ring-inset ring-orange-400/90" />
          <span
            className="relative z-10 inline-flex flex-col items-center leading-tight"
            style={{ transform: 'skewX(14deg)' }}
          >
            <span className="font-display text-sm sm:text-base tracking-widest text-white uppercase drop-shadow-[0_2px_0_rgba(0,0,0,0.9)]">
              Missiles
            </span>
            <span className="text-[10px] font-bold text-amber-100 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              {(progress.equippedMissiles || ['basic-small', 'basic-medium', 'basic-large']).length}/{MAX_EQUIPPED_MISSILES} Equipped
            </span>
          </span>
          <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/30" />
        </button>
      </aside>

      {/* BOTTOM-RIGHT HERO BATTLE PARALLELOGRAM BUTTON */}
      <button
        onClick={onStartBattle}
        onPointerEnter={() => onPrefetch?.('game')}
        onPointerDown={() => onPrefetch?.('game')}
        onFocus={() => onPrefetch?.('game')}
        className="lobby-safe-br lobby-battle-btn group absolute z-20 overflow-hidden border-2 border-black border-b-[6px] bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-600 py-3 sm:py-4 text-center shadow-[0_10px_28px_rgba(0,0,0,0.65)] transition hover:scale-105 hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer"
        style={{ transform: 'skewX(-14deg)' }}
      >
        <span
          className="relative z-10 inline-block font-display text-xl sm:text-3xl tracking-widest text-slate-950 uppercase"
          style={{ transform: 'skewX(14deg)' }}
        >
          Battle
        </span>
        <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/50" />
      </button>

      {/* COMMANDER PROFILE MODAL (Thick Black-Bordered Arcade UI Matching Lobby!) */}
      {showProfile && (
        <div
          onClick={() => {
            setShowAvatarPicker(false);
            setShowProfile(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 p-2 sm:p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Commander Profile"
            className="modal-pop relative w-full max-w-lg max-h-[92dvh] overflow-y-auto modal-scroll rounded-[26px] border-[4px] border-black border-b-[8px] bg-gradient-to-b from-slate-800 via-slate-900 to-slate-950 p-3.5 sm:p-5 shadow-[0_18px_48px_rgba(0,0,0,0.85)] ring-2 ring-amber-400/90"
          >
            {/* Header Bar */}
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div
                className="border-2 border-black border-b-[5px] bg-gradient-to-r from-orange-600 via-amber-500 to-yellow-400 px-4 py-1 shadow-[0_5px_14px_rgba(0,0,0,0.55)]"
                style={{ transform: 'skewX(-14deg)' }}
              >
                <span
                  className="inline-block font-display text-sm sm:text-base tracking-widest text-white uppercase drop-shadow-[0_2px_0_rgba(0,0,0,0.85)]"
                  style={{ transform: 'skewX(14deg)' }}
                >
                  Commander Profile
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  soundManager.playClick();
                  setShowAvatarPicker(false);
                  setShowProfile(false);
                }}
                aria-label="Close Profile"
                className="arcade-btn flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl border-[3px] border-black border-b-[5px] bg-gradient-to-b from-rose-500 to-red-700 text-white shadow-md cursor-pointer"
              >
                <X className="h-5 w-5" strokeWidth={3} />
              </button>
            </div>

            {/* Identity + Rank Progress Banner */}
            <div className="mb-3.5 flex items-center gap-3 rounded-2xl border-[3px] border-black border-b-[5px] bg-slate-950/75 p-3">
              <button
                type="button"
                onClick={() => {
                  soundManager.playClick();
                  setShowAvatarPicker((v) => !v);
                }}
                title="Click to change profile photo"
                aria-label="Change profile photo"
                className="group relative h-16 w-16 sm:h-20 sm:w-20 rounded-full border-[4px] border-amber-300 ring-2 ring-black shrink-0 shadow-[0_6px_16px_rgba(0,0,0,0.7)] transition hover:scale-105 hover:border-yellow-200 active:scale-95 cursor-pointer"
              >
                <span className="block h-full w-full overflow-hidden rounded-full bg-slate-900">
                  <ProfileAvatar avatarId={avatarId} alt={playerName} />
                </span>
                <span className="absolute -bottom-1 -right-1 flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full border-2 border-black bg-amber-400 text-slate-950 shadow-md transition group-hover:scale-110 group-hover:bg-yellow-300">
                  <Camera className="h-3.5 w-3.5" strokeWidth={2.6} />
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <h2 className="font-display text-lg sm:text-2xl text-white tracking-wide uppercase truncate drop-shadow-[0_2px_0_rgba(0,0,0,0.8)]">
                    {playerName}
                  </h2>
                  <span
                    className="inline-flex items-center gap-1 border-2 border-black border-b-[3px] bg-gradient-to-r from-sky-600 to-cyan-400 px-2.5 py-0.5 text-[10px] sm:text-xs font-display text-white uppercase shadow"
                    style={{ transform: 'skewX(-12deg)' }}
                  >
                    <span style={{ transform: 'skewX(12deg)' }} className="inline-flex items-center gap-1">
                      <Medal className="h-3.5 w-3.5 text-slate-950" strokeWidth={2.5} />
                      {rankTitle}
                    </span>
                  </span>
                </div>

                {/* Rank Progress Bar */}
                <div className="flex items-center justify-between text-[10px] font-bold text-slate-300 mb-1">
                  <span>{nextRank ? `Next Rank: ${nextRank.title}` : 'Max Rank Reached!'}</span>
                  <span className="font-display text-amber-300 tabular-nums">{rankProgressPct}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full border-2 border-black bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 via-amber-300 to-orange-500 transition-all duration-300"
                    style={{ width: `${rankProgressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* HD Circular Profile Photo Picker (shown when user clicks their profile picture!) */}
            {showAvatarPicker && (
              <div className="modal-pop mb-3.5 rounded-2xl border-[3px] border-black border-b-[5px] bg-slate-950/90 p-3 ring-2 ring-amber-400/70">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-[10px] sm:text-xs font-black uppercase tracking-widest text-amber-300">
                    Choose Profile Photo
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.playClick();
                      setShowAvatarPicker(false);
                    }}
                    className="text-[10px] font-bold uppercase tracking-wider text-slate-300 hover:text-white cursor-pointer"
                  >
                    Done
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2 sm:gap-3">
                  {PROFILE_AVATARS.map((av) => {
                    const active = avatarId === av.id;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => handleSelectAvatar(av.id)}
                        aria-label={`Choose ${av.label} avatar`}
                        aria-pressed={active}
                        className="group flex flex-col items-center gap-1 cursor-pointer"
                      >
                        <span
                          className={`relative block h-12 w-12 sm:h-16 sm:w-16 rounded-full border-[3px] p-0.5 transition duration-150 group-hover:scale-105 active:scale-95 ${
                            active
                              ? 'border-emerald-400 ring-2 ring-emerald-300/70 shadow-[0_0_16px_rgba(52,211,153,0.65)]'
                              : 'border-black bg-slate-800 group-hover:border-amber-300'
                          }`}
                        >
                          <span className="block h-full w-full overflow-hidden rounded-full bg-slate-900">
                            {av.src ? (
                              <img
                                src={av.src}
                                alt={av.label}
                                draggable={false}
                                className="h-full w-full object-cover object-center"
                              />
                            ) : (
                              <CommanderAvatarSvg />
                            )}
                          </span>
                          {active && (
                            <span className="tick-pop absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-black bg-emerald-400 text-slate-950 shadow">
                              <Check className="h-3 w-3" strokeWidth={3.6} />
                            </span>
                          )}
                        </span>
                        <span
                          className={`text-[9px] sm:text-[10px] font-bold leading-none truncate max-w-full ${
                            active ? 'text-emerald-300' : 'text-slate-300 group-hover:text-amber-200'
                          }`}
                        >
                          {av.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Core 2x2 Arcade Stats Grid */}
            <div className="mb-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-2xl border-[3px] border-black border-b-[5px] bg-gradient-to-b from-orange-500 to-amber-600 p-2 text-center shadow">
                <Star className="mx-auto h-4 w-4 text-slate-950 fill-slate-950 mb-0.5" />
                <div className="text-[9px] font-black uppercase tracking-wider text-slate-950">Score</div>
                <div className="font-display text-sm sm:text-base text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.8)] tabular-nums">
                  {totalScore.toLocaleString()}
                </div>
              </div>

              <div className="rounded-2xl border-[3px] border-black border-b-[5px] bg-gradient-to-b from-yellow-300 to-amber-500 p-2 text-center shadow">
                <GoldCoin size={22} className="mx-auto mb-0.5" />
                <div className="text-[9px] font-black uppercase tracking-wider text-slate-950">Coins</div>
                <div className="font-display text-sm sm:text-base text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.85)] tabular-nums">
                  {coins.toLocaleString()}
                </div>
              </div>

              <div className="rounded-2xl border-[3px] border-black border-b-[5px] bg-gradient-to-b from-sky-400 to-blue-600 p-2 text-center shadow">
                <Trophy className="mx-auto h-4 w-4 text-slate-950 mb-0.5" strokeWidth={2.6} />
                <div className="text-[9px] font-black uppercase tracking-wider text-slate-950">Cleared</div>
                <div className="font-display text-sm sm:text-base text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.8)] tabular-nums">
                  {clearedCount}/{totalLevels}
                </div>
              </div>

              <div className="rounded-2xl border-[3px] border-black border-b-[5px] bg-gradient-to-b from-emerald-400 to-green-600 p-2 text-center shadow">
                <Star className="mx-auto h-4 w-4 text-yellow-200 fill-yellow-200 mb-0.5 drop-shadow" strokeWidth={2.4} />
                <div className="text-[9px] font-black uppercase tracking-wider text-slate-950">Stars</div>
                <div className="font-display text-sm sm:text-base text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.8)] tabular-nums">
                  {totalStars}/{maxStars}
                </div>
              </div>
            </div>

            {/* Active Arsenal Row (Tankers + Missiles Colours!) */}
            <div className="mb-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="flex items-center gap-2.5 rounded-2xl border-[3px] border-black border-b-[5px] bg-gradient-to-r from-violet-700 to-purple-800 px-3 py-2 shadow">
                {tankSpriteSrc ? (
                  <img
                    src={tankSpriteSrc}
                    alt={tankInfo.tank.name}
                    className="h-10 w-14 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.75)] shrink-0"
                  />
                ) : (
                  <Shield className="h-8 w-8 text-purple-200 shrink-0" />
                )}
                <div className="min-w-0 leading-tight">
                  <div className="text-[9px] font-black uppercase tracking-wider text-purple-200">
                    Tankers • {unlockedTanksCount}/{TANKS.length}
                  </div>
                  <div className="font-display text-xs sm:text-sm text-white truncate">
                    {tankInfo.tank.name}
                  </div>
                  <div className="text-[10px] font-bold text-amber-300">
                    Tier {tankInfo.tank.index} • LV {upgradeLevel}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 rounded-2xl border-[3px] border-black border-b-[5px] bg-gradient-to-r from-orange-600 via-red-600 to-rose-700 px-3 py-2 shadow">
                <img
                  src={activeMissile.image}
                  alt={activeMissile.name}
                  className="h-10 w-12 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.75)] shrink-0"
                />
                <div className="min-w-0 leading-tight">
                  <div className="text-[9px] font-black uppercase tracking-wider text-amber-100">
                    Missiles • {unlockedMissilesCount}/{MISSILES.length}
                  </div>
                  <div className="font-display text-xs sm:text-sm text-white truncate">
                    {equippedIds.length}/{MAX_EQUIPPED_MISSILES} Equipped
                  </div>
                  <div className="text-[10px] font-bold text-yellow-200 inline-flex items-center gap-1">
                    <Crosshair className="h-3 w-3" />
                    Lead: {activeMissile.name}
                  </div>
                </div>
              </div>
            </div>

            {/* Stage Campaign Progress Bars */}
            <div className="rounded-2xl border-[3px] border-black border-b-[5px] bg-slate-950/75 p-2.5 sm:p-3">
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-300 mb-2">
                Campaign Progress
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {STAGES.map((st) => {
                  const totalLv = Math.max(1, st.levels.length);
                  const done = st.levels.filter((lv) => Boolean(completedMap[lv.id])).length;
                  const pct = Math.round((done / totalLv) * 100);
                  return (
                    <div
                      key={st.id}
                      className="rounded-xl border-2 border-black bg-slate-900/90 px-2 py-1.5"
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold leading-none mb-1">
                        <span className="truncate text-slate-100">
                          {st.theme.badge} {st.shortName.replace(' Ground', '').replace(' Mountain', '')}
                        </span>
                        <span className="font-display text-amber-300 tabular-nums shrink-0">
                          {done}/{totalLv}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full border border-black bg-slate-800">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: st.theme.accentColor }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
