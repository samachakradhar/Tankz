// Shared elemental weapon, terrain deformation, decal pooling & freeze configuration
// Used across all stages, regular waves, mini-bosses, and the Final Mega-Boss Fortress.

import { getDeformedTerrainAngle, getDeformedTerrainHeight } from '../utils/terrain.js';

export const FIXED_DT = 1 / 60;
export const MAX_GROUND_DECALS = 40;
export const MAX_CIRCULAR_HOLES = 12;

export const ELEMENTAL_CONFIG = {
  standard: {
    id: 'standard',
    craterRadius: 48,
    carveDepth: 22,
    circularHole: false,
    sprite: 'standard_crater',
    spriteUrl: null,
    hitstopMs: 25,
    fadeAfter: 42,
    chunkCount: 7,
    dustCount: 9,
    lavaSeams: false,
  },
  nuke: {
    id: 'nuke',
    craterRadius: 155,
    carveDepth: 92,
    circularHole: true,
    sprite: null, // No image decal for nuke — real destructive hole carved directly into terrain!
    spriteUrl: null,
    hitstopMs: 55,
    fadeAfter: 90,
    shockwaveRadius: 0,
    mushroomPlume: false,
    chunkCount: 0,
    dustCount: 0,
    lavaSeams: false,
  },
  acid: {
    id: 'acid',
    craterRadius: 72,
    carveDepth: 34,
    circularHole: false,
    zoneDuration: 6.0,
    dps: 14,
    tint: '#84CC16',
    tintDark: '#4D7C0F',
    sprite: 'acid_crater',
    spriteUrl: '/assets/vfx/craters/acid_crater.webp',
    hitstopMs: 30,
    fadeAfter: 48,
    chunkCount: 7,
    dustCount: 10,
    lavaSeams: false,
  },
  electric: {
    id: 'electric',
    craterRadius: 64,
    carveDepth: 26,
    circularHole: false,
    arcCount: 6,
    sparkOnlyAmbient: true, // Visual-only ambient sparks: zero extra damage!
    arcColor: '#38BDF8',
    arcDuration: 2.8,
    sprite: 'electric_crater',
    spriteUrl: '/assets/vfx/craters/electric_crater.webp',
    hitstopMs: 30,
    fadeAfter: 46,
    chunkCount: 7,
    dustCount: 9,
    lavaSeams: false,
  },
  frost: {
    id: 'frost',
    craterRadius: 68,
    carveDepth: 28,
    circularHole: false,
    freezeDuration: 2.0,
    shellColor: '#BAE6FD',
    sprite: 'frost_crater',
    spriteUrl: '/assets/vfx/craters/frost_crater.webp',
    hitstopMs: 30,
    fadeAfter: 48,
    chunkCount: 9,
    dustCount: 11,
    lavaSeams: false,
  },
};

export const CRATER_SPRITE_URLS = {
  acid_crater: ELEMENTAL_CONFIG.acid.spriteUrl,
  electric_crater: ELEMENTAL_CONFIG.electric.spriteUrl,
  frost_crater: ELEMENTAL_CONFIG.frost.spriteUrl,
};

/**
 * Resolves any projectile object, missile id, or effectType string
 * to one of the 5 shared elemental archetypes.
 */
export function resolveElementalType(projOrType) {
  if (!projOrType) return 'standard';
  if (typeof projOrType === 'string') {
    const k = projOrType.toLowerCase();
    if (k === 'nuke') return 'nuke';
    if (k === 'acid' || k === 'poison' || k === 'venom') return 'acid';
    if (k === 'electric' || k === 'volt' || k === 'stun' || k === 'lightning') return 'electric';
    if (k === 'frost' || k === 'ice' || k === 'freeze' || k === 'cryo') return 'frost';
    return 'standard';
  }
  const t = String(projOrType.type || projOrType.id || '').toLowerCase();
  const eff = String(projOrType.effectType || projOrType.effect || '').toLowerCase();
  if (t === 'nuke' || eff === 'nuke') return 'nuke';
  if (t === 'acid' || eff === 'poison' || eff === 'acid') return 'acid';
  if (t === 'electric' || t === 'volt' || eff === 'stun' || eff === 'electric') return 'electric';
  if (t === 'ice' || t === 'frost' || eff === 'freeze' || eff === 'frost') return 'frost';
  return 'standard';
}

/**
 * Level-agnostic elemental impact dispatcher:
 * - Resolves exact elemental config
 * - Samples surface height & terrain normal slope angle atan2(dy, dx)
 * - Registers circular cavity descriptor for nuke (visual deep cavity; tank floor safely clamped in terrain.js)
 * - Pushes a pooled terrain-aligned GroundDecal into world.groundDecals
 */
