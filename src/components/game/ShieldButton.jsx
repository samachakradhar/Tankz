import { useEffect, useRef } from 'react';

const READY_FRAMES = [12, 13, 14, 15, 14, 13];
const ACTIVE_FRAMES = [5, 7, 9, 11, 12, 13, 14, 15];

export default function ShieldButton({
  activeLeft = 0,
  duration = 30,
  cooldownLeft = 0,
  cooldownMax = 60,
  onActivate,
}) {
  const canvasRef = useRef(null);
  const imgRef = useRef(null);
  const isActive = activeLeft > 0;
  const isReady = !isActive && cooldownLeft <= 0;
  const stateRef = useRef({ isActive, isReady });
  stateRef.current = { isActive, isReady };

  useEffect(() => {
    const img = new Image();
    img.src = '/assets/vfx/shield-dome-sheet.webp';
    imgRef.current = img;
    let rafId = 0;
    const start = performance.now();
    let lastDraw = 0;
    const ctx = canvasRef.current?.getContext('2d') || null;

    const draw = (now) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      // Sprite animation runs at 3.2–7.5 FPS, so throttle redraws to ~12.5 FPS
      // to keep mobile GPU/CPU free for silky 60 FPS gameplay!
      if (now - lastDraw >= 80) {
        lastDraw = now;
        const canvas = canvasRef.current;
        const sheet = imgRef.current;
        const drawCtx = ctx || canvas?.getContext('2d');
        if (canvas && drawCtx && sheet && sheet.complete && sheet.naturalWidth > 0) {
          const w = canvas.width;
          const h = canvas.height;
          drawCtx.clearRect(0, 0, w, h);

          const { isActive: act, isReady: rdy } = stateRef.current;
          const elapsed = (now - start) / 1000;
          const seq = act ? ACTIVE_FRAMES : READY_FRAMES;
          const fps = act ? 7.5 : 3.2;
          const fIdx = rdy || act ? seq[Math.floor(elapsed * fps) % seq.length] : 14;
          const col = fIdx % 4;
          const row = Math.floor(fIdx / 4);
          const sw = sheet.naturalWidth / 4;
          const sh = sheet.naturalHeight / 4;

          drawCtx.save();
          drawCtx.globalAlpha = act ? 1 : rdy ? 0.96 : 0.34;
          // Center dome tightly inside the circular button lens
          const drawW = w * 1.1;
          const drawH = drawW * (sh / sw);
          const dx = (w - drawW) / 2;
          const dy = (h - drawH) / 2 + h * 0.03;
          drawCtx.drawImage(sheet, col * sw, row * sh, sw, sh, dx, dy, drawW, drawH);
          drawCtx.restore();
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        rafId = requestAnimationFrame(draw);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(draw);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const ringFrac = isActive
    ? Math.max(0, Math.min(1, activeLeft / Math.max(1, duration)))
    : cooldownLeft > 0
    ? Math.max(0, Math.min(1, 1 - cooldownLeft / Math.max(1, cooldownMax)))
    : 1;
  const dashOffset = circumference * (1 - ringFrac);

  return (
    <button
      type="button"
      onPointerDown={(e) => {
        // Trigger immediately on multi-touch even while holding Left/Right move pedal!
        e.stopPropagation();
        onActivate?.();
      }}
      onClick={(e) => {
        if (e.detail === 0) onActivate?.();
      }}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={
        isActive
          ? `Shield active ${Math.ceil(activeLeft)} seconds`
          : isReady
          ? 'Activate 30 second shield (Key E)'
          : `Shield reloading ${Math.ceil(cooldownLeft)} seconds`
      }
      style={{ touchAction: 'none', userSelect: 'none' }}
      className={`hud-shield-btn touch-control relative z-10 flex h-14 w-14 sm:h-16 sm:w-16 md:h-[70px] md:w-[70px] shrink-0 items-center justify-center rounded-full border-[2.5px] bg-[#041426]/95 overflow-hidden transition-transform duration-150 ${
        isActive
          ? 'border-cyan-200 ring-2 ring-cyan-400/90 shadow-[0_0_22px_rgba(34,211,238,0.85)] cursor-default'
          : isReady
          ? 'border-sky-300 ring-2 ring-sky-400/70 shadow-[0_0_18px_rgba(56,189,248,0.65)] hover:scale-105 active:scale-90 cursor-pointer'
          : 'border-slate-600 shadow-[0_4px_12px_rgba(0,0,0,0.65)] opacity-90 cursor-not-allowed'
      }`}
    >
      {/* Subtle radial core glow inside lens */}
      <span
        className="pointer-events-none absolute inset-1 rounded-full"
        style={{
          background: isActive
            ? 'radial-gradient(circle, rgba(34,211,238,0.42) 0%, rgba(2,6,23,0) 72%)'
            : isReady
            ? 'radial-gradient(circle, rgba(56,189,248,0.28) 0%, rgba(2,6,23,0) 72%)'
            : 'none',
        }}
      />

      {/* Exact 16-frame shield dome animated cleanly inside the circle */}
      <canvas
        ref={canvasRef}
        width={96}
        height={96}
        className="pointer-events-none relative z-10 h-[88%] w-[88%]"
      />

      {/* Circular SVG progress / cooldown ring */}
      <svg
        viewBox="0 0 60 60"
        className="pointer-events-none absolute inset-0 z-20 h-full w-full -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="30"
          cy="30"
          r={radius}
          fill="none"
          stroke="rgba(15,23,42,0.65)"
          strokeWidth="4"
        />
        <circle
          cx="30"
          cy="30"
          r={radius}
          fill="none"
          stroke={isActive ? '#22d3ee' : isReady ? '#7dd3fc' : '#f59e0b'}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 120ms linear' }}
        />
      </svg>

      {/* Shortcut key badge (desktop/laptop only — hidden on touch screens) */}
      <span className="kbd-hint pointer-events-none absolute top-1 left-2 z-30 rounded bg-black/75 px-1 py-[1px] font-display text-[6.5px] sm:text-[7.5px] text-cyan-200 leading-none border border-white/15">
        E
      </span>

      {/* Live timer overlay */}
      {isActive ? (
        <span className="pointer-events-none absolute bottom-1 z-30 rounded-full border border-cyan-200/70 bg-slate-950/90 px-1.5 py-[1px] font-display text-[8px] sm:text-[9px] text-cyan-200 tabular-nums leading-none shadow">
          {Math.ceil(activeLeft)}s
        </span>
      ) : cooldownLeft > 0 ? (
        <span className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center font-display text-xs sm:text-sm text-amber-200 tabular-nums drop-shadow-[0_2px_4px_#000]">
          {Math.ceil(cooldownLeft)}s
        </span>
      ) : (
        <span className="pointer-events-none absolute bottom-1 z-30 rounded-full border border-sky-300/60 bg-slate-950/88 px-1.5 py-[1px] font-display text-[6.5px] sm:text-[7.5px] text-sky-200 uppercase leading-none tracking-wider">
          30s
        </span>
      )}
    </button>
  );
}
