// 5 Upgradeable Player Tankers with Cross-Stage Speed-Gate Baseline Speeds
// Each tier's `playerBaseSpeed` outpaces the corresponding stage's `enemySpeed`,
// while the NEXT stage's `enemySpeed` outpaces this tier's `playerBaseSpeed`.
//   Stage 1 (Forest):   enemySpeed 200 < T1 Green Scout     (240)
//   Stage 2 (Desert):   enemySpeed 252 > T1 (240) & < T2    (285)
//   Stage 3 (Snow):     enemySpeed 298 > T2 (285) & < T3    (330)
//   Stage 4 (Military): enemySpeed 344 > T3 (330) & < T4    (375)
//   Stage 5 (City):     enemySpeed 388 > T4 (375) & < T5    (420)
//   Stage 6 (Final):    enemySpeed 388 (mini-bosses ~330, Monster 0) < T5 (420)

export const BASE_PLAYER_SPEED = 240;
export const BASE_PLAYER_SCALE = 1.48; // ~127–151px wide on desktop landscape (~1.5x original)
export const CANONICAL_AIM_SPEED = 640; // Must match GameCanvas canonical missile launch speed
export const CANONICAL_AIM_GRAVITY = 640; // Must match GameCanvas canonical missile gravity
const TANK_PIXELS_PER_METER = 12; // Matches stages.js PIXELS_PER_METER (avoids circular import)

export function computeMaxRangeMeters(rangeMult = 1) {
  const maxLaunchSpeed = CANONICAL_AIM_SPEED * (0.55 + 1.0 * 0.65) * rangeMult;
  return Math.round((maxLaunchSpeed * maxLaunchSpeed) / CANONICAL_AIM_GRAVITY / TANK_PIXELS_PER_METER);
}

export const MAX_TANK_HEALTH_BASE = 700;
export const MAX_TANK_SHIELD_BASE = 175;
export const MAX_TANK_CAPACITY_BASE = 450;
export const MAX_TANK_DAMAGE_BASE = 260;
export const MAX_TANK_SPEED_BASE = 420;
export const MAX_TANK_RANGE_METERS_BASE = computeMaxRangeMeters(1.48);

