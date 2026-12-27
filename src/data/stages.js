// Stage definitions with exact 22-tanker stage cap (Levels 1–5), +2 new enemies per stage,
// full 10-archetype roster rotation (9 field/mini-bosses in Stages 1–5 + Final Monster Fortress in Stage 6),
// and cross-stage speed-gate progression (next stage enemySpeed > previous stage playerBaseSpeed).

import { ENEMY_MAP, parseEnemySpec } from './enemies.js';
import { TANKS } from './tanks.js';
import { getStage1ForestConfig } from './stage1Forest.js';
import { getStage2DesertConfig } from './stage2Desert.js';
import { getStage3SnowConfig } from './stage3Snow.js';
import { getStage4MilitaryConfig } from './stage4Military.js';
import { getStage5CityConfig } from './stage5City.js';

export const THEMES = {
  forest: {
    id: 'forest',
    name: 'Forest',
    stageImage: '/assets/stages/stage-forest.webp',
    battleBg: '/assets/backgrounds/bg-forest.webp',
    skyTop: '#38bdf8',
    skyMid: '#bae6fd',
    skyBottom: '#ecfdf5',
    sunColor: '#fef08a',
    farHill: '#4ade80',
    midHill: '#22c55e',
    groundTop: '#16a34a',
    groundLip: '#86efac',
    groundBody: '#78350f',
    groundDeep: '#451a03',
    groundStripe: 'rgba(146, 64, 14, 0.45)',
    fogColor: 'rgba(236, 253, 245, 0.35)',
    particleColor: '#bbf7d0',
    accentColor: '#22c55e',
    cardGradient: 'from-emerald-500 to-green-700',
    badge: '🌲',
  },
  desert: {
    id: 'desert',
    name: 'Desert',
    stageImage: '/assets/stages/stage-desert.webp',
    battleBg: '/assets/backgrounds/bg-desert.webp',
    skyTop: '#0ea5e9',
    skyMid: '#fde68a',
    skyBottom: '#ffedd5',
    sunColor: '#fff7ed',
    farHill: '#fcd34d',
    midHill: '#f59e0b',
    groundTop: '#f59e0b',
    groundLip: '#fef08a',
    groundBody: '#b45309',
    groundDeep: '#78350f',
    groundStripe: 'rgba(217, 119, 6, 0.5)',
    fogColor: 'rgba(255, 237, 213, 0.35)',
    particleColor: '#fde68a',
    accentColor: '#f59e0b',
    cardGradient: 'from-amber-400 to-orange-600',
    badge: '🏜️',
  },
  snow: {
    id: 'snow',
    name: 'Snow Mountain',
    stageImage: '/assets/stages/stage-snow.webp',
    battleBg: '/assets/backgrounds/bg-snow.webp',
    skyTop: '#1e3a8a',
    skyMid: '#60a5fa',
    skyBottom: '#e0f2fe',
    sunColor: '#f0f9ff',
    farHill: '#93c5fd',
    midHill: '#cbd5e1',
    groundTop: '#f8fafc',
    groundLip: '#ffffff',
    groundBody: '#64748b',
    groundDeep: '#334155',
    groundStripe: 'rgba(148, 163, 184, 0.45)',
    fogColor: 'rgba(224, 242, 254, 0.42)',
    particleColor: '#ffffff',
    accentColor: '#38bdf8',
    cardGradient: 'from-sky-400 to-indigo-600',
    badge: '🏔️',
  },
  military: {
    id: 'military',
    name: 'Military Ground',
    stageImage: '/assets/stages/stage-military.webp',
    battleBg: '/assets/backgrounds/bg-military.webp',
    skyTop: '#334155',
    skyMid: '#64748b',
    skyBottom: '#cbd5e1',
    sunColor: '#fef3c7',
    farHill: '#57534e',
    midHill: '#44403c',
    groundTop: '#4d7c0f',
    groundLip: '#a3e635',
    groundBody: '#3f3f46',
    groundDeep: '#27272a',
    groundStripe: 'rgba(82, 82, 91, 0.55)',
    fogColor: 'rgba(203, 213, 225, 0.3)',
    particleColor: '#d6d3d1',
    accentColor: '#84cc16',
    cardGradient: 'from-lime-700 to-stone-700',
    badge: '🎖️',
  },
  city: {
    id: 'city',
    name: 'City',
    stageImage: '/assets/stages/stage-city.webp',
    battleBg: '/assets/backgrounds/bg-city.webp',
    skyTop: '#4c1d95',
    skyMid: '#c084fc',
    skyBottom: '#fed7aa',
    sunColor: '#fde047',
    farHill: '#312e81',
    midHill: '#1e1b4b',
    groundTop: '#334155',
    groundLip: '#facc15',
    groundBody: '#1e293b',
    groundDeep: '#0f172a',
    groundStripe: 'rgba(250, 204, 21, 0.72)',
    fogColor: 'rgba(253, 186, 116, 0.2)',
    particleColor: '#f8fafc',
    accentColor: '#a855f7',
    cardGradient: 'from-purple-500 to-fuchsia-700',
    badge: '🌆',
  },
  final: {
    id: 'final',
    name: 'Final Combined',
    stageImage: '/assets/stages/stage-final.webp',
    battleBg: '/assets/backgrounds/bg-final.webp',
    skyTop: '#0f172a',
    skyMid: '#1d4ed8',
    skyBottom: '#fb923c',
    sunColor: '#fef08a',
    farHill: '#334155',
    midHill: '#1e293b',
    groundTop: '#22c55e',
    groundLip: '#fde047',
    groundBody: '#451a03',
    groundDeep: '#0f172a',
    groundStripe: 'rgba(250, 204, 21, 0.45)',
    fogColor: 'rgba(254, 215, 170, 0.25)',
    particleColor: '#fde047',
    accentColor: '#f43f5e',
    cardGradient: 'from-rose-500 via-amber-500 to-emerald-500',
    badge: '👑',
  },
};

