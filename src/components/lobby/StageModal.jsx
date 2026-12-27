import { useEffect, useState } from 'react';
import { X, Lock, Star, CheckCircle2, Crown, Swords } from 'lucide-react';
import { STAGES, isLevelUnlocked } from '../../data/gameData';
import EpicLock from '../ui/EpicLock';

export default function StageModal({
  progress,
  onClose,
  onSelectStageLevel,
}) {
  const [activeStageId, setActiveStageId] = useState(
    progress.selectedStage || 'forest'
  );
  const activeStage =
    STAGES.find((s) => s.id === activeStageId) || STAGES[0];

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/72 backdrop-blur-sm p-2 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="modal-pop w-full max-w-4xl max-h-[94vh] flex flex-col rounded-[28px] bg-gradient-to-b from-sky-900 to-slate-900 border-[4px] border-amber-400 shadow-[0_14px_45px_rgba(0,0,0,0.6)] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-slate-950/60 border-b-2 border-slate-700/80 shrink-0">
          <div>
            <h2 className="font-display text-xl sm:text-2xl text-amber-300 tracking-wide">
              Select Stage & Level
            </h2>
            <p className="text-xs font-semibold text-sky-200">
              6 battle zones • 5 progressively harder levels each
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Stages"
            className="arcade-btn w-10 h-10 rounded-xl bg-rose-500 border-[3px] border-slate-950 text-white flex items-center justify-center shadow-[0_4px_0_#881337]"
          >
            <X className="w-5 h-5" strokeWidth={3} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          {/* Theme tabs */}
          <div className="sm:w-56 md:w-64 shrink-0 bg-slate-950/45 border-b-2 sm:border-b-0 sm:border-r-2 border-slate-700/80 p-2 sm:p-3 flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto modal-scroll">
            {STAGES.map((stage) => {
              const isActive = stage.id === activeStage.id;
              const unlockedCount = stage.levels.filter((lv) =>
                isLevelUnlocked(progress, stage.id, lv.levelNumber)
              ).length;
              const clearedCount = stage.levels.filter(
                (lv) => progress.completedLevels?.[lv.id]
              ).length;

              return (
                <button
                  key={stage.id}
                  onClick={() => setActiveStageId(stage.id)}
                  className={`arcade-btn shrink-0 sm:w-full flex items-center gap-2.5 rounded-2xl px-3 py-2.5 border-[3px] text-left transition ${
                    isActive
                      ? `bg-gradient-to-r ${stage.theme.cardGradient} border-yellow-300 text-white shadow-[0_4px_0_rgba(15,23,42,0.8)]`
                      : 'bg-slate-800/85 border-slate-700 text-slate-200 hover:bg-slate-700/90'
                  }`}
                >
                  <span className="text-xl shrink-0">{stage.theme.badge}</span>
                  <div className="min-w-0 leading-tight flex-1">
                    <div className="font-display text-xs sm:text-sm truncate">
                      {stage.isFinal ? 'Final Level' : stage.shortName}
                    </div>
                    <div className="text-[10px] font-bold opacity-90 flex items-center gap-1.5">
                      <span>{clearedCount}/{stage.levels.length} cleared</span>
                      {unlockedCount === 0 && (
                        <Lock className="w-3 h-3 opacity-80" />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected theme levels */}
          <div className="flex-1 min-h-0 p-3 sm:p-5 flex flex-col gap-3 modal-scroll">
            {/* Theme Banner */}
            <div
              className={`relative rounded-2xl bg-gradient-to-r ${activeStage.theme.cardGradient} border-[3px] border-slate-950 p-3.5 sm:p-4 text-white shadow-lg overflow-hidden shrink-0`}
            >
              <div className="relative z-10 flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{activeStage.theme.badge}</span>
                    <h3 className="font-display text-lg sm:text-2xl drop-shadow-[0_2px_0_rgba(15,23,42,0.75)]">
                      {activeStage.name}
                    </h3>
                  </div>
                  <p className="text-xs sm:text-sm font-semibold text-white/95 mt-0.5">
                    {activeStage.subtitle}
                  </p>
                </div>
                {activeStage.isFinal && (
                  <div className="hidden sm:flex items-center gap-1 rounded-full bg-slate-950/60 border border-amber-300 px-3 py-1 text-xs font-bold text-amber-300">
                    <Crown className="w-4 h-4" />
                    <span>All 5 Worlds</span>
                  </div>
                )}
              </div>
              {activeStage.isFinal && (
                <div className="mt-2.5 flex items-center gap-1 text-[11px] font-bold">
                  <span className="rounded-md bg-emerald-600/90 px-2 py-0.5">Forest</span>
                  <span>→</span>
                  <span className="rounded-md bg-amber-500/90 px-2 py-0.5">Desert</span>
                  <span>→</span>
                  <span className="rounded-md bg-sky-500/90 px-2 py-0.5">Snow</span>
                  <span>→</span>
                  <span className="rounded-md bg-lime-700/90 px-2 py-0.5">Military</span>
                  <span>→</span>
                  <span className="rounded-md bg-purple-600/90 px-2 py-0.5">City</span>
                </div>
              )}
            </div>

            {/* 5 Level Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {activeStage.levels.map((lv) => {
                const unlocked = isLevelUnlocked(
                  progress,
                  activeStage.id,
                  lv.levelNumber
                );
                const cleared = progress.completedLevels?.[lv.id];
                const isSelected =
                  progress.selectedStage === activeStage.id &&
                  progress.selectedLevel === lv.levelNumber;

                return (
                  <div
                    key={lv.id}
                    className={`relative overflow-hidden rounded-2xl border-[3px] p-3 flex flex-col justify-between gap-2 transition ${
                      !unlocked
                        ? 'bg-slate-900/90 border-slate-700 text-slate-400'
                        : isSelected
                        ? 'bg-amber-400/20 border-yellow-300 text-white shadow-[0_0_20px_rgba(253,224,71,0.3)]'
                        : 'bg-slate-800/90 border-slate-600 text-white'
                    }`}
                  >
                    <div className={`flex flex-col justify-between gap-2 flex-1 ${!unlocked ? 'blur-[2px] opacity-45' : ''}`}>
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="font-display text-base">
                            LV {lv.levelNumber}
                          </div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                            +{lv.rewardScore} pts
                          </div>
                        </div>
                        {cleared ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                        ) : (
                          <Star className="w-4 h-4 text-amber-300/60 shrink-0" />
                        )}
                      </div>

                      <div className="text-[10px] font-semibold leading-snug text-slate-300">
                        <div>{lv.enemyCount} Enemies + Boss</div>
                        <div className="text-rose-300 truncate">{lv.bossName}</div>
                      </div>

                      {cleared && (
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3].map((n) => (
                            <Star
                              key={n}
                              className={`w-3.5 h-3.5 ${
                                n <= Math.max(2, Math.min(3, Number(cleared.stars || 3)))
                                  ? 'text-yellow-300 fill-yellow-300'
                                  : 'text-slate-600'
                              }`}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {!unlocked && (
                      <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-950/32 pb-7">
                        <EpicLock size="level" final={activeStage.isFinal} />
                      </div>
                    )}

                    <button
                      disabled={!unlocked}
                      onClick={() => {
                        if (!unlocked) return;
                        onSelectStageLevel(activeStage.id, lv.levelNumber);
                      }}
                      className={`relative z-20 arcade-btn w-full rounded-xl py-1.5 text-xs font-display border-2 flex items-center justify-center gap-1 ${
                        !unlocked
                          ? 'bg-slate-800 border-slate-600 text-slate-400 cursor-not-allowed'
                          : isSelected
                          ? 'bg-amber-400 border-slate-950 text-slate-950 shadow-[0_3px_0_#92400e]'
                          : 'bg-emerald-500 border-slate-950 text-slate-950 shadow-[0_3px_0_#14532d]'
                      }`}
                    >
                      {!unlocked ? (
                        <span>Locked</span>
                      ) : isSelected ? (
                        <span>Selected</span>
                      ) : (
                        <span>Select</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-slate-400 font-semibold">
                Select an unlocked level, then tap Let&apos;s Go to return to Lobby!
              </p>
              <button
                onClick={onClose}
                className="shrink-0 border-[3px] border-black border-b-[5px] bg-gradient-to-b from-cyan-400 via-sky-500 to-blue-600 px-6 py-2 font-cartoon text-xs sm:text-sm tracking-wider text-white uppercase shadow-[0_6px_14px_rgba(0,0,0,0.55),0_0_14px_rgba(56,189,248,0.45)] transition hover:brightness-110 active:translate-y-1 active:scale-95 active:border-b-2 cursor-pointer"
                style={{ transform: 'skewX(-14deg)' }}
              >
                <span className="inline-block text-arcade-outline" style={{ transform: 'skewX(14deg)' }}>
                  Let&apos;s Go
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