export const TANKS = [
  {
    id: 'recruit-scout',
    index: 1,
    name: 'Green Scout',
    commander: 'Cadet Pip',
    tagline: 'Light free starter scout — short range, no energy shield',
    image: '/assets/tanks/tank1.webp',
    bgImage: '/assets/tanks/bg1.webp',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35',
    ribbonClass: 'from-emerald-400 to-green-600 text-slate-950',
    cost: 0,
    upgradeBaseCost: 150,
    maxLevel: 5,
    unlockedMissiles: ['standard'],
    multiCount: 0,
    blastMult: 1.0,
    rangeMult: 0.82,
    armorReduction: 0.0,
    shieldCapacity: 0,
    shieldCooldown: 0,
    missileCapacity: 100,
    perks: ['0% Armor', 'No Shield', '52m Range', '1.12× Reload'],
    palette: {
      hullTop: '#4ade80',
      hullMain: '#22c55e',
      hullDark: '#15803d',
      turret: '#16a34a',
      accent: '#fde047',
      barrel: '#475569',
      tread: '#1e293b',
      wheel: '#94a3b8',
      commanderSkin: '#fed7aa',
      helmet: '#ea580c',
      visor: '#38bdf8',
      scarf: '#ef4444',
      glow: 'rgba(74, 222, 128, 0.22)',
    },
    baseStats: {
      health: 120,
      speed: 45,
      armor: 32,
      firepower: 30,
      range: 31,
      reload: 42,
    },
    maxHealth: 120,
    standardDamage: 50,
    playerBaseSpeed: 240, // Stage 1 baseline (beats Stage 1 enemySpeed 200; outpaced by Stage 2 enemySpeed 252)
    baseScale: 1.45,
    speedMult: 1.0,
    damageMult: 1.0,
    reloadMult: 1.12,
    bonusHits: 0,
  },
  {
    id: 'forest-raider',
    index: 2,
    name: 'Blaze Raider',
    commander: 'Ranger Rex',
    tagline: 'Adds 40-HP energy shield, 10% armor & mid-range cannon',
    image: '/assets/tanks/tank2.webp',
    bgImage: '/assets/tanks/bg2.webp',
    badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-400/35',
    ribbonClass: 'from-amber-400 to-orange-600 text-slate-950',
    cost: 1500,
    upgradeBaseCost: 220,
    maxLevel: 5,
    unlockedMissiles: ['standard', 'heavy'],
    multiCount: 0,
    blastMult: 1.12,
    rangeMult: 0.98,
    armorReduction: 0.1,
    shieldCapacity: 40,
    shieldCooldown: 18,
    missileCapacity: 150,
    perks: ['10% Armor', '40 Shield (18s)', '74m Range', '+12% Blast'],
    palette: {
      hullTop: '#fb923c',
      hullMain: '#ea580c',
      hullDark: '#7c2d12',
      turret: '#0d9488',
      accent: '#fde047',
      barrel: '#3f3f46',
      tread: '#1c1917',
      wheel: '#a8a29e',
      commanderSkin: '#fdba74',
      helmet: '#facc15',
      visor: '#38bdf8',
      scarf: '#ef4444',
      glow: 'rgba(251, 146, 60, 0.24)',
    },
    baseStats: {
      health: 220,
      speed: 58,
      armor: 48,
      firepower: 46,
      range: 44,
      reload: 56,
    },
    maxHealth: 220,
    standardDamage: 85,
    playerBaseSpeed: 285, // Stage 2 baseline (beats Stage 2 enemySpeed 252; outpaced by Stage 3 enemySpeed 298)
    baseScale: 1.48,
    speedMult: 285 / BASE_PLAYER_SPEED,
    damageMult: 1.7,
    reloadMult: 0.98,
    bonusHits: 2,
  },
  {
    id: 'ironclad-blaster',
    index: 3,
    name: 'Cyber Blaster',
    commander: 'Sarge Nova',
    tagline: '3× volley, 75-HP shield, 20% armor & 100m neon rail range',
    image: '/assets/tanks/tank3.webp',
    bgImage: '/assets/tanks/bg3.webp',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-400/35',
    ribbonClass: 'from-sky-400 to-blue-600 text-white',
    cost: 5000,
    upgradeBaseCost: 350,
    maxLevel: 5,
    unlockedMissiles: ['standard', 'heavy', 'multi'],
    multiCount: 3,
    blastMult: 1.24,
    rangeMult: 1.14,
    armorReduction: 0.2,
    shieldCapacity: 75,
    shieldCooldown: 15,
    missileCapacity: 220,
    perks: ['20% Armor', '75 Shield (15s)', '3× Volley', '+24% Blast'],
    palette: {
      hullTop: '#60a5fa',
      hullMain: '#2563eb',
      hullDark: '#1e3a8a',
      turret: '#ec4899',
      accent: '#38bdf8',
      barrel: '#334155',
      tread: '#0f172a',
      wheel: '#cbd5e1',
      commanderSkin: '#fde68a',
      helmet: '#e11d48',
      visor: '#67e8f9',
      scarf: '#facc15',
      glow: 'rgba(56, 189, 248, 0.24)',
    },
    baseStats: {
      health: 340,
      speed: 70,
      armor: 66,
      firepower: 64,
      range: 60,
      reload: 70,
    },
    maxHealth: 340,
    standardDamage: 125,
    playerBaseSpeed: 330, // Stage 3 baseline (beats Stage 3 enemySpeed 298; outpaced by Stage 4 enemySpeed 344)
    baseScale: 1.5,
    speedMult: 330 / BASE_PLAYER_SPEED,
    damageMult: 2.5,
    reloadMult: 0.86,
    bonusHits: 5,
  },
  {
    id: 'rocket-vanguard',
    index: 4,
    name: 'Rocket Striker',
    commander: 'Ace Blaze',
    tagline: '4-rocket pod, 115-HP shield, 28% armor & 130m artillery range',
    image: '/assets/tanks/tank4.webp',
    bgImage: '/assets/tanks/bg4.webp',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-400/35',
    ribbonClass: 'from-rose-400 to-red-600 text-white',
    cost: 15000,
    upgradeBaseCost: 500,
    maxLevel: 5,
    unlockedMissiles: ['standard', 'heavy', 'multi'],
    multiCount: 4,
    blastMult: 1.36,
    rangeMult: 1.3,
    armorReduction: 0.28,
    shieldCapacity: 115,
    shieldCooldown: 12,
    missileCapacity: 300,
    perks: ['28% Armor', '115 Shield (12s)', '4× Volley', '+36% Blast'],
    palette: {
      hullTop: '#fb7185',
      hullMain: '#e11d48',
      hullDark: '#881337',
      turret: '#be123c',
      accent: '#fbbf24',
      barrel: '#7c3aed',
      tread: '#18181b',
      wheel: '#e4e4e7',
      commanderSkin: '#fed7aa',
      helmet: '#eab308',
      visor: '#c084fc',
      scarf: '#fef08a',
      glow: 'rgba(248, 113, 113, 0.25)',
    },
    baseStats: {
      health: 490,
      speed: 82,
      armor: 82,
      firepower: 82,
      range: 77,
      reload: 84,
    },
    maxHealth: 490,
    standardDamage: 180,
    playerBaseSpeed: 375, // Stage 4 baseline (beats Stage 4 enemySpeed 344; outpaced by Stage 5 enemySpeed 388)
    baseScale: 1.52,
    speedMult: 375 / BASE_PLAYER_SPEED,
    damageMult: 3.6,
    reloadMult: 0.74,
    bonusHits: 8,
  },
  {
    id: 'supreme-juggernaut',
    index: 5,
    name: 'Supreme Juggernaut',
    commander: 'General Max',
    tagline: 'Apex 5-plasma volley, 175-HP shield, 36% armor & 168m range',
    image: '/assets/tanks/tank5.webp',
    bgImage: '/assets/tanks/bg5.webp',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-400/35',
    ribbonClass: 'from-fuchsia-400 to-purple-700 text-white',
    cost: 45000,
    upgradeBaseCost: 800,
    maxLevel: 5,
    unlockedMissiles: ['standard', 'heavy', 'multi'],
    multiCount: 5,
    blastMult: 1.52,
    rangeMult: 1.48,
    armorReduction: 0.36,
    shieldCapacity: 175,
    shieldCooldown: 9,
    missileCapacity: 450,
    perks: ['36% Armor', '175 Shield (9s)', '5× Volley', '+52% Blast'],
    palette: {
      hullTop: '#c084fc',
      hullMain: '#7e22ce',
      hullDark: '#3b0764',
      turret: '#581c87',
      accent: '#fde047',
      barrel: '#1e1b4b',
      tread: '#0f172a',
      wheel: '#e9d5ff',
      commanderSkin: '#fed7aa',
      helmet: '#581c87',
      visor: '#22d3ee',
      scarf: '#f43f5e',
      glow: 'rgba(192, 132, 252, 0.28)',
    },
    baseStats: {
      health: 700,
      speed: 95,
      armor: 98,
      firepower: 100,
      range: 100,
      reload: 96,
    },
    maxHealth: 700,
    standardDamage: 260,
    playerBaseSpeed: 420, // Stage 5 & 6 baseline (beats Stage 5 enemySpeed 388!)
    baseScale: 1.55,
    speedMult: 420 / BASE_PLAYER_SPEED,
    damageMult: 5.2,
    reloadMult: 0.62,
    bonusHits: 12,
  },
];