export const STAGE_ORDER = ['forest', 'desert', 'snow', 'military', 'city', 'final'];
export const FINAL_SEGMENTS = ['forest', 'desert', 'snow', 'military', 'city'];
export const PIXELS_PER_METER = 12;

// Strict 22-tanker cap across Levels 1–5 for Stages 1–5 (enemies + mini-boss = 3, 4, 5, 5, 5 -> 22)
export const STAGE_TOTAL_TANKERS = 22;
export const STAGE_HP_MULTIPLIERS = [1.0, 1.15, 1.3, 1.48, 1.68, 1.0];

// Level & Stage Damage Scaling Ranges (L1 -> L5):
//   Stage 1 (Forest):   1.00x -> 1.18x
//   Stage 2 (Desert):   1.25x -> 1.45x
//   Stage 3 (Snow):     1.52x -> 1.75x
//   Stage 4 (Military): 1.82x -> 2.08x
//   Stage 5 (City):     2.15x -> 2.45x
//   Stage 6 (Final):    2.60x
export const STAGE_DAMAGE_SCALES = {
  forest:   [1.0, 1.18],
  desert:   [1.25, 1.45],
  snow:     [1.52, 1.75],
  military: [1.82, 2.08],
  city:     [2.15, 2.45],
  final:    [2.6, 2.6],
};

export function getLevelDamageScale(stageId = 'forest', levelNumber = 1) {
  const range = STAGE_DAMAGE_SCALES[stageId] || STAGE_DAMAGE_SCALES.forest;
  const lvl = Math.max(1, Math.min(5, Number(levelNumber) || 1));
  const t = (lvl - 1) / 4;
  return Number((range[0] + (range[1] - range[0]) * t).toFixed(3));
}

// Level presets tuned so 2–4 regular enemies + 1 mini-boss = 3, 4, 5, 5, 5 (exact sum = 22!)
// Compact distances keep encounters snappy while preserving Stage 6's separate 2,000m gauntlet.
export const STANDARD_LEVEL_PRESETS = [
  { meters: 520,  enemyCount: 2, bossCount: 1, totalTankers: 3, elite: false, baseEnemyHp: 60,  baseBossHp: 300 },
  { meters: 680,  enemyCount: 3, bossCount: 1, totalTankers: 4, elite: false, baseEnemyHp: 85,  baseBossHp: 525 },
  { meters: 840,  enemyCount: 4, bossCount: 1, totalTankers: 5, elite: false, baseEnemyHp: 115, baseBossHp: 840 },
  { meters: 1000, enemyCount: 4, bossCount: 1, totalTankers: 5, elite: false, baseEnemyHp: 155, baseBossHp: 1260 },
  { meters: 1160, enemyCount: 4, bossCount: 1, totalTankers: 5, elite: true,  baseEnemyHp: 210, baseBossHp: 1850 },
];

