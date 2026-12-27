// Unified barrel re-export preserving full compatibility across all existing UI screens.
// Core definitions now live in dedicated modules: tanks.js, enemies.js, stages.js, missiles.js.

export { BASE_PLAYER_SPEED, BASE_PLAYER_SCALE, TANKS, ALL_TANK_IDS, getTankStats } from './tanks.js';

export {
  MISSILES,
  ALL_MISSILE_IDS,
  DEFAULT_UNLOCKED_MISSILES,
  DEFAULT_EQUIPPED_MISSILES,
  MAX_EQUIPPED_MISSILES,
} from './missiles.js';

export {
  MUZZLE_FLASH_MS,
  MUZZLE_FLASH_SEC,
  ENEMIES,
  ENEMY_MAP,
  VEHICLE_RIGS,
  getVehicleRig,
  ALL_ENEMY_IDS,
  FIELD_ENEMY_IDS,
  MINIBOSS_ENEMY_IDS,
  getEnemyArchetype,
  parseEnemySpec,
  getEnemyWheelRadius,
} from './enemies.js';

export {
  THEMES,
  STAGE_ORDER,
  FINAL_SEGMENTS,
  PIXELS_PER_METER,
  STAGE_TOTAL_TANKERS,
  STAGE_HP_MULTIPLIERS,
  STAGE_DAMAGE_SCALES,
  getLevelDamageScale,
  STANDARD_LEVEL_PRESETS,
  ALT_LEVEL3_PRESET,
  STAGE_SPEED_TIERS,
  STAGE_ROSTER_CONFIG,
  STAGES,
  getStageAndLevel,
  getNextStageLevel,
  isLevelUnlocked,
  ALL_LEVEL_IDS,
  getMainStageCompletion,
} from './stages.js';

export {
  MAX_INFANTRY,
  MAX_INFANTRY_PROJ,
  INFANTRY_TYPES,
  INFANTRY_MAP,
  STAGE_INFANTRY_PAIRS,
  getInfantryType,
  buildInfantryWaves,
} from './infantry.js';

export { STAGE1_FOREST_LEVELS, getStage1ForestConfig } from './stage1Forest.js';
export { STAGE2_DESERT_LEVELS, getStage2DesertConfig } from './stage2Desert.js';
export { STAGE3_SNOW_LEVELS, getStage3SnowConfig } from './stage3Snow.js';
export { STAGE4_MILITARY_LEVELS, getStage4MilitaryConfig } from './stage4Military.js';
export { STAGE5_CITY_LEVELS, getStage5CityConfig } from './stage5City.js';
