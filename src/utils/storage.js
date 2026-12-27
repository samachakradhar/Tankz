import {
  DEFAULT_EQUIPPED_MISSILES,
  DEFAULT_UNLOCKED_MISSILES,
  MAX_EQUIPPED_MISSILES,
  MISSILES,
} from '../data/gameData.js';

const STORAGE_KEY = 'tkp_games_save_v1';
const COINS_KEY = 'tkp_coins';
const UNLOCKED_TANKS_LEGACY_KEY = 'tkp_unlocked_tanks';
const UNLOCKED_TANKS_LEGACY_V2_KEY = 'tkp_unlocked_tanks_v2';
const UNLOCKED_TANKS_KEY = 'tkp_unlocked_tanks_v3';
const UNLOCKED_MISSILES_LEGACY_V2_KEY = 'tkp_unlocked_missiles_v2';
const UNLOCKED_MISSILES_LEGACY_V3_KEY = 'tkp_unlocked_missiles_v3';
const UNLOCKED_MISSILES_KEY = 'tkp_unlocked_missiles_v4';
const EQUIPPED_MISSILES_KEY = 'tkp_equipped_missiles_v2';
export const TANK_ECONOMY_VERSION = 3;
export const MISSILE_ECONOMY_VERSION = 4;
export const LEVEL_PROGRESSION_VERSION = 2;

const DEFAULT_FREE_TANKS = ['recruit-scout'];
const DEFAULT_UNLOCKED_LEVELS = ['forest-1'];
const VALID_MISSILE_IDS = new Set(MISSILES.map((m) => m.id));

export const DEFAULT_PROGRESS = {
  totalScore: 0,
  spentScore: 0,
  coins: 0,
  levelProgressionVersion: LEVEL_PROGRESSION_VERSION,
  unlockedLevels: [...DEFAULT_UNLOCKED_LEVELS],
  completedLevels: {}, // { 'forest-1': { stars: 3, bestScore: 220 } }
  selectedStage: 'forest',
  selectedLevel: 1,
  tankEconomyVersion: TANK_ECONOMY_VERSION,
  unlockedTanks: [...DEFAULT_FREE_TANKS],
  selectedTank: 'recruit-scout',
  missileEconomyVersion: MISSILE_ECONOMY_VERSION,
  unlockedMissiles: [...DEFAULT_UNLOCKED_MISSILES],
  equippedMissiles: [...DEFAULT_EQUIPPED_MISSILES],
  tankUpgrades: {
    'recruit-scout': 1,
    'forest-raider': 1,
    'ironclad-blaster': 1,
    'rocket-vanguard': 1,
    'supreme-juggernaut': 1,
  },
  settings: {
    music: true,
    sfx: true,
  },
};

const VALID_TANK_IDS = new Set([
  'recruit-scout',
  'forest-raider',
  'ironclad-blaster',
  'rocket-vanguard',
  'supreme-juggernaut',
]);

const TANK_ALIASES = {
  scout: 'recruit-scout',
  raider: 'forest-raider',
  blaster: 'ironclad-blaster',
  striker: 'rocket-vanguard',
  juggernaut: 'supreme-juggernaut',
};

function normalizeTankId(id) {
  if (VALID_TANK_IDS.has(id)) return id;
  if (TANK_ALIASES[id]) return TANK_ALIASES[id];
  return null;
}