export const ALT_LEVEL3_PRESET = { meters: 960, enemyCount: 4, bossCount: 1, totalTankers: 5, elite: false };

// Cross-Stage Speed Gate Table:
//   Stage S `enemySpeed` > Stage (S-1) `playerBaseSpeed`
//   Stage S `enemySpeed` < Stage S `playerBaseSpeed` (and even max scout spdScale 1.08 stays < playerBaseSpeed!)
export const STAGE_SPEED_TIERS = {
  forest:   { recommendedTankId: 'recruit-scout',      enemySpeedBase: 200, speedStepPerLevel: 3, enemyFireBase: 2.85, enemyFireStep: 0.09 },
  desert:   { recommendedTankId: 'forest-raider',      enemySpeedBase: 252, speedStepPerLevel: 3, enemyFireBase: 2.65, enemyFireStep: 0.09 },
  snow:     { recommendedTankId: 'ironclad-blaster',   enemySpeedBase: 298, speedStepPerLevel: 3, enemyFireBase: 2.45, enemyFireStep: 0.09 },
  military: { recommendedTankId: 'rocket-vanguard',    enemySpeedBase: 344, speedStepPerLevel: 3, enemyFireBase: 2.25, enemyFireStep: 0.08 },
  city:     { recommendedTankId: 'supreme-juggernaut', enemySpeedBase: 388, speedStepPerLevel: 3, enemyFireBase: 2.10, enemyFireStep: 0.08 },
  final:    { recommendedTankId: 'supreme-juggernaut', enemySpeedBase: 388, speedStepPerLevel: 3, enemyFireBase: 2.02, enemyFireStep: 0.07 },
};

// +2 newly introduced tankers per stage (Stages 1–5), while EVERY stage rotates through
// all 9 field/mini-boss archetypes inside its strict 22-tanker 5-level budget
// (and Stage 6 crowns the roster with the 10th archetype: enemy-monster-final.png).
export const STAGE_ROSTER_CONFIG = {
  forest: {
    introduced: ['scout', 'venom'],
    introducedMiniBoss: 'inferno-boss',
    levels: [
      { enemies: ['scout', 'scout'], boss: 'inferno-boss' },                           // 3
      { enemies: ['scout', 'venom', 'venom'], boss: 'inferno-boss' },                  // 4
      { enemies: ['scout', 'venom', 'scorpion', 'frost'], boss: 'cyber-boss' },        // 5
      { enemies: ['scout', 'venom', 'crusher', 'volt'], boss: 'inferno-boss' },        // 5
      { enemies: ['venom', 'stealth', 'scorpion', 'crusher'], boss: 'inferno-boss' },  // 5 => 22
    ],
  },
  desert: {
    introduced: ['scorpion', 'crusher'],
    introducedMiniBoss: 'inferno-boss',
    levels: [
      { enemies: ['scorpion', 'crusher'], boss: 'inferno-boss' },                      // 3
      { enemies: ['scorpion', 'crusher', 'scout'], boss: 'cyber-boss' },               // 4
      { enemies: ['scorpion', 'venom', 'crusher', 'frost'], boss: 'inferno-boss' },    // 5
      { enemies: ['crusher', 'scorpion', 'volt', 'stealth'], boss: 'cyber-boss' },     // 5
      { enemies: ['scorpion', 'crusher', 'venom', 'scout'], boss: 'inferno-boss' },    // 5 => 22
    ],
  },
  snow: {
    introduced: ['frost', 'volt'],
    introducedMiniBoss: 'cyber-boss',
    levels: [
      { enemies: ['frost', 'volt'], boss: 'cyber-boss' },                              // 3
      { enemies: ['frost', 'volt', 'scorpion'], boss: 'inferno-boss' },                // 4
      { enemies: ['frost', 'volt', 'crusher', 'scout'], boss: 'cyber-boss' },          // 5
      { enemies: ['frost', 'volt', 'stealth', 'venom'], boss: 'inferno-boss' },        // 5
      { enemies: ['frost', 'volt', 'crusher', 'scorpion'], boss: 'cyber-boss' },       // 5 => 22
    ],
  },
  military: {
    introduced: ['stealth', 'cyber-boss'],
    introducedMiniBoss: 'cyber-boss',
    levels: [
      { enemies: ['stealth', 'crusher'], boss: 'cyber-boss' },                         // 3
      { enemies: ['stealth', 'volt', 'frost'], boss: 'cyber-boss' },                   // 4
      { enemies: ['stealth', 'scorpion', 'scout', 'venom'], boss: 'inferno-boss' },    // 5
      { enemies: ['stealth', 'crusher', 'volt', 'frost'], boss: 'cyber-boss' },        // 5
      { enemies: ['stealth', 'crusher', 'scorpion', 'volt'], boss: 'cyber-boss' },     // 5 => 22
    ],
  },
  city: {
    introduced: ['crusher:elite', 'inferno-boss:elite'],
    introducedMiniBoss: 'inferno-boss:elite',
    levels: [
      { enemies: ['crusher:elite', 'stealth'], boss: 'inferno-boss:elite' },                        // 3
      { enemies: ['crusher:elite', 'volt', 'frost'], boss: 'cyber-boss' },                          // 4
      { enemies: ['crusher:elite', 'scorpion', 'venom', 'scout'], boss: 'inferno-boss:elite' },     // 5
      { enemies: ['crusher:elite', 'stealth', 'volt', 'frost'], boss: 'inferno-boss:elite' },       // 5
      { enemies: ['crusher:elite', 'crusher:elite', 'stealth', 'volt'], boss: 'inferno-boss:elite' }, // 5 => 22
    ],
  },
  final: {
    introduced: ['monster-final'],
    introducedMiniBoss: 'monster-final',
    // ALL 25 previous stage bosses across Forest -> Desert -> Snow -> Military -> City!
    gauntletBosses: [
      'forest-thorn-stalker',
      'forest-wood-cutter',
      'forest-toxic-spore',
      'forest-iron-grizzly',
      'forest-behemoth',
      'desert-dune-raider',
      'desert-sand-driller',
      'desert-scorpion-striker',
      'desert-pharaoh-juggernaut',
      'desert-sandstorm-colossus',
      'snow-frost-scout',
      'snow-ice-sawer',
      'snow-cryo-tanker',
      'snow-polar-bear-juggernaut',
      'snow-glacier-colossus',
      'military-recon-striker',
      'military-trench-grinder',
      'military-napalm-viper',
      'military-bunker-juggernaut',
      'military-iron-dreadnought',
      'city-cyber-scout',
      'city-emp-sawer',
      'city-nano-plasma-striker',
      'city-cyber-panther-juggernaut',
      'city-cyber-overlord',
    ],
    endBoss: 'monster-final',
  },
};

