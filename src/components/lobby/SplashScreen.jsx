import { useEffect, useState } from 'react';

const DURATION_MS = 2500;

export default function SplashScreen({ onComplete }) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;
    let doneTimer = 0;
    const start = performance.now();

    const tick = (now) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / DURATION_MS);
      // Smooth ease-out curve that feels brisk and polished
      const eased = 1 - Math.pow(1 - t, 2.1);
      setProgress(Math.round(eased * 100));

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        doneTimer = window.setTimeout(() => {
          onComplete?.();
        }, 160);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (doneTimer) clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-slate-900 via-sky-950 to-slate-950">
      {/* Soft radial glow & subtle drifting light orbs */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(251,191,36,0.22) 0%, rgba(56,189,248,0.14) 30%, rgba(15,23,42,0) 68%)',
        }}
      />
      <div className="pointer-events-none absolute inset-0 opacity-20">
        <div className="absolute -bottom-16 -left-12 w-96 h-52 rounded-full bg-emerald-500/40 blur-3xl" />
        <div className="absolute -bottom-12 right-0 w-96 h-52 rounded-full bg-amber-400/35 blur-3xl" />
      </div>

      {/* Subtle silhouette hill strip at bottom */}
      <svg
        className="pointer-events-none absolute bottom-0 left-0 w-full h-24 md:h-32 opacity-30"
        viewBox="0 0 1200 160"
        preserveAspectRatio="none"
      >
        <path
          d="M0,100 Q180,35 360,92 T740,78 T1060,98 T1200,72 L1200,160 L0,160 Z"
          fill="#0f172a"
        />
      </svg>

      {/* Main Centered Logo */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 float-slow">
        <div className="relative">
          <h1
            className="font-display uppercase tracking-wider tkp-metallic leading-none select-none"
            style={{ fontSize: 'clamp(3.4rem, 12.5vw, 7.2rem)' }}
          >
            Tankz
          </h1>
          {/* Crisp little star gleam */}
          <span
            className="pointer-events-none absolute -top-2 -right-5 text-yellow-200 animate-pulse"
            style={{ fontSize: 'clamp(1.2rem, 3vw, 2.2rem)' }}
          >
            ✦
          </span>
        </div>

        <p
          className="font-ui font-bold lowercase tracking-[0.22em] sm:tracking-[0.28em] text-sky-100 mt-1 drop-shadow-[0_3px_0_rgba(15,23,42,0.95)] whitespace-nowrap"
          style={{
            fontSize: 'clamp(0.95rem, 2.6vw, 1.5rem)',
            paddingLeft: '0.24em',
          }}
        >
          made by chakri
        </p>

        {/* Smooth animated loading bar */}
        <div className="mt-7 md:mt-10 w-[min(78vw,380px)]">
          <div className="relative h-6 rounded-full bg-slate-950/90 border-[3px] border-sky-200/40 p-1 shadow-[0_6px_24px_rgba(0,0,0,0.45)] overflow-hidden">
            <div
              className="h-full rounded-full tkp-shine transition-[width] duration-75 ease-out"
              style={{
                width: `${Math.max(4, progress)}%`,
                background:
                  'linear-gradient(90deg, #22c55e 0%, #fde047 55%, #f97316 100%)',
                boxShadow: '0 0 16px rgba(253, 224, 71, 0.7)',
              }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-xs md:text-sm font-bold tracking-wider uppercase text-sky-200/90 px-1">
            <span>Loading Tanks...</span>
            <span className="font-display text-amber-300 tabular-nums">
              {progress}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
