import { useEffect, useRef, useState } from 'react';
import { Check, Flame, Lock } from 'lucide-react';
import GoldCoin from '../ui/GoldCoin';
import { MAX_EQUIPPED_MISSILES, MISSILES } from '../../data/gameData';
import { preloadMissilesAssets } from '../../utils/assetPreloader';
import { soundManager } from '../../utils/soundManager';
import { beastAudio, triggerHapticBlast } from '../../audio/BeastAudio';

export default function MissilesPage({
  progress,
  onToggleEquipMissile,
  onUnlockMissile,
  onBackToLobby,
}) {
  const [shakingId, setShakingId] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const [brokenIds, setBrokenIds] = useState({});
  const [equipSpark, setEquipSpark] = useState(null);
  const [unlockBurst, setUnlockBurst] = useState(null);
  const [spendPop, setSpendPop] = useState(null);
  const sparkTimerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const shakeTimerRef = useRef(null);
  const burstTimerRef = useRef(null);
  const spendTimerRef = useRef(null);

  useEffect(() => {
    preloadMissilesAssets();
  }, []);

  useEffect(() => () => {
    window.clearTimeout(sparkTimerRef.current);
    window.clearTimeout(toastTimerRef.current);
    window.clearTimeout(shakeTimerRef.current);
    window.clearTimeout(burstTimerRef.current);
    window.clearTimeout(spendTimerRef.current);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onBackToLobby?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBackToLobby]);

  const canvasRef = useRef(null);
  const scrollRef = useRef(null);
  const dragRef = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });

  const coins = Math.max(0, Math.floor(progress.coins || 0));
  const unlockedIds = progress.unlockedMissiles || ['basic-small', 'basic-medium', 'basic-large'];
  const equippedIds = progress.equippedMissiles || ['basic-small', 'basic-medium', 'basic-large'];

  const showToast = (msg) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 1800);
  };

  const triggerShake = (id, msg) => {
    soundManager.playError();
    setShakingId(null);
    requestAnimationFrame(() => setShakingId(id));
    window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => setShakingId((cur) => (cur === id ? null : cur)), 380);
    showToast(msg);
  };

  // Light drifting spark motes over blurred hangar background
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

    const sparks = Array.from({ length: 24 }, (_, i) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 1.5 + (i % 4) * 0.9,
      vy: 20 + Math.random() * 26,
      drift: (Math.random() - 0.5) * 18,
      alpha: 0.25 + Math.random() * 0.42,
    }));

    const loop = (now) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      sparks.forEach((s, idx) => {
        s.y -= s.vy * dt;
        s.x += s.drift * dt;
        if (s.y < -12) { s.y = h + 12; s.x = Math.random() * w; }
        if (s.x < -12) s.x = w + 12;
        if (s.x > w + 12) s.x = -12;
        ctx.fillStyle = idx % 2 === 0 ? `rgba(253, 224, 71, ${s.alpha})` : `rgba(251, 113, 133, ${s.alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      });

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
  }, []);

  const handleWheel = (e) => {
    const el = scrollRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const handlePointerDown = (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = scrollRef.current;
    if (!el) return;
    dragRef.current = { active: true, startX: e.clientX, scrollLeft: el.scrollLeft, moved: false };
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

  const handleCardClick = (m) => {
    if (dragRef.current.moved) return;
    soundManager.unlock();
    beastAudio.playMissileArm(m.id);
    triggerHapticBlast(m.id, true);

    const isUnlocked = m.cost === 0 || unlockedIds.includes(m.id);
    const isEquipped = equippedIds.includes(m.id);

    if (!isUnlocked) {
      if (coins < m.cost) {
        const missing = Math.max(0, m.cost - coins);
        triggerShake(m.id, `Need ${missing.toLocaleString()} more coins!`);
        return;
      }
      if (onUnlockMissile(m.id) === false) {
        triggerShake(m.id, 'Could not unlock missile.');
        return;
      }
      beastAudio.playEquipChime();
      setUnlockBurst({ id: m.id, key: Date.now() });
      setSpendPop({ amount: m.cost, key: Date.now() });
      window.clearTimeout(burstTimerRef.current);
      burstTimerRef.current = window.setTimeout(() => setUnlockBurst(null), 1000);
      window.clearTimeout(spendTimerRef.current);
      spendTimerRef.current = window.setTimeout(() => setSpendPop(null), 1200);
      showToast(`${m.name} unlocked!`);
      return;
    }

    if (isEquipped) {
      if (equippedIds.length <= 1) {
        triggerShake(m.id, 'Keep at least 1!');
        return;
      }
      onToggleEquipMissile(m.id);
    } else {
      if (equippedIds.length >= MAX_EQUIPPED_MISSILES) {
        triggerShake(m.id, 'Max 3 missiles! Unselect one first');
        return;
      }
      onToggleEquipMissile(m.id);
      beastAudio.playEquipChime();
      window.clearTimeout(sparkTimerRef.current);
      setEquipSpark({ id: m.id, key: Date.now() });
      sparkTimerRef.current = window.setTimeout(() => setEquipSpark(null), 580);
    }
  };

  return (
    <div className="relative flex h-dvh w-screen flex-col overflow-hidden bg-slate-950 text-white select-none safe-pad">
      {/* Softly blurred hangar background (GPU-isolated so laptop 1080p compositing stays 60 FPS) */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ contain: 'strict' }}
      >
        <img
          src="/assets/lobby-hangar.webp"
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          className="h-full w-full object-cover blur-[3px] scale-105 brightness-60 transform-gpu"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-transparent to-slate-950/70" />
      </div>

      {/* Subtle spark motes */}
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 z-[1] h-full w-full" />

      {/* ULTRA-CLEAN TOP BAR */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-1 sm:px-3 pt-0.5 shrink-0">
        <button
          onClick={onBackToLobby}
          className="border-[3px] border-black border-b-[5px] bg-slate-800/95 px-4 sm:px-5 py-1.5 sm:py-2 font-cartoon text-xs sm:text-sm tracking-wider text-white uppercase shadow-lg transition hover:bg-slate-700 active:translate-y-1 active:border-b-2 cursor-pointer"
          style={{ transform: 'skewX(-14deg)' }}
        >
          <span className="inline-block text-arcade-outline" style={{ transform: 'skewX(14deg)' }}>
            ← Lobby
          </span>
        </button>

        {/* Center MISSILES + X / 3 */}
        <div
          className="border-[3px] border-black border-b-[5px] bg-gradient-to-r from-orange-500 via-red-500 to-rose-600 px-5 sm:px-8 py-1 sm:py-1.5 shadow-[0_6px_18px_rgba(244,63,94,0.5)]"
          style={{ transform: 'skewX(-14deg)' }}
        >
          <div className="flex items-center gap-2.5" style={{ transform: 'skewX(14deg)' }}>
            <span className="font-cartoon text-sm sm:text-lg tracking-[0.14em] text-white uppercase text-arcade-outline">
              Missiles
            </span>
            <span className="rounded-lg border-2 border-black bg-slate-950/90 px-2 py-0.5 font-ui text-xs font-bold text-emerald-300 tabular-nums">
              {unlockedIds.length} / {MISSILES.length}
            </span>
          </div>
        </div>

        {/* Golden Coins Box */}
        <div
          className="relative flex items-center border-2 border-black border-b-[4px] bg-gradient-to-b from-yellow-300 via-amber-400 to-yellow-500 px-3 sm:px-4 py-1 shadow-lg"
          style={{ transform: 'skewX(-14deg)' }}
        >
          <div className="flex items-center gap-1.5" style={{ transform: 'skewX(14deg)' }}>
            <GoldCoin size={22} spin />
            <span className="font-display text-xs sm:text-sm text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.85)] tabular-nums">
              {coins.toLocaleString()}
            </span>
          </div>
          {spendPop && (
            <span
              key={spendPop.key}
              className="coin-spend-pop pointer-events-none absolute left-1/2 top-full mt-1 whitespace-nowrap rounded-lg border-2 border-black bg-rose-600 px-2 py-0.5 font-display text-xs text-yellow-200 shadow-xl z-50"
            >
              -{spendPop.amount.toLocaleString()}
            </span>
          )}
        </div>
      </header>

      {/* Brief Toast Feedback */}
      {toastMsg && (
        <div className="stat-reveal pointer-events-none fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-40 rounded-xl border-[3px] border-black bg-slate-950/95 px-4 py-1.5 shadow-2xl whitespace-nowrap">
          <span className="font-cartoon text-xs sm:text-sm tracking-wide text-amber-300 uppercase">
            {toastMsg}
          </span>
        </div>
      )}

      {/* BRIGHT GLOSSY CARTOON MISSILE CARDS */}
      <main className="relative z-10 flex flex-1 min-h-0 flex-col items-center justify-center">
        <div
          ref={scrollRef}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className="missile-scroll snap-x snap-proximity flex w-full items-center gap-4 sm:gap-6 px-5 sm:px-10 py-6 cursor-grab active:cursor-grabbing"
        >
          {MISSILES.map((m, idx) => {
            const isUnlocked = m.cost === 0 || unlockedIds.includes(m.id);
            const isEquipped = isUnlocked && equippedIds.includes(m.id);
            const canAfford = !isUnlocked && coins >= m.cost;
            const isFinalNuke = idx === MISSILES.length - 1;
            const isShaking = shakingId === m.id;
            const isBroken = Boolean(brokenIds[m.id]);

            return (
              <div
                key={m.id}
                className={`snap-center relative flex-shrink-0 flex flex-col items-center gap-2.5 ${
                  isShaking ? 'card-shake' : ''
                }`}
              >
                {/* Missile Display Card */}
                <div
                  role="presentation"
                  onClick={() => handleCardClick(m)}
                  className={`missile-card group relative w-44 h-52 sm:w-52 sm:h-60 md:h-[264px] rounded-[24px] border-[3px] border-b-[8px] flex flex-col justify-end overflow-visible transition-transform duration-200 hover:-translate-y-1.5 hover:scale-[1.03] active:scale-95 cursor-pointer ${
                    isEquipped
                      ? 'border-emerald-300 border-b-emerald-600 ring-4 ring-emerald-400/75 shadow-[0_0_28px_rgba(52,211,153,0.8),0_14px_26px_rgba(0,0,0,0.62)]'
                      : isFinalNuke && !isUnlocked
                      ? 'border-amber-400/90 border-b-amber-700 shadow-[0_0_24px_rgba(251,191,36,0.4),0_14px_24px_rgba(0,0,0,0.65)]'
                      : 'border-black border-b-black/85 shadow-[0_14px_24px_rgba(0,0,0,0.65)]'
                  }`}
                >
                  {/* Full-bleed edge-to-edge explosive card illustration */}
                  <div className={`absolute inset-0 overflow-hidden rounded-[20px] bg-slate-900 bg-gradient-to-b ${m.cardAccent}`}>
                    {m.cardArt && !isBroken ? (
                      <img
                        src={m.cardArt}
                        alt={m.name}
                        loading="eager"
                        decoding="async"
                        fetchPriority={idx < 6 ? 'high' : 'auto'}
                        draggable={false}
                        onError={() =>
                          setBrokenIds((prev) => ({ ...prev, [m.id]: true }))
                        }
                        className={`absolute inset-0 h-full w-full object-cover object-center transition-transform duration-200 group-hover:scale-110 ${
                          !isUnlocked ? 'brightness-[0.68] saturate-[0.72]' : ''
                        }`}
                      />
                    ) : (
                      /* Explosive full-bleed layered comic poster fallback (Frost / Acid / Nuke) */
                      <>
                        {/* Radial action sunburst rays */}
                        <div
                          className="card-sunburst pointer-events-none absolute -inset-[45%] opacity-55"
                          style={{
                            background:
                              m.id === 'ice'
                                ? 'repeating-conic-gradient(from 0deg, rgba(224,242,254,0.45) 0deg 10deg, rgba(14,165,233,0.05) 10deg 22deg)'
                                : m.id === 'acid'
                                ? 'repeating-conic-gradient(from 0deg, rgba(190,242,100,0.48) 0deg 10deg, rgba(126,34,206,0.08) 10deg 22deg)'
                                : 'repeating-conic-gradient(from 0deg, rgba(254,240,138,0.6) 0deg 9deg, rgba(220,38,38,0.08) 9deg 21deg)',
                          }}
                        />
                        {/* Blinding blast wave ring */}
                        <div
                          className="card-ring-pulse pointer-events-none absolute left-[38%] top-[58%] h-36 w-36 rounded-full border-[6px]"
                          style={{
                            borderColor:
                              m.id === 'ice'
                                ? 'rgba(224,242,254,0.88)'
                                : m.id === 'acid'
                                ? 'rgba(190,242,100,0.85)'
                                : 'rgba(254,249,195,0.92)',
                            boxShadow:
                              m.id === 'ice'
                                ? '0 0 28px rgba(56,189,248,0.9), inset 0 0 18px rgba(224,242,254,0.75)'
                                : m.id === 'acid'
                                ? '0 0 28px rgba(163,230,53,0.88), inset 0 0 20px rgba(168,85,247,0.75)'
                                : '0 0 34px rgba(251,146,60,0.95), inset 0 0 24px rgba(254,240,138,0.9)',
                          }}
                        />
                        {/* Layered billowing blast cloud anchored to rocket tail */}
                        <img
                          src="/assets/vfx/explosion-fire.webp"
                          alt=""
                          draggable={false}
                          className="pointer-events-none absolute -bottom-10 -left-10 h-44 w-44 object-contain opacity-90 transition-transform duration-300 group-hover:scale-115"
                          style={{
                            filter:
                              m.id === 'ice'
                                ? 'hue-rotate(175deg) saturate(1.4) brightness(1.25)'
                                : m.id === 'acid'
                                ? 'hue-rotate(78deg) saturate(1.7) brightness(1.08)'
                                : 'saturate(1.35) brightness(1.15)',
                          }}
                        />
                        {/* Dynamic floating shards / droplets / embers */}
                        <div className="pointer-events-none absolute inset-0">
                          {[
                            { l: '14%', t: '18%', s: 10 },
                            { l: '78%', t: '16%', s: 8 },
                            { l: '24%', t: '38%', s: 7 },
                            { l: '84%', t: '44%', s: 9 },
                            { l: '62%', t: '26%', s: 6 },
                            { l: '12%', t: '62%', s: 12 },
                          ].map((sp, i) => (
                            <span
                              key={i}
                              className="absolute rounded-full border border-black/40"
                              style={{
                                left: sp.l,
                                top: sp.t,
                                width: sp.s,
                                height: sp.s,
                                background:
                                  m.id === 'ice'
                                    ? i % 2 === 0 ? '#e0f2fe' : '#38bdf8'
                                    : m.id === 'acid'
                                    ? i % 2 === 0 ? '#bef264' : '#c084fc'
                                    : i % 2 === 0 ? '#fef08a' : '#fb923c',
                                boxShadow:
                                  m.id === 'ice'
                                    ? '0 0 10px #7dd3fc'
                                    : m.id === 'acid'
                                    ? '0 0 10px #a3e635'
                                    : '0 0 10px #f97316',
                              }}
                            />
                          ))}
                        </div>
                        {/* Oversized painted rocket sprite launching edge-to-edge */}
                        {isBroken ? (
                          <Flame className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 h-24 w-24 text-white drop-shadow-[0_6px_8px_rgba(0,0,0,0.5)]" />
                        ) : (
                          <img
                            src={m.image}
                            alt={m.name}
                            loading="eager"
                            decoding="async"
                            draggable={false}
                            onError={() =>
                              setBrokenIds((prev) => ({ ...prev, [m.id]: true }))
                            }
                            className={`relative z-10 h-[86%] w-[96%] ml-auto mr-auto -mt-1 object-contain -rotate-[18deg] scale-110 drop-shadow-[0_14px_18px_rgba(0,0,0,0.65)] transition-transform duration-300 group-hover:scale-120 group-hover:translate-x-1 group-hover:-translate-y-1 ${
                              !isUnlocked ? 'brightness-[0.72] saturate-[0.72]' : ''
                            }`}
                          />
                        )}
                      </>
                    )}

                    {/* Subtle top sheen + rich bottom readability gradient */}
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-white/25 to-transparent" />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/92 via-black/52 to-transparent" />
                  </div>

                  {/* Corner padlock badge (top-left ONLY when locked) */}
                  {!isUnlocked && (
                    <div className="absolute -top-2.5 -left-2.5 z-20 flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-black bg-slate-950 text-amber-300 shadow-lg">
                      <Lock className="h-4 w-4" strokeWidth={2.6} />
                    </div>
                  )}

                  {/* Bold circular green Tick Mark (✓) floating on top-right when Equipped */}
                  {isEquipped && (
                    <div className="tick-pop absolute -top-3 -right-3 z-20 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-[3px] border-black bg-emerald-400 text-slate-950 shadow-[0_5px_12px_rgba(0,0,0,0.6)]">
                      <Check className="h-5 w-5 sm:h-6 sm:w-6" strokeWidth={3.6} />
                    </div>
                  )}

                  {/* Celebratory sparkle burst when equipping a missile */}
                  {equipSpark && equipSpark.id === m.id && (
                    <div
                      key={equipSpark.key}
                      className="pointer-events-none absolute -top-1 -right-1 z-30"
                    >
                      {Array.from({ length: 8 }).map((_, si) => {
                        const ang = (Math.PI * 2 * si) / 8;
                        const dist = 28 + (si % 2) * 14;
                        return (
                          <span
                            key={si}
                            className="equip-sparkle absolute h-2.5 w-2.5 rounded-full border border-black"
                            style={{
                              backgroundColor: ['#fde047', '#34d399', '#ffffff', '#38bdf8'][si % 4],
                              '--ex': `${Math.round(Math.cos(ang) * dist)}px`,
                              '--ey': `${Math.round(Math.sin(ang) * dist)}px`,
                            }}
                          />
                        );
                      })}
                    </div>
                  )}

                  {/* Real 3D Gold Coin Shower on Missile Unlock */}
                  {unlockBurst && unlockBurst.id === m.id && (
                    <div
                      key={unlockBurst.key}
                      className="pointer-events-none absolute left-1/2 top-1/2 z-40"
                    >
                      {Array.from({ length: 10 }).map((_, i) => {
                        const ang = -Math.PI + (Math.PI * (i + 0.5)) / 10;
                        const dist = 54 + (i % 3) * 24;
                        return (
                          <span
                            key={`mc-${i}`}
                            className="coin-burst-fly absolute"
                            style={{
                              '--cx': `${Math.round(Math.cos(ang) * dist)}px`,
                              '--cy': `${Math.round(Math.sin(ang) * dist - 28)}px`,
                              animationDelay: `${(i % 4) * 40}ms`,
                            }}
                          >
                            <GoldCoin size={18 + (i % 2) * 5} />
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {/* Bold readable missile name anchored over bottom gradient */}
                  <div className="relative z-10 w-full flex flex-col items-center pb-2.5 px-2">
                    <span className="missile-card-title font-cartoon text-xl sm:text-2xl tracking-wider text-white uppercase leading-none text-arcade-title">
                      {m.name}
                    </span>
                  </div>
                </div>

                {/* UNDER EACH MISSILE: ONLY Select button (owned) OR Price button (locked) */}
                {!isUnlocked ? (
                  <button
                    onClick={() => handleCardClick(m)}
                    className={`missile-card-btn relative w-[92%] overflow-hidden border-[3px] border-black border-b-[5px] py-1.5 sm:py-2 font-cartoon text-xs sm:text-sm tracking-wider uppercase shadow-[0_6px_14px_rgba(0,0,0,0.6)] transition active:translate-y-1 active:border-b-2 cursor-pointer ${
                      canAfford
                        ? 'buy-pulse bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 text-slate-950 hover:scale-105 hover:brightness-110'
                        : isFinalNuke
                        ? 'bg-gradient-to-r from-purple-900 via-rose-800 to-amber-700 text-amber-100 hover:brightness-110'
                        : 'bg-gradient-to-b from-rose-700 via-red-800 to-amber-800 text-amber-100 hover:brightness-110'
                    }`}
                    style={{ transform: 'skewX(-14deg)' }}
                  >
                    <span
                      className={`relative z-10 inline-flex items-center justify-center gap-1.5 ${
                        canAfford ? '' : 'text-arcade-outline'
                      }`}
                      style={{ transform: 'skewX(14deg)' }}
                    >
                      {!canAfford && <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                      <GoldCoin size={18} spin={canAfford} />
                      <span className="tabular-nums">{m.cost.toLocaleString()}</span>
                    </span>
                    {canAfford && (
                      <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/50" />
                    )}
                  </button>
                ) : isEquipped ? (
                  <button
                    onClick={() => handleCardClick(m)}
                    className="missile-card-btn relative w-[92%] overflow-hidden border-[3px] border-black border-b-[5px] bg-gradient-to-b from-emerald-400 to-green-600 py-1.5 sm:py-2 font-cartoon text-xs sm:text-sm tracking-widest text-slate-950 uppercase shadow-[0_6px_16px_rgba(34,197,94,0.45)] transition hover:brightness-105 active:translate-y-1 active:border-b-2 cursor-pointer"
                    style={{ transform: 'skewX(-14deg)' }}
                  >
                    <span
                      className="relative z-10 inline-flex items-center justify-center gap-1.5"
                      style={{ transform: 'skewX(14deg)' }}
                    >
                      <Check className="w-4 h-4" strokeWidth={3.2} />
                      <span>Selected</span>
                    </span>
                  </button>
                ) : (
                  <button
                    onClick={() => handleCardClick(m)}
                    className="missile-card-btn group relative w-[92%] overflow-hidden border-[3px] border-black border-b-[5px] bg-gradient-to-b from-sky-300 via-sky-400 to-amber-400 py-1.5 sm:py-2 font-cartoon text-xs sm:text-sm tracking-widest text-slate-950 uppercase shadow-[0_6px_16px_rgba(56,189,248,0.45)] transition hover:scale-105 hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer"
                    style={{ transform: 'skewX(-14deg)' }}
                  >
                    <span
                      className="relative z-10 inline-block"
                      style={{ transform: 'skewX(14deg)' }}
                    >
                      Select
                    </span>
                    <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/45" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