const STAGE_SUBTITLES = [
  'Introduces Spike Scout & Venom Tank — 22 tankers across 5 levels',
  'Adds Desert Scorpion & Iron Crusher — outpaces Tier 1 Scout!',
  'Adds Frost Fang & Electric Volt — outpaces Tier 2 Raider!',
  'Adds Shadow Stealth & Cyber Doom — outpaces Tier 3 Blaster!',
  'Adds Elite Crusher & Inferno tiers — road to the Monster Fortress!',
];

const BOSS_STYLE_BY_STAGE = [
  {
    themeKey: 'forest',
    pattern: 'double-low',
    scale: 1.0,
    fireInterval: 2.35,
    palette: { top: '#fb923c', main: '#9a3412', dark: '#450a0a', accent: '#fde047', turret: '#7c2d12', glow: 'rgba(251, 146, 60, 0.48)' },
    crest: 'horns',
    tagline: 'Mini-Boss Fireball',
  },
  {
    themeKey: 'desert',
    pattern: 'rapid-lob',
    scale: 1.03,
    fireInterval: 2.2,
    palette: { top: '#fb923c', main: '#7c2d12', dark: '#27120a', accent: '#fde047', turret: '#451a03', glow: 'rgba(251, 146, 60, 0.5)' },
    crest: 'horns',
    tagline: 'High-Arc Fireball Barrage',
  },
  {
    themeKey: 'snow',
    pattern: 'frost-split',
    scale: 1.05,
    fireInterval: 2.15,
    palette: { top: '#7dd3fc', main: '#1e3a8a', dark: '#0b1120', accent: '#e0f2fe', turret: '#172554', glow: 'rgba(56, 189, 248, 0.52)' },
    crest: 'spikes',
    tagline: 'Cryo Rocket Barrage',
  },
  {
    themeKey: 'military',
    pattern: 'fast-artillery',
    scale: 1.04,
    fireInterval: 2.0,
    palette: { top: '#f472b6', main: '#3b0764', dark: '#0f0720', accent: '#22d3ee', turret: '#1e1b4b', glow: 'rgba(244, 114, 182, 0.48)' },
    crest: 'radar',
    tagline: 'Cyber Rocket Barrage',
  },
  {
    themeKey: 'city',
    pattern: 'neon-triple',
    scale: 1.08,
    fireInterval: 1.9,
    palette: { top: '#f97316', main: '#450a0a', dark: '#09090b', accent: '#fde047', turret: '#7c2d12', glow: 'rgba(249, 115, 22, 0.56)' },
    crest: 'crown',
    tagline: 'Elite Inferno Firestorm',
  },
];

