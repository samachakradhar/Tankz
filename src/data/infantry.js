// Stage Infantry & Creature Attacker System (Levels 1–5 across all 5 stages + Stage 6 combined finale)
// Light background skirmishers: low HP, zero armor, calm walk speed, single slow shots, minimal chip damage.
// Tankers (and each level's end boss) carry the real combat challenge.

export const MAX_INFANTRY = 18;
export const MAX_INFANTRY_PROJ = 20;

export const INFANTRY_TYPES = [
  // Stage 1: Forest (Tribal Fighters)
  {
    id: 'forest-archer',
    stageId: 'forest',
    name: 'Forest Archer',
    sprite: '/assets/infantry/forest-archer.webp',
    sheet: '/assets/infantry/forest-archer-sheet.webp',
    cellFeet: [0.961, 0.961, 0.97, 0.99, 0.99, 0.99, 0.917, 0.908, 0.908],
    footYFrac: 0.961,
    drawHeight: 92,
    hp: 26,
    armor: 0,
    speed: 105,
    preferredDist: 320,
    attackRange: 580,
    attackInterval: 2.9,
    damage: 2,
    burstCount: 1,
    coins: 12,
    walkFreq: 9.0,
    attackKind: 'ranged',
    projectile: {
      kind: 'arrow',
      speed: 480,
      gravity: 135,
      color: '#a3e635',
      radius: 4.5,
    },
    muzzle: { ox: -0.34, oy: -0.58 },
  },
  {
    id: 'forest-brute',
    stageId: 'forest',
    name: 'Forest Brute',
    sprite: '/assets/infantry/forest-brute.webp',
    sheet: '/assets/infantry/forest-brute-sheet.webp',
    cellFeet: [0.996, 0.899, 0.899, 0.999, 0.999, 0.999, 0.882, 0.926, 0.926],
    footYFrac: 0.973,
    drawHeight: 104,
    hp: 42,
    armor: 0,
    speed: 95,
    preferredDist: 100,
    attackRange: 135,
    meleeRange: 130,
    attackInterval: 3.1,
    damage: 3,
    meleeDamage: 3,
    burstCount: 1,
    coins: 16,
    walkFreq: 7.5,
    attackKind: 'melee',
    slashColor: '#a3e635',
    muzzle: { ox: 0.16, oy: -0.82 },
  },

  // Stage 2: Desert (Nomad Riders & Assassins)
  {
    id: 'desert-camel-rider',
    stageId: 'desert',
    name: 'Camel Rider',
    sprite: '/assets/infantry/desert-camel-rider.webp',
    sheet: '/assets/infantry/desert-camel-rider-sheet.webp',
    cellFeet: [0.899, 0.899, 0.891, 0.929, 0.902, 0.911, 0.873, 0.855, 0.873],
    footYFrac: 0.965,
    drawHeight: 108,
    hp: 38,
    armor: 0,
    speed: 130,
    preferredDist: 300,
    attackRange: 560,
    attackInterval: 3.0,
    damage: 3,
    burstCount: 1,
    coins: 18,
    walkFreq: 10.0,
    attackKind: 'ranged',
    projectile: {
      kind: 'boomerang',
      speed: 440,
      gravity: 0,
      color: '#f59e0b',
      radius: 7,
      spin: 18,
      returns: true,
    },
    muzzle: { ox: -0.22, oy: -0.68 },
  },
  {
    id: 'desert-assassin',
    stageId: 'desert',
    name: 'Desert Assassin',
    sprite: '/assets/infantry/desert-assassin.webp',
    sheet: '/assets/infantry/desert-assassin-sheet.webp',
    cellFeet: [0.926, 0.908, 0.917, 0.902, 0.894, 0.894, 0.873, 0.873, 0.882],
    footYFrac: 0.902,
    drawHeight: 92,
    hp: 34,
    armor: 0,
    speed: 145,
    preferredDist: 98,
    attackRange: 135,
    meleeRange: 130,
    attackInterval: 2.7,
    damage: 3,
    meleeDamage: 3,
    burstCount: 1,
    coins: 18,
    walkFreq: 11.0,
    attackKind: 'melee',
    slashColor: '#fde047',
    muzzle: { ox: -0.32, oy: -0.58 },
  },

  // Stage 3: Snow Mountain (Ice Hunters & Frost Yeti Monsters)
  {
    id: 'snow-hunter',
    stageId: 'snow',
    name: 'Ice Hunter',
    sprite: '/assets/infantry/snow-hunter.webp',
    sheet: '/assets/infantry/snow-hunter-sheet.webp',
    cellFeet: [0.97, 0.97, 0.97, 0.981, 0.973, 0.973, 0.935, 0.926, 0.926],
    footYFrac: 0.934,
    drawHeight: 94,
    hp: 38,
    armor: 0,
    speed: 115,
    preferredDist: 320,
    attackRange: 580,
    attackInterval: 2.95,
    damage: 3,
    burstCount: 1,
    coins: 18,
    walkFreq: 9.0,
    attackKind: 'ranged',
    projectile: {
      kind: 'ice-spear',
      speed: 500,
      gravity: 160,
      color: '#7dd3fc',
      radius: 5.5,
    },
    muzzle: { ox: -0.36, oy: -0.54 },
  },
  {
    id: 'snow-yeti',
    stageId: 'snow',
    name: 'Frost Yeti',
    sprite: '/assets/infantry/snow-yeti.webp',
    sheet: '/assets/infantry/snow-yeti-sheet.webp',
    cellFeet: [0.882, 0.873, 0.899, 0.876, 0.876, 0.894, 0.838, 0.829, 0.803],
    footYFrac: 0.902,
    drawHeight: 110,
    hp: 56,
    armor: 0,
    speed: 120,
    preferredDist: 100,
    attackRange: 140,
    meleeRange: 132,
    attackInterval: 2.8,
    damage: 4,
    meleeDamage: 4,
    burstCount: 1,
    coins: 22,
    walkFreq: 9.0,
    attackKind: 'melee',
    slashColor: '#7dd3fc',
    muzzle: { ox: -0.38, oy: -0.45 },
  },

  // Stage 4: Military Ground
  {
    id: 'military-commando',
    stageId: 'military',
    name: 'Commando',
    sprite: '/assets/infantry/military-commando.webp',
    sheet: '/assets/infantry/military-commando-sheet.webp',
    cellFeet: [0.926, 0.926, 0.917, 0.902, 0.902, 0.902, 0.891, 0.891, 0.943],
    footYFrac: 0.922,
    drawHeight: 94,
    hp: 42,
    armor: 0,
    speed: 125,
    preferredDist: 330,
    attackRange: 600,
    attackInterval: 2.75,
    damage: 2,
    burstCount: 1,
    coins: 20,
    walkFreq: 9.5,
    attackKind: 'ranged',
    projectile: {
      kind: 'bullet',
      speed: 600,
      gravity: 40,
      color: '#fde047',
      radius: 4,
    },
    muzzle: { ox: -0.36, oy: -0.5 },
  },
  {
    id: 'military-bazooka',
    stageId: 'military',
    name: 'Bazooka Trooper',
    sprite: '/assets/infantry/military-bazooka.webp',
    sheet: '/assets/infantry/military-bazooka-sheet.webp',
    cellFeet: [0.935, 0.926, 0.935, 0.902, 0.902, 0.946, 0.926, 0.873, 0.935],
    footYFrac: 0.902,
    drawHeight: 96,
    hp: 52,
    armor: 0,
    speed: 105,
    preferredDist: 380,
    attackRange: 620,
    attackInterval: 3.4,
    damage: 4,
    burstCount: 1,
    coins: 22,
    walkFreq: 7.5,
    attackKind: 'ranged',
    projectile: {
      kind: 'mini-rocket',
      speed: 440,
      gravity: 340,
      color: '#fb923c',
      radius: 6.5,
    },
    muzzle: { ox: -0.36, oy: -0.58 },
  },

  // Stage 5: City Road
  {
    id: 'city-cyber-soldier',
    stageId: 'city',
    name: 'Cyber Soldier',
    sprite: '/assets/infantry/city-cyber-soldier.webp',
    sheet: '/assets/infantry/city-cyber-soldier-sheet.webp',
    cellFeet: [0.926, 0.917, 0.917, 0.92, 0.92, 0.92, 0.908, 0.82, 0.935],
    footYFrac: 0.922,
    drawHeight: 96,
    hp: 48,
    armor: 0,
    speed: 135,
    preferredDist: 340,
    attackRange: 620,
    attackInterval: 2.7,
    damage: 3,
    burstCount: 1,
    coins: 22,
    walkFreq: 10.0,
    attackKind: 'ranged',
    projectile: {
      kind: 'laser-blue',
      speed: 650,
      gravity: 0,
      color: '#38bdf8',
      radius: 5,
    },
    muzzle: { ox: -0.36, oy: -0.52 },
  },
  {
    id: 'city-heavy-enforcer',
    stageId: 'city',
    name: 'Heavy Enforcer',
    sprite: '/assets/infantry/city-heavy-enforcer.webp',
    sheet: '/assets/infantry/city-heavy-enforcer-sheet.webp',
    cellFeet: [0.935, 0.926, 0.935, 0.92, 0.92, 0.92, 0.917, 0.926, 0.926],
    footYFrac: 0.922,
    drawHeight: 108,
    hp: 65,
    armor: 0,
    speed: 110,
    preferredDist: 310,
    attackRange: 620,
    attackInterval: 3.15,
    damage: 4,
    burstCount: 1,
    coins: 24,
    walkFreq: 8.5,
    attackKind: 'ranged',
    projectile: {
      kind: 'laser-magenta',
      speed: 610,
      gravity: 0,
      color: '#e879f9',
      radius: 5.5,
    },
    muzzle: { ox: -0.38, oy: -0.54 },
  },
];