export function loadProgress() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};

    // Read dedicated tkp_coins key (starts at 0 for new players)
    const rawCoins = window.localStorage.getItem(COINS_KEY);
    const coins =
      rawCoins !== null && Number.isFinite(Number(rawCoins))
        ? Math.max(0, Math.floor(Number(rawCoins)))
        : Math.max(0, Math.floor(Number(parsed.coins || 0)));

    // Read dedicated tkp_unlocked_tanks_v3 key (ONLY Green Scout is free; Tiers 2–5 are LOCKED & bought with coins!)
    // Only trust stored tank unlocks once TANK_ECONOMY_VERSION matches (prevents stale HMR/legacy unlocks!)
    const hasCurrentTankEconomy = parsed.tankEconomyVersion === TANK_ECONOMY_VERSION;
    let rawTanksList = [];
    if (hasCurrentTankEconomy) {
      const rawUnlockedTanks = window.localStorage.getItem(UNLOCKED_TANKS_KEY);
      if (rawUnlockedTanks) {
        try {
          const arr = JSON.parse(rawUnlockedTanks);
          if (Array.isArray(arr)) rawTanksList = arr;
        } catch {
          rawTanksList = [];
        }
      }
    }

    const unlockedTanks = Array.from(
      new Set([
        ...DEFAULT_FREE_TANKS,
        ...rawTanksList.map(normalizeTankId).filter(Boolean),
      ])
    );

    const candidateSelected = hasCurrentTankEconomy ? normalizeTankId(parsed.selectedTank) : 'recruit-scout';
    const selectedTank =
      candidateSelected && unlockedTanks.includes(candidateSelected)
        ? candidateSelected
        : 'recruit-scout';

    // Read dedicated tkp_unlocked_missiles_v4 & tkp_equipped_missiles_v2
    // Only trust stored missile unlocks once MISSILE_ECONOMY_VERSION matches (prevents stale HMR/legacy unlocks!)
    const hasCurrentMissileEconomy = parsed.missileEconomyVersion === MISSILE_ECONOMY_VERSION;
    let rawUnlockedMissiles = [];
    if (hasCurrentMissileEconomy) {
      const umRaw = window.localStorage.getItem(UNLOCKED_MISSILES_KEY);
      if (umRaw) {
        try {
          const arr = JSON.parse(umRaw);
          if (Array.isArray(arr)) rawUnlockedMissiles = arr;
        } catch {
          rawUnlockedMissiles = [];
        }
      }
    }
    const unlockedMissiles = Array.from(
      new Set([
        ...DEFAULT_UNLOCKED_MISSILES,
        ...rawUnlockedMissiles.filter((id) => VALID_MISSILE_IDS.has(id)),
      ])
    );

    let rawEquippedMissiles = DEFAULT_EQUIPPED_MISSILES;
    if (hasCurrentMissileEconomy) {
      const emRaw = window.localStorage.getItem(EQUIPPED_MISSILES_KEY);
      if (emRaw) {
        try {
          const arr = JSON.parse(emRaw);
          if (Array.isArray(arr)) rawEquippedMissiles = arr;
        } catch {
          rawEquippedMissiles = DEFAULT_EQUIPPED_MISSILES;
        }
      }
    }
    const equippedMissiles = Array.from(
      new Set(rawEquippedMissiles.filter((id) => unlockedMissiles.includes(id)))
    ).slice(0, MAX_EQUIPPED_MISSILES);
    if (equippedMissiles.length === 0) equippedMissiles.push(...DEFAULT_EQUIPPED_MISSILES);

    const hasCurrentLevelProgression = parsed.levelProgressionVersion === LEVEL_PROGRESSION_VERSION;
    const unlockedLevels = hasCurrentLevelProgression
      ? Array.from(
          new Set([
            ...DEFAULT_UNLOCKED_LEVELS,
            ...(Array.isArray(parsed.unlockedLevels) ? parsed.unlockedLevels : []),
          ])
        )
      : [...DEFAULT_UNLOCKED_LEVELS];
    const rawCompletedLevels = hasCurrentLevelProgression ? (parsed.completedLevels || {}) : {};
    const completedLevels = Object.fromEntries(
      Object.entries(rawCompletedLevels).map(([k, entry]) => [
        k,
        {
          ...entry,
          stars: Math.max(2, Math.min(3, Math.round(Number(entry?.stars || 3)))),
        },
      ])
    );
    const candidateSelectedStage = hasCurrentLevelProgression ? (parsed.selectedStage || 'forest') : 'forest';
    const candidateSelectedLevel = hasCurrentLevelProgression ? Number(parsed.selectedLevel || 1) : 1;
    const selectedLevelKey = `${candidateSelectedStage}-${candidateSelectedLevel}`;
    const isSelUnlocked =
      selectedLevelKey === 'forest-1' ||
      unlockedLevels.includes(selectedLevelKey) ||
      Boolean(completedLevels[selectedLevelKey]);

    return {
      ...structuredClone(DEFAULT_PROGRESS),
      ...parsed,
      coins,
      tankEconomyVersion: TANK_ECONOMY_VERSION,
      selectedTank,
      unlockedTanks,
      missileEconomyVersion: MISSILE_ECONOMY_VERSION,
      unlockedMissiles,
      equippedMissiles,
      levelProgressionVersion: LEVEL_PROGRESSION_VERSION,
      unlockedLevels,
      completedLevels,
      selectedStage: isSelUnlocked ? candidateSelectedStage : 'forest',
      selectedLevel: isSelUnlocked ? candidateSelectedLevel : 1,
      tankUpgrades: {
        ...DEFAULT_PROGRESS.tankUpgrades,
        ...(parsed.tankUpgrades || {}),
      },
      settings: {
        ...DEFAULT_PROGRESS.settings,
        ...(parsed.settings || {}),
      },
    };
  } catch {
    return structuredClone(DEFAULT_PROGRESS);
  }
}