function buildStageLevel(stageId, stageIdx, levelIdx) {
  const isFinal = stageId === 'final';
  const levelNum = levelIdx + 1;
  const diff = stageIdx * 5 + levelNum;
  const preset = STANDARD_LEVEL_PRESETS[levelIdx];
  const stageHpMult = STAGE_HP_MULTIPLIERS[stageIdx] || 1.0;
  const speedTier = STAGE_SPEED_TIERS[stageId];
  const recTank = TANKS.find((t) => t.id === speedTier.recommendedTankId) || TANKS[Math.min(4, stageIdx)];
  const recommendedPlayerSpeed = recTank.playerBaseSpeed;
  const rosterCfg = STAGE_ROSTER_CONFIG[stageId];

  // Level-scaled enemy speed centered on `speedTier.enemySpeedBase`:
  // Stays strictly higher than previous stage's playerBaseSpeed, and <= 0.96 * recommendedPlayerSpeed.
  const rawEnemySpeed = speedTier.enemySpeedBase + (levelIdx - 2) * speedTier.speedStepPerLevel;
  const prevTank = stageIdx > 0 && stageIdx <= 4 ? TANKS[stageIdx - 1] : null;
  const minGateSpeed = prevTank ? prevTank.playerBaseSpeed + 4 : rawEnemySpeed;
  const enemySpeed = Math.round(
    Math.min(recommendedPlayerSpeed * 0.92, Math.max(minGateSpeed, rawEnemySpeed))
  );

  // Enemy fire cadence stays comfortably slower than the recommended player tank
  const enemyFireInterval = Number(
    Math.max(1.75, speedTier.enemyFireBase - levelIdx * speedTier.enemyFireStep).toFixed(2)
  );
  const levelDamageScale = getLevelDamageScale(stageId, levelNum);

  const meters = isFinal ? 10000 : preset.meters;
  const length = meters * PIXELS_PER_METER;
  const isEliteWave = !isFinal && preset.elite;

  if (isFinal) {
    const gauntletSpecs = rosterCfg.gauntletBosses.map((spec) => parseEnemySpec(spec));
    const endBossSpec = parseEnemySpec(rosterCfg.endBoss);
    return {
      levelNumber: 1,
      id: `${stageId}-1`,
      label: '10,000m Final Gauntlet',
      difficulty: 30,
      stageHpMult: 1.0,
      meters: 10000,
      length: 10000 * PIXELS_PER_METER,
      enemyCount: gauntletSpecs.length, // All 25 previous stage bosses!
      bossCount: 1,
      totalTankers: gauntletSpecs.length + 1,
      eliteEnemies: false,
      hasMonsterTank: true,
      recommendedTankId: recTank.id,
      recommendedPlayerSpeed,
      enemyRoster: gauntletSpecs.map((s) => ({ archetypeId: s.archetypeId, elite: false })),
      bossArchetypeId: endBossSpec.archetypeId,
      bossElite: false,
      bossWarning: 'WARNING: FINAL MEGA-BOSS APPROACHING',
      enemyHp: 140, // Very low HP on the 25 gauntlet bosses so the 5-tanker charge feels epic & fast!
      enemySpeed: 290,
      enemyFireInterval: 2.85,
      levelDamageScale: 1.0,
      bossHp: 10000, // High-HP Mega-Boss climax!
      monsterArmorMult: 0.85,
      monsterName: endBossSpec.archetype.name.toUpperCase(),
      bossName: endBossSpec.archetype.name,
      bossStyle: {
        themeKey: 'final',
        pattern: 'supreme',
        scale: 1.0,
        fireInterval: 1.45,
        palette: endBossSpec.archetype.palette,
        crest: 'supreme',
        tagline: 'Quad Plasma • 4-Pod Salvos • Spiked Roller',
      },
      rewardScore: 3500,
      rewardCoins: 6000,
    };
  }

  const levelRoster = rosterCfg.levels[levelIdx];
  const parsedEnemies = levelRoster.enemies.map((spec) => parseEnemySpec(spec));
  const parsedBoss = parseEnemySpec(levelRoster.boss);
  const bossBaseName = `${parsedBoss.elite ? 'Elite ' : ''}${parsedBoss.archetype.name}`;
  const baseBossStyle = BOSS_STYLE_BY_STAGE[stageIdx];

  // Stages 1–5 (Forest, Desert, Snow Mountain, Military Ground, Hi-Tech City) use dedicated 5-level campaign configs
  // (700m->5,000m, 20->50 tankers, 2->10 infantry waves, 5 unique full-body bosses each!)
  if (stageId === 'forest' || stageId === 'desert' || stageId === 'snow' || stageId === 'military' || stageId === 'city') {
    const cCfg =
      stageId === 'forest'
        ? getStage1ForestConfig(levelNum)
        : stageId === 'desert'
        ? getStage2DesertConfig(levelNum)
        : stageId === 'snow'
        ? getStage3SnowConfig(levelNum)
        : stageId === 'military'
        ? getStage4MilitaryConfig(levelNum)
        : getStage5CityConfig(levelNum);
    const campLen = cCfg.meters * PIXELS_PER_METER;
    const campBossArch = ENEMY_MAP[cCfg.bossArchetypeId] || parsedBoss.archetype;
    const rot = cCfg.enemyArchetypeRotation;
    const campRoster = Array.from({ length: cCfg.enemyCount }, (_, i) => ({
      archetypeId: rot[i % rot.length],
      elite: cCfg.eliteRatio > 0 && ((i * 7) % 10) / 10 < cCfg.eliteRatio,
    }));

    return {
      levelNumber: levelNum,
      id: `${stageId}-${levelNum}`,
      label: cCfg.title,
      difficulty: diff,
      stageHpMult,
      meters: cCfg.meters,
      length: campLen,
      enemyCount: cCfg.enemyCount,
      bossCount: 1,
      totalTankers: cCfg.enemyCount + 1,
      eliteEnemies: levelNum >= 4,
      hasMonsterTank: false,
      recommendedTankId: recTank.id,
      recommendedPlayerSpeed,
      enemyRoster: campRoster,
      infantryWaveCount: cCfg.infantryWaveCount,
      infantrySquadMin: cCfg.infantrySquadMin,
      infantrySquadMax: cCfg.infantrySquadMax,
      bossArchetypeId: cCfg.bossArchetypeId,
      bossElite: false,
      bossWarning: cCfg.bossWarning,
      enemyHp: Math.round(preset.baseEnemyHp * stageHpMult),
      enemySpeed,
      enemyFireInterval,
      levelDamageScale,
      bossHp: cCfg.bossHp,
      monsterArmorMult: 0.5,
      monsterName: ENEMY_MAP['monster-final'].name.toUpperCase(),
      bossName: cCfg.bossName,
      bossStyle: {
        ...baseBossStyle,
        fireInterval: cCfg.bossFireInterval,
        palette: campBossArch.palette,
        crest: campBossArch.crest,
        tagline: cCfg.bossTagline,
      },
      rewardScore: cCfg.rewardScore,
      rewardCoins: cCfg.rewardCoins,
    };
  }

  return {
    levelNumber: levelNum,
    id: `${stageId}-${levelNum}`,
    label: `Level ${levelNum}`,
    difficulty: diff,
    stageHpMult,
    meters,
    length,
    enemyCount: parsedEnemies.length,
    bossCount: 1,
    totalTankers: parsedEnemies.length + 1,
    eliteEnemies: isEliteWave,
    hasMonsterTank: false,
    recommendedTankId: recTank.id,
    recommendedPlayerSpeed,
    enemyRoster: parsedEnemies.map((s) => ({ archetypeId: s.archetypeId, elite: s.elite })),
    bossArchetypeId: parsedBoss.archetypeId,
    bossElite: parsedBoss.elite,
    enemyHp: Math.round(preset.baseEnemyHp * stageHpMult),
    enemySpeed,
    enemyFireInterval,
    levelDamageScale,
    bossHp: Math.round(preset.baseBossHp * stageHpMult * (parsedBoss.elite ? 1.18 : 1.0)),
    monsterArmorMult: 0.5,
    monsterName: ENEMY_MAP['monster-final'].name.toUpperCase(),
    bossName: levelNum === 5 ? `${bossBaseName} EX` : `${bossBaseName} Mk.${levelNum}`,
    bossStyle: {
      ...baseBossStyle,
      fireInterval: Math.max(1.72, baseBossStyle.fireInterval - levelIdx * 0.07),
      palette: parsedBoss.archetype.palette,
      crest: parsedBoss.archetype.crest,
      tagline: `${parsedBoss.elite ? 'Elite ' : ''}${parsedBoss.archetype.attackLabel}`,
    },
    rewardScore: 180 + stageIdx * 65 + levelNum * 40,
    rewardCoins: 120 + stageIdx * 120 + levelNum * 45 + (levelNum === 5 ? 180 + stageIdx * 70 : 0),
  };
}

