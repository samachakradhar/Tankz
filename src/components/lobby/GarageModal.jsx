import { useEffect, useRef, useState } from 'react';
import {
  X,
  Shield,
  Flame,
  Gauge,
  Zap,
  Lock,
  Check,
  ArrowUpCircle,
  Trophy,
  Star,
} from 'lucide-react';
import { TANKS, getTankStats } from '../../data/gameData';
import { drawPlayerTank } from '../../utils/tankRenderer';

export default function GarageModal({
  progress,
  onClose,
  onSelectTank,
  onUnlockTank,
  onUpgradeTank,
}) {
  const [viewedId, setViewedId] = useState(
    progress.selectedTank || 'recruit-scout'
  );
  const canvasRef = useRef(null);

  const bankPoints = Math.max(
    0,
    (progress.totalScore || 0) - (progress.spentScore || 0)
  );
  const unlocked = progress.unlockedTanks?.includes(viewedId);
  const isSelected = progress.selectedTank === viewedId;
  const upgradeLevel = progress.tankUpgrades?.[viewedId] || 1;
  const stats = getTankStats(viewedId, upgradeLevel);
  const canAffordUnlock = bankPoints >= stats.tank.cost;
  const canAffordUpgrade =
    stats.upgradeCost !== null && bankPoints >= stats.upgradeCost;

  // Animated garage turntable preview
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    const start = performance.now();

    const draw = (now) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }
      const t = (now - start) / 1000;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Garage spotlight backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#1e293b');
      bg.addColorStop(1, '#0f172a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Overhead light cone
      const cone = ctx.createRadialGradient(w * 0.5, 10, 10, w * 0.5, h * 0.52, w * 0.42);
      cone.addColorStop(0, stats.tank.palette.glow);
      cone.addColorStop(1, 'rgba(15,23,42,0)');
      ctx.fillStyle = cone;
      ctx.fillRect(0, 0, w, h);

      // Turntable floor platform
      const floorY = h * 0.78;
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = stats.tank.palette.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(w * 0.5, floorY + 2, Math.min(130, w * 0.4), 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle garage grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }

      const scale = Math.min(1.5, Math.max(1.0, w / 250));
      drawPlayerTank(ctx, {
        tankId: viewedId,
        x: w * 0.5,
        y: floorY,
        angle: 0,
        wheelPhase: t * 0.9,
        turretAngle: -0.2 + Math.sin(t * 2.1) * 0.12,
        recoil: 0,
        time: t,
        scale,
        idleBounce: Math.abs(Math.sin(t * 7.5)) * 1.9,
        shieldGlow: viewedId === 'supreme-juggernaut' ? 0.32 + Math.sin(t * 4) * 0.14 : 0,
        upgradeLevel,
      });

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
  }, [viewedId, upgradeLevel, stats.tank.palette.accent, stats.tank.palette.glow]);

  const statItems = [
    { label: 'Armor', value: stats.display.armor, color: 'bg-sky-400', Icon: Shield },
    { label: 'Firepower', value: stats.display.firepower, color: 'bg-rose-400', Icon: Flame },
    { label: 'Speed', value: stats.display.speed, color: 'bg-emerald-400', Icon: Gauge },
    { label: 'Reload', value: stats.display.reload, color: 'bg-amber-400', Icon: Zap },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4">
      <div className="modal-pop w-full max-w-4xl max-h-[94vh] flex flex-col rounded-[28px] bg-gradient-to-b from-slate-800 to-slate-950 border-[4px] border-emerald-400 shadow-[0_14px_45px_rgba(0,0,0,0.65)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3 bg-slate-950/70 border-b-2 border-slate-700 shrink-0">
          <div>
            <h2 className="font-display text-xl sm:text-2xl text-emerald-300 tracking-wide">
              Tankers Garage
            </h2>
            <p className="text-xs font-semibold text-slate-300">
              5 upgradeable tanks • Each with its own commander
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded-xl bg-amber-400/15 border-2 border-amber-400 px-3 py-1.5">
              <Trophy className="w-4 h-4 text-amber-300" />
              <span className="font-display text-sm sm:text-base text-amber-300 tabular-nums">
                {bankPoints.toLocaleString()}
              </span>
              <span className="hidden sm:inline text-[10px] font-bold text-amber-200 uppercase">
                Pts
              </span>
            </div>
            <button
              onClick={onClose}
              aria-label="Close Garage"
              className="arcade-btn w-10 h-10 rounded-xl bg-rose-500 border-[3px] border-slate-950 text-white flex items-center justify-center shadow-[0_4px_0_#881337]"
            >
              <X className="w-5 h-5" strokeWidth={3} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          {/* Tank Roster Sidebar */}
          <div className="sm:w-56 md:w-64 shrink-0 bg-slate-950/40 border-b-2 sm:border-b-0 sm:border-r-2 border-slate-700 p-2 sm:p-3 flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto modal-scroll">
            {TANKS.map((t) => {
              const tUnlocked = progress.unlockedTanks?.includes(t.id);
              const tSelected = progress.selectedTank === t.id;
              const tLvl = progress.tankUpgrades?.[t.id] || 1;
              const active = viewedId === t.id;

              return (
                <button
                  key={t.id}
                  onClick={() => setViewedId(t.id)}
                  className={`arcade-btn shrink-0 sm:w-full flex items-center gap-2.5 rounded-2xl px-3 py-2.5 border-[3px] text-left transition ${
                    active
                      ? 'bg-emerald-500/25 border-emerald-400 text-white'
                      : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700/80'
                  }`}
                >
                  <div
                    className="w-9 h-9 rounded-xl border-2 border-slate-950 flex items-center justify-center font-display text-sm text-slate-950 shrink-0"
                    style={{ backgroundColor: t.palette.hullTop }}
                  >
                    {tUnlocked ? `#${t.index}` : <Lock className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0 leading-tight flex-1">
                    <div className="font-display text-xs sm:text-sm truncate">
                      {t.name}
                    </div>
                    <div className="text-[10px] font-bold flex items-center gap-1.5 text-slate-300">
                      {tSelected ? (
                        <span className="text-emerald-300">Equipped</span>
                      ) : tUnlocked ? (
                        <span className="text-amber-300">LV {tLvl}</span>
                      ) : (
                        <span className="text-amber-200">{t.cost} pts</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Tank Detail Panel */}
          <div className="flex-1 min-h-0 p-3 sm:p-5 flex flex-col gap-3 modal-scroll">
            <div className="relative h-[155px] sm:h-[195px] rounded-2xl border-[3px] border-slate-700 overflow-hidden shrink-0">
              <canvas ref={canvasRef} className="w-full h-full block" />
              <div className="absolute top-2.5 left-3 rounded-full bg-slate-950/80 border border-slate-600 px-3 py-1 text-xs font-bold text-sky-300">
                Cmdr. {stats.tank.commander}
              </div>
              <div className="absolute top-2.5 right-3 flex items-center gap-1 rounded-full bg-amber-400 border-2 border-slate-950 px-2.5 py-0.5 font-display text-xs text-slate-950">
                <Star className="w-3.5 h-3.5 fill-slate-950" />
                <span>
                  LV {stats.level}/{stats.tank.maxLevel}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl sm:text-2xl text-amber-300">
                  {stats.tank.name}
                </h3>
                <p className="text-xs sm:text-sm font-semibold text-slate-300">
                  {stats.tank.tagline}
                </p>
              </div>
              <div className="rounded-xl bg-slate-800/90 border border-slate-600 px-3 py-1.5 text-xs font-bold text-sky-200 shrink-0">
                Survives <span className="text-amber-300 font-display">{stats.maxSurvivedHits}</span> hits!
              </div>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-900/70 border-2 border-slate-700 p-3">
              {statItems.map(({ label, value, color, Icon }) => (
                <div key={label} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1.5 text-slate-200">
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </span>
                    <span className="font-display text-white tabular-nums">
                      {value}
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-slate-800 border border-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${color} transition-all duration-300`}
                      style={{ width: `${value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {!unlocked ? (
                <button
                  disabled={!canAffordUnlock}
                  onClick={() => onUnlockTank(viewedId)}
                  className={`arcade-btn flex-1 min-w-[180px] rounded-2xl py-3 px-4 font-display text-base border-[3px] border-slate-950 flex items-center justify-center gap-2 ${
                    canAffordUnlock
                      ? 'bg-gradient-to-b from-amber-300 to-orange-500 text-slate-950 shadow-[0_5px_0_#9a3412]'
                      : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    {canAffordUnlock
                      ? `UNLOCK (${stats.tank.cost} PTS)`
                      : `NEED ${stats.tank.cost} PTS`}
                  </span>
                </button>
              ) : (
                <>
                  <button
                    disabled={isSelected}
                    onClick={() => onSelectTank(viewedId)}
                    className={`arcade-btn flex-1 min-w-[140px] rounded-2xl py-3 px-4 font-display text-base border-[3px] border-slate-950 flex items-center justify-center gap-2 ${
                      isSelected
                        ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200 cursor-default'
                        : 'bg-gradient-to-b from-emerald-300 to-green-600 text-slate-950 shadow-[0_5px_0_#14532d]'
                    }`}
                  >
                    <Check className="w-5 h-5" strokeWidth={3} />
                    <span>{isSelected ? 'EQUIPPED' : 'SELECT TANK'}</span>
                  </button>

                  {stats.upgradeCost !== null ? (
                    <button
                      disabled={!canAffordUpgrade}
                      onClick={() => onUpgradeTank(viewedId)}
                      className={`arcade-btn flex-1 min-w-[170px] rounded-2xl py-3 px-4 font-display text-base border-[3px] border-slate-950 flex items-center justify-center gap-2 ${
                        canAffordUpgrade
                          ? 'bg-gradient-to-b from-sky-300 to-blue-600 text-slate-950 shadow-[0_5px_0_#1e3a8a]'
                          : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      <ArrowUpCircle className="w-5 h-5" />
                      <span>UPGRADE ({stats.upgradeCost})</span>
                    </button>
                  ) : (
                    <div className="flex-1 min-w-[140px] rounded-2xl py-3 px-4 font-display text-base border-[3px] border-amber-400 bg-amber-400/20 text-amber-300 text-center">
                      MAX LEVEL!
                    </div>
                  )}
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-400 font-semibold">
              Note: Spending points in the garage never reduces your lifetime Score shown in the Lobby!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
