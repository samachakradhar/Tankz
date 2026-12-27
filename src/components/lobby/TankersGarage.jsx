import { useEffect, useRef, useState } from 'react';
import { Check, Flame, Lock, ShieldCheck, Unlock } from 'lucide-react';
import { MISSILES, TANKS, getMainStageCompletion, getTankStats } from '../../data/gameData';
import { preloadTankersAssets } from '../../utils/assetPreloader';
import { soundManager } from '../../utils/soundManager';
import { beastAudio } from '../../audio/BeastAudio';
import CannonLaunchFX from '../game/CannonLaunchFX';
import GoldCoin from '../ui/GoldCoin';

const COMMANDER_CUES = {
  'recruit-scout': "LET'S ROLL!",
  'forest-raider': '👋 READY!',
  'ironclad-blaster': '🔭 ON TARGET!',
  'rocket-vanguard': '👍 LOCKED ON!',
  'supreme-juggernaut': '🫡 AT COMMAND!',
};

export default function TankersGarage({
  progress,
  onSelectTank,
  onUnlockTank,
  onBackToLobby,
}) {
  const initialIndex = Math.max(
    0,
    TANKS.findIndex((t) => t.id === progress.selectedTank)
  );
  const [index, setIndex] = useState(initialIndex);
  const [prevIndex, setPrevIndex] = useState(null);
  const [direction, setDirection] = useState(1); // 1 = next (from right), -1 = prev (from left)
  const [swapNonce, setSwapNonce] = useState(0);
  const [isShaking, setIsShaking] = useState(false);
  const [showCue, setShowCue] = useState(false);
  const [showDust, setShowDust] = useState(false);
  const [btnShake, setBtnShake] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const [sparkBurstKey, setSparkBurstKey] = useState(0);
  const [showSparks, setShowSparks] = useState(false);
  const [spendPop, setSpendPop] = useState(null);
  const [justUnlockedId, setJustUnlockedId] = useState(null);

  const tankImgRef = useRef(null);
  const tankRecoilRef = useRef(null);
  const sceneShakeRef = useRef(null);
  const launchFxRef = useRef(null);
  const toastTimerRef = useRef(null);
  const shakeTimerRef = useRef(null);
  const sparkTimerRef = useRef(null);
  const spendTimerRef = useRef(null);
  const unlockAnimTimerRef = useRef(null);
  const bgTimerRef = useRef(null);

  useEffect(() => {
    preloadTankersAssets(progress.selectedTank);
  }, [progress.selectedTank]);

  useEffect(() => () => {
    window.clearTimeout(toastTimerRef.current);
    window.clearTimeout(shakeTimerRef.current);
    window.clearTimeout(sparkTimerRef.current);
    window.clearTimeout(spendTimerRef.current);
    window.clearTimeout(unlockAnimTimerRef.current);
    window.clearTimeout(bgTimerRef.current);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onBackToLobby?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onBackToLobby]);

  const safeIndex = Math.max(0, Math.min(TANKS.length - 1, index));
  const tank = TANKS[safeIndex];
  const equippedIds = progress.equippedMissiles || ['basic-small', 'basic-medium', 'basic-large'];
  const activeMissile = MISSILES.find((m) => m.id === equippedIds[0]) || MISSILES[0];
  const unlockedTanks = progress.unlockedTanks || ['recruit-scout'];
  const isOwned = tank.cost === 0 || Boolean(unlockedTanks.includes(tank.id));
  const isSelected = isOwned && tank.id === progress.selectedTank;
  const isFinalTank = safeIndex === TANKS.length - 1;
  const upgradeLevel = progress.tankUpgrades?.[tank.id] || 1;
  const stats = getTankStats(tank.id, upgradeLevel);
  const coins = Math.max(0, Math.floor(progress.coins || 0));
  const stageStatus = getMainStageCompletion(progress.completedLevels);
  const stageLocked = Boolean(tank.requiresAllFiveStages && !stageStatus.allDone);
  const canAffordBuy = !isOwned && !stageLocked && coins >= tank.cost;
  const coinsMissing = Math.max(0, tank.cost - coins);

  const showToast = (msg) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2000);
  };

  const triggerShakeFeedback = (msg) => {
    soundManager.playError();
    setBtnShake(false);
    requestAnimationFrame(() => setBtnShake(true));
    window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = window.setTimeout(() => setBtnShake(false), 380);
    showToast(msg);
  };

  const handleBuyTank = () => {
    if (isOwned) return;
    if (stageLocked) {
      triggerShakeFeedback(`Finish all 5 stages first (${stageStatus.completed}/5)!`);
      return;
    }
    if (coins < tank.cost) {
      triggerShakeFeedback(`Need ${coinsMissing.toLocaleString()} more coins!`);
      return;
    }
    if (onUnlockTank(tank.id) === false) {
      triggerShakeFeedback('Could not unlock tank.');
      return;
    }
    const paidAmount = tank.cost;
    setJustUnlockedId(tank.id);
    setSparkBurstKey((k) => k + 1);
    setShowSparks(true);
    setSpendPop({ amount: paidAmount, key: Date.now() });
    showToast(`${tank.name} Unlocked!`);

    window.clearTimeout(sparkTimerRef.current);
    sparkTimerRef.current = window.setTimeout(() => setShowSparks(false), 1050);
    window.clearTimeout(spendTimerRef.current);
    spendTimerRef.current = window.setTimeout(() => setSpendPop(null), 1200);
    window.clearTimeout(unlockAnimTimerRef.current);
    unlockAnimTimerRef.current = window.setTimeout(() => setJustUnlockedId(null), 900);
  };

  const handleTestFire = () => {
    soundManager.unlock();
    beastAudio.playMissileFire(activeMissile.id, tank.index, -0.12);
    launchFxRef.current?.fire({
      tankEl: tankImgRef.current,
      recoilEl: tankRecoilRef.current,
      shakeEl: sceneShakeRef.current,
      tankIndex: tank.index,
      missileId: activeMissile.id,
      missileImage: activeMissile.image,
    });
  };

  // Trigger heavy stop shake, brake dust burst, and commander ready cue when the tank halts
  useEffect(() => {
    setShowCue(false);
    setShowDust(false);
    setIsShaking(false);

    const haltTimer = window.setTimeout(() => {
      setIsShaking(true);
      setShowDust(true);
      setShowCue(true);
    }, swapNonce === 0 ? 70 : 180);

    const shakeEnd = window.setTimeout(() => setIsShaking(false), swapNonce === 0 ? 280 : 380);
    const dustEnd = window.setTimeout(() => setShowDust(false), swapNonce === 0 ? 580 : 700);
    const cueEnd = window.setTimeout(() => setShowCue(false), swapNonce === 0 ? 1650 : 1800);

    return () => {
      clearTimeout(haltTimer);
      clearTimeout(shakeEnd);
      clearTimeout(dustEnd);
      clearTimeout(cueEnd);
    };
  }, [tank.id, swapNonce]);

  const switchTank = (nextIndex, dir) => {
    soundManager.playClick();
    setPrevIndex(safeIndex);
    setDirection(dir);
    setSwapNonce((n) => n + 1);
    setIndex(nextIndex);
    window.clearTimeout(bgTimerRef.current);
    bgTimerRef.current = window.setTimeout(() => setPrevIndex(null), 320);
  };

  const handlePrev = () => {
    switchTank(safeIndex === 0 ? TANKS.length - 1 : safeIndex - 1, -1);
  };

  const handleNext = () => {
    switchTank(safeIndex === TANKS.length - 1 ? 0 : safeIndex + 1, 1);
  };

  const statRows = [
    {
      label: 'Health',
      value: stats.display.health,
      max: stats.display.healthMax,
      unit: ' HP',
      color: 'from-rose-400 via-red-500 to-pink-500',
    },
    {
      label: 'Shield',
      value: stats.display.shield,
      max: stats.display.shieldMax,
      unit: stats.shieldCooldown > 0 ? ` (${stats.shieldCooldown}s)` : '',
      color: 'from-cyan-300 via-sky-400 to-blue-500',
    },
    {
      label: 'Capacity',
      value: stats.display.capacity,
      max: stats.display.capacityMax,
      unit: '',
      color: 'from-violet-400 via-indigo-500 to-purple-500',
    },
    {
      label: 'Power',
      value: stats.display.power,
      max: stats.display.powerMax,
      unit: ' DMG',
      color: 'from-orange-400 to-red-500',
    },
    {
      label: 'Range',
      value: stats.display.rangeMeters,
      max: stats.display.rangeMetersMax,
      unit: 'm',
      color: 'from-yellow-300 to-amber-500',
    },
    {
      label: 'Speed',
      value: stats.display.moveSpeed,
      max: stats.display.moveSpeedMax,
      unit: '',
      color: 'from-emerald-400 to-green-500',
    },
  ];

  return (
    <div
      ref={sceneShakeRef}
      className={`relative flex h-dvh w-screen flex-col overflow-hidden bg-slate-950 text-white select-none safe-pad will-change-transform ${
        isShaking ? 'garage-shake' : ''
      }`}
    >
      {/* Physical Canvas2D Missile Launch Layer directly from the top cannon pipe */}
      <CannonLaunchFX ref={launchFxRef} />

      {/* DEDICATED FULL-SCREEN BLURRED BACKGROUND LAYER (Active + outgoing only, GPU-isolated!) */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ contain: 'strict' }}
      >
        {TANKS.map((t, i) => {
          if (i !== safeIndex && i !== prevIndex) return null;
          const isActive = i === safeIndex;
          return (
            <img
              key={t.id}
              src={t.bgImage}
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="async"
              fetchPriority={isActive ? 'high' : 'low'}
              className={`absolute inset-0 h-full w-full object-cover blur-[3px] scale-105 brightness-75 contrast-95 transform-gpu will-change-[opacity] ${
                isActive
                  ? swapNonce > 0
                    ? 'z-[1] bg-crossfade-in'
                    : 'z-[1] opacity-100'
                  : 'z-0 opacity-100'
              }`}
            />
          );
        })}
        <div className="absolute inset-0 z-[2] bg-slate-950/35" />
        <div
          className="absolute inset-0 z-[2] transition-colors duration-300"
          style={{
            background: `radial-gradient(circle at 30% 56%, ${tank.palette.glow}, transparent 58%)`,
          }}
        />
        <div className="absolute inset-0 z-[2] bg-gradient-to-t from-slate-950/65 via-transparent to-slate-950/45" />
      </div>

      {/* TOP BAR */}
      <header className="relative z-20 flex items-center justify-between gap-2 px-1 sm:px-3 pt-0.5 shrink-0">
        <button
          onClick={onBackToLobby}
          className="border-2 border-black border-b-4 bg-slate-800/95 px-4 sm:px-5 py-1.5 sm:py-2 text-xs sm:text-sm font-display tracking-widest text-white uppercase shadow-lg transition hover:bg-slate-700 active:translate-y-1 active:border-b-0 cursor-pointer"
          style={{ transform: 'skewX(-14deg)' }}
        >
          <span className="inline-block" style={{ transform: 'skewX(14deg)' }}>
            ← Lobby
          </span>
        </button>

        <div
          className="border-[3px] border-black border-b-[5px] bg-gradient-to-r from-violet-500 to-purple-700 px-5 sm:px-7 py-1 sm:py-1.5 font-cartoon text-sm sm:text-lg tracking-[0.14em] uppercase shadow-[0_6px_14px_rgba(0,0,0,0.55)] text-arcade-outline"
          style={{ transform: 'skewX(-14deg)' }}
        >
          <span className="inline-block" style={{ transform: 'skewX(14deg)' }}>
            Tankers Garage
          </span>
        </div>

        <div className="relative flex items-center gap-2 sm:gap-3">
          {/* Matching Golden Coins Parallelogram Box with Real 3D Spinning Gold Coin */}
          <div
            className="relative flex items-center border-2 border-black border-b-[4px] bg-gradient-to-b from-yellow-300 via-amber-400 to-yellow-500 px-3 sm:px-4 py-1 shadow-lg"
            style={{ transform: 'skewX(-14deg)' }}
          >
            <div style={{ transform: 'skewX(14deg)' }} className="flex items-center gap-1.5">
              <GoldCoin size={24} spin />
              <span className="font-display text-xs sm:text-base text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.85)] tabular-nums">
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
          <div className="rounded-lg bg-slate-950/80 px-2 py-1 text-xs font-display tracking-widest text-slate-200 tabular-nums">
            {safeIndex + 1} / {TANKS.length}
          </div>
        </div>
      </header>

      {/* MAIN SPLIT HORIZONTAL CONTENT: 60% Grounded Tank / 38% Comic Stat Panel */}
      <main className="garage-main relative z-10 flex flex-1 min-h-0 flex-row items-center justify-between gap-[2%] px-1 sm:px-3 pb-1">
        {/* LEFT 60%: MASSIVE GROUNDED TANK ON PEDESTAL */}
        <section className="garage-left relative flex w-[60%] h-full flex-col items-center justify-end pb-1">
          {/* Tank Display Stage */}
          <div className="relative flex flex-1 w-full min-h-0 flex-col items-center justify-end">
            {/* Ownership / Lock Status Corner Badge */}
            <div
              className={`absolute top-1 left-2 sm:left-4 z-30 flex items-center gap-1.5 border-2 border-black border-b-[4px] px-3 py-1 shadow-lg ${
                isSelected
                  ? 'bg-gradient-to-r from-emerald-400 to-green-600 text-slate-950'
                  : isOwned
                  ? 'bg-gradient-to-r from-sky-300 to-blue-500 text-slate-950'
                  : canAffordBuy
                  ? 'bg-gradient-to-r from-yellow-300 to-amber-500 text-slate-950 buy-pulse'
                  : isFinalTank
                  ? 'bg-gradient-to-r from-purple-900 via-fuchsia-800 to-amber-700 text-yellow-200'
                  : 'bg-slate-950/92 text-rose-300'
              }`}
              style={{ transform: 'skewX(-12deg)' }}
            >
              <span
                className="inline-flex items-center gap-1.5 font-cartoon text-[10px] sm:text-xs tracking-wider uppercase"
                style={{ transform: 'skewX(12deg)' }}
              >
                {isSelected ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={3.2} />
                    <span>{tank.cost === 0 ? 'FREE • EQUIPPED' : 'EQUIPPED'}</span>
                  </>
                ) : isOwned ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" strokeWidth={2.6} />
                    <span>{tank.cost === 0 ? 'FREE STARTER' : 'OWNED'}</span>
                  </>
                ) : canAffordBuy ? (
                  <>
                    <Unlock className="w-3.5 h-3.5" strokeWidth={2.8} />
                    <span>READY TO BUY!</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" strokeWidth={2.6} />
                    <span>{isFinalTank ? 'FINAL BOSS TANK • LOCKED' : 'LOCKED'}</span>
                  </>
                )}
              </span>
            </div>

            {/* Toast Notification Banner */}
            {toastMsg && (
              <div className="stat-reveal pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 z-40 rounded-xl border-[3px] border-black bg-slate-950/95 px-4 py-1.5 shadow-2xl whitespace-nowrap">
                <span className="font-cartoon text-xs sm:text-sm tracking-wide text-amber-300 uppercase">
                  {toastMsg}
                </span>
              </div>
            )}

            {/* Heavy Grounded Platform Pedestal Disk */}
            <div className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 w-[84%] max-w-[540px] h-5 sm:h-7 rounded-[50%] border-[3px] border-black bg-gradient-to-b from-slate-600 via-slate-800 to-slate-950 shadow-[0_8px_24px_rgba(0,0,0,0.85),inset_0_2px_0_rgba(255,255,255,0.2)]" />

            {/* Multi-layered Realistic Ground Contact Shadow */}
            <div className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 h-5 w-[85%] max-w-[500px] rounded-full bg-black/65 blur-md" />
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 h-2.5 w-[72%] max-w-[420px] rounded-full bg-black/85 blur-[2px]" />

            {/* Unlock Golden Aura Expanding Ring */}
            {justUnlockedId === tank.id && (
              <div className="unlock-aura-ring pointer-events-none absolute left-1/2 top-1/2 z-20 h-60 w-60 rounded-full border-[6px] border-yellow-300 shadow-[0_0_40px_rgba(253,224,71,0.9)]" />
            )}

            {/* Brake Dust Puff Particles */}
            {showDust && (
              <div
                key={`dust-${swapNonce}-${tank.id}`}
                className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 w-[72%] max-w-[430px] h-10 z-20"
              >
                <span className="brake-dust-left absolute left-4 bottom-0 w-9 h-9 rounded-full bg-amber-100/55 blur-[3px]" />
                <span
                  className="brake-dust-left absolute left-14 bottom-1 w-7 h-7 rounded-full bg-slate-200/50 blur-[2px]"
                  style={{ animationDelay: '40ms' }}
                />
                <span className="brake-dust-right absolute right-4 bottom-0 w-9 h-9 rounded-full bg-amber-100/55 blur-[3px]" />
                <span
                  className="brake-dust-right absolute right-14 bottom-1 w-7 h-7 rounded-full bg-slate-200/50 blur-[2px]"
                  style={{ animationDelay: '40ms' }}
                />
              </div>
            )}

            {/* Heavy Rolling / Braking Tank Entrance Wrapper */}
            <div
              key={`${tank.id}-${swapNonce}`}
              className={`relative z-10 flex w-full items-end justify-center mb-3 sm:mb-4 will-change-transform ${
                swapNonce === 0
                  ? 'tank-settle-in'
                  : direction >= 0
                  ? 'tank-brake-right'
                  : 'tank-brake-left'
              }`}
            >
              <div
                ref={tankRecoilRef}
                className="relative flex items-end justify-center will-change-transform"
              >
                <div className="animate-tank-engine-pulse relative flex items-end justify-center">
                  {/* Exhaust Smoke Puffs */}
                  <div className="pointer-events-none absolute left-[8%] bottom-[38%] z-0">
                    <span className="exhaust-puff absolute w-5 h-5 rounded-full bg-slate-200/60 blur-[2px]" />
                    <span
                      className="exhaust-puff absolute w-4 h-4 rounded-full bg-white/50 blur-[2px]"
                      style={{ animationDelay: '0.38s' }}
                    />
                    <span
                      className="exhaust-puff absolute w-6 h-6 rounded-full bg-slate-300/45 blur-[3px]"
                      style={{ animationDelay: '0.76s' }}
                    />
                  </div>

                  {/* Massive Tank Sprite — darkened gracefully when locked */}
                  <img
                    ref={tankImgRef}
                    src={tank.image}
                    alt={tank.name}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    draggable={false}
                    className={`garage-tank-img relative z-10 h-[56vh] sm:h-[64vh] lg:h-[70vh] max-h-[470px] w-auto max-w-[90%] object-contain object-bottom drop-shadow-[0_14px_20px_rgba(0,0,0,0.85)] transition-[filter] duration-200 ${
                      !isOwned ? 'brightness-[0.68] saturate-[0.72]' : 'brightness-100 saturate-100'
                    }`}
                  />

                  {/* Commander Ready Cue (owned tanks only) */}
                  {isOwned && showCue && (
                    <div
                      key={`cue-${tank.id}-${swapNonce}`}
                      className="commander-cue pointer-events-none absolute top-[6%] sm:top-[8%] right-[8%] sm:right-[14%] z-20 rounded-xl border-[3px] border-black bg-amber-300 px-2.5 sm:px-3.5 py-1 shadow-[0_4px_0_rgba(0,0,0,0.8)]"
                    >
                      <span className="font-cartoon text-[11px] sm:text-sm tracking-wide text-slate-950 uppercase whitespace-nowrap">
                        {COMMANDER_CUES[tank.id] || 'READY!'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Outer Prev / Next Buttons */}
            <button
              onClick={handlePrev}
              aria-label="Previous Tank"
              className="garage-arrow-btn absolute left-0 sm:left-1 bottom-2 z-30 flex h-11 w-11 sm:h-13 sm:w-13 items-center justify-center border-[3px] border-black border-b-[5px] bg-slate-900/95 text-lg sm:text-xl font-black text-white shadow-[0_6px_14px_rgba(0,0,0,0.6)] transition-transform duration-100 hover:bg-amber-400 hover:text-slate-950 active:scale-90 cursor-pointer"
              style={{ transform: 'skewX(-12deg)' }}
            >
              <span style={{ transform: 'skewX(12deg)' }}>◀</span>
            </button>

            <button
              onClick={handleNext}
              aria-label="Next Tank"
              className="garage-arrow-btn absolute right-0 sm:right-1 bottom-2 z-30 flex h-11 w-11 sm:h-13 sm:w-13 items-center justify-center border-[3px] border-black border-b-[5px] bg-slate-900/95 text-lg sm:text-xl font-black text-white shadow-[0_6px_14px_rgba(0,0,0,0.6)] transition-transform duration-100 hover:bg-amber-400 hover:text-slate-950 active:scale-90 cursor-pointer"
              style={{ transform: 'skewX(-12deg)' }}
            >
              <span style={{ transform: 'skewX(12deg)' }}>▶</span>
            </button>
          </div>

          {/* Action Bar Beneath Pedestal: Price/Select + Fire Only */}
          <div className="relative z-20 mt-1 flex items-center justify-center gap-2.5 w-full">
            {/* Real 3D Gold Coin Shower + Sparkles on Tank Unlock! */}
            {showSparks && (
              <div
                key={`sparks-${sparkBurstKey}`}
                className="pointer-events-none absolute left-1/2 top-1/2 z-40"
              >
                {Array.from({ length: 14 }).map((_, i) => {
                  const ang = (Math.PI * 2 * i) / 14;
                  const dist = 62 + (i % 3) * 28;
                  return (
                    <span
                      key={`sp-${i}`}
                      className="purchase-spark absolute h-3 w-3 rounded-full border border-black"
                      style={{
                        backgroundColor: ['#fde047', '#4ade80', '#fb923c', '#38bdf8', '#f472b6'][i % 5],
                        '--dx': `${Math.round(Math.cos(ang) * dist)}px`,
                        '--dy': `${Math.round(Math.sin(ang) * dist - 18)}px`,
                      }}
                    />
                  );
                })}
                {Array.from({ length: 12 }).map((_, i) => {
                  const ang = -Math.PI + (Math.PI * (i + 0.5)) / 12;
                  const dist = 68 + (i % 3) * 34;
                  return (
                    <span
                      key={`gc-${i}`}
                      className="coin-burst-fly absolute"
                      style={{
                        '--cx': `${Math.round(Math.cos(ang) * dist)}px`,
                        '--cy': `${Math.round(Math.sin(ang) * dist - 34)}px`,
                        animationDelay: `${(i % 4) * 45}ms`,
                      }}
                    >
                      <GoldCoin size={20 + (i % 2) * 6} />
                    </span>
                  );
                })}
              </div>
            )}

            <div className="garage-actions flex flex-wrap items-center justify-center gap-2.5">
              {/* Smart Buy / Unlock / Select / Equipped Button */}
              {isSelected ? (
                <button
                  disabled
                  className="garage-action-btn relative overflow-hidden border-[3px] border-black border-b-[6px] bg-gradient-to-b from-emerald-400 to-green-600 px-7 sm:px-10 py-2 font-cartoon text-sm sm:text-base tracking-widest text-slate-950 uppercase shadow-[0_8px_20px_rgba(34,197,94,0.45)]"
                  style={{ transform: 'skewX(-14deg)' }}
                >
                  <span className="relative z-10 inline-flex items-center gap-1.5" style={{ transform: 'skewX(14deg)' }}>
                    <Check className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={3.2} />
                    <span>Selected</span>
                  </span>
                </button>
              ) : isOwned ? (
                <button
                  onClick={() => onSelectTank(tank.id)}
                  className="garage-action-btn group relative overflow-hidden border-[3px] border-black border-b-[6px] bg-gradient-to-b from-sky-300 via-sky-400 to-amber-400 px-7 sm:px-10 py-2 font-cartoon text-sm sm:text-base tracking-widest text-slate-950 uppercase shadow-[0_8px_22px_rgba(56,189,248,0.45)] transition hover:scale-105 hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer"
                  style={{ transform: 'skewX(-14deg)' }}
                >
                  <span className="relative z-10 inline-block" style={{ transform: 'skewX(14deg)' }}>
                    Select Tank
                  </span>
                  <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/45" />
                </button>
              ) : canAffordBuy ? (
                <button
                  onClick={handleBuyTank}
                  className="garage-action-btn buy-pulse group relative overflow-hidden border-[3px] border-black border-b-[6px] bg-gradient-to-b from-yellow-300 via-amber-400 to-orange-500 px-6 sm:px-9 py-2 font-cartoon text-sm sm:text-base tracking-wider text-slate-950 uppercase transition hover:scale-105 hover:brightness-110 active:translate-y-1 active:border-b-2 cursor-pointer"
                  style={{ transform: 'skewX(-14deg)' }}
                >
                  <span
                    className="relative z-10 inline-flex items-center gap-2"
                    style={{ transform: 'skewX(14deg)' }}
                  >
                    <GoldCoin size={24} spin />
                    <span>BUY • {tank.cost.toLocaleString()}</span>
                  </span>
                  <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/55" />
                </button>
              ) : (
                <button
                  onClick={handleBuyTank}
                  className={`garage-action-btn relative overflow-hidden border-[3px] border-black border-b-[6px] ${
                    isFinalTank
                      ? 'bg-gradient-to-r from-purple-900 via-rose-800 to-amber-700'
                      : 'bg-gradient-to-b from-rose-700 via-red-800 to-amber-800'
                  } px-6 sm:px-9 py-2 font-cartoon text-sm sm:text-base tracking-wider text-amber-100 uppercase shadow-[0_6px_16px_rgba(0,0,0,0.6)] transition hover:brightness-110 active:scale-95 cursor-pointer ${
                    btnShake ? 'btn-shake' : ''
                  }`}
                  style={{ transform: 'skewX(-14deg)' }}
                >
                  <span
                    className="relative z-10 inline-flex items-center gap-2 text-arcade-outline"
                    style={{ transform: 'skewX(14deg)' }}
                  >
                    <Lock className="w-4 h-4 text-amber-300" />
                    <GoldCoin size={20} spin />
                    <span className="tabular-nums">{tank.cost.toLocaleString()}</span>
                  </span>
                </button>
              )}

              {/* Glowing Dolby Beast TEST FIRE Button */}
              <button
                onClick={handleTestFire}
                className="garage-action-btn group relative overflow-hidden border-[3px] border-black border-b-[5px] bg-gradient-to-b from-amber-300 via-orange-500 to-rose-600 px-3.5 sm:px-5 py-2 font-cartoon text-xs sm:text-sm tracking-wider text-white uppercase shadow-[0_0_18px_rgba(249,115,22,0.7),0_6px_14px_rgba(0,0,0,0.6)] transition hover:scale-105 hover:brightness-110 active:translate-y-1 active:border-b-0 cursor-pointer"
                style={{ transform: 'skewX(-14deg)' }}
              >
                <span
                  className="relative z-10 inline-flex items-center gap-1.5 text-arcade-outline"
                  style={{ transform: 'skewX(14deg)' }}
                >
                  <Flame className="w-4 h-4 text-yellow-200 fill-yellow-300" />
                  <span>Test Fire</span>
                </span>
                <span className="animate-sweep pointer-events-none absolute inset-y-0 -left-full w-1/2 bg-white/45" />
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT 38%: CHUNKY CARTOON COMIC ARCADE PANEL */}
        <aside className="garage-panel relative flex w-[38%] flex-col justify-center rounded-2xl border-[3px] border-black border-b-[8px] border-b-black/85 bg-[#1e293b]/95 px-3.5 pt-6 pb-3 sm:px-5 sm:pt-7 sm:pb-4.5 shadow-[inset_0_2px_0_rgba(255,255,255,0.2),0_18px_36px_rgba(0,0,0,0.68)]">
          {/* Overlapping Skewed Ribbon Header */}
          <div
            key={`ribbon-${tank.id}`}
            className={`stat-reveal absolute -top-4 left-3 sm:left-5 flex items-center border-[3px] border-black border-b-[4px] bg-gradient-to-r px-3 sm:px-4 py-0.5 sm:py-1 shadow-[0_5px_12px_rgba(0,0,0,0.55)] ${
              tank.ribbonClass || 'from-emerald-400 to-green-600 text-slate-950'
            }`}
            style={{ transform: 'skewX(-10deg)' }}
          >
            <span
              className="font-cartoon text-[11px] sm:text-sm tracking-[0.12em] uppercase"
              style={{ transform: 'skewX(10deg)' }}
            >
              ★ TIER {tank.index}
            </span>
          </div>

          {/* Right corner LV + Price / HP pill */}
          <div
            className="absolute -top-3.5 right-3 sm:right-4 border-2 border-black bg-slate-950 px-2 sm:px-2.5 py-0.5 font-ui text-[9px] sm:text-[11px] font-bold text-amber-300 shadow-md"
            style={{ transform: 'skewX(-10deg)' }}
          >
            <span
              className="inline-flex items-center gap-1 text-arcade-outline tabular-nums"
              style={{ transform: 'skewX(10deg)' }}
            >
              {isOwned ? (
                <span>LV {stats.level}/{tank.maxLevel} • {stats.maxHealth} HP</span>
              ) : (
                <>
                  <GoldCoin size={13} />
                  <span>{tank.cost.toLocaleString()}</span>
                </>
              )}
            </span>
          </div>

          {/* Title, tagline & perks */}
          <div key={tank.id} className="stat-reveal">
            <h2 className="garage-title font-cartoon text-xl sm:text-2xl md:text-3xl tracking-wide text-white uppercase leading-none text-arcade-title">
              {tank.name}
            </h2>
            <p className="garage-tagline mt-1 mb-2 text-[10px] sm:text-xs font-semibold text-sky-100/90 leading-snug">
              {tank.tagline} • <span className="text-amber-300">Cmdr. {tank.commander}</span>
            </p>

            <div className="garage-perks mb-2 flex flex-wrap gap-1">
              {(tank.perks || []).map((perk) => (
                <span
                  key={perk}
                  className="rounded-lg border-2 border-black bg-slate-900 px-1.5 sm:px-2 py-0.5 font-ui text-[9px] sm:text-[10px] font-bold tracking-wide text-amber-200 shadow-[0_2px_0_rgba(0,0,0,0.65)]"
                >
                  {perk}
                </span>
              ))}
            </div>
          </div>

          {/* Crisp Horizontal Divider Bar */}
          <div className="mb-1.5 sm:mb-2 h-[3px] w-full rounded-full bg-black/55 shadow-[0_1px_0_rgba(255,255,255,0.14)]" />

          {/* Chunky Glossy Arcade Stat Bars */}
          <div className="garage-stats flex flex-col gap-1 sm:gap-1.5">
            {statRows.map((stat) => (
              <StatBar key={stat.label} label={stat.label} stat={stat} />
            ))}
          </div>
        </aside>
      </main>
    </div>
  );
}

function StatBar({ label, stat }) {
  const pct = Math.min(100, Math.round((stat.value / Math.max(1, stat.max)) * 100));
  return (
    <div>
      <div className="garage-stat-row mb-0.5 flex items-center justify-between font-ui text-[10px] sm:text-xs font-bold tracking-wider uppercase">
        <span className="text-slate-100 text-arcade-outline">{label}</span>
        <span className="garage-stat-val font-ui text-[11px] sm:text-xs font-bold text-amber-300 tabular-nums text-arcade-outline">
          {stat.value}
          <span className="text-white/80">/{stat.max}{stat.unit || ''}</span>
        </span>
      </div>
      <div className="garage-stat-track relative h-3 sm:h-4 w-full overflow-hidden rounded-full border-2 border-black bg-slate-950/90 shadow-[inset_0_2px_4px_rgba(0,0,0,0.8)]">
        <div
          className={`relative h-full rounded-full bg-gradient-to-r ${stat.color} transition-[width] duration-300 ease-out overflow-hidden`}
          style={{ width: `${pct}%` }}
        >
          <div className="pointer-events-none absolute top-[2px] left-1 right-1 h-[35%] rounded-full bg-white/30" />
        </div>
      </div>
    </div>
  );
}