export const STAGES = STAGE_ORDER.map((id, stageIdx) => {
  const theme = THEMES[id];
  const isFinal = id === 'final';
  const rosterCfg = STAGE_ROSTER_CONFIG[id];
  const speedTier = STAGE_SPEED_TIERS[id];
  const recTank = TANKS.find((t) => t.id === speedTier.recommendedTankId) || TANKS[Math.min(4, stageIdx)];
  const levels = isFinal
    ? [buildStageLevel(id, stageIdx, 0)] // Single 10,000m epic Final Level (NO 5 sub-levels!)
    : Array.from({ length: 5 }, (_, i) => buildStageLevel(id, stageIdx, i));
  const stageTankerTotal = isFinal
    ? levels[0].totalTankers
    : levels.reduce((acc, lv) => acc + lv.enemyCount + lv.bossCount, 0);

  return {
    id,
    stageIndex: stageIdx,
    name: isFinal ? 'Final Combined Level' : theme.name,
    shortName: theme.name,
    subtitle: isFinal
      ? '10,000m 5-biome finale: All 5 Player Tankers vs 25 Bosses + Mega-Boss Fortress!'
      : STAGE_SUBTITLES[stageIdx],
    theme,
    isFinal,
    totalStageTankers: stageTankerTotal, // Always 22 for Stages 1–5!
    introducedEnemies: rosterCfg.introduced,
    recommendedTankId: recTank.id,
    recommendedPlayerSpeed: recTank.playerBaseSpeed,
    enemySpeedBase: speedTier.enemySpeedBase,
    levels,
  };
});

