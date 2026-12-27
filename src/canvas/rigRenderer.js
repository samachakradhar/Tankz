// Multi-Part Jointed Canvas Rig Renderer for Stage Infantry & Creatures
// Replaces static single-PNG sliding with articulated legs, pelvis/hip drop, torso counter-rotation,
// bobbing heads/camel necks, winding throwing arms, recoiling guns, and FK-computed weapon/hand spawn points!

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Compute anticipation (0..1) and attack snap (0..1) curves from unit state machine
export function getPoseFactors(unit) {
  const st = unit.animState || 'idle';
  const t = unit.stateTime || 0;
  let windup = 0; // 0 -> 1 pulling back / lifting boulder / drawing bow / charging weapon
  let snap = 0; // 0 -> 1 forward release / throw / recoil snap
  let follow = 0; // follow-through decay after release

  if (st === 'windup') {
    const p = clamp01(t / (unit.windupDur || 0.25));
    windup = 1 - (1 - p) * (1 - p);
  } else if (st === 'attack') {
    const snapDur = 0.08;
    const totalDur = unit.attackDur || 0.24;
    if (t <= snapDur) {
      snap = clamp01(t / snapDur);
      windup = 1 - snap;
    } else {
      const fp = clamp01((t - snapDur) / Math.max(0.01, totalDur - snapDur));
      snap = 1 - fp;
      follow = Math.sin(fp * Math.PI) * 0.5;
    }
  }
  return { windup, snap, follow };
}

// Compute exact FK joint-space hand / bow / muzzle anchor (facing LEFT toward player!)
export function getRigLocalPose(unit, h) {
  const s = h / 76;
  const stride = unit.stridePhase || 0;
  const moving = (unit.animState === 'walk' || Math.abs(unit.vx || 0) > 8) && unit.animState !== 'dying';
  const { windup, snap, follow } = getPoseFactors(unit);
  const recoil = unit.torsoRecoil || 0;

  const isCamel = unit.typeId === 'desert-camel-rider';
  const isBrute = unit.typeId === 'forest-brute';
  const isYeti = unit.typeId === 'snow-yeti';
  const isEnforcer = unit.typeId === 'city-heavy-enforcer';

  // Coupled gait: hip drop + stride swing + torso counter-rotation all driven by stridePhase!
  const hipDrop = moving ? (1 - Math.abs(Math.sin(stride))) * (isCamel ? 3.5 : 4.2) * s : 0;
  const legSwing = moving ? Math.sin(stride) * (isBrute || isYeti ? 0.42 : 0.52) : 0;
  const torsoTilt =
    (moving ? -0.07 - Math.sin(stride) * 0.06 : 0) +
    windup * (isBrute || isYeti ? 0.28 : 0.16) -
    snap * (isBrute || isYeti ? 0.34 : 0.18) +
    recoil;

  // Root hip pivot relative to feet (0, 0)
  const hipY = (isCamel ? -44 : isBrute ? -34 : isYeti ? -36 : isEnforcer ? -32 : -29) * s + hipDrop;
  const shoulderOffY = (isCamel ? -22 : isBrute ? -28 : isYeti ? -24 : -22) * s;

  // Local shoulder coordinate in character frame (facing left = -X)
  const sinT = Math.sin(torsoTilt);
  const cosT = Math.cos(torsoTilt);
  const shX = sinT * Math.abs(shoulderOffY) * (isCamel ? 0.5 : 0.6) - (isCamel ? 2 * s : 0);
  const shY = hipY + cosT * shoulderOffY;

  // Weapon arm angle (measured in canvas space relative to straight down = +PI/2; aiming left ~ PI)
  let armAngle = 0; // local delta relative to pointing left (-X)
  let armLen = 24 * s;
  let drawPull = windup;

  if (unit.typeId === 'forest-brute') {
    // Windup raises boulder high behind head (+2.0 rad clockwise back), snap whips it forward-left!
    armAngle = 1.65 + windup * 1.15 - snap * 2.1 - follow * 0.25;
    armLen = 30 * s;
  } else if (unit.typeId === 'forest-archer') {
    armAngle = -0.05 + windup * 0.08 - snap * 0.1;
    armLen = 24 * s;
  } else if (unit.typeId === 'desert-camel-rider' || unit.typeId === 'desert-assassin') {
    armAngle = 0.6 + windup * 1.45 - snap * 2.05;
    armLen = 23 * s;
  } else if (unit.typeId === 'snow-hunter') {
    armAngle = 0.45 + windup * 1.25 - snap * 1.75;
    armLen = 25 * s;
  } else if (unit.typeId === 'snow-yeti') {
    armAngle = 0.7 + windup * 1.2 - snap * 2.1;
    armLen = 28 * s;
  } else if (unit.typeId === 'military-bazooka') {
    armAngle = -0.14 + windup * 0.06 + snap * 0.22; // recoil kick upward
    armLen = 28 * s;
  } else if (unit.typeId === 'military-commando' || unit.typeId === 'city-cyber-soldier' || unit.typeId === 'city-heavy-enforcer') {
    armAngle = -0.03 + snap * 0.14;
    armLen = (unit.typeId === 'city-heavy-enforcer' ? 28 : 26) * s;
  }

  // Hand/weapon tip in character-local space (where character faces -X!)
  const wAngle = torsoTilt + armAngle;
  const handLocalX = shX - Math.cos(wAngle) * armLen;
  const handLocalY = shY - Math.sin(wAngle) * armLen;

  return {
    s,
    hipY,
    hipDrop,
    legSwing,
    torsoTilt,
    shoulderOffY,
    shX,
    shY,
    wAngle,
    armAngle,
    armLen,
    handLocalX,
    handLocalY,
    windup,
    snap,
    follow,
    drawPull,
    moving,
  };
}

