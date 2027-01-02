import { useCallback, useEffect, useRef, useState } from 'react';
import BattleHealthHUD from './BattleHealthHUD';
import ShieldButton from './ShieldButton';

const ACTIVE_SHIELD_DURATION = 30; // Full 30s holographic dome protection
const ACTIVE_SHIELD_COOLDOWN = 60; // Long 60s reload before next activation
// Measured per-tanker cell multipliers so the inner hex dome completely covers all 5 tankers
const DOME_SIZE_MULT_BY_TANK = {
  'recruit-scout': 238,
  'forest-raider': 244,
  'ironclad-blaster': 248,
  'rocket-vanguard': 256,
  'supreme-juggernaut': 258,
};
import {
  Coins,
  Crosshair,
  Flame,
  Home,
  Lock,
  Music,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Skull,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
  ChevronRight,
} from 'lucide-react';
import {
  ENEMIES,
  INFANTRY_TYPES,
  MAX_INFANTRY_PROJ,
  MISSILES,
  MUZZLE_FLASH_SEC,
  PIXELS_PER_METER,
  TANKS,
  THEMES,
  buildInfantryWaves,
  getEnemyArchetype,
  getVehicleRig,
  getInfantryType,
  getLevelDamageScale,
  getNextStageLevel,
  getStageAndLevel,
  getTankStats,
} from '../../data/gameData';
import { soundManager } from '../../utils/soundManager';
import { beastAudio, triggerHapticBlast } from '../../audio/BeastAudio';
import {
  carveCircularHole,
  findCraterAtX,
  getCircularHoleDepthAt,
  getDeformedTerrainAngle,
  getDeformedTerrainHeight,
  getSegmentInfo,
  getTerrainAngle,
  getTerrainHeight,
  lerpAngle,
} from '../../utils/terrain';
import {
  CRATER_SPRITE_URLS,
  ELEMENTAL_CONFIG,
  FIXED_DT,
  applyElementalImpact,
  resetElementalWorld,
  resolveElementalType,
  updateElementalWorld,
} from '../../game/elementalSystem';
import {
  drawEnemyTank,
  drawPlayerTank,
  getEnemyMuzzleWorld,
  getEnemyPodWorld,
  getEnemyWheelRadius,
  getTankWheelRadius,
} from '../../utils/tankRenderer';
import { drawRiggedUnit } from '../../canvas/rigRenderer';

const PLAYER_GRAVITY_OFFSET = 0; // Keeps exact parity between trajectory preview and fired projectile
const CANONICAL_AIM_SPEED = 640; // Fixed speed/gravity across ALL missiles so dotted aim line never jumps!
const CANONICAL_AIM_GRAVITY = 640;
const MAX_PARTICLES = 140;
const MAX_GAS_CLOUDS = 30;
const MAX_DEBRIS = 28;
const MAX_CRATERS = 85;

// Pre-baked offscreen radial sprite stamp cache (eliminates hundreds of per-frame createRadialGradient calls!)
const _radialStampCache = new Map();
function getRadialStamp(color, midColor = null) {
  const key = midColor ? `${color}|${midColor}` : color;
  let c = _radialStampCache.get(key);
  if (c) return c;
  if (typeof document === 'undefined') return null;
  c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const sctx = c.getContext('2d');
  if (sctx) {
    const g = sctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, color);
    if (midColor) g.addColorStop(0.5, midColor);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    sctx.fillStyle = g;
    sctx.fillRect(0, 0, 64, 64);
  }
  if (_radialStampCache.size > 48) {
    const oldest = _radialStampCache.keys().next().value;
    _radialStampCache.delete(oldest);
  }
  _radialStampCache.set(key, c);
  return c;
}

// Borderless cartoon biome blast palettes matched directly to THEMES ground colors (zero rectangular decals!)
const BIOME_DAMAGE_PALETTES = {
  forest: {
    center: '#451a03',
    scorch: '#261004',
    rim: '#16a34a',
    rimBody: '#78350f',
    rimHighlight: '#86efac',
    outline: '#1f0d03',
    crack: '#1b0d04',
    root: '#5c2c0e',
    dust: ['#715c3a', '#5b6f37', '#451a03'],
    debris: ['#57534e', '#15803d', '#78350f'],
    crackStyle: 'soil',
  },
  desert: {
    center: '#78350f',
    scorch: '#451a03',
    rim: '#d97706',
    rimBody: '#b45309',
    rimHighlight: '#fde68a',
    outline: '#451a03',
    crack: '#451a03',
    dust: ['#fde68a', '#f59e0b', '#d97706'],
    debris: ['#b45309', '#d97706', '#78350f'],
    crackStyle: 'soil',
  },
  snow: {
    center: '#0c4a6e',
    scorch: '#1e3a5f',
    rim: '#7dd3fc',
    rimBody: '#bae6fd',
    rimHighlight: '#f8fafc',
    outline: '#0f2942',
    crack: '#0369a1',
    dust: ['#f8fafc', '#e0f2fe', '#bae6fd'],
    debris: ['#bae6fd', '#e0f2fe', '#7dd3fc'],
    crackStyle: 'ice',
  },
  military: {
    center: '#18181b',
    scorch: '#09090b',
    rim: '#57534e',
    rimBody: '#3f3f46',
    rimHighlight: '#a8a29e',
    outline: '#09090b',
    crack: '#09090b',
    sandbag: '#c2b280',
    dust: ['#57534e', '#3f3f46', '#78716c'],
    debris: ['#57534e', '#a8a29e', '#27272a'],
    crackStyle: 'asphalt',
  },
  city: {
    center: '#18181b',
    scorch: '#020617',
    rim: '#475569',
    rimBody: '#334155',
    rimHighlight: '#94a3b8',
    outline: '#020617',
    crack: '#020617',
    rebar: '#b45309',
    dust: ['#cbd5e1', '#94a3b8', '#475569'],
    debris: ['#334155', '#94a3b8', '#1e293b'],
    crackStyle: 'asphalt',
  },
};

function getCraterProfile(proj) {
  const t = proj.type || 'standard';
  if (t === 'nuke') return { radius: 155, depth: 92, kind: 'nuke', chunkCount: 0, dustCount: 0, lavaSeams: false, fadeAfter: 90 };
  if (t === 'heavy') return { radius: 70, depth: 26, kind: 'blaze', chunkCount: 12, dustCount: 15, lavaSeams: true, fadeAfter: 55 };
  if (t === 'basic-large') return { radius: 66, depth: 24, kind: 'heavy', chunkCount: 10, dustCount: 13, lavaSeams: true, fadeAfter: 55 };
  if (t === 'basic-medium') return { radius: 50, depth: 17, kind: 'standard', chunkCount: 8, dustCount: 9, lavaSeams: false, fadeAfter: 48 };
  if (t === 'basic-small') return { radius: 36, depth: 11, kind: 'standard', chunkCount: 5, dustCount: 6, lavaSeams: false, fadeAfter: 24 };
  if (t === 'multi') return { radius: 28, depth: 8, kind: 'volley', chunkCount: 4, dustCount: 5, lavaSeams: false, fadeAfter: 20 };
  if (t === 'ice' || proj.effectType === 'freeze') return { radius: 54, depth: 13, kind: 'frost', chunkCount: 8, dustCount: 10, lavaSeams: false, fadeAfter: 45 };
  if (t === 'electric' || proj.effectType === 'stun') return { radius: 48, depth: 11, kind: 'volt', chunkCount: 6, dustCount: 8, lavaSeams: false, fadeAfter: 44 };
  if (t === 'acid' || proj.effectType === 'poison') return { radius: 58, depth: 16, kind: 'acid', chunkCount: 6, dustCount: 8, lavaSeams: false, fadeAfter: 38 };
  if (t === 'boss') return { radius: 68, depth: 23, kind: 'boss', chunkCount: 10, dustCount: 12, lavaSeams: true, fadeAfter: 58 };
  return { radius: 40, depth: 13, kind: 'standard', chunkCount: 6, dustCount: 8, lavaSeams: false, fadeAfter: 42 };
}

function pushPooled(g, arr, cursorKey, cap, item) {
  let effCap = cap;
  if (g && g.isMobilePerf) {
    if (cursorKey === 'particleCursor' && cap > 76) effCap = 76;
    else if (cursorKey === 'gasCursor' && cap > 16) effCap = 16;
    else if (cursorKey === 'debrisCursor' && cap > 16) effCap = 16;
  }
  if (!g || arr.length < effCap) {
    arr.push(item);
    return;
  }
  const idx = (g[cursorKey] || 0) % effCap;
  arr[idx] = item;
  g[cursorKey] = (idx + 1) % effCap;
}

function getViewportTankScale(canvasHeight) {
  // Desktop landscape (>= 560px) renders at full ~1.5x bold scale; short mobile screens
  // (including when Chrome's top URL bar is open) stay bold & readable (>= 0.72x)!
  return Math.max(0.72, Math.min(1.0, (canvasHeight || 720) / 560));
}

function getMissileMuzzleWorld(player) {
  const s = player.scale || 1.48;
  const idx = player.tankIndex || 1;
  const hullOffset = -24;
  const turretPivotLocalX = 2 * s;
  const turretPivotLocalY = (hullOffset - 22) * s;
  const cos = Math.cos(player.angle);
  const sin = Math.sin(player.angle);
  const pivotX = player.x + turretPivotLocalX * cos - turretPivotLocalY * sin;
  const pivotY = player.y + turretPivotLocalX * sin + turretPivotLocalY * cos;
  const barrelLen = (52 + idx * 3.5 - (player.recoil || 0) * 0.45) * s;
  return {
    x: pivotX + Math.cos(player.turretAngle) * barrelLen,
    y: pivotY + Math.sin(player.turretAngle) * barrelLen,
    pivotX,
    pivotY,
  };
}

function mixHex(a, b, t) {
  const c1 = parseInt(a.slice(1), 16);
  const c2 = parseInt(b.slice(1), 16);
  const r = Math.round(((c1 >> 16) & 255) * (1 - t) + ((c2 >> 16) & 255) * t);
  const g = Math.round(((c1 >> 8) & 255) * (1 - t) + ((c2 >> 8) & 255) * t);
  const bl = Math.round((c1 & 255) * (1 - t) + (c2 & 255) * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

// Per-stage HUD skins matched 1:1 to the uploaded reference mockups + Stage 6 Final Crowned Fortress
const HUD_THEME_STYLES = {
  forest: {
    vars: {
      '--hud-bg': 'linear-gradient(180deg, rgba(61, 102, 71, 0.96) 0%, rgba(36, 66, 44, 0.97) 58%, rgba(20, 40, 27, 0.98) 100%)',
      '--hud-border': '#f59e0b',
      '--hud-rivet': '#facc15',
      '--hud-glow': 'rgba(74, 222, 128, 0.85)',
      '--hud-glow-soft': 'rgba(74, 222, 128, 0.28)',
      '--hud-radar-glow': 'rgba(74, 222, 128, 0.68)',
    },
    panelClass: '',
    pedalClass: 'hud-forest-pedal',
    pedalArrow: '#fef08a',
    accentText: 'text-lime-200',
    activeBorder: 'border-lime-300',
    pipColor: 'bg-lime-400',
    radarRing: 'border-amber-300',
    radarDot: 'bg-lime-400',
    dialRing: '#facc15',
    hpGrad: 'linear-gradient(90deg, #16a34a, #4ade80, #bef264)',
    shieldGrad: 'linear-gradient(90deg, #0284c7, #38bdf8, #bae6fd)',
    trackGrad: 'linear-gradient(90deg, #4ade80, #facc15, #a78bfa)',
    fireGrad: 'radial-gradient(circle at 38% 32%, #fef08a 0%, #fb923c 48%, #dc2626 100%)',
    fireBorder: 'border-amber-300',
    fuelGrad: 'linear-gradient(90deg, #4ade80, #facc15)',
    hasPurpleBrackets: true,
    sectorTag: 'FOREST SECTOR',
  },
  desert: {
    vars: {
      '--hud-bg': 'linear-gradient(180deg, rgba(138, 92, 48, 0.96) 0%, rgba(89, 56, 28, 0.97) 58%, rgba(50, 30, 14, 0.98) 100%)',
      '--hud-border': '#fde68a',
      '--hud-rivet': '#fbbf24',
      '--hud-glow': 'rgba(251, 191, 36, 0.88)',
      '--hud-glow-soft': 'rgba(251, 191, 36, 0.3)',
      '--hud-radar-glow': 'rgba(251, 191, 36, 0.62)',
    },
    panelClass: '',
    pedalClass: 'hud-desert-pedal',
    pedalArrow: '#fef3c7',
    accentText: 'text-amber-200',
    activeBorder: 'border-amber-200',
    pipColor: 'bg-amber-300',
    radarRing: 'border-amber-300',
    radarDot: 'bg-amber-200',
    dialRing: '#fde68a',
    hpGrad: 'linear-gradient(90deg, #d97706, #fbbf24, #fef08a)',
    shieldGrad: 'linear-gradient(90deg, #0891b2, #22d3ee, #cffafe)',
    trackGrad: 'linear-gradient(90deg, #fbbf24, #f59e0b, #ea580c)',
    fireGrad: 'radial-gradient(circle at 40% 35%, #fef9c3 0%, #fbbf24 38%, #ea580c 100%)',
    fireBorder: 'border-amber-200',
    fuelGrad: 'linear-gradient(90deg, #f59e0b, #fde68a)',
    shieldFirst: true,
    sectorTag: 'DESERT SIEGE',
  },
  snow: {
    vars: {
      '--hud-bg': 'linear-gradient(180deg, rgba(84, 114, 142, 0.95) 0%, rgba(44, 66, 88, 0.97) 58%, rgba(22, 34, 48, 0.98) 100%)',
      '--hud-border': '#bae6fd',
      '--hud-rivet': '#f0f9ff',
      '--hud-glow': 'rgba(125, 211, 252, 0.92)',
      '--hud-glow-soft': 'rgba(56, 189, 248, 0.34)',
      '--hud-radar-glow': 'rgba(125, 211, 252, 0.72)',
    },
    panelClass: '',
    pedalClass: 'hud-snow-pedal',
    pedalArrow: '#7dd3fc',
    accentText: 'text-sky-100',
    activeBorder: 'border-sky-200',
    pipColor: 'bg-sky-300',
    radarRing: 'border-sky-200',
    radarDot: 'bg-sky-300',
    dialRing: '#bae6fd',
    hpGrad: 'linear-gradient(90deg, #16a34a, #4ade80, #86efac)',
    shieldGrad: 'linear-gradient(90deg, #0284c7, #38bdf8, #e0f2fe)',
    trackGrad: 'linear-gradient(90deg, #7dd3fc, #bae6fd, #f8fafc)',
    fireGrad: 'radial-gradient(circle at 40% 35%, #fef08a 0%, #fb923c 50%, #c2410c 100%)',
    fireBorder: 'border-sky-200',
    fuelGrad: 'linear-gradient(90deg, #38bdf8, #e0f2fe)',
    hasSnowCap: true,
    sectorTag: 'FROST RIDGE',
  },
  military: {
    vars: {
      '--hud-bg': 'linear-gradient(180deg, rgba(64, 72, 76, 0.96) 0%, rgba(36, 41, 46, 0.97) 58%, rgba(18, 22, 26, 0.98) 100%)',
      '--hud-border': '#94a3b8',
      '--hud-rivet': '#e2e8f0',
      '--hud-glow': 'rgba(251, 146, 60, 0.88)',
      '--hud-glow-soft': 'rgba(249, 115, 22, 0.3)',
      '--hud-radar-glow': 'rgba(245, 158, 11, 0.65)',
    },
    panelClass: '',
    pedalClass: 'pedal-plate',
    pedalArrow: '#f8fafc',
    accentText: 'text-amber-300',
    activeBorder: 'border-amber-400',
    pipColor: 'bg-amber-400',
    radarRing: 'border-amber-400/80',
    radarDot: 'bg-amber-400',
    dialRing: '#f97316',
    hpGrad: 'linear-gradient(90deg, #16a34a, #4ade80, #86efac)',
    shieldGrad: 'linear-gradient(90deg, #0284c7, #38bdf8, #bae6fd)',
    trackGrad: 'linear-gradient(90deg, #4ade80, #fbbf24, #ef4444)',
    fireGrad: 'radial-gradient(circle at 40% 35%, #fef08a 0%, #f97316 48%, #b91c1c 100%)',
    fireBorder: 'border-amber-200',
    fuelGrad: 'linear-gradient(90deg, #10b981, #facc15, #f97316)',
    sectorTag: 'MILITARY SECTOR',
  },
  city: {
    vars: {
      '--hud-bg': 'linear-gradient(180deg, rgba(40, 26, 72, 0.95) 0%, rgba(22, 14, 44, 0.97) 58%, rgba(11, 7, 24, 0.98) 100%)',
      '--hud-border': '#22d3ee',
      '--hud-rivet': '#e879f9',
      '--hud-glow': 'rgba(34, 211, 238, 0.92)',
      '--hud-glow-soft': 'rgba(232, 121, 249, 0.34)',
      '--hud-radar-glow': 'rgba(232, 121, 249, 0.72)',
    },
    panelClass: 'hud-city-neon',
    pedalClass: 'hud-city-pedal',
    pedalArrow: '#22d3ee',
    accentText: 'text-cyan-300',
    activeBorder: 'border-cyan-300',
    pipColor: 'bg-fuchsia-400',
    radarRing: 'border-cyan-300',
    radarDot: 'bg-fuchsia-400',
    dialRing: '#e879f9',
    hpGrad: 'linear-gradient(90deg, #06b6d4, #22d3ee, #a5f3fc)',
    shieldGrad: 'linear-gradient(90deg, #c026d3, #e879f9, #f5d0fe)',
    trackGrad: 'linear-gradient(90deg, #22d3ee, #a855f7, #f43f5e)',
    fireGrad: 'radial-gradient(circle at 40% 35%, #e0f2fe 0%, #e879f9 44%, #7e22ce 100%)',
    fireBorder: 'border-cyan-300',
    fuelGrad: 'linear-gradient(90deg, #22d3ee, #e879f9)',
    sectorTag: 'NEON CITY RUINS',
  },
  final: {
    vars: {
      '--hud-bg': 'linear-gradient(180deg, rgba(46, 20, 28, 0.96) 0%, rgba(26, 14, 22, 0.97) 58%, rgba(12, 9, 14, 0.99) 100%)',
      '--hud-border': '#fbbf24',
      '--hud-rivet': '#fde047',
      '--hud-glow': 'rgba(251, 191, 36, 0.92)',
      '--hud-glow-soft': 'rgba(239, 68, 68, 0.34)',
      '--hud-radar-glow': 'rgba(251, 146, 60, 0.72)',
    },
    panelClass: 'hud-final-crown',
    pedalClass: 'hud-final-pedal',
    pedalArrow: '#fde047',
    accentText: 'text-amber-300',
    activeBorder: 'border-yellow-300',
    pipColor: 'bg-yellow-300',
    radarRing: 'border-yellow-300',
    radarDot: 'bg-rose-400',
    dialRing: '#fbbf24',
    hpGrad: 'linear-gradient(90deg, #16a34a, #4ade80, #facc15)',
    shieldGrad: 'linear-gradient(90deg, #06b6d4, #38bdf8, #e0f2fe)',
    trackGrad: 'linear-gradient(90deg, #22c55e 0%, #f59e0b 25%, #38bdf8 50%, #94a3b8 75%, #e879f9 90%, #ef4444 100%)',
    fireGrad: 'radial-gradient(circle at 40% 35%, #fef9c3 0%, #f97316 42%, #991b1b 100%)',
    fireBorder: 'border-yellow-300',
    fuelGrad: 'linear-gradient(90deg, #fbbf24, #f97316, #ef4444)',
    isFinalGauge: true,
    sectorTag: 'FINAL FORTRESS',
  },
};

function HudRivets({ theme }) {
  return (
    <>
      <span className="hud-rivet top-1 left-1" />
      <span className="hud-rivet top-1 right-1" />
      <span className="hud-rivet bottom-1 left-1" />
      <span className="hud-rivet bottom-1 right-1" />
      {theme?.hasPurpleBrackets && (
        <>
          <span className="pointer-events-none absolute -top-0.5 -left-0.5 w-3 h-2 rounded-tl-lg border-t-[3px] border-l-[3px] border-violet-400 z-20" />
          <span className="pointer-events-none absolute -top-0.5 -right-0.5 w-3 h-2 rounded-tr-lg border-t-[3px] border-r-[3px] border-violet-400 z-20" />
          <span className="pointer-events-none absolute -bottom-0.5 -left-0.5 w-3 h-2 rounded-bl-lg border-b-[3px] border-l-[3px] border-violet-400 z-20" />
          <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 w-3 h-2 rounded-br-lg border-b-[3px] border-r-[3px] border-violet-400 z-20" />
        </>
      )}
      {theme?.hasSnowCap && (
        <svg viewBox="0 0 120 14" preserveAspectRatio="none" className="pointer-events-none absolute -top-[5px] left-1 right-1 h-3 w-[calc(100%-8px)] z-20">
          <path d="M0 7 Q10 0 22 5 Q36 0 50 5 Q64 0 78 6 Q92 0 106 5 Q115 2 120 6 L120 8 Q112 13 108 7 Q98 11 94 7 Q82 14 78 8 Q62 12 58 7 Q42 13 38 7 Q22 12 16 7 Q6 11 0 7 Z" fill="#f0f9ff" stroke="#bae6fd" strokeWidth="0.9" />
        </svg>
      )}
    </>
  );
}

export default function GameCanvas({
  progress,
  stageId,
  levelNumber,
  onWinLevel,
  onExitLobby,
  onPlayNextLevel,
  onToggleMusic,
  onToggleSfx,
}) {
  const canvasRef = useRef(null);
  const joystickRef = useRef(null);

  const { stage, level } = getStageAndLevel(stageId, levelNumber);
  const upgradeLevel = progress.tankUpgrades?.[progress.selectedTank] || 1;
  const tankStats = getTankStats(progress.selectedTank, upgradeLevel);
  const nextInfo = getNextStageLevel(stageId, levelNumber);

  // Cache missile sprite images, enemy projectile sprites, infantry sprites + white flash masks, explosion sprite & painted biome backgrounds
  const missileSpritesRef = useRef({});
  const infantrySpritesRef = useRef({});
  const infantryFlashCacheRef = useRef({});
  const bgSpritesRef = useRef({});
  const craterSpritesRef = useRef({});
  const explosionSpriteRef = useRef(null);
  const shieldDomeRef = useRef(null);
  const [activeDomeUi, setActiveDomeUi] = useState({ activeLeft: 0, cooldownLeft: 0 });
  useEffect(() => {
    const map = {};
    const loadImg = (key, src, target = map) => {
      if (!src || target[key]) return;
      const img = new Image();
      img.onerror = () => {};
      img.src = src;
      target[key] = img;
    };
    MISSILES.forEach((m) => {
      loadImg(m.id, m.image);
      if (m.image) loadImg(m.image, m.image);
    });
    ENEMIES.forEach((en) => {
      if (en.projectile?.sprite) {
        loadImg(en.projectile.id, en.projectile.sprite);
        loadImg(en.projectile.sprite, en.projectile.sprite);
      }
    });
    [
      '/assets/vfx/missile-standard.webp',
      '/assets/vfx/missile-heavy.webp',
      '/assets/vfx/missile-multi.webp',
      '/assets/vfx/missile-acid.webp',
      '/assets/vfx/missile-ice.webp',
      '/assets/vfx/missile-electric.webp',
      '/assets/vfx/missile-nuke.webp',
    ].forEach((src) => loadImg(src, src));
    missileSpritesRef.current = map;

    const infMap = {};
    INFANTRY_TYPES.forEach((u) => loadImg(u.id, u.sheet || u.sprite, infMap));
    infantrySpritesRef.current = infMap;

    const bgMap = {};
    Object.values(THEMES).forEach((th) => {
      if (th.battleBg) loadImg(th.id, th.battleBg, bgMap);
    });
    bgSpritesRef.current = bgMap;

    const crMap = {};
    Object.entries(CRATER_SPRITE_URLS).forEach(([k, url]) => loadImg(k, url, crMap));
    craterSpritesRef.current = crMap;

    const exp = new Image();
    exp.src = '/assets/vfx/explosion-fire.webp';
    explosionSpriteRef.current = exp;

    const dome = new Image();
    dome.src = '/assets/vfx/shield-dome-sheet.webp';
    shieldDomeRef.current = dome;
  }, []);

  // Read equipped missile loadout (up to 3) synced directly from tkp_equipped_missiles_v2!
  const equippedIds = (progress.equippedMissiles || ['basic-small', 'basic-medium', 'basic-large']).slice(0, 3);
  const equippedMissiles = equippedIds
    .map((id) => MISSILES.find((m) => m.id === id))
    .filter(Boolean);
  if (equippedMissiles.length === 0) equippedMissiles.push(MISSILES[0]);

  // React UI state (updated smoothly at low frequency from game loop!)
  const [selectedMissileId, setSelectedMissileId] = useState(
    () => equippedMissiles[0].id
  );

  // Keep active selection locked to the 3 missiles currently equipped in Lobby -> Missiles!
  const equippedKey = equippedIds.join(',');
  useEffect(() => {
    if (!equippedIds.includes(selectedMissileId) && equippedMissiles[0]) {
      setSelectedMissileId(equippedMissiles[0].id);
    }
  }, [equippedKey, selectedMissileId]);
  const [cooldownsUi, setCooldownsUi] = useState({});
  const [hud, setHud] = useState({
    hp: tankStats.maxHealth,
    maxHp: tankStats.maxHealth,
    critical: false,
    score: 0,
    credits: Math.floor(progress.coins || 0),
    waveLabel: '1/3',
    enemiesLeft: level.enemyCount,
    enemiesHp: level.enemyCount * level.enemyHp,
    enemiesMaxHp: Math.max(1, level.enemyCount * level.enemyHp),
    bossActive: false,
    bossName: level.bossName,
    bossTagline: level.bossStyle?.tagline || 'Stage Boss',
    bossHp: level.bossHp,
    bossMaxHp: level.bossHp,
    isMonsterBoss: Boolean(level.hasMonsterTank),
    shieldReady: tankStats.shieldCapacity > 0,
    shieldVal: tankStats.shieldCapacity,
    shieldMax: tankStats.shieldCapacity,
    shieldPct: tankStats.shieldCapacity > 0 ? 100 : 0,
    fuelPct: 48,
    aimDeg: 26,
    aimPower: 82,
    themeId: stage.isFinal ? 'forest' : stage.theme.id,
    zoneName: stage.isFinal ? 'Forest' : stage.shortName,
    distanceM: 0,
    totalMeters: level.meters || Math.round(level.length / PIXELS_PER_METER),
    progressPct: 0,
    bossBanner: false,
  });
  const [phase, setPhase] = useState('playing'); // 'playing' | 'paused' | 'victory' | 'defeat'
  const [showHudSettings, setShowHudSettings] = useState(false);
  const [resultData, setResultData] = useState(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0, active: false });
  const victoryTimerRef = useRef(null);
  const defeatTimerRef = useRef(null);
  const autoLobbyTimerRef = useRef(null);
  const starTimersRef = useRef([]);

  const clearCelebrationTimers = useCallback(() => {
    if (victoryTimerRef.current) {
      clearTimeout(victoryTimerRef.current);
      victoryTimerRef.current = null;
    }
    if (defeatTimerRef.current) {
      clearTimeout(defeatTimerRef.current);
      defeatTimerRef.current = null;
    }
    if (autoLobbyTimerRef.current) {
      clearTimeout(autoLobbyTimerRef.current);
      autoLobbyTimerRef.current = null;
    }
    starTimersRef.current.forEach((id) => clearTimeout(id));
    starTimersRef.current = [];
  }, []);

  useEffect(() => () => {
    clearCelebrationTimers();
    if (gameRef.current) resetElementalWorld(gameRef.current);
  }, [clearCelebrationTimers]);

  // Live coins ref avoids recreating simulation loop when coins change
  const progressCoinsRef = useRef(progress.coins || 0);
  progressCoinsRef.current = progress.coins || 0;

  // Refs for synchronous game loop access
  const phaseRef = useRef('playing');
  phaseRef.current = phase;
  const selectedMissileRef = useRef('standard');
  selectedMissileRef.current = selectedMissileId;
  const inputRef = useRef({
    left: false,
    right: false,
    aimUp: false,
    aimDown: false,
    fireQueued: false,
  });
  const aimRef = useRef({
    angle: -0.46, // Friendly upward arc pointing right
    power: 0.82,
    active: false,
  });
  const movePointersRef = useRef({
    left: new Set(),
    right: new Set(),
  });
  const touchAimRef = useRef({
    rightId: null,
    rightX: 0,
    rightY: 0,
    rightActiveAt: 0,
    leftId: null,
    leftX: 0,
    leftY: 0,
    leftStartY: 0,
    leftStartAngle: -0.46,
    leftActiveAt: 0,
  });
  const gameRef = useRef(null);

  // Initialize / reset full long side-scrolling battle world with discovery spawning
  const initWorld = useCallback(() => {
    clearCelebrationTimers();
    const levelLength = level.length;
    const totalMeters = level.meters || Math.round(levelLength / PIXELS_PER_METER);
    const seed = stage.stageIndex * 3 + level.levelNumber;

    // Create discovery-triggered enemy tanks spaced across the zig-zag world!
    // Respects strict 22-tanker stage budget (Levels 1–5) & Cross-Stage Speed Gate:
    //   Within a stage tuned for Tier S, enemySpeed <= recommendedPlayerSpeed * 0.96,
    //   and enemySpeed > Tier (S-1) playerBaseSpeed (so under-tiered tanks actually get outpaced!).
    const enemies = [];
    const levelDamageScale = level.levelDamageScale || getLevelDamageScale(stage.id, level.levelNumber);
    // Enemy-to-player parity: skipping Garage upgrades feels noticeably heavier by L3–L5!
    const enemyDmgScale = 1 + (levelDamageScale - 1) * 0.45;
    const maxFairStageSpeed = (level.recommendedPlayerSpeed || tankStats.moveSpeed) * 0.96;

    const buildEnemyEntity = (id, ex, spec, isBossFlag, indexSeed, bossStyleOverride = null) => {
      const arch = getEnemyArchetype(spec?.archetypeId || spec || 'scout');
      const isElite = Boolean(spec?.elite);
      const isMonster = Boolean(arch.stationary);
      const isMegaBoss = Boolean(arch.isMegaBoss);
      const baseScale = isMonster || isMegaBoss
        ? (arch.baseScale || 1.52)
        : (arch.baseScale || 1.48) * (isElite ? 1.08 : 1.0);
      const scale = baseScale;
      const baseHp = isBossFlag ? level.bossHp : level.enemyHp;
      const computedHp = isMonster || isMegaBoss
        ? (level.bossHp || tankStats.maxHealth * 6)
        : stage.isFinal
        ? Math.round(level.enemyHp * (1 + (indexSeed / 25) * 0.45)) // Very light HP scaling across all 25 previous bosses in Final!
        : Math.round(baseHp * (arch.hpMult || 1.0) * (isElite ? 1.25 : 1.0));
      const rawSpeed = level.enemySpeed * (arch.speedScale || 1.0) * (isElite ? 1.04 : 1.0);
      const isArenaEndBoss = isBossFlag && (!stage.isFinal || isMonster || isMegaBoss);
      // Player ALWAYS holds top movement speed over regular enemy tankers (~66% cap);
      // only each level's end boss matches the player's tanker speed (~94%) and combat power!
      const regularSpeedCap = Math.max(90, Math.round(Math.min(tankStats.moveSpeed * 0.66, maxFairStageSpeed * 0.72)));
      const computedSpeed = isMonster
        ? 0
        : isArenaEndBoss
        ? Math.round(tankStats.moveSpeed * 0.94)
        : Math.round(Math.min(regularSpeedCap, rawSpeed * 0.72));
      const baseHitDmg = arch.projectile?.damage || (isMonster || isMegaBoss ? 3 : isBossFlag ? 8 : 5);
      const bossPowerMatchDmg = Math.max(baseHitDmg, Math.round(tankStats.maxHealth * (stage.isFinal ? 0.055 : 0.085)));
      const finalHitDamage = isMonster || isMegaBoss
        ? Math.max(4, Math.round(tankStats.maxHealth * 0.055))
        : isArenaEndBoss
        ? bossPowerMatchDmg
        : stage.isFinal
        ? (indexSeed % 2 === 0 ? 1 : 2)
        : Math.max(2, Math.round(baseHitDmg * (isElite ? 1.12 : 1.0) * Math.min(1.35, enemyDmgScale) * 0.78));

      return {
        id,
        name: `${isElite && !isMonster && !isMegaBoss ? 'Elite ' : ''}${arch.name}`,
        archetypeId: arch.id,
        isElite,
        x: ex,
        homeX: ex,
        triggerX: isBossFlag && !stage.isFinal
          ? Math.max(400, ex - 650)
          : ex - 760,
        y: getTerrainHeight(ex, stage.id, levelLength, seed),
        vx: 0,
        knockbackVx: 0,
        angle: isMonster ? 0 : getTerrainAngle(ex, stage.id, levelLength, seed),
        tiltAngle: 0,
        tiltVel: 0,
        suspCompress: 0,
        suspVel: 0,
        turretLagAngle: 0,
        turretLagVel: 0,
        poisonWobbleTimer: 0,
        wheelPhase: 0,
        wheelRotation: 0,
        rollerPhase: 0,
        barrelRecoils: isMegaBoss ? [0, 0, 0, 0] : null,
        barrelNextIdx: 0,
        barrelCooldown: 0.45,
        podVolleyTimer: 2.0,
        missileQueue: [],
        podFlashes: [],
        trackOffset: 0,
        wheelAngle: 0,
        turretAngle: Math.PI + (isMonster || isMegaBoss ? 0.48 : 0.35),
        recoil: 0,
        recoilOffset: 0,
        recoilPitch: 0,
        muzzleFlashTimer: 0,
        muzzleFlashAngle: Math.PI + (isMonster || isMegaBoss ? 0.48 : 0.35),
        muzzleFlashes: [],
        fireAnimTimer: 0,
        hp: computedHp,
        maxHp: computedHp,
        hitsReceived: 0,
        speed: computedSpeed,
        fireIntervalMult: isArenaEndBoss
          ? (arch.fireIntervalMult || 1.0) * (isElite ? 0.92 : 0.98)
          : (arch.fireIntervalMult || 1.0) * (isElite ? 1.1 : 1.22),
        preferredDist: arch.preferredDist || (isBossFlag ? 420 : 320),
        fireTimer: (isBossFlag ? 1.7 : 1.05 + (indexSeed % 3) * 0.45),
        warningTimer: 0,
        warningDuration: arch.warningDuration || (isMonster ? 1.05 : isBossFlag ? 0.95 : 0.86),
        warningTarget: null,
        isBoss: isBossFlag,
        isMonster,
        isMegaBoss,
        aiState: isBossFlag ? 'WAITING' : 'ENGAGED',
        bossPhase: 1,
        bossSkill: null,
        bossSkillStage: 'idle',
        bossSkillTimer: 0,
        bossSkillCooldown: 3.2,
        bossSkillLabel: '',
        bossSkillIdx: 0,
        bossBlitzHitDone: false,
        bossStyle: bossStyleOverride || (isBossFlag
          ? {
              ...(level.bossStyle || {}),
              palette: arch.palette,
              crest: arch.crest,
              tagline: `${isElite ? 'Elite ' : ''}${arch.attackLabel}`,
            }
          : null),
        shotCount: 0,
        variant: indexSeed % 3,
        hitFlash: 0,
        hitFlashTimer: 0,
        alive: true,
        active: false,
        entered: false,
        spawnedFromEdge: false,
        baseScale,
        scale,
        hitDamage: finalHitDamage,
      };
    };

    if (stage.isFinal) {
      // Single 10,000m Final Combined Level: ALL 25 previous stage bosses across the 5-biome route!
      const gauntletRoster = level.enemyRoster || [];
      const usableStart = 1150;
      const usableEnd = Math.max(usableStart + 1200, levelLength - 860);
      gauntletRoster.forEach((spec, i) => {
        const frac = gauntletRoster.length <= 1 ? 0.5 : i / (gauntletRoster.length - 1);
        const ex = usableStart + frac * (usableEnd - usableStart);
        const arch = getEnemyArchetype(spec.archetypeId);
        const bossEnt = buildEnemyEntity(`gauntlet-boss-${i}`, ex, spec, true, i, {
          ...level.bossStyle,
          scale: 1.0,
          palette: arch.palette,
          crest: arch.crest,
          tagline: arch.attackLabel,
        });
        bossEnt.aiState = 'ENGAGED'; // Roaming gauntlet bosses engage immediately when player reaches their triggerX!
        bossEnt.triggerX = Math.max(400, ex - 760);
        enemies.push(bossEnt);
      });
    } else {
      // Stages 1–5: exact roster slot list (2, 3, 4, 4, 4 regular enemies + 1 mini-boss = 3, 4, 5, 5, 5 -> 22!)
      const roster = level.enemyRoster || Array.from({ length: level.enemyCount }, (_, i) => ({
        archetypeId: ['scout', 'venom', 'scorpion'][i % 3],
        elite: Boolean(level.eliteEnemies),
      }));
      const usableStart = 980;
      const usableEnd = Math.max(usableStart + 900, levelLength - ((stage.id === 'forest' || stage.id === 'desert' || stage.id === 'snow' || stage.id === 'military' || stage.id === 'city') ? 680 : 1450));
      roster.forEach((spec, i) => {
        const frac = roster.length === 1 ? 0.5 : i / (roster.length - 1);
        const ex = Math.min(
          usableEnd,
          Math.max(usableStart, usableStart + frac * (usableEnd - usableStart) + Math.sin(i * 1.9) * 110)
        );
        enemies.push(buildEnemyEntity(`enemy-${i}`, ex, spec, false, i));
      });
    }

    // End-of-route Final Boss (ALL stages) OR Stationary Triple-Cannon Final Monster Fortress (Stage 6)
    // Spawns waiting at bossHomeX = levelLength - 120 in the end arena until the hero arrives!
    const isMonster = Boolean(level.hasMonsterTank);
    const bossHomeX = levelLength - 210; // Leaves natural retreat/weave room so the boss never pins against the wall!
    const bossSpec = {
      archetypeId: level.bossArchetypeId || (isMonster ? 'monster-final' : 'inferno-boss'),
      elite: Boolean(level.bossElite),
    };
    const boss = buildEnemyEntity(
      isMonster ? 'monster-tank' : 'boss',
      bossHomeX,
      bossSpec,
      true,
      0,
      level.bossStyle
    );
    boss.active = true; // Rendered visibly idling at the end arena during WAITING
    boss.entered = false;
    boss.aiState = 'WAITING';
    boss.homeX = bossHomeX;
    boss.engageDist = 650;
    boss.idleExhaustTimer = 0.6;
    const endBossMaxHp = boss.maxHp;

    // Sparse grounded foreground props so painted landmark backgrounds shine clearly without clutter!
    const props = [];
    const propStep = levelLength > 35000 ? 480 : 390;
    for (let px = 140; px < levelLength + 400; px += propStep) {
      const seg = getSegmentInfo(px, stage.id, levelLength);
      props.push({
        x: px + ((Math.sin(px * 0.13 + seed) + 1) * 32),
        themeId: seg.themeId,
        kind: 2 + (Math.floor(Math.abs(Math.sin(px * 0.07 + seed)) * 3) % 3), // low-profile fortifications (2..4)
        scale: 0.72 + Math.abs(Math.cos(px * 0.05)) * 0.3,
      });
    }

    const clouds = Array.from({ length: 12 }, (_, i) => ({
      x: (i / 12) * 1.4,
      y: 0.08 + (i % 4) * 0.065,
      scale: 0.7 + (i % 3) * 0.35,
      speed: 0.008 + (i % 3) * 0.004,
    }));

    const weather = Array.from({ length: 42 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      size: 2 + (i % 4),
      speedY: 0.08 + Math.random() * 0.12,
      drift: (Math.random() - 0.5) * 0.06,
    }));

    gameRef.current = {
      levelLength,
      totalMeters,
      levelDamageScale,
      seed,
      time: 0,
      cameraX: 0,
      arenaLocked: false,
      arenaCamX: 0,
      shake: 0,
      score: 0,
      bonusCoins: 0,
      player: {
        x: stage.isFinal ? 470 : 190,
        y: getTerrainHeight(stage.isFinal ? 470 : 190, stage.id, levelLength, seed),
        vx: 0,
        knockbackVx: 0,
        angle: getTerrainAngle(stage.isFinal ? 470 : 190, stage.id, levelLength, seed),
        baseScale: tankStats.baseScale || 1.48,
        scale: tankStats.baseScale || 1.48,
        tankIndex: tankStats.tank?.index || 1,
        tiltAngle: 0,
        tiltVel: 0,
        wheelPhase: 0,
        trackOffset: 0,
        wheelAngle: 0,
        turretAngle: aimRef.current.angle,
        recoil: 0,
        hitFlash: 0,
        invuln: 0,
        slowTimer: 0,
        stunTimer: 0,
        poisonTimer: 0,
        poisonTickTimer: 0,
        jitterX: 0,
        jitterY: 0,
        hp: tankStats.maxHealth,
        maxHp: tankStats.maxHealth,
        shield: tankStats.shieldCapacity,
        shieldMax: tankStats.shieldCapacity,
        shieldDelay: 0,
        hitsTaken: 0,
        maxSurvivedHits: tankStats.maxSurvivedHits,
        alive: true,
        shieldGlow: tankStats.shieldCapacity > 0 ? 0.35 : 0,
        shieldTimer: 0,
        activeDomeTimer: 0,
        activeDomeElapsed: 0,
        activeDomeCooldown: 0,
        domeHitFlash: 0,
      },
      // Final Level only: 4 AI Support Wingman Tankers (all remaining player tanks behind hero!)
      allies: stage.isFinal
        ? TANKS.filter((t) => t.id !== progress.selectedTank).map((t, idx) => {
            const slotOffset = 112 + idx * 96;
            const ax = Math.max(55, 470 - slotOffset);
            return {
              id: `ally-${t.id}`,
              tankId: t.id,
              name: t.name,
              slotOffset,
              x: ax,
              y: getTerrainHeight(ax, stage.id, levelLength, seed),
              vx: 0,
              angle: getTerrainAngle(ax, stage.id, levelLength, seed),
              baseScale: (t.baseScale || 1.42) * 0.88,
              scale: (t.baseScale || 1.42) * 0.88,
              wheelPhase: 0,
              wheelRotation: 0,
              trackOffset: 0,
              wheelAngle: 0,
              turretAngle: -0.44,
              recoil: 0,
              fireTimer: 3.6 + idx * 0.78, // Slow staggered support cadence!
              exhaustTimer: 0.3 + idx * 0.1,
              damage: 4 + (idx % 3), // Very low support damage so player stays the hero!
            };
          })
        : [],
      enemies,
      boss,
      projectiles: [],
      particles: [],
      particleCursor: 0,
      gasClouds: [],
      gasCursor: 0,
      explosionSprites: [],
      debris: [],
      debrisCursor: 0,
      craters: [],
      groundDecals: [],
      circularHoles: [],
      simAcc: 0,
      coreFlashes: [],
      lightnings: [],
      floatingTexts: [],
      infantry: buildInfantryWaves(stage.id, level.levelNumber, levelLength, levelDamageScale, {
        waveCount: level.infantryWaveCount || 0,
        squadMin: level.infantrySquadMin || 0,
        squadMax: level.infantrySquadMax || 0,
      }),
      infantryProjectiles: [],
      slashArcs: [],
      hitStopTimer: 0,
      shake: 0,
      shakeMag: 0,
      shakeX: 0,
      shakeY: 0,
      goldenFlash: 0,
      vignetteFlash: 0,
      nukeHazeTimer: 0,
      chargeTimer: 0,
      pendingChargeMissile: null,
      cooldowns: Object.fromEntries(MISSILES.map((m) => [m.id, 0])),
      props,
      clouds,
      weather,
      exhaustTimer: 0,
      bossBannerTimer: 0,
      finalIntroTimer: stage.isFinal ? 4.2 : 0,
      lastZoneId: stage.isFinal ? 'forest' : stage.theme.id,
      zoneBannerTimer: 0,
      zoneBannerText: '',
      zoneBannerColor: '#fbbf24',
      uiSyncTimer: 0,
      wonOrLostHandled: false,
      stars: 0,
    };

    setPhase('playing');
    setShowHudSettings(false);
    setResultData(null);
    setSelectedMissileId(equippedMissiles[0].id);
    setCooldownsUi({});
    setActiveDomeUi({ activeLeft: 0, cooldownLeft: 0 });
    const totalEnemyWaveMaxHp = Math.max(
      1,
      enemies.reduce((sum, e) => sum + e.maxHp, 0)
    );
    const initShieldMax = tankStats.shieldCapacity;
    setHud({
      hp: tankStats.maxHealth,
      maxHp: tankStats.maxHealth,
      critical: false,
      score: 0,
      credits: Math.floor(progressCoinsRef.current || 0),
      waveLabel: '1/3',
      enemiesLeft: level.enemyCount,
      enemiesHp: totalEnemyWaveMaxHp,
      enemiesMaxHp: totalEnemyWaveMaxHp,
      bossActive: false,
      bossName: isMonster ? level.monsterName : level.bossName,
      bossTagline: isMonster
        ? `Quad Plasma • 4-Pod Salvos • ${endBossMaxHp} HP`
        : level.bossStyle?.tagline || 'Stage Boss',
      bossHp: endBossMaxHp,
      bossMaxHp: endBossMaxHp,
      bossPhase: 1,
      bossSkillLabel: '',
      isMonsterBoss: isMonster,
      shieldReady: initShieldMax > 0,
      shieldVal: initShieldMax,
      shieldMax: initShieldMax,
      shieldPct: initShieldMax > 0 ? 100 : 0,
      fuelPct: 48,
      aimDeg: Math.round((-aimRef.current.angle * 180) / Math.PI),
      aimPower: Math.round(aimRef.current.power * 100),
      themeId: stage.isFinal ? 'forest' : stage.theme.id,
      zoneName: stage.isFinal ? 'Forest' : stage.shortName,
      distanceM: 0,
      totalMeters,
      progressPct: 0,
      bossBanner: false,
    });
  }, [level, stage, tankStats.maxHealth, tankStats.moveSpeed, tankStats.shieldCapacity, tankStats.shieldCooldown, tankStats.armorReduction, tankStats.maxSurvivedHits]);

  // Immediately cut off Lobby background music whenever GameCanvas mounts (combat stays SFX-only!)
  useEffect(() => {
    soundManager.unlock();
    soundManager.stopLobbyMusic({ reset: true });
    soundManager.setMode('battle');
  }, []);

  useEffect(() => {
    initWorld();
    return () => {
      soundManager.stopEngine();
      beastAudio.stopRocketRoar();
    };
  }, [initWorld]);

  useEffect(() => {
    if (phase !== 'playing') {
      soundManager.stopEngine();
      beastAudio.stopRocketRoar();
    }
  }, [phase]);

  // Launch player missile immediately (called directly or after Nuke 250ms charge-up)
  const launchMissileNow = useCallback((m, g) => {
    const muzzle = getMissileMuzzleWorld(g.player);
    const powerScale = (0.55 + aimRef.current.power * 0.65) * tankStats.rangeMult;
    const baseSpeed = CANONICAL_AIM_SPEED * powerScale;
    const baseAngle = aimRef.current.angle;
    const shotCount =
      m.fireMode === 'spread3'
        ? Math.max(m.count || 3, tankStats.multiCount || 3)
        : m.count || 1;
    const levelDamageScale = g.levelDamageScale || level.levelDamageScale || getLevelDamageScale(stage.id, level.levelNumber);
    const volleyLateBoost =
      m.id === 'multi'
        ? level.levelNumber >= 5
          ? 1.28
          : level.levelNumber >= 4
          ? 1.15
          : 1.0
        : 1.0;
    const blastRadius = Math.round(m.blastRadius * tankStats.blastMult * (1 + (level.levelNumber - 1) * 0.03));
    const shotDamage = Math.round(
      tankStats.standardDamage *
        (m.damageMult ?? m.damageScale ?? 1.0) *
        levelDamageScale *
        volleyLateBoost
    );
    const spreadDeg = m.fireMode === 'spread3' ? 8 : m.spreadDeg || 0;

    for (let i = 0; i < shotCount; i++) {
      const offsetDeg =
        shotCount === 1 ? 0 : (i - (shotCount - 1) / 2) * (shotCount >= 5 ? 6 : spreadDeg);
      const shotAngle = baseAngle + (offsetDeg * Math.PI) / 180;
      g.projectiles.push({
        fromPlayer: true,
        type: m.id,
        powerTier: m.powerTier || 1,
        effectType: m.effectType || 'none',
        effect: m.effect || 'none',
        trailType: m.trailType || 'puff',
        knockback: m.knockback || 10,
        tiltAmount: m.tiltAmount || 6,
        flashDuration: m.flashDuration || 0.1,
        flashColor: m.flashColor || '#ffffff',
        screenShake: m.screenShake || 3.5,
        image: m.image,
        x: muzzle.x,
        y: muzzle.y,
        vx: Math.cos(shotAngle) * baseSpeed,
        vy: Math.sin(shotAngle) * baseSpeed,
        gravity: CANONICAL_AIM_GRAVITY + PLAYER_GRAVITY_OFFSET,
        damage: shotDamage,
        blastRadius,
        radius: m.radius,
        color: m.color,
        trailColor: m.trailColor,
        trail: [],
        life: 0,
      });
    }

    g.cooldowns[m.id] = m.cooldown * tankStats.reloadMult;
    g.player.recoil = m.recoil || 9;
    g.player.tiltVel = (g.player.tiltVel || 0) - (((m.tiltAmount || 6) * 0.35 * Math.PI) / 180) * 6.5;
    g.shake = Math.max(g.shake || 0, m.id === 'nuke' ? 11 : m.id === 'heavy' ? 6.5 : 3.2);
    soundManager.unlock();
    beastAudio.playMissileFire(m.id, tankStats.tank.index, -0.32);

    for (let k = 0; k < (m.id === 'heavy' || m.id === 'nuke' ? 12 : 6); k++) {
      const sp = 60 + Math.random() * 140;
      const ang = baseAngle + (Math.random() - 0.5) * 0.7;
      pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
        x: muzzle.x,
        y: (g.groundBaseY || 0) + muzzle.y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        r: 4 + Math.random() * 6,
        color: k % 2 === 0 ? m.color || '#fde047' : '#f8fafc',
        alpha: 0.9,
        life: 0,
        maxLife: 0.25 + Math.random() * 0.2,
        gravity: -30,
      });
    }
  }, [tankStats.standardDamage, tankStats.reloadMult, tankStats.rangeMult, tankStats.blastMult, tankStats.multiCount, tankStats.tank.index]);

  // Fire player missile using equipped loadout + Nuke 250ms charge-up!
  const triggerFire = useCallback(() => {
    const g = gameRef.current;
    if (!g || phaseRef.current !== 'playing' || !g.player.alive) return;
    if (g.chargeTimer > 0) return; // Already charging Golden Nuke!
    const missileId = equippedIds.includes(selectedMissileRef.current)
      ? selectedMissileRef.current
      : equippedIds[0];
    const m = MISSILES.find((item) => item.id === missileId) || MISSILES[0];
    if ((g.cooldowns[m.id] || 0) > 0) return;

    if (m.fireMode === 'charge') {
      g.chargeTimer = (m.chargeMs || 250) / 1000;
      g.pendingChargeMissile = m;
      soundManager.playEnemyWarning();
      return;
    }

    launchMissileNow(m, g);
  }, [launchMissileNow, equippedIds.join(',')]);

  const triggerActiveShield = useCallback(() => {
    const g = gameRef.current;
    if (!g || phaseRef.current !== 'playing' || !g.player.alive) return;
    const p = g.player;
    if ((p.activeDomeTimer || 0) > 0) return;
    if ((p.activeDomeCooldown || 0) > 0) {
      soundManager.playError();
      return;
    }
    p.activeDomeTimer = ACTIVE_SHIELD_DURATION;
    p.activeDomeElapsed = 0;
    p.domeHitFlash = 0.25;
    p.slowTimer = 0;
    p.stunTimer = 0;
    p.poisonTimer = 0;
    soundManager.unlock();
    soundManager.playUpgrade();
    spawnFloatingText(g, p.x, p.y - 86, 'SHIELD 30s!', '#22d3ee', 22);
    setActiveDomeUi({ activeLeft: ACTIVE_SHIELD_DURATION, cooldownLeft: 0 });
  }, []);

  // Keyboard controls (A/D or Left/Right, Up/Down fine aim, Space fire, E shield, 1/2/3 missile select, P/Esc pause)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.right = true;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') inputRef.current.aimUp = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') inputRef.current.aimDown = true;
      if (e.code === 'Space') {
        soundManager.unlock();
        triggerFire();
      }
      if (e.code === 'KeyE') {
        soundManager.unlock();
        triggerActiveShield();
      }
      if (e.code === 'Digit1' && equippedIds[0]) {
        selectedMissileRef.current = equippedIds[0];
        setSelectedMissileId(equippedIds[0]);
      }
      if (e.code === 'Digit2' && equippedIds[1]) {
        selectedMissileRef.current = equippedIds[1];
        setSelectedMissileId(equippedIds[1]);
      }
      if (e.code === 'Digit3' && equippedIds[2]) {
        selectedMissileRef.current = equippedIds[2];
        setSelectedMissileId(equippedIds[2]);
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        setPhase((p) => (p === 'playing' ? 'paused' : p === 'paused' ? 'playing' : p));
      }
    };
    const onKeyUp = (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') inputRef.current.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') inputRef.current.right = false;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') inputRef.current.aimUp = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') inputRef.current.aimDown = false;
    };
    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [triggerFire, triggerActiveShield, equippedIds.join(',')]);

  // Joystick touch & mouse drag handlers
  const updateJoystickFromEvent = useCallback((clientX, clientY) => {
    const el = joystickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.38;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    setJoyKnob({ x: dx, y: dy, active: true });

    // Map joystick vector intuitively to rightward tank turret aiming (-80° up to +12° down) & power (0.35..1.0)
    if (dist > 6) {
      const clampedDx = Math.max(0.18, dx / maxR);
      const rawAngle = Math.atan2(dy / maxR, clampedDx);
      // Keep shot pointing forward and mostly upward so hills are fun to arc over
      const clampedAngle = Math.max(-1.38, Math.min(0.14, rawAngle));
      aimRef.current.angle = clampedAngle;
      aimRef.current.power = Math.max(0.35, Math.min(1, dist / maxR));
      aimRef.current.active = true;
    }
  }, []);

  const handleJoystickPointerDown = (e) => {
    e.stopPropagation();
    soundManager.unlock();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const handleJoystickPointerMove = (e) => {
    if (!e.buttons && e.pointerType === 'mouse') return;
    if (!aimRef.current.active && e.pointerType === 'mouse') return;
    e.stopPropagation();
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const handleJoystickPointerUp = (e) => {
    e.stopPropagation();
    aimRef.current.active = false;
    setJoyKnob({ x: 0, y: 0, active: false });
  };

  // Mobile-only empty-space touch aiming (no bottom aim dial needed on touch devices!):
  // - Right half empty space: drag top-to-down to sweep dotted trajectory elevation angle (-79°..+8°).
  // - Left half empty space: drag left-to-right to control aim landing location/range (power 30%..100%)
  //   with gentle relative vertical fine-tuning.
  const applyRightTouchAim = useCallback((clientX, clientY, rect) => {
    const topPad = rect.height * 0.14;
    const botPad = rect.height * 0.78;
    const span = Math.max(1, botPad - topPad);
    const t = Math.max(0, Math.min(1, (clientY - rect.top - topPad) / span));
    // t=0 (top of empty right screen) -> steep high arc (-1.38 rad / ~79°)
    // t=1 (bottom of empty right screen) -> flat low shot (+0.14 rad / ~-8°)
    aimRef.current.angle = -1.38 + t * (0.14 - -1.38);
    touchAimRef.current.rightX = clientX - rect.left;
    touchAimRef.current.rightY = clientY - rect.top;
    touchAimRef.current.rightActiveAt = performance.now();
  }, []);

  const applyLeftTouchAim = useCallback((clientX, clientY, rect, isStart = false) => {
    const minX = rect.width * 0.05;
    const maxX = rect.width * 0.46;
    const span = Math.max(1, maxX - minX);
    const tx = Math.max(0, Math.min(1, (clientX - rect.left - minX) / span));
    // Left half controls aim landing distance/range cleanly (closer <- -> farther)
    aimRef.current.power = 0.3 + tx * 0.7;
    if (isStart) {
      touchAimRef.current.leftStartY = clientY;
      touchAimRef.current.leftStartAngle = aimRef.current.angle;
    } else {
      // Gentle vertical drag on left side also fine-tunes elevation smoothly with zero tap jump
      const dy = clientY - touchAimRef.current.leftStartY;
      const fineDelta = (dy / Math.max(180, rect.height * 0.7)) * 1.15;
      aimRef.current.angle = Math.max(-1.38, Math.min(0.14, touchAimRef.current.leftStartAngle + fineDelta));
    }
    touchAimRef.current.leftX = clientX - rect.left;
    touchAimRef.current.leftY = clientY - rect.top;
    touchAimRef.current.leftActiveAt = performance.now();
  }, []);

  const handleCanvasPointerDown = useCallback((e) => {
    // Only take over empty-space touch aiming on mobile/touch pointers (desktop mouse/dial unchanged!)
    if (e.pointerType !== 'touch' || phaseRef.current !== 'playing') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    soundManager.unlock();
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const relX = e.clientX - rect.left;
    const ta = touchAimRef.current;
    canvas.setPointerCapture?.(e.pointerId);

    if (relX >= rect.width * 0.5) {
      ta.rightId = e.pointerId;
      applyRightTouchAim(e.clientX, e.clientY, rect);
    } else {
      ta.leftId = e.pointerId;
      applyLeftTouchAim(e.clientX, e.clientY, rect, true);
    }
    aimRef.current.active = true;
  }, [applyRightTouchAim, applyLeftTouchAim]);

  const handleCanvasPointerMove = useCallback((e) => {
    if (e.pointerType !== 'touch' || phaseRef.current !== 'playing') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ta = touchAimRef.current;
    if (e.pointerId !== ta.rightId && e.pointerId !== ta.leftId) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (e.pointerId === ta.rightId) {
      applyRightTouchAim(e.clientX, e.clientY, rect);
    } else if (e.pointerId === ta.leftId) {
      applyLeftTouchAim(e.clientX, e.clientY, rect, false);
    }
  }, [applyRightTouchAim, applyLeftTouchAim]);

  const handleCanvasPointerUp = useCallback((e) => {
    const ta = touchAimRef.current;
    if (e.pointerId === ta.rightId) ta.rightId = null;
    if (e.pointerId === ta.leftId) ta.leftId = null;
    if (ta.rightId === null && ta.leftId === null) {
      aimRef.current.active = false;
    }
  }, []);

  // Main fixed/clamped deltaTime simulation & HTML5 Canvas renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    const terrainGradCache = new Map();
    let cachedHazGrad = null;
    let cachedHazKey = '';
    let rafId = 0;
    let lastNow = performance.now();

    const spawnIceShards = (g, x, worldY, count = 8, isShatter = false) => {
      const shardColors = ['#e0f2fe', '#7dd3fc', '#38bdf8', '#bae6fd'];
      for (let i = 0; i < count; i++) {
        const ang = -Math.PI * 0.95 + (Math.PI * 0.9 * i) / Math.max(1, count - 1) + (Math.random() - 0.5) * 0.35;
        const speed = (isShatter ? 110 : 85) + Math.random() * (isShatter ? 220 : 145);
        pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
          kind: 'shard',
          x: x + (Math.random() - 0.5) * (isShatter ? 36 : 22),
          y: worldY + (Math.random() - 0.5) * 20,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - (isShatter ? 65 : 40),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 18,
          w: (isShatter ? 7 : 5) + Math.random() * 6,
          h: (isShatter ? 15 : 11) + Math.random() * 10,
          color: shardColors[i % shardColors.length],
          alpha: 0.95,
          life: 0,
          maxLife: (isShatter ? 0.72 : 0.54) + Math.random() * 0.25,
          gravity: 500,
        });
      }
    };

    const spawnPoisonGasBurst = (g, e, groundBaseY, count = 7) => {
      const span = e.isMonster ? 68 : e.isBoss ? 48 : 34;
      for (let i = 0; i < count; i++) {
        const baseAng = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const isViolet = i % 3 === 0;
        pushPooled(g, g.gasClouds, 'gasCursor', MAX_GAS_CLOUDS, {
          enemyRef: e,
          anchorX: e.x,
          anchorY: e.y - (e.isMonster ? 54 : 26),
          ox: Math.cos(baseAng) * (Math.random() * span * 0.75),
          oy: Math.sin(baseAng) * (e.isMonster ? 32 : 16) - 6,
          orbitAngle: baseAng,
          orbitSpeed: (Math.random() < 0.5 ? 1 : -1) * (0.65 + Math.random() * 0.65),
          orbitR: 10 + Math.random() * (span * 0.42),
          rStart: (e.isMonster ? 22 : 14) + Math.random() * 8,
          rEnd: (e.isMonster ? 46 : 30) + Math.random() * 14,
          riseSpeed: 10 + Math.random() * 12,
          isViolet,
          life: 0,
          maxLife: 2.5 + Math.random() * 0.5,
        });
      }
    };

    const spawnTerrainCrater = (g, impactX, proj, groundBaseY) => {
      const seg = getSegmentInfo(impactX, stage.id, g.levelLength);
      const biomeId = BIOME_DAMAGE_PALETTES[seg.themeId] ? seg.themeId : 'forest';
      const pal = BIOME_DAMAGE_PALETTES[biomeId];
      const prof = getCraterProfile(proj);

      // Scale crater radius & crack depth up with higher levels (1 -> 5) and boss/Monster barrages!
      const levelCraterMult = 1 + (level.levelNumber - 1) * 0.06 + (proj.type === 'boss' ? 0.12 : 0) + (stage.isFinal ? 0.1 : 0);

      // Avoid burying the scaled stationary Final Monster Fortress concrete bunker
      const nearMonsterPad =
        Boolean(g.boss?.isMonster) && Math.abs(impactX - g.boss.x) < Math.round(78 * (g.boss.scale || 1.65));
      const effDepth = nearMonsterPad ? Math.min(5, prof.depth * 0.25) : Math.round(prof.depth * levelCraterMult);

      // Route every impact across all levels through the shared elemental system!
      const elemRes = applyElementalImpact(g, {
        x: impactX,
        proj,
        stageId: stage.id,
        levelLength: g.levelLength,
        seed: g.seed,
        levelScale: levelCraterMult,
        nearMonsterPad,
      });
      const elemCfg = elemRes.config;
      const elemType = elemRes.type;
      const isNukeImpact = elemType === 'nuke' || prof.kind === 'nuke';
      if (isNukeImpact && !elemRes.hole) {
        carveCircularHole(g.circularHoles, {
          x: impactX,
          radius: elemCfg.craterRadius,
          depth: nearMonsterPad ? 14 : elemCfg.carveDepth,
          yBase: getDeformedTerrainHeight(impactX, stage.id, g.levelLength, g.seed, g.craters),
          seed: elemRes.decal.seed,
        });
      }

      // Overlapping blasts stack darker centers & wider jagged edges!
      let stackLevel = 0;
      const scanStart = Math.max(0, g.craters.length - 32);
      for (let i = g.craters.length - 1; i >= scanStart; i--) {
        if (Math.abs(g.craters[i].x - impactX) <= prof.radius * 0.85) {
          stackLevel = Math.min(3, stackLevel + 1);
        }
      }
      const radius = Math.round(prof.radius * levelCraterMult * (1 + stackLevel * 0.09));
      const craterSeed = Math.random() * 1000;

      // Deterministic branching jagged ground fractures radiating downward/outward into the terrain body
      const crackCount = prof.kind === 'nuke' ? 11 : prof.kind === 'volley' ? 4 : 6 + (stackLevel > 0 ? 2 : 0);
      const cracks = [];
      for (let ci = 0; ci < crackCount; ci++) {
        const startDx = (ci / Math.max(1, crackCount - 1) - 0.5) * radius * 1.15 + (Math.random() - 0.5) * 8;
        const baseAng =
          pal.crackStyle === 'ice'
            ? (Math.PI * 0.12 + (Math.PI * 0.76 * ci) / Math.max(1, crackCount - 1)) + (Math.random() - 0.5) * 0.25
            : 0.18 + (Math.PI * 0.64 * ci) / Math.max(1, crackCount - 1) + (Math.random() - 0.5) * 0.24;
        const len = radius * (0.42 + Math.random() * 0.55);
        const segs = 3 + (prof.kind === 'nuke' ? 1 : 0);
        const pts = [];
        for (let s = 1; s <= segs; s++) {
          const f = s / segs;
          const jitter = pal.crackStyle === 'asphalt' ? 7 : 10;
          pts.push({
            dx: startDx + Math.cos(baseAng) * len * f + (Math.random() - 0.5) * jitter,
            dy: Math.sin(baseAng) * (pal.crackStyle === 'ice' ? len * f * 0.62 : len * f * 0.72) + (Math.random() - 0.5) * 5,
          });
        }
        // Secondary forked branch near midpoint
        let branch = null;
        if (Math.random() < 0.65 && pts.length >= 2) {
          const mid = pts[0];
          const bAng = baseAng + (Math.random() < 0.5 ? -0.58 : 0.58);
          const bLen = len * (0.3 + Math.random() * 0.25);
          branch = {
            start: mid,
            pts: [
              { dx: mid.dx + Math.cos(bAng) * bLen * 0.52 + (Math.random() - 0.5) * 4, dy: mid.dy + Math.sin(bAng) * bLen * 0.45 },
              { dx: mid.dx + Math.cos(bAng) * bLen + (Math.random() - 0.5) * 5, dy: mid.dy + Math.sin(bAng) * bLen * 0.78 },
            ],
          };
        }
        cracks.push({ startDx, pts, branch, isGlowing: prof.lavaSeams && ci % 2 === 0 });
      }

      // Deterministic irregular mounds perched along left/right crater lips
      const moundCount = prof.kind === 'nuke' ? 8 : prof.kind === 'volley' ? 3 : 6;
      const lipMounds = [];
      for (let mi = 0; mi < moundCount; mi++) {
        const side = mi % 2 === 0 ? -1 : 1;
        const distFrac = 0.72 + Math.random() * 0.46;
        lipMounds.push({
          dx: side * radius * distFrac,
          w: (prof.kind === 'nuke' ? 22 : 13) + Math.random() * 14,
          h: (prof.kind === 'nuke' ? 14 : 6) + Math.random() * (effDepth * 0.42 + 4),
          skew: (Math.random() - 0.5) * 0.5,
          peakOff: (Math.random() - 0.5) * 0.45,
          side,
          isChunk: mi % 3 === 1,
        });
      }

      // Deterministic scattered loose stones & tumbling pebbles hugging the crater rim
      const stoneCount = prof.kind === 'nuke' ? 12 : prof.kind === 'volley' ? 4 : 8;
      const stones = [];
      for (let si = 0; si < stoneCount; si++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        stones.push({
          dx: side * radius * (0.28 + Math.random() * 1.12),
          dy: -1 + Math.random() * (Math.max(4, effDepth * 0.55)),
          rx: 3 + Math.random() * (prof.kind === 'nuke' ? 6.5 : 4.2),
          ry: 2.2 + Math.random() * 3.2,
          rot: (Math.random() - 0.5) * 1.8,
          inside: Math.random() < 0.38,
          shade: si % 3,
        });
      }

      // Jagged inner scorch polygon lobes (organic borderless silhouette — zero boxes!)
      const scorchLobes = [];
      const lobeCount = 9;
      for (let li = 0; li < lobeCount; li++) {
        const t = li / (lobeCount - 1);
        const u = t * 2 - 1; // -1 .. +1
        const bell = Math.max(0.15, 1 - u * u * 0.88);
        scorchLobes.push({
          u,
          depthFrac: (0.78 + Math.random() * 0.56) * bell,
        });
      }

      // Biome-specific rim tufts (torn grass + roots / ice crystals / sand-spray streaks / asphalt slabs)
      const rimExtras = [];
      const extraCount = prof.kind === 'volley' ? 3 : 6;
      for (let ei = 0; ei < extraCount; ei++) {
        const side = ei % 2 === 0 ? -1 : 1;
        rimExtras.push({
          dx: side * radius * (0.58 + Math.random() * 0.52),
          size: 8 + Math.random() * (prof.kind === 'nuke' ? 14 : 9),
          tilt: side * (0.28 + Math.random() * 0.65),
          side,
          kind: ei % 2,
        });
      }

      const crater = {
        x: impactX,
        seed: craterSeed,
        radius,
        depth: effDepth,
        biomeId,
        fadeAfter: prof.fadeAfter || 42,
        kind: prof.kind,
        powerTier: proj.powerTier || 1,
        crackStyle: pal.crackStyle,
        stackLevel,
        lavaSeams: isNukeImpact ? false : prof.lavaSeams,
        finalGlow: stage.isFinal && !isNukeImpact && prof.kind === 'boss',
        cracks,
        lipMounds,
        stones,
        scorchLobes,
        rimExtras,
        rebarCount: biomeId === 'city' && effDepth >= 12 ? 3 : 0,
        elementalType: elemType,
        circularHole: Boolean(elemCfg.circularHole),
        poolTimer: elemType === 'acid' ? (elemCfg.zoneDuration || 6.0) : 0,
        poolMax: elemCfg.zoneDuration || 6.0,
        poolDps: elemCfg.dps || 14,
        poolTickTimer: 0.5,
        frostTimer: elemType === 'frost' ? 7.5 : 0,
        frostMax: 7.5,
        sparkTimer: elemType === 'electric' ? (elemCfg.arcDuration || 2.8) : 0,
        sparkOnlyAmbient: Boolean(elemCfg.sparkOnlyAmbient),
        emberTimer: !isNukeImpact && prof.lavaSeams ? 5.2 : 0,
        glowTimer: 0,
        age: 0,
        slamDuration: isNukeImpact ? 0 : 0.14,
      };
      g.craters.push(crater);
      const maxCr = g.isMobilePerf ? 36 : MAX_CRATERS;
      if (g.craters.length > maxCr) {
        g.craters.splice(0, g.craters.length - maxCr);
      }

      const surfaceY = groundBaseY + getDeformedTerrainHeight(impactX, stage.id, g.levelLength, g.seed, g.craters);

      // Biome-matched radial rock / dirt / ice / asphalt / gravel chunks with gravity
      for (let i = 0; i < prof.chunkCount; i++) {
        const ang = -Math.PI * 0.92 + (Math.PI * 0.84 * i) / Math.max(1, prof.chunkCount - 1) + (Math.random() - 0.5) * 0.28;
        const speed = (prof.kind === 'nuke' ? 140 : 75) + Math.random() * (prof.kind === 'nuke' ? 230 : 145);
        pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
          kind: prof.kind === 'frost' ? 'shard' : 'chunk',
          x: impactX + (Math.random() - 0.5) * (radius * 0.45),
          y: surfaceY - 4,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - (prof.kind === 'volley' ? 30 : 65),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 16,
          w: (prof.kind === 'nuke' ? 7 : 4) + Math.random() * 5,
          h: (prof.kind === 'frost' ? 13 : 5) + Math.random() * 6,
          color: prof.kind === 'frost' ? '#bae6fd' : pal.debris[i % pal.debris.length],
          alpha: 0.95,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.35,
          gravity: 540,
        });
      }

      // Biome-matched billowing dust kick-up clouds drifting low across the ground!
      const dustDrift = biomeId === 'desert' ? -44 : biomeId === 'snow' ? -22 : -16;
      for (let d = 0; d < prof.dustCount; d++) {
        const dir = d % 2 === 0 ? -1 : 1;
        const spreadX = (Math.random() - 0.5) * radius * 0.9;
        const dustColor =
          prof.kind === 'frost'
            ? '#e0f2fe'
            : prof.kind === 'acid'
            ? (d % 2 === 0 ? '#a3e635' : '#a855f7')
            : pal.dust[d % pal.dust.length];
        pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
          kind: 'smoke',
          x: impactX + spreadX,
          y: surfaceY - 4 - Math.random() * 8,
          vx: dustDrift + dir * (22 + Math.random() * (prof.kind === 'nuke' ? 115 : 62)),
          vy: -(16 + Math.random() * (prof.kind === 'nuke' ? 58 : 34)),
          r: (prof.kind === 'nuke' ? 12 : prof.kind === 'volley' ? 5 : 7) + Math.random() * 6,
          rGrow: prof.kind === 'nuke' ? 28 : 16,
          color: dustColor,
          alpha: biomeId === 'desert' ? 0.68 : 0.62,
          life: 0,
          maxLife: (prof.kind === 'nuke' ? 1.25 : 0.72) + Math.random() * 0.4,
          gravity: -10,
        });
      }

      // Nuke bomb puts ONLY a massive destructive hole directly into the real land — no mushroom plume, rings, flash, haze, or extra animation!
      if (isNukeImpact) {
        return;
      }
      if (elemType === 'frost' || prof.kind === 'frost') {
        spawnIceShards(g, impactX, surfaceY - 6, 8, false);
      }
    };

    const getImpactShake = (type) => {
      if (type === 'nuke') return 24;
      if (type === 'heavy' || type === 'basic-large' || type === 'boss') return 14;
      if (type === 'basic-small' || type === 'multi') return 4;
      return 8; // standard, basic-medium, frost, volt, acid
    };

    const getHitStopSec = (type, isBossKill = false) => {
      if (type === 'nuke' || isBossKill) return (ELEMENTAL_CONFIG.nuke.hitstopMs || 70) / 1000;
      if (type === 'heavy' || type === 'basic-large' || type === 'boss') return 0.045;
      const eCfg = ELEMENTAL_CONFIG[resolveElementalType(type)];
      return (eCfg?.hitstopMs || 25) / 1000;
    };

    const triggerCameraShake = (g, mag, dirAngle = null) => {
      const m = Math.max(g.shakeMag || 0, mag);
      g.shakeMag = m;
      const ang = dirAngle !== null ? dirAngle : Math.random() * Math.PI * 2;
      g.shakeX = Math.cos(ang) * m;
      g.shakeY = Math.sin(ang) * m;
    };

    const spawnDestructionBlast = (g, e, groundBaseY) => {
      const ex = e.x;
      const ey = groundBaseY + e.y - (e.isMonster ? 50 : 28);
      const baseSize = e.isMonster ? 240 : e.isBoss ? 170 : 108;
      const wasFrozen = (e.freezeTimer || 0) > 0;

      // Phase 1: 70ms hit-stop on bosses/monster (45ms heavy feel on regulars) + white-hot flash + shockwave!
      g.hitStopTimer = Math.max(g.hitStopTimer || 0, e.isBoss || e.isMonster ? 0.07 : 0.045);
      if (e.isBoss || e.isMonster) {
        g.vignetteFlash = Math.max(g.vignetteFlash || 0, 0.18);
      }
      g.coreFlashes.push({ x: ex, y: ey, r: baseSize * 0.65, life: 0, maxLife: 0.06 });
      if (g.coreFlashes.length > 24) g.coreFlashes.shift();
      g.explosionSprites.push({
        x: ex,
        y: ey,
        baseSize,
        rotation: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 0.42,
      });
      pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
        isRing: true,
        x: ex,
        y: ey,
        r: 10,
        startR: 10,
        maxR: baseSize * 1.15,
        startLineW: 9,
        color: wasFrozen ? '#7dd3fc' : e.isMonster ? '#f43f5e' : '#fef08a',
        alpha: 0.95,
        life: 0,
        maxLife: 0.22,
      });

      // If destroyed while Frozen, shatter with an extra burst of pale-blue crystal fragments!
      if (wasFrozen) {
        spawnIceShards(g, ex, ey, e.isMonster ? 18 : 14, true);
        spawnFloatingText(g, ex, ey - 80, 'SHATTER!', '#7dd3fc', 24);
      }

      // Phase 2: 5–6 spinning wreckage chunks bouncing along zig-zag terrain & trailing black smoke!
      const pieces = [
        { kind: 'turret', vx: (Math.random() - 0.5) * 190, vy: -340 - Math.random() * 120, size: e.isBoss ? 22 : 16, color: wasFrozen ? '#38bdf8' : e.isMonster ? '#18181b' : '#dc2626' },
        { kind: 'barrel', vx: -130 - Math.random() * 90, vy: -290 - Math.random() * 95, size: e.isBoss ? 24 : 18, color: '#334155' },
        { kind: 'plate', vx: 80 + Math.random() * 130, vy: -245 - Math.random() * 85, size: e.isBoss ? 18 : 13, color: e.isMonster ? '#450a0a' : '#7f1d1d' },
        { kind: 'wheel', vx: 120 + Math.random() * 115, vy: -195 - Math.random() * 65, size: 11, color: '#52525b' },
        { kind: 'wheel', vx: -145 - Math.random() * 90, vy: -175 - Math.random() * 65, size: 10, color: '#71717a' },
      ];
      if (e.isBoss || e.isMonster) {
        pieces.push({
          kind: 'plate',
          vx: (Math.random() - 0.5) * 260,
          vy: -310 - Math.random() * 90,
          size: 19,
          color: '#facc15',
        });
      }
      pieces.forEach((pc) => {
        pushPooled(g, g.debris, 'debrisCursor', MAX_DEBRIS, {
          x: ex + (Math.random() - 0.5) * 24,
          y: e.y - 26,
          vx: pc.vx,
          vy: pc.vy,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 15,
          size: pc.size,
          kind: pc.kind,
          color: pc.color,
          smokeTimer: 0.04 + Math.random() * 0.08,
          life: 0,
          maxLife: 1.75 + Math.random() * 0.55,
        });
      });

      // Lingering dark smoke column at wreck origin
      for (let sk = 0; sk < (e.isBoss ? 9 : 6); sk++) {
        pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
          kind: 'smoke',
          x: ex + (Math.random() - 0.5) * 34,
          y: ey + (Math.random() - 0.5) * 16,
          vx: -18 + (Math.random() - 0.5) * 38,
          vy: -42 - Math.random() * 48,
          r: 10 + Math.random() * 10,
          rGrow: 22,
          color: sk % 2 === 0 ? '#1e293b' : '#3f3f46',
          alpha: 0.82,
          life: 0,
          maxLife: 0.9 + Math.random() * 0.5,
          gravity: -16,
        });
      }

      spawnFloatingText(g, ex, ey - 54, e.isMonster ? 'MONSTER KO!' : 'BOOM!', '#fef08a', e.isBoss ? 30 : 24);
    };

    const spawnExplosion = (g, x, y, radius, big = false, color = '#fb923c', missileType = 'standard') => {
      // Frame 1: White-hot additive core flash (60ms fade!)
      g.coreFlashes.push({
        x,
        y,
        r: Math.max(36, radius * (missileType === 'nuke' ? 0.92 : big ? 0.78 : 0.62)),
        life: 0,
        maxLife: 0.06,
      });
      if (g.coreFlashes.length > 24) g.coreFlashes.shift();

      // Frame 2: Fast expanding pressure shockwave ring (10px -> blastRadius * 1.4 over 220ms!)
      pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
        isRing: true,
        x,
        y,
        r: 10,
        startR: 10,
        maxR: Math.max(46, radius * 1.4),
        startLineW: big ? 8 : 6,
        color: '#fef08a',
        alpha: 0.95,
        life: 0,
        maxLife: 0.22,
      });

      // Frame 3: Scaled explosion-fire.png with random 0–360° rotation!
      g.explosionSprites.push({
        x,
        y,
        baseSize: Math.max(66, radius * (missileType === 'nuke' ? 1.55 : big ? 1.35 : 1.1)),
        rotation: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: big ? 0.36 : 0.28,
      });

      // Frame 4: 8–14 billowing dark grey/black smoke puffs rising & expanding for ~800ms!
      const smokeCount = missileType === 'nuke' ? 14 : big ? 12 : 8;
      for (let s = 0; s < smokeCount; s++) {
        const ang = -Math.PI * 0.92 + (Math.PI * 0.84 * s) / Math.max(1, smokeCount - 1) + (Math.random() - 0.5) * 0.3;
        const speed = 26 + Math.random() * (big ? 92 : 58);
        pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
          kind: 'smoke',
          x: x + (Math.random() - 0.5) * (radius * 0.45),
          y: y + (Math.random() - 0.5) * 14,
          vx: Math.cos(ang) * speed - 12,
          vy: -Math.abs(Math.sin(ang) * speed) - 22,
          r: (big ? 10 : 7) + Math.random() * 6,
          rGrow: big ? 24 : 16,
          color: s % 3 === 0 ? '#18181b' : s % 3 === 1 ? '#334155' : '#475569',
          alpha: 0.78,
          life: 0,
          maxLife: 0.72 + Math.random() * 0.2,
          gravity: -16,
        });
      }

      // 10–18 sharp glowing directional sparks (lineCap: 'round' velocity streaks bouncing off terrain!)
      const sparkCount = missileType === 'nuke' ? 18 : big ? 15 : 10;
      for (let sp = 0; sp < sparkCount; sp++) {
        const ang = -Math.PI * 0.95 + Math.random() * Math.PI * 0.9;
        const spd = (big ? 175 : 125) + Math.random() * (big ? 245 : 185);
        pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
          kind: 'spark',
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          r: big ? 3.2 : 2.4,
          color: sp % 3 === 0 ? '#ffffff' : sp % 3 === 1 ? '#fde047' : color,
          alpha: 1.0,
          life: 0,
          maxLife: 0.34 + Math.random() * 0.28,
          gravity: 540,
        });
      }

      // Subtle warm-white full-screen vignette flash on Heavy Boss hits (no flash on nuke hole!)
      if (missileType === 'boss') {
        g.vignetteFlash = Math.max(g.vignetteFlash || 0, 0.18);
      }
    };

    const spawnFloatingText = (g, x, y, text, color = '#fde047', size = 20) => {
      g.floatingTexts.push({
        x,
        y,
        vy: -58,
        text,
        color,
        size,
        life: 0,
        maxLife: 0.85,
      });
    };

    const computeEnemyShot = (shooter, targetX, targetY, muzzleIdx = 0) => {
      const arch = getEnemyArchetype(shooter.archetypeId || (shooter.isMonster ? 'monster-final' : shooter.isBoss ? 'inferno-boss' : 'scout'));
      const projCfg = arch.projectile || {};
      const muzzle = getEnemyMuzzleWorld(shooter, muzzleIdx);
      const baseDiv = projCfg.speedDiv || 360;
      const flightTime = Math.max(0.75, Math.min(2.15, Math.abs(muzzle.x - targetX) / baseDiv));
      const grav = projCfg.gravity || (shooter.isBoss ? 560 : 520);
      const inaccRange = projCfg.inaccuracy ?? (shooter.isBoss ? 90 : 125);
      const inaccuracy = (Math.random() - 0.5) * inaccRange;
      const aimTargetX = targetX + inaccuracy;
      const dx = aimTargetX - muzzle.x;
      const dy = targetY - muzzle.y;
      const vx = dx / flightTime;
      const vy = (dy - 0.5 * grav * flightTime * flightTime) / flightTime;
      const launchAngle = Math.atan2(vy, vx);
      return {
        vx,
        vy,
        grav,
        flightTime,
        launchAngle,
        muzzleX: muzzle.x,
        muzzleY: muzzle.y,
        targetX: aimTargetX,
        targetY,
      };
    };

    const damagePlayer = (g, hitX, hitY, dmgAmount = 5, statusEffect = 'none', knockbackForce = 8) => {
      const p = g.player;
      if (!p.alive || p.invuln > 0) return;

      // Active 30-second holographic energy dome completely blocks ALL hits & status effects!
      if ((p.activeDomeTimer || 0) > 0) {
        p.domeHitFlash = 0.28;
        p.invuln = 0.14;
        soundManager.playClick();
        spawnFloatingText(g, p.x, p.y - 72, 'BLOCKED!', '#22d3ee', 18);
        pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
          isRing: true,
          x: p.x + Math.max(-48, Math.min(48, (hitX || p.x) - p.x)),
          y: (g.groundBaseY || 0) + p.y - 34,
          vx: 0,
          vy: 0,
          r: 12,
          rGrow: 95,
          startLineW: 4,
          color: '#38bdf8',
          alpha: 0.92,
          life: 0,
          maxLife: 0.24,
          gravity: 0,
        });
        return;
      }

      // Tiered armor mitigation applies to every tanker purchase (T1: 0% → T5: 36% base)
      const armorPct = Math.max(0, Math.min(0.6, tankStats.armorReduction || 0));
      const mitigatedDmg = Math.max(1, Math.round(dmgAmount * (1 - armorPct)));
      let hpDmg = mitigatedDmg;

      // Rechargeable energy shield pool (T2: 40 → T5: 175 base) absorbs damage before HP drops!
      if ((p.shieldMax || 0) > 0 && (p.shield || 0) > 0) {
        const absorbed = Math.min(p.shield, mitigatedDmg);
        p.shield = Math.max(0, p.shield - absorbed);
        hpDmg = mitigatedDmg - absorbed;
        p.shieldGlow = 1.0;
        p.shieldDelay = p.shield <= 0 ? 3.5 : 2.6;
        if (hpDmg <= 0) {
          p.invuln = 0.22;
          p.knockbackVx = (p.knockbackVx || 0) - knockbackForce * 5.5;
          p.tiltVel = (p.tiltVel || 0) - (Math.min(8, knockbackForce * 0.4) * Math.PI) / 180 * 4.5;
          soundManager.playUpgrade();
          spawnFloatingText(g, p.x, p.y - 68, `SHIELD -${absorbed}`, '#38bdf8', 20);
          return;
        }
        spawnFloatingText(g, p.x, p.y - 92, 'SHIELD BREAK!', '#38bdf8', 20);
      } else if ((p.shieldMax || 0) > 0) {
        p.shieldDelay = Math.max(p.shieldDelay || 0, 2.2);
      }

      p.hitsTaken += 1;
      p.hp = Math.max(0, p.hp - hpDmg);
      p.hitFlash = 1;
      p.invuln = 0.24;
      p.shieldGlow = Math.max(p.shieldGlow || 0, 0.75);
      // Matched knockback + tilt spring physics on player hits!
      p.knockbackVx = (p.knockbackVx || 0) - knockbackForce * 11;
      p.tiltVel = (p.tiltVel || 0) - (Math.min(14, knockbackForce * 0.7) * Math.PI) / 180 * 7.0;

      if (statusEffect === 'freeze') {
        p.slowTimer = 1.5;
        spawnFloatingText(g, p.x, p.y - 90, 'SLOWED!', '#7dd3fc', 17);
      } else if (statusEffect === 'poison') {
        p.poisonTimer = 2.0;
        p.poisonTickTimer = 0.85;
        spawnFloatingText(g, p.x, p.y - 90, 'ACID!', '#a3e635', 17);
      } else if (statusEffect === 'stun') {
        p.stunTimer = 0.28;
        spawnFloatingText(g, p.x, p.y - 90, 'ZAPPED!', '#fde047', 17);
      }

      triggerCameraShake(g, knockbackForce >= 14 ? 14 : 8, Math.PI + (Math.random() - 0.5) * 0.5);
      soundManager.playPlayerHit();
      spawnExplosion(g, hitX, hitY - 12, 42, knockbackForce >= 14, '#ef4444', knockbackForce >= 14 ? 'boss' : 'standard');

      if (p.hp <= 0) {
        p.alive = false;
        spawnExplosion(g, p.x, p.y - 24, 110, true, '#ef4444');
        spawnFloatingText(g, p.x, p.y - 68, 'DESTROYED!', '#fb7185', 26);
        soundManager.stopEngine();
        beastAudio.stopRocketRoar();
        beastAudio.playDetonation({
          missileType: 'boss',
          biomeId: getSegmentInfo(p.x, stage.id, g.levelLength).themeId,
          pan: -0.35,
          intensity: 1.3,
        });
        soundManager.playDefeat();
        if (!g.wonOrLostHandled) {
          g.wonOrLostHandled = true;
          clearCelebrationTimers();
          defeatTimerRef.current = setTimeout(() => {
            defeatTimerRef.current = null;
            setResultData({
              score: g.score,
              hitsTaken: p.hitsTaken,
              bossHpLeft: g.boss.alive ? Math.ceil(g.boss.hp) : 0,
            });
            setPhase('defeat');
          }, 680);
        }
      } else if (p.hp <= p.maxHp * 0.15) {
        spawnFloatingText(g, p.x, p.y - 68, `-${hpDmg} HP`, '#f87171', 21);
      } else {
        spawnFloatingText(g, p.x, p.y - 64, `-${hpDmg}`, '#fb923c', 18);
      }
    };

    const drawThemeProps = (ctx, prop, groundBaseY, stageId, levelLength, seed, time) => {
      if (prop._baseY === undefined) {
        prop._baseY = getTerrainHeight(prop.x, stageId, levelLength, seed);
      }
      const y = groundBaseY + prop._baseY;
      const s = prop.scale;
      ctx.save();
      ctx.translate(prop.x, y + 4);
      ctx.scale(s, s);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const drawSandbagStack = (ox = 0, oy = 0, fill = '#a89a7e', stroke = '#3f3628') => {
        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1.6;
        [-18, -3, 12].forEach((bx) => {
          ctx.beginPath();
          ctx.roundRect(ox + bx - 8, oy - 9, 17, 9, 4);
          ctx.fill();
          ctx.stroke();
        });
        [-11, 4].forEach((bx) => {
          ctx.beginPath();
          ctx.roundRect(ox + bx - 8, oy - 17, 17, 9, 4);
          ctx.fill();
          ctx.stroke();
        });
        ctx.beginPath();
        ctx.roundRect(ox - 10, oy - 24, 17, 8, 4);
        ctx.fill();
        ctx.stroke();
      };

      const drawBarbedWire = (ox = 0, color = '#1e293b') => {
        ctx.strokeStyle = '#3f2e1f';
        ctx.lineWidth = 3;
        [-22, 0, 22].forEach((sx) => {
          ctx.beginPath();
          ctx.moveTo(ox + sx - 4, 0);
          ctx.lineTo(ox + sx + 4, -18);
          ctx.moveTo(ox + sx + 4, 0);
          ctx.lineTo(ox + sx - 4, -18);
          ctx.stroke();
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let wx = -26; wx <= 26; wx += 2) {
          const wy = -9 + Math.sin(wx * 0.45) * 6.5;
          if (wx === -26) ctx.moveTo(ox + wx, wy);
          else ctx.lineTo(ox + wx, wy);
        }
        ctx.stroke();
      };

      const drawHedgehogTrap = (ox = 0, col = '#4b5563') => {
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(ox - 14, 0);
        ctx.lineTo(ox + 12, -24);
        ctx.moveTo(ox + 14, 0);
        ctx.lineTo(ox - 12, -24);
        ctx.moveTo(ox, 0);
        ctx.lineTo(ox + 2, -26);
        ctx.stroke();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.6;
        ctx.stroke();
      };

      if (prop.themeId === 'forest') {
        if (prop.kind === 2) {
          // Sandbag bunker emplacement with ammo crate
          drawSandbagStack(-2, 0, '#9c8f70', '#2d2619');
          ctx.fillStyle = '#365314';
          ctx.strokeStyle = '#1a2e05';
          ctx.lineWidth = 1.6;
          ctx.fillRect(14, -12, 16, 12);
          ctx.strokeRect(14, -12, 16, 12);
        } else if (prop.kind === 3) {
          // Shattered/scorched pine trunk with embers & smoke wisp
          ctx.fillStyle = '#451a03';
          ctx.strokeStyle = '#1c0b02';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-7, 0);
          ctx.lineTo(-5, -36);
          ctx.lineTo(-1, -44);
          ctx.lineTo(3, -31);
          ctx.lineTo(7, -38);
          ctx.lineTo(8, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          // Broken branch + smoke puff
          ctx.strokeStyle = '#2e1608';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(-3, -24);
          ctx.lineTo(-17, -14);
          ctx.stroke();
          const drift = Math.sin(time * 2.1 + prop.x * 0.02) * 5;
          ctx.fillStyle = 'rgba(41, 37, 36, 0.34)';
          ctx.beginPath();
          ctx.arc(drift, -50 - (time * 9 + prop.x) % 18, 7, 0, Math.PI * 2);
          ctx.fill();
        } else if (prop.kind === 4) {
          // Barbed wire trench barrier
          drawBarbedWire(0, '#334155');
        } else {
          // Tall cartoon pine tree with comic outline
          ctx.fillStyle = '#5c2d0c';
          ctx.strokeStyle = '#1e1005';
          ctx.lineWidth = 1.5;
          ctx.fillRect(-5, -24, 10, 26);
          ctx.strokeRect(-5, -24, 10, 26);
          ctx.fillStyle = prop.kind === 0 ? '#166534' : '#15803d';
          ctx.beginPath();
          ctx.moveTo(0, -82);
          ctx.lineTo(-22, -42);
          ctx.lineTo(22, -42);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, -60);
          ctx.lineTo(-28, -22);
          ctx.lineTo(28, -22);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = 'rgba(134, 239, 172, 0.22)';
          ctx.beginPath();
          ctx.moveTo(0, -80);
          ctx.lineTo(-14, -48);
          ctx.lineTo(0, -48);
          ctx.closePath();
          ctx.fill();
        }
      } else if (prop.themeId === 'desert') {
        if (prop.kind === 0) {
          // Crumbling sandstone watchtower
          ctx.fillStyle = '#b45309';
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-18, 0);
          ctx.lineTo(-13, -58);
          ctx.lineTo(-5, -52);
          ctx.lineTo(3, -64);
          ctx.lineTo(14, -56);
          ctx.lineTo(18, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#451a03';
          ctx.fillRect(-5, -42, 10, 14);
          ctx.fillStyle = '#d97706';
          ctx.fillRect(-16, -24, 10, 6);
          ctx.fillRect(6, -34, 8, 5);
        } else if (prop.kind === 1) {
          // Ruined ancient sandstone arch
          ctx.fillStyle = '#c27b38';
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 2;
          ctx.fillRect(-26, -42, 12, 44);
          ctx.strokeRect(-26, -42, 12, 44);
          ctx.fillRect(14, -36, 12, 38);
          ctx.strokeRect(14, -36, 12, 38);
          ctx.beginPath();
          ctx.roundRect(-29, -50, 44, 11, 3);
          ctx.fill();
          ctx.stroke();
        } else if (prop.kind === 2) {
          // Iron tank trap + sandstone debris
          drawHedgehogTrap(-6, '#78716c');
          drawSandbagStack(18, 0, '#d6a564', '#5c3811');
        } else if (prop.kind === 3) {
          // War-torn cartoon cactus
          ctx.fillStyle = '#15803d';
          ctx.strokeStyle = '#14532d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-7, -54, 14, 56, 7);
          ctx.roundRect(-22, -38, 16, 10, 5);
          ctx.roundRect(-22, -50, 10, 20, 5);
          ctx.roundRect(6, -32, 15, 10, 5);
          ctx.roundRect(11, -44, 10, 20, 5);
          ctx.fill();
          ctx.stroke();
        } else {
          // Cracked desert boulders
          ctx.fillStyle = '#a16207';
          ctx.strokeStyle = '#451a03';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-24, 0);
          ctx.lineTo(-15, -24);
          ctx.lineTo(10, -26);
          ctx.lineTo(24, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else if (prop.themeId === 'snow') {
        if (prop.kind === 0 || prop.kind === 1) {
          // Frosted alpine pine
          ctx.fillStyle = '#334155';
          ctx.fillRect(-4, -20, 8, 22);
          ctx.fillStyle = '#0f5c5b';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, -76);
          ctx.lineTo(-22, -20);
          ctx.lineTo(22, -20);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.moveTo(0, -76);
          ctx.lineTo(-12, -46);
          ctx.lineTo(-3, -51);
          ctx.lineTo(3, -44);
          ctx.lineTo(12, -46);
          ctx.closePath();
          ctx.fill();
        } else if (prop.kind === 2) {
          // Frosted concrete bunker with snow cap
          ctx.fillStyle = '#64748b';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-24, -28, 48, 30, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-15, -18, 30, 6);
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.roundRect(-26, -32, 52, 9, 4);
          ctx.fill();
        } else if (prop.kind === 3) {
          // Barbed wire X-stakes dusted in frost
          drawBarbedWire(0, '#94a3b8');
        } else {
          // Jagged ice fissure crystal cluster
          ctx.fillStyle = '#7dd3fc';
          ctx.strokeStyle = '#0c4a6e';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-18, 0);
          ctx.lineTo(-8, -32);
          ctx.lineTo(2, 0);
          ctx.moveTo(-2, 0);
          ctx.lineTo(10, -40);
          ctx.lineTo(22, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else if (prop.themeId === 'military') {
        if (prop.kind === 0) {
          // Tall military watchtower with blinking red beacon
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(-14, 0);
          ctx.lineTo(-9, -62);
          ctx.moveTo(14, 0);
          ctx.lineTo(9, -62);
          ctx.moveTo(-12, -24);
          ctx.lineTo(11, -44);
          ctx.moveTo(12, -24);
          ctx.lineTo(-11, -44);
          ctx.stroke();
          ctx.fillStyle = '#475569';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.fillRect(-16, -74, 32, 16);
          ctx.strokeRect(-16, -74, 32, 16);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-11, -69, 22, 5);
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(0, -80, 3.2 + Math.sin(time * 6 + prop.x) * 0.9, 0, Math.PI * 2);
          ctx.fill();
        } else if (prop.kind === 1) {
          // Concrete pillbox fortification
          ctx.fillStyle = '#64748b';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-30, 0);
          ctx.lineTo(-26, -32);
          ctx.lineTo(26, -32);
          ctx.lineTo(30, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-18, -22, 36, 7);
          drawSandbagStack(0, 0, '#9a9383', '#2d2a24');
        } else if (prop.kind === 2) {
          // Barbed wire entanglement
          drawBarbedWire(0, '#475569');
        } else if (prop.kind === 3) {
          // Czech hedgehog steel tank traps
          drawHedgehogTrap(-12, '#64748b');
          drawHedgehogTrap(16, '#475569');
        } else {
          // Smoking destroyed military jeep wreck
          ctx.fillStyle = '#3f4d3b';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-24, -18, 48, 13, 3);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#272f25';
          ctx.fillRect(-12, -28, 22, 11);
          ctx.strokeRect(-12, -28, 22, 11);
          ctx.fillStyle = '#18181b';
          ctx.beginPath();
          ctx.arc(-14, -4, 6, 0, Math.PI * 2);
          ctx.arc(15, -4, 6, 0, Math.PI * 2);
          ctx.fill();
          // Flame tongue + smoke plume
          const fl = 4 + Math.sin(time * 12 + prop.x) * 3;
          ctx.fillStyle = '#fb923c';
          ctx.beginPath();
          ctx.arc(-8, -26 - fl * 0.3, fl, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(24, 24, 27, 0.42)';
          ctx.beginPath();
          ctx.arc(-10 - Math.sin(time * 2 + prop.x) * 6, -42 - ((time * 14 + prop.x) % 24), 10, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (prop.themeId === 'city') {
        if (prop.kind === 0) {
          // Leaning neon/amber ruined street lamp
          ctx.save();
          ctx.rotate(0.08);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-3, -68, 6, 70);
          ctx.fillRect(-3, -68, 20, 5);
          const lampCol = Math.floor(prop.x / 100) % 2 === 0 ? '#22d3ee' : '#e879f9';
          const lampStamp = getRadialStamp(lampCol);
          if (lampStamp) ctx.drawImage(lampStamp, 15 - 16, -61 - 16, 32, 32);
          ctx.fillStyle = lampCol;
          ctx.beginPath();
          ctx.arc(15, -61, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (prop.kind === 1) {
          // Cracked concrete Jersey highway barrier
          ctx.fillStyle = '#64748b';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-24, 0);
          ctx.lineTo(-18, -20);
          ctx.lineTo(18, -20);
          ctx.lineTo(24, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#22d3ee';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-16, -15);
          ctx.lineTo(16, -15);
          ctx.stroke();
        } else if (prop.kind === 2) {
          // Destroyed burnt vehicle husk with smoking hood
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(-26, -16, 52, 12, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.moveTo(-14, -16);
          ctx.lineTo(-8, -28);
          ctx.lineTo(10, -28);
          ctx.lineTo(16, -16);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(-15, -4, 5.5, 0, Math.PI * 2);
          ctx.arc(16, -4, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
          ctx.beginPath();
          ctx.arc(10 + Math.sin(time * 2) * 5, -34 - ((time * 12 + prop.x) % 20), 9, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Concrete rubble pile with rebar & neon glow strip
          ctx.fillStyle = '#475569';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-22, 0);
          ctx.lineTo(-10, -16);
          ctx.lineTo(4, -12);
          ctx.lineTo(14, -20);
          ctx.lineTo(24, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#e879f9';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-10, -16);
          ctx.lineTo(-14, -27);
          ctx.moveTo(14, -20);
          ctx.lineTo(21, -29);
          ctx.stroke();
        }
      }
      ctx.restore();
    };

    const loop = (now) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const rawDt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;

      const rawW = canvas.clientWidth;
      const rawH = canvas.clientHeight;
      // True responsive mobile camera zoom-out + crisp 1.5x DPR cap on compact mobile:
      // - Desktop / laptop (>= 1024x520) keeps exact 1.0x scale & up to 2.0x DPR.
      // - Mobile landscape caps DPR at 1.5 (2.78x fewer pixels than 2.5x — massive GPU speedup!)
      //   while getSharpPlayerMipmap() keeps player & boss tanks razor-sharp!
      const isCompactMobile = rawW < 1024 || rawH < 520;
      const dpr = Math.min(window.devicePixelRatio || 1, isCompactMobile ? 1.5 : 2);
      if (rawW > 0 && rawH > 0 && (canvas.width !== Math.round(rawW * dpr) || canvas.height !== Math.round(rawH * dpr))) {
        canvas.width = Math.round(rawW * dpr);
        canvas.height = Math.round(rawH * dpr);
      }
      const targetMinW = isCompactMobile ? 1320 : rawW;
      const targetMinH = isCompactMobile ? 640 : rawH;
      const viewScale = Math.max(0.45, Math.min(1, rawW / targetMinW, rawH / targetMinH));
      const w = rawW / viewScale;
      const h = rawH / viewScale;
      ctx.setTransform(dpr * viewScale, 0, 0, dpr * viewScale, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = isCompactMobile ? 'low' : 'high';

      const g = gameRef.current;
      if (!g || rawW === 0 || rawH === 0) {
        rafId = requestAnimationFrame(loop);
        return;
      }
      g.isMobilePerf = isCompactMobile;

      // Dynamic responsive framing: leaves crisp clearance above the riveted tactical bottom deck
      // while preserving bold tank silhouettes & sky headroom even on zoomed-out mobile screens!
      const vpScale = getViewportTankScale(h);
      const groundBaseY = h < 390 ? h * 0.67 : h < 460 ? h * 0.64 : isCompactMobile ? h * 0.63 : h * 0.63;
      g.groundBaseY = groundBaseY;
      g.vpScale = vpScale;
      g.player.scale = (g.player.baseScale || tankStats.baseScale || 1.48) * vpScale;
      if (Array.isArray(g.allies)) {
        g.allies.forEach((al) => { al.scale = (al.baseScale || 1.28) * vpScale; });
      }
      g.enemies.forEach((en) => { en.scale = (en.baseScale || 1.48) * vpScale; });
      if (g.boss) g.boss.scale = (g.boss.baseScale || 1.52) * vpScale;

      // ========== UPDATE SIMULATION (Fixed-Timestep 60Hz Accumulator) ==========
      if (phaseRef.current === 'playing') {
        const p = g.player;
        const runSimStep = (dt) => {
        // Brief hit-stop micro-pause (35ms–70ms on nuke/boss kills!)
        if (g.hitStopTimer > 0) {
          g.hitStopTimer = Math.max(0, g.hitStopTimer - dt);
        } else {
        g.time += dt;
        g.simTick = (g.simTick || 0) + 1;
        // Damped directional camera shake decaying *= 0.82 per 60Hz frame!
        const shakeDecay = Math.pow(0.82, dt * 60);
        g.shakeMag = (g.shakeMag || 0) * shakeDecay;
        if (g.shakeMag < 0.2) g.shakeMag = 0;
        g.shakeX = (g.shakeX || 0) * -shakeDecay;
        g.shakeY = (g.shakeY || 0) * -shakeDecay;
        g.shake = Math.max(0, (g.shake || 0) - dt * 28);
        g.goldenFlash = Math.max(0, g.goldenFlash - dt * 2.2);
        g.vignetteFlash = Math.max(0, (g.vignetteFlash || 0) - dt);
        g.nukeHazeTimer = Math.max(0, (g.nukeHazeTimer || 0) - dt);
        g.bossBannerTimer = Math.max(0, g.bossBannerTimer - dt);
        g.finalIntroTimer = Math.max(0, (g.finalIntroTimer || 0) - dt);
        g.zoneBannerTimer = Math.max(0, (g.zoneBannerTimer || 0) - dt);
        if (stage.isFinal) {
          const curBiome = getSegmentInfo(p.x, stage.id, g.levelLength).themeId;
          if (curBiome !== g.lastZoneId) {
            g.lastZoneId = curBiome;
            g.zoneBannerTimer = 2.8;
            g.zoneBannerText =
              curBiome === 'desert' ? 'DESERT SIEGE SECTOR'
              : curBiome === 'snow' ? 'ARCTIC GLACIER SECTOR'
              : curBiome === 'military' ? 'MILITARY BREACH SECTOR'
              : curBiome === 'city' ? 'HI-TECH CITY SECTOR'
              : 'FOREST WAR SECTOR';
            g.zoneBannerColor =
              curBiome === 'desert' ? '#fbbf24'
              : curBiome === 'snow' ? '#7dd3fc'
              : curBiome === 'military' ? '#ef4444'
              : curBiome === 'city' ? '#e879f9'
              : '#4ade80';
            soundManager.playEnemyWarning();
          }
        }

        // Nuke 250ms glowing charge-up before launch
        if (g.chargeTimer > 0) {
          g.chargeTimer -= dt;
          if (g.chargeTimer <= 0 && g.pendingChargeMissile) {
            const nm = g.pendingChargeMissile;
            g.pendingChargeMissile = null;
            launchMissileNow(nm, g);
          }
        }

        // Cooldowns
        MISSILES.forEach((m) => {
          if (g.cooldowns[m.id] > 0) {
            g.cooldowns[m.id] = Math.max(0, g.cooldowns[m.id] - dt);
          }
        });

        // Keyboard fine aim
        if (inputRef.current.aimUp) {
          aimRef.current.angle = Math.max(-1.38, aimRef.current.angle - dt * 1.45);
        }
        if (inputRef.current.aimDown) {
          aimRef.current.angle = Math.min(0.14, aimRef.current.angle + dt * 1.45);
        }

        // Shared hero-matched movement, slope-locking & wheel/tread physics pipeline (reused by hero, bosses & enemies!)
        const applyTankGroundPhysics = (unit, targetVx, stepDt, opts) => {
          const accelLerp = opts.accelLerp ?? Math.min(1, stepDt * 12);
          unit.vx += (targetVx - unit.vx) * accelLerp;
          const totalVx = unit.vx + (unit.knockbackVx || 0);
          const prevX = unit.x;
          unit.x = Math.max(opts.minX, Math.min(opts.maxX, unit.x + totalVx * stepDt));
          // True 1:1 ground-displacement wheel & tread sync (never slips or spins in place against walls!)
          const actualDx = unit.x - prevX;
          const halfBase = Math.max(20, opts.halfBase || 32);
          const yLeft = getDeformedTerrainHeight(unit.x - halfBase, stage.id, g.levelLength, g.seed, g.craters);
          const yRight = getDeformedTerrainHeight(unit.x + halfBase, stage.id, g.levelLength, g.seed, g.craters);
          const targetAngle = Math.atan2(yRight - yLeft, halfBase * 2);
          const slopeLerp = opts.slopeLerp ?? Math.min(1, 0.15 * stepDt * 60);
          unit.angle = lerpAngle(unit.angle || 0, targetAngle, slopeLerp);
          unit.y = (yLeft + yRight) * 0.5 - (opts.pivotOffsetY || 0) * Math.cos(unit.angle);
          const wheelR = Math.max(1, opts.wheelR || 8);
          unit.trackOffset = (unit.trackOffset || 0) + actualDx * 1.1;
          unit.wheelRotation = (unit.wheelRotation || 0) + actualDx / wheelR;
          unit.wheelAngle = unit.wheelRotation;
          unit.wheelPhase = unit.wheelRotation;
          return actualDx / Math.max(0.0001, stepDt);
        };

        // Single safe victory trigger shared by direct hits, DoT ticks, Volt chain lightning & acid ground pools!
        const triggerVictoryIfBossDefeated = (gRef, enemy) => {
          if (!enemy || enemy.id !== gRef.boss.id || gRef.wonOrLostHandled) return;
          gRef.wonOrLostHandled = true;
          gRef.bossBannerTimer = 0;
          gRef.finalIntroTimer = 0;
          gRef.zoneBannerTimer = 0;
          const hpRatioLeft = gRef.player.hp / Math.max(1, gRef.player.maxHp);
          const hitBonus = Math.round(gRef.player.hp * 2);
          const finalScore = gRef.score + hitBonus;
          // Default 3 stars on victory; only drop to 2 stars when finishing at very low HP (<= 25%)!
          const stars = hpRatioLeft <= 0.25 ? 2 : 3;
          const coinsEarned = (level.rewardCoins || 150) + (stars === 3 ? 80 : 35) + (gRef.bonusCoins || 0);
          gRef.score = finalScore;
          gRef.stars = stars;
          soundManager.stopEngine();
          beastAudio.stopRocketRoar();
          clearCelebrationTimers();
          victoryTimerRef.current = setTimeout(() => {
            setShowHudSettings(false);
            onWinLevel(stage.id, level.levelNumber, finalScore, stars, coinsEarned);
            setResultData({ score: finalScore, coinsEarned, hitBonus, hitsTaken: gRef.player.hitsTaken, stars });
            setPhase('victory');
            // Big green WINNER stamp voice announcer!
            soundManager.playWinnerVoice(Boolean(stage.isFinal));
            // Sequential pop chimes matching the 1–3 animated stars!
            for (let si = 1; si <= stars; si++) {
              starTimersRef.current.push(
                setTimeout(() => soundManager.playStarPop(si), 620 + si * 280)
              );
            }
            // Final Level automatically celebrates & returns straight to the Lobby!
            if (stage.isFinal) {
              autoLobbyTimerRef.current = setTimeout(() => {
                onExitLobby();
              }, 4600);
            }
          }, 750);
        };

        // Transition end-of-level final boss from WAITING -> ENGAGED (warning alert, HP bar — camera & retreat stay unlocked!)
        const engageBoss = (bossUnit) => {
          if (!bossUnit || !bossUnit.alive || bossUnit.aiState === 'ENGAGED') return;
          bossUnit.aiState = 'ENGAGED';
          bossUnit.entered = true;
          bossUnit.active = true;
          g.arenaLocked = false;
          g.bossBannerTimer = 3.2;
          triggerCameraShake(g, 18, 0);
          soundManager.playEnemyWarning();
        };

        if (p.alive) {
          // Matched physics pipeline shared with enemies: knockback decay, tilt spring, slow/poison/stun
          p.slowTimer = Math.max(0, (p.slowTimer || 0) - dt);
          p.stunTimer = Math.max(0, (p.stunTimer || 0) - dt);
          p.poisonTimer = Math.max(0, (p.poisonTimer || 0) - dt);
          p.knockbackVx = (p.knockbackVx || 0) * Math.pow(0.85, dt * 60);
          p.tiltVel = (p.tiltVel || 0) + (-145 * (p.tiltAngle || 0) - 11.5 * (p.tiltVel || 0)) * dt;
          p.tiltAngle = (p.tiltAngle || 0) + p.tiltVel * dt;
          p.jitterX = (p.stunTimer || 0) > 0 ? (Math.random() - 0.5) * 6 : 0;
          p.jitterY = (p.stunTimer || 0) > 0 ? (Math.random() - 0.5) * 2.5 : 0;

          if ((p.poisonTimer || 0) > 0 && p.hp > 2) {
            p.poisonTickTimer = (p.poisonTickTimer || 0) - dt;
            if (p.poisonTickTimer <= 0) {
              p.poisonTickTimer = 0.9;
              p.hp = Math.max(1, p.hp - 2);
              spawnFloatingText(g, p.x, p.y - 68, '-2 ACID', '#a3e635', 14);
            }
          }

          const moveDir = (inputRef.current.right ? 1 : 0) - (inputRef.current.left ? 1 : 0);
          const pMoveScale = (p.slowTimer || 0) > 0 ? 0.68 : 1.0;
          const targetVx = (p.stunTimer || 0) > 0 ? 0 : moveDir * tankStats.moveSpeed * pMoveScale;
          const pWheelR = getTankWheelRadius(progress.selectedTank, false) * (p.scale || 1);
          const arenaMinX = stage.isFinal ? 260 : 95;
          applyTankGroundPhysics(p, targetVx, dt, {
            minX: arenaMinX,
            maxX: g.levelLength - 180,
            halfBase: Math.max(24, 34 * (p.scale || 1)),
            pivotOffsetY: 0,
            wheelR: pWheelR,
            accelLerp: Math.min(1, dt * 12),
            slopeLerp: Math.min(1, dt * 11),
          });
          p.turretAngle = aimRef.current.angle;
          p.recoil = Math.max(0, p.recoil - dt * 36);
          p.hitFlash = Math.max(0, p.hitFlash - dt * 10); // Crisp 100ms offscreen silhouette flash!
          p.invuln = Math.max(0, p.invuln - dt);
          p.domeHitFlash = Math.max(0, (p.domeHitFlash || 0) - dt);
          if ((p.activeDomeTimer || 0) > 0) {
            p.activeDomeElapsed = (p.activeDomeElapsed || 0) + dt;
            p.activeDomeTimer = Math.max(0, p.activeDomeTimer - dt);
            if (p.activeDomeTimer <= 0) {
              // Shield completed its 30s run -> start long 60s reload cooldown!
              p.activeDomeCooldown = ACTIVE_SHIELD_COOLDOWN;
              spawnFloatingText(g, p.x, p.y - 76, 'SHIELD RELOADING', '#fbbf24', 15);
            }
          } else if ((p.activeDomeCooldown || 0) > 0) {
            p.activeDomeCooldown = Math.max(0, p.activeDomeCooldown - dt);
            if (p.activeDomeCooldown <= 0) {
              spawnFloatingText(g, p.x, p.y - 76, 'SHIELD READY!', '#38bdf8', 17);
            }
          }
          if ((p.shieldMax || 0) > 0 && tankStats.shieldCooldown > 0) {
            if ((p.shieldDelay || 0) > 0) {
              p.shieldDelay = Math.max(0, p.shieldDelay - dt);
            } else if (p.shield < p.shieldMax) {
              const regenRate = p.shieldMax / tankStats.shieldCooldown;
              const wasZero = p.shield <= 0;
              p.shield = Math.min(p.shieldMax, p.shield + regenRate * dt);
              if (wasZero && p.shield > 0) p.shieldGlow = Math.max(p.shieldGlow || 0, 0.5);
            }
            const shieldRatio = p.shield / Math.max(1, p.shieldMax);
            const baseGlow = p.shield > 0 ? 0.18 + shieldRatio * 0.24 + Math.sin(g.time * 4) * 0.08 : 0;
            p.shieldGlow = Math.max(baseGlow, (p.shieldGlow || 0) - dt * 2.2);
          } else {
            p.shieldGlow = Math.max(0, (p.shieldGlow || 0) - dt * 2.2);
          }

          // Subtle engine hum tied directly to player tank speed!
          soundManager.updateEngine(Math.abs(p.vx) / Math.max(1, tankStats.moveSpeed), phaseRef.current === 'playing');

          // Terrain & crater-matched dust kick-up from rear bottom wheel touching the ground
          if (Math.abs(p.vx) > 0.5 && Math.random() < Math.min(0.9, dt * (10 + Math.abs(p.vx) * 0.08))) {
            const pThemeId = getSegmentInfo(p.x, stage.id, g.levelLength).themeId;
            const activeCrater = findCraterAtX(p.x, g.craters);
            const cPal = activeCrater ? BIOME_DAMAGE_PALETTES[activeCrater.biomeId] : null;
            const dustPalette = cPal
              ? (activeCrater.kind === 'frost' ? ['#e0f2fe', '#7dd3fc'] : activeCrater.kind === 'acid' && activeCrater.poolTimer > 0 ? ['#a3e635', '#a855f7'] : cPal.dust)
              : pThemeId === 'desert' ? ['#fde68a', '#f59e0b']
              : pThemeId === 'snow' ? ['#ffffff', '#cbd5e1']
              : pThemeId === 'military' ? ['#a8a29e', '#57534e']
              : pThemeId === 'city' ? ['#94a3b8', '#64748b']
              : ['#a16207', '#78350f'];
            const wheelSign = p.vx >= 0 ? -1 : 1;
            const dustX = p.x + Math.cos(p.angle) * (wheelSign * 34 * (p.scale || 1));
            const dustY = groundBaseY + getDeformedTerrainHeight(dustX, stage.id, g.levelLength, g.seed, g.craters) - 2;
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              x: dustX + (Math.random() - 0.5) * 8,
              y: dustY,
              vx: wheelSign * (18 + Math.min(55, Math.abs(p.vx) * 0.28)) + (Math.random() - 0.5) * 18,
              vy: -16 - Math.random() * 24,
              r: (activeCrater ? 3.5 : 2.8) + Math.random() * 3.8,
              color: dustPalette[Math.floor(Math.random() * dustPalette.length)],
              alpha: activeCrater ? 0.72 : 0.62,
              life: 0,
              maxLife: 0.34 + Math.random() * 0.2,
              gravity: 48,
            });
          }

          // Progressive damage states on Player Tank (<70% light grey wisps, <40% thick black smoke + orange sparks!)
          const pHpRatio = p.hp / Math.max(1, p.maxHp);
          const ps = p.scale || 1;
          if (pHpRatio < 0.4 && Math.random() < dt * 13) {
            const isSpark = Math.random() < 0.32;
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: isSpark ? 'spark' : 'smoke',
              x: p.x + (Math.random() - 0.5) * 28 * ps,
              y: groundBaseY + p.y - 36 * ps,
              vx: isSpark ? (Math.random() - 0.5) * 140 : -24 + (Math.random() - 0.5) * 18,
              vy: isSpark ? -90 - Math.random() * 65 : -42 - Math.random() * 24,
              r: isSpark ? 2.6 : 6.5 + Math.random() * 5.5,
              rGrow: isSpark ? 0 : 16,
              color: isSpark ? '#fb923c' : '#18181b',
              alpha: isSpark ? 0.96 : 0.72,
              life: 0,
              maxLife: isSpark ? 0.28 + Math.random() * 0.16 : 0.68 + Math.random() * 0.25,
              gravity: isSpark ? 420 : -18,
            });
          } else if (pHpRatio < 0.7 && Math.random() < dt * 4.5) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'smoke',
              x: p.x + (Math.random() - 0.5) * 22 * ps,
              y: groundBaseY + p.y - 34 * ps,
              vx: -18 + (Math.random() - 0.5) * 12,
              vy: -28 - Math.random() * 14,
              r: 4.5 + Math.random() * 3.5,
              rGrow: 11,
              color: '#94a3b8',
              alpha: 0.45,
              life: 0,
              maxLife: 0.58,
              gravity: -12,
            });
          }

          // Exhaust smoke puffs while moving
          g.exhaustTimer -= dt;
          if (Math.abs(p.vx) > 25 && g.exhaustTimer <= 0) {
            g.exhaustTimer = 0.085;
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              x: p.x - Math.cos(p.angle) * 44 * ps,
              y: groundBaseY + p.y - 24 * ps - Math.sin(p.angle) * 44 * ps,
              vx: -Math.sign(p.vx) * 28 - Math.random() * 20,
              vy: -22 - Math.random() * 18,
              r: 5 + Math.random() * 5,
              color: '#e2e8f0',
              alpha: 0.55,
              life: 0,
              maxLife: 0.45,
              gravity: -18,
            });
          }
        }

        // Final Level: 4 AI Support Ally Tankers trailing behind hero (zero-allocation target lookup!)
        if (Array.isArray(g.allies) && g.allies.length > 0 && p.alive) {
          let nearestEnemy = null;
          let nearestX = Infinity;
          for (let ei = 0; ei < g.enemies.length; ei++) {
            const en = g.enemies[ei];
            if (en.alive && en.x > p.x - 40 && en.x - g.cameraX < w + 260 && en.x < nearestX) {
              nearestX = en.x;
              nearestEnemy = en;
            }
          }
          if (g.boss.alive && g.boss.x > p.x - 40 && g.boss.x - g.cameraX < w + 260 && g.boss.x < nearestX) {
            nearestEnemy = g.boss;
          }
          g.allies.forEach((al, idx) => {
            const desiredX = Math.max(52, p.x - al.slotOffset);
            const dx = desiredX - al.x;
            const maxSpd = Math.max(180, tankStats.moveSpeed * 0.92);
            const targetVx = Math.abs(dx) > 12 ? Math.max(-maxSpd, Math.min(maxSpd, dx * 3.8)) : 0;
            const aWheelR = getTankWheelRadius(al.tankId, false) * (al.scale || 1);
            applyTankGroundPhysics(al, targetVx, dt, {
              minX: 48,
              maxX: Math.max(55, p.x - 76 - idx * 8),
              halfBase: Math.max(20, 28 * (al.scale || 1)),
              pivotOffsetY: 0,
              wheelR: aWheelR,
              accelLerp: Math.min(1, dt * 8),
              slopeLerp: Math.min(1, 0.14 * dt * 60),
            });
            al.recoil = Math.max(0, al.recoil - dt * 30);
            al.exhaustTimer -= dt;
            if (Math.abs(al.vx) > 25 && al.exhaustTimer <= 0) {
              al.exhaustTimer = 0.14;
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: al.x - Math.cos(al.angle) * 38 * (al.scale || 1),
                y: groundBaseY + al.y - 22 * (al.scale || 1),
                vx: -20 - Math.random() * 14,
                vy: -18 - Math.random() * 14,
                r: 4 + Math.random() * 3.5,
                color: '#cbd5e1',
                alpha: 0.42,
                life: 0,
                maxLife: 0.36,
                gravity: -16,
              });
            }
            if (nearestEnemy) {
              const tdx = Math.max(180, nearestEnemy.x - al.x);
              const tdy = (nearestEnemy.y - 28 * (nearestEnemy.scale || 1)) - (al.y - 34 * (al.scale || 1));
              const aimUp = Math.max(-1.05, Math.min(-0.24, Math.atan2(tdy - 120, tdx)));
              al.turretAngle = lerpAngle(al.turretAngle, aimUp, dt * 4.5);
              al.fireTimer -= dt;
              if (al.fireTimer <= 0 && nearestEnemy.x - al.x < w * 1.1) {
                al.fireTimer = 4.2 + idx * 0.55 + Math.random() * 1.1; // Slow support fire!
                al.recoil = 9;
                const grav = 540;
                const flightT = Math.max(0.75, Math.min(1.65, tdx / 430));
                const spreadX = (Math.random() - 0.5) * 165; // Noticeably less accurate than player!
                const vx = (tdx + spreadX) / flightT;
                const vy = (tdy - 0.5 * grav * flightT * flightT) / flightT;
                const mX = al.x + Math.cos(al.turretAngle) * 36 * (al.scale || 1);
                const mY = al.y - 34 * (al.scale || 1) + Math.sin(al.turretAngle) * 36 * (al.scale || 1);
                g.projectiles.push({
                  fromPlayer: true,
                  isAllyShot: true,
                  type: 'ally-support',
                  image: '/assets/vfx/basic-small.webp',
                  effectType: 'none',
                  effect: 'none',
                  trailType: 'puff',
                  knockback: 2,
                  x: mX,
                  y: mY,
                  vx,
                  vy,
                  gravity: grav,
                  damage: al.damage, // Very low 4–6 dmg!
                  blastRadius: 34,
                  radius: 6,
                  color: '#7dd3fc',
                  trailColor: 'rgba(125, 211, 252, 0.72)',
                  trail: [],
                  life: 0,
                });
              }
            } else {
              al.turretAngle = lerpAngle(al.turretAngle, -0.44, dt * 3);
            }
          });
        }

        // Smooth camera follow at all times (including boss fights so player can freely retreat & reposition!)
        const targetCamX = Math.max(0, Math.min(g.levelLength - w + 220, p.x - w * 0.27));
        g.cameraX += (targetCamX - g.cameraX) * Math.min(1, dt * 5.8);

        // End-arena Boss WAITING -> ENGAGED trigger (650px proximity OR visible inside viewport!)
        const isCampaignBossStage = stage.id === 'forest' || stage.id === 'desert' || stage.id === 'snow' || stage.id === 'military' || stage.id === 'city';
        if (g.boss.alive && g.boss.aiState === 'WAITING') {
          const bossDist = Math.abs(g.boss.x - p.x);
          const bossInView = g.boss.x - g.cameraX <= w - 40;
          if (bossDist <= (g.boss.engageDist || 650) || bossInView) {
            engageBoss(g.boss);
          }
        }

        const allEnemies = g.allEnemiesBuf || (g.allEnemiesBuf = []);
        allEnemies.length = 0;
        for (let ei = 0; ei < g.enemies.length; ei++) allEnemies.push(g.enemies[ei]);
        if (g.boss.alive) allEnemies.push(g.boss);
        allEnemies.forEach((e) => {
          if (!e.alive) return;
          const isFinalArenaBoss = e.id === g.boss.id;

          // Halt unspawned regular tankers once the boss gauntlet engages!
          if (!e.active && isCampaignBossStage && g.boss.entered && !e.isBoss) return;

          // Discovery trigger for regular field enemies (final boss waits at bossHomeX = levelLength - 120!)
          if (!isFinalArenaBoss && !e.active && p.x >= e.triggerX) {
            e.active = true;
            if (!e.isMonster && !e.spawnedFromEdge) {
              e.spawnedFromEdge = true;
              e.x = Math.max(e.x, g.cameraX + w + 75);
              e.y = getTerrainHeight(e.x, stage.id, g.levelLength, g.seed);
            }
          }
          if (!e.active) return;

          // Signature ambient effects for Stage 1 Forest Bosses (Toxic Spore vapor / Exhaust flames)
          const bossArchFx = getEnemyArchetype(e.archetypeId);
          if (bossArchFx.emitToxicVapor && Math.random() < dt * 7) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'smoke',
              x: e.x + 28 * e.scale + (Math.random() - 0.5) * 24,
              y: g.groundBaseY + e.y - 78 * e.scale,
              vx: -14 + (Math.random() - 0.5) * 18,
              vy: -34 - Math.random() * 20,
              r: 10 + Math.random() * 7,
              rGrow: 18,
              color: Math.random() < 0.72 ? '#a3e635' : '#4ade80',
              alpha: 0.42,
              life: 0,
              maxLife: 0.9,
              gravity: -14,
            });
          } else if (bossArchFx.emitExhaustFire && Math.random() < dt * 9) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: Math.random() < 0.5 ? 'ember' : 'smoke',
              x: e.x + 42 * e.scale + (Math.random() - 0.5) * 26,
              y: g.groundBaseY + e.y - 120 * e.scale,
              vx: 10 + (Math.random() - 0.5) * 24,
              vy: -48 - Math.random() * 28,
              r: 5 + Math.random() * 8,
              rGrow: 14,
              color: Math.random() < 0.45 ? '#fb923c' : '#27272a',
              alpha: 0.65,
              life: 0,
              maxLife: 0.68,
              gravity: -22,
            });
          }
          // Desert Boss signature ambient VFX (spinning drill sparks / claw orange drips / crusher sand spray)
          if (bossArchFx.hasFrontDrill && Math.abs(e.vx) > 6 && Math.random() < dt * 11) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'ember',
              x: e.x + bossArchFx.hasFrontDrill.x * e.scale,
              y: g.groundBaseY + e.y + bossArchFx.hasFrontDrill.y * e.scale,
              vx: -50 - Math.random() * 70,
              vy: -35 - Math.random() * 45,
              r: 2.2 + Math.random() * 2.0,
              color: Math.random() < 0.5 ? '#fde047' : '#fb923c',
              alpha: 0.92,
              life: 0,
              maxLife: 0.24,
              gravity: 360,
            });
          } else if (bossArchFx.emitOrangeDrip && Math.random() < dt * 6) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'drip',
              x: e.x - (44 + Math.random() * 14) * e.scale,
              y: g.groundBaseY + e.y - 56 * e.scale,
              vx: (Math.random() - 0.5) * 10,
              vy: 24 + Math.random() * 20,
              r: 2.6 + Math.random() * 1.4,
              color: '#fb923c',
              alpha: 0.88,
              life: 0,
              maxLife: 0.45,
              gravity: 420,
            });
          } else if (bossArchFx.hasCrusherRoller && Math.abs(e.vx) > 4 && Math.random() < dt * 10) {
            const isCryoCrusher = Boolean(bossArchFx.emitBlueExhaustFire);
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              x: e.x + bossArchFx.hasCrusherRoller.x * e.scale,
              y: g.groundBaseY + e.y - 8,
              vx: -40 - Math.random() * 40,
              vy: -20 - Math.random() * 25,
              r: 4 + Math.random() * 5,
              color: isCryoCrusher
                ? (Math.random() < 0.5 ? '#e0f2fe' : '#38bdf8')
                : (Math.random() < 0.5 ? '#fcd34d' : '#b45309'),
              alpha: 0.65,
              life: 0,
              maxLife: 0.36,
              gravity: 120,
            });
          }
          // Snow & Military Boss signature ambient VFX (twin saws sparks / cryo vapor / blue stack flames / napalm black smoke)
          if (Array.isArray(bossArchFx.hasTwinIceSaw) && Math.abs(e.vx) > 4 && Math.random() < dt * 12) {
            const saw = bossArchFx.hasTwinIceSaw[Math.random() < 0.5 ? 0 : 1];
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'ember',
              x: e.x + saw.x * e.scale,
              y: g.groundBaseY + e.y + saw.y * e.scale,
              vx: -55 - Math.random() * 75,
              vy: -38 - Math.random() * 42,
              r: 2.2 + Math.random() * 2.2,
              color: saw.sparkColor || (Math.random() < 0.5 ? '#e0f2fe' : '#38bdf8'),
              alpha: 0.94,
              life: 0,
              maxLife: 0.28,
              gravity: 320,
            });
          } else if (bossArchFx.emitNapalmSmoke && Math.random() < dt * 9) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: Math.random() < 0.4 ? 'ember' : 'smoke',
              x: e.x + 36 * e.scale + (Math.random() - 0.5) * 24,
              y: g.groundBaseY + e.y - 86 * e.scale,
              vx: 10 + (Math.random() - 0.5) * 20,
              vy: -42 - Math.random() * 24,
              r: 6 + Math.random() * 7,
              rGrow: 15,
              color: Math.random() < 0.35 ? '#f97316' : '#18181b',
              alpha: 0.68,
              life: 0,
              maxLife: 0.72,
              gravity: -18,
            });
          } else if (bossArchFx.emitCryoVapor && Math.random() < dt * 8) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'smoke',
              x: e.x + 32 * e.scale + (Math.random() - 0.5) * 26,
              y: g.groundBaseY + e.y - 84 * e.scale,
              vx: -12 + (Math.random() - 0.5) * 18,
              vy: -32 - Math.random() * 20,
              r: 9 + Math.random() * 7,
              rGrow: 18,
              color: Math.random() < 0.6 ? '#bae6fd' : '#38bdf8',
              alpha: 0.44,
              life: 0,
              maxLife: 0.85,
              gravity: -16,
            });
          } else if (bossArchFx.emitGreenDrip && Math.random() < dt * 7) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'drip',
              x: e.x - (44 + Math.random() * 14) * e.scale,
              y: g.groundBaseY + e.y - 56 * e.scale,
              vx: (Math.random() - 0.5) * 12,
              vy: 24 + Math.random() * 20,
              r: 2.6 + Math.random() * 1.4,
              color: '#4ade80',
              alpha: 0.9,
              life: 0,
              maxLife: 0.45,
              gravity: 400,
            });
          } else if (bossArchFx.emitBlueExhaustFire && Math.random() < dt * 10) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: Math.random() < 0.55 ? 'ember' : 'smoke',
              x: e.x + 42 * e.scale + (Math.random() - 0.5) * 26,
              y: g.groundBaseY + e.y - 122 * e.scale,
              vx: 10 + (Math.random() - 0.5) * 24,
              vy: -50 - Math.random() * 28,
              r: 5 + Math.random() * 8,
              rGrow: 14,
              color: Math.random() < 0.5 ? '#38bdf8' : '#1e293b',
              alpha: 0.66,
              life: 0,
              maxLife: 0.68,
              gravity: -22,
            });
          }

          const dist = e.x - p.x;
          const eArch = getEnemyArchetype(e.archetypeId || (e.isMonster ? 'monster-final' : e.isBoss ? 'inferno-boss' : 'scout'));
          // 3-layer physics spring-damper recovery:
          //   1. Chassis/Tracks slide (`knockbackVx`, 0 on stationary Final Monster Fortress)
          //   2. Hull pitches (`tiltAngle`) + compresses vertically (`suspCompress`)
          //   3. Turret/Barrel lags behind hull rotation (`turretLagAngle`) before snapping back!
          e.knockbackVx = e.isMonster ? 0 : (e.knockbackVx || 0) * Math.pow(0.85, dt * 60);
          e.tiltVel = (e.tiltVel || 0) + (-145 * (e.tiltAngle || 0) - 11.5 * (e.tiltVel || 0)) * dt;
          e.tiltAngle = (e.tiltAngle || 0) + e.tiltVel * dt;
          e.suspVel = (e.suspVel || 0) + (-210 * (e.suspCompress || 0) - 14.0 * (e.suspVel || 0)) * dt;
          e.suspCompress = Math.max(-4, Math.min(9, (e.suspCompress || 0) + e.suspVel * dt));
          e.turretLagVel = (e.turretLagVel || 0) + (-115 * (e.turretLagAngle || 0) - 9.5 * (e.turretLagVel || 0)) * dt;
          e.turretLagAngle = (e.turretLagAngle || 0) + e.turretLagVel * dt;
          e.hitFlashTimer = Math.max(0, (e.hitFlashTimer || 0) - dt);
          e.hitFlash = e.hitFlashTimer > 0 ? Math.min(1, e.hitFlashTimer / 0.1) : 0;
          e.recoil = Math.max(0, e.recoil - dt * (eArch.recoilDecay || 32));
          // Whole-body firing recoil (8px mini / 14px boss) & upward nose pitch (+0.06 rad) decaying smoothly over ~0.25s
          const recoilDecay = Math.pow(0.03, dt / 0.25);
          e.recoilOffset = (e.recoilOffset || 0) * recoilDecay;
          if (Math.abs(e.recoilOffset) < 0.08) e.recoilOffset = 0;
          e.recoilPitch = (e.recoilPitch || 0) * recoilDecay;
          if (Math.abs(e.recoilPitch) < 0.001) e.recoilPitch = 0;
          e.muzzleFlashTimer = Math.max(0, (e.muzzleFlashTimer || 0) - dt);
          e.fireAnimTimer = Math.max(0, (e.fireAnimTimer || 0) - dt);
          if (Array.isArray(e.muzzleFlashes) && e.muzzleFlashes.length > 0) {
            e.muzzleFlashes = e.muzzleFlashes
              .map((mf) => ({ ...mf, timer: mf.timer - dt }))
              .filter((mf) => mf.timer > 0);
          }

          // Status timers (detect exact thaw moment to shatter glacier cube into crystal shards!)
          const wasFrozen = (e.freezeTimer || 0) > 0;
          e.freezeTimer = Math.max(0, (e.freezeTimer || 0) - dt);
          e.isFrozen = e.freezeTimer > 0;
          if (wasFrozen && e.freezeTimer <= 0 && e.alive) {
            spawnIceShards(g, e.x, groundBaseY + e.y - (e.isMonster ? 54 : 30) * (e.scale || 1), 12, true);
            spawnFloatingText(g, e.x, groundBaseY + e.y - 84 * (e.scale || 1), 'SHATTER!', '#bae6fd', 16);
          }
          e.stunTimer = Math.max(0, (e.stunTimer || 0) - dt);
          e.burnTimer = Math.max(0, (e.burnTimer || 0) - dt);
          e.scorchTimer = Math.max(0, (e.scorchTimer || 0) - dt);
          e.poisonTimer = Math.max(0, (e.poisonTimer || 0) - dt);
          e.poisonWobbleTimer = Math.max(0, (e.poisonWobbleTimer || 0) - dt);
          e.skidJitter = Math.max(0, (e.skidJitter || 0) - dt);

          // Tight high-frequency shiver (±1.5px at 45Hz) when Frozen, plus Stun / Turbo skid jitter
          let jx = 0;
          let jy = 0;
          if (e.stunTimer > 0) {
            jx = (Math.random() - 0.5) * 8;
            jy = (Math.random() - 0.5) * 3;
          } else if (e.skidJitter > 0) {
            jx = (Math.random() - 0.5) * 6;
          } else if (e.freezeTimer > 0) {
            jx = Math.sin(g.time * Math.PI * 2 * 45) * 1.5;
          }
          e.jitterX = jx;
          e.jitterY = jy;

          // Drifting snowflake particles while Frozen!
          if (e.freezeTimer > 0 && Math.random() < dt * 11) {
            const spanX = e.isMonster ? 58 : 34;
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'snowflake',
              x: e.x + (Math.random() - 0.5) * spanX * 2,
              y: groundBaseY + e.y - (e.isMonster ? 120 : 62) - Math.random() * 14,
              vx: (Math.random() - 0.5) * 18,
              vy: 26 + Math.random() * 24,
              swayPhase: Math.random() * Math.PI * 2,
              r: 2.5 + Math.random() * 2.5,
              color: '#e0f2fe',
              alpha: 0.9,
              life: 0,
              maxLife: 0.85 + Math.random() * 0.4,
              gravity: 10,
            });
          }

          // Continuous front spiked iron roller phase (spins EVEN while WAITING / idling; freezes solidly under Frost!)
          if (e.isMegaBoss && bossArchFx.hasSpikedRoller) {
            if ((e.freezeTimer || 0) <= 0) {
              e.rollerPhase = (e.rollerPhase || 0) + (Math.abs(e.vx) * 0.14 + 0.12) * dt * 8;
            }
            if (Array.isArray(e.barrelRecoils)) {
              const bDecay = Math.pow(0.03, dt / 0.22);
              for (let bi = 0; bi < e.barrelRecoils.length; bi++) {
                e.barrelRecoils[bi] = e.barrelRecoils[bi] * bDecay;
                if (e.barrelRecoils[bi] < 0.1) e.barrelRecoils[bi] = 0;
              }
            }
            if (Array.isArray(e.podFlashes) && e.podFlashes.length > 0) {
              e.podFlashes = e.podFlashes
                .map((pf) => ({ ...pf, timer: pf.timer - dt }))
                .filter((pf) => pf.timer > 0);
            }
            // Ground-contact sparks & dirt clods where front spiked roller meets terrain!
            if (e.x >= g.cameraX - 180 && e.x <= g.cameraX + w + 260 && Math.random() < dt * (Math.abs(e.vx) > 4 ? 14 : 6)) {
              const rx = e.x + bossArchFx.hasSpikedRoller.x * (e.scale || 1) + (Math.random() - 0.5) * 38;
              const ry = groundBaseY + getDeformedTerrainHeight(rx, stage.id, g.levelLength, g.seed, g.craters) - 2;
              const isSpark = Math.random() < 0.45;
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: isSpark ? 'ember' : undefined,
                x: rx,
                y: ry,
                vx: -45 - Math.random() * 65,
                vy: (isSpark ? -45 : -26) - Math.random() * 35,
                r: isSpark ? 2.2 + Math.random() * 1.8 : 3.2 + Math.random() * 3.0,
                color: isSpark ? (Math.random() < 0.5 ? '#fde047' : '#fb923c') : '#78350f',
                alpha: isSpark ? 0.94 : 0.72,
                life: 0,
                maxLife: isSpark ? 0.24 : 0.36,
                gravity: 340,
              });
            }
          }

          // WAITING state: Final boss holds position at end arena (bossHomeX) with idle vibration, exhaust smoke & scanning turret!
          if (isFinalArenaBoss && e.aiState === 'WAITING') {
            const wRig = getVehicleRig(e.archetypeId, true);
            const effDrawW = (eArch.drawHeight || 118) * (e.scale || wRig.spriteScale || 1);
            const halfBase = Math.max(24, effDrawW * (wRig.wheelXSpanRatio || 0.42) * 0.5);
            const effWheelR = Math.max(6, effDrawW * (wRig.wheelRadiusRatio || 0.05) || getEnemyWheelRadius(e.archetypeId, true) * (e.scale || 1));
            e.knockbackVx = 0;
            e.vx = 0;
            e.x = e.homeX ?? e.x;
            if (e.isMonster) {
              e.angle = 0;
              e.y = getDeformedTerrainHeight(e.x, stage.id, g.levelLength, g.seed, g.craters);
            } else {
              applyTankGroundPhysics(e, 0, dt, {
                minX: e.homeX ?? e.x,
                maxX: e.homeX ?? e.x,
                halfBase,
                pivotOffsetY: wRig.pivotOffsetY || 0,
                wheelR: effWheelR,
                accelLerp: 1,
                slopeLerp: Math.min(1, 0.15 * dt * 60),
              });
            }
            // Engine idle vibration (±0.5px at 24 rad/s handled once inside tankRenderer.js when vx === 0)
            if (e.freezeTimer > 0) {
              e.jitterX = Math.sin(g.time * Math.PI * 2 * 45) * 1.5;
              e.jitterY = 0;
            } else {
              e.jitterX = 0;
              e.jitterY = 0;
              // Turret slowly tracks/scans toward the hero's direction
              const aimTarget = Math.atan2((p.y - 24) - (e.y - 52 * (e.scale || 1)), p.x - e.x);
              const scanOffset = Math.sin(g.time * 1.15) * 0.08;
              e.turretAngle = lerpAngle(e.turretAngle, aimTarget + scanOffset, dt * 2.2);
            }
            // Periodic idling exhaust smoke puffs when approaching/in view
            e.idleExhaustTimer = (e.idleExhaustTimer ?? 0.5) - dt;
            if (e.idleExhaustTimer <= 0 && e.x >= g.cameraX - 120 && e.x <= g.cameraX + w + 260) {
              e.idleExhaustTimer = 0.28 + Math.random() * 0.18;
              const exh = eArch.exhaustAnchor || { x: 34, y: -64 };
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: 'smoke',
                x: e.x + exh.x * (e.scale || 1) + (Math.random() - 0.5) * 8,
                y: groundBaseY + e.y + exh.y * (e.scale || 1),
                vx: 10 + Math.random() * 14,
                vy: -30 - Math.random() * 18,
                r: 5 + Math.random() * 4.5,
                rGrow: 12,
                color: Math.random() < 0.5 ? '#64748b' : '#334155',
                alpha: 0.48,
                life: 0,
                maxLife: 0.65 + Math.random() * 0.2,
                gravity: -16,
              });
            }
            return;
          }

          // Stationary Final Monster Tank NEVER slides off its fortified spot!
          // Exact 2.0s Frost freeze pauses vx, turret tracking & firing completely until timer hits 0!
          const moveScale = e.freezeTimer > 0 ? 0 : 1.0;
          if (e.isMonster || e.freezeTimer > 0) {
            e.vx = 0;
            if (e.isMonster) {
              e.angle = 0;
              e.trackOffset = 0;
              e.wheelAngle = 0;
              e.wheelPhase = 0;
            } else {
              e.knockbackVx = 0;
              e.y = getDeformedTerrainHeight(e.x, stage.id, g.levelLength, g.seed, g.craters);
            }
          } else {
            const baseDist = e.preferredDist || (e.isBoss ? Math.min(440, w * 0.48) : 330 + e.variant * 65);
            const desiredDist = Math.round(baseDist * (0.9 + vpScale * 0.25));
            let targetVx = 0;
            if (e.stunTimer <= 0) {
              if (e.isBoss && !e.isMegaBoss && e.bossSkill === 'blitz-charge' && e.bossSkillStage === 'active') {
                // Supernatural Blitz Charge: high-speed forward rush!
                targetVx = -e.speed * (e.bossPhase === 2 ? 2.15 : 1.85) * moveScale;
              } else if (e.isBoss && !e.isMegaBoss && e.bossSkillStage === 'windup') {
                // Brief menacing brace during skill windup
                targetVx = e.bossSkill === 'blitz-charge' ? e.speed * 0.25 * moveScale : 0;
              } else {
                // Continuous alive tank weaving (forward charge + tactical reverse!) so bosses NEVER stall like statues!
                const patrolWave = e.isBoss
                  ? Math.sin(g.time * (1.05 + e.variant * 0.16) + (e.homeX || 0) * 0.001)
                  : 0;
                const phaseSpeedBoost = e.isBoss && e.bossPhase === 2 ? 1.18 : 1.0;
                const dynDist = desiredDist + patrolWave * (e.isBoss ? 140 : 0);
                if (dist > dynDist + 22) targetVx = -e.speed * phaseSpeedBoost * moveScale;
                else if (dist < dynDist - 24) targetVx = e.speed * (e.isBoss ? 0.92 : 0.42) * phaseSpeedBoost * moveScale;
                else if (e.isBoss) targetVx = patrolWave * e.speed * 0.7 * phaseSpeedBoost * moveScale;
              }
            }
            const minPlayerGap = Math.round((p.scale || 1) * 90 + (e.scale || 1) * 65);
            // Unified hero-matched movement & two-point slope physics from VEHICLE_RIGS!
            const eRig = getVehicleRig(e.archetypeId, e.isBoss);
            const effDrawW = (eArch.drawHeight || (e.isBoss ? 114 : 78)) * (e.scale || eRig.spriteScale || 1);
            const halfBase = Math.max(24, effDrawW * (eRig.wheelXSpanRatio || 0.56) * 0.5);
            const effWheelR = Math.max(6, effDrawW * (eRig.wheelRadiusRatio || 0.08) || getEnemyWheelRadius(e.archetypeId, e.isBoss) * (e.scale || 1));
            const totalVx = applyTankGroundPhysics(e, targetVx, dt, {
              minX: p.x + minPlayerGap,
              maxX: g.levelLength - 110,
              halfBase,
              pivotOffsetY: eRig.pivotOffsetY || 0,
              wheelR: effWheelR,
              accelLerp: Math.min(1, (e.isBoss ? 0.08 : 0.1) * dt * 60),
              slopeLerp: Math.min(1, (e.isBoss ? 0.15 : 0.16) * dt * 60),
            });

            // Continuous diesel ENGINE EXHAUST smoke on EVERY active boss tank (faster/darker while driving or charging!)
            if (e.isBoss && e.x >= g.cameraX - 160 && e.x <= g.cameraX + w + 220) {
              const exhRate = Math.abs(totalVx) > 10 || e.warningTimer > 0 ? 13 : 5.5;
              if (Math.random() < dt * exhRate) {
                const exh = eArch.exhaustAnchor || { x: 38, y: -68 };
                const es = e.scale || 1;
                const chargingBoost = e.warningTimer > 0;
                pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                  kind: 'smoke',
                  x: e.x + exh.x * es + (Math.random() - 0.5) * 10,
                  y: groundBaseY + e.y + exh.y * es,
                  vx: 14 + Math.random() * 20 - Math.sign(totalVx || -1) * 12,
                  vy: -36 - Math.random() * 24 - (chargingBoost ? 14 : 0),
                  r: (chargingBoost ? 7.5 : 5.5) + Math.random() * 5,
                  rGrow: 15,
                  color: chargingBoost ? (eArch.muzzleFlashColor || '#f97316') : (Math.random() < 0.55 ? '#18181b' : '#475569'),
                  alpha: chargingBoost ? 0.68 : 0.56,
                  life: 0,
                  maxLife: 0.62 + Math.random() * 0.25,
                  gravity: -20,
                });
              }
            }

            // Dense billowing rear-tread dust clouds + flying dirt/sand/snow/spark clods whenever moving!
            if (Math.abs(totalVx) > 0.25 && e.x >= g.cameraX - 120 && e.x <= g.cameraX + w + 160 && Math.random() < Math.min(0.95, dt * ((e.isBoss ? 18 : 10) + Math.abs(totalVx) * 0.1))) {
              const eThemeId = getSegmentInfo(e.x, stage.id, g.levelLength).themeId;
              const eCrater = findCraterAtX(e.x, g.craters);
              const ecPal = eCrater ? BIOME_DAMAGE_PALETTES[eCrater.biomeId] : null;
              const eDust = ecPal
                ? ecPal.dust
                : eThemeId === 'desert' ? ['#fcd34d', '#b45309', '#94a3b8']
                : eThemeId === 'snow' ? ['#f1f5f9', '#cbd5e1', '#94a3b8']
                : eThemeId === 'military' ? ['#78716c', '#57534e', '#94a3b8']
                : eThemeId === 'city' ? ['#38bdf8', '#64748b', '#e879f9']
                : ['#78350f', '#15803d', '#94a3b8'];
              const wheelSign = totalVx >= 0 ? -1 : 1;
              const ex = e.x + Math.cos(e.angle) * (wheelSign * (e.isBoss ? 48 : 30) * (e.scale || 1));
              const isClod = Math.random() < 0.34;
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: isClod ? undefined : 'smoke',
                x: ex + (Math.random() - 0.5) * 14,
                y: groundBaseY + getDeformedTerrainHeight(ex, stage.id, g.levelLength, g.seed, g.craters) - 3,
                vx: wheelSign * (28 + Math.min(72, Math.abs(totalVx) * 0.36)) + (Math.random() - 0.5) * 20,
                vy: (isClod ? -48 : -18) - Math.random() * 26,
                r: isClod ? 2.2 + Math.random() * 2.4 : (e.isBoss ? 6.5 : 3.8) + Math.random() * 4.8,
                rGrow: isClod ? 0 : 10,
                color: eDust[Math.floor(Math.random() * eDust.length)],
                alpha: isClod ? 0.94 : (eCrater ? 0.72 : 0.62),
                life: 0,
                maxLife: isClod ? 0.44 : 0.46 + Math.random() * 0.2,
                gravity: isClod ? 380 : 18,
              });
            }
          }

          // Progressive enemy damage states: <70% light grey wisps, <40% steady thick black smoke + orange sparks!
          const eHpRatio = e.hp / Math.max(1, e.maxHp);
          if (eHpRatio < 0.4 && Math.random() < dt * 13) {
            const windVx = -24 + Math.sin(g.time * 1.4) * 8;
            const spawnY = groundBaseY + e.y - (e.isMonster ? 115 : 44);
            const isSpark = Math.random() < 0.34;
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: isSpark ? 'spark' : 'smoke',
              x: e.x + (Math.random() - 0.5) * (e.isMonster ? 62 : 28),
              y: spawnY,
              vx: isSpark ? (Math.random() - 0.5) * 150 : windVx + (Math.random() - 0.5) * 18,
              vy: isSpark ? -95 - Math.random() * 65 : -42 - Math.random() * 24,
              r: isSpark ? 2.5 : 6.5 + Math.random() * 5.5,
              rGrow: isSpark ? 0 : 17,
              color: isSpark ? (Math.random() < 0.5 ? '#fde047' : '#fb923c') : (Math.random() < 0.55 ? '#18181b' : '#334155'),
              alpha: isSpark ? 0.96 : 0.76,
              life: 0,
              maxLife: isSpark ? 0.32 + Math.random() * 0.16 : 0.78 + Math.random() * 0.32,
              gravity: isSpark ? 440 : -18,
            });
          } else if (eHpRatio < 0.7 && Math.random() < dt * 4.5) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'smoke',
              x: e.x + (Math.random() - 0.5) * (e.isMonster ? 46 : 22),
              y: groundBaseY + e.y - (e.isMonster ? 102 : 40),
              vx: -18 + (Math.random() - 0.5) * 14,
              vy: -28 - Math.random() * 14,
              r: 4.5 + Math.random() * 3.5,
              rGrow: 11,
              color: '#94a3b8',
              alpha: 0.45,
              life: 0,
              maxLife: 0.62,
              gravity: -12,
            });
          }

          // Burn DoT (every 0.5s for 3s) + visual-only scorch plumes (basic-large / nuke) — rising embers & dark smoke!
          if (e.burnTimer > 0 || (e.scorchTimer || 0) > 0) {
            const windVx = -24 + Math.sin(g.time * 1.4) * 8;
            if (Math.random() < dt * 16) {
              const isSmoke = Math.random() < 0.48;
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: isSmoke ? 'smoke' : 'ember',
                x: e.x + (Math.random() - 0.5) * (e.isMonster ? 70 : 34),
                y: groundBaseY + e.y - (e.isMonster ? 105 : 38),
                vx: windVx + (Math.random() - 0.5) * 24,
                vy: isSmoke ? -48 - Math.random() * 30 : -85 - Math.random() * 55,
                r: isSmoke ? 7 + Math.random() * 6 : 2.6 + Math.random() * 2.2,
                rGrow: isSmoke ? 18 : 0,
                color: isSmoke
                  ? (Math.random() < 0.5 ? '#18181b' : '#3f3f46')
                  : (Math.random() < 0.45 ? '#fef08a' : '#f97316'),
                alpha: isSmoke ? 0.74 : 0.96,
                life: 0,
                maxLife: isSmoke ? 0.78 + Math.random() * 0.38 : 0.46 + Math.random() * 0.25,
                gravity: -24,
              });
            }
          }
          if (e.burnTimer > 0) {
            e.burnTickTimer = (e.burnTickTimer || 0) - dt;
            if (e.burnTickTimer <= 0) {
              e.burnTickTimer = 0.5;
              const lvlScale = g.levelDamageScale || 1.0;
              const burnPct = 0.04 + (level.levelNumber - 1) * 0.005; // 4% -> 6% of target max HP per tick
              const burnCap = Math.round(Math.max(80, 120 * lvlScale));
              const bDmg = Math.min(burnCap, Math.max(8, Math.round(e.maxHp * burnPct * (e.isMonster ? 0.5 : 1))));
              e.hp = Math.max(0, e.hp - bDmg);
              e.hitFlashTimer = 0.08;
              e.hitFlashColor = '#fb923c';
              spawnFloatingText(g, e.x, groundBaseY + e.y - (e.isMonster ? 142 : 68) * (e.scale || 1), `-${bDmg} 🔥`, '#fb923c', 16);
            }
          }

          // Poison DoT (every 0.5s for 3s) + swirling toxic gas, popping bubbles & dripping acid streaks!
          if (e.poisonTimer > 0) {
            e.poisonTickTimer = (e.poisonTickTimer || 0) - dt;
            if (Math.random() < dt * 2.8) {
              spawnPoisonGasBurst(g, e, groundBaseY, 1);
            }
            if (Math.random() < dt * 8) {
              // Rising glossy popping slime bubble
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: 'bubble',
                x: e.x + (Math.random() - 0.5) * (e.isMonster ? 76 : 42),
                y: groundBaseY + e.y - (e.isMonster ? 48 : 24) - Math.random() * 14,
                vx: (Math.random() - 0.5) * 14,
                vy: -28 - Math.random() * 20,
                r: 3.5 + Math.random() * 3.8,
                color: Math.random() < 0.65 ? '#a3e635' : '#c084fc',
                alpha: 0.88,
                life: 0,
                maxLife: 0.58 + Math.random() * 0.36,
                gravity: -8,
              });
            }
            if (Math.random() < dt * 6.5) {
              // Dripping acid streak falling off the lower hull onto the terrain
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: 'drip',
                x: e.x + (Math.random() - 0.5) * (e.isMonster ? 72 : 44),
                y: groundBaseY + e.y - (e.isMonster ? 30 : 18),
                vx: (Math.random() - 0.5) * 6,
                vy: 18 + Math.random() * 16,
                r: 3 + Math.random() * 1.8,
                color: '#84cc16',
                alpha: 0.9,
                life: 0,
                maxLife: 0.42 + Math.random() * 0.18,
                gravity: 460,
              });
            }
            if (e.poisonTickTimer <= 0) {
              e.poisonTickTimer = 0.5;
              const lvlScale = g.levelDamageScale || 1.0;
              const pCap = Math.round(Math.max(70, 110 * lvlScale));
              const pDmg = Math.min(pCap, Math.max(8, Math.round((e.maxHp * 0.045 + tankStats.standardDamage * 0.1 * lvlScale) * (e.isMonster ? 0.5 : 1))));
              e.hp = Math.max(0, e.hp - pDmg);
              e.hitFlashTimer = 0.08;
              e.hitFlashColor = '#a3e635';
              e.poisonWobbleTimer = 0.24; // Brief green hull wobble pulse on corrosive tick!
              spawnFloatingText(g, e.x, groundBaseY + e.y - (e.isMonster ? 142 : 68) * (e.scale || 1), `-${pDmg} ☠`, '#a3e635', 16);
            }
          }
          e.armorShredTimer = Math.max(0, (e.armorShredTimer || 0) - dt);

          // Handle death from DoT ticks (Burn / Poison)
          if (e.hp <= 0 && e.alive) {
            e.alive = false;
            const isFinalTarget = e.id === g.boss.id;
            g.score += isFinalTarget ? level.rewardScore : e.isBoss ? 250 : 50 + stage.stageIndex * 15;
            spawnDestructionBlast(g, e, groundBaseY);
            beastAudio.playDetonation({
              missileType: e.isBoss || e.isMonster ? 'boss' : 'heavy',
              biomeId: getSegmentInfo(e.x, stage.id, g.levelLength).themeId,
              pan: Math.max(-0.9, Math.min(0.9, ((e.x - g.cameraX) / Math.max(1, w)) * 1.8 - 0.9)),
              intensity: e.isBoss || e.isMonster ? 1.3 : 1.0,
            });
            if (isFinalTarget) {
              triggerVictoryIfBossDefeated(g, e);
            }
            return;
          }

          if (!e.alive || e.stunTimer > 0 || e.freezeTimer > 0) return;

          // Reload cadence runs normally once unfrozen (completely locked while freezeTimer > 0)
          const reloadDt = dt * (e.isBoss && e.bossPhase === 2 ? 1.24 : 1.0);

          // Supernatural Boss Phase II Awakening & Signature Action Skills (every level boss!)
          if (e.isBoss && !e.isMonster && !e.isMegaBoss && e.aiState === 'ENGAGED') {
            if (e.bossPhase === 1 && e.hp / Math.max(1, e.maxHp) <= 0.5) {
              e.bossPhase = 2;
              e.bossSkillCooldown = Math.min(e.bossSkillCooldown ?? 1.2, 0.8);
              triggerCameraShake(g, 15, 0);
              soundManager.playEnemyWarning();
              spawnFloatingText(g, e.x, groundBaseY + e.y - 120 * (e.scale || 1), '⚡ PHASE II: AWAKENED!', '#e879f9', 22);
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                isRing: true,
                x: e.x,
                y: groundBaseY + e.y - 36 * (e.scale || 1),
                r: 18,
                maxR: 155 * (e.scale || 1),
                color: '#e879f9',
                alpha: 0.92,
                life: 0,
                maxLife: 0.48,
              });
            }

            // Ambient supernatural Phase II aura sparks
            if (e.bossPhase === 2 && Math.random() < dt * 10 && e.x >= g.cameraX - 160 && e.x <= g.cameraX + w + 200) {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: 'ember',
                x: e.x + (Math.random() - 0.5) * 90 * (e.scale || 1),
                y: groundBaseY + e.y - 16 - Math.random() * 64 * (e.scale || 1),
                vx: (Math.random() - 0.5) * 45,
                vy: -55 - Math.random() * 45,
                r: 2.5 + Math.random() * 2.5,
                color: Math.random() < 0.5 ? '#e879f9' : '#f43f5e',
                alpha: 0.9,
                life: 0,
                maxLife: 0.45 + Math.random() * 0.25,
                gravity: -25,
              });
            }

            if (e.bossSkillStage === 'idle') {
              e.bossSkillCooldown = (e.bossSkillCooldown ?? 3.2) - reloadDt;
              if (e.bossSkillCooldown <= 0 && p.alive && Math.abs(e.x - p.x) < w * 1.15) {
                const skills = ['blitz-charge', 'meteor-salvo', 'titan-shockwave'];
                const chosen = skills[(e.bossSkillIdx || 0) % skills.length];
                e.bossSkillIdx = (e.bossSkillIdx || 0) + 1;
                e.bossSkill = chosen;
                e.bossSkillStage = 'windup';
                e.bossSkillTimer = e.bossPhase === 2 ? 0.55 : 0.72;
                e.bossBlitzHitDone = false;
                e.bossSkillLabel =
                  chosen === 'blitz-charge'
                    ? '⚡ BLITZ CHARGE'
                    : chosen === 'meteor-salvo'
                    ? '☄️ METEOR SALVO'
                    : '💥 TITAN SHOCKWAVE';
                spawnFloatingText(g, e.x, groundBaseY + e.y - 108 * (e.scale || 1), e.bossSkillLabel, '#fbbf24', 19);
              }
            } else if (e.bossSkillStage === 'windup') {
              e.bossSkillTimer -= dt;
              if (Math.random() < dt * 22) {
                const ang = Math.random() * Math.PI * 2;
                const rad = 55 + Math.random() * 35;
                pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                  x: e.x + Math.cos(ang) * rad,
                  y: groundBaseY + e.y - 36 * (e.scale || 1) + Math.sin(ang) * rad * 0.6,
                  vx: -Math.cos(ang) * 90,
                  vy: -Math.sin(ang) * 60,
                  r: 3 + Math.random() * 2.5,
                  color: e.bossPhase === 2 ? '#e879f9' : '#fbbf24',
                  alpha: 0.92,
                  life: 0,
                  maxLife: 0.28,
                  gravity: 0,
                });
              }
              if (e.bossSkillTimer <= 0) {
                e.bossSkillStage = 'active';
                if (e.bossSkill === 'blitz-charge') {
                  e.bossSkillTimer = 0.85;
                  triggerCameraShake(g, 10, Math.PI);
                } else if (e.bossSkill === 'meteor-salvo') {
                  e.bossSkillTimer = 0.35;
                  const salvoCount = e.bossPhase === 2 ? 5 : 3;
                  const muzzle = getEnemyMuzzleWorld(e, 0);
                  for (let si = 0; si < salvoCount; si++) {
                    const spread = si - (salvoCount - 1) / 2;
                    const sShot = computeEnemyShot(e, p.x + spread * 115, p.y - 18, 0);
                    const svx = sShot.vx;
                    const svy = sShot.vy - 90 - Math.abs(spread) * 35;
                    g.projectiles.push({
                      fromPlayer: false,
                      type: 'boss',
                      enemyArchetypeId: e.archetypeId,
                      image: e.bossPhase === 2 ? '/assets/vfx/missile-multi.webp' : '/assets/vfx/missile-heavy.webp',
                      effectType: eArch.projectile?.effect || 'burn',
                      effect: eArch.projectile?.effect || 'burn',
                      trailType: e.bossPhase === 2 ? 'neon' : 'fire',
                      knockback: 11,
                      x: muzzle.x,
                      y: muzzle.y,
                      vx: svx,
                      vy: svy,
                      gravity: sShot.grav,
                      damage: Math.max(5, Math.round((e.hitDamage || 8) * 0.72)),
                      blastRadius: 50,
                      radius: 10.5,
                      color: e.bossPhase === 2 ? '#e879f9' : '#fb923c',
                      trailColor: e.bossPhase === 2 ? 'rgba(232, 121, 249, 0.9)' : 'rgba(249, 115, 22, 0.9)',
                      trail: [],
                      life: 0,
                    });
                  }
                  e.muzzleFlashTimer = MUZZLE_FLASH_SEC;
                  e.recoilOffset = 14;
                  e.recoilPitch = 0.08;
                  triggerCameraShake(g, 14, Math.PI);
                  soundManager.playFire('heavy');
                } else if (e.bossSkill === 'titan-shockwave') {
                  e.bossSkillTimer = 0.4;
                  triggerCameraShake(g, 16, Math.PI);
                  soundManager.playFire('heavy');
                  pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                    isRing: true,
                    x: e.x,
                    y: groundBaseY + e.y - 16,
                    r: 18,
                    maxR: 180 * (e.scale || 1),
                    color: e.bossPhase === 2 ? '#f43f5e' : '#f97316',
                    alpha: 0.95,
                    life: 0,
                    maxLife: 0.45,
                  });
                  const waveCount = e.bossPhase === 2 ? 2 : 1;
                  for (let wi = 0; wi < waveCount; wi++) {
                    g.projectiles.push({
                      fromPlayer: false,
                      type: 'boss',
                      enemyArchetypeId: e.archetypeId,
                      image: '/assets/vfx/missile-electric.webp',
                      effectType: 'stun',
                      effect: 'none',
                      trailType: 'electric',
                      knockback: 18,
                      x: e.x - 45 * (e.scale || 1),
                      y: e.y - 26,
                      vx: -(460 + wi * 110),
                      vy: -115 - wi * 55,
                      gravity: 260,
                      damage: Math.max(6, Math.round((e.hitDamage || 8) * 0.9)),
                      blastRadius: 56,
                      radius: 11.5,
                      color: '#38bdf8',
                      trailColor: 'rgba(56, 189, 248, 0.92)',
                      trail: [],
                      life: 0,
                    });
                  }
                }
              }
            } else if (e.bossSkillStage === 'active') {
              e.bossSkillTimer -= dt;
              if (e.bossSkill === 'blitz-charge') {
                if (Math.random() < dt * 28) {
                  pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                    kind: 'ember',
                    x: e.x + 30 * (e.scale || 1),
                    y: groundBaseY + e.y - 24 * (e.scale || 1),
                    vx: 95 + Math.random() * 60,
                    vy: -25 - Math.random() * 35,
                    r: 4 + Math.random() * 3,
                    color: e.bossPhase === 2 ? '#e879f9' : '#f97316',
                    alpha: 0.9,
                    life: 0,
                    maxLife: 0.32,
                    gravity: 0,
                  });
                }
                if (!e.bossBlitzHitDone && p.alive && Math.abs(e.x - p.x) < 135 * (e.scale || 1)) {
                  e.bossBlitzHitDone = true;
                  p.knockbackVx = -240;
                  p.tiltVel = (p.tiltVel || 0) - 3.2;
                  triggerCameraShake(g, 16, Math.PI);
                  if ((p.activeDomeTimer || 0) <= 0 && p.invuln <= 0) {
                    const ramDmg = Math.max(6, Math.round((e.hitDamage || 8) * 0.85));
                    p.hp = Math.max(0, p.hp - ramDmg);
                    p.hitFlash = 1;
                    p.invuln = 0.45;
                    spawnFloatingText(g, p.x, groundBaseY + p.y - 72, `-${ramDmg} RAM!`, '#fb7185', 18);
                  } else {
                    spawnFloatingText(g, p.x, groundBaseY + p.y - 72, 'SHIELDED!', '#38bdf8', 16);
                  }
                }
              }
              if (e.bossSkillTimer <= 0) {
                e.bossSkillStage = 'idle';
                e.bossSkill = null;
                e.bossSkillLabel = '';
                e.bossSkillCooldown = e.bossPhase === 2 ? 3.2 : 4.6;
              }
            }
          }

          // Keep enemy barrel aimed along predicted launch angle when charging/firing
          if (e.warningTarget?.launchAngle !== undefined) {
            e.turretAngle = lerpAngle(e.turretAngle, e.warningTarget.launchAngle, dt * 12);
          } else {
            e.turretAngle = lerpAngle(e.turretAngle, Math.PI + (e.isMonster ? 0.48 : 0.35), dt * 6);
          }

          // Independent Simultaneous Combat Channels for Final Mega-Boss:
          //   Channel 3 (Cannon Salvo): staggered 4-barrel plasma recoil [0..3] with 10px kickback & +0.05 rad pitch
          //   Channel 4 (Pod Queue): non-blocking sequential missile queue across all 4 pods (90-130ms stagger!)
          if (e.isMegaBoss && e.aiState === 'ENGAGED' && p.alive && dist < w * 1.1 && dist > -80) {
            e.barrelCooldown = (e.barrelCooldown ?? 0.5) - reloadDt;
            if (e.barrelCooldown <= 0) {
              const bIdx = (e.barrelNextIdx || 0) % 4;
              e.barrelNextIdx = (bIdx + 1) % 4;
              e.barrelCooldown = 0.68 + Math.random() * 0.22; // Continuous staggered quad pressure!
              const shot = computeEnemyShot(e, p.x + (Math.random() - 0.5) * 140, p.y - 18, 0);
              const mz = getEnemyMuzzleWorld(e, bIdx);
              const ang = Math.atan2(shot.vy, shot.vx);
              g.projectiles.push({
                fromPlayer: false,
                type: 'boss',
                enemyArchetypeId: e.archetypeId,
                image: '/assets/vfx/missile-heavy.webp',
                effectType: 'burn',
                effect: 'burn',
                trailType: 'fire',
                knockback: 6,
                x: mz.x,
                y: mz.y,
                vx: shot.vx,
                vy: shot.vy,
                gravity: shot.grav,
                damage: e.hitDamage || 3, // Very low dmg per shot for 5-tanker finale!
                blastRadius: 48,
                radius: 10.5,
                color: '#fb923c',
                trailColor: 'rgba(249, 115, 22, 0.9)',
                trail: [],
                life: 0,
              });
              if (Array.isArray(e.barrelRecoils)) e.barrelRecoils[bIdx] = 10; // Per-barrel 10px kickback!
              e.recoilOffset = 10;
              e.recoilPitch = 0.05;
              e.muzzleFlashTimer = MUZZLE_FLASH_SEC;
              e.muzzleFlashAngle = ang;
              e.muzzleFlashes = [...(e.muzzleFlashes || []), { muzzleIdx: bIdx, angle: ang, timer: MUZZLE_FLASH_SEC }];
              soundManager.playFire('heavy');
            }

            // Channel 4: Sequential 4-pod missile queue (podTopLeft, podTopRight, podMidLeft, podMidRight)
            e.podVolleyTimer = (e.podVolleyTimer ?? 2.2) - reloadDt;
            if (e.podVolleyTimer <= 0 && (!e.missileQueue || e.missileQueue.length === 0)) {
              e.podVolleyTimer = 4.2 + Math.random() * 1.2;
              const podOrder = ['podTopLeft', 'podTopRight', 'podMidLeft', 'podMidRight'];
              e.missileQueue = [];
              for (let mi = 0; mi < 8; mi++) {
                e.missileQueue.push({
                  podId: podOrder[mi % 4],
                  delay: mi * (0.095 + Math.random() * 0.03), // 95–125ms sequential stagger!
                  angleSpread: (mi - 3.5) * 0.06,
                  speed: 0.94 + (mi % 3) * 0.06,
                });
              }
            }
            if (Array.isArray(e.missileQueue) && e.missileQueue.length > 0) {
              for (let qi = e.missileQueue.length - 1; qi >= 0; qi--) {
                const item = e.missileQueue[qi];
                item.delay -= dt;
                if (item.delay <= 0) {
                  e.missileQueue.splice(qi, 1);
                  const pm = getEnemyPodWorld(e, item.podId);
                  const pShot = computeEnemyShot(e, p.x + (Math.random() - 0.5) * 160, p.y - 22, 0);
                  const launchVx = pShot.vx * item.speed * 0.92;
                  const launchVy = pShot.vy - 95 - Math.abs(item.angleSpread) * 140;
                  const launchAng = Math.atan2(launchVy, launchVx);
                  g.projectiles.push({
                    fromPlayer: false,
                    type: 'boss',
                    enemyArchetypeId: e.archetypeId,
                    image: '/assets/vfx/missile-multi.webp',
                    effectType: 'none',
                    effect: 'none',
                    trailType: 'heavy',
                    knockback: 4,
                    homingTimer: 0.65,
                    x: pm.x,
                    y: pm.y,
                    vx: launchVx,
                    vy: launchVy,
                    gravity: pShot.grav * 0.92,
                    damage: 2, // Very light individual rocket damage!
                    blastRadius: 36,
                    radius: 8,
                    color: '#fde047',
                    trailColor: 'rgba(251, 146, 60, 0.92)',
                    trail: [],
                    life: 0,
                  });
                  e.podFlashes = [...(e.podFlashes || []), { podId: item.podId, angle: launchAng, timer: 0.16 }];
                  for (let sp = 0; sp < 3; sp++) {
                    pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                      kind: 'smoke',
                      x: pm.x,
                      y: groundBaseY + pm.y,
                      vx: Math.cos(launchAng) * (32 + sp * 20) + (Math.random() - 0.5) * 20,
                      vy: Math.sin(launchAng) * 28 - 18,
                      r: 5 + sp * 2,
                      rGrow: 12,
                      color: sp === 0 ? '#fde047' : '#cbd5e1',
                      alpha: 0.78,
                      life: 0,
                      maxLife: 0.36,
                      gravity: -16,
                    });
                  }
                }
              }
            }
            return;
          }

          // Enemy firing with clear pre-shot warning arc, 180ms synced muzzle flash, recoil & tilt kick!
          if (dist < w * 0.96 && dist > -80 && p.alive) {
            if (e.warningTimer > 0) {
              e.warningTimer -= dt;
              if (e.warningTimer <= 0 && e.warningTarget) {
                const projCfg = eArch.projectile || {};
                const hpRatio = e.hp / Math.max(1, e.maxHp);
                e.shotCount = (e.shotCount || 0) + 1;

                let shotCount = projCfg.count || 1;
                let desertPodVolley = false;
                let snowPodVolley = false;
                let fixedMuzzleIdx = null;
                if (e.archetypeId === 'inferno-boss' && hpRatio < 0.65) {
                  shotCount = projCfg.enrageCount || 2;
                } else if (e.archetypeId === 'cyber-boss' && hpRatio < 0.55) {
                  shotCount = projCfg.enrageCount || 3;
                } else if (e.archetypeId === 'desert-dune-raider' || e.archetypeId === 'snow-frost-scout' || e.archetypeId === 'military-recon-striker' || e.archetypeId === 'city-cyber-scout') {
                  shotCount = 1;
                  fixedMuzzleIdx = e.shotCount % 2; // Rapid alternating dual barrels
                } else if (e.archetypeId === 'desert-scorpion-striker' && e.shotCount % 2 === 0) {
                  shotCount = 1;
                  fixedMuzzleIdx = 2; // Periodic overhead rear stinger-tail plasma arc!
                } else if ((e.archetypeId === 'desert-pharaoh-juggernaut' || e.archetypeId === 'military-bunker-juggernaut' || e.archetypeId === 'city-cyber-panther-juggernaut') && e.shotCount % 2 === 0) {
                  shotCount = 3; // Side missile pod salvo!
                  desertPodVolley = true;
                  fixedMuzzleIdx = 1;
                } else if (e.archetypeId === 'desert-sandstorm-colossus' || e.archetypeId === 'military-iron-dreadnought' || e.archetypeId === 'city-cyber-overlord') {
                  if (e.shotCount % 2 === 0) {
                    shotCount = 5; // Fanning side rocket pod volley (4–6 missiles)
                    desertPodVolley = true;
                    fixedMuzzleIdx = 1;
                  } else {
                    shotCount = 1; // Massive plasma/railgun/hyper-plasma blast + screen shake!
                    fixedMuzzleIdx = 0;
                    triggerCameraShake(g, (e.archetypeId === 'military-iron-dreadnought' || e.archetypeId === 'city-cyber-overlord') ? 15 : 12, Math.PI);
                  }
                } else if (e.archetypeId === 'snow-polar-bear-juggernaut' && e.shotCount % 2 === 0) {
                  shotCount = 3; // Side ice-missile pod salvo!
                  snowPodVolley = true;
                  fixedMuzzleIdx = 1;
                } else if (e.archetypeId === 'snow-glacier-colossus') {
                  if (e.shotCount % 2 === 0) {
                    shotCount = 5; // Fanning side cryo-rocket pod volley (4–6 missiles)
                    snowPodVolley = true;
                    fixedMuzzleIdx = 1;
                  } else {
                    shotCount = 1; // Massive ice-blue plasma orb + screen shake!
                    fixedMuzzleIdx = 0;
                    triggerCameraShake(g, 12, Math.PI);
                  }
                }

                const isPodVolley = desertPodVolley || snowPodVolley;
                const spreadVx = isPodVolley ? 46 : (projCfg.spreadVx || 0);
                const spreadVy = isPodVolley ? -56 : (projCfg.spreadVy || 0);
                const baseShot = e.warningTarget;
                const flashes = [];
                let primaryAngle = baseShot.launchAngle;

                for (let sIdx = 0; sIdx < shotCount; sIdx++) {
                  const anchorCount = Array.isArray(eArch.muzzleAnchors) && eArch.muzzleAnchors.length > 0 ? eArch.muzzleAnchors.length : 1;
                  const muzzleIdx = fixedMuzzleIdx !== null
                    ? fixedMuzzleIdx
                    : (e.isMonster ? sIdx % 3 : sIdx % anchorCount);
                  const muzzle = getEnemyMuzzleWorld(e, muzzleIdx);
                  const centeredIdx = shotCount === 1 ? 0 : sIdx - (shotCount - 1) / 2;
                  const vx = baseShot.vx + centeredIdx * spreadVx;
                  const vy = baseShot.vy + (isPodVolley
                    ? (-85 + Math.abs(centeredIdx) * 28)
                    : (shotCount > 1 ? Math.abs(centeredIdx) * spreadVy * 0.45 + centeredIdx * spreadVy * 0.3 : 0));
                  const launchAngle = Math.atan2(vy, vx);
                  if (sIdx === 0) primaryAngle = launchAngle;

                  const isColossusPlasma = (e.archetypeId === 'desert-sandstorm-colossus' || e.archetypeId === 'military-iron-dreadnought' || e.archetypeId === 'city-cyber-overlord') && !desertPodVolley;
                  const isGlacierPlasma = e.archetypeId === 'snow-glacier-colossus' && !snowPodVolley;
                  g.projectiles.push({
                    fromPlayer: false,
                    type: e.isMonster || e.isBoss ? 'boss' : 'enemy',
                    enemyArchetypeId: e.archetypeId,
                    image: snowPodVolley
                      ? '/assets/vfx/missile-ice.webp'
                      : desertPodVolley
                      ? '/assets/vfx/missile-multi.webp'
                      : (projCfg.sprite || null),
                    effectType: projCfg.effect || 'none',
                    effect: projCfg.effect || 'none',
                    trailType: snowPodVolley ? 'ice' : desertPodVolley ? 'heavy' : (projCfg.trailType || 'spark'),
                    knockback: e.archetypeId === 'crusher' ? 16 : e.archetypeId === 'scorpion' ? 13 : (isColossusPlasma || isGlacierPlasma) ? 18 : e.isMonster ? 15 : 8,
                    x: muzzle.x,
                    y: muzzle.y,
                    vx,
                    vy,
                    gravity: baseShot.grav,
                    damage: isPodVolley ? Math.max(4, Math.round((e.hitDamage || 9) * 0.68)) : (e.hitDamage || projCfg.damage || 5),
                    blastRadius: (isColossusPlasma || isGlacierPlasma) ? 78 : isPodVolley ? 42 : (projCfg.blastRadius || (e.isMonster ? 64 : e.isBoss ? 52 : 36)),
                    radius: (isColossusPlasma || isGlacierPlasma) ? 15 : isPodVolley ? 8.5 : (projCfg.radius || (e.isMonster ? 12 : e.isBoss ? 10 : 7)),
                    color: snowPodVolley ? '#e0f2fe' : desertPodVolley ? '#fef08a' : (projCfg.color || '#fb923c'),
                    trailColor: snowPodVolley
                      ? 'rgba(224, 242, 254, 0.94)'
                      : desertPodVolley
                      ? 'rgba(254, 249, 195, 0.92)'
                      : (projCfg.trailColor || 'rgba(239, 68, 68, 0.72)'),
                    trail: [],
                    life: 0,
                  });

                  flashes.push({
                    muzzleIdx,
                    angle: launchAngle,
                    timer: MUZZLE_FLASH_SEC,
                  });

                  // Synced muzzle shockwave ring + hot sparks & smoke puff at exact cannon tip
                  pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                    isRing: true,
                    x: muzzle.x,
                    y: groundBaseY + muzzle.y,
                    r: 4,
                    maxR: e.isBoss ? 42 : 28,
                    color: eArch.muzzleFlashColor || '#fde047',
                    alpha: 0.85,
                    life: 0,
                    maxLife: 0.2,
                  });
                  for (let mp = 0; mp < (e.isBoss || e.archetypeId === 'crusher' ? 7 : 5); mp++) {
                    const ang = launchAngle + (Math.random() - 0.5) * 0.85;
                    const sp = 65 + Math.random() * 135;
                    pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                      kind: mp % 2 === 0 ? 'spark' : 'smoke',
                      x: muzzle.x,
                      y: groundBaseY + muzzle.y,
                      vx: Math.cos(ang) * sp,
                      vy: Math.sin(ang) * sp,
                      r: mp % 2 === 0 ? 3 + Math.random() * 2.5 : 4.5 + Math.random() * 4.5,
                      rGrow: mp % 2 === 0 ? 0 : 10,
                      color: mp % 2 === 0 ? (eArch.muzzleFlashColor || '#fde047') : '#e2e8f0',
                      alpha: 0.9,
                      life: 0,
                      maxLife: 0.24 + Math.random() * 0.16,
                      gravity: mp % 2 === 0 ? 180 : -24,
                    });
                  }
                }

                // Sync muzzleFlashTimer (180ms), unified VEHICLE_RIGS recoilKickPx/recoilPitchRad & exhaust smoke!
                const fRig = getVehicleRig(e.archetypeId, e.isBoss);
                e.turretAngle = primaryAngle;
                e.muzzleFlashTimer = MUZZLE_FLASH_SEC;
                e.muzzleFlashAngle = primaryAngle;
                e.muzzleFlashes = flashes;
                e.recoil = (eArch.recoilAmount || 10) * (e.isElite ? 1.1 : 1.0);
                e.recoilOffset = fRig.recoilKickPx ?? (e.isMonster ? 5 : e.isBoss ? 14 : 8);
                e.recoilPitch = fRig.recoilPitchRad ?? (e.isMonster ? 0.025 : 0.06);
                e.fireAnimTimer = (eArch.fireAnim?.durationMs || 180) / 1000;
                const fTiltImpulse = (((eArch.tiltKickDeg || 7) * Math.PI) / 180) * (e.isMonster ? 2.6 : 6.0);
                e.tiltVel = (e.tiltVel || 0) + fTiltImpulse;
                e.suspVel = (e.suspVel || 0) + (e.isMonster ? 14 : 34);
                e.turretLagVel = (e.turretLagVel || 0) - fTiltImpulse * 0.35;

                // Dark cannon smoke puff + 1-2 rising exhaust puffs from top stacks on every shot
                const exhaust = eArch.exhaustAnchor || { x: 24, y: -56 };
                const exPuffCount = e.isBoss ? 2 : 1;
                for (let ep = 0; ep < exPuffCount; ep++) {
                  pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                    kind: 'smoke',
                    x: e.x + exhaust.x * (e.scale || 1) + (Math.random() - 0.5) * 10,
                    y: groundBaseY + e.y + exhaust.y * (e.scale || 1),
                    vx: 14 + Math.random() * 18,
                    vy: -42 - Math.random() * 24,
                    r: 5.5 + Math.random() * 4.5,
                    rGrow: 15,
                    color: ep === 0 ? '#18181b' : '#3f3f46',
                    alpha: 0.72,
                    life: 0,
                    maxLife: 0.55 + Math.random() * 0.25,
                    gravity: -20,
                  });
                }
                const tipMuzzle = getEnemyMuzzleWorld(e, 0);
                pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                  kind: 'smoke',
                  x: tipMuzzle.x,
                  y: groundBaseY + tipMuzzle.y,
                  vx: Math.cos(primaryAngle) * 42,
                  vy: Math.sin(primaryAngle) * 32 - 14,
                  r: 7.5 + (e.isBoss ? 4.5 : 0),
                  rGrow: 18,
                  color: '#27272a',
                  alpha: 0.68,
                  life: 0,
                  maxLife: 0.45,
                  gravity: -16,
                });
                e.warningTarget = null;
                e.fireTimer = level.enemyFireInterval * (e.fireIntervalMult || 1.0) * (0.9 + Math.random() * 0.24);
                soundManager.playFire(
                  e.isMonster || e.archetypeId === 'crusher' || e.archetypeId === 'inferno-boss'
                    ? 'heavy'
                    : shotCount >= 2
                    ? 'multi'
                    : 'standard'
                );
              }
            } else {
              e.fireTimer -= reloadDt;
              if (e.fireTimer <= 0) {
                e.warningTimer = e.warningDuration;
                e.warningTarget = computeEnemyShot(e, p.x, p.y - 18, 0);
                soundManager.playEnemyWarning();
              }
            }
          }
        });

        // Update Projectiles & Collisions
        for (let i = g.projectiles.length - 1; i >= 0; i--) {
          const proj = g.projectiles[i];
          proj.life += dt;
          if ((proj.homingTimer || 0) > 0 && !proj.fromPlayer && g.player.alive) {
            proj.homingTimer -= dt;
            const hdx = g.player.x - proj.x;
            const hdy = (g.player.y - 24) - proj.y;
            const hd = Math.hypot(hdx, hdy) || 1;
            proj.vx += (hdx / hd) * 145 * dt;
            proj.vy += (hdy / hd) * 95 * dt;
          }
          proj.vy += proj.gravity * dt;
          proj.x += proj.vx * dt;
          proj.y += proj.vy * dt;
          proj.trail.push({ x: proj.x, y: proj.y });
          if (proj.trail.length > 10) proj.trail.shift();

          // Rich per-missile flight trail particles (shared pipeline for player & ALL enemy tank missiles!)
          const skipMobileTrail = g.isMobilePerf && g.particles.length >= 56 && (g.simTick & 1) === 1;
          if (!skipMobileTrail) {
            const pwx = proj.x;
            const pwy = groundBaseY + proj.y;
            const tt = proj.trailType || 'puff';
            if (tt === 'puff') {
              if (Math.random() < 0.72) {
                pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                  x: pwx, y: pwy,
                  vx: -proj.vx * 0.08 + (Math.random() - 0.5) * 28,
                  vy: -proj.vy * 0.08 + (Math.random() - 0.5) * 28,
                  r: 3 + Math.random() * 2.5,
                  color: Math.random() < 0.55 ? '#fbbf24' : '#fef08a',
                  alpha: 0.78, life: 0, maxLife: 0.2, gravity: -15,
                });
              }
            } else if (tt === 'smoke') {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: pwx, y: pwy,
                vx: -proj.vx * 0.06 + (Math.random() - 0.5) * 22,
                vy: -proj.vy * 0.06 - 10,
                r: 4 + Math.random() * 3.5,
                color: Math.random() < 0.45 ? '#fb923c' : '#cbd5e1',
                alpha: 0.75, life: 0, maxLife: 0.34, gravity: -28,
              });
            } else if (tt === 'heavy') {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: pwx + (Math.random() - 0.5) * 5, y: pwy + (Math.random() - 0.5) * 5,
                vx: (Math.random() - 0.5) * 32, vy: -18 - Math.random() * 20,
                r: 6 + Math.random() * 5,
                color: Math.random() < 0.5 ? '#f97316' : '#334155',
                alpha: 0.85, life: 0, maxLife: 0.44, gravity: -32,
              });
            } else if (tt === 'turbo') {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: pwx, y: pwy,
                vx: -proj.vx * 0.14, vy: -proj.vy * 0.14 + (Math.random() - 0.5) * 24,
                r: 4 + Math.random() * 3,
                color: Math.random() < 0.6 ? '#84cc16' : '#fb923c',
                alpha: 0.86, life: 0, maxLife: 0.24, gravity: 0,
              });
              if (Math.random() < 0.22) {
                pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                  isRing: true, x: pwx, y: pwy, r: 4, maxR: 22,
                  color: '#d9f99d', alpha: 0.7, life: 0, maxLife: 0.22,
                });
              }
            } else if (tt === 'fire') {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: pwx + (Math.random() - 0.5) * 6, y: pwy + (Math.random() - 0.5) * 6,
                vx: (Math.random() - 0.5) * 42, vy: -24 - Math.random() * 30,
                r: 6 + Math.random() * 5,
                color: Math.random() < 0.4 ? '#fde047' : Math.random() < 0.75 ? '#ef4444' : '#3f3f46',
                alpha: 0.9, life: 0, maxLife: 0.42, gravity: -45,
              });
            } else if (tt === 'neon') {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: pwx, y: pwy,
                vx: (Math.random() - 0.5) * 26, vy: (Math.random() - 0.5) * 26,
                r: 4 + Math.random() * 3,
                color: Math.random() < 0.5 ? '#38bdf8' : '#e879f9',
                alpha: 0.88, life: 0, maxLife: 0.28, gravity: 0,
              });
            } else if (tt === 'frost') {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: pwx + (Math.random() - 0.5) * 10, y: pwy + (Math.random() - 0.5) * 10,
                vx: (Math.random() - 0.5) * 35, vy: 12 + Math.random() * 25,
                r: 3 + Math.random() * 3.5,
                color: Math.random() < 0.5 ? '#e0f2fe' : '#38bdf8',
                alpha: 0.88, life: 0, maxLife: 0.4, gravity: 35,
              });
            } else if (tt === 'electric') {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: pwx + (Math.random() - 0.5) * 12, y: pwy + (Math.random() - 0.5) * 12,
                vx: (Math.random() - 0.5) * 65, vy: (Math.random() - 0.5) * 65,
                r: 2.5 + Math.random() * 2.5,
                color: Math.random() < 0.55 ? '#fde047' : '#60a5fa',
                alpha: 0.95, life: 0, maxLife: 0.16, gravity: 0,
              });
            } else if (tt === 'acid') {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: pwx + (Math.random() - 0.5) * 6, y: pwy + (Math.random() - 0.5) * 6,
                vx: (Math.random() - 0.5) * 22, vy: Math.random() < 0.5 ? 25 + Math.random() * 30 : -20,
                r: 4 + Math.random() * 3.5,
                color: Math.random() < 0.6 ? '#a3e635' : '#a855f7',
                alpha: 0.84, life: 0, maxLife: 0.44, gravity: 90,
              });
            } else if (tt === 'nuke') {
              const rainbowGold = ['#fde047', '#f59e0b', '#fb7185', '#38bdf8', '#a3e635', '#fef08a'];
              for (let np = 0; np < 2; np++) {
                pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                  x: pwx + (Math.random() - 0.5) * 10, y: pwy + (Math.random() - 0.5) * 10,
                  vx: (Math.random() - 0.5) * 58, vy: (Math.random() - 0.5) * 58 - 14,
                  r: 5 + Math.random() * 6,
                  color: rainbowGold[Math.floor(Math.random() * rainbowGold.length)],
                  alpha: 0.92, life: 0, maxLife: 0.46, gravity: -30,
                });
              }
            }
          }

          const terrY = getDeformedTerrainHeight(proj.x, stage.id, g.levelLength, g.seed, g.craters);
          let hit = false;

          if (proj.fromPlayer) {
            // Direct hit check against scaled active enemies + boss + Monster Fortress
            for (const e of allEnemies) {
              if (!e.alive) continue;
              const es = e.scale || 1.48;
              const hitR = Math.round((e.isMonster ? 66 : e.isBoss ? 44 : 38) * es);
              const centerOffY = Math.round((e.isMonster ? 62 : e.isBoss ? 36 : 26) * es);
              const dx = proj.x - e.x;
              const dy = proj.y - (e.y - centerOffY);
              if (dx * dx + dy * dy <= (hitR + proj.radius) ** 2) {
                hit = true;
                break;
              }
            }
            // Direct hit check against active stage infantry & creature attackers
            if (!hit && Array.isArray(g.infantry)) {
              for (const u of g.infantry) {
                if (!u.active || u.state !== 'alive') continue;
                const arch = getInfantryType(u.typeId);
                const centerY = u.y - Math.round((arch.drawHeight || 76) * 0.45 * vpScale);
                const hitR = Math.round(28 * vpScale);
                const dx = proj.x - u.x;
                const dy = proj.y - centerY;
                if (dx * dx + dy * dy <= (hitR + proj.radius) ** 2) {
                  hit = true;
                  break;
                }
              }
            }
          } else if (g.player.alive) {
            const ps = g.player.scale || 1.48;
            const hitR = Math.round(38 * ps);
            const dx = proj.x - g.player.x;
            const dy = proj.y - (g.player.y - Math.round(24 * ps));
            if (dx * dx + dy * dy <= (hitR + proj.radius) ** 2) {
              hit = true;
              damagePlayer(
                g,
                proj.x,
                groundBaseY + g.player.y,
                proj.damage || 5,
                proj.effectType || proj.effect || 'none',
                proj.knockback || 8
              );
            }
          }

          const hitGround = proj.y >= terrY + 6;
          if (hit || hitGround || proj.life > 5 || proj.x < -120 || proj.x > g.levelLength + 240) {
            if (hit || hitGround) {
              const worldHitY = groundBaseY + Math.min(proj.y, terrY);
              const isBigBlast =
                proj.type === 'heavy' ||
                proj.type === 'basic-large' ||
                proj.type === 'boss';
              // Nuke bomb carves a big destructive hole directly into the real land with no explosion/image animation!
              if (proj.type !== 'nuke') {
                spawnExplosion(
                  g,
                  proj.x,
                  worldHitY,
                  proj.blastRadius,
                  isBigBlast,
                  proj.color,
                  proj.type
                );
              }
              // Stamp persistent crater hole / decal, cracks, biome debris & missile-specific ground reactions!
              spawnTerrainCrater(g, proj.x, proj, groundBaseY);
              const impactPan = Math.max(-0.9, Math.min(0.9, ((proj.x - g.cameraX) / Math.max(1, w)) * 1.8 - 0.9));
              const impactBiomeId = getSegmentInfo(proj.x, stage.id, g.levelLength).themeId;
              const impactShakeMag = proj.isAllyShot ? 0 : getImpactShake(proj.type);
              if (!proj.isAllyShot) {
                beastAudio.playImpactBlast(proj.type, hit, {
                  biomeId: impactBiomeId,
                  pan: impactPan,
                });
                if (proj.fromPlayer || hit) {
                  triggerHapticBlast(proj.type);
                }
                triggerCameraShake(g, impactShakeMag, Math.atan2(proj.vy, proj.vx));
                if (hit) {
                  g.hitStopTimer = Math.max(g.hitStopTimer || 0, getHitStopSec(proj.type, false));
                }
              }

              // Exact damage & splash calculation!
              if (proj.fromPlayer) {
                allEnemies.forEach((e) => {
                  if (!e.alive) return;
                  const es = e.scale || 1.48;
                  const dist = Math.hypot(proj.x - e.x, Math.min(proj.y, terrY) - (e.y - (e.isMonster ? 60 : 28) * es));
                  const effectiveR = proj.blastRadius + (e.isMonster ? 64 : e.isBoss ? 44 : 36) * es;
                  if (dist <= effectiveR) {
                    const isDirectOrClose = dist <= (e.isMonster ? 74 : e.isBoss ? 52 : 42) * es;
                    const falloff = isDirectOrClose ? 1.0 : Math.max(0.65, 1 - dist / (effectiveR * 1.4));
                    const armorMult = e.isMonster || e.isMegaBoss ? (level.monsterArmorMult ?? 0.5) : 1.0;
                    const shredMult = (e.armorShredTimer || 0) > 0 ? 1.22 : 1.0; // Acid corrosive armor shred!
                    const isNukeShot = (proj.effectType || proj.effect) === 'nuke';
                    // Nuke adds boss-relative % damage on top of flat damage so it always hits hard in Stage 5–6!
                    const nukePctBonus =
                      isNukeShot && (e.isBoss || e.isMonster || e.isMegaBoss)
                        ? Math.round(e.maxHp * (e.isMonster || e.isMegaBoss ? 0.18 : 0.28))
                        : 0;
                    const dmg = proj.isAllyShot
                      ? Math.max(2, Math.round(proj.damage * falloff))
                      : Math.max(
                          5,
                          Math.round((proj.damage * falloff * shredMult + nukePctBonus) * armorMult)
                        );
                    e.hp = Math.max(0, e.hp - dmg);
                    e.hitsReceived = (e.hitsReceived || 0) + 1;
                    // Long-range shot landing on a WAITING end-arena boss immediately engages it!
                    if (e.id === g.boss.id && e.aiState === 'WAITING' && e.hp > 0) {
                      engageBoss(e);
                    }
                    e.hitFlashTimer = proj.flashDuration || 0.1;
                    e.hitFlashColor = proj.flashColor || '#ffffff';

                    // 3-layer physics dislocation: recoil slide (chassis) + pitch & compression (hull) + 0.35x lag (turret)
                    const kb = (proj.knockback || 10) * (e.isMonster ? 0 : e.isBoss ? 0.55 : 1.0);
                    if (!e.isMonster) {
                      e.knockbackVx = (e.knockbackVx || 0) + kb * 8.5;
                    }
                    const tiltRad = ((proj.tiltAmount || 8) * Math.PI) / 180;
                    const tiltKick = tiltRad * (e.isMonster ? 3.5 : 8.5);
                    e.tiltVel = (e.tiltVel || 0) + tiltKick;
                    e.suspVel = (e.suspVel || 0) + (e.isMonster ? 28 : Math.min(82, kb * 3.4));
                    e.turretLagVel = (e.turretLagVel || 0) - tiltKick * 0.35;
                    g.shake = Math.max(g.shake || 0, proj.screenShake || 3.5);

                    // Missile-specific status & hit reactions!
                    const eff = proj.effectType || proj.effect || 'none';
                    if (eff === 'skid' && e.hp > 0) {
                      e.skidJitter = 0.22;
                    } else if (eff === 'burn' && e.hp > 0) {
                      e.burnTimer = 3.0;
                      e.burnTickTimer = 0.5;
                      spawnFloatingText(g, e.x, groundBaseY + e.y - 108, 'BURNING!', '#fb923c', 18);
                    } else if (eff === 'freeze') {
                      const fDur = ELEMENTAL_CONFIG.frost.freezeDuration || 2.0;
                      e.freezeTimer = fDur;
                      e.freezeMax = fDur;
                      e.isFrozen = true;
                      e.vx = 0;
                      e.knockbackVx = 0;
                      spawnIceShards(g, e.x, groundBaseY + e.y - (e.isMonster ? 54 : 30) * es, 6 + Math.floor(Math.random() * 5), false);
                      if (e.hp > 0) {
                        spawnFloatingText(g, e.x, groundBaseY + e.y - 108 * Math.min(1.4, es), 'FROZEN!', '#bae6fd', 18);
                      }
                    } else if (eff === 'stun' && e.hp > 0) {
                      e.stunTimer = 1.0;
                      spawnFloatingText(g, e.x, groundBaseY + e.y - 108, 'STUNNED!', '#fde047', 18);
                      let chains = 0;
                      allEnemies.forEach((other) => {
                        if (chains >= 2 || other.id === e.id || !other.alive) return;
                        if (Math.abs(other.x - e.x) <= 360) {
                          chains++;
                          const cDmg = Math.max(10, Math.round(dmg * 0.55));
                          other.hp = Math.max(0, other.hp - cDmg);
                          other.stunTimer = 0.9;
                          other.hitFlashTimer = 0.1;
                          other.hitFlashColor = '#fde047';
                          g.lightnings.push({ x1: e.x, y1: groundBaseY + e.y - 28, x2: other.x, y2: groundBaseY + other.y - 28, life: 0, maxLife: 0.28 });
                          spawnFloatingText(g, other.x, groundBaseY + other.y - 60, `-${cDmg} ⚡`, '#fde047', 17);
                          if (other.hp <= 0 && other.alive) {
                            other.alive = false;
                            g.score += other.id === g.boss.id ? level.rewardScore : other.isBoss ? 250 : 50;
                            spawnDestructionBlast(g, other, groundBaseY);
                            triggerVictoryIfBossDefeated(g, other);
                          }
                        }
                      });
                    } else if (eff === 'poison' && e.hp > 0) {
                      e.poisonTimer = 3.0;
                      e.armorShredTimer = 3.5; // Corrosive armor shred (+22% dmg taken!)
                      e.poisonTickTimer = 0.5;
                      e.poisonWobbleTimer = 0.28;
                      spawnPoisonGasBurst(g, e, groundBaseY, 7);
                      spawnFloatingText(g, e.x, groundBaseY + e.y - 108 * Math.min(1.4, es), 'CORRODED!', '#a3e635', 18);
                    } else if (eff === 'nuke') {
                      if (!e.isBoss && !e.isMonster) {
                        e.hp = 0; // Normal mini enemies are destroyed instantly by the massive nuke blast!
                      }
                    } else if (proj.type === 'basic-large' && e.hp > 0) {
                      e.scorchTimer = 1.6; // Visual flame/smoke plume only (no extra DoT on plain Basic L!)
                    }
                    spawnFloatingText(
                      g,
                      e.x + (Math.random() - 0.5) * 18 * es,
                      groundBaseY + e.y - (e.isMonster ? 132 : e.isBoss ? 86 : 66) * es,
                      `-${dmg}`,
                      '#ffffff',
                      proj.type === 'nuke' || proj.type === 'heavy' || e.isMonster ? 26 : 20
                    );

                    if (e.hp <= 0) {
                      e.alive = false;
                      const isOneShot = !e.isBoss && !e.isMonster && e.hitsReceived === 1;
                      const isFinalTarget = e.id === g.boss.id;
                      const pts = isFinalTarget
                        ? level.rewardScore
                        : e.isBoss
                        ? 250
                        : 50 + stage.stageIndex * 15;
                      g.score += pts;

                      if (isOneShot) {
                        const bonusCoin = 10 + stage.stageIndex * 5;
                        g.bonusCoins = (g.bonusCoins || 0) + bonusCoin;
                        spawnFloatingText(
                          g,
                          e.x,
                          groundBaseY + e.y - 102,
                          `ONE SHOT! +${bonusCoin}🪙`,
                          '#fde047',
                          18
                        );
                      }

                      spawnDestructionBlast(g, e, groundBaseY);
                      spawnExplosion(
                        g,
                        e.x,
                        groundBaseY + e.y - 28,
                        e.isMonster ? 175 : e.isBoss ? 128 : isOneShot ? 84 : 66,
                        true,
                        '#fde047',
                        e.isBoss || e.isMonster ? 'boss' : 'heavy'
                      );
                      beastAudio.playDetonation({
                        missileType: e.isBoss || e.isMonster ? 'boss' : 'heavy',
                        biomeId: getSegmentInfo(e.x, stage.id, g.levelLength).themeId,
                        pan: Math.max(-0.9, Math.min(0.9, ((e.x - g.cameraX) / Math.max(1, w)) * 1.8 - 0.9)),
                        intensity: e.isBoss || e.isMonster ? 1.35 : 1.05,
                      });
                      spawnFloatingText(
                        g,
                        e.x,
                        groundBaseY + e.y - 78,
                        `+${pts}`,
                        '#4ade80',
                        e.isMonster ? 32 : e.isBoss ? 28 : 22
                      );

                      // Trigger Victory cleanly via shared helper when final boss falls!
                      if (isFinalTarget) {
                        triggerVictoryIfBossDefeated(g, e);
                      }
                    }
                  }
                });

                // Splash & direct damage vs Stage Infantry & Creatures!
                if (Array.isArray(g.infantry)) {
                  for (const u of g.infantry) {
                    if (!u.active || u.state !== 'alive') continue;
                    const arch = getInfantryType(u.typeId);
                    const centerY = u.y - Math.round((arch.drawHeight || 76) * 0.45 * vpScale);
                    const dist = Math.hypot(proj.x - u.x, Math.min(proj.y, terrY) - centerY);
                    const effR = proj.blastRadius + 30 * vpScale;
                    if (dist <= effR) {
                      const falloff = dist <= 38 * vpScale ? 1.0 : Math.max(0.65, 1 - dist / (effR * 1.35));
                      const isNukeShot = (proj.effectType || proj.effect) === 'nuke';
                      const dmg = isNukeShot ? u.maxHp : Math.max(8, Math.round(proj.damage * falloff));
                      u.hp = Math.max(0, u.hp - dmg);
                      u.hitFlashTimer = 0.09; // 90ms pure white silhouette flash
                      u.knockbackVx = (u.knockbackVx || 0) + 75;
                      u.torsoRecoilVel = (u.torsoRecoilVel || 0) + 4.4;
                      if (u.hp > 0 && u.animState !== 'windup' && u.animState !== 'attack') {
                        u.animState = 'hit';
                        u.stateTime = 0;
                      }
                      spawnFloatingText(
                        g,
                        u.x + (Math.random() - 0.5) * 14,
                        groundBaseY + centerY - 22,
                        `-${dmg}`,
                        '#ffffff',
                        17
                      );
                      // Small hit dust/spark burst
                      for (let sp = 0; sp < 5; sp++) {
                        pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                          kind: sp % 2 === 0 ? 'spark' : 'smoke',
                          x: u.x,
                          y: groundBaseY + centerY,
                          vx: 60 + Math.random() * 110,
                          vy: -55 - Math.random() * 65,
                          r: sp % 2 === 0 ? 2.4 : 5,
                          rGrow: sp % 2 === 0 ? 0 : 8,
                          color: sp % 2 === 0 ? '#fde047' : '#d6d3d1',
                          alpha: 0.9,
                          life: 0,
                          maxLife: 0.28 + Math.random() * 0.14,
                          gravity: sp % 2 === 0 ? 380 : -10,
                        });
                      }
                      if (u.hp <= 0) {
                        // Trigger articulated dying physics (upper-torso hinge whip + knockback + hop + 1 bounce -> fade!)
                        u.state = 'falling';
                        u.animState = 'dying';
                        u.stateTime = 0;
                        u.alive = false;
                        u.deathTimer = 0;
                        u.knockbackVx = 165 + Math.random() * 90;
                        u.hopVy = -215;
                        u.hopY = 0;
                        u.bounceCount = 0;
                        u.upperHingeAngle = 0;
                        g.bonusCoins = (g.bonusCoins || 0) + u.bonusCoins;
                        g.score += 35 + stage.stageIndex * 10;
                        spawnFloatingText(
                          g,
                          u.x,
                          groundBaseY + centerY - 40,
                          `+${u.bonusCoins}🪙`,
                          '#fde047',
                          18
                        );
                      }
                    }
                  }
                }
              } else if (!hit && g.player.alive) {
                const dist = Math.hypot(proj.x - g.player.x, Math.min(proj.y, terrY) - (g.player.y - 20));
                if (dist <= proj.blastRadius + 16) {
                  damagePlayer(
                    g,
                    g.player.x,
                    groundBaseY + g.player.y,
                    proj.damage || 5,
                    proj.effectType || proj.effect || 'none',
                    proj.knockback || 8
                  );
                }
              }
            }
            g.projectiles.splice(i, 1);
          }
        }

        // === Update Stage Infantry & Creature Attackers ===
        if (Array.isArray(g.infantry)) {
          for (let ii = g.infantry.length - 1; ii >= 0; ii--) {
            const u = g.infantry[ii];
            const arch = getInfantryType(u.typeId);

            // Spawn wave marching in from right edge alongside enemy tanks / boss
            if (!u.active && (p.x >= u.triggerX || (g.boss?.active && u.waveIndex === (stage.isFinal ? 4 : 1)))) {
              u.active = true;
              if (!u.spawnedFromEdge) {
                u.spawnedFromEdge = true;
                u.x = Math.max(u.x, g.cameraX + w + 65 + (ii % 4) * 58);
                u.y = getDeformedTerrainHeight(u.x, stage.id, g.levelLength, g.seed, g.craters);
                u.slopeAngle = getDeformedTerrainAngle(u.x, stage.id, g.levelLength, g.seed, g.craters);
              }
            }
            if (!u.active) continue;

            u.hitFlashTimer = Math.max(0, (u.hitFlashTimer || 0) - dt);
            u.attackAnimTimer = Math.max(0, (u.attackAnimTimer || 0) - dt);
            u.landSquash = Math.max(0, (u.landSquash || 0) - dt * 5.2);
            u.jumpCooldown = Math.max(0, (u.jumpCooldown || 0) - dt);
            u.dustTimer = Math.max(0, (u.dustTimer || 0) - dt);
            u.stateTime = (u.stateTime || 0) + dt;

            // Spring-damper torso recoil tilt recovery on hits
            u.torsoRecoilVel = (u.torsoRecoilVel || 0) + (-140 * (u.torsoRecoil || 0) - 14 * (u.torsoRecoilVel || 0)) * dt;
            u.torsoRecoil = Math.max(-0.35, Math.min(0.45, (u.torsoRecoil || 0) + u.torsoRecoilVel * dt));

            if (u.state === 'alive') {
              const dist = u.x - p.x;
              const isMelee = arch.attackKind === 'melee';
              const desiredDist = isMelee ? (arch.preferredDist || 96) : arch.preferredDist || 320;
              const drawH = (arch.drawHeight || 92) * vpScale;

              // Calm classic ground movement (no jumping, dodging, or pouncing skills)
              u.isJumping = false;
              u.hopY = 0;
              u.hopVy = 0;

              let targetVx = 0;
              if (u.animState !== 'attack' && u.animState !== 'hit') {
                if (dist > desiredDist + 18) targetVx = -arch.speed;
                else if (dist < desiredDist - 60 && !isMelee) targetVx = arch.speed * 0.5;
              }
              u.vx += (targetVx - u.vx) * Math.min(1, dt * 8.5);
              const totalInfVx = u.vx + (u.knockbackVx || 0);
              u.knockbackVx = (u.knockbackVx || 0) * Math.pow(0.84, dt * 60);
              const minGap = isMelee ? 76 : 140;
              u.x = Math.max(p.x + minGap, Math.min(g.levelLength - 70, u.x + totalInfVx * dt));
              u.y = getDeformedTerrainHeight(u.x, stage.id, g.levelLength, g.seed, g.craters);
              u.slopeAngle = lerpAngle(u.slopeAngle, getDeformedTerrainAngle(u.x, stage.id, g.levelLength, g.seed, g.craters), dt * 12);

              u.stridePhase = (u.stridePhase || 0) + Math.abs(u.vx) * dt * (arch.id === 'desert-camel-rider' ? 0.06 : 0.08);

              // Running footstep dust trail when sprinting across terrain
              if (!u.isJumping && Math.abs(u.vx) > 90 && u.dustTimer <= 0) {
                u.dustTimer = 0.14;
                pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                  kind: 'smoke',
                  x: u.x + (u.vx < 0 ? 12 : -12),
                  y: groundBaseY + u.y - 2,
                  vx: -u.vx * 0.18 + (Math.random() - 0.5) * 16,
                  vy: -14 - Math.random() * 14,
                  r: 4 + Math.random() * 3,
                  rGrow: 8,
                  color: arch.stageId === 'snow' ? '#e0f2fe' : arch.stageId === 'desert' ? '#fcd34d' : '#a8a29e',
                  alpha: 0.45,
                  life: 0,
                  maxLife: 0.28,
                  gravity: -10,
                });
              }

              // === 3×3 Sprite-Sheet State Machine ===
              //  Run/Stride: [0, 1, 2] @ 12–16 FPS synced to speed (energetic running!)
              //  Attack:     [3, 4, 5] once @ 90ms/cell, spawning projectile / slash strictly on frame 4
              //  Hit (alive): frame 6 brief stagger
              if (u.animState === 'hit') {
                u.frame = 6;
                if (u.stateTime >= 0.13) {
                  u.animState = Math.abs(u.vx) > 8 ? 'walk' : 'idle';
                  u.stateTime = 0;
                  u.frame = 0;
                }
              } else if (u.animState === 'attack') {
                const cellIdx = Math.min(2, Math.floor(u.stateTime / 0.085));
                u.frame = 3 + cellIdx; // 3 -> 4 -> 5

                // Spawn weapon projectile / melee slash STRICTLY on frame 4!
                if (!u.releaseDone && u.frame === 4) {
                  u.releaseDone = true;
                  const muzzleX = u.x + (arch.muzzle?.ox ?? -0.34) * drawH;
                  const muzzleY = u.y + (u.hopY || 0) + (arch.muzzle?.oy ?? -0.54) * drawH;
                  if (isMelee && dist <= (arch.meleeRange || 135)) {
                    damagePlayer(g, p.x + 24, groundBaseY + p.y, u.meleeDamage, 'none', 4);
                    g.slashArcs.push({
                      x: p.x + 30 * (p.scale || 1),
                      y: groundBaseY + p.y - 34 * (p.scale || 1),
                      color: arch.slashColor || '#f8fafc',
                      life: 0,
                      maxLife: 0.24,
                    });
                  } else if (arch.projectile && g.infantryProjectiles.length < MAX_INFANTRY_PROJ) {
                    const pc = arch.projectile;
                    const tx = p.x;
                    const ty = p.y - 26 * (p.scale || 1);
                    const startX = muzzleX;
                    const startY = muzzleY;
                    const dx = tx - startX;
                    const dy = ty - startY;
                    const fTime = Math.max(0.32, Math.min(1.5, Math.abs(dx) / Math.max(220, pc.speed)));
                    const grav = pc.gravity || 0;
                    const vx = dx / fTime;
                    const vy = grav === 0 ? dy / fTime : (dy - 0.5 * grav * fTime * fTime) / fTime;
                    g.infantryProjectiles.push({
                      kind: pc.kind,
                      x: startX,
                      y: startY,
                      vx,
                      vy,
                      originX: u.x,
                      originY: startY,
                      gravity: grav,
                      color: pc.color,
                      radius: pc.radius || 5,
                      damage: u.damage,
                      effectType: 'none',
                      spin: pc.spin || 0,
                      rot: Math.atan2(vy, vx),
                      returns: Boolean(pc.returns),
                      returnTime: 0.62,
                      life: 0,
                      maxLife: pc.returns ? 1.55 : 3.2,
                      hitPlayer: false,
                    });
                  }
                }
                if (u.stateTime >= 0.255) {
                  u.animState = Math.abs(u.vx) > 8 ? 'walk' : 'idle';
                  u.stateTime = 0;
                  u.frame = 0;
                  u.attackTimer = (arch.attackInterval || 1.65) * (0.82 + Math.random() * 0.28);
                }
              } else {
                const isMoving = Math.abs(u.vx) > 10;
                u.animState = isMoving ? 'walk' : 'idle';
                if (u.isJumping) {
                  u.frame = u.hopVy < 0 ? 1 : 2;
                } else if (isMoving) {
                  const speedFrac = Math.min(1, Math.abs(u.vx) / Math.max(1, arch.speed));
                  const fps = 11.5 + speedFrac * 4.5;
                  u.runAnimTimer = (u.runAnimTimer || 0) + dt * fps;
                  u.frame = Math.floor(u.runAnimTimer) % 3;
                } else {
                  u.frame = 0;
                }
                if (p.alive && dist <= (arch.attackRange || 580) && dist >= -40) {
                  u.attackTimer -= dt;
                  if (u.attackTimer <= 0) {
                    u.animState = 'attack';
                    u.stateTime = 0;
                    u.frame = 3;
                    u.releaseDone = false;
                  }
                }
              }
            } else {
              // === 3×3 Defeated Sequence ===
              //  0.00–0.14s: frame 6 (stagger hit)
              //  0.14–0.28s: frame 7 (mid-air fall)
              //  0.28–0.42s: frame 8 (defeated flat)
              //  0.42–0.82s: hold frame 8 for 400ms
              //  0.82–1.27s: fade alpha 1 -> 0 over 450ms, then remove!
              u.deathTimer += dt;
              u.x = Math.max(80, Math.min(g.levelLength - 50, u.x + (u.knockbackVx || 0) * dt));
              u.knockbackVx = (u.knockbackVx || 0) * Math.pow(0.84, dt * 60);
              u.y = getDeformedTerrainHeight(u.x, stage.id, g.levelLength, g.seed, g.craters);
              u.slopeAngle = getDeformedTerrainAngle(u.x, stage.id, g.levelLength, g.seed, g.craters);

              u.hopVy = (u.hopVy || 0) + 760 * dt;
              u.hopY = (u.hopY || 0) + u.hopVy * dt;
              if (u.hopY > 0) {
                u.hopY = 0;
                if ((u.bounceCount || 0) < 1 && Math.abs(u.hopVy) > 95) {
                  u.bounceCount = (u.bounceCount || 0) + 1;
                  u.hopVy = -Math.abs(u.hopVy) * 0.34;
                } else {
                  u.hopVy = 0;
                }
              }

              u.animState = 'dying';
              u.fallAngle = 0; // Hand-drawn frames 6 -> 7 -> 8 already animate the full fall!
              u.upperHingeAngle = 0;
              if (u.deathTimer < 0.14) {
                u.state = 'falling';
                u.frame = 6;
                u.alpha = 1;
              } else if (u.deathTimer < 0.28) {
                u.state = 'falling';
                u.frame = 7;
                u.alpha = 1;
              } else if (u.deathTimer < 0.42) {
                u.state = 'falling';
                u.frame = 8;
                u.alpha = 1;
              } else if (u.deathTimer < 0.82) {
                u.state = 'lying';
                u.frame = 8;
                u.alpha = 1;
              } else if (u.deathTimer < 1.27) {
                u.state = 'fading';
                u.frame = 8;
                u.alpha = Math.max(0, 1 - (u.deathTimer - 0.82) / 0.45);
              } else {
                g.infantry.splice(ii, 1);
              }
            }
          }
        }

        // === Update Infantry Projectiles (arrows, boulders, returning boomerangs, ice spears, bullets, mini-rockets, lasers) ===
        if (Array.isArray(g.infantryProjectiles)) {
          for (let ip = g.infantryProjectiles.length - 1; ip >= 0; ip--) {
            const b = g.infantryProjectiles[ip];
            b.life += dt;
            if (b.returns) {
              // Curving spinning boomerang: slows through apex, then curves back toward thrower!
              const decel = b.life < b.returnTime ? -Math.sign(b.vx || -1) * 720 : 0;
              if (b.life < b.returnTime) {
                b.vx += (b.originX > b.x ? 760 : -760) * dt;
                b.vy += Math.sin(b.life * 5) * -55 * dt;
              } else {
                const backAng = Math.atan2(b.originY - b.y, b.originX - b.x);
                b.vx += (Math.cos(backAng) * 560 - b.vx) * Math.min(1, dt * 7);
                b.vy += (Math.sin(backAng) * 560 - b.vy) * Math.min(1, dt * 7);
              }
              b.rot += (b.spin || 18) * dt;
              void decel;
            } else {
              b.vy += b.gravity * dt;
              b.rot = b.spin ? b.rot + b.spin * dt : Math.atan2(b.vy, b.vx);
            }
            b.x += b.vx * dt;
            b.y += b.vy * dt;

            // Smoke trail for bazooka mini-rockets & frost glint for ice-spear
            if (b.kind === 'mini-rocket' && Math.random() < 0.72) {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: 'smoke',
                x: b.x,
                y: groundBaseY + b.y,
                vx: -b.vx * 0.08 + (Math.random() - 0.5) * 18,
                vy: -14 + (Math.random() - 0.5) * 12,
                r: 4 + Math.random() * 3,
                rGrow: 10,
                color: Math.random() < 0.4 ? '#fb923c' : '#cbd5e1',
                alpha: 0.75,
                life: 0,
                maxLife: 0.34,
                gravity: -16,
              });
            } else if ((b.kind === 'ice-spear' || b.kind === 'boulder-ice') && Math.random() < 0.48) {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: b.x,
                y: groundBaseY + b.y,
                vx: (Math.random() - 0.5) * 24,
                vy: 12,
                r: 2.5,
                color: '#bae6fd',
                alpha: 0.85,
                life: 0,
                maxLife: 0.28,
                gravity: 25,
              });
            } else if ((b.kind === 'boomerang' || b.kind === 'arrow') && Math.random() < 0.28) {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                x: b.x,
                y: groundBaseY + b.y,
                vx: -b.vx * 0.05,
                vy: (Math.random() - 0.5) * 14,
                r: b.kind === 'boomerang' ? 3.2 : 2.2,
                color: b.color || '#fde047',
                alpha: 0.65,
                life: 0,
                maxLife: 0.2,
                gravity: 0,
              });
            }

            let remove = b.life >= b.maxLife || b.x < g.cameraX - 180 || b.x > g.levelLength + 180;
            const terrY = getDeformedTerrainHeight(b.x, stage.id, g.levelLength, g.seed, g.craters);
            if (!b.returns && b.y >= terrY + 6) {
              if (b.kind === 'boulder' || b.kind === 'boulder-ice' || b.kind === 'mini-rocket') {
                spawnExplosion(g, b.x, groundBaseY + terrY, b.kind === 'mini-rocket' ? 42 : 30, false, b.color, 'basic-small');
              }
              remove = true;
            }
            if (!b.hitPlayer && g.player.alive) {
              const ps = g.player.scale || 1.48;
              const hitR = Math.round(36 * ps);
              const dx = b.x - g.player.x;
              const dy = b.y - (g.player.y - Math.round(24 * ps));
              if (dx * dx + dy * dy <= (hitR + b.radius) ** 2) {
                b.hitPlayer = true;
                damagePlayer(g, b.x, groundBaseY + b.y, b.damage, 'none', 3);
                if (!b.returns) remove = true;
              }
            }
            if (remove) g.infantryProjectiles.splice(ip, 1);
          }
        }

        // === Update Melee Claw / Knife Slash Arcs ===
        if (Array.isArray(g.slashArcs)) {
          for (let sa = g.slashArcs.length - 1; sa >= 0; sa--) {
            g.slashArcs[sa].life += dt;
            if (g.slashArcs[sa].life >= g.slashArcs[sa].maxLife) g.slashArcs.splice(sa, 1);
          }
        }

        // Dynamic stereo-panned rocket flight roar for active player projectiles!
        let leadPlayerProj = null;
        for (let i = g.projectiles.length - 1; i >= 0; i--) {
          if (g.projectiles[i].fromPlayer) {
            leadPlayerProj = g.projectiles[i];
            break;
          }
        }
        if (leadPlayerProj) {
          const roarPan = Math.max(-0.9, Math.min(0.9, ((leadPlayerProj.x - g.cameraX) / Math.max(1, w)) * 1.8 - 0.9));
          const velRatio = Math.hypot(leadPlayerProj.vx, leadPlayerProj.vy) / 850;
          beastAudio.updateRocketRoar(roarPan, velRatio, true);
        } else {
          beastAudio.stopRocketRoar();
        }

        // Particles update (capped ring buffer; supports shard, snowflake, smoke, ember, bubble popping, drip, ring!)
        for (let i = g.particles.length - 1; i >= 0; i--) {
          const pt = g.particles[i];
          pt.life += dt;
          if (pt.life >= pt.maxLife) {
            // Slime bubble pops into a crisp tiny ring!
            if (pt.kind === 'bubble') {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                isRing: true,
                x: pt.x,
                y: pt.y,
                r: pt.r,
                maxR: pt.r * 2.8,
                color: pt.color,
                alpha: 0.72,
                life: 0,
                maxLife: 0.18,
              });
            }
            g.particles.splice(i, 1);
            continue;
          }
          const prog = pt.life / pt.maxLife;
          if (pt.isRing) {
            const sr = pt.startR ?? 8;
            pt.r = sr + prog * (pt.maxR - sr);
            pt.alpha = (1 - prog) * 0.92;
          } else {
            pt.vy += (pt.gravity || 0) * dt;
            if (pt.kind === 'snowflake') {
              pt.x += (pt.vx + Math.sin(g.time * 4.2 + (pt.swayPhase || 0)) * 22) * dt;
            } else {
              pt.x += pt.vx * dt;
            }
            pt.y += pt.vy * dt;
            // Sparks & biome chunks bounce realistically off the deformed zig-zag ground!
            if (pt.kind === 'spark' || pt.kind === 'chunk') {
              const gY = groundBaseY + getDeformedTerrainHeight(pt.x, stage.id, g.levelLength, g.seed, g.craters);
              if (pt.y >= gY - 2 && pt.vy > 0) {
                pt.y = gY - 2;
                pt.vy = -pt.vy * (pt.kind === 'spark' ? 0.45 : 0.34);
                pt.vx *= 0.68;
              }
            }
            if (pt.rot !== undefined) pt.rot += (pt.vrot || 0) * dt;
            if (pt.rGrow) pt.r += pt.rGrow * dt;
            pt.alpha = (1 - prog) * (pt.kind === 'smoke' ? 0.68 : 0.96);
          }
        }

        // Update volumetric swirling poison gas clouds (2.3–3.0s lifetime!)
        for (let i = g.gasClouds.length - 1; i >= 0; i--) {
          const gc = g.gasClouds[i];
          gc.life += dt;
          if (gc.life >= gc.maxLife) {
            g.gasClouds.splice(i, 1);
            continue;
          }
          if (gc.enemyRef && gc.enemyRef.alive) {
            gc.anchorX += (gc.enemyRef.x - gc.anchorX) * Math.min(1, dt * 6);
            gc.anchorY += ((gc.enemyRef.y - (gc.enemyRef.isMonster ? 54 : 26)) - gc.anchorY) * Math.min(1, dt * 6);
          }
          gc.orbitAngle += gc.orbitSpeed * dt;
          gc.oy -= gc.riseSpeed * dt;
        }

        // Floating damage numbers
        for (let i = g.floatingTexts.length - 1; i >= 0; i--) {
          const ft = g.floatingTexts[i];
          ft.life += dt;
          ft.y += ft.vy * dt;
          ft.vy *= 0.94;
          if (ft.life >= ft.maxLife) g.floatingTexts.splice(i, 1);
        }

        // Clouds & weather drift
        g.clouds.forEach((c) => {
          c.x -= c.speed * dt;
          if (c.x < -0.25) c.x = 1.25;
        });
        g.weather.forEach((fl) => {
          fl.y += fl.speedY * dt;
          fl.x += fl.drift * dt;
          if (fl.y > 1.05) {
            fl.y = -0.05;
            fl.x = Math.random();
          }
          if (fl.x < -0.05) fl.x = 1.05;
          if (fl.x > 1.05) fl.x = -0.05;
        });

        // Update expanding comic explosion-fire.png sprites (0.3x -> 1.6x over 400ms)
        for (let i = g.explosionSprites.length - 1; i >= 0; i--) {
          g.explosionSprites[i].life += dt;
          if (g.explosionSprites[i].life >= g.explosionSprites[i].maxLife) {
            g.explosionSprites.splice(i, 1);
          }
        }

        // Update shared elemental ground decals & circular nuke holes
        updateElementalWorld(g, dt);

        // Update residual crater effects (bubbling acid pools 6.0s @ 14 dps, ambient-only electric sparks, frost mist, lava embers)
        for (let ci = 0; ci < g.craters.length; ci++) {
          const c = g.craters[ci];
          c.age += dt;
          if (c.poolTimer > 0) c.poolTimer = Math.max(0, c.poolTimer - dt);
          if (c.frostTimer > 0) c.frostTimer = Math.max(0, c.frostTimer - dt);
          if (c.sparkTimer > 0) c.sparkTimer = Math.max(0, c.sparkTimer - dt);
          if (c.emberTimer > 0) c.emberTimer = Math.max(0, c.emberTimer - dt);
          if (c.glowTimer > 0) c.glowTimer = Math.max(0, c.glowTimer - dt);
          // Active acid pool applies exact 14 DPS (7 dmg per 0.5s tick) to nearby enemies!
          if (c.poolTimer > 0) {
            c.poolTickTimer = (c.poolTickTimer || 0.5) - dt;
            if (c.poolTickTimer <= 0) {
              c.poolTickTimer = 0.5;
              const tickDmg = Math.max(1, Math.round((c.poolDps || ELEMENTAL_CONFIG.acid.dps || 14) * 0.5));
              allEnemies.forEach((en) => {
                if (!en.alive || Math.abs(en.x - c.x) > c.radius * 0.95) return;
                const gDmg = Math.max(1, Math.round(tickDmg * (en.isMonster ? 0.5 : 1)));
                en.hp = Math.max(0, en.hp - gDmg);
                en.armorShredTimer = Math.max(en.armorShredTimer || 0, 1.8);
                en.hitFlashTimer = 0.06;
                en.hitFlashColor = '#84CC16';
                spawnFloatingText(g, en.x, groundBaseY + en.y - 54 * (en.scale || 1), `-${gDmg}`, '#84CC16', 14);
                if (en.hp <= 0 && en.alive) {
                  en.alive = false;
                  g.score += en.id === g.boss.id ? level.rewardScore : en.isBoss ? 250 : 50 + stage.stageIndex * 15;
                  spawnDestructionBlast(g, en, groundBaseY);
                  beastAudio.playDetonation({
                    missileType: en.isBoss || en.isMonster ? 'boss' : 'heavy',
                    biomeId: getSegmentInfo(en.x, stage.id, g.levelLength).themeId,
                    pan: Math.max(-0.9, Math.min(0.9, ((en.x - g.cameraX) / Math.max(1, w)) * 1.8 - 0.9)),
                    intensity: en.isBoss || en.isMonster ? 1.25 : 0.95,
                  });
                  triggerVictoryIfBossDefeated(g, en);
                }
              });
            }
          }
          if (c.x < g.cameraX - 180 || c.x > g.cameraX + w + 180) continue;
          const cy = groundBaseY + getDeformedTerrainHeight(c.x, stage.id, g.levelLength, g.seed, g.craters);
          if (c.poolTimer > 0 && Math.random() < dt * 4.5) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'bubble',
              x: c.x + (Math.random() - 0.5) * c.radius * 1.1,
              y: cy + 2,
              vx: (Math.random() - 0.5) * 10,
              vy: -18 - Math.random() * 14,
              r: 2.5 + Math.random() * 3,
              color: Math.random() < 0.7 ? '#a3e635' : '#c084fc',
              alpha: 0.85,
              life: 0,
              maxLife: 0.48 + Math.random() * 0.25,
              gravity: -6,
            });
          } else if (c.sparkTimer > 0 && Math.random() < dt * 9) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'ember',
              x: c.x + (Math.random() - 0.5) * c.radius * 1.4,
              y: cy - 2,
              vx: (Math.random() - 0.5) * 80,
              vy: -40 - Math.random() * 55,
              r: 2 + Math.random() * 1.8,
              color: Math.random() < 0.55 ? '#fde047' : '#60a5fa',
              alpha: 0.95,
              life: 0,
              maxLife: 0.16 + Math.random() * 0.12,
              gravity: 160,
            });
          } else if (c.frostTimer > 0 && Math.random() < dt * 2.5) {
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'smoke',
              x: c.x + (Math.random() - 0.5) * c.radius * 1.2,
              y: cy - 2,
              vx: -10 + (Math.random() - 0.5) * 14,
              vy: -10 - Math.random() * 8,
              r: 8 + Math.random() * 6,
              rGrow: 10,
              color: '#e0f2fe',
              alpha: 0.42,
              life: 0,
              maxLife: 0.75,
              gravity: -4,
            });
          } else if (c.emberTimer > 0 && Math.random() < dt * 3.8) {
            if (Math.random() < 0.68) {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: 'ember',
                x: c.x + (Math.random() - 0.5) * c.radius * 1.1,
                y: cy - 2,
                vx: -12 + (Math.random() - 0.5) * 20,
                vy: -36 - Math.random() * 28,
                r: 2 + Math.random() * 1.8,
                color: Math.random() < 0.35 ? '#fef08a' : '#fb923c',
                alpha: 0.9,
                life: 0,
                maxLife: 0.5 + Math.random() * 0.2,
                gravity: -20,
              });
            } else {
              pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
                kind: 'smoke',
                x: c.x + (Math.random() - 0.5) * c.radius * 0.9,
                y: cy - 4,
                vx: -18 + (Math.random() - 0.5) * 14,
                vy: -26 - Math.random() * 18,
                r: 6 + Math.random() * 5,
                rGrow: 12,
                color: '#3f3f46',
                alpha: 0.34,
                life: 0,
                maxLife: 0.72,
                gravity: -12,
              });
            }
          }
        }

        // Update spinning wreckage debris chunks bouncing along the zig-zag hills & trailing black smoke!
        for (let i = g.debris.length - 1; i >= 0; i--) {
          const db = g.debris[i];
          db.life += dt;
          if (db.life >= db.maxLife) {
            g.debris.splice(i, 1);
            continue;
          }
          db.vy += 680 * dt;
          db.x += db.vx * dt;
          db.y += db.vy * dt;
          db.rot += db.vrot * dt;
          db.smokeTimer = (db.smokeTimer || 0) - dt;
          if (db.smokeTimer <= 0 && db.life < db.maxLife * 0.82) {
            db.smokeTimer = 0.085;
            pushPooled(g, g.particles, 'particleCursor', MAX_PARTICLES, {
              kind: 'smoke',
              x: db.x,
              y: groundBaseY + db.y,
              vx: -14 + (Math.random() - 0.5) * 14,
              vy: -24 - Math.random() * 18,
              r: 4.5 + Math.random() * 3.5,
              rGrow: 12,
              color: Math.random() < 0.5 ? '#18181b' : '#3f3f46',
              alpha: 0.65,
              life: 0,
              maxLife: 0.52 + Math.random() * 0.25,
              gravity: -16,
            });
          }
          const terrY = getDeformedTerrainHeight(db.x, stage.id, g.levelLength, g.seed, g.craters);
          if (db.y >= terrY - db.size * 0.4) {
            db.y = terrY - db.size * 0.4;
            db.vy = -Math.abs(db.vy) * 0.44;
            db.vx *= 0.78;
            db.vrot *= 0.72;
          }
        }

        // Update chain lightning arcs
        for (let i = g.lightnings.length - 1; i >= 0; i--) {
          g.lightnings[i].life += dt;
          if (g.lightnings[i].life >= g.lightnings[i].maxLife) g.lightnings.splice(i, 1);
        }

        } // End hit-stop pause guard
        }; // End runSimStep

        // Fixed-timestep 60Hz accumulator — allow up to 3 sub-steps (0.05s) so phones
        // running at 20–30 FPS stay at full 1.0x real-time speed instead of slow motion!
        g.simAcc = Math.min(0.05, (g.simAcc || 0) + rawDt);
        let simSubSteps = 0;
        while (g.simAcc >= FIXED_DT && simSubSteps < 3) {
          runSimStep(FIXED_DT);
          g.simAcc -= FIXED_DT;
          simSubSteps++;
        }

        // Throttled HUD update (12Hz desktop / 6.6Hz mobile keeps React off the hot frame path)
        g.uiSyncTimer += rawDt;
        if (g.uiSyncTimer >= (isCompactMobile ? 0.15 : 0.08)) {
          g.uiSyncTimer = 0;
          const cdSig = equippedIds.map((id) => (g.cooldowns[id] || 0).toFixed(1)).join('|');
          if (cdSig !== g.lastCooldownSig) {
            g.lastCooldownSig = cdSig;
            setCooldownsUi({ ...g.cooldowns });
          }
          const domeAct = Math.max(0, p.activeDomeTimer || 0);
          const domeCd = Math.max(0, p.activeDomeCooldown || 0);
          const domeSig = `${domeAct.toFixed(1)}|${domeCd.toFixed(1)}`;
          if (domeSig !== g.lastDomeSig) {
            g.lastDomeSig = domeSig;
            setActiveDomeUi({
              activeLeft: domeAct,
              cooldownLeft: domeCd,
            });
          }
          const curSeg = getSegmentInfo(p.x, stage.id, g.levelLength);
          const livingEnemies = g.enemies.filter((e) => e.alive);
          const enemiesHp = livingEnemies.reduce((sum, e) => sum + Math.max(0, Math.ceil(e.hp)), 0);
          const enemiesMaxHp = Math.max(1, g.enemies.reduce((sum, e) => sum + e.maxHp, 0));
          const shieldMax = Math.max(0, Math.round(p.shieldMax || 0));
          const shieldVal = shieldMax > 0 ? Math.max(0, Math.min(shieldMax, Math.round(p.shield || 0))) : 0;
          const shieldPct = shieldMax > 0 ? Math.round((shieldVal / shieldMax) * 100) : 0;
          setHud({
            hp: Math.max(0, Math.ceil(p.hp)),
            maxHp: p.maxHp,
            critical: p.hp <= p.maxHp * 0.2 && p.alive,
            score: g.score,
            credits: Math.max(0, Math.floor((progressCoinsRef.current || 0) + (g.bonusCoins || 0))),
            waveLabel: g.boss.entered && g.boss.alive
              ? 'BOSS'
              : `${Math.min(3, Math.max(1, Math.ceil((p.x / Math.max(1, g.levelLength)) * 3)))}/3`,
            enemiesLeft: livingEnemies.length,
            enemiesHp,
            enemiesMaxHp,
            bossActive: g.boss.entered && g.boss.alive,
            bossName: g.boss.isMonster ? level.monsterName : level.bossName,
            bossTagline: g.boss.isMonster
              ? `Stationary Fortress • ${g.boss.maxHp} HP`
              : level.bossStyle?.tagline || 'Stage Boss',
            bossHp: Math.ceil(g.boss.hp),
            bossMaxHp: g.boss.maxHp,
            bossPhase: g.boss.bossPhase || 1,
            bossSkillLabel: g.boss.bossSkillStage && g.boss.bossSkillStage !== 'idle' ? (g.boss.bossSkillLabel || '') : '',
            isMonsterBoss: g.boss.isMonster,
            shieldReady: shieldMax > 0 && shieldVal > 0,
            shieldVal,
            shieldMax,
            shieldPct,
            fuelPct: Math.round(Math.min(100, 32 + (Math.abs(p.vx) / Math.max(1, tankStats.moveSpeed)) * 68)),
            aimDeg: Math.round(Math.max(-10, Math.min(82, (-aimRef.current.angle * 180) / Math.PI))),
            aimPower: Math.round(aimRef.current.power * 100),
            themeId: curSeg.theme.id,
            zoneName: curSeg.theme.name,
            distanceM: Math.min(g.totalMeters, Math.round(p.x / PIXELS_PER_METER)),
            totalMeters: g.totalMeters,
            progressPct: Math.min(100, Math.round((p.x / g.levelLength) * 100)),
            bossBanner: g.bossBannerTimer > 0,
            finalIntro: (g.finalIntroTimer || 0) > 0,
            zoneBanner: (g.zoneBannerTimer || 0) > 0 ? g.zoneBannerText : '',
            zoneBannerColor: g.zoneBannerColor || '#fbbf24',
            alliesCount: Array.isArray(g.allies) ? g.allies.length : 0,
          });
        }
      }

      // ========== RENDER SCENE (Illustrated Seamless Parallax Backgrounds + Living Skies) ==========
      const segInfo = getSegmentInfo(g.cameraX + w * 0.45, stage.id, g.levelLength);
      const tA = segInfo.theme;
      const tB = THEMES[segInfo.blendThemeId] || tA;
      const blend = segInfo.blend;
      const bgKey = stage.isFinal ? 'final' : tA.id;
      const bgImg = bgSpritesRef.current[bgKey];
      const bgReady = bgImg && bgImg.complete && bgImg.naturalWidth > 0;

      if (bgReady) {
        // Mirror-tiled horizontal parallax background anchored cleanly so painted horizon meets playable groundBaseY!
        const imgAspect = bgImg.naturalWidth / Math.max(1, bgImg.naturalHeight);
        const drawH = Math.max(h * 1.04, w / Math.max(1.4, imgAspect));
        const drawW = Math.max(w * 1.05, drawH * imgAspect);
        const drawY = Math.max(h - drawH, Math.min(0, groundBaseY - drawH * 0.68));
        const scrollX = ((g.cameraX * 0.12) % (drawW * 2) + drawW * 2) % (drawW * 2);

        const drawTile = (offsetX, flipped) => {
          if (flipped) {
            ctx.save();
            ctx.translate(offsetX + drawW, drawY);
            ctx.scale(-1, 1);
            ctx.drawImage(bgImg, 0, 0, drawW + 1, drawH);
            ctx.restore();
          } else {
            ctx.drawImage(bgImg, offsetX, drawY, drawW + 1, drawH);
          }
        };

        for (let idx = -1; idx <= 2; idx++) {
          const tileX = idx * drawW - scrollX;
          if (tileX > w + 10 || tileX + drawW < -10) continue;
          drawTile(tileX, Math.abs(idx) % 2 === 1);
        }

        // Subtle atmospheric biome tint on Stage 6 so players feel progress across the 5 realms behind the Final Fortress
        if (stage.isFinal) {
          ctx.fillStyle =
            tA.id === 'snow'
              ? 'rgba(125, 211, 252, 0.12)'
              : tA.id === 'city'
              ? 'rgba(168, 85, 247, 0.14)'
              : tA.id === 'desert'
              ? 'rgba(251, 191, 36, 0.1)'
              : tA.id === 'forest'
              ? 'rgba(74, 222, 128, 0.08)'
              : 'rgba(15, 23, 42, 0.08)';
          ctx.fillRect(0, 0, w, groundBaseY + 20);
        }
      } else {
        // Fallback sky gradient while image decodes on very first frame
        const skyTop = blend > 0 ? mixHex(tA.skyTop, tB.skyTop, blend) : tA.skyTop;
        const skyMid = blend > 0 ? mixHex(tA.skyMid, tB.skyMid, blend) : tA.skyMid;
        const skyBottom = blend > 0 ? mixHex(tA.skyBottom, tB.skyBottom, blend) : tA.skyBottom;
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, skyTop);
        sky.addColorStop(0.55, skyMid);
        sky.addColorStop(1, skyBottom);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);
      }

      // Twinkling animated stars (City & Final twilight skies!)
      if (bgKey === 'city' || bgKey === 'final') {
        ctx.save();
        for (let i = 0; i < 26; i++) {
          const sx = (((i * 197.3) % 1000) / 1000) * w;
          const sy = (((i * 89.7) % 1000) / 1000) * (groundBaseY * 0.56);
          const tw = 0.25 + 0.75 * Math.abs(Math.sin(g.time * (1.2 + (i % 5) * 0.45) + i * 1.9));
          ctx.globalAlpha = tw * (bgKey === 'final' ? 0.55 : 0.82);
          ctx.fillStyle = i % 4 === 0 ? '#a5f3fc' : i % 5 === 0 ? '#f5d0fe' : '#ffffff';
          ctx.beginPath();
          ctx.arc(sx, sy, i % 3 === 0 ? 1.8 : 1.15, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Continuously drifting multi-layer soft clouds across EVERY stage sky!
      ctx.save();
      const cloudPalette =
        bgKey === 'city'
          ? ['rgba(167, 139, 250, 0.16)', 'rgba(232, 121, 249, 0.08)']
          : bgKey === 'final'
          ? ['rgba(30, 20, 38, 0.34)', 'rgba(251, 146, 60, 0.16)']
          : bgKey === 'military'
          ? ['rgba(51, 65, 85, 0.36)', 'rgba(148, 163, 184, 0.2)']
          : bgKey === 'desert'
          ? ['rgba(255, 247, 237, 0.34)', 'rgba(253, 186, 116, 0.22)']
          : bgKey === 'snow'
          ? ['rgba(248, 250, 252, 0.46)', 'rgba(203, 213, 225, 0.28)']
          : ['rgba(255, 255, 255, 0.62)', 'rgba(224, 242, 254, 0.38)'];

      g.clouds.forEach((c, idx) => {
        const driftTime = g.time * (14 + c.speed * 1300) * (idx % 2 === 0 ? 1 : 0.62);
        const span = w + 340;
        const cx = ((c.x * w - g.cameraX * 0.04 + driftTime) % span + span) % span - 170;
        const cy = c.y * (groundBaseY * 0.72) + Math.sin(g.time * 0.35 + idx) * 3;
        const r = (22 + (idx % 3) * 8) * c.scale;
        ctx.fillStyle = cloudPalette[idx % 2];
        ctx.beginPath();
        ctx.ellipse(cx, cy, r * 2.1, r * 0.72, 0, 0, Math.PI * 2);
        ctx.ellipse(cx - r * 0.85, cy + r * 0.18, r * 1.15, r * 0.56, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + r * 0.9, cy + r * 0.16, r * 1.25, r * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      // Sunbeams / Searchlights / Distant Sky Flashes / Atmospheric Glows over the illustrated image
      if (bgKey === 'forest') {
        ctx.save();
        for (let i = 0; i < 3; i++) {
          const bx = w * (0.25 + i * 0.28) + Math.sin(g.time * 0.25 + i) * 30;
          const beam = ctx.createLinearGradient(bx + 80, 0, bx - 110, groundBaseY);
          beam.addColorStop(0, 'rgba(254, 249, 195, 0.16)');
          beam.addColorStop(1, 'rgba(254, 249, 195, 0)');
          ctx.fillStyle = beam;
          ctx.beginPath();
          ctx.moveTo(bx + 45, 0);
          ctx.lineTo(bx + 125, 0);
          ctx.lineTo(bx - 55, groundBaseY);
          ctx.lineTo(bx - 165, groundBaseY);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else if (bgKey === 'military' || bgKey === 'final') {
        // Dramatic sweeping diagonal searchlight beams + distant artillery flashes!
        ctx.save();
        const beamFracs = bgKey === 'final' ? [0.22, 0.5, 0.78] : [0.26, 0.58, 0.84];
        beamFracs.forEach((frac, idx) => {
          const baseX = w * frac;
          const sweep = Math.sin(g.time * (0.48 + idx * 0.19) + idx * 2.2) * 0.36;
          const topX = baseX + Math.sin(sweep) * 340;
          const lg = ctx.createLinearGradient(baseX, groundBaseY - 30, topX, 0);
          lg.addColorStop(0, bgKey === 'final' ? 'rgba(254, 240, 138, 0.24)' : 'rgba(254, 249, 195, 0.26)');
          lg.addColorStop(1, 'rgba(254, 249, 195, 0)');
          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.moveTo(baseX - 7, groundBaseY - 26);
          ctx.lineTo(topX - 58, 0);
          ctx.lineTo(topX + 58, 0);
          ctx.lineTo(baseX + 7, groundBaseY - 26);
          ctx.closePath();
          ctx.fill();
        });
        const flashPulse = Math.pow(Math.max(0, Math.sin(g.time * 1.4) * Math.sin(g.time * 4.7)), 6);
        if (flashPulse > 0.08) {
          ctx.fillStyle = bgKey === 'final'
            ? `rgba(253, 224, 71, ${flashPulse * 0.28})`
            : `rgba(251, 191, 36, ${flashPulse * 0.24})`;
          ctx.beginPath();
          ctx.arc(w * (0.42 + (Math.floor(g.time * 0.4) % 3) * 0.22), groundBaseY - 120, 210, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (bgKey === 'city') {
        // Subtle pulsing cyan/magenta neon city horizon breathing glow
        const pulse = 0.09 + 0.05 * Math.sin(g.time * 1.8);
        const ng = ctx.createLinearGradient(0, groundBaseY - 120, 0, groundBaseY + 10);
        ng.addColorStop(0, 'rgba(34, 211, 238, 0)');
        ng.addColorStop(0.55, `rgba(232, 121, 249, ${pulse})`);
        ng.addColorStop(1, `rgba(34, 211, 238, ${pulse * 0.9})`);
        ctx.fillStyle = ng;
        ctx.fillRect(0, groundBaseY - 120, w, 130);
      }

      // Soft horizon mist blending painted midground seamlessly into live zig-zag deformable terrain (cached gradient!)
      const hazKey = `${bgKey}|${Math.round(groundBaseY)}`;
      if (!cachedHazGrad || cachedHazKey !== hazKey) {
        cachedHazKey = hazKey;
        cachedHazGrad = ctx.createLinearGradient(0, groundBaseY - 56, 0, groundBaseY + 26);
        cachedHazGrad.addColorStop(0, 'rgba(0,0,0,0)');
        cachedHazGrad.addColorStop(
          1,
          bgKey === 'snow'
            ? 'rgba(224, 242, 254, 0.3)'
            : bgKey === 'desert'
            ? 'rgba(253, 186, 116, 0.26)'
            : bgKey === 'city'
            ? 'rgba(88, 28, 135, 0.22)'
            : bgKey === 'final'
            ? 'rgba(249, 115, 22, 0.16)'
            : 'rgba(15, 23, 42, 0.14)'
        );
      }
      ctx.fillStyle = cachedHazGrad;
      ctx.fillRect(0, groundBaseY - 56, w, 82);

      // Damped directional camera shake transform for world space (decays *= 0.82 per 60Hz frame)
      const shakeX = (g.shakeX || 0) + (g.shake > 0 ? (Math.random() - 0.5) * g.shake * 0.55 : 0);
      const shakeY = (g.shakeY || 0) + (g.shake > 0 ? (Math.random() - 0.5) * g.shake * 0.55 : 0);

      ctx.save();
      ctx.translate(-g.cameraX + shakeX, shakeY);

      // Background terrain props
      const viewStart = g.cameraX - 100;
      const viewEnd = g.cameraX + w + 100;
      g.props.forEach((prop) => {
        if (prop.x < viewStart || prop.x > viewEnd) return;
        drawThemeProps(ctx, prop, groundBaseY, stage.id, g.levelLength, g.seed, g.time);
      });

      // Zone transition signposts for Final Combined Level
      if (stage.isFinal) {
        const segLen = g.levelLength / 5;
        const labels = ['FOREST', 'DESERT', 'SNOW', 'MILITARY', 'CITY'];
        for (let i = 1; i < 5; i++) {
          const sx = segLen * i;
          if (sx < viewStart || sx > viewEnd) continue;
          const sy = groundBaseY + getTerrainHeight(sx, stage.id, g.levelLength, g.seed);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(sx - 3, sy - 66, 6, 70);
          ctx.fillStyle = '#facc15';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(sx - 44, sy - 76, 88, 26, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#0f172a';
          ctx.font = 'bold 12px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(labels[i], sx, sy - 59);
        }
      }

      // Draw Deformed Zig-Zag Hill Climb Terrain (single-pass precomputed surface array + batched runs!)
      const visibleCraters = [];
      const visibleCraterIdx = [];
      for (let ci = 0; ci < g.craters.length; ci++) {
        const cr = g.craters[ci];
        if (cr.x >= viewStart - 190 && cr.x <= viewEnd + 190) {
          visibleCraters.push(cr);
          visibleCraterIdx.push(ci);
        }
      }
      const nukeCraters = [];
      for (let ci = 0; ci < visibleCraters.length; ci++) {
        const cr = visibleCraters[ci];
        if (cr.kind === 'nuke' || cr.circularHole) nukeCraters.push(cr);
      }

      const step = isCompactMobile ? 18 : 12;
      const startX = Math.floor(viewStart / step) * step;
      const endX = Math.ceil(viewEnd / step) * step;
      const nSamples = Math.max(2, Math.floor((endX - startX) / step) + 1);
      const terrainY = new Float32Array(nSamples);
      for (let si = 0; si < nSamples; si++) {
        terrainY[si] =
          groundBaseY +
          getDeformedTerrainHeight(startX + si * step, stage.id, g.levelLength, g.seed, visibleCraters);
      }
      // Fast O(1) linear-interpolated terrain lookup reused by craters, decals & trajectory preview!
      const sampleY = (wx) => {
        const f = (wx - startX) / step;
        if (f <= 0) return terrainY[0];
        if (f >= nSamples - 1) return terrainY[nSamples - 1];
        const i0 = f | 0;
        return terrainY[i0] + (terrainY[i0 + 1] - terrainY[i0]) * (f - i0);
      };

      // Group contiguous slices with matching biome/blend/nuke state into batched polygons (1–3 fills instead of 225!)
      let runStart = 0;
      const getSliceMeta = (si) => {
        const x = startX + si * step;
        const sInfo = getSegmentInfo(x, stage.id, g.levelLength);
        const ta = sInfo.theme;
        const tb = THEMES[sInfo.blendThemeId] || ta;
        const b = sInfo.blend;
        let inNukeHole = false;
        let nukeDepthFrac = 0;
        if (nukeCraters.length > 0) {
          const midX = x + step * 0.5;
          for (let ci = 0; ci < nukeCraters.length; ci++) {
            const cr = nukeCraters[ci];
            const dxN = Math.abs(midX - cr.x);
            const holeR = cr.radius * 0.9;
            if (dxN < holeR) {
              inNukeHole = true;
              const f = Math.max(0, 1 - dxN / holeR);
              if (f > nukeDepthFrac) nukeDepthFrac = f;
            }
          }
        }
        return { ta, tb, b, inNukeHole, nukeDepthFrac };
      };

      let curMeta = getSliceMeta(0);
      const flushTerrainRun = (i0, i1, meta) => {
        if (i1 <= i0) return;
        const { ta, tb, b, inNukeHole, nukeDepthFrac } = meta;
        const bodyColor = b > 0 ? mixHex(ta.groundBody, tb.groundBody, b) : ta.groundBody;
        const deepColor = b > 0 ? mixHex(ta.groundDeep, tb.groundDeep, b) : ta.groundDeep;
        const topColor = b > 0 ? mixHex(ta.groundTop, tb.groundTop, b) : ta.groundTop;
        const lipColor = b > 0 ? mixHex(ta.groundLip, tb.groundLip, b) : ta.groundLip;

        let minY = h;
        for (let k = i0; k <= i1; k++) {
          if (terrainY[k] < minY) minY = terrainY[k];
        }
        const topColKey = inNukeHole ? mixHex(bodyColor, '#18100a', 0.35 + nukeDepthFrac * 0.45) : bodyColor;
        const gradKey = `${topColKey}|${deepColor}|${Math.round(minY / 8) * 8}|${Math.round(h)}`;
        let tg = terrainGradCache.get(gradKey);
        if (!tg) {
          if (terrainGradCache.size > 24) terrainGradCache.clear();
          tg = ctx.createLinearGradient(0, Math.round(minY / 8) * 8, 0, h);
          tg.addColorStop(0, topColKey);
          tg.addColorStop(1, deepColor);
          terrainGradCache.set(gradKey, tg);
        }
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.moveTo(startX + i0 * step, terrainY[i0]);
        for (let k = i0 + 1; k <= i1; k++) {
          ctx.lineTo(startX + k * step, terrainY[k]);
        }
        ctx.lineTo(startX + i1 * step, h + 100);
        ctx.lineTo(startX + i0 * step, h + 100);
        ctx.closePath();
        ctx.fill();

        if (!inNukeHole) {
          ctx.fillStyle = topColor;
          ctx.beginPath();
          ctx.moveTo(startX + i0 * step, terrainY[i0]);
          for (let k = i0 + 1; k <= i1; k++) ctx.lineTo(startX + k * step, terrainY[k]);
          for (let k = i1; k >= i0; k--) ctx.lineTo(startX + k * step, terrainY[k] + 24);
          ctx.closePath();
          ctx.fill();

          if (ta.id === 'city') {
            ctx.strokeStyle = '#facc15';
            ctx.lineWidth = 4;
            ctx.beginPath();
            for (let k = i0; k < i1; k++) {
              const x = startX + k * step;
              if (Math.floor(x / 48) % 2 === 0) {
                ctx.moveTo(x, terrainY[k] + 12);
                ctx.lineTo(x + step, terrainY[k + 1] + 12);
              }
            }
            ctx.stroke();
          } else {
            ctx.fillStyle = ta.groundStripe;
            ctx.beginPath();
            for (let k = i0; k < i1; k++) {
              const x = startX + k * step;
              if (Math.floor(x / 64) % 2 === 0) {
                ctx.moveTo(x, terrainY[k] + 32);
                ctx.lineTo(x + step + 1, terrainY[k + 1] + 32);
                ctx.lineTo(x + step + 1, terrainY[k + 1] + 54);
                ctx.lineTo(x, terrainY[k] + 54);
                ctx.closePath();
              }
            }
            ctx.fill();
          }

          ctx.strokeStyle = lipColor;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(startX + i0 * step, terrainY[i0] + 2);
          for (let k = i0 + 1; k <= i1; k++) ctx.lineTo(startX + k * step, terrainY[k] + 2);
          ctx.stroke();
        } else {
          const wallEdge = mixHex(deepColor, '#09090b', 0.52 + nukeDepthFrac * 0.35);
          const wallOff = 18 + nukeDepthFrac * 18;
          ctx.fillStyle = wallEdge;
          ctx.beginPath();
          ctx.moveTo(startX + i0 * step, terrainY[i0]);
          for (let k = i0 + 1; k <= i1; k++) ctx.lineTo(startX + k * step, terrainY[k]);
          for (let k = i1; k >= i0; k--) ctx.lineTo(startX + k * step, terrainY[k] + wallOff);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#09090b';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(startX + i0 * step, terrainY[i0] + 1);
          for (let k = i0 + 1; k <= i1; k++) ctx.lineTo(startX + k * step, terrainY[k] + 1);
          ctx.stroke();
        }
      };

      for (let si = 1; si < nSamples - 1; si++) {
        const nextMeta = getSliceMeta(si);
        const same =
          nextMeta.inNukeHole === curMeta.inNukeHole &&
          nextMeta.ta.id === curMeta.ta.id &&
          nextMeta.b === curMeta.b &&
          (!nextMeta.inNukeHole || Math.abs(nextMeta.nukeDepthFrac - curMeta.nukeDepthFrac) < 0.25);
        if (!same) {
          flushTerrainRun(runStart, si, curMeta);
          runStart = si;
          curMeta = nextMeta;
        }
      }
      flushTerrainRun(runStart, nSamples - 1, curMeta);

      // Draw Seamless Borderless Cartoon Craters Directly Into the Carved Ground Curve (zero rectangular image patches!)
      const totalCraters = g.craters.length;
      const denseCraters = visibleCraters.length > 16;

      visibleCraters.forEach((c, visIdx) => {
        const pal = BIOME_DAMAGE_PALETTES[c.biomeId] || BIOME_DAMAGE_PALETTES.forest;
        const R = c.radius;
        const D = Math.max(8, c.depth);
        const cyCenter = sampleY(c.x);

        // Subtle age-based fade on oldest marks (faster on small/volley scuffs!)
        const fadeAfter = c.fadeAfter || 42;
        const ageAlpha = c.age > fadeAfter ? Math.max(0.32, 1 - (c.age - fadeAfter) / 24) : 1.0;
        const idxInAll = visibleCraterIdx[visIdx] ?? 999;
        const maxCrVis = isCompactMobile ? 36 : MAX_CRATERS;
        const poolFade = totalCraters >= maxCrVis - 12 && idxInAll < 12 ? Math.max(0.25, idxInAll / 12) : 1.0;
        const alpha = Math.min(ageAlpha, poolFade);

        // Brief 140ms slam-in punch on rim ejecta depth
        const slamDur = c.slamDuration || 0.14;
        const slamPop = c.age < slamDur ? 1.2 - (c.age / slamDur) * 0.2 : 1.0;

        ctx.save();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        // 1. Seamless carved inner scorch polygon following the exact deformed ground surface (NO straight bounds!)
        const lobes = c.scorchLobes || [
          { u: -1, depthFrac: 0.18 }, { u: -0.65, depthFrac: 0.65 }, { u: -0.25, depthFrac: 1.05 },
          { u: 0.0, depthFrac: 1.15 }, { u: 0.35, depthFrac: 0.96 }, { u: 0.72, depthFrac: 0.58 }, { u: 1, depthFrac: 0.16 },
        ];
        const surfaceSamples = isCompactMobile ? (denseCraters ? 5 : 6) : (denseCraters ? 8 : 10);
        const scorchSpan = R * 1.14;
        const buildScorchPath = (spanMult, depthMult) => {
          ctx.beginPath();
          for (let si = 0; si <= surfaceSamples; si++) {
            const u = (si / surfaceSamples) * 2 - 1;
            const wx = c.x + u * scorchSpan * spanMult;
            const wy = sampleY(wx) - 1;
            if (si === 0) ctx.moveTo(wx, wy);
            else ctx.lineTo(wx, wy);
          }
          const scorchDepth = (22 + D * 1.55) * depthMult * slamPop;
          for (let li = lobes.length - 1; li >= 0; li--) {
            const lb = lobes[li];
            const wx = c.x + lb.u * scorchSpan * spanMult;
            const wy = sampleY(wx) + scorchDepth * lb.depthFrac;
            ctx.lineTo(wx, wy);
          }
          ctx.closePath();
        };

        // Fast source-over translucent scorch bowl (avoids slow Chrome 'multiply' compositing readbacks!)
        ctx.globalAlpha = Math.min(0.68, 0.48 + c.stackLevel * 0.08) * alpha;
        buildScorchPath(1.0, 1.0);
        ctx.fillStyle = c.stackLevel >= 1 ? '#1a0a02' : pal.scorch;
        ctx.fill();

        // Rich cartoon inner bowl shade right beneath the carved dip
        ctx.globalAlpha = Math.min(0.84, 0.62 + c.stackLevel * 0.08) * alpha;
        buildScorchPath(0.82, 0.58);
        ctx.fillStyle = pal.center;
        ctx.fill();

        // 2. Final / Nuke soft warm glow embedded inside the carved bowl (pre-baked radial stamp!)
        if (c.kind === 'nuke' && (c.glowTimer || 0) > 0) {
          const nukeStamp = getRadialStamp('rgba(254, 240, 138, 0.9)', 'rgba(251, 146, 60, 0.55)');
          if (nukeStamp) {
            ctx.globalAlpha = Math.min(0.68, (c.glowTimer / 2.6) * 0.68) * alpha;
            const gw = R * 2.5;
            const gh = Math.max(44, (D + 18) * 2);
            ctx.drawImage(nukeStamp, c.x - gw / 2, cyCenter + 6 - gh / 2, gw, gh);
          }
        }
        if (c.finalGlow) {
          const finalStamp = getRadialStamp('rgba(251, 146, 60, 0.65)', 'rgba(192, 132, 252, 0.35)');
          if (finalStamp) {
            ctx.globalAlpha = 0.6 * alpha;
            const gw = R * 2.2;
            const gh = Math.max(36, (D + 14) * 2);
            ctx.drawImage(finalStamp, c.x - gw / 2, cyCenter + 8 - gh / 2, gw, gh);
          }
        }

        // 3. Single-pass comic-inked crater bowl outline tracing the actual carved ground curve
        const outlineSpan = R * 1.04;
        ctx.globalAlpha = 0.9 * alpha;
        ctx.strokeStyle = pal.outline;
        ctx.lineWidth = c.kind === 'nuke' ? 7 : 5;
        ctx.beginPath();
        for (let oi = 0; oi <= surfaceSamples; oi++) {
          const u = (oi / surfaceSamples) * 2 - 1;
          const wx = c.x + u * outlineSpan;
          const wy = sampleY(wx) + 1;
          if (oi === 0) ctx.moveTo(wx, wy);
          else ctx.lineTo(wx, wy);
        }
        ctx.stroke();

        // Subtle warm/frost/rim edge highlight inside upper bowl lip
        ctx.globalAlpha = 0.55 * alpha;
        ctx.strokeStyle = c.kind === 'frost' ? '#e0f2fe' : pal.rimHighlight;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let si = 2; si <= surfaceSamples - 2; si++) {
          const u = (si / surfaceSamples) * 2 - 1;
          const wx = c.x + u * (R * 0.85);
          const wy = sampleY(wx) + 6;
          if (si === 2) ctx.moveTo(wx, wy);
          else ctx.lineTo(wx, wy);
        }
        ctx.stroke();

        // 4. Branching jagged ground fractures radiating downward into the earth body (+ pulsing molten lava cracks!)
        const lavaPulse = 0.55 + Math.sin(g.time * 5.2 + c.x * 0.05) * 0.35;
        const drawCrackStroke = (startX, startY, refY, pts, strokeStyle, lineW, lineAlpha) => {
          ctx.globalAlpha = lineAlpha;
          ctx.strokeStyle = strokeStyle;
          ctx.lineWidth = lineW;
          ctx.beginPath();
          ctx.moveTo(startX, startY);
          pts.forEach((pt) => ctx.lineTo(c.x + pt.dx, refY + pt.dy));
          ctx.stroke();
        };

        c.cracks.forEach((cr) => {
          const sx = c.x + (cr.startDx || 0);
          const sy = sampleY(sx) + 4;
          const isMolten = cr.isGlowing && (c.emberTimer || 0) > 0;
          if (isMolten) {
            const eFade = Math.min(1, c.emberTimer / 5.2);
            // Dark fissure casing first so molten glow sits cleanly inside the carved crack
            drawCrackStroke(sx, sy, sy, cr.pts, '#2b0b02', c.kind === 'nuke' ? 6.2 : 4.6, 0.88 * alpha);
            drawCrackStroke(
              sx, sy, sy, cr.pts,
              c.kind === 'nuke' ? '#fef08a' : '#f97316',
              c.kind === 'nuke' ? 3.2 : 2.3,
              lavaPulse * eFade * alpha
            );
            if (cr.branch) {
              const bx = c.x + cr.branch.start.dx;
              const by = sy + cr.branch.start.dy;
              drawCrackStroke(bx, by, sy, cr.branch.pts, '#2b0b02', 3.4, 0.72 * alpha);
              drawCrackStroke(bx, by, sy, cr.branch.pts, '#fb923c', 1.7, lavaPulse * eFade * 0.85 * alpha);
            }
          } else {
            drawCrackStroke(sx, sy, sy, cr.pts, pal.crack, c.crackStyle === 'asphalt' ? 2.6 : 2.1, (c.crackStyle === 'ice' ? 0.86 : 0.78) * alpha);
            if (cr.branch) {
              const bx = c.x + cr.branch.start.dx;
              const by = sy + cr.branch.start.dy;
              drawCrackStroke(bx, by, sy, cr.branch.pts, pal.crack, 1.5, 0.62 * alpha);
            }
          }
        });

        // 5. Biome-specific embedded details along the crater rim (no rectangular sprites!)
        if (c.biomeId === 'forest') {
          // Shredded grass tufts & crooked dark-brown broken roots poking out of the rim
          (c.rimExtras || []).forEach((ex) => {
            const rx = c.x + ex.dx;
            const ry = sampleY(rx);
            ctx.globalAlpha = 0.94 * alpha;
            if (ex.kind === 0) {
              // Broken crooked root poking into the crater bowl
              ctx.strokeStyle = pal.outline;
              ctx.lineWidth = 4.6;
              ctx.beginPath();
              ctx.moveTo(rx, ry + 5);
              ctx.lineTo(rx - ex.side * ex.size * 0.65, ry + ex.size * 0.75);
              ctx.stroke();
              ctx.strokeStyle = pal.root || '#5c2c0e';
              ctx.lineWidth = 2.4;
              ctx.stroke();
            } else {
              // Shredded grass blade tuft
              ctx.fillStyle = pal.rim;
              ctx.strokeStyle = pal.outline;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(rx - 5, ry + 2);
              ctx.lineTo(rx + ex.side * 4, ry - ex.size * 0.85);
              ctx.lineTo(rx + 2, ry + 1);
              ctx.lineTo(rx + ex.side * 10, ry - ex.size * 0.6);
              ctx.lineTo(rx + 6, ry + 2);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            }
          });
        } else if (c.biomeId === 'desert') {
          // Warm sand-spray streaks fanning outward from both crater lips
          (c.rimExtras || []).forEach((ex) => {
            const rx = c.x + ex.dx;
            const ry = sampleY(rx);
            ctx.globalAlpha = 0.68 * alpha;
            ctx.strokeStyle = ex.kind === 0 ? '#d97706' : '#fde68a';
            ctx.lineWidth = ex.kind === 0 ? 3.2 : 2.0;
            ctx.beginPath();
            ctx.moveTo(rx, ry + 2);
            ctx.lineTo(rx + ex.side * (ex.size * 1.45), ry + 6);
            ctx.stroke();
          });
        } else if (c.biomeId === 'snow') {
          // Fractured icy-blue crystalline rim shards jutting out at crisp angles
          (c.rimExtras || []).forEach((ex) => {
            const rx = c.x + ex.dx;
            const ry = sampleY(rx);
            ctx.save();
            ctx.translate(rx, ry + 1);
            ctx.rotate(ex.tilt * 0.8);
            ctx.globalAlpha = 0.9 * alpha;
            ctx.fillStyle = ex.kind === 0 ? '#bae6fd' : '#e0f2fe';
            ctx.strokeStyle = '#0369a1';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(-5, 3);
            ctx.lineTo(0, -ex.size * 1.05 * slamPop);
            ctx.lineTo(6, 3);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          });
        } else if (c.biomeId === 'military') {
          // Torn sandbag chunks slumped along both crater rims
          (c.rimExtras || []).forEach((ex) => {
            if (ex.kind !== 0) return;
            const rx = c.x + ex.dx;
            const ry = sampleY(rx);
            ctx.save();
            ctx.translate(rx, ry - 2);
            ctx.rotate(ex.tilt * 0.35);
            ctx.globalAlpha = 0.92 * alpha;
            ctx.fillStyle = pal.sandbag || '#c2b280';
            ctx.strokeStyle = pal.outline;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(-ex.size * 0.72, -5, ex.size * 1.44, 9, 4);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          });
        } else if (c.biomeId === 'city') {
          // Shattered upturned asphalt pavement slabs & bent rusty rebar inside the carved road!
          (c.rimExtras || []).forEach((ex) => {
            const rx = c.x + ex.dx;
            const ry = sampleY(rx);
            ctx.save();
            ctx.translate(rx, ry + 1);
            ctx.rotate(ex.tilt * 0.55);
            ctx.globalAlpha = 0.95 * alpha;
            ctx.fillStyle = ex.kind === 0 ? '#334155' : '#64748b';
            ctx.strokeStyle = '#020617';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-ex.size * 0.8, 3);
            ctx.lineTo(-ex.size * 0.55, -5);
            ctx.lineTo(ex.size * 0.65, -4);
            ctx.lineTo(ex.size * 0.85, 4);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          });
          if (c.rebarCount > 0) {
            ctx.globalAlpha = 0.9 * alpha;
            ctx.strokeStyle = pal.rebar || '#b45309';
            ctx.lineWidth = 2.2;
            for (let rb = 0; rb < c.rebarCount; rb++) {
              const rx = c.x + (rb - (c.rebarCount - 1) / 2) * (R * 0.34);
              const ry = sampleY(rx) + 5;
              ctx.beginPath();
              ctx.moveTo(rx - 6, ry + 2);
              ctx.lineTo(rx + 2, ry - 5);
              ctx.lineTo(rx + 9, ry + 1);
              ctx.stroke();
            }
          }
        }

        // 6. Irregular jagged cartoon rim mounds hugging the deformed left/right edges
        (c.lipMounds || []).forEach((md) => {
          const mx = c.x + md.dx;
          const my = sampleY(mx);
          const mw = md.w;
          const mh = md.h * slamPop;
          ctx.globalAlpha = 0.94 * alpha;
          ctx.fillStyle = md.isChunk ? pal.center : pal.rimBody;
          ctx.strokeStyle = pal.outline;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(mx - mw * 0.6, my + 3);
          ctx.lineTo(mx - mw * 0.25 + md.skew * 6, my - mh * 0.72);
          ctx.lineTo(mx + mw * md.peakOff, my - mh);
          ctx.lineTo(mx + mw * 0.35, my - mh * 0.62);
          ctx.lineTo(mx + mw * 0.6, my + 3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          // Warm cartoon top highlight edge on mound
          ctx.strokeStyle = pal.rimHighlight;
          ctx.lineWidth = 1.4;
          ctx.globalAlpha = 0.45 * alpha;
          ctx.beginPath();
          ctx.moveTo(mx - mw * 0.24 + md.skew * 6, my - mh * 0.68);
          ctx.lineTo(mx + mw * md.peakOff, my - mh + 1.5);
          ctx.stroke();
        });

        // 7. Scattered comic-outlined loose stones & pebbles overlapping the rim and bowl floor
        const skipOldPebbles = isCompactMobile && visibleCraters.length > 8 && visIdx < visibleCraters.length - 8;
        if (!skipOldPebbles) (c.stones || []).forEach((st) => {
          const sx = c.x + st.dx;
          const sy = sampleY(sx) + (st.inside ? 3 + st.dy * 0.4 : -1.5);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(st.rot);
          ctx.globalAlpha = 0.95 * alpha;
          ctx.fillStyle = st.shade === 0 ? pal.rimBody : st.shade === 1 ? pal.center : pal.rimHighlight;
          ctx.strokeStyle = pal.outline;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-st.rx, st.ry * 0.4);
          ctx.lineTo(-st.rx * 0.5, -st.ry);
          ctx.lineTo(st.rx * 0.55, -st.ry * 0.75);
          ctx.lineTo(st.rx, st.ry * 0.35);
          ctx.lineTo(st.rx * 0.2, st.ry);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });

        // 8. Active Elemental Effects Curved Into the Carved Bowl (no rectangular overlays!)
        if (c.kind === 'frost' && c.frostTimer > 0) {
          const fAlpha = Math.min(1, c.frostTimer / Math.max(1, c.frostMax)) * alpha;
          ctx.globalAlpha = 0.72 * fAlpha;
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 5;
          ctx.beginPath();
          for (let si = 1; si <= surfaceSamples - 1; si++) {
            const u = (si / surfaceSamples) * 2 - 1;
            const wx = c.x + u * (R * 0.95);
            const wy = sampleY(wx) + 2;
            if (si === 1) ctx.moveTo(wx, wy);
            else ctx.lineTo(wx, wy);
          }
          ctx.stroke();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.2;
          ctx.stroke();
        }

        if (c.kind === 'acid' && c.poolTimer > 0) {
          const pAlpha = Math.min(1, c.poolTimer / Math.max(1, c.poolMax)) * alpha;
          ctx.globalAlpha = 0.9 * pAlpha;
          ctx.beginPath();
          for (let si = 2; si <= surfaceSamples - 2; si++) {
            const u = (si / surfaceSamples) * 2 - 1;
            const wx = c.x + u * (R * 0.8);
            const wy = sampleY(wx) + Math.sin(g.time * 6 + si) * 1.4;
            if (si === 2) ctx.moveTo(wx, wy);
            else ctx.lineTo(wx, wy);
          }
          for (let si = surfaceSamples - 2; si >= 2; si--) {
            const u = (si / surfaceSamples) * 2 - 1;
            const wx = c.x + u * (R * 0.8);
            const belly = (1 - u * u) * (8 + D * 0.45);
            ctx.lineTo(wx, sampleY(wx) + belly);
          }
          ctx.closePath();
          const poolGrad = ctx.createLinearGradient(c.x, cyCenter - 2, c.x, cyCenter + 14 + D * 0.4);
          poolGrad.addColorStop(0, '#c084fc');
          poolGrad.addColorStop(0.55, '#a3e635');
          poolGrad.addColorStop(1, '#365314');
          ctx.fillStyle = poolGrad;
          ctx.fill();
          ctx.strokeStyle = '#365314';
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        // Animated rising heat-distortion ribbons for Blaze / Lava bowls (NOT nuke — pure destructive land hole!)
        if (c.kind !== 'nuke' && (c.kind === 'blaze' || c.lavaSeams) && (c.emberTimer || 0) > 0) {
          const hFade = Math.min(1, c.emberTimer / 5.2) * alpha;
          ctx.globalAlpha = 0.24 * hFade;
          ctx.strokeStyle = c.kind === 'nuke' ? '#fef08a' : '#fdba74';
          ctx.lineWidth = 2.6;
          for (let hi = -1; hi <= 1; hi++) {
            const hx = c.x + hi * (R * 0.28);
            const hy = sampleY(hx) - 2;
            const sway = Math.sin(g.time * 7.5 + hi * 2.1 + c.x * 0.05) * 6;
            ctx.beginPath();
            ctx.moveTo(hx, hy);
            ctx.quadraticCurveTo(hx + sway, hy - 18, hx - sway * 0.6, hy - 34);
            ctx.stroke();
          }
        }

        // Volt residual electric surface arc flickers tracing the carved bowl
        if (c.kind === 'volt' && c.sparkTimer > 0) {
          ctx.globalAlpha = 0.9 * alpha;
          ctx.strokeStyle = Math.sin(g.time * 42 + c.x) > 0 ? '#fde047' : '#38bdf8';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          const lx = c.x - R * 0.55;
          const mx1 = c.x - R * 0.18;
          const mx2 = c.x + R * 0.18;
          const rx = c.x + R * 0.55;
          ctx.moveTo(lx, sampleY(lx) + 1);
          ctx.lineTo(mx1, sampleY(mx1) - 6 + Math.sin(g.time * 36) * 5);
          ctx.lineTo(mx2, sampleY(mx2) + 3);
          ctx.lineTo(rx, sampleY(rx) - 2);
          ctx.stroke();
        }

        ctx.restore();
      });

      // Nuke craters carve directly into the real land above (no glowing pit sticker or image decal!)
      // Draw softly masked, slope-aligned elemental ground decals (acid / electric / frost ONLY — no nuke image!)
      if (Array.isArray(g.groundDecals) && g.groundDecals.length > 0) {
        g.groundDecals.forEach((d) => {
          if (d.elementalType === 'nuke') return;
          if (d.x + d.radius * 1.4 < viewStart || d.x - d.radius * 1.4 > viewEnd) return;
          const surfY = sampleY(d.x);
          const fadeA = d.age > d.fadeAfter ? Math.max(0, 1 - (d.age - d.fadeAfter) / Math.max(1, d.maxAge - d.fadeAfter)) : 1;
          if (fadeA <= 0.02) return;

          // 1. Blended stylized crater sprite masked softly inside a slope-aligned ellipse
          const spr = d.sprite ? craterSpritesRef.current?.[d.sprite] : null;
          if (spr && spr.complete && spr.naturalWidth > 0) {
            ctx.save();
            ctx.translate(d.x, surfY + 6);
            ctx.rotate(d.angle || 0);
            ctx.globalAlpha = 0.72 * fadeA;
            const ew = d.radius * 1.38;
            const eh = Math.max(28, d.radius * 0.44);
            ctx.beginPath();
            ctx.ellipse(0, 0, ew * 0.52, eh * 0.62, 0, 0, Math.PI * 2);
            ctx.clip();
            ctx.drawImage(spr, -ew * 0.62, -eh * 1.08, ew * 1.24, eh * 1.9);
            ctx.restore();
          }

          // 2. Persistent Acid venom-green terrain tint (#84CC16 / #4D7C0F) via pre-baked radial stamp!
          if (d.elementalType === 'acid' && d.zoneTimer > 0) {
            const zA = Math.min(1, d.zoneTimer / Math.max(1, d.zoneDuration || 6)) * fadeA;
            const acidStamp = getRadialStamp('#84CC16', '#4D7C0F');
            if (acidStamp) {
              ctx.save();
              ctx.globalAlpha = 0.58 * zA;
              ctx.translate(d.x, surfY + 4);
              ctx.rotate(d.angle || 0);
              const aw = d.radius * 2.16;
              ctx.drawImage(acidStamp, -aw / 2, -22, aw, 44);
              ctx.restore();
            }
          }

          // 3. Electric branching #38BDF8 ground shock arcs (arcCount: 6, visual-only ambient sparks!)
          if (d.elementalType === 'electric' && d.arcTimer > 0) {
            const eA = Math.min(1, d.arcTimer / Math.max(1, d.arcMax || 2.8)) * fadeA;
            const angles = d.arcAngles || [-1.2, -0.7, -0.25, 0.25, 0.7, 1.2];
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            angles.forEach((ang, ai) => {
              const pulse = Math.sin(g.time * 34 + ai * 2.7 + d.seed) > -0.25;
              if (!pulse) return;
              const len = d.radius * (0.48 + (ai % 3) * 0.22);
              const mx = d.x + Math.cos(ang) * len * 0.45;
              const my = surfY + 2 - Math.abs(Math.sin(ang + ai)) * 12 + Math.sin(g.time * 48 + ai) * 6;
              const ex = d.x + Math.cos(ang) * len;
              const ey = sampleY(ex) + 1;
              ctx.globalAlpha = 0.9 * eA;
              ctx.strokeStyle = '#38BDF8';
              ctx.lineWidth = 3.2;
              ctx.beginPath();
              ctx.moveTo(d.x, surfY + 2);
              ctx.lineTo(mx, my);
              ctx.lineTo(ex, ey);
              ctx.stroke();
              ctx.strokeStyle = '#e0f2fe';
              ctx.lineWidth = 1.4;
              ctx.stroke();
            });
            ctx.restore();
          }
        });
      }

      // Draw Player Real-Time Dotted Curved Trajectory Arc (locked canonical speed/gravity so arc NEVER jumps!)
      if (g.player.alive && phaseRef.current === 'playing') {
        const m = MISSILES.find((item) => item.id === selectedMissileRef.current) || MISSILES[0];
        const muzzle = getMissileMuzzleWorld(g.player);
        const powerScale = (0.55 + aimRef.current.power * 0.65) * tankStats.rangeMult;
        const speed = CANONICAL_AIM_SPEED * powerScale;
        const vx = Math.cos(aimRef.current.angle) * speed;
        const vy = Math.sin(aimRef.current.angle) * speed;
        const grav = CANONICAL_AIM_GRAVITY + PLAYER_GRAVITY_OFFSET;

        let impactPt = null;
        for (let stepIdx = 1; stepIdx <= 38; stepIdx++) {
          const simT = stepIdx * 0.08;
          const sx = muzzle.x + vx * simT;
          const sy = muzzle.y + vy * simT + 0.5 * grav * simT * simT;
          const ty = sampleY(sx) - groundBaseY;
          if (sy >= ty) {
            impactPt = { x: sx, y: groundBaseY + ty };
            break;
          }
          const alpha = Math.max(0.16, 0.92 - stepIdx * 0.02);
          ctx.fillStyle = m.id === 'heavy'
            ? `rgba(251, 113, 133, ${alpha})`
            : m.id === 'multi'
            ? `rgba(56, 189, 248, ${alpha})`
            : `rgba(255, 255, 255, ${alpha})`;
          ctx.strokeStyle = `rgba(15, 23, 42, ${alpha * 0.7})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(sx, groundBaseY + sy, m.id === 'heavy' ? 5.2 : 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        // Impact reticle ring where missile will hit!
        if (impactPt) {
          ctx.save();
          ctx.strokeStyle = m.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(impactPt.x, impactPt.y, 16 + Math.sin(g.time * 10) * 3, 6, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Subtle touch-aim guide rails drawn ONLY while actively sliding thumbs in empty mobile space
      if (phaseRef.current === 'playing') {
        const ta = touchAimRef.current;
        const nowMs = performance.now();
        const rightFade = ta.rightId !== null ? 1 : Math.max(0, 1 - (nowMs - ta.rightActiveAt) / 280);
        const leftFade = ta.leftId !== null ? 1 : Math.max(0, 1 - (nowMs - ta.leftActiveAt) / 280);

        if (rightFade > 0.02) {
          const rx = rawW - 24;
          const ryTop = rawH * 0.14;
          const ryBot = rawH * 0.78;
          const dotY = Math.max(ryTop, Math.min(ryBot, ta.rightY));
          const degVal = Math.round(Math.max(-10, Math.min(82, (-aimRef.current.angle * 180) / Math.PI)));
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.globalAlpha = 0.78 * rightFade;
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(rx, ryTop);
          ctx.lineTo(rx, ryBot);
          ctx.stroke();
          ctx.fillStyle = '#fbbf24';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(rx, dotY, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.font = 'bold 12px "Bungee", system-ui, sans-serif';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3;
          ctx.strokeText(`${degVal}°`, rx - 14, dotY);
          ctx.fillStyle = '#fde047';
          ctx.fillText(`${degVal}°`, rx - 14, dotY);
          ctx.restore();
        }

        if (leftFade > 0.02) {
          const lxMin = rawW * 0.05;
          const lxMax = rawW * 0.46;
          const ly = Math.max(rawH * 0.2, Math.min(rawH * 0.66, ta.leftY));
          const dotX = Math.max(lxMin, Math.min(lxMax, ta.leftX));
          const pwrPct = Math.round(aimRef.current.power * 100);
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.globalAlpha = 0.78 * leftFade;
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(lxMin, ly);
          ctx.lineTo(lxMax, ly);
          ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(dotX, ly, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.font = 'bold 12px "Bungee", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3;
          ctx.strokeText(`${pwrPct}%`, dotX, ly - 12);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText(`${pwrPct}%`, dotX, ly - 12);
          ctx.restore();
        }
      }

      // Draw Enemy Warning Arcs + Serious Boss Power Charge Auras starting from exact muzzle anchor!
      const drawEnemies = [...g.enemies, ...(g.boss.alive ? [g.boss] : [])];
      drawEnemies.forEach((e) => {
        if (!e.alive || e.warningTimer <= 0 || !e.warningTarget) return;
        const shot = e.warningTarget;
        const charge = 1 - e.warningTimer / e.warningDuration;
        const muzzleStart = getEnemyMuzzleWorld(e, 0);
        const wArch = getEnemyArchetype(e.archetypeId);
        const powerCol = wArch.muzzleFlashColor || '#ef4444';

        // Serious Boss power charge-up aura & tightening concentric lock ring at muzzle!
        if (e.isBoss) {
          const auraR = (68 + Math.sin(g.time * 18) * 10) * (e.scale || 1.2);
          ctx.save();
          const auraStamp = getRadialStamp(`${powerCol}44`, `${powerCol}18`);
          if (auraStamp) {
            const ay = groundBaseY + e.y - 44 * (e.scale || 1);
            ctx.drawImage(auraStamp, e.x - auraR, ay - auraR, auraR * 2, auraR * 2);
          }

          const lockR = Math.max(8, (1 - charge) * 42 + 8);
          ctx.strokeStyle = powerCol;
          ctx.lineWidth = 3;
          ctx.globalAlpha = 0.55 + charge * 0.45;
          ctx.beginPath();
          ctx.arc(muzzleStart.x, groundBaseY + muzzleStart.y, lockR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        ctx.save();
        ctx.strokeStyle = e.isBoss ? powerCol : `rgba(239, 68, 68, ${0.28 + charge * 0.55})`;
        ctx.globalAlpha = 0.32 + charge * 0.6;
        ctx.lineWidth = e.isBoss ? 4.5 : 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        for (let k = 0; k <= 18; k++) {
          const tt = (k / 18) * shot.flightTime;
          const ax = muzzleStart.x + shot.vx * tt;
          const ay = groundBaseY + muzzleStart.y + shot.vy * tt + 0.5 * shot.grav * tt * tt;
          if (k === 0) ctx.moveTo(ax, ay);
          else ctx.lineTo(ax, ay);
        }
        ctx.stroke();
        ctx.restore();

        // Blinking red "!" warning badge above scaled turret
        ctx.save();
        const wy = groundBaseY + e.y - Math.round((e.isMonster || e.isMegaBoss ? 174 : e.isBoss ? 104 : 74) * (e.scale || 1)) + Math.sin(g.time * 28) * 3;
        ctx.fillStyle = charge > 0.5 ? '#fde047' : powerCol;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, wy, e.isBoss ? 16 : 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.font = '900 18px Fredoka, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', e.x, wy + 1);
        ctx.restore();
      });

      // Draw Enemies + Boss + Final Stationary Triple-Cannon Monster Fortress (frustum-culled!)
      drawEnemies.forEach((e) => {
        if (!e.alive || e.x < viewStart - 160 || e.x > viewEnd + 160) return;
        const isFrozen = (e.freezeTimer || 0) > 0;
        const isPoisoned = (e.poisonTimer || 0) > 0;
        const isBurning = (e.burnTimer || 0) > 0 || (e.scorchTimer || 0) > 0;
        const statusTint = isFrozen
          ? '#38bdf8'
          : isPoisoned
          ? '#84cc16'
          : isBurning
          ? '#f97316'
          : null;
        const poisonWobble = isPoisoned
          ? Math.sin(g.time * ((e.poisonWobbleTimer || 0) > 0 ? 28 : 8)) * ((e.poisonWobbleTimer || 0) > 0 ? 0.088 : 0.042)
          : 0;

        // Supernatural Boss Aura & Skill Telegraph Ring
        if (e.isBoss && e.aiState === 'ENGAGED') {
          const es = e.scale || 1;
          const by = groundBaseY + e.y;
          const isP2 = e.bossPhase === 2;
          const isWindup = e.bossSkillStage === 'windup';
          const auraColor = isP2 ? 'rgba(232, 121, 249, 0.34)' : 'rgba(244, 63, 94, 0.26)';
          const pulse = 0.88 + Math.sin(g.time * (isWindup ? 16 : 6)) * 0.14;
          ctx.save();
          ctx.fillStyle = auraColor;
          ctx.beginPath();
          ctx.ellipse(e.x, by + 2, 74 * es * pulse, 16 * es * pulse, 0, 0, Math.PI * 2);
          ctx.fill();
          if (isWindup || isP2) {
            ctx.strokeStyle = isWindup ? '#fbbf24' : '#e879f9';
            ctx.lineWidth = isWindup ? 3.2 : 2;
            ctx.globalAlpha = isWindup ? 0.85 : 0.45;
            ctx.beginPath();
            ctx.arc(e.x, by - 42 * es, (isWindup ? 66 : 58) * es * pulse, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }
        drawEnemyTank(ctx, {
          enemyId: e.id,
          archetypeId: e.archetypeId,
          x: e.x,
          y: groundBaseY + e.y + 4,
          angle: e.angle,
          vx: e.vx + (e.knockbackVx || 0),
          wheelPhase: e.wheelPhase,
          trackOffset: e.isMonster ? 0 : (e.trackOffset || 0),
          wheelAngle: e.isMonster ? 0 : (e.wheelAngle || 0),
          turretAngle: e.turretAngle,
          turretLagAngle: e.turretLagAngle || 0,
          hullYOffset: e.suspCompress || 0,
          recoil: e.recoil,
          recoilOffset: e.recoilOffset || 0,
          recoilPitch: e.recoilPitch || 0,
          time: g.time,
          isBoss: e.isBoss,
          isMonster: Boolean(e.isMonster),
          isElite: Boolean(e.isElite),
          isFrozen,
          freezeTimer: e.freezeTimer || 0,
          freezeMax: e.freezeMax || 2.0,
          isBurning,
          isPoisoned,
          bossStyle: e.bossStyle || null,
          variant: e.variant,
          scale: e.scale || 1,
          hitFlash: e.hitFlash,
          hitFlashColor: e.hitFlashColor || '#ffffff',
          statusTint,
          tiltAngle: (e.tiltAngle || 0) + poisonWobble,
          jitterX: e.jitterX || 0,
          jitterY: e.jitterY || 0,
          charging: e.warningTimer > 0 ? 1 - e.warningTimer / e.warningDuration : 0,
          muzzleFlashTimer: e.muzzleFlashTimer || 0,
          muzzleFlashAngle: e.muzzleFlashAngle ?? e.turretAngle,
          muzzleFlashes: e.muzzleFlashes || null,
          barrelRecoils: e.barrelRecoils || null,
          podFlashes: e.podFlashes || null,
          rollerPhase: e.rollerPhase || 0,
          fireAnimTimer: e.fireAnimTimer || 0,
          hpRatio: e.hp / e.maxHp,
          showOverheadHp: e.id !== g.boss.id,
        });
      });

      // Draw Stage Infantry & Creature Attackers via 3×3 Sprite-Sheet Slicer (fallback to rigRenderer if sheet unloaded!)
      if (Array.isArray(g.infantry)) {
        const cols = 3;
        const rows = 3;
        g.infantry.forEach((u) => {
          if (!u.active) return;
          if (u.x < viewStart - 140 || u.x > viewEnd + 140) return;
          const arch = getInfantryType(u.typeId);
          const spr = infantrySpritesRef.current?.[u.typeId];
          const drawH = (arch.drawHeight || 98) * vpScale;

          if (spr && spr.complete && spr.naturalWidth > 0) {
            const frame = Math.max(0, Math.min(8, u.frame | 0));
            const sw = spr.naturalWidth / cols;
            const sh = spr.naturalHeight / rows;
            const col = frame % cols;
            const row = Math.floor(frame / cols);
            const sx = col * sw;
            const sy = row * sh;
            const drawW = drawH * (sw / Math.max(1, sh));
            const footFrac = arch.cellFeet?.[frame] ?? arch.footYFrac ?? 0.93;
            const footY = drawH * footFrac;
            const baseY = groundBaseY + u.y + (u.hopY || 0);
            const runBounce = u.state === 'alive' && !u.isJumping && Math.abs(u.vx) > 20
              ? Math.abs(Math.sin(u.stridePhase || 0)) * 5.5 * vpScale
              : 0;
            const runLean = u.state === 'alive'
              ? u.isJumping
                ? (u.jumpVx < 0 ? -0.16 : 0.14) + (u.hopVy < 0 ? -0.06 : 0.08)
                : u.animState === 'attack'
                ? u.frame === 3 ? 0.1 : u.frame === 4 ? -0.14 : -0.05
                : Math.max(-0.1, Math.min(0.1, u.vx * 0.00038))
              : 0;
            const slopeRot = (u.slopeAngle || 0) * (frame === 8 ? 0.5 : 0.88) + runLean + (u.torsoRecoil || 0) * 0.4;
            const jumpScaleX = u.state === 'alive' && u.isJumping ? 0.92 : u.state === 'alive' && u.landSquash > 0 ? 1 + u.landSquash * 0.6 : 1;
            const jumpScaleY = u.state === 'alive' && u.isJumping ? 1.1 : u.state === 'alive' && u.landSquash > 0 ? 1 - u.landSquash * 0.48 : 1;
            const heightFrac = Math.max(0.38, 1 - Math.min(180, Math.abs(u.hopY || 0)) / 240);

            // Dynamic grounded contact shadow that shrinks & softens while jumping!
            ctx.save();
            ctx.globalAlpha = 0.42 * heightFrac * (u.alpha ?? 1);
            ctx.fillStyle = '#0f172a';
            ctx.beginPath();
            ctx.ellipse(
              u.x,
              groundBaseY + u.y + 3,
              drawW * (frame === 8 ? 0.44 : 0.3) * heightFrac,
              6 * vpScale * heightFrac,
              u.slopeAngle || 0,
              0,
              Math.PI * 2
            );
            ctx.fill();
            ctx.restore();

            ctx.save();
            ctx.globalAlpha = u.alpha ?? 1;
            ctx.translate(u.x, baseY - runBounce);
            ctx.rotate(slopeRot);
            ctx.scale(jumpScaleX, jumpScaleY);
            ctx.drawImage(spr, sx, sy, sw, sh, -drawW / 2, -footY, drawW, drawH);

            // Crisp 90ms offscreen source-atop white silhouette flash matching exact active cell!
            if (u.hitFlashTimer > 0 && typeof document !== 'undefined') {
              let mask = infantryFlashCacheRef.current.__cellMask;
              if (!mask) {
                mask = document.createElement('canvas');
                mask.width = 160;
                mask.height = 160;
                infantryFlashCacheRef.current.__cellMask = mask;
              }
              const mctx = mask.getContext('2d');
              if (mctx) {
                mctx.clearRect(0, 0, 160, 160);
                mctx.drawImage(spr, sx, sy, sw, sh, 0, 0, 160, 160);
                mctx.globalCompositeOperation = 'source-atop';
                mctx.fillStyle = '#ffffff';
                mctx.fillRect(0, 0, 160, 160);
                mctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = Math.min(1, u.hitFlashTimer / 0.09) * 0.85 * (u.alpha ?? 1);
                ctx.drawImage(mask, -drawW / 2, -footY, drawW, drawH);
              }
            }
            ctx.restore();
          } else {
            drawRiggedUnit(ctx, u, groundBaseY, drawH);
          }

          // Small green HP bar above every alive infantry/creature unit
          if (u.state === 'alive' && u.hp > 0) {
            const hpPct = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
            const bw = 42 * vpScale;
            const bx = u.x - bw / 2;
            const by = groundBaseY + u.y + (u.hopY || 0) - drawH * 0.96 - 10 * vpScale;
            ctx.fillStyle = 'rgba(2,6,23,0.88)';
            ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, 7);
            ctx.fillStyle = '#22c55e';
            ctx.fillRect(bx, by, Math.max(2, bw * hpPct), 4);
          }
        });
      }

      // Draw 4 AI Support Ally Tankers trailing behind hero (Final Combined 10,000m Battle!)
      if (Array.isArray(g.allies) && g.allies.length > 0 && g.player.alive) {
        g.allies.forEach((al) => {
          if (al.x < viewStart - 160 || al.x > viewEnd + 160) return;
          drawPlayerTank(ctx, {
            tankId: al.tankId,
            x: al.x,
            y: groundBaseY + al.y + 4,
            angle: al.angle,
            wheelPhase: al.wheelPhase,
            trackOffset: al.trackOffset || 0,
            wheelAngle: al.wheelAngle || 0,
            animatedTracks: true,
            turretAngle: al.turretAngle,
            recoil: al.recoil,
            time: g.time,
            scale: al.scale || 1.24,
            idleBounce: Math.abs(Math.sin(g.time * 7 + al.slotOffset)) * 0.5,
            hitFlash: 0,
            shieldGlow: 0,
            upgradeLevel: 1,
            hpRatio: 1,
          });
          ctx.save();
          ctx.font = '900 10px Fredoka, sans-serif';
          ctx.textAlign = 'center';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 3;
          const ay = groundBaseY + al.y - 68 * (al.scale || 1.24);
          ctx.strokeText('ALLY', al.x, ay);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillText('ALLY', al.x, ay);
          ctx.restore();
        });
      }

      // Draw Player Tank (matched slope angle + tilt dislocation spring + jitter!)
      if (g.player.alive) {
        drawPlayerTank(ctx, {
          tankId: progress.selectedTank,
          x: g.player.x + (g.player.jitterX || 0),
          y: groundBaseY + g.player.y + 4 + (g.player.jitterY || 0),
          angle: g.player.angle + (g.player.tiltAngle || 0),
          wheelPhase: g.player.wheelPhase,
          trackOffset: g.player.trackOffset || 0,
          wheelAngle: g.player.wheelAngle || 0,
          animatedTracks: true,
          turretAngle: g.player.turretAngle,
          recoil: g.player.recoil,
          time: g.time,
          scale: g.player.scale || 1.48,
          idleBounce: Math.abs(Math.sin(g.time * 8)) * (Math.abs(g.player.vx) > 20 ? 0.6 : 1.0),
          hitFlash: g.player.hitFlash,
          shieldGlow: (g.player.activeDomeTimer || 0) > 0 ? 0 : (g.player.slowTimer || 0) > 0 ? 0.7 : g.player.shieldGlow,
          upgradeLevel,
          hpRatio: g.player.hp / Math.max(1, g.player.maxHp),
        });
      }

      // Draw 16-frame terrain-conforming holographic energy dome around player tank!
      if (g.player.alive && (g.player.activeDomeTimer || 0) > 0) {
        const domeImg = shieldDomeRef.current;
        if (domeImg && domeImg.complete && domeImg.naturalWidth > 0) {
          const el = g.player.activeDomeElapsed || 0;
          const rem = g.player.activeDomeTimer || 0;
          let frameIdx = 14;
          if (el < 1.6) {
            frameIdx = Math.min(15, Math.floor(el * 10));
          } else if (rem <= 1.4) {
            frameIdx = Math.max(0, Math.min(14, Math.floor((rem / 1.4) * 15)));
          } else if ((g.player.domeHitFlash || 0) > 0) {
            frameIdx = 12;
          } else {
            const holdLoop = [13, 14, 15, 14];
            frameIdx = holdLoop[Math.floor(g.time * 4.5) % holdLoop.length];
          }
          const dCols = 4;
          const dRows = 4;
          const sw = domeImg.naturalWidth / dCols;
          const sh = domeImg.naturalHeight / dRows;
          const col = frameIdx % dCols;
          const row = Math.floor(frameIdx / dCols);
          const ps = g.player.scale || 1.48;
          const domeMult = DOME_SIZE_MULT_BY_TANK[progress.selectedTank] || 252;
          const drawW = domeMult * ps;
          const drawH = drawW * (sh / sw);
          const domeCx = g.player.x + (g.player.jitterX || 0);
          const baseHalfW = drawW * 0.405; // Matches measured dome base span (257/320)
          const clipHalfW = drawW * 0.56;
          const sampleN = isCompactMobile ? 12 : 20;

          // Sample real terrain heights (including slopes, hills, valleys & blast craters) under the dome!
          const centerGy = sampleY(domeCx);
          const leftGy = sampleY(domeCx - baseHalfW * 0.72);
          const rightGy = sampleY(domeCx + baseHalfW * 0.72);
          const domeSlope = Math.max(-0.42, Math.min(0.42, Math.atan2(rightGy - leftGy, baseHalfW * 1.44)));
          let maxDip = 0;
          const seamPts = [];
          for (let si = 0; si <= sampleN; si++) {
            const u = si / sampleN;
            const px = domeCx - baseHalfW + u * (baseHalfW * 2);
            const py = sampleY(px);
            if (py - centerGy > maxDip) maxDip = py - centerGy;
            seamPts.push({ x: px, y: py });
          }

          // Clip strictly along the actual landscape contour so bottom NEVER cuts below dirt or looks boxy!
          const clipTopY = centerGy - drawH - 36 * ps;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(domeCx - clipHalfW, clipTopY);
          ctx.lineTo(domeCx + clipHalfW, clipTopY);
          ctx.lineTo(domeCx + clipHalfW, sampleY(domeCx + clipHalfW) + 3);
          for (let si = sampleN; si >= 0; si--) {
            ctx.lineTo(seamPts[si].x, seamPts[si].y + 3);
          }
          ctx.lineTo(domeCx - clipHalfW, sampleY(domeCx - clipHalfW) + 3);
          ctx.closePath();
          ctx.clip();

          // Rotate subtly with terrain angle & extend walls into dips/craters so zero floating gap!
          const extraDrop = Math.min(44 * ps, Math.max(8 * ps, maxDip + 10 * ps));
          const effDrawH = drawH + extraDrop;
          const dx = -drawW / 2;
          const dy = 16 * ps - effDrawH;

          ctx.translate(domeCx, centerGy + (g.player.jitterY || 0));
          ctx.rotate(domeSlope * 0.52);

          // Pass 1: clean translucent glassy hex dome (tank stays crystal-clear inside!)
          ctx.globalAlpha = 0.52;
          ctx.drawImage(domeImg, col * sw, row * sh, sw, sh, dx, dy, drawW, effDrawH);
          // Pass 2: subtle electric additive sheen (flares brighter only when blocking hits!)
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = (g.player.domeHitFlash || 0) > 0 ? 0.55 : 0.16;
          ctx.drawImage(domeImg, col * sw, row * sh, sw, sh, dx, dy, drawW, effDrawH);
          ctx.restore();

          // Pass 3: glowing cyan ground-contact energy rim hugging the exact terrain contour!
          const seamProgress = frameIdx === 0 ? 0.45 : 1.0;
          const sStart = Math.floor(((1 - seamProgress) / 2) * sampleN);
          const sEnd = sampleN - sStart;
          if (sEnd > sStart) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(seamPts[sStart].x, seamPts[sStart].y + 1);
            for (let si = sStart + 1; si <= sEnd; si++) {
              ctx.lineTo(seamPts[si].x, seamPts[si].y + 1);
            }
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
            ctx.lineWidth = (g.player.domeHitFlash || 0) > 0 ? 8 : 5.5;
            ctx.stroke();
            ctx.strokeStyle = (g.player.domeHitFlash || 0) > 0
              ? 'rgba(224, 242, 254, 0.92)'
              : 'rgba(186, 230, 253, 0.62)';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // Glowing Nuke charge-up orb on player barrel tip (250ms before launch!)
      if (g.chargeTimer > 0 && g.player.alive) {
        const mz = getMissileMuzzleWorld(g.player);
        const pct = Math.min(1, 1 - g.chargeTimer / 0.25);
        const r = 10 + pct * 22;
        const chargeStamp = getRadialStamp('#ffffff', '#fde047');
        if (chargeStamp) {
          ctx.drawImage(chargeStamp, mz.x - r, groundBaseY + mz.y - r, r * 2, r * 2);
        }
      }

      // Draw Projectiles (actual flying rocket PNGs rotated along flight angle!)
      g.projectiles.forEach((proj) => {
        if (proj.trail.length > 1) {
          ctx.save();
          ctx.strokeStyle = proj.trailColor;
          ctx.lineWidth = proj.radius * 0.85;
          ctx.lineCap = 'round';
          ctx.beginPath();
          if (proj.trailType === 'electric') {
            // Crackling zigzag yellow-blue lightning trail for Volt!
            proj.trail.forEach((pt, idx) => {
              const jx = idx === 0 || idx === proj.trail.length - 1 ? 0 : (Math.random() - 0.5) * 14;
              const jy = idx === 0 || idx === proj.trail.length - 1 ? 0 : (Math.random() - 0.5) * 14;
              if (idx === 0) ctx.moveTo(pt.x + jx, groundBaseY + pt.y + jy);
              else ctx.lineTo(pt.x + jx, groundBaseY + pt.y + jy);
            });
            ctx.stroke();
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 2.6;
            ctx.stroke();
          } else {
            proj.trail.forEach((pt, idx) => {
              if (idx === 0) ctx.moveTo(pt.x, groundBaseY + pt.y);
              else ctx.lineTo(pt.x, groundBaseY + pt.y);
            });
            ctx.stroke();
          }
          ctx.restore();
        }
        const py = groundBaseY + proj.y;
        const sprKey = proj.fromPlayer ? proj.type : proj.enemyArchetypeId ? getEnemyArchetype(proj.enemyArchetypeId).projectile?.id : null;
        const spr = (proj.image && missileSpritesRef.current?.[proj.image]) || (sprKey ? missileSpritesRef.current?.[sprKey] : null);
        const rot = Math.atan2(proj.vy, proj.vx);
        if (spr && spr.complete && spr.naturalWidth > 0) {
          const drawH =
            proj.type === 'nuke' || proj.radius >= 12
              ? 36
              : proj.type === 'basic-small' || proj.radius <= 7.5
              ? 24
              : proj.type === 'basic-medium' || proj.radius <= 9
              ? 28
              : 32;
          const drawW = drawH * (spr.naturalWidth / Math.max(1, spr.naturalHeight));
          ctx.save();
          ctx.translate(proj.x, py);
          ctx.rotate(rot);
          ctx.drawImage(spr, -drawW * 0.68, -drawH / 2, drawW, drawH);
          ctx.restore();
        } else {
          // Procedural realistic missile fallback (never a plain ball!)
          const mLen = Math.max(20, proj.radius * 2.8);
          const mRad = Math.max(4.5, proj.radius * 0.65);
          ctx.save();
          ctx.translate(proj.x, py);
          ctx.rotate(rot);
          // Exhaust thruster flame
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.moveTo(-mLen * 0.48, -mRad * 0.65);
          ctx.lineTo(-mLen * (0.95 + Math.random() * 0.25), 0);
          ctx.lineTo(-mLen * 0.48, mRad * 0.65);
          ctx.closePath();
          ctx.fill();
          // Tail fins
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.moveTo(-mLen * 0.45, -mRad);
          ctx.lineTo(-mLen * 0.62, -mRad * 1.9);
          ctx.lineTo(-mLen * 0.2, -mRad);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-mLen * 0.45, mRad);
          ctx.lineTo(-mLen * 0.62, mRad * 1.9);
          ctx.lineTo(-mLen * 0.2, mRad);
          ctx.closePath();
          ctx.fill();
          // Metallic missile body + warhead
          ctx.fillStyle = '#cbd5e1';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.rect(-mLen * 0.48, -mRad, mLen * 0.72, mRad * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = proj.color || '#ef4444';
          ctx.beginPath();
          ctx.moveTo(mLen * 0.24, -mRad);
          ctx.lineTo(mLen * 0.56, 0);
          ctx.lineTo(mLen * 0.24, mRad);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      });

      // Draw Stage Infantry Unique Projectiles (arrows, boulders, spinning boomerangs, ice spears, tracers, rockets, lasers!)
      if (Array.isArray(g.infantryProjectiles)) {
        g.infantryProjectiles.forEach((b) => {
          const by = groundBaseY + b.y;
          ctx.save();
          ctx.translate(b.x, by);
          ctx.rotate(b.rot || 0);
          if (b.kind === 'arrow') {
            ctx.strokeStyle = '#78350f';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(-16, 0);
            ctx.lineTo(14, 0);
            ctx.stroke();
            ctx.fillStyle = '#e5e7eb';
            ctx.beginPath();
            ctx.moveTo(18, 0);
            ctx.lineTo(10, -4.5);
            ctx.lineTo(10, 4.5);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#a3e635';
            ctx.beginPath();
            ctx.moveTo(-16, 0);
            ctx.lineTo(-22, -4);
            ctx.lineTo(-19, 0);
            ctx.lineTo(-22, 4);
            ctx.closePath();
            ctx.fill();
          } else if (b.kind === 'boulder' || b.kind === 'boulder-ice') {
            const isIce = b.kind === 'boulder-ice';
            ctx.fillStyle = isIce ? '#bae6fd' : '#78716c';
            ctx.strokeStyle = isIce ? '#0284c7' : '#1c1917';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(-11, -2);
            ctx.lineTo(-5, -11);
            ctx.lineTo(7, -10);
            ctx.lineTo(12, 1);
            ctx.lineTo(5, 11);
            ctx.lineTo(-7, 9);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = isIce ? '#f0f9ff' : '#65a30d';
            ctx.beginPath();
            ctx.arc(-2, -4, 3.6, 0, Math.PI * 2);
            ctx.fill();
          } else if (b.kind === 'boomerang') {
            ctx.strokeStyle = '#451a03';
            ctx.lineWidth = 6.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-11, -8);
            ctx.quadraticCurveTo(8, -2, -9, 10);
            ctx.stroke();
            ctx.strokeStyle = '#f59e0b';
            ctx.lineWidth = 3.6;
            ctx.stroke();
          } else if (b.kind === 'ice-spear') {
            ctx.strokeStyle = '#78350f';
            ctx.lineWidth = 3.4;
            ctx.beginPath();
            ctx.moveTo(-19, 0);
            ctx.lineTo(10, 0);
            ctx.stroke();
            ctx.fillStyle = '#bae6fd';
            ctx.strokeStyle = '#0284c7';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(22, 0);
            ctx.lineTo(8, -5.5);
            ctx.lineTo(8, 5.5);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (b.kind === 'bullet') {
            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = 3.4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-11, 0);
            ctx.lineTo(8, 0);
            ctx.stroke();
          } else if (b.kind === 'mini-rocket') {
            ctx.fillStyle = '#475569';
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(-12, -4.5, 22, 9, 4);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#ef4444';
            ctx.beginPath();
            ctx.moveTo(14, 0);
            ctx.lineTo(7, -4.5);
            ctx.lineTo(7, 4.5);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#fde047';
            ctx.beginPath();
            ctx.moveTo(-12, -3);
            ctx.lineTo(-22 - Math.random() * 6, 0);
            ctx.lineTo(-12, 3);
            ctx.closePath();
            ctx.fill();
          } else if (b.kind === 'laser-blue' || b.kind === 'laser-magenta') {
            const isMag = b.kind === 'laser-magenta';
            ctx.strokeStyle = isMag ? '#e879f9' : '#38bdf8';
            ctx.lineWidth = isMag ? 7.5 : 6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-16, 0);
            ctx.lineTo(14, 0);
            ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.6;
            ctx.stroke();
          }
          ctx.restore();
        });
      }

      // Draw Melee Claw / Knife Slash Arcs
      if (Array.isArray(g.slashArcs)) {
        g.slashArcs.forEach((sa) => {
          const p = sa.life / sa.maxLife;
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - p);
          ctx.strokeStyle = sa.color;
          ctx.lineWidth = (1 - p) * 6;
          ctx.lineCap = 'round';
          for (let ci = -1; ci <= 1; ci++) {
            ctx.beginPath();
            ctx.arc(sa.x, sa.y + ci * 10, 26 + p * 18, Math.PI * 0.65, Math.PI * 1.35);
            ctx.stroke();
          }
          ctx.restore();
        });
      }

      // Frame 1: Blinding white-hot additive core flash (60ms fade before smoke!)
      for (let cf = g.coreFlashes.length - 1; cf >= 0; cf--) {
        const fl = g.coreFlashes[cf];
        if (phaseRef.current === 'playing' && g.hitStopTimer <= 0) {
          fl.life += rawDt;
        }
        if (fl.life >= fl.maxLife) {
          g.coreFlashes.splice(cf, 1);
          continue;
        }
        const fAlpha = Math.max(0, 1 - fl.life / fl.maxLife);
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fAlpha;
        const fr = fl.r * (0.75 + (1 - fAlpha) * 0.45);
        const flashStamp = getRadialStamp('#ffffff', '#fef08a');
        if (flashStamp) ctx.drawImage(flashStamp, fl.x - fr, fl.y - fr, fr * 2, fr * 2);
        ctx.restore();
      }

      // Frame 3: Comic explosion-fire.png sprites with random 0–360° rotation!
      const expSpr = explosionSpriteRef.current;
      if (expSpr && expSpr.complete && expSpr.naturalWidth > 0) {
        g.explosionSprites.forEach((es) => {
          const prog = es.life / es.maxLife;
          const sc = 0.35 + prog * 1.25;
          const sz = es.baseSize * sc;
          ctx.save();
          ctx.translate(es.x, es.y);
          ctx.rotate(es.rotation || 0);
          ctx.globalAlpha = Math.max(0, 1 - prog);
          ctx.drawImage(expSpr, -sz / 2, -sz / 2, sz, sz);
          ctx.restore();
        });
      }

      // Draw spinning wreckage debris chunks (turret, barrel tube, wheels, armor plates) bouncing along terrain!
      g.debris.forEach((db) => {
        const alpha = Math.max(0, 1 - db.life / db.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(db.x, groundBaseY + db.y);
        ctx.rotate(db.rot);
        ctx.fillStyle = db.color;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2.6;
        if (db.kind === 'wheel') {
          ctx.beginPath();
          ctx.arc(0, 0, db.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-db.size * 0.55, 0); ctx.lineTo(db.size * 0.55, 0);
          ctx.moveTo(0, -db.size * 0.55); ctx.lineTo(0, db.size * 0.55);
          ctx.stroke();
        } else if (db.kind === 'barrel') {
          ctx.beginPath();
          ctx.roundRect(-db.size, -db.size * 0.28, db.size * 2, db.size * 0.56, 3);
          ctx.fill();
          ctx.stroke();
        } else if (db.kind === 'plate') {
          ctx.beginPath();
          ctx.moveTo(-db.size, -db.size * 0.45);
          ctx.lineTo(db.size * 0.85, -db.size * 0.6);
          ctx.lineTo(db.size, db.size * 0.45);
          ctx.lineTo(-db.size * 0.7, db.size * 0.55);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.roundRect(-db.size, -db.size * 0.65, db.size * 2, db.size * 1.3, 4);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      });

      // Draw volumetric swirling poison gas clouds (pre-baked radial stamps + darker comic rim puffs!)
      const violetGasStamp = getRadialStamp('rgba(216, 180, 254, 0.85)', 'rgba(147, 51, 234, 0.6)');
      const greenGasStamp = getRadialStamp('rgba(217, 249, 157, 0.85)', 'rgba(132, 204, 22, 0.62)');
      g.gasClouds.forEach((gc) => {
        const prog = gc.life / gc.maxLife;
        const fade = prog < 0.16 ? prog / 0.16 : Math.max(0, 1 - (prog - 0.16) / 0.84);
        const r = gc.rStart + (gc.rEnd - gc.rStart) * prog;
        const px = gc.anchorX + gc.ox + Math.cos(gc.orbitAngle) * gc.orbitR;
        const py = groundBaseY + gc.anchorY + gc.oy + Math.sin(gc.orbitAngle * 1.3) * (gc.orbitR * 0.4);
        ctx.save();
        ctx.globalAlpha = fade * 0.62;
        const stamp = gc.isViolet ? violetGasStamp : greenGasStamp;
        if (stamp) ctx.drawImage(stamp, px - r, py - r, r * 2, r * 2);
        // Darker comic rim puff arc for stylized depth
        ctx.strokeStyle = gc.isViolet ? 'rgba(88, 28, 135, 0.55)' : 'rgba(54, 83, 20, 0.55)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(px, py, r * 0.72, 0.3, Math.PI * 1.25);
        ctx.stroke();
        ctx.restore();
      });

      // Draw Explosion, Ice Shard, Snowflake, Smoke, Ember, Slime Bubble & Acid Drip Particles
      g.particles.forEach((pt) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.alpha);
        if (pt.isRing) {
          const prog = pt.life / Math.max(0.01, pt.maxLife);
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = Math.max(1, (pt.startLineW || 6) * (1 - prog * 0.85));
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (pt.kind === 'spark') {
          const streak = 0.032;
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = pt.r || 2.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x - pt.vx * streak, pt.y - pt.vy * streak);
          ctx.stroke();
        } else if (pt.kind === 'shard') {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot || 0);
          ctx.fillStyle = pt.color;
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, -pt.h / 2);
          ctx.lineTo(pt.w / 2, 0);
          ctx.lineTo(0, pt.h / 2);
          ctx.lineTo(-pt.w / 2, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (pt.kind === 'chunk') {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot || 0);
          ctx.fillStyle = pt.color;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-pt.w * 0.5, -pt.h * 0.4);
          ctx.lineTo(pt.w * 0.55, -pt.h * 0.35);
          ctx.lineTo(pt.w * 0.38, pt.h * 0.5);
          ctx.lineTo(-pt.w * 0.42, pt.h * 0.45);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (pt.kind === 'snowflake') {
          ctx.translate(pt.x, pt.y);
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 1.5;
          for (let a = 0; a < 3; a++) {
            const ang = (a * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(-Math.cos(ang) * pt.r, -Math.sin(ang) * pt.r);
            ctx.lineTo(Math.cos(ang) * pt.r, Math.sin(ang) * pt.r);
            ctx.stroke();
          }
        } else if (pt.kind === 'bubble') {
          ctx.fillStyle = pt.color;
          ctx.strokeStyle = '#365314';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Glossy bubble highlight
          ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
          ctx.beginPath();
          ctx.arc(pt.x - pt.r * 0.3, pt.y - pt.r * 0.3, Math.max(1, pt.r * 0.28), 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.kind === 'drip') {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y - pt.r * 2.1);
          ctx.quadraticCurveTo(pt.x + pt.r, pt.y, pt.x, pt.y + pt.r);
          ctx.quadraticCurveTo(pt.x - pt.r, pt.y, pt.x, pt.y - pt.r * 2.1);
          ctx.fill();
        } else if (pt.kind === 'smoke') {
          const smokeStamp = getRadialStamp(pt.color);
          if (smokeStamp) {
            ctx.drawImage(smokeStamp, pt.x - pt.r, pt.y - pt.r, pt.r * 2, pt.r * 2);
          } else {
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      // Draw active Chain Lightning arcs from Electric Plasma missile
      g.lightnings.forEach((lt) => {
        const alpha = Math.max(0, 1 - lt.life / lt.maxLife);
        ctx.save();
        ctx.strokeStyle = `rgba(125, 211, 252, ${alpha})`;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(lt.x1, lt.y1);
        for (let s = 1; s < 5; s++) {
          const f = s / 5;
          ctx.lineTo(
            lt.x1 + (lt.x2 - lt.x1) * f + (Math.random() - 0.5) * 18,
            lt.y1 + (lt.y2 - lt.y1) * f + (Math.random() - 0.5) * 26
          );
        }
        ctx.lineTo(lt.x2, lt.y2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(254, 240, 138, ${alpha})`;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      });

      // Draw crisp Stun lightning arc indicator above stunned enemies
      // (Freeze frost crust, Burn flame plumes, and Poison gas/bubbles/drips are rendered cleanly via silhouette & volumetric layers!)
      drawEnemies.forEach((e) => {
        if (!e.alive || e.x < viewStart - 160 || e.x > viewEnd + 160) return;
        if ((e.stunTimer || 0) <= 0) return;
        const ey = groundBaseY + e.y - (e.isMonster ? 44 : 26);
        ctx.save();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(e.x + (e.jitterX || 0), ey - (e.isMonster ? 42 : 22), 26, 8, 0, 0, Math.PI * 2);
        ctx.stroke();
        // Flickering lightning spark bolt across stunned turret
        ctx.strokeStyle = Math.sin(g.time * 40) > 0 ? '#60a5fa' : '#fef08a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(e.x - 22, ey - 10);
        ctx.lineTo(e.x - 6, ey - 20 + (Math.random() - 0.5) * 10);
        ctx.lineTo(e.x + 8, ey - 6 + (Math.random() - 0.5) * 10);
        ctx.lineTo(e.x + 24, ey - 16);
        ctx.stroke();
        ctx.restore();
      });

      // Draw Floating Damage & Score Numbers (crisp pop-scale bounce + thick black outline!)
      g.floatingTexts.forEach((ft) => {
        const prog = ft.life / Math.max(0.01, ft.maxLife);
        const alpha = Math.max(0, 1 - prog * prog);
        const popScale = prog < 0.14 ? 1.45 - (prog / 0.14) * 0.45 : 1.0;
        ctx.save();
        ctx.translate(ft.x, ft.y);
        ctx.scale(popScale, popScale);
        ctx.globalAlpha = alpha;
        ctx.font = `900 ${ft.size}px Bungee, Fredoka, sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 6;
        ctx.lineJoin = 'round';
        ctx.strokeText(ft.text, 0, 0);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, 0, 0);
        ctx.restore();
      });

      ctx.restore(); // End world camera transform

      // Full-screen warm-white vignette flash on Nuke / Heavy Boss hits (0.25 -> 0 over 180ms!)
      if ((g.vignetteFlash || 0) > 0) {
        const va = Math.min(0.25, (g.vignetteFlash / 0.18) * 0.25);
        ctx.save();
        const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.72);
        vg.addColorStop(0, `rgba(255, 251, 235, ${va * 0.35})`);
        vg.addColorStop(1, `rgba(254, 243, 199, ${va})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // Golden Nuke screen flash & lingering warm atmospheric haze
      if (g.goldenFlash > 0) {
        ctx.save();
        ctx.fillStyle = `rgba(253, 224, 71, ${Math.min(0.48, g.goldenFlash)})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
      if ((g.nukeHazeTimer || 0) > 0) {
        const hazeAlpha = Math.min(0.24, (g.nukeHazeTimer / 2.0) * 0.24);
        ctx.save();
        const hz = ctx.createLinearGradient(0, h * 0.3, 0, h);
        hz.addColorStop(0, `rgba(251, 146, 60, ${hazeAlpha * 0.4})`);
        hz.addColorStop(1, `rgba(249, 115, 22, ${hazeAlpha})`);
        ctx.fillStyle = hz;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }

      // Screen-space living weather: Snow flurries, Desert blowing sand streaks, Forest pollen, Military ash, Final rising embers!
      const skipHalfWeather = rawW < 1024 || rawH < 520;
      ctx.save();
      if (bgKey === 'snow') {
        ctx.fillStyle = '#ffffff';
        g.weather.forEach((fl, i) => {
          if (skipHalfWeather && i % 2 !== 0) return;
          const sx = (((fl.x * w + Math.sin(g.time * 0.8 + i) * 18) % w) + w) % w;
          const sy = (((fl.y * h + g.time * (48 + fl.speedY * 180)) % h) + h) % h;
          ctx.globalAlpha = 0.45 + (i % 3) * 0.22;
          ctx.beginPath();
          ctx.arc(sx, sy, fl.size * (i % 2 === 0 ? 0.95 : 0.6), 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (bgKey === 'desert') {
        ctx.strokeStyle = 'rgba(254, 215, 170, 0.36)';
        ctx.lineCap = 'round';
        g.weather.forEach((fl, i) => {
          if (i % 2 !== 0) return;
          const sx = (((fl.x * w - g.time * (140 + (i % 4) * 40)) % w) + w) % w;
          const sy = groundBaseY * 0.45 + (fl.y * h * 0.52);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + 28 + (i % 3) * 16, sy + 2);
          ctx.stroke();
        });
      } else if (bgKey === 'final' || bgKey === 'military') {
        g.weather.forEach((fl, i) => {
          if (skipHalfWeather && i % 2 !== 0) return;
          const isEmber = bgKey === 'final' ? i % 2 === 0 : i % 4 === 0;
          const sx = (((fl.x * w + Math.sin(g.time * 1.1 + i) * 26 - g.time * 22) % w) + w) % w;
          const sy = (((fl.y * h - g.time * (isEmber ? 62 : 24)) % h) + h) % h;
          ctx.globalAlpha = isEmber ? 0.78 : 0.36;
          ctx.fillStyle = isEmber ? (i % 3 === 0 ? '#fde047' : '#fb923c') : '#cbd5e1';
          ctx.beginPath();
          ctx.arc(sx, sy, isEmber ? fl.size * 0.78 : fl.size * 0.55, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (bgKey === 'forest') {
        ctx.fillStyle = '#fef08a';
        g.weather.forEach((fl, i) => {
          if (i % 2 !== 0) return;
          const sx = (((fl.x * w + Math.sin(g.time * 0.6 + i) * 22) % w) + w) % w;
          const sy = (((fl.y * h + g.time * 16) % h) + h) % h;
          ctx.globalAlpha = 0.28 + 0.22 * Math.sin(g.time * 2 + i);
          ctx.beginPath();
          ctx.arc(sx, sy, fl.size * 0.58, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.restore();

      rafId = requestAnimationFrame(loop);
    };

    const onVisibility = () => {
      if (document.hidden) {
        inputRef.current.left = false;
        inputRef.current.right = false;
        inputRef.current.aimUp = false;
        inputRef.current.aimDown = false;
        movePointersRef.current.left.clear();
        movePointersRef.current.right.clear();
        aimRef.current.active = false;
        touchAimRef.current.rightId = null;
        touchAimRef.current.leftId = null;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        lastNow = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    const onWindowBlur = () => {
      inputRef.current.left = false;
      inputRef.current.right = false;
      inputRef.current.aimUp = false;
      inputRef.current.aimDown = false;
      movePointersRef.current.left.clear();
      movePointersRef.current.right.clear();
      aimRef.current.active = false;
      touchAimRef.current.rightId = null;
      touchAimRef.current.leftId = null;
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onWindowBlur);
    if (!document.hidden) {
      rafId = requestAnimationFrame(loop);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onWindowBlur);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [level, stage, progress.selectedTank, upgradeLevel, tankStats.moveSpeed, tankStats.damageMult, tankStats.rangeMult, tankStats.shieldCapacity, tankStats.shieldCooldown, tankStats.armorReduction, onWinLevel, launchMissileNow]);

  const activeMissile =
    MISSILES.find((m) => m.id === selectedMissileId) || MISSILES[0];
  const activeCooldown = cooldownsUi[activeMissile.id] || 0;
  const activeMaxCd = Math.max(0.1, activeMissile.cooldown * tankStats.reloadMult);
  const fireHeatFrac = Math.max(0, Math.min(1, activeCooldown / activeMaxCd));
  const healthPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const bossPct = Math.max(0, Math.min(100, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100));
  const enemiesWavePct = Math.max(
    0,
    Math.min(100, (hud.enemiesHp / Math.max(1, hud.enemiesMaxHp)) * 100)
  );
  const showBossBar = hud.bossActive;
  const villainLabel = showBossBar ? (hud.bossName || 'BOSS').toUpperCase() : 'HOSTILE FORCE';
  const villainHp = showBossBar ? hud.bossHp : hud.enemiesHp;
  const villainMaxHp = showBossBar ? hud.bossMaxHp : hud.enemiesMaxHp;
  const levelBossArch = level.bossArchetypeId ? getEnemyArchetype(level.bossArchetypeId) : null;
  const bossSpriteSrc = levelBossArch?.sprite || (stage.isFinal ? '/assets/enemies/boss-final-mega-fortress.webp' : '/assets/enemies/boss-forest-thorn-stalker.webp');
  const reloadReadyPct = Math.max(0, Math.min(100, Math.round((1 - fireHeatFrac) * 100)));
  const hudThemeKey = stage.isFinal ? 'final' : (hud.themeId || 'military');
  const hudTheme = HUD_THEME_STYLES[hudThemeKey] || HUD_THEME_STYLES.military;

  const setMoveDir = (dir, down) => {
    soundManager.unlock();
    inputRef.current[dir] = down;
  };

  return (
    <div
      className="relative w-full h-full overflow-hidden bg-slate-950 select-none touch-none"
      style={hudTheme.vars}
    >
      {/* Main Full-Screen Gameplay Canvas (supports empty-space touch aiming on mobile!) */}
      <canvas
        ref={canvasRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        style={{ touchAction: 'none' }}
        className="block w-full h-full"
      />

      {/* Critical hit red border pulse */}
      {hud.critical && phase === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-10 border-[8px] border-rose-500/80 danger-flash" />
      )}

      {/* ========== ARMORED BLUE VS RED BATTLE HEALTH BARS (Every Stage & Level) ========== */}
      <BattleHealthHUD
        stage={stage}
        level={level}
        hud={hud}
        playerTankName={tankStats.tank.name}
        playerTankImage={tankStats.tank.image}
        playerTier={tankStats.tank.index}
        bossSpriteSrc={bossSpriteSrc}
        villainLabel={villainLabel}
        villainHp={villainHp}
        villainMaxHp={villainMaxHp}
        villainTargets={hud.bossActive ? 1 : hud.enemiesLeft}
        showBossBar={showBossBar}
        reloadReadyPct={reloadReadyPct}
        phase={phase}
        onTogglePause={() => {
          soundManager.playClick();
          setShowHudSettings(false);
          setPhase((p) => (p === 'playing' ? 'paused' : 'playing'));
        }}
        onExitLobby={() => {
          clearCelebrationTimers();
          onExitLobby();
        }}
      />

      {/* Final Level Dramatic Opening Battalion Banner */}
      {hud.finalIntro && phase === 'playing' && (
        <div className="pointer-events-none fixed inset-x-0 top-24 sm:top-28 z-20 flex justify-center px-3">
          <div className="modal-pop rounded-2xl bg-gradient-to-r from-slate-950/95 via-red-900/95 to-slate-950/95 border-[4px] border-amber-400 px-6 sm:px-8 py-2.5 shadow-[0_0_40px_rgba(251,191,36,0.45)] text-center">
            <div className="text-[10px] sm:text-xs font-display tracking-[0.26em] text-amber-300 uppercase animate-pulse">
              FINAL WAR • 10,000m 5-BIOME GAUNTLET
            </div>
            <div className="font-display text-lg sm:text-2xl text-white tracking-wider drop-shadow-[0_2px_0_#000]">
              ALL 5 HERO TANKERS <span className="text-rose-400">VS</span> 25 BOSSES &amp; MEGA FORTRESS
            </div>
          </div>
        </div>
      )}

      {/* Final Level Biome Zone-Crossing Flash Banner */}
      {hud.zoneBanner && !hud.bossBanner && !hud.finalIntro && phase === 'playing' && (
        <div className="pointer-events-none fixed inset-x-0 top-24 sm:top-28 z-20 flex justify-center">
          <div
            className="modal-pop rounded-xl bg-slate-950/90 border-[3px] px-5 py-1.5 shadow-2xl text-center"
            style={{ borderColor: hud.zoneBannerColor || '#fbbf24' }}
          >
            <span
              className="font-display text-sm sm:text-lg tracking-[0.2em] uppercase drop-shadow-[0_2px_0_#000]"
              style={{ color: hud.zoneBannerColor || '#fbbf24' }}
            >
              ▸ {hud.zoneBanner}
            </span>
          </div>
        </div>
      )}

      {/* Supernatural Crimson/Violet Edge Aura During Active Boss Battle */}
      {hud.bossActive && phase === 'playing' && (
        <div
          className={`pointer-events-none fixed inset-0 z-[5] border-[4px] animate-pulse ${
            hud.bossPhase >= 2 ? 'border-fuchsia-400/60' : 'border-rose-500/50'
          }`}
          style={{ willChange: 'opacity', boxShadow: hud.bossPhase >= 2 ? 'inset 0 0 42px rgba(217,70,239,0.28)' : 'inset 0 0 32px rgba(244,63,94,0.22)' }}
        />
      )}

      {/* Supernatural Fighting-Game Boss Incoming Banner */}
      {hud.bossBanner && phase === 'playing' && (
        <div className="pointer-events-none fixed inset-x-0 top-24 sm:top-28 z-20 flex justify-center px-3">
          <div className="modal-pop rounded-2xl bg-gradient-to-r from-slate-950/95 via-fuchsia-950/95 to-rose-950/95 border-[3px] border-amber-400 px-7 py-2.5 shadow-[0_0_38px_rgba(244,63,94,0.55)] text-center">
            <div className="text-[10px] sm:text-xs font-display tracking-[0.26em] text-fuchsia-300 uppercase animate-pulse">
              ⚔️ {level.bossWarning || 'SUPERNATURAL CHALLENGER APPROACHING'}
            </div>
            <div className="font-display text-lg sm:text-2xl text-amber-300 tracking-wider drop-shadow-[0_2px_0_#0f172a]">
              {hud.bossName}
            </div>
            <div className="text-[11px] font-bold uppercase tracking-widest text-rose-100">
              {hud.bossTagline}
            </div>
          </div>
        </div>
      )}

      {/* ========== BOTTOM-ROW TACTICAL CONTROL HARDWARE (Exact Stage-Matched Buttons & Colors) ========== */}
      <div className="hud-safe-bottom pointer-events-none fixed bottom-0 left-0 right-0 z-20 flex items-end justify-between gap-1.5 sm:gap-3">
        {/* BOTTOM-LEFT: Stage-Matched Metallic Tread Pedals + Fuel/Boost Gauge */}
        <div className="hud-controls-left pointer-events-auto flex flex-col gap-1 shrink-0">
          <div className={`hud-panel ${hudTheme.panelClass} rounded-lg px-2 py-1 flex items-center gap-1.5`}>
            <div className="flex flex-col leading-none">
              <span className={`font-display text-[8px] sm:text-[9px] tracking-wider ${hudTheme.accentText}`}>DRIVE</span>
              <span className="hidden sm:inline text-[7px] font-bold text-slate-300 tracking-wide">REV / FWD</span>
            </div>
            <div className="relative h-2 w-14 sm:w-20 rounded-sm bg-slate-950 border border-black/80 overflow-hidden">
              <div
                className="h-full transition-all duration-100"
                style={{
                  width: `${hud.fuelPct}%`,
                  background: hudTheme.fuelGrad,
                  boxShadow: '0 0 8px rgba(250, 204, 21, 0.5)',
                }}
              />
              <div className="hud-seg-overlay pointer-events-none absolute inset-0" />
            </div>
          </div>

          <div className="hud-pedals-row flex items-end gap-1.5 sm:gap-2">
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                movePointersRef.current.left.add(e.pointerId);
                setMoveDir('left', true);
              }}
              onPointerUp={(e) => {
                movePointersRef.current.left.delete(e.pointerId);
                if (movePointersRef.current.left.size === 0) setMoveDir('left', false);
              }}
              onPointerCancel={(e) => {
                movePointersRef.current.left.delete(e.pointerId);
                if (movePointersRef.current.left.size === 0) setMoveDir('left', false);
              }}
              onLostPointerCapture={(e) => {
                movePointersRef.current.left.delete(e.pointerId);
                if (movePointersRef.current.left.size === 0) setMoveDir('left', false);
              }}
              onContextMenu={(e) => e.preventDefault()}
              style={{ touchAction: 'none', userSelect: 'none' }}
              aria-label="Move Left"
              className={`pedal-plate hud-pedal-left touch-control ${hudTheme.pedalClass} w-12 h-13 sm:w-15 sm:h-17 rounded-xl flex flex-col items-center justify-center gap-0.5`}
            >
              <HudRivets theme={hudTheme} />
              <svg viewBox="0 0 36 28" className="w-6 h-5 sm:w-8 sm:h-6 drop-shadow">
                <path d="M18 3 L8 14 L18 25" fill="none" stroke={hudTheme.pedalArrow} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M28 3 L18 14 L28 25" fill="none" stroke={hudTheme.pedalArrow} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.65" />
              </svg>
              <span className="kbd-hint font-display text-[7px] sm:text-[8px] text-white/90 leading-none">A / ←</span>
            </button>

            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture?.(e.pointerId);
                movePointersRef.current.right.add(e.pointerId);
                setMoveDir('right', true);
              }}
              onPointerUp={(e) => {
                movePointersRef.current.right.delete(e.pointerId);
                if (movePointersRef.current.right.size === 0) setMoveDir('right', false);
              }}
              onPointerCancel={(e) => {
                movePointersRef.current.right.delete(e.pointerId);
                if (movePointersRef.current.right.size === 0) setMoveDir('right', false);
              }}
              onLostPointerCapture={(e) => {
                movePointersRef.current.right.delete(e.pointerId);
                if (movePointersRef.current.right.size === 0) setMoveDir('right', false);
              }}
              onContextMenu={(e) => e.preventDefault()}
              style={{ touchAction: 'none', userSelect: 'none' }}
              aria-label="Move Right"
              className={`pedal-plate hud-pedal-right touch-control ${hudTheme.pedalClass} w-12 h-15 sm:w-15 sm:h-19 rounded-xl flex flex-col items-center justify-center gap-0.5`}
            >
              <HudRivets theme={hudTheme} />
              <svg viewBox="0 0 36 28" className="w-6 h-5 sm:w-8 sm:h-6 drop-shadow">
                <path d="M8 3 L18 14 L8 25" fill="none" stroke={hudTheme.pedalArrow} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.65" />
                <path d="M18 3 L28 14 L18 25" fill="none" stroke={hudTheme.pedalArrow} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="kbd-hint font-display text-[7px] sm:text-[8px] text-white/90 leading-none">D / →</span>
            </button>
          </div>
        </div>

        {/* BOTTOM-CENTER: Weapon Card Tray (keys 1-3) + Small Circular 30s Shield Button (key E) */}
        <div className="pointer-events-auto flex items-center gap-2 sm:gap-2.5">
        <div className={`hud-panel ${hudTheme.panelClass} rounded-2xl p-1 sm:p-1.5 flex items-end gap-1.5 sm:gap-2`}>
          <HudRivets theme={hudTheme} />
          {equippedMissiles.map((m, slotIdx) => {
            const cd = cooldownsUi[m.id] || 0;
            const maxCd = Math.max(0.1, m.cooldown * tankStats.reloadMult);
            const cdPct = Math.min(100, (cd / maxCd) * 100);
            const selected = selectedMissileId === m.id;
            const readyPips = 4 - Math.ceil((cdPct / 100) * 4);

            return (
              <button
                key={m.id}
                onPointerDown={(e) => {
                  // Trigger instantly on pointerDown (sync ref BEFORE React re-render so rapid Switch->FIRE hits instantly!)
                  e.stopPropagation();
                  soundManager.unlock();
                  soundManager.playClick();
                  selectedMissileRef.current = m.id;
                  setSelectedMissileId(m.id);
                }}
                onClick={(e) => {
                  // Keyboard-only fallback (pointer taps already handled on pointerDown)
                  if (e.detail === 0) {
                    soundManager.playClick();
                    selectedMissileRef.current = m.id;
                    setSelectedMissileId(m.id);
                  }
                }}
                onContextMenu={(e) => e.preventDefault()}
                style={{ touchAction: 'none', userSelect: 'none' }}
                className={`hud-weapon-card touch-control relative z-10 w-16 h-16 sm:w-20 sm:h-20 md:w-22 md:h-22 rounded-xl border-[2.5px] overflow-hidden flex flex-col items-center justify-between p-1 ${
                  selected
                    ? `${hudTheme.activeBorder} hud-weapon-card-active ring-2 ring-amber-300/90`
                    : 'border-slate-600/90 opacity-90 hover:opacity-100'
                }`}
              >
                {/* Full-bleed edge-to-edge cardArt identical to Lobby Missiles section! */}
                <img
                  src={m.cardArt || m.image}
                  alt={m.name}
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center transition-transform duration-200"
                />
                {/* Crisp dark bottom gradient so label & pips pop clearly */}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/88 via-black/10 to-black/35" />

                {cd > 0 && (
                  <div
                    className="pointer-events-none absolute bottom-0 left-0 right-0 bg-slate-950/78 transition-all duration-75 z-10"
                    style={{ height: `${cdPct}%` }}
                  />
                )}
                <span className="relative z-20 self-start rounded bg-black/70 px-1 py-[1px] text-[7px] sm:text-[8px] font-display text-amber-200 leading-none border border-white/15">
                  {slotIdx + 1}
                </span>
                <div className="relative z-20 flex flex-col items-center gap-0.5 w-full">
                  <span className="font-display text-[8px] sm:text-[9px] leading-none text-white drop-shadow-[0_1.5px_0_#000] truncate max-w-full px-0.5 uppercase tracking-wide">
                    {cd > 0 ? `${cd.toFixed(1)}s` : m.name}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {[0, 1, 2, 3].map((pip) => (
                      <span
                        key={pip}
                        className={`w-1.5 h-1.5 rounded-full border border-slate-950 ${
                          pip < readyPips ? hudTheme.pipColor : 'bg-slate-700/80'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Small Circular Active Shield Button beside the missile tray (30s shield, 60s reload) */}
        <ShieldButton
          activeLeft={activeDomeUi.activeLeft}
          duration={ACTIVE_SHIELD_DURATION}
          cooldownLeft={activeDomeUi.cooldownLeft}
          cooldownMax={ACTIVE_SHIELD_COOLDOWN}
          onActivate={triggerActiveShield}
        />
        </div>

        {/* BOTTOM-RIGHT: Ballistic Aim Rotary Dial (desktop only), Radar Sweep & Glowing Stage-Matched FIRE Trigger */}
        <div className="hud-controls-right pointer-events-auto flex items-end gap-1.5 sm:gap-2 shrink-0">
          <div className="desktop-only-aim flex flex-col items-center gap-1">
            <div className={`hidden sm:flex relative w-11 h-11 rounded-full bg-slate-950/90 border-2 ${hudTheme.radarRing} overflow-hidden items-center justify-center shadow-lg`}>
              <div className="radar-sweep-cone absolute inset-0 rounded-full" />
              <div className="w-7 h-7 rounded-full border border-slate-400/35" />
              <div className="absolute inset-x-0 top-1/2 h-px bg-slate-400/30" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-slate-400/30" />
              <span className={`absolute w-1.5 h-1.5 rounded-full ${hudTheme.radarDot} shadow`} style={{ top: '32%', left: '62%' }} />
            </div>

            <div
              ref={joystickRef}
              onPointerDown={handleJoystickPointerDown}
              onPointerMove={handleJoystickPointerMove}
              onPointerUp={handleJoystickPointerUp}
              onPointerCancel={handleJoystickPointerUp}
              onContextMenu={(e) => e.preventDefault()}
              style={{ touchAction: 'none', userSelect: 'none' }}
              className={`hud-panel hud-joy touch-control ${hudTheme.panelClass} relative w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing`}
            >
              <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 w-full h-full">
                {[-75, -60, -45, -30, -15, 0, 15].map((deg) => {
                  const rad = (deg * Math.PI) / 180;
                  const x1 = 50 + Math.cos(rad) * 41;
                  const y1 = 50 + Math.sin(rad) * 41;
                  const x2 = 50 + Math.cos(rad) * (deg % 30 === 0 ? 48 : 45);
                  const y2 = 50 + Math.sin(rad) * (deg % 30 === 0 ? 48 : 45);
                  return (
                    <line
                      key={deg}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={hudTheme.dialRing}
                      strokeWidth={deg % 30 === 0 ? 2.5 : 1.5}
                      strokeLinecap="round"
                      opacity="0.9"
                    />
                  );
                })}
                <line
                  x1="50"
                  y1="50"
                  x2={50 + Math.cos((-hud.aimDeg * Math.PI) / 180) * 38}
                  y2={50 + Math.sin((-hud.aimDeg * Math.PI) / 180) * 38}
                  stroke={hudTheme.dialRing}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  opacity="0.9"
                />
              </svg>

              <div
                className={`pointer-events-none relative z-10 w-7 h-7 sm:w-9 sm:h-9 rounded-full border-2 border-slate-950 flex items-center justify-center shadow-lg transition-transform duration-75 ${
                  joyKnob.active ? 'bg-amber-300 scale-110' : 'bg-slate-200'
                }`}
                style={{
                  transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
                }}
              >
                <Crosshair className="w-4 h-4 text-slate-950" strokeWidth={2.8} />
              </div>

              <span className="pointer-events-none absolute -bottom-1.5 z-20 rounded bg-slate-950 border border-amber-400/90 px-1.5 py-[1px] font-display text-[8px] sm:text-[9px] text-amber-300 tabular-nums leading-none shadow">
                {hud.aimDeg}° AIM
              </span>
            </div>
          </div>

          <div className={`relative p-1 rounded-full hud-panel ${hudTheme.panelClass} flex items-center justify-center`}>
            <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 w-full h-full -rotate-90">
              <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(15,23,42,0.8)" strokeWidth="5" />
              <circle
                cx="50"
                cy="50"
                r="46"
                fill="none"
                stroke={activeCooldown > 0 ? '#f59e0b' : hudTheme.dialRing}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray="289"
                strokeDashoffset={289 * fireHeatFrac}
              />
            </svg>
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                soundManager.unlock();
                triggerFire();
              }}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                touchAction: 'none',
                userSelect: 'none',
                background: activeCooldown > 0
                  ? 'linear-gradient(180deg, #475569, #1e293b)'
                  : hudTheme.fireGrad,
              }}
              className={`arcade-btn hud-fire-btn touch-control relative z-10 w-[62px] h-[62px] sm:w-[82px] sm:h-[82px] rounded-full border-[3px] ${hudTheme.fireBorder} flex flex-col items-center justify-center overflow-hidden ${
                activeCooldown > 0 ? 'text-slate-300' : 'text-white fire-heat-pulse'
              }`}
            >
              <Flame className="w-5 h-5 sm:w-6 sm:h-6 drop-shadow" strokeWidth={2.8} />
              <span className="font-display text-xs sm:text-base leading-none tracking-wide text-arcade-outline">
                {activeCooldown > 0 ? activeCooldown.toFixed(1) : 'FIRE'}
              </span>
              <span className="kbd-hint hidden sm:block text-[6.5px] font-bold uppercase tracking-wider text-amber-100/95 leading-none mt-0.5">
                HOLD / SPACE
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ========== PAUSE OVERLAY ========== */}
      {phase === 'paused' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
          <div className="modal-pop w-full max-w-sm rounded-[28px] bg-gradient-to-b from-slate-800 to-slate-900 border-[4px] border-amber-400 p-5 text-center shadow-2xl flex flex-col gap-3">
            <h2 className="font-display text-3xl text-amber-300">PAUSED</h2>
            <button
              onClick={() => setPhase('playing')}
              className="arcade-btn w-full rounded-2xl bg-emerald-400 border-[3px] border-slate-950 py-3 font-display text-lg text-slate-950 flex items-center justify-center gap-2 shadow-[0_5px_0_#14532d]"
            >
              <Play className="w-5 h-5 fill-slate-950" />
              RESUME
            </button>
            <button
              onClick={initWorld}
              className="arcade-btn w-full rounded-2xl bg-sky-400 border-[3px] border-slate-950 py-3 font-display text-lg text-slate-950 flex items-center justify-center gap-2 shadow-[0_5px_0_#1e3a8a]"
            >
              <RotateCcw className="w-5 h-5" />
              RESTART
            </button>
            <div className="flex gap-2">
              <button
                onClick={onToggleMusic}
                className="arcade-btn flex-1 rounded-2xl bg-slate-700 border-[3px] border-slate-950 py-2.5 font-display text-xs text-white flex items-center justify-center gap-1.5"
              >
                <Music className="w-4 h-4 text-amber-300" />
                {progress.settings.music ? 'MUSIC ON' : 'MUSIC OFF'}
              </button>
              <button
                onClick={onToggleSfx}
                className="arcade-btn flex-1 rounded-2xl bg-slate-700 border-[3px] border-slate-950 py-2.5 font-display text-xs text-white flex items-center justify-center gap-1.5"
              >
                {progress.settings.sfx ? <Volume2 className="w-4 h-4 text-sky-300" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
                {progress.settings.sfx ? 'SFX ON' : 'SFX OFF'}
              </button>
            </div>
            <button
              onClick={() => {
                clearCelebrationTimers();
                onExitLobby();
              }}
              className="arcade-btn w-full rounded-2xl bg-rose-500 border-[3px] border-slate-950 py-2.5 font-display text-sm text-white flex items-center justify-center gap-2 shadow-[0_4px_0_#881337]"
            >
              <Home className="w-4 h-4" />
              LOBBY
            </button>
          </div>
        </div>
      )}

      {/* ========== FULL-SCREEN WINNER STAMP & CELEBRATION (NO POP-UP WIN TABLE!) ========== */}
      {phase === 'victory' && resultData && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-slate-950/35 pointer-events-auto overflow-hidden px-4 select-none">
          {/* Falling colorful celebration paper strips from top */}
          <div className="pointer-events-none fixed inset-0 overflow-hidden z-10">
            {Array.from({ length: 42 }).map((_, i) => {
              const colors = ['#4ade80', '#fde047', '#38bdf8', '#fb7185', '#fb923c', '#e879f9', '#ffffff'];
              const leftPct = (i * 2.43 + ((i % 5) * 1.7)) % 98;
              const isTall = i % 3 === 0;
              return (
                <span
                  key={i}
                  className="paper-confetti fixed -top-8 rounded-[2px] shadow-sm"
                  style={{
                    left: `${leftPct}%`,
                    width: isTall ? '9px' : '14px',
                    height: isTall ? '22px' : '10px',
                    backgroundColor: colors[i % colors.length],
                    animationDuration: `${2.4 + (i % 5) * 0.55}s`,
                    animationDelay: `${(i % 10) * 0.16}s`,
                  }}
                />
              );
            })}
          </div>

          {/* Giant Green Ink-Stamp "WINNER" directly over the battlefield (zero modal table!) */}
          <div className="relative z-20 flex flex-col items-center gap-6">
            <div
              className="winner-stamp rounded-2xl border-[6px] sm:border-[8px] border-emerald-400 bg-emerald-950/45 px-7 sm:px-12 py-2 sm:py-4 shadow-[0_0_0_4px_#000,0_14px_38px_rgba(0,0,0,0.65),0_0_44px_rgba(74,222,128,0.6)] backdrop-blur-[2px]"
            >
              <span
                className="block font-cartoon text-6xl sm:text-8xl md:text-9xl leading-none tracking-[0.08em] text-emerald-400 uppercase"
                style={{
                  WebkitTextStroke: '3.5px #052e16',
                  textShadow: '0 6px 0 #000, 0 0 28px rgba(74,222,128,0.85)',
                }}
              >
                WINNER
              </span>
            </div>

            {/* Delayed Animated 3-Star Showcase (pops in one by one after the stamp slams!) */}
            <div className="flex items-center justify-center gap-3 sm:gap-5">
              {[1, 2, 3].map((n) => {
                const earned = n <= resultData.stars;
                return (
                  <div
                    key={n}
                    className="winner-star-pop"
                    style={{ animationDelay: `${620 + n * 280}ms` }}
                  >
                    <Star
                      className={`w-14 h-14 sm:w-20 sm:h-20 ${
                        earned
                          ? 'text-yellow-300 fill-yellow-300 drop-shadow-[0_0_18px_rgba(253,224,71,0.95)]'
                          : 'text-slate-900/70 fill-slate-800/55 drop-shadow-[0_2px_0_#000]'
                      }`}
                      strokeWidth={earned ? 2.2 : 2}
                    />
                  </div>
                );
              })}
            </div>

            {/* Action Buttons (Next Level + Lobby for Stages 1-5 | Auto-return to Lobby on Final Level!) */}
            {stage.isFinal ? (
              <div
                className="winner-btns-in flex flex-col items-center gap-3"
                style={{ animationDelay: '1550ms' }}
              >
                <span className="rounded-full border-2 border-black bg-emerald-500/95 px-5 py-1.5 font-cartoon text-xs sm:text-sm tracking-widest text-slate-950 uppercase shadow-lg animate-pulse">
                  Champion! Returning to Lobby...
                </span>
                <button
                  onClick={() => {
                    clearCelebrationTimers();
                    onExitLobby();
                  }}
                  className="arcade-btn border-[3px] border-black border-b-[6px] bg-gradient-to-b from-yellow-300 to-amber-500 px-8 py-2.5 font-cartoon text-base sm:text-lg text-slate-950 uppercase shadow-xl cursor-pointer"
                  style={{ transform: 'skewX(-12deg)' }}
                >
                  <span className="inline-block" style={{ transform: 'skewX(12deg)' }}>
                    Lobby
                  </span>
                </button>
              </div>
            ) : (
              <div
                className="winner-btns-in flex items-center justify-center gap-4 sm:gap-5 pt-1"
                style={{ animationDelay: '1550ms' }}
              >
                {nextInfo && (
                  <button
                    onClick={() => {
                      clearCelebrationTimers();
                      onPlayNextLevel(nextInfo.stageId, nextInfo.levelNumber);
                    }}
                    className="arcade-btn border-[4px] border-black border-b-[7px] bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-7 sm:px-10 py-3 font-cartoon text-lg sm:text-xl text-slate-950 uppercase shadow-2xl cursor-pointer"
                    style={{ transform: 'skewX(-12deg)' }}
                  >
                    <span className="inline-flex items-center gap-1.5" style={{ transform: 'skewX(12deg)' }}>
                      <span>Next Level</span>
                      <ChevronRight className="w-5 h-5" strokeWidth={3} />
                    </span>
                  </button>
                )}
                <button
                  onClick={() => {
                    clearCelebrationTimers();
                    onExitLobby();
                  }}
                  className="arcade-btn border-[4px] border-black border-b-[7px] bg-gradient-to-b from-slate-200 to-slate-400 px-7 sm:px-10 py-3 font-cartoon text-lg sm:text-xl text-slate-950 uppercase shadow-2xl cursor-pointer"
                  style={{ transform: 'skewX(-12deg)' }}
                >
                  <span className="inline-flex items-center gap-1.5" style={{ transform: 'skewX(12deg)' }}>
                    <Home className="w-5 h-5" strokeWidth={2.8} />
                    <span>Lobby</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========== DEFEAT OVERLAY ========== */}
      {phase === 'defeat' && resultData && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 backdrop-blur-sm p-4">
          <div className="modal-pop w-full max-w-sm rounded-[30px] bg-gradient-to-b from-rose-900 to-slate-950 border-[4px] border-rose-400 p-6 text-center shadow-2xl flex flex-col gap-3">
            <Skull className="w-12 h-12 text-rose-300 mx-auto" />
            <h2 className="font-display text-3xl text-rose-300">TANK DOWN!</h2>
            <p className="text-sm font-semibold text-slate-200">
              You reached {hud.distanceM}m / {hud.totalMeters}m! Dodge the warning arcs or upgrade your tanker for more HP.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                onClick={initWorld}
                className="arcade-btn flex-1 rounded-2xl bg-amber-400 border-[3px] border-slate-950 py-3 font-display text-base text-slate-950 shadow-[0_5px_0_#92400e]"
              >
                RETRY
              </button>
              <button
                onClick={() => {
                  clearCelebrationTimers();
                  onExitLobby();
                }}
                className="arcade-btn flex-1 rounded-2xl bg-slate-700 border-[3px] border-slate-950 py-3 font-display text-base text-white"
              >
                LOBBY
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
