import { FINAL_SEGMENTS, THEMES } from '../data/gameData.js';

function smoothstep(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

// Smooth triangle wave for Hill Climb-style zig-zag slopes without sharp unplayable spikes
function softZigZag(phase) {
  return (2 / Math.PI) * Math.asin(0.86 * Math.sin(phase));
}

function getThemeRawHeight(themeId, x, seed = 1) {
  const s = seed * 0.73;
  switch (themeId) {
    case 'forest':
      return (
        Math.sin(x * 0.0044 + s) * 42 +
        softZigZag(x * 0.0076 + s * 1.4) * 38 +
        Math.sin(x * 0.0155 + s * 0.5) * 14
      );
    case 'desert':
      return (
        softZigZag(x * 0.0052 + s) * 56 +
        Math.sin(x * 0.0108 + s * 1.8) * 30 +
        Math.sin(x * 0.0024 + s) * 24
      );
    case 'snow':
      return (
        softZigZag(x * 0.0068 + s * 1.1) * 68 +
        Math.sin(x * 0.0138 + s * 0.6) * 26 +
        Math.cos(x * 0.0033 + s) * 28
      );
    case 'military':
      return (
        softZigZag(x * 0.0085 + s) * 44 +
        Math.sin(x * 0.0042 + s * 2.1) * 34 +
        Math.sin(x * 0.019 + s) * 10
      );
    case 'city': {
      // Smooth overpass ramps & terraced road grades
      const ramp = Math.sin(x * 0.0056 + s) * 36 + softZigZag(x * 0.0038 + s * 0.9) * 26;
      return ramp * 0.85;
    }
    default:
      return Math.sin(x * 0.005 + s) * 38 + softZigZag(x * 0.008 + s) * 28;
  }
}

export function getSegmentInfo(x, stageId, levelLength = 3000) {
  if (stageId !== 'final') {
    const theme = THEMES[stageId] || THEMES.forest;
    return {
      themeId: theme.id,
      theme,
      blendThemeId: theme.id,
      blend: 0,
      segmentIndex: 0,
    };
  }

  const segLen = levelLength / FINAL_SEGMENTS.length;
  const clampedX = Math.max(0, Math.min(levelLength - 0.01, x));
  const rawIdx = Math.floor(clampedX / segLen);
  const idx = Math.max(0, Math.min(FINAL_SEGMENTS.length - 1, rawIdx));
  const localPos = clampedX - idx * segLen;
  const blendZone = 180;

  let blendThemeId = FINAL_SEGMENTS[idx];
  let blend = 0;
  if (idx < FINAL_SEGMENTS.length - 1 && localPos > segLen - blendZone) {
    blendThemeId = FINAL_SEGMENTS[idx + 1];
    blend = smoothstep((localPos - (segLen - blendZone)) / blendZone);
  }

  const themeId = FINAL_SEGMENTS[idx];
  return {
    themeId,
    theme: THEMES[themeId],
    blendThemeId,
    blend,
    segmentIndex: idx,
  };
}

/**
 * Returns terrain Y offset relative to baseline (negative is UP, positive is DOWN in canvas space).
 * Produces smooth zig-zag Hill Climb terrain with gentle spawn pad & boss arena.
 */
export function getTerrainHeight(x, stageId = 'forest', levelLength = 3000, seed = 1) {
  let h = 0;
  if (stageId === 'final') {
    const info = getSegmentInfo(x, stageId, levelLength);
    const hA = getThemeRawHeight(info.themeId, x, seed + info.segmentIndex * 0.4);
    if (info.blend > 0) {
      const hB = getThemeRawHeight(info.blendThemeId, x, seed + (info.segmentIndex + 1) * 0.4);
      h = hA * (1 - info.blend) + hB * info.blend;
    } else {
      h = hA;
    }
  } else {
    h = getThemeRawHeight(stageId, x, seed);
  }

  // Gently flatten player spawn zone
  const spawnFactor = smoothstep((x - 110) / 260);
  // Gently moderate the final boss arena slope while keeping dramatic terrain feel
  const distFromEnd = levelLength - x;
  const bossFactor = distFromEnd < 420 ? 0.35 + 0.65 * smoothstep(distFromEnd / 420) : 1;

  return h * spawnFactor * bossFactor;
}

export function getTerrainAngle(x, stageId = 'forest', levelLength = 3000, seed = 1) {
  const eps = 10;
  const y1 = getTerrainHeight(x - eps, stageId, levelLength, seed);
  const y2 = getTerrainHeight(x + eps, stageId, levelLength, seed);
  return Math.atan2(y2 - y1, eps * 2);
}

export function lerpAngle(current, target, t) {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * Math.min(1, t);
}

export const MAX_CRATER_DEPTH = 44; // Safe floor clamp for standard craters
export const MAX_NUKE_CRATER_DEPTH = 92; // Deep destructive hole carved directly into the real land by Nuke!
export const MAX_CRATER_LIP = 14;

/**
 * Computes net vertical terrain deformation offset (positive = dip DOWN into crater, negative = raised ejecta rim).
 * Includes a subtle deterministic jagged contour so carved bowls look naturally blasted while staying drivable.
 * Nuke craters carve a much deeper destructive chasm straight into the actual game terrain.
 */
export function getCraterDeformation(x, craters) {
  if (!craters || craters.length === 0) return 0;
  let totalDip = 0;
  let totalLip = 0;
  let hasNuke = false;
  for (let i = 0; i < craters.length; i++) {
    const c = craters[i];
    const r = c.radius || 40;
    const rawDx = x - c.x;
    const dx = Math.abs(rawDx);
    const outerR = r * 1.28;
    if (dx >= outerR) continue;
    const d = c.depth || 14;
    const isNukeHole = c.kind === 'nuke' || Boolean(c.circularHole);
    if (isNukeHole) hasNuke = true;
    const seed = c.seed ?? c.x * 0.17;
    if (dx <= r) {
      if (isNukeHole) {
        // Steep jagged real-land hole wall dropping sharply down to a rough flat blasted floor!
        const u = dx / r;
        const steepBowl = Math.pow(Math.max(0, 1 - u * u), 0.56);
        const jaggedWall = 1 + 0.085 * Math.sin(rawDx * 0.19 + seed) + 0.055 * Math.cos(rawDx * 0.37 - seed * 1.1);
        totalDip += d * steepBowl * jaggedWall;
      } else {
        // Smooth concave bowl + subtle deterministic jagged roughness (never spikes tank physics!)
        const bowl = 0.5 * (1 + Math.cos((Math.PI * dx) / r));
        const jag = 1 + 0.11 * Math.sin(rawDx * 0.23 + seed) + 0.06 * Math.cos(rawDx * 0.41 - seed * 1.3);
        totalDip += d * Math.pow(bowl, 0.88) * jag;
      }
    } else {
      // Irregular broken raised dirt lip right outside the hole edge
      const t = (dx - r) / (outerR - r);
      const lipJag = 1 + 0.24 * Math.sin(rawDx * 0.19 + seed * 0.7);
      totalLip += d * (isNukeHole ? 0.14 : 0.18) * Math.sin(Math.PI * t) * lipJag;
    }
  }
  const maxDip = hasNuke ? MAX_NUKE_CRATER_DEPTH : MAX_CRATER_DEPTH;
  const clampedDip = Math.min(maxDip, totalDip);
  const clampedLip = Math.min(MAX_CRATER_LIP, totalLip);
  return clampedDip - clampedLip;
}

export function getDeformedTerrainHeight(x, stageId = 'forest', levelLength = 3000, seed = 1, craters = null) {
  const base = getTerrainHeight(x, stageId, levelLength, seed);
  if (!craters || craters.length === 0) return base;
  return base + getCraterDeformation(x, craters);
}

export function getDeformedTerrainAngle(x, stageId = 'forest', levelLength = 3000, seed = 1, craters = null) {
  const eps = 12;
  const y1 = getDeformedTerrainHeight(x - eps, stageId, levelLength, seed, craters);
  const y2 = getDeformedTerrainHeight(x + eps, stageId, levelLength, seed, craters);
  return Math.atan2(y2 - y1, eps * 2);
}

export function findCraterAtX(x, craters) {
  if (!craters || craters.length === 0) return null;
  for (let i = craters.length - 1; i >= 0; i--) {
    const c = craters[i];
    if (Math.abs(x - c.x) <= (c.radius || 40) * 1.1) return c;
  }
  return null;
}

/**
 * Carves a rounded underground cavity descriptor (used visually for Nuke impacts)
 * while keeping tank wheel floor safely clamped to MAX_CRATER_DEPTH.
 */
export function carveCircularHole(holeList, { x, radius = 145, depth = 96, yBase = 0, seed = 0, maxHoles = 18 } = {}) {
  if (!Array.isArray(holeList)) return null;
  const hole = {
    x,
    radius,
    visualDepth: depth,
    yBase,
    seed: seed || x * 0.13,
    circularHole: true,
    age: 0,
    maxAge: 106,
    glowTimer: 3.4,
  };
  holeList.push(hole);
  if (holeList.length > maxHoles) holeList.shift();
  return hole;
}

/**
 * Returns the visual circular underground cavity depth at world X (0 outside cavities).
 */
export function getCircularHoleDepthAt(x, holeList) {
  if (!holeList || holeList.length === 0) return 0;
  let maxDepth = 0;
  for (let i = 0; i < holeList.length; i++) {
    const h = holeList[i];
    const r = h.radius || 145;
    const dx = Math.abs(x - h.x);
    if (dx >= r) continue;
    const u = dx / r;
    const curve = Math.sqrt(Math.max(0, 1 - u * u));
    const d = (h.visualDepth || 96) * curve;
    if (d > maxDepth) maxDepth = d;
  }
  return maxDepth;
}

export function getThemeAtX(x, stageId, levelLength) {
  return getSegmentInfo(x, stageId, levelLength).theme;
}