export function getStageAndLevel(stageId, levelNumber) {
  const stage = STAGES.find((s) => s.id === stageId) || STAGES[0];
  const level = stage.levels.find((l) => l.levelNumber === levelNumber) || stage.levels[0];
  return { stage, level };
}

export function getNextStageLevel(stageId, levelNumber) {
  const sIdx = STAGE_ORDER.indexOf(stageId);
  if (sIdx < 0) return null;
  if (stageId === 'final') return null;
  if (levelNumber < 5) {
    return { stageId, levelNumber: levelNumber + 1 };
  }
  if (sIdx < STAGE_ORDER.length - 1) {
    return { stageId: STAGE_ORDER[sIdx + 1], levelNumber: 1 };
  }
  return null;
}

export function isLevelUnlocked(progress, stageId, levelNumber) {
  const levelId = `${stageId}-${levelNumber}`;
  if (levelId === 'forest-1') return true;
  if (Array.isArray(progress?.unlockedLevels) && progress.unlockedLevels.includes(levelId)) {
    return true;
  }
  return Boolean(progress?.completedLevels?.[levelId]);
}

export const ALL_LEVEL_IDS = STAGES.flatMap((s) =>
  s.levels.map((lv) => lv.id)
);

export function getMainStageCompletion(completedLevels = {}) {
  const done = FINAL_SEGMENTS.filter((stageId) =>
    Boolean(completedLevels?.[`${stageId}-5`])
  ).length;
  return {
    completed: done,
    total: FINAL_SEGMENTS.length,
    allDone: done >= FINAL_SEGMENTS.length,
  };
}
