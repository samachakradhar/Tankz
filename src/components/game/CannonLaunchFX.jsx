import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

// Pixel-measured cannon bore openings & rear exhaust stacks for public/assets/tanks/tank1..5.png
// (normalized 0..1 relative to the rendered transparent image rectangle).
export const TANK_MUZZLE_ANCHORS = {
  1: { mx: 0.835, my: 0.375, ex: 0.155, ey: 0.56, angleDeg: -26 }, // Green Scout
  2: { mx: 0.905, my: 0.398, ex: 0.095, ey: 0.52, angleDeg: -26 }, // Blaze Raider
  3: { mx: 0.945, my: 0.395, ex: 0.125, ey: 0.625, angleDeg: -27 }, // Cyber Blaster
  4: { mx: 0.915, my: 0.382, ex: 0.088, ey: 0.562, angleDeg: -27 }, // Rocket Striker
  5: { mx: 0.882, my: 0.44, ex: 0.13, ey: 0.61, angleDeg: -26 }, // Supreme Juggernaut
};

function getRenderedContentRect(el) {
  const rect = el.getBoundingClientRect();
  const natW = el.naturalWidth || 0;
  const natH = el.naturalHeight || 0;
  if (!natW || !natH || rect.width === 0 || rect.height === 0) {
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  }
  // Account for `object-contain object-bottom` aspect fitting
  const imgAspect = natW / natH;
  const boxAspect = rect.width / rect.height;
  if (imgAspect > boxAspect) {
    const drawW = rect.width;
    const drawH = rect.width / imgAspect;
    return { left: rect.left, top: rect.bottom - drawH, width: drawW, height: drawH };
  }
  const drawH = rect.height;
  const drawW = rect.height * imgAspect;
  return { left: rect.left + (rect.width - drawW) * 0.5, top: rect.top, width: drawW, height: drawH };
}

function getMissileAccent(missileId) {
  const id = String(missileId || 'basic-small').toLowerCase();
  if (id === 'ice') return { core: '#f0f9ff', mid: '#38bdf8', spark: '#bae6fd' };
  if (id === 'electric') return { core: '#ffffff', mid: '#60a5fa', spark: '#fde047' };
  if (id === 'acid') return { core: '#fef9c3', mid: '#a3e635', spark: '#c084fc' };
  if (id === 'multi') return { core: '#fdf4ff', mid: '#e879f9', spark: '#38bdf8' };
  if (id === 'nuke') return { core: '#ffffff', mid: '#facc15', spark: '#fb923c' };
  return { core: '#fef9c3', mid: '#fb923c', spark: '#fde047' };
}