export function applyElementalImpact(world, impact = {}) {
  const elementalType = resolveElementalType(impact.proj || impact.type);
  const cfg = ELEMENTAL_CONFIG[elementalType] || ELEMENTAL_CONFIG.standard;
  const x = Number.isFinite(impact.x) ? impact.x : 0;
  const stageId = impact.stageId || 'forest';
  const levelLength = impact.levelLength || 3000;
  const seed = impact.seed ?? 1;
  const levelScale = Number.isFinite(impact.levelScale) ? impact.levelScale : 1;

  if (!Array.isArray(world.groundDecals)) world.groundDecals = [];
  if (!Array.isArray(world.circularHoles)) world.circularHoles = [];

  const yOffset = getDeformedTerrainHeight(x, stageId, levelLength, seed, world.craters);
  const angle = Number.isFinite(impact.angle)
    ? impact.angle
    : getDeformedTerrainAngle(x, stageId, levelLength, seed, world.craters);

  const radius = Math.round(cfg.craterRadius * (impact.radiusScale || Math.min(1.22, levelScale)));
  const depth = impact.nearMonsterPad
    ? Math.min(10, Math.round(cfg.carveDepth * 0.2))
    : Math.round(cfg.carveDepth * (impact.depthScale || Math.min(1.18, levelScale)));

  const decalSeed = Math.random() * 1000;
  const arcAngles = [];
  if (elementalType === 'electric') {
    const cnt = cfg.arcCount || 6;
    for (let i = 0; i < cnt; i++) {
      arcAngles.push(((i / cnt) * Math.PI * 0.92 - Math.PI * 0.46) + (Math.random() - 0.5) * 0.25);
    }
  }

  let hole = null;
  if (cfg.circularHole) {
    hole = {
      x,
      radius,
      visualDepth: depth, // Full 96px rounded underground hole rendered visually!
      yBase: yOffset,
      seed: decalSeed,
      age: 0,
      maxAge: cfg.fadeAfter + 28,
      glowTimer: 3.4,
    };
    world.circularHoles.push(hole);
    if (world.circularHoles.length > MAX_CIRCULAR_HOLES) {
      world.circularHoles.shift();
    }
  }

  const decal = {
    x,
    yOffset,
    angle,
    radius,
    depth,
    elementalType,
    sprite: cfg.sprite,
    spriteUrl: cfg.spriteUrl,
    circularHole: Boolean(cfg.circularHole),
    zoneDuration: cfg.zoneDuration || 0,
    zoneTimer: cfg.zoneDuration || 0,
    dps: cfg.dps || 0,
    tint: cfg.tint || null,
    tintDark: cfg.tintDark || null,
    arcCount: cfg.arcCount || 0,
    arcAngles,
    arcColor: cfg.arcColor || null,
    sparkOnlyAmbient: Boolean(cfg.sparkOnlyAmbient),
    arcTimer: cfg.arcDuration || 0,
    arcMax: cfg.arcDuration || 0,
    freezeDuration: cfg.freezeDuration || 0,
    age: 0,
    fadeAfter: cfg.fadeAfter || 46,
    maxAge: (cfg.fadeAfter || 46) + 24,
    seed: decalSeed,
  };

  world.groundDecals.push(decal);
  if (world.groundDecals.length > MAX_GROUND_DECALS) {
    world.groundDecals.shift();
  }

  return {
    type: elementalType,
    config: cfg,
    decal,
    hole,
    hitstopSec: (cfg.hitstopMs || 25) / 1000,
  };
}

/**
 * Advances timers & dissolves aged elemental ground decals and nuke cavities.
 * Ambient electric sparks NEVER apply any extra damage.
 */
export function updateElementalWorld(world, dt) {
  if (!world) return;
  if (Array.isArray(world.groundDecals)) {
    for (let i = world.groundDecals.length - 1; i >= 0; i--) {
      const d = world.groundDecals[i];
      d.age += dt;
      if (d.zoneTimer > 0) d.zoneTimer = Math.max(0, d.zoneTimer - dt);
      if (d.arcTimer > 0) d.arcTimer = Math.max(0, d.arcTimer - dt);
      if (d.age >= d.maxAge) {
        world.groundDecals.splice(i, 1);
      }
    }
  }
  if (Array.isArray(world.circularHoles)) {
    for (let i = world.circularHoles.length - 1; i >= 0; i--) {
      const h = world.circularHoles[i];
      h.age += dt;
      if (h.glowTimer > 0) h.glowTimer = Math.max(0, h.glowTimer - dt);
      if (h.age >= h.maxAge) {
        world.circularHoles.splice(i, 1);
      }
    }
  }
}

/**
 * Cleanly resets elemental ground decals, circular nuke holes, arcs & enemy freeze states
 * on level init, restart, victory, or defeat.
 */
export function resetElementalWorld(world) {
  if (!world) return;
  world.groundDecals = [];
  world.circularHoles = [];
  world.craters = [];
  world.lightnings = [];
  world.coreFlashes = [];
  world.simAcc = 0;

  const clearUnit = (u) => {
    if (!u) return;
    u.freezeTimer = 0;
    u.freezeMax = 2.0;
    u.isFrozen = false;
  };
  if (Array.isArray(world.enemies)) world.enemies.forEach(clearUnit);
  if (world.boss) clearUnit(world.boss);
}
