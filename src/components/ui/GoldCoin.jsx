import { useEffect, useRef } from 'react';

// Shared helper: draw a 5-point star path centered at (0, 0)
function traceStar(ctx, outerR, innerR) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Draws a single solid 3D metallic gold coin at yaw angle `theta` (radians).
 * Pure Canvas2D cylinder extrusion — NEVER splits into two faces inside CSS
 * skew/transform ancestors, with moving milled edge reeds, beveled rim,
 * embossed star relief, dynamic specular glint, and subtle contact shadow.
 */
function drawCoin3D(ctx, canvasSize, theta, shadowOffset) {
  ctx.clearRect(0, 0, canvasSize, canvasSize);

  const cx = canvasSize / 2;
  const cy = canvasSize / 2 - shadowOffset * 0.5;
  const R = canvasSize * 0.4;
  const thickness = R * 0.28; // Substantial full-body 3D gold rim thickness!

  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const facingScale = Math.abs(cosT);
  const showBack = cosT < 0;
  // Offset of visible face center vs hidden back rim center along X axis
  const halfT = thickness * 0.5;
  const frontX = cx + sinT * halfT;
  const backX = cx - sinT * halfT;
  const rx = Math.max(0.6, R * facingScale);

  // 1. Subtle soft elliptical contact shadow under coin (widens when flat, narrows when edge-on)
  if (shadowOffset > 0.5) {
    ctx.save();
    const shRx = Math.max(R * 0.22, rx * 0.92 + Math.abs(sinT) * halfT * 0.85);
    const shRy = Math.max(1.2, R * 0.14);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + R + shadowOffset * 0.72, shRx, shRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Solid 3D cylindrical rim wall connecting back ellipse to front ellipse
  const minRimX = Math.min(frontX, backX);
  const maxRimX = Math.max(frontX, backX);
  const rimGrad = ctx.createLinearGradient(0, cy - R, 0, cy + R);
  rimGrad.addColorStop(0.0, '#78350f');
  rimGrad.addColorStop(0.14, '#fde047');
  rimGrad.addColorStop(0.32, '#fff9c4');
  rimGrad.addColorStop(0.52, '#d97706');
  rimGrad.addColorStop(0.76, '#f59e0b');
  rimGrad.addColorStop(0.92, '#b45309');
  rimGrad.addColorStop(1.0, '#451a03');

  // Draw solid outer dark contour behind the whole body first
  ctx.save();
  ctx.fillStyle = '#451a03';
  const outlinePad = Math.max(1.1, R * 0.075);
  ctx.beginPath();
  ctx.ellipse(backX, cy, rx + outlinePad, R + outlinePad, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(minRimX, cy - R - outlinePad, maxRimX - minRimX, (R + outlinePad) * 2);
  ctx.beginPath();
  ctx.ellipse(frontX, cy, rx + outlinePad, R + outlinePad, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Fill gold back edge cap & continuous side cylinder body
  ctx.save();
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.ellipse(backX, cy, rx, R, 0, 0, Math.PI * 2);
  ctx.fill();
  if (maxRimX - minRimX > 0.25) {
    ctx.fillRect(minRimX, cy - R, maxRimX - minRimX, R * 2);

    // Individual milled coin reed grooves wrapping around the curved 3D edge!
    const edgeSpan = maxRimX - minRimX;
    if (edgeSpan > 1.2) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(minRimX, cy - R, edgeSpan, R * 2);
      ctx.clip();

      // Carve curved horizontal milling ridges (bright highlight + dark groove)
      const grooveCount = 16;
      for (let i = 0; i <= grooveCount; i++) {
        // Wrap vertically on the visible curved edge using asin spacing for realism
        const frac = (i / grooveCount) * 2 - 1;
        const gy = cy + frac * R;
        const bright = i % 2 === 0;
        ctx.strokeStyle = bright ? 'rgba(255, 250, 200, 0.42)' : 'rgba(92, 34, 4, 0.48)';
        ctx.lineWidth = Math.max(0.75, (R * 2) / (grooveCount * 2.1));
        ctx.beginPath();
        ctx.moveTo(minRimX - 1, gy);
        ctx.lineTo(maxRimX + 1, gy);
        ctx.stroke();
      }
      // Curved rim specular band moving slightly with rotation angle
      const glintY = cy - R * (0.28 + Math.sin(theta * 2) * 0.14);
      const specGrad = ctx.createLinearGradient(0, glintY - R * 0.18, 0, glintY + R * 0.18);
      specGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      specGrad.addColorStop(0.5, 'rgba(255, 255, 235, 0.62)');
      specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = specGrad;
      ctx.fillRect(minRimX, glintY - R * 0.18, edgeSpan, R * 0.36);

      // Subtle dark vertical seam tint near edge turning away from light
      const seamAlpha = 0.22 * (1 - facingScale);
      if (seamAlpha > 0.02) {
        ctx.fillStyle = `rgba(69, 26, 3, ${seamAlpha})`;
        ctx.fillRect(minRimX, cy - R, edgeSpan, R * 2);
      }
      ctx.restore();
    }
  }
  ctx.restore();

  // 3. Draw ONLY the single viewer-facing gold coin face (skip when strictly edge-on < 0.8px)
  if (rx > 0.85) {
    ctx.save();
    ctx.translate(frontX, cy);
    ctx.scale(facingScale, 1);

    // Outer beveled rim face
    const lightShift = sinT * R * 0.32;
    const outerFaceGrad = ctx.createRadialGradient(-R * 0.28 + lightShift, -R * 0.32, R * 0.1, 0, 0, R * 1.05);
    outerFaceGrad.addColorStop(0.0, '#fff9c4');
    outerFaceGrad.addColorStop(0.35, '#facc15');
    outerFaceGrad.addColorStop(0.76, '#d97706');
    outerFaceGrad.addColorStop(1.0, '#92400e');
    ctx.fillStyle = outerFaceGrad;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();

    // Recessed inner groove ring
    const grooveR = R * 0.81;
    const innerRingGrad = ctx.createLinearGradient(-grooveR, -grooveR, grooveR, grooveR);
    innerRingGrad.addColorStop(0, '#92400e');
    innerRingGrad.addColorStop(0.5, '#fde047');
    innerRingGrad.addColorStop(1, '#78350f');
    ctx.fillStyle = innerRingGrad;
    ctx.beginPath();
    ctx.arc(0, 0, grooveR, 0, Math.PI * 2);
    ctx.fill();

    // Polished center medallion face (lightens/darkens subtly with yaw!)
    const medR = R * 0.72;
    const centerGrad = ctx.createRadialGradient(-R * 0.24 + lightShift, -R * 0.26, R * 0.08, 0, 0, medR * 1.15);
    const brightBoost = Math.pow(facingScale, 0.5);
    centerGrad.addColorStop(0.0, brightBoost > 0.65 ? '#fefce8' : '#fde68a');
    centerGrad.addColorStop(0.34, '#fde047');
    centerGrad.addColorStop(0.75, '#f59e0b');
    centerGrad.addColorStop(1.0, '#b45309');
    ctx.fillStyle = centerGrad;
    ctx.beginPath();
    ctx.arc(0, 0, medR, 0, Math.PI * 2);
    ctx.fill();

    // Fine inner bevel highlight arc
    ctx.strokeStyle = 'rgba(255, 251, 220, 0.72)';
    ctx.lineWidth = Math.max(0.8, R * 0.06);
    ctx.beginPath();
    ctx.arc(0, 0, medR * 0.94, Math.PI * 1.05, Math.PI * 1.72);
    ctx.stroke();

    // Embossed 3D center emblem: 5-point star on front, classic crossed tank-shield star / ring on back
    const embossDepth = (showBack ? -1 : 1) * Math.max(0.7, R * 0.055);
    ctx.save();
    // Dark recessed shadow underneath embossed emblem
    ctx.save();
    ctx.translate(sinT * R * 0.05, embossDepth * 0.95);
    traceStar(ctx, R * 0.44, R * 0.2);
    ctx.fillStyle = 'rgba(120, 53, 15, 0.52)';
    ctx.fill();
    ctx.restore();

    // Raised polished gold emblem face
    traceStar(ctx, R * 0.44, R * 0.2);
    const starGrad = ctx.createLinearGradient(-R * 0.3, -R * 0.35, R * 0.3, R * 0.35);
    starGrad.addColorStop(0, '#fffbeb');
    starGrad.addColorStop(0.45, '#fef08a');
    starGrad.addColorStop(1, '#d97706');
    ctx.fillStyle = starGrad;
    ctx.fill();
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = Math.max(0.65, R * 0.045);
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Subtle diagonal metallic shine sweep across face as coin turns
    const sweepPos = sinT * R * 1.35;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, medR, 0, Math.PI * 2);
    ctx.clip();
    const sheenGrad = ctx.createLinearGradient(sweepPos - R * 0.45, -R, sweepPos + R * 0.45, R);
    sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheenGrad.addColorStop(0.5, `rgba(255, 255, 240, ${0.42 * facingScale})`);
    sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();

    ctx.restore();
    ctx.restore();
  }
}

/**
 * Single solid full-body 3D metallic gold coin rendered on HiDPI Canvas2D.
 * Rotates slowly and smoothly (~5.2s per full turn) without ever splitting
 * into two faces inside skewed/transformed UI badges.
 */
export default function GoldCoin({ size = 24, spin = false, className = '' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pad = Math.ceil(size * 0.14); // Room for soft contact shadow & rim outline
    const total = size + pad;
    canvas.width = Math.round(total * dpr);
    canvas.height = Math.round(total * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!spin) {
      drawCoin3D(ctx, total, 0.24, pad * 0.35);
      return;
    }

    let rafId = 0;
    let lastNow = performance.now();
    let elapsedAccum = 0;
    const PERIOD_MS = 5200; // Smooth, slow, weighty 3D rotation!

    const tick = (now) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const dtMs = Math.min(50, Math.max(0, now - lastNow));
      lastNow = now;
      elapsedAccum = (elapsedAccum + dtMs) % PERIOD_MS;
      const theta = (elapsedAccum / PERIOD_MS) * Math.PI * 2;
      drawCoin3D(ctx, total, theta, pad * 0.35);
      rafId = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        lastNow = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(tick);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [size, spin]);

  const dim = size + Math.ceil(size * 0.14);
  return (
    <canvas
      ref={canvasRef}
      width={dim}
      height={dim}
      style={{ width: dim, height: dim }}
      className={`block shrink-0 pointer-events-none select-none ${className}`}
      aria-hidden="true"
    />
  );
}
