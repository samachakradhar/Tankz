import { useEffect, useState } from 'react';
import {
  X,
  Music,
  Volume2,
  VolumeX,
  HelpCircle,
  RotateCcw,
  Gamepad2,
  Smartphone,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export default function SettingsModal({
  settings,
  onToggleMusic,
  onToggleSfx,
  onResetProgress,
  onClose,
}) {
  const [showHelp, setShowHelp] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/72 backdrop-blur-sm p-3"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="modal-pop w-full max-w-md max-h-[92vh] flex flex-col rounded-[28px] bg-gradient-to-b from-slate-800 to-slate-900 border-[4px] border-sky-400 shadow-[0_14px_45px_rgba(0,0,0,0.65)] overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-slate-950/60 border-b-2 border-slate-700 shrink-0">
          <h2 className="font-display text-xl text-sky-300 tracking-wide">
            Settings
          </h2>
          <button
            onClick={onClose}
            aria-label="Close Settings"
            className="arcade-btn w-9 h-9 rounded-xl bg-rose-500 border-[3px] border-slate-950 text-white flex items-center justify-center shadow-[0_3px_0_#881337]"
          >
            <X className="w-5 h-5" strokeWidth={3} />
          </button>
        </div>

        {/* Options */}
        <div className="p-4 sm:p-5 flex flex-col gap-3 modal-scroll">
          {/* Music Toggle */}
          <button
            onClick={onToggleMusic}
            aria-pressed={Boolean(settings.music)}
            className="arcade-btn w-full flex items-center justify-between rounded-2xl bg-slate-800/95 border-[3px] border-slate-700 px-4 py-3 text-white cursor-pointer"
          >
            <span className="flex items-center gap-3 font-bold text-base">
              {settings.music ? (
                <Music className="w-5 h-5 text-amber-300" />
              ) : (
                <VolumeX className="w-5 h-5 text-rose-400" />
              )}
              Music
            </span>
            <span
              className={`font-display text-xs px-3 py-1 rounded-full border-2 border-slate-950 ${
                settings.music
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-rose-600/90 text-white'
              }`}
            >
              {settings.music ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* SFX Toggle */}
          <button
            onClick={onToggleSfx}
            aria-pressed={Boolean(settings.sfx)}
            className="arcade-btn w-full flex items-center justify-between rounded-2xl bg-slate-800/95 border-[3px] border-slate-700 px-4 py-3 text-white cursor-pointer"
          >
            <span className="flex items-center gap-3 font-bold text-base">
              {settings.sfx ? (
                <Volume2 className="w-5 h-5 text-sky-300" />
              ) : (
                <VolumeX className="w-5 h-5 text-rose-400" />
              )}
              SFX
            </span>
            <span
              className={`font-display text-xs px-3 py-1 rounded-full border-2 border-slate-950 ${
                settings.sfx
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-rose-600/90 text-white'
              }`}
            >
              {settings.sfx ? 'ON' : 'OFF'}
            </span>
          </button>

          {/* Controls Help */}
          <div className="rounded-2xl bg-slate-800/95 border-[3px] border-slate-700 overflow-hidden">
            <button
              onClick={() => setShowHelp((v) => !v)}
              className="w-full flex items-center justify-between px-4 py-3 text-white font-bold text-base cursor-pointer"
            >
              <span className="flex items-center gap-3">
                <HelpCircle className="w-5 h-5 text-violet-300" />
                Controls Help
              </span>
              {showHelp ? (
                <ChevronUp className="w-5 h-5 text-slate-300" />
              ) : (
                <ChevronDown className="w-5 h-5 text-slate-300" />
              )}
            </button>

            {showHelp && (
              <div className="px-4 pb-3.5 pt-1 border-t border-slate-700 text-xs text-slate-200 flex flex-col gap-2.5">
                <div className="flex items-start gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-emerald-300">Touch (Mobile Landscape)</div>
                    <div>Bottom-left arrows move tank. Drag the bottom-right joystick to aim the dotted arc, tap FIRE, and pick Shell / Bomb / Multi.</div>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Gamepad2 className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-amber-300">Keyboard & Mouse (Laptop)</div>
                    <div><strong>A / D</strong> or <strong>← / →</strong> drive • Drag joystick with mouse to aim • <strong>Space</strong> fires • <strong>1 / 2 / 3</strong> switch missiles.</div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Reset Progress */}
          {!confirmReset ? (
            <button
              onClick={() => setConfirmReset(true)}
              className="arcade-btn w-full flex items-center justify-center gap-2 rounded-2xl bg-rose-600/90 border-[3px] border-slate-950 px-4 py-3 text-white font-display text-sm shadow-[0_4px_0_#881337]"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Progress</span>
            </button>
          ) : (
            <div className="rounded-2xl bg-rose-950/90 border-[3px] border-rose-500 p-3 flex flex-col gap-2">
              <p className="text-xs font-bold text-rose-100 text-center">
                Erase saved Score, tanks, upgrades & unlocked levels?
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setConfirmReset(false)}
                  className="arcade-btn flex-1 rounded-xl bg-slate-700 border-2 border-slate-950 py-2 text-xs font-display text-white"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    onResetProgress();
                    setConfirmReset(false);
                  }}
                  className="arcade-btn flex-1 rounded-xl bg-rose-500 border-2 border-slate-950 py-2 text-xs font-display text-white"
                >
                  Yes, Reset!
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