export const ALL_TANK_IDS = TANKS.map((t) => t.id);

export function getTankStats(tankId, upgradeLevel = 1) {
  const tank = TANKS.find((t) => t.id === tankId) || TANKS[0];
  const lvl = Math.max(1, Math.min(tank.maxLevel, upgradeLevel));
  const boost = lvl - 1;
  const maxHealth = Math.round(tank.maxHealth * (1 + boost * 0.06));
  const armorReduction = Math.min(0.5, Number(((tank.armorReduction || 0) + boost * 0.02).toFixed(2)));
  const shieldCapacity = tank.shieldCapacity > 0
    ? Math.round(tank.shieldCapacity * (1 + boost * 0.07))
    : 0;
  const shieldCooldown = tank.shieldCooldown > 0
    ? Math.max(6, Number((tank.shieldCooldown - boost * 0.5).toFixed(1)))
    : 0;
  const missileCapacity = Math.round((tank.missileCapacity || 100) * (1 + boost * 0.06));
  const standardDamage = Math.round(tank.standardDamage * (1 + boost * 0.08));
  const playerBaseSpeed = tank.playerBaseSpeed || Math.round(BASE_PLAYER_SPEED * tank.speedMult);
  const moveSpeed = Math.round(playerBaseSpeed * (1 + boost * 0.03));
  const rangeMult = Number((tank.rangeMult + boost * 0.025).toFixed(3));
  const maxRangeMeters = computeMaxRangeMeters(rangeMult);
  const reloadMult = Math.max(0.45, Number((tank.reloadMult - boost * 0.04).toFixed(3)));
  const blastMult = Number((tank.blastMult + boost * 0.04).toFixed(3));
  return {
    tank,
    level: lvl,
    display: {
      health: maxHealth,
      healthMax: MAX_TANK_HEALTH_BASE,
      shield: shieldCapacity,
      shieldMax: MAX_TANK_SHIELD_BASE,
      capacity: missileCapacity,
      capacityMax: MAX_TANK_CAPACITY_BASE,
      power: standardDamage,
      powerMax: MAX_TANK_DAMAGE_BASE,
      rangeMeters: maxRangeMeters,
      rangeMetersMax: MAX_TANK_RANGE_METERS_BASE,
      moveSpeed,
      moveSpeedMax: MAX_TANK_SPEED_BASE,
      armorPct: Math.round(armorReduction * 100),
      // Normalized 0–100 legacy keys preserved for compatibility
      armor: Math.min(100, tank.baseStats.armor + boost * 3),
      firepower: Math.min(100, tank.baseStats.firepower + boost * 4),
      speed: Math.min(100, tank.baseStats.speed + boost * 3),
      range: Math.min(100, Math.round((maxRangeMeters / MAX_TANK_RANGE_METERS_BASE) * 100)),
      reload: Math.min(100, tank.baseStats.reload + boost * 3),
    },
    maxHealth,
    armorReduction,
    shieldCapacity,
    shieldCooldown,
    missileCapacity,
    standardDamage,
    playerBaseSpeed,
    baseScale: tank.baseScale || BASE_PLAYER_SCALE,
    moveSpeed,
    damageMult: standardDamage / 50,
    reloadMult,
    rangeMult,
    maxRangeMeters,
    blastMult,
    multiCount: tank.multiCount,
    unlockedMissiles: tank.unlockedMissiles || ['standard'],
    maxSurvivedHits: Math.round(maxHealth / Math.max(1, 5 * (1 - armorReduction))),
    upgradeCost: lvl >= tank.maxLevel ? null : tank.upgradeBaseCost * lvl,
  };
}
