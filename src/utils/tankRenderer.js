import { TANKS } from '../data/tanks.js';
import { BOSS_SPRITE_WHEELS, getEnemyArchetype, getEnemyWheelRadius, getVehicleRig, MUZZLE_FLASH_SEC } from '../data/enemies.js';

// Flip to true to load custom PNGs for ALL tanks (tank1.png..tank5.png).
// Individual tanks with a `tank.image` path always use their transparent PNG automatically!
export const USE_CUSTOM_TANK_SPRITES = false;

const customSprites = new Map();
// Pre-seed legacy enemy PNG paths that are not present on disk (vector rigs render them cleanly with zero 404s)
const brokenSpriteUrls = new Set([
  '/assets/enemies/enemy-scout.png',
  '/assets/enemies/enemy-venom.png',
  '/assets/enemies/enemy-scorpion.png',
  '/assets/enemies/enemy-frost.png',
  '/assets/enemies/enemy-stealth.png',
  '/assets/enemies/enemy-crusher.png',
  '/assets/enemies/enemy-volt.png',
  '/assets/enemies/enemy-inferno-boss.png',
  '/assets/enemies/enemy-cyber-boss.png',
]);

// Bounded per-enemy offscreen tint canvas cache (regenerated ONLY on hitFlash / status state changes!)
const enemyTintCache = new Map();
const MAX_TINT_CACHE = 48;

// Pre-baked radial glow stamps for tank hubs (eliminates per-frame createRadialGradient allocations!)
const _glowStampCache = new Map();
function getGlowStamp(color) {
  let c = _glowStampCache.get(color);
  if (c) return c;
  if (typeof document === 'undefined') return null;
  c = document.createElement('canvas');
  c.width = 48;
  c.height = 48;
  const gctx = c.getContext('2d');
  if (gctx) {
    const g = gctx.createRadialGradient(24, 24, 1, 24, 24, 24);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    gctx.fillStyle = g;
    gctx.fillRect(0, 0, 48, 48);
  }
  if (_glowStampCache.size > 24) {
    _glowStampCache.delete(_glowStampCache.keys().next().value);
  }
  _glowStampCache.set(color, c);
  return c;
}

// Cached BOSS_SPRITE_WHEELS scaled coordinates & belt arc lengths (zero per-frame .map() / Math.hypot()!)
const _bossWheelLayoutCache = new Map();

function getOrCreateEnemyTintEntry(cacheKey) {
  if (typeof document === 'undefined') return null;
  let entry = enemyTintCache.get(cacheKey);
  if (!entry) {
    if (enemyTintCache.size >= MAX_TINT_CACHE) {
      const oldestKey = enemyTintCache.keys().next().value;
      enemyTintCache.delete(oldestKey);
    }
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    entry = { canvas, ctx, lastStateKey: '', lastW: 240, lastH: 240 };
    enemyTintCache.set(cacheKey, entry);
  }
  return entry;
}

/**
 * Generates or reuses an offscreen silhouette-tinted canvas using `globalCompositeOperation = 'source-atop'`
 * so hit flashes and Freeze / Burn / Poison tints hug the exact tank silhouette & treads — never a flat box!
 */
function renderSilhouetteTintMask(cacheKey, width, height, stateKey, drawMaskFn, tintColor, tintAlpha) {
  const entry = getOrCreateEnemyTintEntry(cacheKey);
  if (!entry || !entry.ctx) return null;
  const cw = Math.max(64, Math.ceil(width));
  const ch = Math.max(64, Math.ceil(height));
  if (entry.lastStateKey === stateKey && entry.lastW === cw && entry.lastH === ch) {
    return entry.canvas;
  }
  if (entry.canvas.width !== cw) entry.canvas.width = cw;
  if (entry.canvas.height !== ch) entry.canvas.height = ch;

  const tctx = entry.ctx;
  tctx.globalCompositeOperation = 'source-over';
  tctx.globalAlpha = 1;
  tctx.clearRect(0, 0, cw, ch);

  // Step 1: draw crisp tank silhouette (PNG sprite or procedural hull/turret/barrel/treads)
  tctx.save();
  drawMaskFn(tctx, cw / 2, ch - 18);
  tctx.restore();

  // Step 2: source-atop color tint strictly inside the opaque pixels of the tank silhouette!
  tctx.save();
  tctx.globalCompositeOperation = 'source-atop';
  tctx.globalAlpha = tintAlpha;
  tctx.fillStyle = tintColor;
  tctx.fillRect(0, 0, cw, ch);
  tctx.restore();

  tctx.globalCompositeOperation = 'source-over';
  entry.lastStateKey = stateKey;
  entry.lastW = cw;
  entry.lastH = ch;
  return entry.canvas;
}

/**
 * Crystalline cyan-blue frost crust clinging to top turret ridge and upper track edge.
 */
