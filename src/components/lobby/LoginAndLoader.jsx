import { useEffect, useState } from 'react';
import { soundManager } from '../../utils/soundManager';
import { enterLandscapeFullscreen, isCoarseMobile } from '../../utils/mobileFullscreen';

const STORAGE_KEY_NAME = 'tkp_player_name';

export default function LoginAndLoader({ onEnterLobby }) {
  const [progress, setProgress] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [playerName, setPlayerName] = useState(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY_NAME) || '';
    } catch {
      return '';
    }
  });

  const statusText =
    progress < 35
      ? 'Loading Battlefield...'
      : progress < 70
      ? 'Fueling Tanks...'
      : progress < 100
      ? 'Arming Missiles...'
      : 'Ready for Battle!';

  useEffect(() => {
    let doneTimer = 0;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          window.clearInterval(timer);
          doneTimer = window.setTimeout(() => setLoaded(true), 280);
          return 100;
        }
        return prev + 2;
      });
    }, 45);
    return () => {
      window.clearInterval(timer);
      if (doneTimer) window.clearTimeout(doneTimer);
    };
  }, []);

  const handleLogin = (name) => {
    soundManager.unlock();
    soundManager.playClick();
    if (isCoarseMobile()) {
      enterLandscapeFullscreen();
    }
    const finalName = name.trim() || 'Commander';
    try {
      window.localStorage.setItem(STORAGE_KEY_NAME, finalName);
    } catch {
      // Ignore storage errors
    }
    onEnterLobby(finalName);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    handleLogin(playerName);
  };

  return (
    <div className="relative flex h-dvh w-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-slate-950 via-slate-900 to-zinc-950 text-white select-none safe-pad">
      {/* Subtle animated radar/grid background */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(250,204,21,0.14),transparent_62%)]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      {/* Compact-safe Logo */}
      <div className="relative z-10 flex flex-col items-center shrink-0">
        <h1
          className="font-display bg-gradient-to-b from-yellow-200 via-amber-400 to-orange-600 bg-clip-text font-black tracking-widest text-transparent drop-shadow-[0_6px_20px_rgba(245,158,11,0.45)] leading-none"
          style={{ fontSize: 'clamp(3.2rem, 11vw, 5.8rem)' }}
        >
          Tankz
        </h1>
        <span
          className="mt-1 font-bold tracking-[0.22em] sm:tracking-[0.28em] text-amber-200/90 lowercase pl-[0.22em] sm:pl-[0.28em] whitespace-nowrap"
          style={{ fontSize: 'clamp(0.85rem, 2.2vw, 1.2rem)' }}
        >
          made by chakri
        </span>
      </div>

      {/* Loading Phase */}
      {!loaded ? (
        <div className="relative z-10 mt-6 sm:mt-8 flex w-72 sm:w-96 max-w-[88vw] flex-col items-center shrink-0">
          <div className="relative h-5 w-full overflow-hidden rounded-full border-2 border-amber-400/50 bg-slate-800/90 shadow-[0_0_20px_rgba(245,158,11,0.22)]">
            <div
              className="relative h-full rounded-full bg-gradient-to-r from-orange-500 via-amber-400 to-yellow-300 transition-all duration-100 ease-out overflow-hidden"
              style={{ width: `${Math.max(4, progress)}%` }}
            >
              {/* Moving glossy sheen */}
              <div className="animate-shimmer absolute inset-0 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.58),transparent)]" />
            </div>
          </div>

          <div className="mt-2 flex w-full items-center justify-between text-xs font-bold tracking-wider text-amber-100/90">
            <span>{statusText}</span>
            <span className="font-display text-amber-300 tabular-nums">
              {progress}%
            </span>
          </div>
        </div>
      ) : (
        /* Login / Start Phase — sized cleanly for both mobile landscape and desktop */
        <form
          onSubmit={handleSubmit}
          className="modal-pop relative z-10 mt-4 sm:mt-6 flex w-[min(90vw,390px)] flex-col items-center gap-2.5 sm:gap-3.5 rounded-2xl border border-amber-400/35 bg-slate-900/82 p-4 sm:p-5 shadow-[0_12px_40px_rgba(0,0,0,0.6)] backdrop-blur-md shrink-0"
        >
          <input
            type="text"
            maxLength={14}
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            placeholder="Enter Commander Name..."
            aria-label="Commander Name"
            className="w-full rounded-xl border-2 border-slate-700 bg-slate-950/90 px-4 py-2.5 sm:py-3 text-center text-sm font-bold tracking-wide text-white placeholder-slate-400 outline-none transition focus:border-amber-400 focus:shadow-[0_0_12px_rgba(251,191,36,0.35)]"
            style={{ userSelect: 'text', WebkitUserSelect: 'text', touchAction: 'auto' }}
          />

          {/* Main 3D Arcade Play / Login Button */}
          <button
            type="submit"
            className="group relative w-full overflow-hidden rounded-xl border-b-4 border-orange-800 bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 py-2.5 sm:py-3.5 font-display text-base sm:text-lg font-black tracking-wider text-slate-950 shadow-[0_6px_25px_rgba(245,158,11,0.5)] transition-all duration-150 hover:scale-[1.02] hover:brightness-110 active:translate-y-1 active:border-b-0 cursor-pointer"
          >
            <span className="relative z-10">ENTER BATTLE</span>
            <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 skew-x-[-20deg] bg-white/40" />
          </button>

          {/* Secondary Guest Button */}
          <button
            type="button"
            onClick={() => handleLogin('Guest')}
            className="w-full rounded-xl border border-slate-600 bg-slate-800/85 py-2 sm:py-2.5 text-xs font-bold tracking-widest text-slate-200 uppercase transition hover:border-amber-300/60 hover:bg-slate-700 active:scale-95 cursor-pointer"
          >
            Quick Guest Play
          </button>
        </form>
      )}
    </div>
  );
}
