import { useEffect, useRef, useState } from 'react';
import { Crown, Skull, Star, CheckCircle2, Swords, Lock, Check } from 'lucide-react';
import { STAGES, getEnemyArchetype, isLevelUnlocked } from '../../data/gameData';
import { soundManager } from '../../utils/soundManager';
import EpicLock from '../ui/EpicLock';

export default function StagesScreen({
  progress,
  onSelectStageLevel,
  onBackToLobby,
}) {
  const [expandedId, setExpandedId] = useState(null); // null = Overview row, stageId = Split view
  const [hoveredId, setHoveredId] = useState(progress.selectedStage || 'forest');
  const [slideKey, setSlideKey] = useState(0);
  const [lockedToast, setLockedToast] = useState(null);

  const canvasRef = useRef(null);
  const scrollRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });
  const toastTimerRef = useRef(null);

  useEffect(() => () => {
    window.clearTimeout(toastTimerRef.current);
  }, []);

  const notifyLocked = (_key, msg) => {
    soundManager.playError();
    setLockedToast(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setLockedToast(null), 1900);
  };

  const activeBgId = expandedId || hoveredId || 'forest';
  const expandedIndex = expandedId
    ? STAGES.findIndex((s) => s.id === expandedId)
    : -1;
  const expandedStage = expandedIndex >= 0 ? STAGES[expandedIndex] : null;
  const prevStage = expandedIndex >= 0
    ? STAGES[(expandedIndex - 1 + STAGES.length) % STAGES.length]
    : null;
  const nextStage = expandedIndex >= 0
    ? STAGES[(expandedIndex + 1) % STAGES.length]
    : null;
  const shortLabel = (st) =>
    !st
      ? ''
      : st.isFinal
      ? 'Final Stage'
      : st.shortName.replace(' Ground', '').replace(' Mountain', '');

  // Escape navigates cleanly back (Expanded -> All Stages -> Lobby)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (expandedId) {
        soundManager.playClick();
        setExpandedId(null);
      } else {
        onBackToLobby();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expandedId, onBackToLobby]);

  // Lightweight per-stage ambient HTML5 Canvas particle overlay
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let lastNow = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const particles = Array.from({ length: 34 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 2 + Math.random() * 4.5,
      vx: 0,
      vy: 0,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 2.2,
      alpha: 0.25 + Math.random() * 0.5,
    }));

    const clouds = Array.from({ length: 6 }, (_, i) => ({
      x: (i / 6) * window.innerWidth,
      y: 45 + (i % 3) * 55,
      scale: 0.7 + (i % 3) * 0.35,
      speed: 14 + (i % 3) * 8,
    }));

    let time = 0;

    const loop = (now) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      time += dt;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      if (activeBgId === 'forest') {
        // Gentle golden sun rays + drifting green leaves
        const grad = ctx.createLinearGradient(w * 0.2, 0, w * 0.55, h);
        grad.addColorStop(0, 'rgba(254, 240, 138, 0.16)');
        grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(w * 0.15, 0);
        ctx.lineTo(w * 0.34, 0);
        ctx.lineTo(w * 0.65, h);
        ctx.lineTo(w * 0.32, h);
        ctx.closePath();
        ctx.fill();

        particles.forEach((p) => {
          p.x += (22 + Math.sin(time + p.rot) * 18) * dt;
          p.y += (26 + p.r * 3) * dt;
          p.rot += p.vrot * dt;
          if (p.y > h + 20) { p.y = -20; p.x = Math.random() * w; }
          if (p.x > w + 20) p.x = -20;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = `rgba(134, 239, 172, ${p.alpha})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r * 1.6, p.r * 0.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
      } else if (activeBgId === 'desert') {
        // Warm heat shimmer bands + blowing golden sand specks
        const shimmer = ctx.createLinearGradient(0, h * 0.5, 0, h);
        shimmer.addColorStop(0, 'rgba(253, 224, 71, 0)');
        shimmer.addColorStop(1, `rgba(251, 146, 60, ${0.12 + Math.sin(time * 2) * 0.04})`);
        ctx.fillStyle = shimmer;
        ctx.fillRect(0, h * 0.5, w, h * 0.5);

        particles.forEach((p) => {
          p.x += (95 + p.r * 18) * dt;
          p.y += (Math.sin(time * 2 + p.rot) * 14) * dt;
          if (p.x > w + 12) { p.x = -12; p.y = Math.random() * h; }
          ctx.fillStyle = `rgba(253, 230, 138, ${p.alpha * 0.85})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.65, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (activeBgId === 'snow') {
        // Gently falling snowflakes
        particles.forEach((p) => {
          p.x += Math.sin(time * 1.4 + p.rot) * 20 * dt;
          p.y += (34 + p.r * 9) * dt;
          if (p.y > h + 12) { p.y = -12; p.x = Math.random() * w; }
          if (p.x < -10) p.x = w + 10;
          if (p.x > w + 10) p.x = -10;
          ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.9, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (activeBgId === 'military') {
        // Distant spotlight sweep + light drifting smoke/ash motes
        const sweepX = w * (0.28 + Math.sin(time * 0.55) * 0.25);
        const beam = ctx.createLinearGradient(sweepX, 0, sweepX + 120, h);
        beam.addColorStop(0, 'rgba(254, 240, 138, 0.14)');
        beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(sweepX - 30, 0);
        ctx.lineTo(sweepX + 45, 0);
        ctx.lineTo(sweepX + 185, h);
        ctx.lineTo(sweepX - 95, h);
        ctx.closePath();
        ctx.fill();

        particles.forEach((p) => {
          p.x += (18 + p.r * 3) * dt;
          p.y -= (14 + p.r * 2) * dt;
          if (p.y < -15) { p.y = h + 15; p.x = Math.random() * w; }
          if (p.x > w + 15) p.x = -15;
          ctx.fillStyle = `rgba(214, 211, 209, ${p.alpha * 0.6})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 1.15, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (activeBgId === 'city') {
        // Soft drifting clouds + subtle streetlamp/neon glow motes
        ctx.fillStyle = 'rgba(244, 114, 182, 0.12)';
        clouds.forEach((c) => {
          c.x += c.speed * dt;
          if (c.x > w + 180) c.x = -180;
          const r = 34 * c.scale;
          ctx.beginPath();
          ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
          ctx.arc(c.x + r * 0.85, c.y + 6, r * 0.72, 0, Math.PI * 2);
          ctx.arc(c.x - r * 0.8, c.y + 8, r * 0.65, 0, Math.PI * 2);
          ctx.fill();
        });
        particles.forEach((p, idx) => {
          p.y -= 12 * dt;
          p.x += Math.sin(time + idx) * 8 * dt;
          if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
          ctx.fillStyle = idx % 2 === 0 ? `rgba(253, 224, 71, ${p.alpha * 0.55})` : `rgba(192, 132, 252, ${p.alpha * 0.5})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.7, 0, Math.PI * 2);
          ctx.fill();
        });
      } else {
        // Final Combined: sweeping purple-gold beams + rising sunset embers
        const sweepX = w * (0.5 + Math.sin(time * 0.7) * 0.28);
        const beam = ctx.createLinearGradient(sweepX, 0, w * 0.5, h);
        beam.addColorStop(0, 'rgba(192, 132, 252, 0.2)');
        beam.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(sweepX - 50, 0);
        ctx.lineTo(sweepX + 50, 0);
        ctx.lineTo(sweepX + 200, h);
        ctx.lineTo(sweepX - 200, h);
        ctx.closePath();
        ctx.fill();

        particles.forEach((p, idx) => {
          p.y -= (32 + p.r * 10) * dt;
          p.x += Math.sin(time * 2.2 + p.rot) * 18 * dt;
          if (p.y < -16) { p.y = h + 16; p.x = Math.random() * w; }
          ctx.fillStyle = idx % 3 === 0 ? `rgba(192, 132, 252, ${p.alpha})` : `rgba(253, 224, 71, ${p.alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.85, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        lastNow = performance.now();
        rafId = requestAnimationFrame(loop);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) {
      rafId = requestAnimationFrame(loop);
    }
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [activeBgId]);

  // Mouse wheel -> horizontal scroll on the Overview carousel
  const handleWheel = (e) => {
    const el = scrollRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  // Mouse drag-to-scroll on the Overview carousel
  const handlePointerDown = (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = scrollRef.current;
    if (!el) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active) return;
    const el = scrollRef.current;
    if (!el) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 6) dragRef.current.moved = true;
    el.scrollLeft = dragRef.current.scrollLeft - dx;
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const openStage = (stageId) => {
    if (dragRef.current.moved || !stageId) return;
    if (!STAGES.some((s) => s.id === stageId)) return;
    soundManager.playClick();
    setHoveredId(stageId);
    setExpandedId(stageId);
    setSlideKey((k) => k + 1);
  };

  const selectedStageId = progress.selectedStage || 'forest';
  const selectedLevelNum = Number(progress.selectedLevel || 1);
  const hasSelectedInExpanded = Boolean(
    expandedStage &&
      expandedStage.id === selectedStageId &&
      isLevelUnlocked(progress, expandedStage.id, selectedLevelNum)
  );

  const getStageUnlockLabel = (sIdx) => {
    if (sIdx <= 0) return null;
    const prev = STAGES[sIdx - 1];
    return `Clear ${shortLabel(prev)} LV 5`;
  };

  const stepStage = (delta) => {
    soundManager.playClick();
    const cur = expandedIndex >= 0 ? expandedIndex : 0;
    const nextIdx = (cur + delta + STAGES.length) % STAGES.length;
    const nextId = STAGES[nextIdx]?.id || STAGES[0].id;
    setHoveredId(nextId);
    setExpandedId(nextId);
    setSlideKey((k) => k + 1);
  };

  return (
    <div className="relative flex h-dvh w-screen flex-col overflow-hidden bg-slate-950 text-white select-none safe-pad">
      {/* FULL-SCREEN SOFTLY BLURRED STAGE BACKGROUND (Smooth crossfade) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {STAGES.map((st) => (
          <img
            key={st.id}
            src={st.theme.stageImage}
            alt=""
            aria-hidden="true"
            className={`absolute inset-0 h-full w-full object-cover blur-[4px] brightness-75 scale-105 transition-opacity duration-500 ease-in-out ${
              st.id === activeBgId ? 'opacity-100' : 'opacity-0'
            }`}
          />
        ))}
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/55 via-slate-950/25 to-slate-950/65" />
      </div>

      {/* THEMED AMBIENT PARTICLE CANVAS */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full z-[1]"
      />

      {/* Locked feedback toast */}
      {lockedToast && (
        <div className="stat-reveal pointer-events-none fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-50 rounded-xl border-[3px] border-black bg-slate-950/95 px-4 py-1.5 shadow-2xl whitespace-nowrap">
          <span className="font-cartoon text-xs sm:text-sm tracking-wide text-amber-300 uppercase">
            {lockedToast}
          </span>
        </div>
      )}

      {/* TOP BAR */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-1 sm:px-3 pt-0.5 shrink-0">
        {expandedStage ? (
          <button
            onClick={() => {
              soundManager.playClick();
              setExpandedId(null);
            }}
            className="border-[3px] border-black border-b-[5px] bg-slate-800/95 px-4 sm:px-5 py-1.5 sm:py-2 font-cartoon text-xs sm:text-sm tracking-wider text-white uppercase shadow-lg transition hover:bg-slate-700 active:translate-y-1 active:border-b-2 cursor-pointer"
            style={{ transform: 'skewX(-14deg)' }}
          >
            <span className="inline-block text-arcade-outline" style={{ transform: 'skewX(14deg)' }}>
              ← All Stages
            </span>
          </button>
        ) : (
          <button
            onClick={onBackToLobby}
            className="border-[3px] border-black border-b-[5px] bg-slate-800/95 px-4 sm:px-5 py-1.5 sm:py-2 font-cartoon text-xs sm:text-sm tracking-wider text-white uppercase shadow-lg transition hover:bg-slate-700 active:translate-y-1 active:border-b-2 cursor-pointer"
            style={{ transform: 'skewX(-14deg)' }}
          >
            <span className="inline-block text-arcade-outline" style={{ transform: 'skewX(14deg)' }}>
              ← Lobby
            </span>
          </button>
        )}

        <div
          className="border-[3px] border-black border-b-[5px] bg-gradient-to-r from-sky-400 to-blue-600 px-5 sm:px-8 py-1 sm:py-1.5 font-cartoon text-sm sm:text-lg tracking-[0.14em] uppercase shadow-[0_6px_14px_rgba(0,0,0,0.55)] text-arcade-outline"
          style={{ transform: 'skewX(-14deg)' }}
        >
          <span className="inline-block" style={{ transform: 'skewX(14deg)' }}>
            {expandedStage ? expandedStage.shortName : 'Battle Stages'}
          </span>
        </div>

        <button
          onClick={onBackToLobby}
          className="border-[3px] border-black border-b-[5px] bg-amber-400 px-3.5 sm:px-4 py-1.5 font-cartoon text-xs sm:text-sm text-slate-950 uppercase shadow-lg transition hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer"
          style={{ transform: 'skewX(-14deg)' }}
        >
          <span className="inline-block" style={{ transform: 'skewX(14deg)' }}>
            {expandedStage ? 'Lobby' : `${STAGES.length} Zones`}
          </span>
        </button>
      </header>

      {/* BODY: OVERVIEW HORIZONTAL ROW OR CLICK-TO-EXPAND SPLIT VIEW */}
      {!expandedStage ? (
        <main className="relative z-10 flex flex-1 min-h-0 flex-col justify-center px-1 sm:px-3 pt-2 pb-1">
          <div
            ref={scrollRef}
            onWheel={handleWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="stage-scroll flex flex-1 min-h-0 items-center gap-4 sm:gap-5 px-4 sm:px-8 pb-3 cursor-grab active:cursor-grabbing"
          >
            {STAGES.map((stage, sIdx) => {
              const clearedCount = stage.levels.filter(
                (lv) => progress.completedLevels?.[lv.id]
              ).length;
              const unlockedCount = stage.levels.filter((lv) =>
                isLevelUnlocked(progress, stage.id, lv.levelNumber)
              ).length;

              const isFinal = stage.isFinal;
              const isStageLocked = unlockedCount === 0;
              const unlockHint = getStageUnlockLabel(sIdx);

              return (
                <button
                  key={stage.id}
                  onMouseEnter={() => setHoveredId(stage.id)}
                  onFocus={() => setHoveredId(stage.id)}
                  onClick={() => openStage(stage.id)}
                  className={`group relative flex-shrink-0 overflow-hidden bg-slate-900 text-left transition-transform duration-200 hover:-translate-y-2 hover:scale-[1.03] active:translate-y-1 cursor-pointer rounded-[28px] border-black ${
                    isFinal
                      ? isStageLocked
                        ? 'w-[295px] sm:w-[345px] md:w-[385px] h-[96%] max-h-[465px] border-[4px] border-b-[11px] border-b-black/90 ring-2 ring-slate-500/70 shadow-[0_18px_36px_rgba(0,0,0,0.75)] active:border-b-[5px] ml-2'
                        : 'w-[295px] sm:w-[345px] md:w-[385px] h-[96%] max-h-[465px] border-[4px] border-b-[11px] border-b-black/90 ring-2 ring-amber-400/95 shadow-[0_20px_46px_rgba(239,68,68,0.48),0_0_32px_rgba(251,191,36,0.38)] active:border-b-[5px] final-aura ml-2'
                      : isStageLocked
                      ? 'w-[200px] sm:w-[225px] md:w-[245px] h-[82%] max-h-[385px] border-[3px] border-b-[8px] border-b-black/85 shadow-[0_12px_26px_rgba(0,0,0,0.72)] active:border-b-[4px]'
                      : 'w-[200px] sm:w-[225px] md:w-[245px] h-[82%] max-h-[385px] border-[3px] border-b-[8px] border-b-black/85 ring-2 ring-emerald-300/75 shadow-[0_14px_34px_rgba(34,197,94,0.35),0_14px_30px_rgba(0,0,0,0.65)] active:border-b-[4px]'
                  }`}
                >
                  {/* Full Stage Art — blurred & muted when locked, bright & colorful when unlocked */}
                  <img
                    src={stage.theme.stageImage}
                    alt={stage.name}
                    draggable={false}
                    className={`h-full w-full object-cover object-center transition-all duration-500 ${
                      isStageLocked
                        ? 'blur-[5px] brightness-[0.42] saturate-[0.34] scale-110'
                        : 'brightness-105 saturate-115 group-hover:scale-105'
                    }`}
                  />

                  {/* Gradient overlay (frosted dark veil when locked) */}
                  <div
                    className={`absolute inset-0 ${
                      isStageLocked
                        ? 'bg-gradient-to-t from-slate-950/92 via-slate-950/45 to-slate-950/45'
                        : isFinal
                        ? 'bg-gradient-to-t from-black/92 via-red-950/28 to-black/15'
                        : 'bg-gradient-to-t from-black/85 via-black/12 to-black/10'
                    }`}
                  />

                  {/* Centered mind-blowing Lock Emblem on locked stages */}
                  {isStageLocked && (
                    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center pb-10">
                      <EpicLock size="stage" final={isFinal} label={unlockHint || 'LOCKED'} />
                    </div>
                  )}

                  {/* Top Stage Badge */}
                  <div
                    className={`absolute top-3 left-3 z-20 flex items-center gap-1.5 rounded-full border-2 border-black px-2.5 py-0.5 font-cartoon shadow ${
                      isStageLocked
                        ? 'bg-slate-950/92 text-slate-300 text-[11px]'
                        : isFinal
                        ? 'bg-gradient-to-r from-red-700 via-orange-600 to-amber-500 text-yellow-200 text-xs sm:text-sm px-3.5 py-1'
                        : 'bg-gradient-to-r from-amber-300 to-yellow-500 text-slate-950 text-[11px]'
                    }`}
                  >
                    <span>{isFinal ? 'FINAL STAGE' : `STAGE ${sIdx + 1}`}</span>
                    {isFinal && <Crown className="w-4 h-4 text-yellow-200 fill-yellow-300" />}
                  </div>

                  {!isStageLocked && !isFinal && (
                    <div className="absolute top-3 right-3 z-20 rounded-full border-2 border-black bg-emerald-400 px-2 py-0.5 font-cartoon text-[10px] text-slate-950 uppercase shadow">
                      OPEN
                    </div>
                  )}

                  {isFinal && !isStageLocked && (
                    <div className="absolute top-3 right-3 z-20 flex items-center gap-1 rounded-full border-2 border-black bg-red-600 px-2.5 py-1 font-cartoon text-[11px] sm:text-xs text-yellow-200 shadow-lg animate-pulse">
                      <Skull className="w-3.5 h-3.5 text-white" />
                      <span>EXTREME</span>
                    </div>
                  )}

                  {/* Bottom Title + Progress Bar */}
                  <div className={`absolute inset-x-0 bottom-0 z-20 ${isFinal ? 'p-5 sm:p-6' : 'p-4'}`}>
                    <h2
                      className={`font-cartoon leading-tight uppercase text-arcade-title ${
                        isFinal ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-[26px]'
                      } ${isStageLocked ? 'text-slate-200/85' : isFinal ? 'text-yellow-200' : 'text-white'}`}
                    >
                      {isFinal ? 'Final Level' : stage.shortName}
                    </h2>
                    {isFinal && (
                      <p className={`mt-1 font-ui text-xs sm:text-sm font-bold leading-snug text-arcade-outline ${isStageLocked ? 'text-slate-300/75' : 'text-rose-200/95'}`}>
                        10,000m • 5 Biomes • 25 Bosses & Mega Fortress
                      </p>
                    )}
                    <div className={`${isFinal ? 'mt-3' : 'mt-2'} flex items-center justify-between font-ui text-xs font-bold`}>
                      <span
                        className={
                          isStageLocked
                            ? 'rounded-lg border-2 border-black bg-slate-900/90 px-2 py-0.5 font-cartoon text-[10px] text-slate-300 uppercase'
                            : isFinal
                            ? 'rounded-lg border-2 border-black bg-red-700/95 px-2.5 py-0.5 font-cartoon text-xs text-yellow-200 uppercase'
                            : 'text-emerald-200 text-arcade-outline'
                        }
                      >
                        {isStageLocked ? 'LOCKED' : isFinal ? '1 Epic Battle • 10,000m' : `${unlockedCount} / ${stage.levels.length} Open`}
                      </span>
                      <span
                        className={`rounded-lg border-2 border-black font-cartoon tabular-nums ${
                          isStageLocked
                            ? 'bg-slate-800 px-2 py-0.5 text-xs text-slate-400'
                            : isFinal
                            ? 'bg-gradient-to-b from-yellow-300 to-amber-500 px-3 py-1 text-sm text-slate-950 shadow'
                            : 'bg-amber-400 px-2 py-0.5 text-xs text-slate-950'
                        }`}
                      >
                        {clearedCount} / {stage.levels.length}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-center text-[11px] font-bold tracking-wider text-amber-200/90 uppercase text-arcade-outline shrink-0">
            Drag, scroll, or swipe to browse all 6 worlds • Tap a card to play!
          </p>
        </main>
      ) : (
        /* EXPANDED SPLIT VIEW: Left ~26% Stage Card | Right ~72% 5 Full-Tank Level Boxes */
        <main className="relative z-10 flex flex-1 min-h-0 flex-col justify-between gap-2 px-1 sm:px-3 pt-2 pb-1">
          <div className="flex flex-1 min-h-0 flex-row items-center justify-between gap-[2%]">
            {/* LEFT (~26%): Selected Stage Card */}
            {(() => {
              const expUnlockedCount = expandedStage.levels.filter((lv) =>
                isLevelUnlocked(progress, expandedStage.id, lv.levelNumber)
              ).length;
              const expLocked = expUnlockedCount === 0;
              return (
                <div
                  key={`left-${expandedStage.id}-${slideKey}`}
                  className={`split-card-in relative flex h-[96%] max-h-[430px] w-[26%] flex-col rounded-[28px] overflow-hidden bg-slate-900 ${
                    expandedStage.isFinal && !expLocked
                      ? 'border-[4px] border-black border-b-[10px] ring-2 ring-amber-400/90 shadow-[0_18px_42px_rgba(239,68,68,0.45)] final-aura'
                      : 'border-[3px] border-black border-b-[8px] border-b-black/85 shadow-[0_16px_34px_rgba(0,0,0,0.7)]'
                  }`}
                >
                  <img
                    src={expandedStage.theme.stageImage}
                    alt={expandedStage.name}
                    className={`h-full w-full object-cover object-center transition-all duration-300 ${
                      expLocked ? 'blur-[5px] brightness-[0.42] saturate-[0.34] scale-110' : 'brightness-105 saturate-115'
                    }`}
                  />
                  <div className={`absolute inset-0 ${expLocked ? 'bg-gradient-to-t from-slate-950/92 via-slate-950/45 to-slate-950/45' : 'bg-gradient-to-t from-black/88 via-black/22 to-black/15'}`} />

                  {expLocked && (
                    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center pb-12">
                      <EpicLock
                        size="stage"
                        final={expandedStage.isFinal}
                        label={getStageUnlockLabel(expandedIndex) || 'LOCKED'}
                      />
                    </div>
                  )}

                  <div className={`absolute top-3 left-3 z-20 flex items-center gap-1.5 border-2 border-black px-3 py-0.5 font-cartoon text-[11px] shadow ${expLocked ? 'bg-slate-950/92 text-slate-300' : 'bg-amber-400 text-slate-950'}`} style={{ transform: 'skewX(-10deg)' }}>
                    <span style={{ transform: 'skewX(10deg)' }}>
                      {expandedStage.isFinal ? '★ FINAL STAGE' : `★ STAGE ${expandedIndex + 1}`}
                    </span>
                  </div>

                  <div className="absolute inset-x-0 bottom-0 z-20 p-3 sm:p-5">
                    <h2 className={`font-cartoon text-xl sm:text-3xl leading-tight uppercase text-arcade-title ${expLocked ? 'text-slate-200/85' : 'text-white'}`}>
                      {expandedStage.name}
                    </h2>
                    <p className={`mt-1 hidden sm:block font-ui text-xs font-semibold leading-snug ${expLocked ? 'text-slate-300/75' : 'text-sky-100/90'}`}>
                      {expandedStage.subtitle}
                    </p>
                    <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg border-2 border-black bg-slate-950/90 px-2.5 py-0.5 font-ui text-[11px] font-bold text-amber-300">
                      <span>
                        {expLocked
                          ? 'Stage Locked'
                          : `${expandedStage.levels.filter((lv) => progress.completedLevels?.[lv.id]).length} / ${expandedStage.levels.length} Cleared`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* RIGHT (~72%): 5 Wide Level Tiles OR Dedicated Final Stage Launch Panel */}
            {expandedStage.isFinal ? (() => {
              const finalLv = expandedStage.levels[0];
              const finalUnlocked = finalLv ? isLevelUnlocked(progress, 'final', finalLv.levelNumber) : false;
              const finalCleared = finalLv ? progress.completedLevels?.[finalLv.id] : null;
              const finalBossArch = finalLv?.bossArchetypeId ? getEnemyArchetype(finalLv.bossArchetypeId) : null;
              const finalBossSprite = finalBossArch?.sprite || '/assets/enemies/boss-final-mega-fortress.webp';
              return (
                <div
                  key={`levels-${expandedStage.id}-${slideKey}`}
                  className={`flex h-[96%] max-h-[430px] w-[72%] flex-col justify-between rounded-[26px] border-[4px] border-black border-b-[9px] p-3 sm:p-5 shadow-[inset_0_2px_0_rgba(255,255,255,0.18),0_18px_36px_rgba(0,0,0,0.7)] backdrop-blur-xs ${
                    finalUnlocked
                      ? 'ring-2 ring-amber-400/85 bg-gradient-to-b from-red-950/92 via-slate-900/95 to-slate-950/96'
                      : 'ring-2 ring-slate-600/70 bg-gradient-to-b from-slate-900/95 via-slate-950/96 to-black/96'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 shrink-0">
                    <span className={`inline-flex items-center gap-1.5 font-cartoon text-sm sm:text-lg tracking-wider uppercase text-arcade-outline ${finalUnlocked ? 'text-yellow-300' : 'text-slate-400'}`}>
                      <Crown className={`w-4 h-4 sm:w-5 sm:h-5 ${finalUnlocked ? 'text-yellow-300 fill-yellow-300' : 'text-slate-500'}`} />
                      <span>Final Gauntlet</span>
                    </span>
                    <span className="font-ui text-[10px] sm:text-xs font-bold text-rose-200 uppercase truncate">
                      Boss: {finalLv?.bossName || 'Mega Fortress'}
                    </span>
                  </div>

                  <div className="flex flex-1 min-h-0 flex-row items-center gap-3 sm:gap-5 my-2">
                    <div className="relative flex h-full w-[48%] items-center justify-center rounded-2xl border-2 border-amber-400/40 bg-black/40 overflow-hidden p-2">
                      <img
                        src={finalBossSprite}
                        alt={finalLv?.bossName || 'Final Mega Fortress'}
                        draggable={false}
                        className={`h-full w-full object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.85)] transition-all duration-300 ${
                          finalUnlocked ? '' : 'blur-[5px] brightness-[0.38] saturate-[0.3] scale-110'
                        }`}
                      />
                      {!finalUnlocked && (
                        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-slate-950/35">
                          <EpicLock size="stage" final label="CLEAR CITY LV 5" />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-1 flex-col justify-center gap-2 sm:gap-3 min-w-0">
                      <div className="flex flex-wrap gap-1.5">
                        {['Forest', 'Desert', 'Snow', 'Military', 'City'].map((zone) => (
                          <span
                            key={zone}
                            className="rounded-lg border-2 border-black bg-slate-800/95 px-2 py-0.5 font-cartoon text-[9px] sm:text-[11px] text-amber-200 uppercase"
                          >
                            {zone}
                          </span>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 sm:gap-2 text-[10px] sm:text-xs font-bold">
                        <div className="rounded-xl border-2 border-black bg-slate-950/80 px-2.5 py-1.5">
                          <div className="text-slate-400 uppercase text-[9px]">Distance</div>
                          <div className="font-cartoon text-amber-300 text-xs sm:text-sm tabular-nums">
                            {(finalLv?.meters || 10000).toLocaleString()}m
                          </div>
                        </div>
                        <div className="rounded-xl border-2 border-black bg-slate-950/80 px-2.5 py-1.5">
                          <div className="text-slate-400 uppercase text-[9px]">Gauntlet</div>
                          <div className="font-cartoon text-rose-300 text-xs sm:text-sm">
                            {finalLv?.enemyCount || 25} + Boss
                          </div>
                        </div>
                        <div className="rounded-xl border-2 border-black bg-slate-950/80 px-2.5 py-1.5">
                          <div className="text-slate-400 uppercase text-[9px]">Reward</div>
                          <div className="font-cartoon text-emerald-300 text-xs sm:text-sm tabular-nums">
                            +{(finalLv?.rewardCoins || 6000).toLocaleString()} Coins
                          </div>
                        </div>
                        <div className="rounded-xl border-2 border-black bg-slate-950/80 px-2.5 py-1.5">
                          <div className="text-slate-400 uppercase text-[9px]">Status</div>
                          <div className="font-cartoon text-yellow-200 text-xs sm:text-sm flex items-center gap-0.5">
                            {!finalUnlocked ? (
                              <span className="text-slate-400">LOCKED</span>
                            ) : finalCleared ? (
                              [1, 2, 3].map((n) => (
                                <Star
                                  key={n}
                                  className={`w-3.5 h-3.5 ${
                                    n <= Math.max(2, Math.min(3, Number(finalCleared.stars || 3)))
                                      ? 'text-yellow-300 fill-yellow-300'
                                      : 'text-slate-700'
                                  }`}
                                />
                              ))
                            ) : (
                              <span>READY</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {finalUnlocked ? (() => {
                        const finalSelected =
                          selectedStageId === 'final' && selectedLevelNum === (finalLv?.levelNumber || 1);
                        return (
                          <button
                            onClick={() => {
                              if (!finalLv) return;
                              onSelectStageLevel('final', finalLv.levelNumber);
                            }}
                            className={`group relative overflow-hidden border-[3px] border-black border-b-[6px] px-4 sm:px-6 py-2.5 sm:py-3 font-cartoon text-sm sm:text-lg tracking-wider text-slate-950 uppercase transition hover:scale-[1.03] hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer ${
                              finalSelected
                                ? 'bg-gradient-to-b from-emerald-300 via-emerald-400 to-green-600 ring-2 ring-yellow-300 shadow-[0_8px_22px_rgba(34,197,94,0.5)]'
                                : 'bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-600 shadow-[0_8px_22px_rgba(249,115,22,0.55)]'
                            }`}
                            style={{ transform: 'skewX(-12deg)' }}
                          >
                            <span className="relative z-10 inline-flex items-center justify-center gap-2" style={{ transform: 'skewX(12deg)' }}>
                              {finalSelected ? <Check className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={3.2} /> : <Swords className="w-4 h-4 sm:w-5 sm:h-5" />}
                              <span>{finalSelected ? 'Final Selected' : 'Select Final Stage'}</span>
                            </span>
                            <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/45" />
                          </button>
                        );
                      })() : (
                        <button
                          onClick={() => notifyLocked('final-lock', 'Clear City Level 5 to unlock the Final Stage!')}
                          className="relative overflow-hidden border-[3px] border-black border-b-[6px] bg-slate-800/95 px-4 sm:px-6 py-2.5 sm:py-3 font-cartoon text-sm sm:text-base tracking-wider text-slate-300 uppercase shadow-lg cursor-not-allowed"
                          style={{ transform: 'skewX(-12deg)' }}
                        >
                          <span className="relative z-10 inline-flex items-center justify-center gap-2" style={{ transform: 'skewX(12deg)' }}>
                            <Lock className="w-4 h-4 text-amber-300" />
                            <span>Clear City LV 5</span>
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[10px] sm:text-xs font-bold text-slate-300 shrink-0">
                    <span>All 5 Hero Tankers deploy together!</span>
                    <span className="text-amber-300">Single Epic 10,000m War</span>
                  </div>
                </div>
              );
            })() : (() => {
              const bossStageLv = expandedStage.levels[expandedStage.levels.length - 1] || expandedStage.levels[0];
              return (
            <div
              key={`levels-${expandedStage.id}-${slideKey}`}
              className="flex h-[96%] max-h-[430px] w-[72%] flex-col justify-between rounded-[26px] border-[3px] border-black border-b-[8px] border-b-black/85 bg-[#1e293b]/90 p-2.5 sm:p-4 shadow-[inset_0_2px_0_rgba(255,255,255,0.18),0_18px_36px_rgba(0,0,0,0.65)] backdrop-blur-xs"
            >
              <div className="mb-1.5 sm:mb-2 flex items-center justify-between shrink-0">
                <span className="font-cartoon text-sm sm:text-lg tracking-wider text-amber-300 uppercase text-arcade-outline">
                  Choose Level
                </span>
                <span className="font-ui text-[10px] sm:text-xs font-bold text-sky-200 uppercase">
                  Boss: {bossStageLv?.bossName || 'Stage Boss'}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2 sm:gap-2.5 flex-1 min-h-0 max-h-[320px] items-stretch">
                {expandedStage.levels.map((lv, idx) => {
                  const unlocked = isLevelUnlocked(
                    progress,
                    expandedStage.id,
                    lv.levelNumber
                  );
                  const cleared = progress.completedLevels?.[lv.id];
                  const isBossLevel = lv.levelNumber === 5;
                  const isSelected =
                    unlocked &&
                    selectedStageId === expandedStage.id &&
                    selectedLevelNum === lv.levelNumber;
                  const levelBossArch = (expandedStage.id === 'forest' || expandedStage.id === 'desert' || expandedStage.id === 'snow' || expandedStage.id === 'military' || expandedStage.id === 'city')
                    ? getEnemyArchetype(lv.bossArchetypeId)
                    : null;
                  const bossArtSrc = levelBossArch?.sprite || null;
                  const stageBackdrop =
                    expandedStage.id === 'desert'
                      ? 'from-amber-900/90 via-orange-950/90 to-slate-950'
                      : expandedStage.id === 'snow'
                      ? 'from-sky-900/90 via-slate-800/90 to-slate-950'
                      : expandedStage.id === 'military'
                      ? 'from-stone-700/90 via-neutral-800/90 to-slate-950'
                      : expandedStage.id === 'city'
                      ? 'from-indigo-950/95 via-fuchsia-950/75 to-slate-950'
                      : 'from-emerald-900/90 via-green-950/90 to-slate-950';

                  const unlockMsg =
                    lv.levelNumber === 1 && expandedIndex > 0
                      ? `Clear ${shortLabel(STAGES[expandedIndex - 1])} Level 5 first!`
                      : `Clear Level ${lv.levelNumber - 1} first to unlock!`;

                  return (
                    <button
                      key={lv.id}
                      aria-disabled={!unlocked}
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (!unlocked) {
                          notifyLocked(lv.id, unlockMsg);
                          return;
                        }
                        onSelectStageLevel(expandedStage.id, lv.levelNumber);
                      }}
                      style={{ animationDelay: `${idx * 65}ms` }}
                      className={`level-pop group relative flex flex-col items-center justify-between rounded-[20px] border-[3px] border-black border-b-[7px] p-1.5 sm:p-2 text-center transition-transform duration-150 overflow-visible ${
                        !unlocked
                          ? 'bg-slate-900/92 border-b-black/85 text-slate-400 cursor-not-allowed shadow-[0_8px_18px_rgba(0,0,0,0.62)]'
                          : isSelected
                          ? `bg-gradient-to-b ${isBossLevel ? 'from-red-700 via-amber-800 to-slate-950' : stageBackdrop} border-yellow-300 border-b-amber-600 text-white ring-4 ring-yellow-300/90 shadow-[0_0_26px_rgba(253,224,71,0.65),0_10px_22px_rgba(0,0,0,0.55)] -translate-y-1 scale-[1.03] cursor-pointer`
                          : isBossLevel
                          ? 'bg-gradient-to-b from-red-800 via-amber-900 to-slate-950 border-b-[#450a0a] text-white ring-2 ring-amber-400/90 shadow-[0_8px_24px_rgba(244,63,94,0.52)] hover:-translate-y-1.5 hover:scale-[1.03] active:translate-y-1 cursor-pointer'
                          : cleared
                          ? 'bg-gradient-to-b from-emerald-700 via-green-900 to-slate-950 border-b-[#052e16] text-white ring-2 ring-emerald-400/80 shadow-[0_8px_20px_rgba(34,197,94,0.45)] hover:-translate-y-1.5 hover:scale-[1.03] active:translate-y-1 cursor-pointer'
                          : `bg-gradient-to-b ${stageBackdrop} border-b-black/90 text-white ring-2 ring-amber-300/75 shadow-[0_8px_22px_rgba(251,191,36,0.28)] hover:-translate-y-1.5 hover:scale-[1.03] active:translate-y-1 cursor-pointer`
                      }`}
                    >
                      {/* Selected Tick Badge */}
                      {isSelected && (
                        <div className="tick-pop absolute -top-3 -right-2.5 z-30 flex h-7 w-7 items-center justify-center rounded-full border-2 border-black bg-emerald-400 text-slate-950 shadow-lg">
                          <Check className="w-4 h-4" strokeWidth={3.4} />
                        </div>
                      )}
                      {/* Level 5 BOSS Ribbon */}
                      {isBossLevel && (
                        <div
                          className={`absolute -top-3.5 left-1/2 z-30 -translate-x-1/2 flex items-center gap-0.5 whitespace-nowrap border-2 border-black px-2 py-0.5 font-cartoon text-[9px] sm:text-[10px] shadow ${
                            unlocked ? 'bg-yellow-300 text-slate-950' : 'bg-slate-800 text-slate-300'
                          }`}
                          style={{ transform: 'translateX(-50%) skewX(-10deg)' }}
                        >
                          <Skull className={`w-3 h-3 ${unlocked ? 'text-rose-600' : 'text-slate-400'}`} />
                          <span>BOSS</span>
                        </div>
                      )}

                      {/* Top row: Level number + status icon */}
                      <div className="relative z-10 flex w-full items-center justify-between px-0.5 pt-0.5 shrink-0">
                        <span
                          className={`font-cartoon text-base sm:text-xl leading-none ${
                            bossArtSrc
                              ? unlocked
                                ? 'text-yellow-300 drop-shadow-[0_2px_0_#000]'
                                : 'text-slate-400 drop-shadow-[0_2px_0_#000]'
                              : 'sr-only'
                          }`}
                        >
                          {bossArtSrc ? lv.levelNumber : ''}
                        </span>
                        <div className={bossArtSrc ? '' : 'mx-auto'}>
                          {!unlocked ? null : cleared ? (
                            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-300 drop-shadow-[0_2px_2px_#000]" />
                          ) : isBossLevel ? (
                            <Crown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-yellow-200 drop-shadow-[0_2px_2px_#000]" />
                          ) : (
                            <Swords className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-white/90 drop-shadow-[0_2px_2px_#000]" />
                          )}
                        </div>
                      </div>

                      {/* Center Showcase Frame: blurred + EpicLock when locked, bright uncropped tank sprite when unlocked */}
                      {bossArtSrc ? (
                        <div className={`relative flex flex-1 min-h-0 w-full items-center justify-center my-0.5 overflow-hidden rounded-xl ring-1 ${unlocked ? 'bg-black/20 ring-white/20' : 'bg-slate-950/60 ring-slate-700/60'}`}>
                          <img
                            src={bossArtSrc}
                            alt={lv.bossName}
                            draggable={false}
                            className={`h-full w-full object-contain object-center p-0.5 sm:p-1 transition-all duration-300 ${
                              unlocked
                                ? 'brightness-105 saturate-115 drop-shadow-[0_4px_10px_rgba(0,0,0,0.75)] group-hover:scale-105'
                                : 'blur-[4px] brightness-[0.34] saturate-[0.22] scale-110'
                            }`}
                          />
                        </div>
                      ) : (
                        <div className={`relative z-10 font-cartoon text-3xl sm:text-5xl leading-none text-arcade-title ${unlocked ? '' : 'opacity-25 blur-[2px]'}`}>
                          {lv.levelNumber}
                        </div>
                      )}

                      {/* Mind-blowing centered Lock Emblem directly over the middle of every locked level */}
                      {!unlocked && (
                        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[17px] bg-slate-950/28">
                          <EpicLock size="level" final={isBossLevel} />
                        </div>
                      )}

                      {/* Bottom strip: Boss Name + Distance / Stars */}
                      <div className={`relative z-10 flex flex-col items-center gap-0.5 w-full rounded-lg px-1 py-0.5 shrink-0 ${unlocked ? 'bg-black/55' : 'bg-slate-950/85'}`}>
                        {bossArtSrc && (
                          <span className={`w-full truncate font-cartoon text-[9px] sm:text-[10.5px] uppercase tracking-wide leading-tight drop-shadow-[0_1.5px_0_#000] ${unlocked ? 'text-white' : 'text-slate-400'}`}>
                            {levelBossArch?.shortName || lv.bossName}
                          </span>
                        )}
                        {cleared ? (
                          <div className="flex gap-0.5">
                            {[1, 2, 3].map((n) => (
                              <Star
                                key={n}
                                className={`w-3 h-3 sm:w-3.5 sm:h-3.5 ${
                                  n <= Math.max(2, Math.min(3, Number(cleared.stars || 3)))
                                    ? 'text-yellow-300 fill-yellow-300'
                                    : 'text-black/40'
                                }`}
                              />
                            ))}
                          </div>
                        ) : (
                          <span className={`font-ui text-[9px] sm:text-[10px] font-bold leading-none ${unlocked ? 'text-amber-200' : 'text-slate-400'}`}>
                            {unlocked ? (bossArtSrc ? `${lv.meters}m` : `+${lv.rewardScore}`) : 'LOCKED'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-1.5 sm:mt-2 flex items-center justify-between text-[10px] sm:text-xs font-bold text-slate-300 shrink-0">
                <span>Tap an unlocked level, then press Let's Go to return to Lobby!</span>
                <span className="text-amber-300">Clear LV 5 to unlock next zone</span>
              </div>
            </div>
              );
            })()}
          </div>

          {/* BOTTOM NAVIGATION: ◀ Previous Stage | LET'S GO (parallelogram, returns to Lobby) | Next Stage ▶ */}
          <footer className="flex items-center justify-center gap-3 sm:gap-6 shrink-0 pb-0.5">
            <button
              onClick={() => stepStage(-1)}
              aria-label={`Previous Stage: ${shortLabel(prevStage)}`}
              className="group relative overflow-hidden border-[3px] border-black border-b-[5px] bg-gradient-to-b from-slate-200 to-slate-400 px-4 sm:px-6 py-2 font-cartoon text-xs sm:text-base tracking-wider text-slate-950 uppercase shadow-[0_6px_14px_rgba(0,0,0,0.55)] transition hover:brightness-110 active:translate-y-1 active:scale-95 active:border-b-2 cursor-pointer"
              style={{ transform: 'skewX(-14deg)' }}
            >
              <span className="inline-block" style={{ transform: 'skewX(14deg)' }}>
                ◀ {shortLabel(prevStage) || 'Before Stage'}
              </span>
            </button>

            {hasSelectedInExpanded && (
              <div className="stat-reveal">
                <button
                  onClick={onBackToLobby}
                  className="group relative overflow-hidden border-[3px] border-black border-b-[5px] bg-gradient-to-b from-cyan-400 via-sky-500 to-blue-600 px-6 sm:px-9 py-2 font-cartoon text-xs sm:text-base tracking-wider text-white uppercase shadow-[0_6px_16px_rgba(0,0,0,0.55),0_0_18px_rgba(56,189,248,0.45)] transition hover:brightness-110 active:translate-y-1 active:scale-95 active:border-b-2 cursor-pointer"
                  style={{ transform: 'skewX(-14deg)' }}
                >
                  <span className="relative z-10 inline-block text-arcade-outline" style={{ transform: 'skewX(14deg)' }}>
                    Let&apos;s Go
                  </span>
                  <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/40" />
                </button>
              </div>
            )}

            <button
              onClick={() => stepStage(1)}
              aria-label={`Next Stage: ${shortLabel(nextStage)}`}
              className="group relative overflow-hidden border-[3px] border-black border-b-[5px] bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-4 sm:px-6 py-2 font-cartoon text-xs sm:text-base tracking-wider text-slate-950 uppercase shadow-[0_6px_16px_rgba(0,0,0,0.55)] transition hover:brightness-110 active:translate-y-1 active:scale-95 active:border-b-2 cursor-pointer"
              style={{ transform: 'skewX(-14deg)' }}
            >
              <span className="inline-block" style={{ transform: 'skewX(14deg)' }}>
                {shortLabel(nextStage) || 'Next Stage'} ▶
              </span>
              <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/40" />
            </button>
          </footer>
        </main>
      )}
    </div>
  );
}