export function saveProgress(progress) {
  try {
    // Refuse to persist stale pre-migration React state (e.g. during Vite HMR)
    let safeProgress =
      progress.missileEconomyVersion === MISSILE_ECONOMY_VERSION
        ? progress
        : {
            ...progress,
            missileEconomyVersion: MISSILE_ECONOMY_VERSION,
            unlockedMissiles: [...DEFAULT_UNLOCKED_MISSILES],
            equippedMissiles: [...DEFAULT_EQUIPPED_MISSILES],
          };
    if (safeProgress.tankEconomyVersion !== TANK_ECONOMY_VERSION) {
      safeProgress = {
        ...safeProgress,
        tankEconomyVersion: TANK_ECONOMY_VERSION,
        unlockedTanks: [...DEFAULT_FREE_TANKS],
        selectedTank: 'recruit-scout',
      };
    }
    if (safeProgress.levelProgressionVersion !== LEVEL_PROGRESSION_VERSION) {
      safeProgress = {
        ...safeProgress,
        levelProgressionVersion: LEVEL_PROGRESSION_VERSION,
        unlockedLevels: [...DEFAULT_UNLOCKED_LEVELS],
        completedLevels: {},
        selectedStage: 'forest',
        selectedLevel: 1,
      };
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safeProgress));
    window.localStorage.setItem(
      COINS_KEY,
      String(Math.max(0, Math.floor(safeProgress.coins || 0)))
    );
    window.localStorage.setItem(
      UNLOCKED_TANKS_KEY,
      JSON.stringify(safeProgress.unlockedTanks || ['recruit-scout'])
    );
    window.localStorage.setItem(
      UNLOCKED_MISSILES_KEY,
      JSON.stringify(safeProgress.unlockedMissiles || DEFAULT_UNLOCKED_MISSILES)
    );
    window.localStorage.setItem(
      EQUIPPED_MISSILES_KEY,
      JSON.stringify((safeProgress.equippedMissiles || DEFAULT_EQUIPPED_MISSILES).slice(0, MAX_EQUIPPED_MISSILES))
    );
  } catch {
    // Ignore quota errors in restricted browsing modes
  }
}

export function resetProgress() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(COINS_KEY);
    window.localStorage.removeItem(UNLOCKED_TANKS_LEGACY_KEY);
    window.localStorage.removeItem(UNLOCKED_TANKS_LEGACY_V2_KEY);
    window.localStorage.removeItem(UNLOCKED_TANKS_KEY);
    window.localStorage.removeItem(UNLOCKED_MISSILES_LEGACY_V2_KEY);
    window.localStorage.removeItem(UNLOCKED_MISSILES_LEGACY_V3_KEY);
    window.localStorage.removeItem(UNLOCKED_MISSILES_KEY);
    window.localStorage.removeItem(EQUIPPED_MISSILES_KEY);
  } catch {
    // Ignore
  }
  return structuredClone(DEFAULT_PROGRESS);
}