export const INFANTRY_MAP = Object.fromEntries(INFANTRY_TYPES.map((u) => [u.id, u]));

export const STAGE_INFANTRY_PAIRS = {
  forest: ['forest-archer', 'forest-brute'],
  desert: ['desert-camel-rider', 'desert-assassin'],
  snow: ['snow-hunter', 'snow-yeti'],
  military: ['military-commando', 'military-bazooka'],
  city: ['city-cyber-soldier', 'city-heavy-enforcer'],
};

export function getInfantryType(id) {
  return INFANTRY_MAP[id] || INFANTRY_TYPES[0];
}

/**
 * Generates light infantry & creature squads across Levels 1–5 and Stage 6 Finale
 * without inflated HP, armor, burst fire, or upgraded jump/dodge skills.
 */
export function buildInfantryWaves(
  stageId,
  levelNumber = 1,
  levelLength = 3000,
  _levelDamageScale = 1.0,
  options = {}
) {
  const lvl = Math.max(1, Math.min(5, levelNumber));
  const waveCountOverride = options.waveCount || 0;
  const baseSquadSize = lvl <= 2 ? 2 : 3;
  const minSquad = Math.min(3, options.squadMin || baseSquadSize);
  const maxSquad = Math.min(4, options.squadMax || baseSquadSize);

  const isFinal = stageId === 'final';
  const hpMult = isFinal ? 1.2 : 1 + (lvl - 1) * 0.06;

  const stageKeys = isFinal ? ['forest', 'desert', 'snow', 'military', 'city'] : [stageId];
  const waveCount = waveCountOverride > 0 ? Math.min(4, waveCountOverride) : isFinal ? 5 : 2;
  const maxTotalUnits = MAX_INFANTRY;

  const units = [];
  let seq = 0;
  for (let wi = 0; wi < waveCount; wi++) {
    const biomeId = stageKeys[wi % stageKeys.length];
    const pair = STAGE_INFANTRY_PAIRS[biomeId] || STAGE_INFANTRY_PAIRS.forest;
    const waveFrac = waveCountOverride > 0
      ? waveCount === 1
        ? 0.5
        : 0.14 + (wi / (waveCount - 1)) * 0.74
      : isFinal
      ? 0.14 + wi * 0.175
      : wi === 0
      ? 0.34
      : 0.78;
    const anchorX = Math.max(820, Math.min(levelLength - 460, levelLength * waveFrac));
    const triggerX = Math.max(200, anchorX - 740);
    const count = waveCountOverride > 0
      ? Math.min(maxSquad, minSquad + (wi % Math.max(1, maxSquad - minSquad + 1)))
      : baseSquadSize;

    for (let si = 0; si < count; si++) {
      if (units.length >= maxTotalUnits) break;
      const typeId = pair[si % 2];
      const arch = getInfantryType(typeId);
      const maxHp = Math.max(20, Math.round(arch.hp * hpMult));
      const baseDmg = Math.max(1, Math.round(arch.damage));
      const bonusCoins = Math.max(10, arch.coins);
      units.push({
        id: `inf-${seq++}`,
        typeId,
        biomeId,
        waveIndex: wi,
        x: anchorX + si * 72 + (si % 2) * 18,
        y: 0,
        vx: 0,
        slopeAngle: 0,
        triggerX,
        active: false,
        alive: true,
        state: 'alive',
        animState: 'idle',
        frame: 0,
        runAnimTimer: 0,
        stateTime: 0,
        stridePhase: seq * 1.1,
        aimAngle: Math.PI,
        attackDur: 0.27,
        releaseDone: false,
        torsoRecoil: 0,
        torsoRecoilVel: 0,
        upperHingeAngle: 0,
        bounceCount: 0,
        hp: maxHp,
        maxHp,
        armor: 0,
        damage: baseDmg,
        meleeDamage: Math.max(2, Math.round(arch.meleeDamage || arch.damage)),
        bonusCoins,
        phase: seq * 1.37,
        attackTimer: 1.2 + (si % 3) * 0.45,
        attackAnimTimer: 0,
        hitFlashTimer: 0,
        knockbackVx: 0,
        hopVy: 0,
        hopY: 0,
        jumpVx: 0,
        jumpCooldown: 0,
        isJumping: false,
        landSquash: 0,
        dustTimer: 0,
        deathTimer: 0,
        fallAngle: 0,
        alpha: 1,
        spawnedFromEdge: false,
      });
    }
  }
  return units;
}