/**
 * Computes exact WORLD-SPACE (x, y) spawn point for the unit's arrow, boulder, boomerang, spear,
 * bullet, rocket, or plasma bolt directly from the joint-pivoted hand / muzzle!
 */
export function getRigWeaponWorld(unit, drawH = 76) {
  const pose = getRigLocalPose(unit, drawH);
  const rot = (unit.slopeAngle || 0) + (unit.fallAngle || 0);
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  const wx = unit.x + pose.handLocalX * cosR - pose.handLocalY * sinR;
  const wy = unit.y + (unit.hopY || 0) + pose.handLocalX * sinR + pose.handLocalY * cosR;
  return { x: wx, y: wy, angle: rot + pose.wAngle };
}

function drawCapsuleLimb(ctx, x1, y1, x2, y2, width, fill, stroke = '#0f172a') {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.lineWidth = width + 3.4;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

// Jointed 2-segment leg with knee bend for natural stride
function drawJointedLeg(ctx, hipX, hipY, swing, upperLen, lowerLen, width, thighCol, bootCol, stroke = '#0f172a') {
  const kneeBend = Math.max(0.08, -swing * 0.72 + 0.25);
  const kx = hipX + Math.sin(swing) * upperLen;
  const ky = hipY + Math.cos(swing) * upperLen;
  const footAng = swing - kneeBend * 0.75;
  const fx = kx + Math.sin(footAng) * lowerLen;
  const fy = ky + Math.cos(footAng) * lowerLen;

  drawCapsuleLimb(ctx, hipX, hipY, kx, ky, width, thighCol, stroke);
  drawCapsuleLimb(ctx, kx, ky, fx, fy, width * 0.88, bootCol, stroke);

  // Small directional boot/hoof pointing LEFT
  ctx.fillStyle = bootCol;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(fx - width * 0.35, fy + 1, width * 0.72, width * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawRock(ctx, x, y, r) {
  ctx.fillStyle = '#78716c';
  ctx.strokeStyle = '#1c1917';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x - r, y - r * 0.2);
  ctx.lineTo(x - r * 0.5, y - r * 0.95);
  ctx.lineTo(x + r * 0.6, y - r * 0.85);
  ctx.lineTo(x + r, y + r * 0.15);
  ctx.lineTo(x + r * 0.45, y + r * 0.95);
  ctx.lineTo(x - r * 0.6, y + r * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#65a30d';
  ctx.beginPath();
  ctx.arc(x - r * 0.2, y - r * 0.3, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
}

function drawBoomerang(ctx, x, y, r, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = r * 0.85;
  ctx.beginPath();
  ctx.moveTo(-r, -r * 0.7);
  ctx.quadraticCurveTo(r * 0.7, -r * 0.15, -r * 0.85, r * 0.95);
  ctx.stroke();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = r * 0.48;
  ctx.stroke();
  ctx.restore();
}

function drawHumanoidRig(ctx, unit, pose, cfg, hideProjectile = false) {
  const { s, hipY, legSwing, torsoTilt, shoulderOffY, windup, snap, drawPull, armAngle } = pose;
  const upperLeg = cfg.upperLeg * s;
  const lowerLeg = cfg.lowerLeg * s;
  const legW = cfg.legW * s;
  const outline = cfg.outline || '#0f172a';
  const hinge = unit.upperHingeAngle || 0;

  // 1. Back leg (opposite stridePhase: +PI)
  drawJointedLeg(ctx, 4 * s, hipY, -legSwing, upperLeg, lowerLeg, legW, cfg.pantsDark || cfg.pants, cfg.boot, outline);

  // 2. Back / off-arm behind torso
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(torsoTilt + hinge);
  const backSwing = pose.moving ? legSwing * 0.55 : 0;
  ctx.save();
  ctx.translate(6 * s, shoulderOffY + 2 * s);
  ctx.rotate(cfg.offArmBase + backSwing - windup * (cfg.offWindup || 0.25));
  drawCapsuleLimb(ctx, 0, 0, -4 * s, 16 * s, cfg.armW * s, cfg.skinDark || cfg.skin, outline);
  if (cfg.offWeapon === 'club') {
    ctx.fillStyle = '#78350f';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4 * s, 14 * s);
    ctx.lineTo(14 * s, -6 * s);
    ctx.lineTo(22 * s, 0);
    ctx.lineTo(0, 19 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (cfg.offWeapon === 'axe') {
    drawCapsuleLimb(ctx, -4 * s, 15 * s, 8 * s, -4 * s, 3.2 * s, '#78350f', outline);
    ctx.fillStyle = '#7dd3fc';
    ctx.strokeStyle = '#0c4a6e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(4 * s, -1 * s);
    ctx.lineTo(13 * s, -9 * s);
    ctx.lineTo(15 * s, 1 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (cfg.offWeapon === 'knife') {
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-4 * s, 16 * s);
    ctx.lineTo(-17 * s, 11 * s);
    ctx.lineTo(-7 * s, 21 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 3. Front leg (driven by stridePhase)
  ctx.restore();
  drawJointedLeg(ctx, -4 * s, hipY, legSwing, upperLeg, lowerLeg, legW, cfg.pants, cfg.boot, outline);

  // 4. Upper torso, head & weapon arm hinged at pelvis!
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(torsoTilt + hinge);

  // Optional cape / pack behind torso
  if (cfg.capeColor) {
    ctx.fillStyle = cfg.capeColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    const flap = pose.moving ? Math.sin(unit.stridePhase * 1.4) * 5 * s : 1.5 * s;
    ctx.beginPath();
    ctx.moveTo(6 * s, shoulderOffY + 2 * s);
    ctx.lineTo(22 * s + flap, 2 * s);
    ctx.lineTo(10 * s + flap * 0.6, 8 * s);
    ctx.lineTo(2 * s, -2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  if (cfg.packColor) {
    ctx.fillStyle = cfg.packColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(7 * s, shoulderOffY + 2 * s, 11 * s, 18 * s, 3 * s);
    ctx.fill();
    ctx.stroke();
    if (cfg.thrusterGlow) {
      ctx.fillStyle = cfg.thrusterGlow;
      ctx.beginPath();
      ctx.moveTo(10 * s, shoulderOffY + 20 * s);
      ctx.lineTo(14 * s, shoulderOffY + 29 * s + Math.random() * 4 * s);
      ctx.lineTo(18 * s, shoulderOffY + 20 * s);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Torso body
  const tw = cfg.torsoW * s;
  const th = Math.abs(shoulderOffY) + 5 * s;
  ctx.fillStyle = cfg.torso;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.roundRect(-tw * 0.52, shoulderOffY - 2 * s, tw, th, cfg.torsoR * s);
  ctx.fill();
  ctx.stroke();

  // Accent chest strip / armor plate
  if (cfg.chestAccent) {
    ctx.fillStyle = cfg.chestAccent;
    ctx.beginPath();
    ctx.roundRect(-tw * 0.36, shoulderOffY + 3 * s, tw * 0.58, th * 0.34, 3 * s);
    ctx.fill();
  }

  // Ice crystals on Snow Yeti back
  if (cfg.backSpikes) {
    ctx.fillStyle = '#7dd3fc';
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 1.6;
    [[-4, -6], [5, -10], [11, -3]].forEach(([sx, sy]) => {
      ctx.beginPath();
      ctx.moveTo((sx - 3) * s, shoulderOffY + (sy + 10) * s);
      ctx.lineTo((sx + 2) * s, shoulderOffY + (sy - 6) * s);
      ctx.lineTo((sx + 6) * s, shoulderOffY + (sy + 10) * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    });
  }

  // 5. Head (counter-bobbing slightly opposite torso tilt!)
  ctx.save();
  ctx.translate(-1 * s, shoulderOffY - 4 * s);
  ctx.rotate(-torsoTilt * 0.35 + (unit.animState === 'windup' ? -0.1 : 0));
  const hr = cfg.headR * s;
  ctx.fillStyle = cfg.skin;
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, -hr * 0.72, hr, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Helmet / turban / mask / yeti horns
  if (cfg.headGear === 'feather') {
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-hr, -hr * 1.1, hr * 2, 4.5 * s);
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.ellipse(hr * 0.7, -hr * 1.5, 4 * s, 9 * s, 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (cfg.headGear === 'turban') {
    ctx.fillStyle = cfg.helmetColor || '#b91c1c';
    ctx.beginPath();
    ctx.ellipse(0, -hr * 1.15, hr * 1.18, hr * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = cfg.maskColor || '#991b1b';
    ctx.beginPath();
    ctx.roundRect(-hr * 0.95, -hr * 0.65, hr * 1.9, hr * 0.72, 4 * s);
    ctx.fill();
    ctx.stroke();
  } else if (cfg.headGear === 'hood') {
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(1 * s, -hr * 0.78, hr * 1.15, Math.PI * 0.8, Math.PI * 2.1);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.roundRect(-hr * 0.9, -hr * 1.0, hr * 1.1, 5.5 * s, 2.5 * s);
    ctx.fill();
    ctx.stroke();
  } else if (cfg.headGear === 'yeti') {
    ctx.fillStyle = '#7dd3fc';
    ctx.beginPath();
    ctx.moveTo(-4 * s, -hr * 1.45);
    ctx.lineTo(-9 * s, -hr * 2.35);
    ctx.lineTo(1 * s, -hr * 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (cfg.headGear === 'helmet' || cfg.headGear === 'cyber') {
    ctx.fillStyle = cfg.helmetColor || '#4d7c0f';
    ctx.beginPath();
    ctx.arc(0, -hr * 0.8, hr * 1.12, Math.PI * 0.95, Math.PI * 2.08);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = cfg.visorColor || '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(-hr * 1.02, -hr * 0.95, hr * 1.08, 4.8 * s, 2 * s);
    ctx.fill();
    ctx.stroke();
  }
  // Fierce eye facing left
  if (cfg.headGear !== 'cyber') {
    ctx.fillStyle = cfg.eyeColor || '#0f172a';
    ctx.beginPath();
    ctx.arc(-hr * 0.42, -hr * 0.72, 2.1 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 6. Articulated Weapon Arm & Weapon (strictly driven by armAngle, windup & snap!)
  ctx.save();
  ctx.translate(-2 * s, shoulderOffY + 2 * s);
  ctx.rotate(armAngle);
  const armLen = (cfg.armLen || 24) * s;
  drawCapsuleLimb(ctx, 0, 0, -armLen, 0, cfg.armW * s, cfg.skin, outline);

  const hx = -armLen;
  if (cfg.weapon === 'bow') {
    // Recurve wooden bow drawn taut during windup!
    const bowBend = drawPull * 6 * s;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 3.5 * s;
    ctx.beginPath();
    ctx.moveTo(hx - 2 * s, -18 * s);
    ctx.quadraticCurveTo(hx - 14 * s, 0, hx - 2 * s, 18 * s);
    ctx.stroke();
    ctx.strokeStyle = '#bef264';
    ctx.lineWidth = 1.4 * s;
    ctx.beginPath();
    ctx.moveTo(hx - 2 * s, -18 * s);
    ctx.lineTo(hx + bowBend * 1.3, 0);
    ctx.lineTo(hx - 2 * s, 18 * s);
    ctx.stroke();
    if (!hideProjectile && unit.animState === 'windup') {
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.4 * s;
      ctx.beginPath();
      ctx.moveTo(hx + bowBend * 1.3, 0);
      ctx.lineTo(hx - 22 * s, 0);
      ctx.stroke();
      ctx.fillStyle = '#a3e635';
      ctx.beginPath();
      ctx.moveTo(hx - 27 * s, 0);
      ctx.lineTo(hx - 20 * s, -3.5 * s);
      ctx.lineTo(hx - 20 * s, 3.5 * s);
      ctx.closePath();
      ctx.fill();
    }
  } else if (cfg.weapon === 'boulder' && !hideProjectile) {
    if (unit.animState === 'windup' || unit.animState === 'idle' || unit.animState === 'walk') {
      drawRock(ctx, hx - 5 * s, -3 * s, 12 * s);
    }
  } else if (cfg.weapon === 'boomerang' && !hideProjectile) {
    if (unit.animState !== 'attack') {
      drawBoomerang(ctx, hx - 4 * s, 0, 8.5 * s, -0.35 + windup * 0.9);
    }
  } else if (cfg.weapon === 'spear' && !hideProjectile) {
    if (unit.animState !== 'attack') {
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.8 * s;
      ctx.beginPath();
      ctx.moveTo(hx + 18 * s, 2 * s);
      ctx.lineTo(hx - 24 * s, -2 * s);
      ctx.stroke();
      ctx.fillStyle = '#7dd3fc';
      ctx.strokeStyle = '#0369a1';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(hx - 31 * s, -2.5 * s);
      ctx.lineTo(hx - 21 * s, -6.5 * s);
      ctx.lineTo(hx - 21 * s, 1.5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (cfg.weapon === 'rifle' || cfg.weapon === 'cyber-rifle') {
    const kick = snap * 5.5 * s;
    const gunCol = cfg.weapon === 'cyber-rifle' ? '#334155' : '#3f3f46';
    ctx.fillStyle = gunCol;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(hx - 18 * s + kick, -4 * s, 26 * s, 7.5 * s, 2 * s);
    ctx.fill();
    ctx.stroke();
    if (cfg.weapon === 'cyber-rifle') {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(hx - 14 * s + kick, -2 * s, 14 * s, 2.8 * s);
    }
    if (snap > 0.25) {
      ctx.fillStyle = cfg.weapon === 'cyber-rifle' ? '#38bdf8' : '#fef08a';
      ctx.beginPath();
      ctx.ellipse(hx - 24 * s + kick, -0.5 * s, 9 * s * snap, 5 * s * snap, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (cfg.weapon === 'bazooka') {
    const kick = snap * 7 * s;
    ctx.fillStyle = '#4d7c0f';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(hx - 16 * s + kick, -7 * s, 40 * s, 11 * s, 3 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(hx - 4 * s + kick, -7 * s, 5 * s, 11 * s);
    if (snap > 0.2) {
      // Forward muzzle blast + rear backblast!
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(hx - 22 * s + kick, -1.5 * s, 8 * s * snap, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.arc(hx + 28 * s + kick, -1.5 * s, 9 * s * snap, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (cfg.weapon === 'twin-blaster') {
    const kick = snap * 6 * s;
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(hx - 18 * s + kick, -9 * s, 24 * s, 7 * s, 2 * s);
    ctx.roundRect(hx - 16 * s + kick, 2 * s, 24 * s, 7 * s, 2 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e879f9';
    ctx.fillRect(hx - 15 * s + kick, -7 * s, 12 * s, 2.5 * s);
    ctx.fillRect(hx - 13 * s + kick, 4 * s, 12 * s, 2.5 * s);
    if (snap > 0.25) {
      ctx.fillStyle = '#f5d0fe';
      ctx.beginPath();
      ctx.arc(hx - 22 * s + kick, -5.5 * s, 7 * s * snap, 0, Math.PI * 2);
      ctx.arc(hx - 20 * s + kick, 5.5 * s, 7 * s * snap, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (cfg.weapon === 'claw') {
    // Yeti jagged icy claws at wrist!
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2.6 * s;
    [-4, 0, 4].forEach((cy) => {
      ctx.beginPath();
      ctx.moveTo(hx, cy * s);
      ctx.lineTo(hx - 9 * s, (cy + 3) * s);
      ctx.stroke();
    });
  }

  ctx.restore(); // end weapon arm
  ctx.restore(); // end torso
}

// Articulated Camel + Rider Rig (4 alternating pacing legs, bobbing neck/head, rider bounce & throwing arm!)
function drawCamelRiderRig(ctx, unit, pose, hideProjectile = false) {
  const { s, hipDrop, legSwing, torsoTilt, windup, snap, armAngle } = pose;
  const phase = unit.stridePhase || 0;
  const legAlt = pose.moving ? Math.sin(phase + Math.PI * 0.5) * 0.45 : 0;
  const bodyY = -36 * s + hipDrop * 0.7;
  const outline = '#451a03';

  // Far legs
  drawJointedLeg(ctx, -18 * s, bodyY + 6 * s, -legSwing, 16 * s, 15 * s, 6 * s, '#b45309', '#78350f', outline);
  drawJointedLeg(ctx, 18 * s, bodyY + 6 * s, legAlt, 16 * s, 15 * s, 6 * s, '#b45309', '#78350f', outline);

  // Camel tail swishing
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 3 * s;
  ctx.beginPath();
  ctx.moveTo(26 * s, bodyY - 2 * s);
  ctx.quadraticCurveTo(36 * s, bodyY + 6 * s + Math.sin(phase) * 4 * s, 32 * s, bodyY + 14 * s);
  ctx.stroke();

  // Camel body & hump
  ctx.fillStyle = '#d97706';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(0, bodyY, 28 * s, 14 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Saddle blanket
  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.roundRect(-14 * s, bodyY - 14 * s, 28 * s, 16 * s, 6 * s);
  ctx.fill();
  ctx.stroke();

  // Near legs (diagonal pace offset!)
  drawJointedLeg(ctx, -14 * s, bodyY + 6 * s, legSwing, 16 * s, 15 * s, 6.5 * s, '#f59e0b', '#78350f', outline);
  drawJointedLeg(ctx, 14 * s, bodyY + 6 * s, -legAlt, 16 * s, 15 * s, 6.5 * s, '#f59e0b', '#78350f', outline);

  // Bobbing camel neck + head facing left!
  const neckBob = pose.moving ? Math.sin(phase + 0.8) * 0.12 : 0;
  ctx.save();
  ctx.translate(-22 * s, bodyY - 4 * s);
  ctx.rotate(-0.45 + neckBob);
  drawCapsuleLimb(ctx, 0, 0, -10 * s, -22 * s, 10 * s, '#f59e0b', outline);
  ctx.fillStyle = '#fbbf24';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(-18 * s, -24 * s, 11 * s, 6.5 * s, 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(-19 * s, -26 * s, 1.9 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rider mounted on saddle (bounces slightly delayed from camel body!)
  const riderBounce = pose.moving ? Math.abs(Math.sin(phase - 0.5)) * 3.5 * s : 0;
  ctx.save();
  ctx.translate(0, bodyY - 12 * s - riderBounce);
  ctx.rotate(torsoTilt * 0.85 + (unit.upperHingeAngle || 0));
  // Torso
  ctx.fillStyle = '#ea580c';
  ctx.strokeStyle = outline;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(-8 * s, -20 * s, 16 * s, 20 * s, 5 * s);
  ctx.fill();
  ctx.stroke();
  // Head + turban + scarf mask
  ctx.fillStyle = '#c2814c';
  ctx.beginPath();
  ctx.arc(0, -26 * s, 8 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.ellipse(0, -30 * s, 10 * s, 5.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c2410c';
  ctx.fillRect(-7.5 * s, -25 * s, 15 * s, 5 * s);
  // Rider boomerang throwing arm!
  ctx.save();
  ctx.translate(-2 * s, -16 * s);
  ctx.rotate(armAngle);
  drawCapsuleLimb(ctx, 0, 0, -21 * s, 0, 5.8 * s, '#c2814c', outline);
  if (!hideProjectile && unit.animState !== 'attack') {
    drawBoomerang(ctx, -24 * s, 0, 8 * s, -0.35 + windup * 0.9 - snap * 0.6);
  }
  ctx.restore();
  ctx.restore();
}

const RIG_CONFIGS = {
  'forest-archer': {
    upperLeg: 14, lowerLeg: 14, legW: 6.5, armW: 5.5, armLen: 22,
    torsoW: 16, torsoR: 5, headR: 8.5,
    skin: '#f1c27d', skinDark: '#d9a461',
    torso: '#15803d', chestAccent: '#78350f', capeColor: '#166534',
    pants: '#57534e', boot: '#451a03',
    headGear: 'feather', weapon: 'bow', offArmBase: 0.45,
  },
  'forest-brute': {
    upperLeg: 17, lowerLeg: 16, legW: 11, armW: 9.5, armLen: 30,
    torsoW: 28, torsoR: 8, headR: 11,
    skin: '#65a30d', skinDark: '#4d7c0f',
    torso: '#65a30d', chestAccent: '#78350f',
    pants: '#3f6212', boot: '#451a03',
    headGear: 'none', eyeColor: '#fef08a',
    weapon: 'boulder', offWeapon: 'club', offArmBase: 0.9, offWindup: -0.6,
  },
  'desert-assassin': {
    upperLeg: 15, lowerLeg: 14, legW: 6.2, armW: 5.5, armLen: 22,
    torsoW: 15, torsoR: 5, headR: 8.2,
    skin: '#c2814c', skinDark: '#a36738',
    torso: '#b91c1c', chestAccent: '#d97706', capeColor: '#991b1b',
    pants: '#d6d3d1', boot: '#451a03',
    headGear: 'turban', helmetColor: '#b91c1c', maskColor: '#7f1d1d',
    weapon: 'boomerang', offWeapon: 'knife', offArmBase: 0.55,
  },
  'snow-hunter': {
    upperLeg: 15, lowerLeg: 14, legW: 7, armW: 6, armLen: 24,
    torsoW: 18, torsoR: 6, headR: 8.8,
    skin: '#fed7aa', skinDark: '#d9a47a',
    torso: '#0284c7', chestAccent: '#f8fafc',
    pants: '#334155', boot: '#78350f',
    headGear: 'hood', weapon: 'spear', offWeapon: 'axe', offArmBase: 0.6,
  },
  'snow-yeti': {
    upperLeg: 17, lowerLeg: 17, legW: 12, armW: 10.5, armLen: 29,
    torsoW: 30, torsoR: 10, headR: 11.5,
    skin: '#e0f2fe', skinDark: '#bae6fd',
    torso: '#f8fafc', chestAccent: '#bae6fd',
    pants: '#cbd5e1', boot: '#38bdf8', outline: '#0c4a6e',
    headGear: 'yeti', backSpikes: true, eyeColor: '#38bdf8',
    weapon: 'claw', offArmBase: 0.75, offWindup: 0.7,
  },
  'military-commando': {
    upperLeg: 15, lowerLeg: 14, legW: 7, armW: 6, armLen: 23,
    torsoW: 18, torsoR: 5, headR: 8.8,
    skin: '#fdba74', skinDark: '#d99a5c',
    torso: '#4d7c0f', chestAccent: '#3f3f46', packColor: '#365314',
    pants: '#3f6212', boot: '#1c1917',
    headGear: 'helmet', helmetColor: '#3f6212', visorColor: '#1e293b',
    weapon: 'rifle', offArmBase: 0.5,
  },
  'military-bazooka': {
    upperLeg: 15, lowerLeg: 14, legW: 7.5, armW: 6.5, armLen: 22,
    torsoW: 19, torsoR: 5, headR: 8.8,
    skin: '#fdba74', skinDark: '#d99a5c',
    torso: '#3f6212', chestAccent: '#52525b', packColor: '#27272a',
    pants: '#365314', boot: '#1c1917',
    headGear: 'helmet', helmetColor: '#3f6212', visorColor: '#fb923c',
    weapon: 'bazooka', offArmBase: 0.65,
  },
  'city-cyber-soldier': {
    upperLeg: 15, lowerLeg: 14, legW: 6.8, armW: 6, armLen: 24,
    torsoW: 18, torsoR: 5, headR: 9,
    skin: '#334155', skinDark: '#1e293b',
    torso: '#1e293b', chestAccent: '#38bdf8', packColor: '#0f172a',
    pants: '#0f172a', boot: '#38bdf8',
    headGear: 'cyber', helmetColor: '#334155', visorColor: '#38bdf8',
    weapon: 'cyber-rifle', offArmBase: 0.45,
  },
  'city-heavy-enforcer': {
    upperLeg: 16, lowerLeg: 15, legW: 9, armW: 8, armLen: 24,
    torsoW: 24, torsoR: 7, headR: 9.8,
    skin: '#334155', skinDark: '#1e293b',
    torso: '#1e293b', chestAccent: '#e879f9', packColor: '#0f172a', thrusterGlow: '#e879f9',
    pants: '#0f172a', boot: '#c084fc',
    headGear: 'cyber', helmetColor: '#475569', visorColor: '#e879f9',
    weapon: 'twin-blaster', offArmBase: 0.55,
  },
};

/**
 * Draws an articulated multi-part enemy rig grounded strictly at (unit.x, groundBaseY + unit.y + hopY).
 * Supports crisp 90ms white silhouette hit flash via offscreen source-atop masking (never a rectangular box!).
 */
let _flashCanvas = null;
export function drawRiggedUnit(ctx, unit, groundBaseY, drawH = 76) {
  const pose = getRigLocalPose(unit, drawH);
  const footX = unit.x;
  const footY = groundBaseY + unit.y + (unit.hopY || 0);
  const rot = (unit.slopeAngle || 0) + (unit.fallAngle || 0);
  const isFlashing = (unit.hitFlashTimer || 0) > 0;

  // Ground contact shadow hugging the terrain slope
  ctx.save();
  ctx.globalAlpha = 0.42 * (unit.alpha ?? 1);
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(footX, groundBaseY + unit.y + 3, drawH * 0.34, 6, unit.slopeAngle || 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const renderBody = (targetCtx, ox, oy) => {
    targetCtx.save();
    targetCtx.translate(ox, oy);
    targetCtx.rotate(rot);
    if (unit.typeId === 'desert-camel-rider') {
      drawCamelRiderRig(targetCtx, unit, pose, false);
    } else {
      const cfg = RIG_CONFIGS[unit.typeId] || RIG_CONFIGS['forest-archer'];
      drawHumanoidRig(targetCtx, unit, pose, cfg, false);
    }
    targetCtx.restore();
  };

  if (isFlashing && typeof document !== 'undefined') {
    if (!_flashCanvas) {
      _flashCanvas = document.createElement('canvas');
      _flashCanvas.width = 200;
      _flashCanvas.height = 200;
    }
    const fctx = _flashCanvas.getContext('2d');
    if (fctx) {
      fctx.clearRect(0, 0, 200, 200);
      renderBody(fctx, 100, 150);
      fctx.globalCompositeOperation = 'source-atop';
      fctx.fillStyle = '#ffffff';
      fctx.fillRect(0, 0, 200, 200);
      fctx.globalCompositeOperation = 'source-over';

      ctx.save();
      ctx.globalAlpha = unit.alpha ?? 1;
      renderBody(ctx, footX, footY);
      ctx.globalAlpha = Math.min(1, unit.hitFlashTimer / 0.09) * 0.85 * (unit.alpha ?? 1);
      ctx.drawImage(_flashCanvas, footX - 100, footY - 150);
      ctx.restore();
      return;
    }
  }

  ctx.save();
  ctx.globalAlpha = unit.alpha ?? 1;
  renderBody(ctx, footX, footY);
  ctx.restore();
}