const CannonLaunchFX = forwardRef(function CannonLaunchFX(_, ref) {
  const canvasRef = useRef(null);
  const stateRef = useRef({
    rafId: 0,
    lastNow: 0,
    missiles: [],
    particles: [],
    rings: [],
    sprites: {},
    recoil: null, // { el, dirX, dirY, elapsed }
    shake: null, // { el, elapsed, mag }
  });

  useEffect(() => {
    const st = stateRef.current;
    const onVisibility = () => {
      if (document.hidden) {
        if (st.rafId) {
          cancelAnimationFrame(st.rafId);
          st.rafId = 0;
        }
      } else if (
        !st.rafId &&
        (st.missiles.length > 0 ||
          st.particles.length > 0 ||
          st.rings.length > 0 ||
          st.recoil ||
          st.shake)
      ) {
        ensureLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(st.rafId);
      st.rafId = 0;
      if (st.recoil?.el) st.recoil.el.style.transform = '';
      if (st.shake?.el) st.shake.el.style.transform = '';
    };
  }, []);

  const ensureSprite = (src) => {
    if (!src) return null;
    const st = stateRef.current;
    if (!st.sprites[src]) {
      const img = new Image();
      img.src = src;
      st.sprites[src] = img;
    }
    return st.sprites[src];
  };

  const ensureLoop = () => {
    const st = stateRef.current;
    if (st.rafId) return;
    st.lastNow = performance.now();

    const step = (now) => {
      if (document.hidden) {
        st.rafId = 0;
        return;
      }
      const canvas = canvasRef.current;
      if (!canvas) {
        st.rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - st.lastNow) / 1000));
      st.lastNow = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // === 1. Physical barrel recoil (-12px over 80ms -> spring-damper recovery over 200ms) ===
      if (st.recoil) {
        st.recoil.elapsed += dt;
        const t = st.recoil.elapsed;
        let offset = 0;
        let pitchDeg = 0;
        if (t < 0.08) {
          // Sudden heavy backward kick
          const p = t / 0.08;
          offset = -12 * Math.sin(p * Math.PI * 0.5);
          pitchDeg = -2.2 * Math.sin(p * Math.PI * 0.5);
        } else if (t < 0.36) {
          // Under-damped spring bounce back to 0 over ~200–280ms
          const s = t - 0.08;
          const decay = Math.exp(-15 * s);
          const osc = Math.cos(24 * s);
          offset = -12 * decay * osc;
          pitchDeg = -2.2 * decay * osc;
        } else {
          if (st.recoil.el) st.recoil.el.style.transform = '';
          st.recoil = null;
        }
        if (st.recoil?.el) {
          const rx = st.recoil.dirX * offset;
          const ry = st.recoil.dirY * offset;
          st.recoil.el.style.transform = `translate3d(${rx.toFixed(2)}px, ${ry.toFixed(2)}px, 0) rotate(${pitchDeg.toFixed(2)}deg)`;
        }
      }

      // === 2. Grounded camera shake decaying over 250ms ===
      if (st.shake) {
        st.shake.elapsed += dt;
        const t = st.shake.elapsed;
        if (t < 0.25) {
          const falloff = (1 - t / 0.25) ** 2;
          const sx = Math.sin(t * 145) * st.shake.mag * falloff;
          const sy = Math.cos(t * 118 + 1.1) * (st.shake.mag * 0.65) * falloff;
          if (st.shake.el) {
            st.shake.el.style.transform = `translate3d(${sx.toFixed(2)}px, ${sy.toFixed(2)}px, 0)`;
          }
        } else {
          if (st.shake.el) st.shake.el.style.transform = '';
          st.shake = null;
        }
      }

      // === 3. Physical Missile Projectiles Accelerating Into Upper-Right Sky ===
      for (let i = st.missiles.length - 1; i >= 0; i--) {
        const m = st.missiles[i];
        m.age += dt;
        const ang = Math.atan2(m.vy, m.vx);
        const ax = Math.cos(ang) * m.accel;
        const ay = Math.sin(ang) * m.accel;
        m.vx += ax * dt;
        m.vy += (ay + m.gravity) * dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;

        const curAng = Math.atan2(m.vy, m.vx);
        const cosA = Math.cos(curAng);
        const sinA = Math.sin(curAng);
        const halfLen = m.drawW * 0.42;
        const rearX = m.x - cosA * halfLen;
        const rearY = m.y - sinA * halfLen;

        // Continuous dense bubbly exhaust smoke, sparks, embers & comic smoke rings from rear nozzle!
        const speedNorm = Math.min(2.2, Math.hypot(m.vx, m.vy) / 500);
        for (let s = 0; s < 2; s++) {
          const spread = (Math.random() - 0.5) * 34;
          const greyShade = Math.random() < 0.45 ? '#475569' : Math.random() < 0.78 ? '#94a3b8' : '#e2e8f0';
          st.particles.push({
            kind: 'smoke',
            x: rearX + (Math.random() - 0.5) * 8,
            y: rearY + (Math.random() - 0.5) * 8,
            vx: -cosA * (60 + Math.random() * 85) - sinA * spread,
            vy: -sinA * (60 + Math.random() * 85) + cosA * spread - 12,
            r: 8 + Math.random() * 9,
            rGrow: 34 + Math.random() * 14,
            color: greyShade,
            stroke: '#1e293b',
            alpha: 0.78,
            life: 0,
            maxLife: 0.55 + Math.random() * 0.35,
            gravity: -28,
          });
        }
        // Fiery sparks & flying embers
        for (let k = 0; k < 2; k++) {
          const spAng = curAng + Math.PI + (Math.random() - 0.5) * 0.9;
          const spSpd = 120 + Math.random() * 190 * speedNorm;
          st.particles.push({
            kind: 'spark',
            x: rearX,
            y: rearY,
            vx: Math.cos(spAng) * spSpd,
            vy: Math.sin(spAng) * spSpd,
            r: 2 + Math.random() * 2,
            color: k === 0 ? m.accent.core : m.accent.spark,
            alpha: 1,
            life: 0,
            maxLife: 0.24 + Math.random() * 0.22,
            gravity: 260,
          });
        }
        // Expanding comic smoke rings left in the air!
        m.ringTimer -= dt;
        if (m.ringTimer <= 0) {
          m.ringTimer = 0.055;
          st.rings.push({
            x: rearX,
            y: rearY,
            angle: curAng + Math.PI * 0.5,
            r: 7,
            maxR: 28 + Math.random() * 10,
            color: m.age < 0.14 ? '#fef08a' : '#e2e8f0',
            alpha: m.age < 0.14 ? 0.85 : 0.62,
            life: 0,
            maxLife: 0.34,
          });
        }

        // Draw roaring incandescent propulsion jet fire directly at missile rear nozzle
        const flicker = 0.82 + Math.sin(m.age * 78) * 0.22;
        const jetLen = (48 + speedNorm * 22) * flicker * m.scale;
        const jetW = 14 * m.scale;
        ctx.save();
        ctx.translate(rearX, rearY);
        ctx.rotate(curAng);

        // Outer flickering orange-amber flame tongue
        const outerGrad = ctx.createLinearGradient(0, 0, -jetLen * 1.15, 0);
        outerGrad.addColorStop(0, m.accent.mid);
        outerGrad.addColorStop(0.55, '#f97316');
        outerGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = outerGrad;
        ctx.beginPath();
        ctx.moveTo(4, -jetW * 0.62);
        ctx.quadraticCurveTo(-jetLen * 0.55, -jetW * 0.95 * flicker, -jetLen * 1.15, Math.sin(m.age * 62) * 5);
        ctx.quadraticCurveTo(-jetLen * 0.55, jetW * 0.95 * flicker, 4, jetW * 0.62);
        ctx.closePath();
        ctx.fill();

        // Bright incandescent yellow-white flame core
        const coreGrad = ctx.createLinearGradient(2, 0, -jetLen * 0.58, 0);
        coreGrad.addColorStop(0, '#ffffff');
        coreGrad.addColorStop(0.5, m.accent.core);
        coreGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.moveTo(4, -jetW * 0.34);
        ctx.quadraticCurveTo(-jetLen * 0.3, -jetW * 0.42, -jetLen * 0.58, 0);
        ctx.quadraticCurveTo(-jetLen * 0.3, jetW * 0.42, 4, jetW * 0.34);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Draw physical missile sprite oriented along trajectory!
        const spr = m.sprite;
        ctx.save();
        ctx.translate(m.x, m.y);
        ctx.rotate(curAng);
        if (spr && spr.complete && spr.naturalWidth > 0) {
          const aspect = spr.naturalHeight / Math.max(1, spr.naturalWidth);
          const drawW = m.drawW;
          const drawH = drawW * aspect;
          ctx.drawImage(spr, -drawW * 0.52, -drawH * 0.5, drawW, drawH);
        } else {
          // Crisp fallback rocket body
          ctx.fillStyle = m.accent.mid;
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.roundRect(-22, -8, 44, 16, 6);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();

        // Remove once missile exits screen naturally into upper-right sky
        if (m.x > w + 220 || m.y < -220 || m.x < -220 || m.y > h + 220 || m.age > 2.4) {
          st.missiles.splice(i, 1);
        }
      }

      // === 4. Smoke Rings ===
      for (let i = st.rings.length - 1; i >= 0; i--) {
        const rg = st.rings[i];
        rg.life += dt;
        if (rg.life >= rg.maxLife) {
          st.rings.splice(i, 1);
          continue;
        }
        const p = rg.life / rg.maxLife;
        const r = rg.r + p * (rg.maxR - rg.r);
        ctx.save();
        ctx.translate(rg.x, rg.y);
        ctx.rotate(rg.angle);
        ctx.globalAlpha = (1 - p) * rg.alpha;
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = Math.max(1, (1 - p) * 5.5);
        ctx.beginPath();
        ctx.ellipse(0, 0, r, r * 0.42, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // === 5. Dense Bubbly Muzzle Smoke, Fireballs, Dust & Burning Sparks ===
      for (let i = st.particles.length - 1; i >= 0; i--) {
        const pt = st.particles[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          st.particles.splice(i, 1);
          continue;
        }
        const p = pt.life / pt.maxLife;
        pt.vy += (pt.gravity || 0) * dt;
        pt.vx *= Math.pow(pt.kind === 'smoke' || pt.kind === 'fireball' ? 0.92 : 0.985, dt * 60);
        pt.vy *= Math.pow(pt.kind === 'smoke' || pt.kind === 'fireball' ? 0.92 : 0.985, dt * 60);
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;

        ctx.save();
        const fade = pt.kind === 'fireball' ? (1 - p) * (1 - p * 0.4) : 1 - p;
        ctx.globalAlpha = Math.max(0, fade * pt.alpha);
        if (pt.kind === 'spark') {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = pt.r;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x - pt.vx * 0.032, pt.y - pt.vy * 0.032);
          ctx.stroke();
        } else {
          const rad = pt.r + p * (pt.rGrow || 0);
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
          ctx.fill();
          if (pt.kind === 'smoke' && pt.stroke) {
            ctx.globalAlpha = Math.max(0, fade * pt.alpha * 0.35);
            ctx.strokeStyle = pt.stroke;
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // Stop animation loop when idle (0% background CPU!)
      if (
        st.missiles.length > 0 ||
        st.particles.length > 0 ||
        st.rings.length > 0 ||
        st.recoil ||
        st.shake
      ) {
        st.rafId = requestAnimationFrame(step);
      } else {
        st.rafId = 0;
      }
    };

    st.rafId = requestAnimationFrame(step);
  };

  useImperativeHandle(ref, () => ({
    fire({
      tankEl,
      recoilEl = null,
      shakeEl = null,
      tankIndex = 1,
      missileId = 'basic-small',
      missileImage = '/assets/vfx/basic-small.webp',
      angleDeg = null,
    }) {
      if (!tankEl) return;
      const rect = getRenderedContentRect(tankEl);
      if (rect.width <= 0 || rect.height <= 0) return;

      const anchor = TANK_MUZZLE_ANCHORS[tankIndex] || TANK_MUZZLE_ANCHORS[1];
      const launchDeg = angleDeg ?? anchor.angleDeg ?? -26;
      const rad = (launchDeg * Math.PI) / 180;
      const cosA = Math.cos(rad);
      const sinA = Math.sin(rad);

      const muzzleX = rect.left + rect.width * anchor.mx;
      const muzzleY = rect.top + rect.height * anchor.my;
      const exhaustX = rect.left + rect.width * anchor.ex;
      const exhaustY = rect.top + rect.height * anchor.ey;
      const accent = getMissileAccent(missileId);
      const sizeScale = Math.max(0.72, Math.min(1.2, rect.width / 360));

      const st = stateRef.current;
      // Cap particle pools gently for rock-solid 60 FPS on mobile PWAs
      if (st.particles.length > 260) st.particles.splice(0, st.particles.length - 260);
      if (st.rings.length > 48) st.rings.splice(0, st.rings.length - 48);

      // 1. Physical barrel recoil (-12px backward along aim vector -> spring damper recovery!)
      if (recoilEl) {
        st.recoil = { el: recoilEl, dirX: cosA, dirY: sinA, elapsed: 0 };
      }

      // 2. Grounded camera shake decaying over 250ms (heavier for higher tier tanks / Nuke!)
      if (shakeEl) {
        const shakeMag = missileId === 'nuke' ? 11 : tankIndex >= 4 ? 9 : 6.5;
        st.shake = { el: shakeEl, elapsed: 0, mag: shakeMag };
      }

      // 3. Heavy bubbly muzzle blast right at the cannon pipe tip (NO full-screen overlay!)
      for (let f = 0; f < 10; f++) {
        const spread = (Math.random() - 0.5) * 0.95;
        const spd = (55 + Math.random() * 140) * sizeScale;
        st.particles.push({
          kind: 'fireball',
          x: muzzleX + cosA * 6,
          y: muzzleY + sinA * 6,
          vx: Math.cos(rad + spread) * spd,
          vy: Math.sin(rad + spread) * spd,
          r: (11 + Math.random() * 12) * sizeScale,
          rGrow: (20 + Math.random() * 16) * sizeScale,
          color: f < 3 ? '#fef9c3' : f < 7 ? accent.mid : '#ea580c',
          alpha: 0.95,
          life: 0,
          maxLife: 0.16 + Math.random() * 0.14,
          gravity: -25,
        });
      }
      // Dense billowing grey combustion smoke cloud at muzzle
      for (let s = 0; s < 11; s++) {
        const spread = (Math.random() - 0.5) * 1.35;
        const spd = (40 + Math.random() * 115) * sizeScale;
        st.particles.push({
          kind: 'smoke',
          x: muzzleX + (Math.random() - 0.5) * 10,
          y: muzzleY + (Math.random() - 0.5) * 10,
          vx: Math.cos(rad + spread) * spd,
          vy: Math.sin(rad + spread) * spd - 14,
          r: (12 + Math.random() * 11) * sizeScale,
          rGrow: (28 + Math.random() * 18) * sizeScale,
          color: s % 3 === 0 ? '#475569' : s % 3 === 1 ? '#94a3b8' : '#e2e8f0',
          stroke: '#0f172a',
          alpha: 0.82,
          life: 0,
          maxLife: 0.48 + Math.random() * 0.34,
          gravity: -30,
        });
      }
      // Scattered burning muzzle sparks
      for (let k = 0; k < 20; k++) {
        const spread = (Math.random() - 0.5) * 1.1;
        const spd = (190 + Math.random() * 340) * sizeScale;
        st.particles.push({
          kind: 'spark',
          x: muzzleX,
          y: muzzleY,
          vx: Math.cos(rad + spread) * spd,
          vy: Math.sin(rad + spread) * spd,
          r: 2.2 + Math.random() * 2.2,
          color: k % 3 === 0 ? '#ffffff' : k % 2 === 0 ? '#fde047' : '#fb923c',
          alpha: 1,
          life: 0,
          maxLife: 0.25 + Math.random() * 0.26,
          gravity: 340,
        });
      }
      // Two crisp expanding smoke rings popping right off the muzzle
      st.rings.push({
        x: muzzleX + cosA * 10,
        y: muzzleY + sinA * 10,
        angle: rad + Math.PI * 0.5,
        r: 10 * sizeScale,
        maxR: 46 * sizeScale,
        color: '#fef08a',
        alpha: 0.92,
        life: 0,
        maxLife: 0.24,
      });
      st.rings.push({
        x: muzzleX + cosA * 4,
        y: muzzleY + sinA * 4,
        angle: rad + Math.PI * 0.5,
        r: 8 * sizeScale,
        maxR: 34 * sizeScale,
        color: '#e2e8f0',
        alpha: 0.72,
        life: 0,
        maxLife: 0.38,
      });

      // 4. Localized exhaust pipe smoke & beneath-tracks dust puffs kicking up on launch!
      for (let e = 0; e < 7; e++) {
        st.particles.push({
          kind: 'smoke',
          x: exhaustX + (Math.random() - 0.5) * 12,
          y: exhaustY + (Math.random() - 0.5) * 8,
          vx: (-55 - Math.random() * 65) * sizeScale,
          vy: (-28 - Math.random() * 36) * sizeScale,
          r: (9 + Math.random() * 8) * sizeScale,
          rGrow: 24 * sizeScale,
          color: e % 2 === 0 ? '#94a3b8' : '#e2e8f0',
          stroke: '#334155',
          alpha: 0.7,
          life: 0,
          maxLife: 0.48 + Math.random() * 0.3,
          gravity: -24,
        });
      }
      for (let d = 0; d < 10; d++) {
        const isRear = d < 6;
        const dx = isRear
          ? rect.left + rect.width * (0.1 + Math.random() * 0.24)
          : rect.left + rect.width * (0.62 + Math.random() * 0.25);
        st.particles.push({
          kind: 'smoke',
          x: dx,
          y: rect.bottom - 14 - Math.random() * 8,
          vx: (isRear ? -85 - Math.random() * 75 : 30 + Math.random() * 55) * sizeScale,
          vy: (-18 - Math.random() * 28) * sizeScale,
          r: (10 + Math.random() * 9) * sizeScale,
          rGrow: 20 * sizeScale,
          color: d % 2 === 0 ? '#d6d3d1' : '#fde68a',
          stroke: '#78716c',
          alpha: 0.58,
          life: 0,
          maxLife: 0.46 + Math.random() * 0.28,
          gravity: 16,
        });
      }

      // 5. Spawn physical moving missile sprite right at the exact muzzle bore!
      const baseSpeed = missileId === 'nuke' ? 210 : missileId === 'heavy' ? 230 : 280;
      st.missiles.push({
        x: muzzleX,
        y: muzzleY,
        vx: cosA * baseSpeed,
        vy: sinA * baseSpeed,
        accel: missileId === 'nuke' ? 1150 : 1480,
        gravity: missileId === 'nuke' ? 140 : 185,
        drawW: (missileId === 'nuke' ? 88 : missileId === 'heavy' ? 78 : 68) * sizeScale,
        scale: sizeScale,
        accent,
        sprite: ensureSprite(missileImage),
        age: 0,
        ringTimer: 0.025,
      });

      ensureLoop();
    },
  }));

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-30 h-full w-full"
    />
  );
});

export default CannonLaunchFX;