function drawFrostCrustOverlay(ctx, { treadW, treadH, hullY, isMonster, time }) {
  const glint = 0.72 + Math.sin(time * 4.5) * 0.16;
  ctx.save();

  if (isMonster) {
    // Frost crust capping the massive stationary fortress roof & side ledges
    ctx.fillStyle = `rgba(224, 242, 254, ${glint})`;
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-48, -124);
    ctx.lineTo(-34, -144);
    ctx.lineTo(-14, -146);
    ctx.lineTo(4, -152);
    ctx.lineTo(24, -145);
    ctx.lineTo(40, -140);
    ctx.lineTo(50, -118);
    ctx.lineTo(42, -110);
    ctx.lineTo(35, -128);
    ctx.lineTo(22, -116);
    ctx.lineTo(14, -131);
    ctx.lineTo(2, -112);
    ctx.lineTo(-10, -130);
    ctx.lineTo(-24, -112);
    ctx.lineTo(-38, -126);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Base rim ice ridge along fortified bunker
    ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.beginPath();
    ctx.moveTo(-72, -10);
    for (let ix = -62; ix <= 64; ix += 14) {
      ctx.lineTo(ix, -17 - (Math.abs(Math.sin(ix)) * 5));
      ctx.lineTo(ix + 7, -10);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Jagged crystalline ice cap along the top turret dome
  ctx.fillStyle = `rgba(224, 242, 254, ${glint})`;
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-22, hullY - 29);
  ctx.lineTo(-16, hullY - 35);
  ctx.lineTo(-8, hullY - 32);
  ctx.lineTo(-1, hullY - 38);
  ctx.lineTo(8, hullY - 32);
  ctx.lineTo(15, hullY - 36);
  ctx.lineTo(23, hullY - 28);
  // Hanging icicles underneath turret cap
  ctx.lineTo(17, hullY - 20);
  ctx.lineTo(12, hullY - 26);
  ctx.lineTo(5, hullY - 17);
  ctx.lineTo(-2, hullY - 25);
  ctx.lineTo(-10, hullY - 18);
  ctx.lineTo(-17, hullY - 25);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sparkling facet highlight lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-1, hullY - 36);
  ctx.lineTo(3, hullY - 27);
  ctx.moveTo(15, hullY - 34);
  ctx.lineTo(12, hullY - 28);
  ctx.stroke();

  // Frost crust clinging along upper edge of the tracks
  ctx.fillStyle = 'rgba(186, 230, 253, 0.88)';
  ctx.strokeStyle = '#0369a1';
  ctx.lineWidth = 1.4;
  const tx0 = -treadW / 2 + 4;
  const tx1 = treadW / 2 - 4;
  const ty = -treadH + 1;
  ctx.beginPath();
  ctx.moveTo(tx0, ty + 2);
  const segs = 6;
  const sw = (tx1 - tx0) / segs;
  for (let i = 0; i < segs; i++) {
    const px = tx0 + i * sw;
    const peak = 4 + (i % 2) * 3;
    ctx.lineTo(px + sw * 0.5, ty - peak);
    ctx.lineTo(px + sw, ty + 1);
  }
  // Tiny downward frost teeth onto tread skirt
  for (let i = segs; i >= 0; i--) {
    const px = tx0 + i * sw;
    ctx.lineTo(px, ty + (i % 2 === 0 ? 5.5 : 3));
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

/**
 * Translucent #BAE6FD glacier-cube shell + jagged protruding ice shards enclosing frozen enemy/boss tanks.
 * Shows fracture crack lines during the final 0.65s before shattering into crystal particles.
 */
function drawGlacierCubeShell(ctx, { treadW, hullY, isMonster, time, freezeTimer = 2.0, freezeMax = 2.0 }) {
  const ratio = Math.max(0, Math.min(1, freezeTimer / Math.max(0.1, freezeMax)));
  const fadeAlpha = ratio < 0.14 ? 0.5 + (ratio / 0.14) * 0.5 : 1.0;
  const shimmer = 0.82 + Math.sin(time * 8.5) * 0.12;
  const cw = isMonster ? 156 : Math.max(110, treadW * 1.18);
  const ch = isMonster ? 170 : Math.max(76, Math.abs(hullY) + 56);
  const left = -cw * 0.52;
  const right = cw * 0.48;
  const bottom = 4;
  const top = bottom - ch;

  ctx.save();
  ctx.globalAlpha = fadeAlpha;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const glow = ctx.createRadialGradient(0, top + ch * 0.5, ch * 0.12, 0, top + ch * 0.5, cw * 0.68);
  glow.addColorStop(0, 'rgba(186, 230, 253, 0.24)');
  glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(left - 24, top - 24, cw + 48, ch + 40);

  const faceGrad = ctx.createLinearGradient(left, top, right, bottom);
  faceGrad.addColorStop(0, `rgba(224, 242, 254, ${0.52 * shimmer})`);
  faceGrad.addColorStop(0.45, `rgba(186, 230, 253, ${0.42 * shimmer})`);
  faceGrad.addColorStop(1, `rgba(56, 189, 248, ${0.46 * shimmer})`);
  ctx.fillStyle = faceGrad;
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(left + 10, top + 6);
  ctx.lineTo(right - 14, top);
  ctx.lineTo(right + 4, top + 18);
  ctx.lineTo(right, bottom - 2);
  ctx.lineTo(left - 4, bottom);
  ctx.lineTo(left, top + 20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(240, 249, 255, 0.55)';
  ctx.beginPath();
  ctx.moveTo(left + 10, top + 6);
  ctx.lineTo(left + 22, top - 10);
  ctx.lineTo(right - 2, top - 14);
  ctx.lineTo(right - 14, top);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#e0f2fe';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.save();
  ctx.globalAlpha = 0.52 * fadeAlpha;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(left + 18, top + 4);
  ctx.lineTo(left + 38, top + 4);
  ctx.lineTo(left + 10, bottom - 12);
  ctx.lineTo(left + 2, bottom - 22);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(left + 50, top + 4);
  ctx.lineTo(left + 58, top + 4);
  ctx.lineTo(left + 32, bottom - 26);
  ctx.lineTo(left + 26, bottom - 26);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const spikes = [
    { x: left + 6, y: top + ch * 0.42, dx: -18, dy: -12, w: 10 },
    { x: left + 12, y: bottom - 10, dx: -16, dy: -16, w: 11 },
    { x: right - 4, y: top + ch * 0.35, dx: 20, dy: -14, w: 11 },
    { x: right - 8, y: bottom - 8, dx: 18, dy: -18, w: 12 },
    { x: -cw * 0.16, y: top + 2, dx: -8, dy: -22, w: 12 },
    { x: cw * 0.18, y: top, dx: 10, dy: -20, w: 10 },
  ];
  spikes.forEach((sp) => {
    ctx.fillStyle = 'rgba(186, 230, 253, 0.78)';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sp.x - sp.w * 0.5, sp.y);
    ctx.lineTo(sp.x + sp.dx, sp.y + sp.dy);
    ctx.lineTo(sp.x + sp.w * 0.5, sp.y + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });

  if (freezeTimer < 0.65) {
    ctx.strokeStyle = '#f0f9ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, top + ch * 0.25);
    ctx.lineTo(2, top + ch * 0.48);
    ctx.lineTo(-14, top + ch * 0.68);
    ctx.moveTo(2, top + ch * 0.48);
    ctx.lineTo(20, top + ch * 0.58);
    ctx.moveTo(2, top + ch * 0.48);
    ctx.lineTo(14, top + ch * 0.28);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Multi-layered animated flame plume anchored to hull seams / hatches / engine vents:
 * dark outer flicker -> bright orange flame -> yellow-white inner core tongue.
 */
function drawLayeredFlamePlume(ctx, x, y, w, h, time, seed = 0) {
  const sway = Math.sin(time * 17 + seed * 3.1) * (w * 0.24);
  const stretch = 0.85 + Math.sin(time * 23 + seed * 5.7) * 0.22;
  const fh = h * stretch;

  ctx.save();
  ctx.translate(x, y);

  // Outer red-orange tongue
  ctx.fillStyle = 'rgba(234, 88, 12, 0.92)';
  ctx.beginPath();
  ctx.moveTo(-w * 0.55, 0);
  ctx.quadraticCurveTo(-w * 0.65, -fh * 0.55, sway, -fh);
  ctx.quadraticCurveTo(w * 0.65, -fh * 0.55, w * 0.55, 0);
  ctx.closePath();
  ctx.fill();

  // Mid bright amber-orange tongue
  ctx.fillStyle = 'rgba(251, 146, 60, 0.95)';
  ctx.beginPath();
  ctx.moveTo(-w * 0.38, -1);
  ctx.quadraticCurveTo(-w * 0.42, -fh * 0.45, sway * 0.72, -fh * 0.78);
  ctx.quadraticCurveTo(w * 0.42, -fh * 0.45, w * 0.38, -1);
  ctx.closePath();
  ctx.fill();

  // Bright yellow-white inner core tongue
  ctx.fillStyle = 'rgba(254, 249, 195, 0.96)';
  ctx.beginPath();
  ctx.moveTo(-w * 0.2, -2);
  ctx.quadraticCurveTo(-w * 0.22, -fh * 0.3, sway * 0.4, -fh * 0.48);
  ctx.quadraticCurveTo(w * 0.22, -fh * 0.3, w * 0.2, -2);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function getCachedSprite(src) {
  if (!src || brokenSpriteUrls.has(src)) return null;
  if (!customSprites.has(src)) {
    const img = new Image();
    img.onerror = () => {
      brokenSpriteUrls.add(src);
    };
    img.src = src;
    customSprites.set(src, img);
  }
  const img = customSprites.get(src);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const _playerMipmapCache = new Map();

/**
 * Progressive step-down mipmap pyramid for crisp player tank rendering on mobile & high-DPI screens.
 * Eliminates single-step 4x-7x bilinear blur from 768px sprites drawn at ~150-260 device px.
 */
function getSharpPlayerMipmap(sprite, targetPxW) {
  if (!sprite || !sprite.complete || !sprite.naturalWidth || typeof document === 'undefined') {
    return sprite;
  }
  const natW = sprite.naturalWidth;
  const natH = sprite.naturalHeight;
  // If drawing within ~2.1x of native resolution, native image is already sharp!
  if (targetPxW <= 0 || natW <= targetPxW * 2.1) {
    return sprite;
  }
  // Pick the highest power-of-2 stepped width that stays >= 1.15x targetPxW
  let mipW = natW;
  while (mipW * 0.5 >= targetPxW * 1.15 && mipW * 0.5 >= 128) {
    mipW = Math.round(mipW * 0.5);
  }
  if (mipW >= natW) return sprite;

  const key = `${sprite.src}|${mipW}`;
  const cached = _playerMipmapCache.get(key);
  if (cached) return cached;

  let cur = sprite;
  let curW = natW;
  let curH = natH;
  while (curW > mipW) {
    const nextW = Math.max(mipW, Math.round(curW * 0.5));
    const nextH = Math.max(1, Math.round((natH * nextW) / natW));
    const step = document.createElement('canvas');
    step.width = nextW;
    step.height = nextH;
    const sctx = step.getContext('2d');
    if (!sctx) break;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(cur, 0, 0, curW, curH, 0, 0, nextW, nextH);
    cur = step;
    curW = nextW;
    curH = nextH;
  }

  if (_playerMipmapCache.size > 40) {
    const oldest = _playerMipmapCache.keys().next().value;
    _playerMipmapCache.delete(oldest);
  }
  _playerMipmapCache.set(key, cur);
  return cur;
}

function getCustomSprite(tank) {
  const src = tank.image || (USE_CUSTOM_TANK_SPRITES ? `/assets/tanks/tank${tank.index}.webp` : null);
  return getCachedSprite(src);
}

/**
 * World-space coordinates for any named rocket pod anchor (`podTopLeft`, `podTopRight`, `podMidLeft`, `podMidRight`)
 * on the mobile quad-cannon Final Mega-Boss Fortress, transformed with exact slope angle, recoilOffset & pitch!
 */
export function getEnemyPodWorld(enemy, podId) {
  const arch = getEnemyArchetype(enemy.archetypeId || 'monster-final');
  const pods = arch.podAnchors || {};
  const anchor = pods[podId] || arch.muzzleAnchor || { x: -20, y: -120 };
  const scale = enemy.scale || arch.baseScale || 1;
  const totalAngle = (enemy.isMonster ? 0 : (enemy.angle || 0)) + (enemy.tiltAngle || 0) + (enemy.recoilPitch || 0);
  const lx = (anchor.x + (enemy.recoilOffset || 0)) * scale;
  const ly = anchor.y * scale;
  const cos = Math.cos(totalAngle);
  const sin = Math.sin(totalAngle);
  return {
    x: enemy.x + (enemy.jitterX || 0) + lx * cos - ly * sin,
    y: enemy.y + (enemy.jitterY || 0) + lx * sin + ly * cos,
    anchorX: anchor.x,
    anchorY: anchor.y,
  };
}

/**
 * Shared single source of truth for enemy muzzle world coordinates.
 * Matches exact hull slope angle, tilt spring dislocation, scale, recoil, and sprite muzzle anchor.
 * Works with enemy.y in terrain-relative coordinates (GameCanvas) OR screen Y when passed directly.
 */
export function getEnemyMuzzleWorld(enemy, muzzleIdx = 0) {
  const arch = getEnemyArchetype(enemy.archetypeId || (enemy.isMonster ? 'monster-final' : enemy.isBoss ? 'inferno-boss' : 'scout'));
  const anchors = Array.isArray(arch.muzzleAnchors) && arch.muzzleAnchors.length > 0
    ? arch.muzzleAnchors
    : [arch.muzzleAnchor || { x: -42, y: -44 }];
  const idx = Math.min(anchors.length - 1, Math.max(0, muzzleIdx));
  const anchor = anchors[idx];
  const scale = enemy.scale || arch.baseScale || 1;
  const pitch = (enemy.recoilPitch || 0) * (enemy.isMonster ? 0.35 : 1);
  const totalAngle = (enemy.isMonster ? 0 : (enemy.angle || 0)) + (enemy.tiltAngle || 0) + pitch;
  const aimAngle = enemy.turretAngle ?? (Math.PI + 0.35);
  const localAim = aimAngle - totalAngle;
  const perBarrel = Array.isArray(enemy.barrelRecoils) ? (enemy.barrelRecoils[idx] || 0) : 0;
  const recoil = perBarrel || (enemy.recoil || 0);
  const bodyRecoilX = enemy.recoilOffset || 0;

  // Apply chassis recoil kickback + per-barrel recoil opposite firing direction inside local coordinates
  const lx = (anchor.x + bodyRecoilX + (perBarrel > 0 ? perBarrel : -Math.cos(localAim) * recoil * 0.65)) * scale;
  const ly = (anchor.y - (perBarrel > 0 ? 0 : Math.sin(localAim) * recoil * 0.65)) * scale;
  const cos = Math.cos(totalAngle);
  const sin = Math.sin(totalAngle);

  return {
    x: enemy.x + (enemy.jitterX || 0) + lx * cos - ly * sin,
    y: enemy.y + (enemy.jitterY || 0) + lx * sin + ly * cos,
    anchorX: anchor.x,
    anchorY: anchor.y,
    aimAngle,
    muzzleCount: anchors.length,
  };
}

function drawMuzzleFlashBurst(ctx, x, y, angle, progress, color = '#fde047', style = 'spark', isBig = false) {
  // progress: 1.0 (fresh fire, 0ms) -> 0.0 (expired at 180ms)
  const p = Math.max(0, Math.min(1, progress));
  const scale = (isBig ? 1.45 : 1.0) * (0.55 + (1 - p) * 0.75);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = Math.min(1, p * 1.35);

  // Outer glow halo
  const haloR = (style === 'nuke' ? 34 : style === 'fire' ? 28 : 22) * scale;
  const grad = ctx.createRadialGradient(8 * scale, 0, 1, 8 * scale, 0, haloR);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.35, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(8 * scale, 0, haloR, 0, Math.PI * 2);
  ctx.fill();

  // Sharp comic star spike cone aimed straight along projectile launch angle (+X in rotated frame)
  ctx.fillStyle = color;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -5 * scale);
  ctx.lineTo(14 * scale, -12 * scale);
  ctx.lineTo(10 * scale, -4 * scale);
  ctx.lineTo(30 * scale, 0);
  ctx.lineTo(10 * scale, 4 * scale);
  ctx.lineTo(14 * scale, 12 * scale);
  ctx.lineTo(0, 5 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hot white core
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(9 * scale, 0, 10 * scale, 4.2 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle expanding muzzle smoke ring as flash cools
  if (p < 0.75) {
    const ringAlpha = (p / 0.75) * 0.55;
    ctx.strokeStyle = `rgba(241, 245, 249, ${ringAlpha})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(14 * scale, 0, 3.5 * scale, (7 + (1 - p) * 14) * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export { getEnemyWheelRadius };

// Per-tier track/chain & wheel styling matching all 5 player tankers + enemy/boss tanks
export const TANK_TRACK_STYLES = {
  'recruit-scout': {
    cropRatio: 0.78,
    treadW: 86,
    treadH: 21,
    wheelCount: 4,
    wheelRadius: 7.5,
    beltFill: '#3b493c',
    beltOuter: '#1c261d',
    innerBed: '#1f2920',
    linkFill: '#7c8b76',
    linkHighlight: '#a3b18a',
    linkW: 7.5,
    linkH: 4,
    spacing: 11.5,
    rim: '#4ade80',
    hub: '#15803d',
    spoke: '#fde047',
    glow: null,
    doublePlate: false,
    hullScaleW: 1.0,
    treadOffsetX: -3,
  },
  'forest-raider': {
    cropRatio: 0.79,
    treadW: 92,
    treadH: 23,
    wheelCount: 5,
    wheelRadius: 8,
    beltFill: '#27272a',
    beltOuter: '#09090b',
    innerBed: '#18181b',
    linkFill: '#52525b',
    linkHighlight: '#a1a1aa',
    linkW: 8.5,
    linkH: 4.4,
    spacing: 12,
    rim: '#fb923c',
    hub: '#facc15',
    spoke: '#7c2d12',
    glow: null,
    doublePlate: false,
    hullScaleW: 1.0,
    treadOffsetX: -3,
  },
  'ironclad-blaster': {
    cropRatio: 0.74,
    treadW: 96,
    treadH: 24,
    wheelCount: 5,
    wheelRadius: 8.5,
    beltFill: '#0f172a',
    beltOuter: '#020617',
    innerBed: '#0c162d',
    linkFill: '#1e3a8a',
    linkHighlight: '#22d3ee',
    linkW: 8.5,
    linkH: 4.4,
    spacing: 12,
    rim: '#38bdf8',
    hub: '#f472b6',
    spoke: '#e0f2fe',
    glow: 'rgba(34, 211, 238, 0.75)',
    doublePlate: false,
    hullScaleW: 1.0,
    treadOffsetX: -2,
  },
  'rocket-vanguard': {
    cropRatio: 0.78,
    treadW: 100,
    treadH: 25,
    wheelCount: 5,
    wheelRadius: 9,
    beltFill: '#1e293b',
    beltOuter: '#09090b',
    innerBed: '#0f172a',
    linkFill: '#475569',
    linkHighlight: '#cbd5e1',
    linkW: 10,
    linkH: 4.8,
    spacing: 13,
    rim: '#ef4444',
    hub: '#facc15',
    spoke: '#1f2937',
    glow: null,
    doublePlate: false,
    hullScaleW: 1.0,
    treadOffsetX: -3,
  },
  'supreme-juggernaut': {
    cropRatio: 0.79,
    treadW: 96,
    treadH: 25,
    wheelCount: 6,
    wheelRadius: 7.8,
    beltFill: '#1e1b4b',
    beltOuter: '#09090b',
    innerBed: '#0f172a',
    linkFill: '#64748b',
    linkHighlight: '#facc15',
    linkW: 10.5,
    linkH: 5.0,
    spacing: 13,
    rim: '#facc15',
    hub: '#a855f7',
    spoke: '#fef08a',
    glow: 'rgba(250, 204, 21, 0.55)',
    doublePlate: true,
    hullScaleW: 1.0,
    treadOffsetX: -2,
  },
};

export function getTankWheelRadius(tankId, isBoss = false, archetypeId = null) {
  if (tankId && TANK_TRACK_STYLES[tankId]) {
    return TANK_TRACK_STYLES[tankId].wheelRadius;
  }
  if (archetypeId) {
    return getEnemyWheelRadius(archetypeId, isBoss);
  }
  return isBoss ? 8.2 : 7;
}

/**
 * Draws a crisp, rounded rotating stadium track belt with seamless perimeter-wrapped
 * chain tread links (`trackOffset`) and spoked/bolted road wheels (`wheelAngle`).
 * Bottom of the track rests cleanly at local y = 0.
 */
function drawTankTracks(ctx, {
  style,
  trackOffset = 0,
  wheelAngle = 0,
  offsetX = 0,
}) {
  const {
    treadW,
    treadH,
    wheelCount,
    wheelRadius,
    beltFill,
    beltOuter,
    innerBed,
    linkFill,
    linkHighlight,
    linkW = 8.5,
    linkH = 4.4,
    spacing = 12,
    rim,
    hub,
    spoke,
    glow = null,
    doublePlate = false,
  } = style;

  const r = treadH / 2;
  const cy = -r;
  const straightLen = Math.max(20, treadW - treadH);
  const pathR = r - 1.5;
  const perimeter = 2 * straightLen + 2 * Math.PI * pathR;
  const linkCount = Math.max(12, Math.round(perimeter / spacing));
  const exactSpacing = perimeter / linkCount;

  ctx.save();
  ctx.translate(offsetX, 0);

  // Subtle dark undercarriage backing so tracks look 3D and grounded
  ctx.fillStyle = beltOuter;
  drawRoundedRect(ctx, -treadW / 2 - 2, -treadH - 1, treadW + 4, treadH + 2, r + 1);
  ctx.fill();

  // Outer belt rubber/steel housing
  ctx.fillStyle = beltFill;
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 2.8;
  drawRoundedRect(ctx, -treadW / 2, -treadH, treadW, treadH, r);
  ctx.fill();
  ctx.stroke();

  // Recessed inner wheel well
  ctx.fillStyle = innerBed;
  drawRoundedRect(
    ctx,
    -treadW / 2 + 3.5,
    -treadH + 3.5,
    treadW - 7,
    treadH - 7,
    Math.max(4, r - 3.5)
  );
  ctx.fill();

  // Optional glowing inner neon strip for Cyber Blaster / double-plate Juggernaut
  if (glow) {
    ctx.save();
    ctx.strokeStyle = glow;
    ctx.lineWidth = doublePlate ? 2.2 : 1.8;
    drawRoundedRect(
      ctx,
      -treadW / 2 + 2.2,
      -treadH + 2.2,
      treadW - 4.4,
      treadH - 4.4,
      Math.max(4, r - 2.2)
    );
    ctx.stroke();
    ctx.restore();
  }

  // Seamless perimeter-wrapped chain tread links driven by trackOffset!
  const halfL = straightLen / 2;
  const curveLen = Math.PI * pathR;
  for (let i = 0; i < linkCount; i++) {
    const s = ((i * exactSpacing + trackOffset) % perimeter + perimeter) % perimeter;
    let px = 0;
    let py = cy;
    let ang = 0;
    if (s < straightLen) {
      // Top edge moving forward (left -> right)
      px = -halfL + s;
      py = cy - pathR;
      ang = 0;
    } else if (s < straightLen + curveLen) {
      // Front right curve (top -> bottom)
      const u = (s - straightLen) / pathR;
      const theta = -Math.PI / 2 + u;
      px = halfL + Math.cos(theta) * pathR;
      py = cy + Math.sin(theta) * pathR;
      ang = u;
    } else if (s < 2 * straightLen + curveLen) {
      // Bottom edge moving backward along ground (right -> left)
      const u = s - (straightLen + curveLen);
      px = halfL - u;
      py = cy + pathR;
      ang = Math.PI;
    } else {
      // Rear left curve (bottom -> top)
      const u = (s - (2 * straightLen + curveLen)) / pathR;
      const theta = Math.PI / 2 + u;
      px = -halfL + Math.cos(theta) * pathR;
      py = cy + Math.sin(theta) * pathR;
      ang = Math.PI + u;
    }

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.fillStyle = linkFill;
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.4;
    drawRoundedRect(ctx, -linkW / 2, -linkH / 2 - 1, linkW, linkH, 1.5);
    ctx.fill();
    ctx.stroke();

    // Bright cleat highlight / cyan glow / golden double-plate rivet
    ctx.fillStyle = linkHighlight;
    if (doublePlate) {
      ctx.fillRect(-linkW / 2 + 1.5, -linkH / 2 - 0.5, linkW - 3, 2.2);
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-1, -0.5, 2, 1.8);
    } else {
      ctx.fillRect(-linkW / 2 + 1.2, -linkH / 2 - 0.4, linkW - 2.4, 1.5);
    }
    ctx.restore();
  }

  // Rotating road wheels spinning at exact matching wheelAngle
  const wSpan = Math.max(20, treadW - 22);
  const wStep = wheelCount > 1 ? wSpan / (wheelCount - 1) : 0;
  for (let i = 0; i < wheelCount; i++) {
    const wx = wheelCount > 1 ? -wSpan / 2 + i * wStep : 0;
    const wy = cy;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(wheelAngle);

    // Outer tire/rubber ring (skin-matched tire color when tireTheme override is provided!)
    ctx.fillStyle = style.tire || '#18181b';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, wheelRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Colored wheel rim (optional hazard-stripe split when rimAccent is set!)
    const rimR = Math.max(3.8, wheelRadius - 2);
    if (style.rimAccent) {
      for (let q = 0; q < 4; q++) {
        ctx.fillStyle = q % 2 === 0 ? rim : style.rimAccent;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, rimR, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(0, 0, rimR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Spokes & outer lug bolts for crisp rotation readability
    ctx.strokeStyle = spoke;
    ctx.lineWidth = 1.9;
    const spokeLen = Math.max(2.6, wheelRadius - 3.2);
    const spokeCount = doublePlate ? 5 : 4;
    for (let k = 0; k < spokeCount; k++) {
      const a = (k * Math.PI * 2) / spokeCount;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * spokeLen, Math.sin(a) * spokeLen);
      ctx.stroke();
    }

    // Bolts on rim edge
    ctx.fillStyle = style.bolt || '#09090b';
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      const br = Math.max(2.4, wheelRadius - 3.4);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * br, Math.sin(a) * br, 1.05, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glowing center hub halo (cached radial stamp — zero per-frame gradient allocations!)
    if (style.hubGlow) {
      const stamp = getGlowStamp(style.hubGlow);
      if (stamp) {
        const hr = wheelRadius * 0.78;
        ctx.drawImage(stamp, -hr, -hr, hr * 2, hr * 2);
      }
    }

    // Center hubcap
    ctx.fillStyle = hub;
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2.2, wheelRadius * 0.36), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawStar(ctx, cx, cy, outerR, innerR, points = 5, fill = '#fde047', stroke = '#0f172a') {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawCommander(ctx, tank, time, recoil = 0, facing = 1) {
  const p = tank.palette;
  const bob = Math.sin(time * 5.2) * 1.4;
  const scarfWave = Math.sin(time * 7.4) * 3.5;

  ctx.save();
  ctx.translate(-4 - recoil * 0.25, -43 + bob);

  // Flowing scarf behind commander
  ctx.save();
  ctx.fillStyle = p.scarf;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-4, 7);
  ctx.quadraticCurveTo(-18, 5 + scarfWave * 0.6, -24, 11 + scarfWave);
  ctx.quadraticCurveTo(-16, 15 + scarfWave * 0.7, -4, 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Supreme Juggernaut royal cape
  if (tank.index === 5) {
    ctx.save();
    ctx.fillStyle = '#e11d48';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-8, 12);
    ctx.quadraticCurveTo(-24, 16 + scarfWave * 0.4, -30, 26 + scarfWave * 0.6);
    ctx.lineTo(-10, 26);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Shoulders / uniform collar
  ctx.fillStyle = p.hullDark;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;
  drawRoundedRect(ctx, -10, 6, 20, 12, 5);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = p.commanderSkin;
  ctx.beginPath();
  ctx.arc(0, -1, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Determined kid-friendly eyes & grin
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(3.5, -1, 1.8, 0, Math.PI * 2);
  ctx.arc(8, -1, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(4.8, 3.2, 3.2, 0.15, Math.PI - 0.15);
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Helmet / Cap per tank design
  ctx.fillStyle = p.helmet;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.3;
  ctx.beginPath();
  ctx.arc(0, -3.5, 11.2, Math.PI * 0.98, Math.PI * 2.02);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (tank.index === 5) {
    // General peaked cap with gold crest
    drawRoundedRect(ctx, -12, -16, 25, 8, 3);
    ctx.fillStyle = '#1e1b4b';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-10, -9.5, 22, 3);
    drawStar(ctx, 2, -12, 4.2, 2, 5, '#fde047', '#0f172a');
  } else {
    // Cap brim
    ctx.beginPath();
    ctx.moveTo(4, -5);
    ctx.lineTo(14.5, -4);
    ctx.lineTo(12, -1.5);
    ctx.lineTo(4, -2);
    ctx.closePath();
    ctx.fillStyle = p.helmet;
    ctx.fill();
    ctx.stroke();
  }

  // Goggles / Visor
  ctx.fillStyle = p.visor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  if (tank.index === 2 || tank.index === 3) {
    // Tactical headset / visor
    drawRoundedRect(ctx, -5, -10.5, 16, 6, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(-6, -1, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    // Bright arcade goggles
    ctx.beginPath();
    ctx.arc(-1, -7.5, 4.2, 0, Math.PI * 2);
    ctx.arc(6.5, -7.5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(-2.2, -8.8, 1.3, 0, Math.PI * 2);
    ctx.arc(5.3, -8.8, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  void facing;
}

/**
 * Draws any of the 5 stylized upgradeable player tanks.
 * Origin (0, 0) is the center of the bottom tread contact line!
 */
export function drawPlayerTank(ctx, options = {}) {
  const {
    tankId = 'recruit-scout',
    x = 0,
    y = 0,
    angle = 0,
    wheelPhase = 0,
    trackOffset = 0,
    wheelAngle = null,
    animatedTracks = false,
    turretAngle = -0.22,
    recoil = 0,
    time = 0,
    scale = 1,
    idleBounce = 0,
    hitFlash = 0,
    shieldGlow = 0,
    facing = 1,
    upgradeLevel = 1,
    hpRatio = 1,
  } = options;

  const tank = TANKS.find((t) => t.id === tankId) || TANKS[0];
  const p = tank.palette;
  const trackStyle = TANK_TRACK_STYLES[tank.id] || TANK_TRACK_STYLES['recruit-scout'];
  const effectiveWheelAngle = wheelAngle !== null ? wheelAngle : wheelPhase;
  const suspensionBounce = animatedTracks ? Math.sin(trackOffset * 0.25) * 1.2 : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale * facing, scale);

  // Soft ground shadow directly under treads
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 48 + tank.index * 2.5, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Draw crisp transparent custom PNG sprite if present for this tank (e.g. tank1.png)
  const sprite = getCustomSprite(tank);
  if (sprite) {
    const ratio = sprite.naturalWidth / Math.max(1, sprite.naturalHeight);
    const fullH = 82;
    const drawW = fullH * ratio;
    const totalBounce = idleBounce + suspensionBounce;
    // Sample pre-filtered step-down mipmap matched to actual device pixels for razor-sharp outlines on mobile!
    const xform = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
    const pxScale = xform ? Math.hypot(xform.a, xform.b) || 1 : 1;
    const sharpSprite = getSharpPlayerMipmap(sprite, drawW * pxScale);
    const srcW = sharpSprite.naturalWidth || sharpSprite.width;
    const srcH = sharpSprite.naturalHeight || sharpSprite.height;
    ctx.save();
    if (animatedTracks) {
      // Crop just above static painted wheels so live velocity-synced tracks seat seamlessly underneath!
      const cropY = srcH * trackStyle.cropRatio;
      const hullDrawH = fullH * trackStyle.cropRatio;
      const hullBottomY = -trackStyle.treadH + 7 - totalBounce;

      // Subtle far-side fender bridge shadow joining hull skirt to track housing
      ctx.fillStyle = '#09090b';
      drawRoundedRect(
        ctx,
        trackStyle.treadOffsetX - trackStyle.treadW / 2 + 2,
        hullBottomY - 5,
        trackStyle.treadW - 4,
        10,
        4
      );
      ctx.fill();

      // Rotating chain & spoked wheels locked to the terrain slope line (y = 0)
      // Drawn first so the tank's armored side fenders drape naturally over the top edge!
      drawTankTracks(ctx, {
        style: trackStyle,
        trackOffset,
        wheelAngle: effectiveWheelAngle,
        offsetX: trackStyle.treadOffsetX,
      });

      // Hull & Commander (bounces with heavy suspension above the grounded rotating tracks!)
      ctx.save();
      ctx.translate(-recoil * 0.45, 0);
      ctx.drawImage(
        sharpSprite,
        0,
        0,
        srcW,
        cropY,
        -drawW / 2,
        hullBottomY - hullDrawH,
        drawW,
        hullDrawH
      );
      ctx.restore();

      // Shield glow overlay
      if (shieldGlow > 0) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${Math.min(0.85, shieldGlow)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, -fullH * 0.48 - totalBounce * 0.4, drawW * 0.56, fullH * 0.54, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Subtle dark battle scuff marks when HP < 70%
      if (hpRatio < 0.7) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.beginPath();
        ctx.ellipse(-drawW * 0.14, -fullH * 0.52 - totalBounce * 0.4, 9, 4.5, -0.25, 0, Math.PI * 2);
        ctx.ellipse(drawW * 0.1, -fullH * 0.34 - totalBounce * 0.4, 11, 5, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Offscreen source-atop silhouette hit flash (never a square or oval wash!)
      if (hitFlash > 0) {
        const maskW = Math.ceil(drawW + 16);
        const maskH = Math.ceil(hullDrawH + 28);
        const qFlash = Math.ceil(Math.min(1, hitFlash) * 3);
        const tinted = renderSilhouetteTintMask(
          `player:${tank.id}:spr`,
          maskW,
          maskH,
          `pf|${qFlash}|${srcW}|${sprite.src}`,
          (tctx, ox, oy) => {
            tctx.drawImage(sharpSprite, 0, 0, srcW, cropY, ox - drawW / 2, oy - hullDrawH, drawW, hullDrawH);
          },
          '#ffffff',
          1.0
        );
        if (tinted) {
          ctx.save();
          ctx.translate(-recoil * 0.45, hullBottomY);
          ctx.globalAlpha = Math.min(0.88, hitFlash * 0.88);
          ctx.drawImage(tinted, -maskW / 2, -maskH + 18);
          ctx.restore();
        }
      }
    } else {
      ctx.translate(-recoil * 0.45, -idleBounce);
      ctx.drawImage(sharpSprite, -drawW / 2, -fullH + 6, drawW, fullH);

      // Shield glow overlay
      if (shieldGlow > 0) {
        ctx.strokeStyle = `rgba(56, 189, 248, ${Math.min(0.85, shieldGlow)})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, -fullH * 0.46, drawW * 0.56, fullH * 0.54, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Subtle dark battle scuff marks when HP < 70%
      if (hpRatio < 0.7) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.beginPath();
        ctx.ellipse(-drawW * 0.14, -fullH * 0.52, 9, 4.5, -0.25, 0, Math.PI * 2);
        ctx.ellipse(drawW * 0.1, -fullH * 0.34, 11, 5, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Offscreen source-atop silhouette hit flash
      if (hitFlash > 0) {
        const maskW = Math.ceil(drawW + 16);
        const maskH = Math.ceil(fullH + 28);
        const qFlash = Math.ceil(Math.min(1, hitFlash) * 3);
        const tinted = renderSilhouetteTintMask(
          `player:${tank.id}:full`,
          maskW,
          maskH,
          `pfull|${qFlash}|${sprite.src}`,
          (tctx, ox, oy) => {
            tctx.drawImage(sprite, ox - drawW / 2, oy - fullH + 6, drawW, fullH);
          },
          '#ffffff',
          1.0
        );
        if (tinted) {
          ctx.save();
          ctx.translate(-recoil * 0.45, -idleBounce);
          ctx.globalAlpha = Math.min(0.88, hitFlash * 0.88);
          ctx.drawImage(tinted, -maskW / 2, -maskH + 18);
          ctx.restore();
        }
      }
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  const wheelCount = tank.index >= 5 ? 6 : 5;
  const treadW = 86 + (tank.index - 1) * 4;
  const treadH = 24;
  const treadY = -treadH;

  // Hull bob offset (keeps treads firmly on the slope!)
  const hullY = treadY - idleBounce;

  // Rear antennae for higher tier tanks
  if (tank.index >= 3) {
    const sway = Math.sin(time * 8) * 3;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-28, hullY - 22);
    ctx.quadraticCurveTo(-34, hullY - 42, -37 + sway, hullY - 58);
    ctx.stroke();
    ctx.fillStyle = tank.index === 5 ? '#22d3ee' : p.accent;
    ctx.beginPath();
    ctx.arc(-37 + sway, hullY - 58, 3.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Draw Barrel + Recoil (behind turret dome cap)
  ctx.save();
  ctx.translate(2, hullY - 22);
  ctx.rotate(turretAngle - angle); // Keep world aiming angle intuitive
  const barrelLen = 40 + tank.index * 3.5;
  const barrelH = 10 + (tank.index >= 3 ? 2.5 : 0);
  const bx = 6 - recoil;

  // Cannon shadow outline + fill
  ctx.fillStyle = p.barrel;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, bx, -barrelH / 2, barrelLen, barrelH, 4);
  ctx.fill();
  ctx.stroke();

  // Barrel top metallic highlight
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(bx + 3, -barrelH / 2 + 1.8, barrelLen - 8, 2.6);

  // Tank-specific barrel flair
  if (tank.index === 5) {
    // Glowing plasma core rings
    ctx.fillStyle = '#22d3ee';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, bx + 12, -barrelH / 2 - 2.5, 9, barrelH + 5, 3);
    ctx.fill();
    ctx.stroke();
    drawRoundedRect(ctx, bx + 26, -barrelH / 2 - 2.5, 8, barrelH + 5, 3);
    ctx.fill();
    ctx.stroke();
  } else if (tank.index === 4) {
    // Twin rocket vent barrel stripes
    ctx.fillStyle = p.accent;
    ctx.fillRect(bx + 14, -barrelH / 2 + 1, 6, barrelH - 2);
  }

  // Muzzle brake
  ctx.fillStyle = p.accent;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.8;
  drawRoundedRect(ctx, bx + barrelLen - 4, -barrelH / 2 - 3.5, 13, barrelH + 7, 4);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Commander sitting on top of the turret hatch
  ctx.save();
  ctx.translate(0, hullY + 2);
  drawCommander(ctx, tank, time, recoil, facing);
  ctx.restore();

  // Turret Dome
  ctx.save();
  ctx.translate(0, hullY - 12);
  ctx.fillStyle = p.turret;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (tank.index === 4) {
    // Sleek angled rocket turret
    ctx.moveTo(-27, 4);
    ctx.lineTo(-19, -20);
    ctx.lineTo(14, -20);
    ctx.lineTo(29, 4);
    ctx.closePath();
  } else if (tank.index === 5) {
    // Royal angular juggernaut turret
    ctx.moveTo(-30, 5);
    ctx.lineTo(-22, -22);
    ctx.lineTo(18, -22);
    ctx.lineTo(32, -4);
    ctx.lineTo(28, 5);
    ctx.closePath();
  } else {
    ctx.moveTo(-25, 4);
    ctx.bezierCurveTo(-24, -24, 24, -24, 27, 4);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();

  // Turret glossy highlight
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(-2, -12, 13, 4.2, -0.1, 0, Math.PI * 2);
  ctx.fill();

  // Side Rocket Pod on Rocket Vanguard
  if (tank.index === 4) {
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    drawRoundedRect(ctx, -29, -18, 17, 15, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(-20.5, -13, 2.3, 0, Math.PI * 2);
    ctx.arc(-20.5, -8, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Main Hull Body
  const hullGrad = ctx.createLinearGradient(0, hullY - 14, 0, hullY + 10);
  hullGrad.addColorStop(0, p.hullTop);
  hullGrad.addColorStop(0.55, p.hullMain);
  hullGrad.addColorStop(1, p.hullDark);

  ctx.save();
  ctx.fillStyle = hullGrad;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-treadW / 2 + 2, hullY + 4);
  ctx.lineTo(-treadW / 2 + 10, hullY - 14);
  ctx.lineTo(treadW / 2 - 14, hullY - 14);
  ctx.lineTo(treadW / 2 - 1, hullY - 2);
  ctx.lineTo(treadW / 2 - 4, hullY + 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Camo / armor trim per tank
  if (tank.index === 2) {
    // Camo stripes on Forest Raider
    ctx.fillStyle = '#365314';
    ctx.beginPath();
    ctx.ellipse(-16, hullY - 6, 11, 5, 0.35, 0, Math.PI * 2);
    ctx.ellipse(16, hullY - 7, 10, 4.5, -0.3, 0, Math.PI * 2);
    ctx.fill();
  } else if (tank.index === 3) {
    // Riveted steel plates
    ctx.fillStyle = '#bae6fd';
    [-26, -14, 14, 26].forEach((rx) => {
      ctx.beginPath();
      ctx.arc(rx, hullY - 8, 2, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (tank.index === 5) {
    // Golden armor chevron
    ctx.fillStyle = '#22d3ee';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(22, hullY - 11);
    ctx.lineTo(35, hullY - 4);
    ctx.lineTo(25, hullY + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Top hull highlight strip
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  drawRoundedRect(ctx, -treadW / 2 + 16, hullY - 11, treadW - 38, 4.5, 2.5);
  ctx.fill();

  // Center star emblem + upgrade pips
  drawStar(ctx, 0, hullY - 4, 7.5, 3.6, 5, p.accent, '#0f172a');
  if (upgradeLevel > 1) {
    for (let i = 0; i < upgradeLevel - 1; i++) {
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-20 + i * 7, hullY - 4, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();

  // Exhaust pipe puff stub
  ctx.save();
  ctx.fillStyle = '#475569';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2.4;
  drawRoundedRect(ctx, -treadW / 2 - 4, hullY - 11, 10, 9, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Treads housing (always stays planted nicely on terrain)
  ctx.save();
  ctx.fillStyle = p.tread;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3.2;
  drawRoundedRect(ctx, -treadW / 2, treadY, treadW, treadH, treadH / 2);
  ctx.fill();
  ctx.stroke();

  // Moving tread teeth indicator
  ctx.save();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2.6;
  ctx.setLineDash([6, 8]);
  ctx.lineDashOffset = -wheelPhase * 10;
  drawRoundedRect(ctx, -treadW / 2 + 2.5, treadY + 2.5, treadW - 5, treadH - 5, (treadH - 5) / 2);
  ctx.stroke();
  ctx.restore();

  // Rotating Wheels
  const spacing = (treadW - 24) / (wheelCount - 1);
  for (let i = 0; i < wheelCount; i++) {
    const wx = -treadW / 2 + 12 + i * spacing;
    const wy = treadY + treadH / 2;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(wheelPhase);
    ctx.fillStyle = p.wheel;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.arc(0, 0, 7.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Hub spokes for crisp rotation readability
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4.8, 0);
    ctx.lineTo(4.8, 0);
    ctx.moveTo(0, -4.8);
    ctx.lineTo(0, 4.8);
    ctx.stroke();
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Shield aura (for armored tanks or active shield glimmer)
  if (shieldGlow > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${Math.min(0.85, shieldGlow)})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, -28, 56 + tank.index * 3, 44, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Battle scuff marks on damaged hull (< 70% HP)
  if (hpRatio < 0.7) {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
    ctx.beginPath();
    ctx.ellipse(-14, hullY - 7, 9, 4, -0.25, 0, Math.PI * 2);
    ctx.ellipse(16, hullY - 5, 8, 3.8, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-20, hullY - 9);
    ctx.lineTo(-8, hullY - 4);
    ctx.stroke();
    ctx.restore();
  }

  // Offscreen source-atop silhouette hit flash overlay (no flat rectangle!)
  if (hitFlash > 0) {
    const maskW = treadW + 30;
    const maskH = 90;
    const qFlash = Math.ceil(Math.min(1, hitFlash) * 3);
    const tinted = renderSilhouetteTintMask(
      `player:${tank.id}:proc`,
      maskW,
      maskH,
      `pp|${qFlash}|${treadW}`,
      (tctx, ox, oy) => {
        tctx.translate(ox, oy);
        tctx.fillStyle = '#000000';
        drawRoundedRect(tctx, -treadW / 2, treadY, treadW, treadH, treadH / 2);
        tctx.fill();
        tctx.beginPath();
        tctx.moveTo(-treadW / 2 + 2, hullY + 4);
        tctx.lineTo(-treadW / 2 + 10, hullY - 14);
        tctx.lineTo(treadW / 2 - 14, hullY - 14);
        tctx.lineTo(treadW / 2 - 1, hullY - 2);
        tctx.lineTo(treadW / 2 - 4, hullY + 4);
        tctx.closePath();
        tctx.fill();
        tctx.beginPath();
        tctx.arc(0, hullY - 18, 24, Math.PI, 0);
        tctx.closePath();
        tctx.fill();
      },
      '#ffffff',
      1.0
    );
    if (tinted) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.88, hitFlash * 0.88);
      ctx.drawImage(tinted, -maskW / 2, -maskH + 18);
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Draws any of the 10 enemy archetypes (regular, mini-boss, elite, or Stage 6 stationary triple-cannon Monster Fortress)
 * facing left toward the player. Uses an offscreen `source-atop` silhouette tint cache for crisp Hit/Freeze/Burn/Poison
 * tints, 3-layer spring-dislocated physics (Tracks/Chassis, Hull compression & pitch, lagging Turret/Barrel),
 * frost crust overlay, anchored layered flame plumes, and 180ms muzzle flash synced directly to the launch angle.
 */
export function drawEnemyTank(ctx, options = {}) {
  const {
    enemyId = null,
    archetypeId = null,
    x = 0,
    y = 0,
    angle = 0,
    vx = 0,
    wheelPhase = 0,
    trackOffset = 0,
    wheelAngle = null,
    turretAngle = Math.PI + 0.35,
    turretLagAngle = 0, // Independent 0.35x spring lag behind hull pitch
    hullYOffset = 0,    // Vertical suspension compression/rebound
    recoil = 0,
    recoilOffset = 0,   // Whole-body backward kickback on fire (8px mini, 14px boss)
    recoilPitch = 0,    // Slight upward nose pitch (+0.06 rad) on fire
    time = 0,
    isBoss = false,
    isMonster = false,
    isElite = false,
    isFrozen = false,
    freezeTimer = 0,
    freezeMax = 2.0,
    isBurning = false,
    isPoisoned = false,
    bossStyle = null,
    variant = 0,
    hitFlash = 0,
    hitFlashColor = '#ffffff',
    statusTint = null,
    tiltAngle = 0,
    jitterX = 0,
    jitterY = 0,
    charging = 0, // 0..1 warning charge glow!
    muzzleFlashTimer = 0,
    muzzleFlashAngle = null,
    muzzleFlashes = null, // optional per-cannon flash array for multi-barrel bosses
    barrelRecoils = null, // optional per-barrel kickback [0..3] (10px) for Final Mega-Boss
    podFlashes = null,    // optional sequential rocket-pod launch flash queue
    rollerPhase = 0,      // continuous spinning iron roller drum phase (even while idling!)
    fireAnimTimer = 0,
    scale = null,
    hpRatio = 1,
    showOverheadHp = null,
  } = options;

  const resolvedId =
    archetypeId || (isMonster ? 'monster-final' : isBoss ? 'inferno-boss' : ['scout', 'venom', 'crusher'][variant % 3]);
  const arch = getEnemyArchetype(resolvedId);
  const effIsMonster = isMonster || Boolean(arch.stationary);
  const effIsBoss = isBoss || arch.role === 'miniboss' || effIsMonster;
  const effTrackOffset = effIsMonster ? 0 : trackOffset;
  const effWheelAngle = effIsMonster ? 0 : (wheelAngle !== null ? wheelAngle : wheelPhase);
  const effScale = scale !== null ? scale : (arch.baseScale || 1) * (isElite ? 1.1 : 1.0);
  const chassisAngle = effIsMonster ? 0 : angle; // Layer 1: tracks/chassis stay grounded on slope!
  const hullTilt = tiltAngle + (effIsMonster ? recoilPitch * 0.35 : recoilPitch); // Layer 2: hull pitches independently!
  const totalRot = chassisAngle + hullTilt;

  // Heavy chassis suspension bounce smoothly blended between moving roll & idle engine hum (zero jump at vx = 0!)
  const moveBlend = Math.min(1, Math.abs(vx) / 28);
  const suspBounce = effIsMonster
    ? Math.sin(time * 24) * 0.5
    : Math.sin(effWheelAngle * 2) * 2.4 * moveBlend +
      Math.sin(time * 24 + (effIsBoss ? 0 : variant * 2.1)) * 0.55 * (1 - moveBlend);
  const movePitchRock = (!effIsMonster && moveBlend > 0.05)
    ? Math.sin(effWheelAngle * 1.3) * 0.018 * moveBlend
    : 0;

  // Subtle squash/kickback firing animation synced with recoil & muzzleFlashTimer
  const fireDurSec = Math.max(0.1, (arch.fireAnim?.durationMs || 180) / 1000);
  const fireAnimProg = fireAnimTimer > 0 ? Math.min(1, fireAnimTimer / fireDurSec) : 0;
  const animScaleX = 1 - (1 - (arch.fireAnim?.squashX || 0.92)) * fireAnimProg;
  const animScaleY = 1 + ((arch.fireAnim?.squashY || 1.06) - 1) * fireAnimProg;
  const animKickRad = (arch.fireAnim?.kickAngleRad || -0.08) * fireAnimProg;

  const p = effIsMonster
    ? arch.palette
    : effIsBoss && bossStyle?.palette
    ? bossStyle.palette
    : arch.palette;

  const flashAngleWorld = muzzleFlashAngle !== null ? muzzleFlashAngle : turretAngle;
  const flashAngleLocal = flashAngleWorld - totalRot;
  const flashProg = muzzleFlashTimer > 0 ? Math.min(1, muzzleFlashTimer / MUZZLE_FLASH_SEC) : 0;
  const anchors = Array.isArray(arch.muzzleAnchors) && arch.muzzleAnchors.length > 0
    ? arch.muzzleAnchors
    : [arch.muzzleAnchor || { x: -42, y: -44 }];

  const enemySprite = getCachedSprite(arch.sprite);

  // Determine active silhouette tint (quantized buckets keep cache hit rate ultra-high!)
  const frozenFlag = isFrozen || statusTint === '#38bdf8';
  const burnFlag = isBurning || statusTint === '#f97316';
  const poisonFlag = isPoisoned || statusTint === '#84cc16';
  const activeFlashBucket = hitFlash > 0.08 ? Math.ceil(Math.min(1, hitFlash) * 3) : 0; // 0, 1, 2, 3
  const statusTag = frozenFlag ? 'F' : poisonFlag ? 'P' : burnFlag ? 'B' : 'N';
  const tintColor = activeFlashBucket > 0
    ? (hitFlashColor || '#ffffff')
    : frozenFlag
    ? '#38bdf8'
    : poisonFlag
    ? '#84cc16'
    : burnFlag
    ? '#f97316'
    : null;
  const tintAlpha = activeFlashBucket > 0
    ? 0.48 + activeFlashBucket * 0.14
    : frozenFlag
    ? 0.48
    : poisonFlag
    ? 0.4
    : burnFlag
    ? 0.36
    : 0;
  const cacheKey = enemyId || `${arch.id}:${isElite ? 'E' : 'N'}`;

  const rig = getVehicleRig(resolvedId, effIsBoss);
  const tt = rig.tireTheme || null;
  const baseTrackStyle = arch.trackStyle || {
    treadW: effIsBoss ? 94 : 78,
    treadH: 22,
    wheelCount: effIsBoss ? 6 : 4,
    wheelRadius: effIsBoss ? 8.2 : 7,
    beltFill: '#18181b',
    beltOuter: '#09090b',
    innerBed: '#09090b',
    linkFill: '#3f3f46',
    linkHighlight: '#71717a',
    linkW: effIsBoss ? 9 : 7.5,
    linkH: effIsBoss ? 4.6 : 4,
    spacing: effIsBoss ? 12.5 : 11.5,
    rim: effIsBoss ? '#ef4444' : '#9ca3af',
    hub: effIsBoss ? (p.accent || '#fde047') : '#dc2626',
    spoke: '#18181b',
    doublePlate: effIsMonster,
  };
  const trackStyle = tt
    ? {
        ...baseTrackStyle,
        tire: tt.tire,
        rim: tt.rim,
        rimAccent: tt.rimAccent || null,
        spoke: tt.spoke,
        bolt: tt.bolt,
        hub: tt.hub,
        hubGlow: tt.hubGlow || null,
        linkHighlight: tt.tread || baseTrackStyle.linkHighlight,
      }
    : baseTrackStyle;
  const treadW = trackStyle.treadW || (effIsBoss ? 94 : 78);
  const treadH = trackStyle.treadH || 22;
  const hullY = -treadH - suspBounce + hullYOffset;
  // Layer 3: turret & barrel lag behind hull rotation by 0.35x before snapping back!
  const effectiveTurretLocal = turretAngle - totalRot - hullTilt * 0.35 + turretLagAngle;

  // Helper to draw procedural hull / turret / barrel / crest cleanly (used for both live draw AND silhouette tint mask!)
  const drawProceduralUpperBody = (c, useFlatMask = false) => {
    if (effIsMonster) {
      // Triple-cannon stationary Monster Fortress — each barrel ends precisely at its muzzleAnchor!
      anchors.forEach((an, cIdx) => {
        const cLen = cIdx === 1 ? 62 : 52;
        const cH = cIdx === 1 ? 16 : 12;
        const cAim = flashAngleLocal - hullTilt * 0.35 + turretLagAngle;
        const tipX = an.x - Math.cos(cAim) * recoil * 0.65;
        const tipY = an.y - Math.sin(cAim) * recoil * 0.65;
        c.save();
        c.translate(tipX, tipY);
        c.rotate(cAim);
        c.fillStyle = cIdx === 1 ? '#1e293b' : '#334155';
        c.strokeStyle = '#09090b';
        c.lineWidth = 3;
        drawRoundedRect(c, -cLen, -cH / 2, cLen, cH, 4);
        c.fill();
        if (!useFlatMask) c.stroke();
        c.fillStyle = p.accent;
        drawRoundedRect(c, -12, -cH / 2 - 3, 12, cH + 6, 3);
        c.fill();
        if (!useFlatMask) c.stroke();
        if (!useFlatMask && charging > 0.05) {
          const pulseR = 7 + charging * 13 + Math.sin(time * 40 + cIdx) * 2.5;
          const grad = c.createRadialGradient(2, 0, 1, 2, 0, pulseR);
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.45, '#fde047');
          grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
          c.fillStyle = grad;
          c.beginPath();
          c.arc(2, 0, pulseR, 0, Math.PI * 2);
          c.fill();
        }
        c.restore();
      });

      const towerGrad = c.createLinearGradient(0, -142, 0, -10);
      towerGrad.addColorStop(0, '#7f1d1d');
      towerGrad.addColorStop(0.5, '#450a0a');
      towerGrad.addColorStop(1, '#09090b');
      c.fillStyle = towerGrad;
      c.strokeStyle = '#09090b';
      c.lineWidth = 3.6;
      c.beginPath();
      c.moveTo(-58, -10);
      c.lineTo(-48, -124);
      c.lineTo(-28, -142);
      c.lineTo(36, -142);
      c.lineTo(54, -110);
      c.lineTo(60, -10);
      c.closePath();
      c.fill();
      if (!useFlatMask) c.stroke();

      if (!useFlatMask) {
        c.fillStyle = charging > 0 ? '#fde047' : '#ef4444';
        drawRoundedRect(c, -38, -104, 34, 12, 4);
        c.fill();
        c.stroke();
        c.fillStyle = '#facc15';
        for (let hx = -36; hx <= 30; hx += 18) {
          c.fillRect(hx, -28, 10, 10);
        }
      }

      c.fillStyle = '#facc15';
      c.beginPath();
      c.moveTo(-24, -142);
      c.lineTo(-28, -162);
      c.lineTo(-10, -150);
      c.lineTo(4, -170);
      c.lineTo(18, -150);
      c.lineTo(34, -162);
      c.lineTo(30, -142);
      c.closePath();
      c.fill();
      if (!useFlatMask) c.stroke();
      return;
    }

    // Layer 3: Barrel & Turret (lagging independently behind hull pitch!)
    c.save();
    c.translate(0, hullY - 12);
    c.rotate(-hullTilt * 0.35 + turretLagAngle);

    const an0 = anchors[0];
    const barrelLen = effIsBoss ? 48 : arch.id === 'crusher' ? 44 : 36;
    const barrelH = effIsBoss ? 14 : arch.id === 'crusher' ? 12.5 : 9.5;
    const tipX = an0.x - Math.cos(effectiveTurretLocal) * recoil * 0.65;
    const tipY = an0.y - (hullY - 12) - Math.sin(effectiveTurretLocal) * recoil * 0.65;
    c.save();
    c.translate(tipX, tipY);
    c.rotate(effectiveTurretLocal);
    c.fillStyle = '#334155';
    c.strokeStyle = '#0f172a';
    c.lineWidth = 3;
    drawRoundedRect(c, -barrelLen, -barrelH / 2, barrelLen, barrelH, 4);
    c.fill();
    if (!useFlatMask) c.stroke();
    if (arch.id === 'stealth' || arch.id === 'cyber-boss') {
      drawRoundedRect(c, -barrelLen + 2, barrelH * 0.25, barrelLen - 8, 5, 2.5);
      c.fillStyle = p.accent;
      c.fill();
      if (!useFlatMask) c.stroke();
    }
    if (!useFlatMask && charging > 0.05) {
      const pulseR = 6 + charging * 14 + Math.sin(time * 40) * 2.5;
      const grad = c.createRadialGradient(2, 0, 1, 2, 0, pulseR);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, arch.muzzleFlashColor || '#fde047');
      grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      c.fillStyle = grad;
      c.beginPath();
      c.arc(2, 0, pulseR, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = p.accent;
    drawRoundedRect(c, -11, -barrelH / 2 - 3, 11, barrelH + 6, 3);
    c.fill();
    if (!useFlatMask) c.stroke();
    c.restore();

    // Turret dome
    c.fillStyle = p.turret;
    c.strokeStyle = '#0f172a';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-24, 4);
    c.lineTo(-18, -19);
    c.lineTo(20, -19);
    c.lineTo(27, 4);
    c.closePath();
    c.fill();
    if (!useFlatMask) c.stroke();

    if (!useFlatMask) {
      c.fillStyle = charging > 0 ? '#fde047' : p.accent || '#ef4444';
      drawRoundedRect(c, -15, -12, 16, 5.5, 2.5);
      c.fill();
      c.stroke();
    }

    // Archetype crest
    const crest = bossStyle?.crest || arch.crest || 'crown';
    if (effIsBoss || crest === 'spikes' || crest === 'horns' || crest === 'radar' || crest === 'vents') {
      c.fillStyle = p.accent;
      c.strokeStyle = '#0f172a';
      c.lineWidth = 2.2;
      if (crest === 'spikes') {
        c.beginPath();
        c.moveTo(-12, -19); c.lineTo(-8, -32); c.lineTo(-1, -19);
        c.lineTo(3, -35); c.lineTo(9, -19); c.lineTo(15, -30);
        c.lineTo(18, -19); c.closePath();
        c.fill();
        if (!useFlatMask) c.stroke();
      } else if (crest === 'radar') {
        c.strokeStyle = p.accent;
        c.lineWidth = 3;
        c.beginPath(); c.moveTo(4, -19); c.lineTo(4, -31); c.stroke();
        c.fillStyle = '#cbd5e1';
        c.strokeStyle = '#0f172a';
        c.lineWidth = 2;
        c.beginPath(); c.arc(4, -33, 8.5, -2.5, -0.4); c.fill();
        if (!useFlatMask) c.stroke();
        if (!useFlatMask) {
          c.fillStyle = arch.id === 'volt' ? '#fde047' : '#ef4444';
          c.beginPath(); c.arc(4, -39, 3, 0, Math.PI * 2); c.fill();
        }
      } else if (crest === 'horns') {
        c.beginPath();
        c.moveTo(-13, -19); c.quadraticCurveTo(-22, -32, -11, -35); c.lineTo(-8, -21); c.closePath();
        c.fill(); if (!useFlatMask) c.stroke();
        c.beginPath();
        c.moveTo(15, -19); c.quadraticCurveTo(24, -32, 13, -35); c.lineTo(10, -21); c.closePath();
        c.fill(); if (!useFlatMask) c.stroke();
      } else if (crest === 'vents') {
        c.fillStyle = '#a3e635';
        drawRoundedRect(c, -6, -27, 8, 8, 2); c.fill(); if (!useFlatMask) c.stroke();
        drawRoundedRect(c, 5, -29, 8, 10, 2); c.fill(); if (!useFlatMask) c.stroke();
      } else {
        c.fillStyle = p.accent;
        c.beginPath();
        c.moveTo(-10, -19); c.lineTo(-12, -31); c.lineTo(-3, -24);
        c.lineTo(2, -34); c.lineTo(7, -24); c.lineTo(16, -31);
        c.lineTo(14, -19); c.closePath();
        c.fill(); if (!useFlatMask) c.stroke();
      }
    }
    c.restore();

    // Hull body
    const hullGrad = c.createLinearGradient(0, hullY - 14, 0, hullY + 8);
    hullGrad.addColorStop(0, p.top);
    hullGrad.addColorStop(0.55, p.main);
    hullGrad.addColorStop(1, p.dark);
    c.fillStyle = hullGrad;
    c.strokeStyle = isElite ? '#facc15' : '#0f172a';
    c.lineWidth = isElite ? 3.5 : 3;
    c.beginPath();
    c.moveTo(-treadW / 2 + 2, hullY + 3);
    c.lineTo(-treadW / 2 + 12, hullY - 13);
    c.lineTo(treadW / 2 - 10, hullY - 13);
    c.lineTo(treadW / 2 - 1, hullY + 3);
    c.closePath();
    c.fill();
    if (!useFlatMask) c.stroke();

    if (!useFlatMask && (effIsBoss || isElite)) {
      c.save();
      c.fillStyle = '#facc15';
      for (let i = -24; i <= 20; i += 14) {
        c.beginPath();
        c.moveTo(i, hullY - 11);
        c.lineTo(i + 7, hullY - 11);
        c.lineTo(i + 2, hullY - 2);
        c.lineTo(i - 5, hullY - 2);
        c.closePath();
        c.fill();
      }
      c.restore();
    }
  };

  ctx.save();
  // Base chassis coordinate frame: grounded cleanly on terrain slope! (Layer 1)
  ctx.translate(x + jitterX, y + jitterY);
  ctx.rotate(chassisAngle);
  ctx.scale(effScale, effScale);

  // Fortified stationary bunker base under the Final Monster Fortress
  if (effIsMonster) {
    ctx.fillStyle = '#27272a';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, -74, -10, 148, 20, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    for (let sx = -58; sx <= 48; sx += 22) {
      ctx.fillRect(sx, -6, 12, 10);
    }
  }

  // Soft grounded dark contact shadow only (zero magenta/purple under-tank glow rings!)
  const isMega = Boolean(arch.isMegaBoss);
  const shadowRx = effIsMonster || isMega ? 84 : effIsBoss ? 56 : 46;
  ctx.fillStyle = isMega ? 'rgba(0, 0, 0, 0.38)' : 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 2, shadowRx, effIsMonster || isMega ? 11 : 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 2, shadowRx * 0.72, effIsMonster || isMega ? 6 : 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // LAYER 1: Tracks/Chassis firmly grounded on the terrain slope (skip for full-body custom sprite bosses!)
  if (!effIsMonster && !arch.hideGenericTracks) {
    drawTankTracks(ctx, {
      style: trackStyle,
      trackOffset: effTrackOffset,
      wheelAngle: effWheelAngle,
      offsetX: 0,
    });
    // Silhouette tint mask on treads too when hit / statused!
    if (tintColor) {
      const treadMaskW = treadW + 20;
      const treadMaskH = treadH + 26;
      const treadMask = renderSilhouetteTintMask(
        `${cacheKey}:treads`,
        treadMaskW,
        treadMaskH,
        `t|${statusTag}|${activeFlashBucket}|${tintColor}`,
        (tctx, ox, oy) => {
          tctx.translate(ox, oy);
          tctx.fillStyle = '#000000';
          drawRoundedRect(tctx, -treadW / 2, -treadH, treadW, treadH, treadH / 2);
          tctx.fill();
        },
        tintColor,
        tintAlpha * 0.72
      );
      if (treadMask) {
        ctx.drawImage(treadMask, -treadMaskW / 2, -treadMaskH + 18);
      }
    }
  }

  // LAYER 2: Hull pitches & kicks back independently with brief suspension compression + firing squash + natural drive rocking!
  ctx.save();
  ctx.rotate(hullTilt + movePitchRock + (effIsMonster ? animKickRad * 0.35 : animKickRad * 0.5));
  ctx.translate(0, effIsMonster ? hullYOffset * 0.45 : 0);

  if (enemySprite) {
    const natW = enemySprite.naturalWidth || 640;
    const natH = Math.max(1, enemySprite.naturalHeight || 640);
    const ratio = natW / natH;
    const fullH = arch.drawHeight || (effIsMonster ? 170 : effIsBoss ? 112 : 78);
    const drawW = fullH * ratio;
    const isCropped = !effIsMonster && !arch.hideGenericTracks && (arch.cropRatio || 0.78) < 0.99;
    const cropR = isCropped ? (arch.cropRatio || 0.78) : 1.0;
    const spriteWheelSpec = !isCropped ? BOSS_SPRITE_WHEELS[arch.id] : null;
    const effGroundPadPx = spriteWheelSpec
      ? ((natH - spriteWheelSpec.groundY) * fullH) / natH
      : (arch.groundPadPx != null ? arch.groundPadPx : 6);
    const hullDrawH = fullH * cropR;
    const drawOriginY = isCropped
      ? (-treadH + 7 - suspBounce + hullYOffset)
      : (effGroundPadPx - suspBounce + hullYOffset * 0.4);
    const recoilShift = recoilOffset + recoil * (effIsMonster ? 0.2 : 0.28);

    // Sample pre-filtered step-down mipmap so all 26 boss sprites stay razor-sharp on mobile too!
    const xform = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
    const pxScale = xform ? Math.hypot(xform.a, xform.b) || 1 : 1;
    const sharpEnemy = getSharpPlayerMipmap(enemySprite, drawW * pxScale);
    const srcW = sharpEnemy.naturalWidth || sharpEnemy.width;
    const srcH = sharpEnemy.naturalHeight || sharpEnemy.height;
    const cropY = srcH * cropR;

    ctx.save();
    ctx.translate(recoilShift, drawOriginY);
    ctx.scale(animScaleX, animScaleY);
    // Keep base enemy sprite visible beneath so armor edges, rivets & cannon details stay crisp!
    ctx.drawImage(sharpEnemy, 0, 0, srcW, cropY, -drawW / 2, -hullDrawH, drawW, hullDrawH);

    // Premium 3/4-perspective rotating road wheels, toothed drive sprockets & perimeter-synced tread cleats
    // anchored directly to measured pixel coordinates inside each boss sprite!
    if ((spriteWheelSpec && spriteWheelSpec.wheels.length > 0) || (arch.bossWheels && rig.wheelCount > 0)) {
      const tireColor = tt?.tire || '#1f2937';
      const rimColor = tt?.rim || arch.bossWheels?.rim || '#64748b';
      const rimAccent = tt?.rimAccent || null;
      const spokeColor = tt?.spoke || '#0f172a';
      const boltColor = tt?.bolt || '#fde68a';
      const hubColor = tt?.hub || arch.bossWheels?.hub || '#fbbf24';
      const hubGlow = tt?.hubGlow || null;
      const treadColor = tt?.tread || boltColor;
      const spikedTire = Boolean(tt?.spikedTire);

      const layoutKey = `${arch.id}|${Math.round(drawW)}|${Math.round(hullDrawH)}|${Math.round(effGroundPadPx)}`;
      let layout = _bossWheelLayoutCache.get(layoutKey);
      if (!layout) {
        const scaleX = drawW / natW;
        const scaleY = hullDrawH / natH;
        const wheelList = spriteWheelSpec
          ? spriteWheelSpec.wheels.map(([px, py, rx, ry]) => ({
              wx: (px - natW * 0.5) * scaleX,
              wy: -hullDrawH + py * scaleY,
              wrx: rx * scaleX,
              wry: ry * scaleY,
            }))
          : (() => {
              const bw = arch.bossWheels;
              const spanX = bw.xEnd - bw.xStart;
              const list = [];
              for (let wi = 0; wi < bw.count; wi++) {
                const f = bw.count === 1 ? 0.5 : wi / (bw.count - 1);
                list.push({
                  wx: bw.xStart + spanX * f,
                  wy: bw.yStart + (bw.yEnd - bw.yStart) * f - effGroundPadPx,
                  wrx: Math.max(4.5, bw.r * 0.92),
                  wry: Math.max(5.0, bw.r * 1.05),
                });
              }
              return list;
            })();
        const pts = wheelList.map((wl) => ({ x: wl.wx, y: wl.wy + wl.wry * 0.92 }));
        const segLens = [0];
        let totalLen = 0;
        for (let i = 1; i < pts.length; i++) {
          totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
          segLens.push(totalLen);
        }
        const linkStep = Math.max(6.2, (wheelList[0]?.wrx || 5) * 1.35);
        layout = { wheelList, pts, segLens, totalLen, linkStep };
        if (_bossWheelLayoutCache.size > 64) {
          _bossWheelLayoutCache.delete(_bossWheelLayoutCache.keys().next().value);
        }
        _bossWheelLayoutCache.set(layoutKey, layout);
      }
      const { wheelList, pts, segLens, totalLen, linkStep } = layout;

      // 1. Continuous perspective-aligned scrolling chain tread cleats gliding along the bottom belt tangent
      if (wheelList.length >= 2 && totalLen > 6) {
          const shift = ((effTrackOffset % linkStep) + linkStep) % linkStep;
          ctx.save();
          // Subtle dark tread track channel for crisp cleat contrast
          ctx.strokeStyle = 'rgba(9, 9, 11, 0.55)';
          ctx.lineWidth = Math.max(3.2, wheelList[0].wry * 0.52);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(pts[0].x - 2, pts[0].y + 1);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y + 1);
          ctx.stroke();

          // Individual scrolling metallic cleats synced 1:1 with actual tank displacement!
          let segIdx = 0;
          for (let s = shift; s <= totalLen; s += linkStep) {
            while (segIdx < segLens.length - 2 && segLens[segIdx + 1] < s) segIdx++;
            const s0 = segLens[segIdx];
            const s1 = segLens[segIdx + 1] || (s0 + 1);
            const f = Math.max(0, Math.min(1, (s - s0) / Math.max(0.001, s1 - s0)));
            const p0 = pts[segIdx];
            const p1 = pts[segIdx + 1] || p0;
            const lx = p0.x + (p1.x - p0.x) * f;
            const ly = p0.y + (p1.y - p0.y) * f + 0.8;
            const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
            ctx.save();
            ctx.translate(lx, ly);
            ctx.rotate(ang);
            ctx.fillStyle = '#09090b';
            ctx.fillRect(-3.0, -1.5, 6.0, 3.0);
            ctx.fillStyle = treadColor;
            ctx.fillRect(-2.1, -0.95, 4.2, 1.9);
            ctx.restore();
          }
          ctx.restore();
      }

      // 2. Hero-quality 3/4-perspective rotating road wheels & rear toothed drive sprocket!
      const baseRy = wheelList[0]?.wry || 5;
      for (let wi = 0; wi < wheelList.length; wi++) {
        const wl = wheelList[wi];
        const isSprocket = wi === wheelList.length - 1 && wl.wry > baseRy * 1.1;
        const wr = Math.max(3.6, wl.wry);
        const rimR = wr * 0.7;
        const aspX = wl.wrx / wr;

        ctx.save();
        ctx.translate(wl.wx, wl.wy);
        ctx.scale(aspX, 1);
        ctx.rotate(effWheelAngle * (isSprocket ? (baseRy / wr) : 1));

        // Optional spiked tire lugs OR toothed rear drive sprocket cogs
        if (isSprocket || spikedTire) {
          const teeth = isSprocket ? 10 : 8;
          ctx.fillStyle = isSprocket ? spokeColor : '#27272a';
          for (let lk = 0; lk < teeth; lk++) {
            const la = (Math.PI * 2 * lk) / teeth;
            ctx.beginPath();
            ctx.moveTo(Math.cos(la - 0.16) * (wr - 0.6), Math.sin(la - 0.16) * (wr - 0.6));
            ctx.lineTo(Math.cos(la) * (wr + (isSprocket ? 1.8 : 1.3)), Math.sin(la) * (wr + (isSprocket ? 1.8 : 1.3)));
            ctx.lineTo(Math.cos(la + 0.16) * (wr - 0.6), Math.sin(la + 0.16) * (wr - 0.6));
            ctx.closePath();
            ctx.fill();
          }
        }

        // Solid outer rubber tire with crisp cartoon contour
        ctx.fillStyle = tireColor;
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(0, 0, wr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Recessed rim dish (4-quadrant hazard split when rimAccent set, matching hero tankers!)
        if (rimAccent) {
          for (let q = 0; q < 4; q++) {
            ctx.fillStyle = q % 2 === 0 ? rimColor : rimAccent;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, rimR, (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2);
            ctx.closePath();
            ctx.fill();
          }
        } else {
          ctx.fillStyle = rimColor;
          ctx.beginPath();
          ctx.arc(0, 0, rimR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Rotating 5-spoke star bars + bright lug bolts (unmistakable smooth roll!)
        const spokeCount = isSprocket ? 6 : 5;
        ctx.strokeStyle = spokeColor;
        ctx.lineWidth = Math.max(1.0, wr * 0.22);
        ctx.lineCap = 'round';
        for (let sp = 0; sp < spokeCount; sp++) {
          const ang = (Math.PI * 2 * sp) / spokeCount;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * (rimR * 0.25), Math.sin(ang) * (rimR * 0.25));
          ctx.lineTo(Math.cos(ang) * (rimR * 0.96), Math.sin(ang) * (rimR * 0.96));
          ctx.stroke();
        }
        ctx.fillStyle = boltColor;
        for (let bk = 0; bk < spokeCount; bk++) {
          const ba = (Math.PI * 2 * bk) / spokeCount + Math.PI / spokeCount;
          ctx.beginPath();
          ctx.arc(Math.cos(ba) * (rimR * 0.66), Math.sin(ba) * (rimR * 0.66), Math.max(0.75, wr * 0.16), 0, Math.PI * 2);
          ctx.fill();
        }

        // Subtle biome energy hub glow (cached radial stamp — zero per-frame gradient allocations!)
        if (hubGlow) {
          const stamp = getGlowStamp(hubGlow);
          if (stamp) {
            const hr = wr * 0.72;
            ctx.drawImage(stamp, -hr, -hr, hr * 2, hr * 2);
          }
        }

        // Center axle cap
        ctx.fillStyle = hubColor;
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1.5, wr * 0.34), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 3. Special front mechanical animations (buzz-saw, drill, twin ice saws, crusher & spiked roller!)
      //    Cleanly freeze when `frozenFlag` is active so Frost locks the entire boss solid!
      ctx.save();
      ctx.translate(0, -effGroundPadPx);
      const mechWheel = frozenFlag ? 0 : effWheelAngle;
      const mechTime = frozenFlag ? 0 : time;

      if (arch.hasBuzzSaw) {
        const bs = arch.hasBuzzSaw;
        ctx.save();
        ctx.translate(bs.x, bs.y);
        ctx.rotate(mechWheel * 1.9 + mechTime * 7.5);
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.68)';
        ctx.lineWidth = 1.6;
        for (let si = 0; si < 4; si++) {
          const sa = (Math.PI / 2) * si;
          ctx.beginPath();
          ctx.arc(0, 0, bs.r * 0.86, sa, sa + 0.42);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (arch.hasFrontDrill) {
        const dr = arch.hasFrontDrill;
        ctx.save();
        ctx.translate(dr.x, dr.y);
        const glintY = Math.sin(mechTime * 24 + mechWheel * 2.5) * 6;
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.78)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-10, glintY * 0.6);
        ctx.lineTo(6, -glintY * 0.8);
        ctx.stroke();
        ctx.restore();
      }
      if (Array.isArray(arch.hasTwinIceSaw)) {
        arch.hasTwinIceSaw.forEach((bs, idx) => {
          ctx.save();
          ctx.translate(bs.x, bs.y);
          ctx.rotate((idx % 2 === 0 ? 1 : -1) * (mechWheel * 2.1 + mechTime * 8.2));
          ctx.strokeStyle = bs.color || 'rgba(224, 242, 254, 0.78)';
          ctx.lineWidth = 1.5;
          for (let si = 0; si < 4; si++) {
            const sa = (Math.PI / 2) * si;
            ctx.beginPath();
            ctx.arc(0, 0, bs.r * 0.86, sa, sa + 0.4);
            ctx.stroke();
          }
          ctx.restore();
        });
      }
      if (arch.hasCrusherRoller) {
        const cr = arch.hasCrusherRoller;
        ctx.save();
        ctx.translate(cr.x, cr.y);
        ctx.rotate(mechWheel * 1.4 + mechTime * 4.5);
        ctx.strokeStyle = cr.color || 'rgba(253, 224, 71, 0.55)';
        ctx.lineWidth = 1.7;
        for (let ci = 0; ci < 5; ci++) {
          const ca = (Math.PI * 2 * ci) / 5;
          ctx.beginPath();
          ctx.arc(0, 0, cr.r * 0.72, ca, ca + 0.34);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (arch.hasSpikedRoller) {
        const sr = arch.hasSpikedRoller;
        const rp = frozenFlag ? (rollerPhase || 0) : (rollerPhase || (time * 1.8));
        const drumW = sr.w || 50;
        const drumR = sr.r || 22;
        ctx.save();
        ctx.translate(sr.x, sr.y);
        ctx.beginPath();
        ctx.ellipse(0, 0, drumW * 0.56, drumR * 0.96, 0, 0, Math.PI * 2);
        ctx.clip();

        const ribCount = 6;
        for (let ri = 0; ri < ribCount; ri++) {
          const theta = ((ri / ribCount) * Math.PI * 2 + rp) % (Math.PI * 2);
          const ry = Math.sin(theta) * (drumR * 0.85);
          const front = Math.cos(theta);
          if (front > -0.25) {
            ctx.strokeStyle = front > 0.45 ? 'rgba(254, 240, 138, 0.65)' : 'rgba(24, 24, 27, 0.55)';
            ctx.lineWidth = front > 0.45 ? 1.8 : 2.2;
            ctx.beginPath();
            ctx.moveTo(-drumW * 0.54, ry);
            ctx.lineTo(drumW * 0.54, ry + 1.5);
            ctx.stroke();

            for (let ring = 0; ring < 5; ring++) {
              const rx = -drumW * 0.44 + ring * (drumW * 0.22);
              ctx.fillStyle = front > 0.5 ? 'rgba(251, 146, 60, 0.88)' : 'rgba(203, 213, 225, 0.58)';
              ctx.beginPath();
              ctx.moveTo(rx - 2.4, ry);
              ctx.lineTo(rx, ry + (ry > 0 ? 5.2 : -5.2));
              ctx.lineTo(rx + 2.4, ry);
              ctx.closePath();
              ctx.fill();
            }
          }
        }
        ctx.restore();
      }
      ctx.restore();
    }

    // Offscreen silhouette tint (`source-atop`) — zero rectangular wash!
    if (tintColor) {
      const maskW = Math.ceil(drawW + 16);
      const maskH = Math.ceil(hullDrawH + 28);
      const tinted = renderSilhouetteTintMask(
        `${cacheKey}:spr`,
        maskW,
        maskH,
        `s|${statusTag}|${activeFlashBucket}|${tintColor}|${srcW}|${enemySprite.src}`,
        (tctx, ox, oy) => {
          tctx.drawImage(sharpEnemy, 0, 0, srcW, cropY, ox - drawW / 2, oy - hullDrawH, drawW, hullDrawH);
        },
        tintColor,
        1.0
      );
      if (tinted) {
        ctx.save();
        ctx.globalAlpha = tintAlpha;
        ctx.drawImage(tinted, -maskW / 2, -maskH + 18);
        ctx.restore();
      }
    }
    ctx.restore();

    // Frost crust & translucent #BAE6FD glacier-cube shell when frozen!
    if (frozenFlag) {
      drawFrostCrustOverlay(ctx, { treadW, treadH, hullY, isMonster: effIsMonster, time });
      drawGlacierCubeShell(ctx, { treadW, hullY, isMonster: effIsMonster, time, freezeTimer, freezeMax });
    }

    // Layered multi-tongue flame plume anchored to hull seams / hatches when burning or low HP (<35%)!
    if (burnFlag || hpRatio < 0.35) {
      const flameIntensity = burnFlag ? 1.0 : 0.68;
      if (effIsMonster) {
        drawLayeredFlamePlume(ctx, -28, -118, 22 * flameIntensity, 42 * flameIntensity, time, 1);
        drawLayeredFlamePlume(ctx, 18, -138, 26 * flameIntensity, 50 * flameIntensity, time, 2);
        drawLayeredFlamePlume(ctx, 42, -88, 18 * flameIntensity, 34 * flameIntensity, time, 3);
      } else {
        drawLayeredFlamePlume(ctx, -10, hullY - 28, 16 * flameIntensity, 30 * flameIntensity, time, 1);
        drawLayeredFlamePlume(ctx, 16, hullY - 11, 14 * flameIntensity, 24 * flameIntensity, time, 2);
      }
    }

    // Pre-shot charging glow at cannon muzzle(s)
    if (charging > 0.05) {
      anchors.forEach((an) => {
        const pulseR = (effIsMonster ? 9 : 6) + charging * 14 + Math.sin(time * 40) * 2.5;
        const grad = ctx.createRadialGradient(an.x, an.y, 1, an.x, an.y, pulseR);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.45, arch.muzzleFlashColor || '#fde047');
        grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(an.x, an.y, pulseR, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    // 180ms synced muzzle flash burst(s) aligned to projectile launch angle + staggered barrel kickback!
    if (Array.isArray(barrelRecoils) && barrelRecoils.some((v) => v > 0.5)) {
      anchors.forEach((an, bi) => {
        const br = barrelRecoils[bi] || 0;
        if (br > 0.5) {
          const glowA = Math.min(0.9, br / 10);
          ctx.save();
          ctx.globalAlpha = glowA;
          ctx.fillStyle = '#fb923c';
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(an.x + 14 + br * 0.8, an.y, 14, 4.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      });
    }
    if (Array.isArray(podFlashes) && podFlashes.length > 0 && arch.podAnchors) {
      podFlashes.forEach((pf) => {
        const pa = arch.podAnchors[pf.podId];
        if (pa && pf.timer > 0) {
          drawMuzzleFlashBurst(
            ctx,
            pa.x + recoilOffset,
            pa.y,
            pf.angle ?? (Math.PI + 0.58),
            pf.timer / 0.16,
            '#fbbf24',
            'fire',
            true
          );
        }
      });
    }
    if (Array.isArray(muzzleFlashes) && muzzleFlashes.length > 0) {
      muzzleFlashes.forEach((mf) => {
        if (mf.timer > 0) {
          const mIdx = Math.min(anchors.length - 1, Math.max(0, mf.muzzleIdx || 0));
          const an = anchors[mIdx];
          const mfAng = (mf.angle ?? flashAngleWorld) - totalRot;
          const bOff = Array.isArray(barrelRecoils) ? (barrelRecoils[mIdx] || 0) : 0;
          drawMuzzleFlashBurst(
            ctx,
            an.x + recoilOffset + (bOff > 0 ? bOff : -Math.cos(mfAng) * recoil * 0.45),
            an.y - (bOff > 0 ? 0 : Math.sin(mfAng) * recoil * 0.45),
            mfAng,
            mf.timer / MUZZLE_FLASH_SEC,
            arch.muzzleFlashColor || '#fde047',
            arch.fireAnim?.flashStyle || 'spark',
            effIsBoss
          );
        }
      });
    } else if (flashProg > 0) {
      const an = anchors[0];
      drawMuzzleFlashBurst(
        ctx,
        an.x - Math.cos(flashAngleLocal) * recoil * 0.45,
        an.y - Math.sin(flashAngleLocal) * recoil * 0.45,
        flashAngleLocal,
        flashProg,
        arch.muzzleFlashColor || '#fde047',
        arch.fireAnim?.flashStyle || 'spark',
        effIsBoss
      );
    }
  } else {
    // Procedural fallback mode with the exact same 3-layer separation + offscreen `source-atop` silhouette tint!
    ctx.save();
    ctx.scale(animScaleX, animScaleY);
    drawProceduralUpperBody(ctx, false);

    if (tintColor) {
      const maskW = effIsMonster ? 210 : 185;
      const maskH = effIsMonster ? 210 : 125;
      // Quantize recoil/turret slightly for high cache reuse while preserving exact hit silhouette!
      const qAim = Math.round(effectiveTurretLocal * 10);
      const qRec = Math.round(recoil / 4);
      const tinted = renderSilhouetteTintMask(
        `${cacheKey}:proc`,
        maskW,
        maskH,
        `p|${statusTag}|${activeFlashBucket}|${tintColor}|${qAim}|${qRec}|${Math.round(hullYOffset)}`,
        (tctx, ox, oy) => {
          tctx.translate(ox, oy);
          drawProceduralUpperBody(tctx, true);
        },
        tintColor,
        1.0
      );
      if (tinted) {
        ctx.save();
        ctx.globalAlpha = tintAlpha;
        ctx.drawImage(tinted, -maskW / 2, -maskH + 18);
        ctx.restore();
      }
    }

    // Frost crust & translucent #BAE6FD glacier-cube shell on top turret & tracks when frozen!
    if (frozenFlag) {
      drawFrostCrustOverlay(ctx, { treadW, treadH, hullY, isMonster: effIsMonster, time });
      drawGlacierCubeShell(ctx, { treadW, hullY, isMonster: effIsMonster, time, freezeTimer, freezeMax });
    }

    // Battle scuff marks on damaged enemy hull (< 70% HP)
    if (hpRatio < 0.7 && !effIsMonster) {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.48)';
      ctx.beginPath();
      ctx.ellipse(-12, hullY - 7, 8, 3.8, -0.2, 0, Math.PI * 2);
      ctx.ellipse(15, hullY - 5, 7, 3.5, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Layered multi-tongue flame plume anchored to turret hatch / seams when burning or low HP (<35%)!
    if (burnFlag || hpRatio < 0.35) {
      const flameIntensity = burnFlag ? 1.0 : 0.68;
      if (effIsMonster) {
        drawLayeredFlamePlume(ctx, -26, -120, 22 * flameIntensity, 42 * flameIntensity, time, 1);
        drawLayeredFlamePlume(ctx, 18, -140, 26 * flameIntensity, 50 * flameIntensity, time, 2);
        drawLayeredFlamePlume(ctx, 42, -90, 18 * flameIntensity, 34 * flameIntensity, time, 3);
      } else {
        drawLayeredFlamePlume(ctx, -8, hullY - 30, 16 * flameIntensity, 30 * flameIntensity, time, 1);
        drawLayeredFlamePlume(ctx, 14, hullY - 12, 14 * flameIntensity, 24 * flameIntensity, time, 2);
      }
    }
    ctx.restore();

    // 180ms synced muzzle flash burst(s) directly at cannon muzzle(s), aligned with launch angle!
    if (Array.isArray(muzzleFlashes) && muzzleFlashes.length > 0) {
      muzzleFlashes.forEach((mf) => {
        if (mf.timer > 0) {
          const an = anchors[Math.min(anchors.length - 1, Math.max(0, mf.muzzleIdx || 0))];
          const mfAng = (mf.angle ?? flashAngleWorld) - totalRot;
          drawMuzzleFlashBurst(
            ctx,
            an.x - Math.cos(mfAng) * recoil * 0.65,
            an.y - Math.sin(mfAng) * recoil * 0.65,
            mfAng,
            mf.timer / MUZZLE_FLASH_SEC,
            arch.muzzleFlashColor || '#fde047',
            arch.fireAnim?.flashStyle || 'spark',
            effIsBoss
          );
        }
      });
    } else if (flashProg > 0) {
      const an = anchors[0];
      drawMuzzleFlashBurst(
        ctx,
        an.x - Math.cos(flashAngleLocal) * recoil * 0.65,
        an.y - Math.sin(flashAngleLocal) * recoil * 0.65,
        flashAngleLocal,
        flashProg,
        arch.muzzleFlashColor || '#fde047',
        arch.fireAnim?.flashStyle || 'spark',
        effIsBoss
      );
    }
  }

  ctx.restore(); // End Layer 2 (Hull + Turret)
  ctx.restore(); // End Layer 1 (Grounded Chassis)

  // Small green world-space HP bar above every non-final-boss enemy tank
  const shouldDrawHpBar = showOverheadHp !== null ? Boolean(showOverheadHp) : !effIsBoss;
  if (shouldDrawHpBar && hpRatio > 0) {
    const bw = 48 * effScale;
    const bh = 6;
    const bx = x - bw / 2;
    const by = y - (arch.role === 'miniboss' ? 108 : 80) * effScale;
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.88)';
    drawRoundedRect(ctx, bx - 1.5, by - 1.5, bw + 3, bh + 3, 3.5);
    ctx.fill();
    ctx.fillStyle = '#22c55e';
    drawRoundedRect(ctx, bx, by, Math.max(3, bw * Math.min(1, hpRatio)), bh, 2.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(187, 247, 208, 0.45)';
    ctx.fillRect(bx + 1, by + 0.8, Math.max(0, bw * Math.min(1, hpRatio) - 2), 1.8);
    ctx.restore();
  }
  if (isElite && !effIsBoss) {
    ctx.save();
    ctx.font = '900 10px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    const tagY = y - 84 * effScale;
    ctx.strokeText('ELITE', x, tagY);
    ctx.fillStyle = '#fde047';
    ctx.fillText('ELITE', x, tagY);
    ctx.restore();
  }
}
