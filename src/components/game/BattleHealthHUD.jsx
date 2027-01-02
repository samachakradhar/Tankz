import { useEffect, useRef, useState } from 'react';
import { Flame, Maximize2, Pause, Play, Skull, Star } from 'lucide-react';
import {
  enterLandscapeFullscreen,
  isFullscreenActive,
  subscribeFullscreen,
} from '../../utils/mobileFullscreen';

function useTrailAndHit(currentVal, maxVal) {
  const pct = Math.max(0, Math.min(100, (currentVal / Math.max(1, maxVal)) * 100));
  const [trailPct, setTrailPct] = useState(pct);
  const [shaking, setShaking] = useState(false);
  const prevValRef = useRef(currentVal);
  const trailTimerRef = useRef(null);
  const shakeTimerRef = useRef(null);

  useEffect(() => {
    const prev = prevValRef.current;
    prevValRef.current = currentVal;

    if (currentVal < prev) {
      setShaking(false);
      requestAnimationFrame(() => setShaking(true));
      window.clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = window.setTimeout(() => setShaking(false), 240);
      window.clearTimeout(trailTimerRef.current);
      trailTimerRef.current = window.setTimeout(() => setTrailPct(pct), 220);
    } else if (pct > trailPct || currentVal >= maxVal) {
      window.clearTimeout(trailTimerRef.current);
      setTrailPct(pct);
    }
    return undefined;
  }, [currentVal, maxVal, pct, trailPct]);

  useEffect(() => () => {
    window.clearTimeout(trailTimerRef.current);
    window.clearTimeout(shakeTimerRef.current);
  }, []);

  return { pct, trailPct, shaking };
}

function ShieldCrest({ side, spriteSrc, name, tier, onClick, title }) {
  const isBlue = side === 'blue';
  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      onContextMenu={onClick ? (e) => e.preventDefault() : undefined}
      title={title}
      aria-label={title}
      className={`hud-shield-crest relative z-20 shrink-0 w-[56px] h-[62px] sm:w-[74px] sm:h-[82px] lg:w-[86px] lg:h-[94px] flex items-center justify-center ${
        onClick ? 'pointer-events-auto cursor-pointer transition-transform active:scale-95 hover:scale-[1.04]' : 'pointer-events-none'
      }`}
    >
      {/* Energy lightning bolts (Blue) or flame & crossed barrels (Red) behind crest */}
      {isBlue ? (
        <svg viewBox="0 0 100 100" className="battle-crest-energy pointer-events-none absolute -inset-2 h-[calc(100%+16px)] w-[calc(100%+16px)]" aria-hidden="true">
          <path d="M26 24 L14 4 L34 18 Z" fill="#7dd3fc" opacity="0.92" />
          <path d="M74 24 L86 4 L66 18 Z" fill="#38bdf8" opacity="0.92" />
          <path d="M10 58 L2 48 L18 52 L8 66 Z" fill="#bae6fd" opacity="0.85" />
          <path d="M90 58 L98 48 L82 52 L92 66 Z" fill="#38bdf8" opacity="0.85" />
        </svg>
      ) : (
        <svg viewBox="0 0 100 100" className="pointer-events-none absolute -inset-1.5 h-[calc(100%+12px)] w-[calc(100%+12px)]" aria-hidden="true">
          {/* Crossed cannons behind Red shield */}
          <line x1="20" y1="8" x2="80" y2="68" stroke="#0f172a" strokeWidth="9" strokeLinecap="round" />
          <line x1="20" y1="8" x2="80" y2="68" stroke="#d97706" strokeWidth="5" strokeLinecap="round" />
          <line x1="80" y1="8" x2="20" y2="68" stroke="#0f172a" strokeWidth="9" strokeLinecap="round" />
          <line x1="80" y1="8" x2="20" y2="68" stroke="#fbbf24" strokeWidth="5" strokeLinecap="round" />
          {/* Warm flame wisps */}
          <path d="M50 2 C58 14 66 20 62 34 C57 26 53 26 50 18 C47 26 43 26 38 34 C34 20 42 14 50 2 Z" className="battle-crest-energy" fill="#fb923c" />
        </svg>
      )}

      {/* Metallic winged side fins + pentagonal armored shield */}
      <svg viewBox="0 0 100 108" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id={isBlue ? 'sh-outer-blue' : 'sh-outer-red'} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isBlue ? '#e0f2fe' : '#fef08a'} />
            <stop offset="45%" stopColor={isBlue ? '#60a5fa' : '#f59e0b'} />
            <stop offset="100%" stopColor={isBlue ? '#1e3a8a' : '#991b1b'} />
          </linearGradient>
          <linearGradient id={isBlue ? 'sh-inner-blue' : 'sh-inner-red'} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={isBlue ? '#1e40af' : '#991b1b'} />
            <stop offset="55%" stopColor={isBlue ? '#0c4a6e' : '#7f1d1d'} />
            <stop offset="100%" stopColor="#020617" />
          </linearGradient>
        </defs>
        {/* Left & Right metallic crest wings */}
        <polygon points="4,30 22,22 22,52 8,60" fill={isBlue ? '#cbd5e1' : '#f59e0b'} stroke="#020617" strokeWidth="3" />
        <polygon points="96,30 78,22 78,52 92,60" fill={isBlue ? '#cbd5e1' : '#f59e0b'} stroke="#020617" strokeWidth="3" />
        {/* Pentagonal armored shield outer bezel */}
        <polygon
          points="50,6 88,20 82,72 50,102 18,72 12,20"
          fill={`url(#${isBlue ? 'sh-outer-blue' : 'sh-outer-red'})`}
          stroke="#020617"
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
        {/* Inner recessed plate */}
        <polygon
          points="50,13 80,25 75,69 50,94 25,69 20,25"
          fill={`url(#${isBlue ? 'sh-inner-blue' : 'sh-inner-red'})`}
          stroke={isBlue ? '#7dd3fc' : '#fde047'}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Subtle inner burst highlight */}
        <circle cx="50" cy="48" r="22" fill={isBlue ? '#38bdf8' : '#f97316'} opacity="0.22" />
      </svg>

      {/* Live tank or boss sprite bursting slightly out of the shield */}
      {spriteSrc ? (
        <img
          src={spriteSrc}
          alt={name}
          draggable={false}
          className={`relative z-10 h-[78%] w-[86%] object-contain -translate-y-[2px] ${
            isBlue ? 'scale-105' : 'scale-110'
          }`}
          style={{ filter: 'drop-shadow(0 3px 4px rgba(0,0,0,0.88))' }}
        />
      ) : (
        <Skull className={`relative z-10 w-7 h-7 sm:w-9 sm:h-9 ${isBlue ? 'text-sky-300' : 'text-amber-300'}`} />
      )}

      {/* Compact star medal pinned to bottom inner edge */}
      <div
        className={`absolute -bottom-1 z-20 flex flex-col items-center justify-center rounded-md border-[2px] border-black px-1 py-[1px] shadow-md ${
          isBlue
            ? 'right-0 sm:right-0.5 bg-gradient-to-b from-slate-200 via-slate-500 to-slate-800'
            : 'left-0 sm:left-0.5 bg-gradient-to-b from-yellow-200 via-amber-500 to-red-800'
        }`}
      >
        <div className="flex items-center gap-[1px]">
          {Array.from({ length: Math.max(1, Math.min(3, tier || 1)) }).map((_, i) => (
            <Star key={i} className="w-2 h-2 sm:w-2.5 sm:h-2.5 text-yellow-200 fill-yellow-300" />
          ))}
        </div>
      </div>
    </Wrapper>
  );
}

export default function BattleHealthHUD({
  stage,
  level,
  hud,
  playerTankName,
  playerTankImage,
  playerTier,
  bossSpriteSrc,
  villainLabel,
  villainHp,
  villainMaxHp,
  villainTargets,
  showBossBar,
  reloadReadyPct,
  phase,
  onTogglePause,
  onExitLobby,
}) {
  const playerTrack = useTrailAndHit(hud.hp, hud.maxHp);
  const enemyTrack = useTrailAndHit(villainHp, villainMaxHp);
  const [isFullscreen, setIsFullscreen] = useState(() => isFullscreenActive());
  useEffect(() => subscribeFullscreen(setIsFullscreen), []);
  const shieldPct = Math.max(0, Math.min(100, hud.shieldPct || 0));
  const shieldSegments = 5;
  const readyPct = Math.max(0, Math.min(100, Math.round(reloadReadyPct ?? 100)));

  const blueHpGrad = hud.critical
    ? 'linear-gradient(90deg, #b91c1c 0%, #ef4444 60%, #fb7185 100%)'
    : 'linear-gradient(90deg, #0284c7 0%, #0ea5e9 42%, #22d3ee 78%, #6ee7b7 100%)';

  const isBossPhase2 = showBossBar && (hud.bossPhase || 1) >= 2;
  const redHpGrad = isBossPhase2
    ? 'linear-gradient(270deg, #581c87 0%, #be123c 42%, #e879f9 82%, #fde047 100%)'
    : 'linear-gradient(270deg, #991b1b 0%, #dc2626 38%, #f97316 74%, #fbbf24 100%)';

  return (
    <header className="hud-safe-top pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-1 sm:gap-2">
      {/* ========== LEFT: BLUE TEAM PLAYER HEALTH BAR ========== */}
      <div
        className={`hud-bar-slot relative flex items-center ${
          playerTrack.shaking ? 'battle-hud-hit' : ''
        }`}
      >
        {/* Shield Crest with live player tank PNG (click to return to Lobby) */}
        <ShieldCrest
          side="blue"
          spriteSrc={playerTankImage}
          name={playerTankName}
          tier={playerTier}
          onClick={onExitLobby}
          title="Back to Lobby"
        />

        {/* Slanted Bar Stack extending right from the Blue shield crest */}
        <div className="relative z-10 -ml-2.5 sm:-ml-3.5 flex-1 min-w-0 flex flex-col gap-[2px] sm:gap-[3px]">
          {/* Top Metallic Name Banner */}
          <div
            className="relative flex items-center justify-between border-y-[1.5px] border-r-[2px] border-sky-300/80 bg-gradient-to-r from-[#0c2e59]/95 via-[#0f172a]/92 to-[#020617]/88 pl-3 sm:pl-4.5 pr-3 sm:pr-4 py-[2px] sm:py-[3px] shadow-md"
            style={{ clipPath: 'polygon(0 0, 100% 0, 95.5% 100%, 0 100%)' }}
          >
            <span className="truncate font-display text-[7px] sm:text-[9.5px] lg:text-[10.5px] tracking-[0.06em] text-sky-200 uppercase leading-none">
              {hud.critical ? (
                <span className="text-rose-400 animate-pulse">LOW HP! // </span>
              ) : (
                <span className="text-cyan-300">BLUE TEAM // </span>
              )}
              <span className="text-white">{playerTankName}</span>
            </span>
          </div>

          {/* Main Slanted Segmented Cyan-Aqua HP Bar */}
          <div
            className="hud-hp-bar relative h-[16px] sm:h-[22px] lg:h-[26px] w-full bg-gradient-to-r from-sky-300 via-cyan-200 to-sky-400 p-[2px] sm:p-[2.5px] shadow-[0_3px_10px_rgba(14,165,233,0.45)]"
            style={{ clipPath: 'polygon(0 0, 100% 0, 96% 100%, 0 100%)' }}
          >
            <div
              className="relative h-full w-full overflow-hidden bg-[#041426]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 96.4% 100%, 0 100%)' }}
            >
              {/* Delayed damage ghost trail */}
              <div
                className="absolute inset-y-0 left-0 bg-gradient-to-r from-amber-200 to-white transition-[width] duration-350 ease-out"
                style={{ width: `${playerTrack.trailPct}%` }}
              />
              {/* Active HP Fill */}
              <div
                className="relative h-full overflow-hidden transition-[width] duration-150 ease-out"
                style={{ width: `${playerTrack.pct}%`, background: blueHpGrad }}
              >
                {/* Continuous glossy energy shimmer */}
                <div className="battle-bar-shimmer pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                {/* Top specular glass strip */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[36%] bg-white/25" />
              </div>
              {/* Slanted armored segment dividers */}
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(112deg, transparent 0px, transparent 10px, rgba(2,6,23,0.78) 10px, rgba(2,6,23,0.78) 13px)',
                }}
              />
            </div>
          </div>

          {/* Secondary Slanted Segmented Gold Shield Bar (real player shield pool) */}
          <div className="flex items-center gap-[3px] pl-2.5 sm:pl-4 pr-3 sm:pr-5 h-[6px] sm:h-[8px] lg:h-[9px]">
            {Array.from({ length: shieldSegments }).map((_, idx) => {
              const segStart = (idx / shieldSegments) * 100;
              const segWidth = 100 / shieldSegments;
              const fillRatio = hud.shieldMax > 0
                ? Math.max(0, Math.min(1, (shieldPct - segStart) / segWidth))
                : 0;
              return (
                <div
                  key={idx}
                  className="relative h-full flex-1 overflow-hidden border border-slate-950/90 bg-slate-950/88"
                  style={{ transform: 'skewX(-22deg)' }}
                >
                  <div
                    className="h-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-200 transition-[width] duration-150"
                    style={{ width: `${Math.round(fillRatio * 100)}%` }}
                  />
                </div>
              );
            })}
          </div>

          {/* Bottom HP Readout + Overdrive (Reload Ready) Mini Gauge */}
          <div className="flex items-end justify-between gap-1 pl-3 sm:pl-4.5 pr-1 sm:pr-2 leading-none">
            <div className="flex items-baseline gap-1">
              <span className="font-display text-[8px] sm:text-[10px] text-cyan-300 tracking-wider">HP</span>
              <span className="font-display text-[11px] sm:text-[15px] lg:text-[17px] text-white tabular-nums drop-shadow-[0_2px_0_rgba(0,0,0,0.9)]">
                {hud.hp.toLocaleString()}
              </span>
              <span className="font-ui text-[8px] sm:text-[10px] font-bold text-slate-300/90 tabular-nums">
                / {hud.maxHp.toLocaleString()}
              </span>
              {hud.shieldMax > 0 && (
                <span className="hidden sm:inline font-ui text-[8.5px] font-bold text-amber-300/95 tabular-nums ml-1">
                  SHD {hud.shieldVal}
                </span>
              )}
            </div>

            {/* Compact Overdrive / Reload Gauge matching reference design */}
            <div className="hidden sm:flex flex-col items-end gap-[2px] w-[62px] lg:w-[76px]">
              <div
                className="relative h-[6px] lg:h-[7px] w-full overflow-hidden border border-sky-300/75 bg-slate-950/90"
                style={{ transform: 'skewX(-22deg)' }}
              >
                <div
                  className="h-full bg-gradient-to-r from-sky-500 via-cyan-300 to-emerald-300 transition-[width] duration-100"
                  style={{ width: `${readyPct}%` }}
                />
              </div>
              <span className="font-display text-[6.5px] lg:text-[7.5px] tracking-widest text-cyan-300/95 leading-none">
                {readyPct >= 100 ? 'READY' : 'OVERDRIVE'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ========== CENTER: DISTANCE BAR + CENTERED PAUSE / RESUME BUTTON (Always Exact Center) ========== */}
      <div className="hud-safe-center pointer-events-none fixed left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 w-auto lg:w-[170px] xl:w-[220px]">
        <div className="hidden lg:block w-full rounded-lg border border-sky-400/50 bg-slate-950/85 px-2.5 py-1 shadow-lg">
          <div className="flex items-center justify-between gap-1 text-[8px] font-display tracking-wider text-slate-200 leading-none mb-1">
            <span className="truncate text-amber-300">
              {stage.isFinal ? 'FINAL' : `LVL ${level.levelNumber}`}
            </span>
            <span className="tabular-nums text-white">
              {hud.distanceM}m <span className="text-slate-400">/ {hud.totalMeters}m</span>
            </span>
          </div>
          <div className="relative h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-amber-400 to-rose-500 transition-[width] duration-150"
              style={{ width: `${hud.progressPct}%` }}
            />
          </div>
        </div>

        {/* Centered Pause / Resume Button (+ 1-tap Fullscreen on mobile when browser bar is visible) */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={onTogglePause}
            onContextMenu={(e) => e.preventDefault()}
            aria-label={phase === 'paused' ? 'Resume' : 'Pause'}
            className="hud-center-btn pointer-events-auto relative z-30 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 border-amber-300/90 bg-slate-950/92 text-amber-200 shadow-[0_4px_12px_rgba(0,0,0,0.75)] transition active:scale-90 hover:brightness-110 shrink-0 cursor-pointer"
          >
            {phase === 'paused' ? (
              <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4 translate-x-[1px]" strokeWidth={2.8} />
            ) : (
              <Pause className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2.8} />
            )}
          </button>
          {!isFullscreen && (
            <button
              type="button"
              onClick={() => enterLandscapeFullscreen()}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="Hide browser bar and go fullscreen landscape"
              title="Fullscreen Landscape"
              className="mobile-only-fs hud-center-btn pointer-events-auto relative z-30 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border-2 border-cyan-300/90 bg-slate-950/92 text-cyan-200 shadow-[0_4px_12px_rgba(0,0,0,0.75)] transition active:scale-90 hover:brightness-110 shrink-0 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={2.6} />
            </button>
          )}
        </div>
      </div>

      {/* ========== RIGHT: SUPERNATURAL ACTION FIGHTING-GAME BOSS HEALTH BAR ========== */}
      {showBossBar ? (
      <div
        className={`hud-bar-slot relative flex items-center flex-row-reverse ${
          enemyTrack.shaking ? 'battle-hud-hit' : ''
        }`}
        style={{
          filter: isBossPhase2
            ? 'drop-shadow(0 0 12px rgba(217, 70, 239, 0.55))'
            : 'drop-shadow(0 0 10px rgba(244, 63, 94, 0.4))',
        }}
      >
          {/* Gold Pentagonal Shield Crest with live Boss / Enemy PNG */}
          <ShieldCrest
            side="red"
            spriteSrc={bossSpriteSrc}
            name={villainLabel}
            tier={showBossBar ? 3 : 2}
          />

          {/* Mirrored Slanted Bar Stack extending left from the Red shield crest */}
          <div className="relative z-10 -mr-2.5 sm:-mr-3.5 flex-1 min-w-0 flex flex-col gap-[2px] sm:gap-[3px]">
            {/* Top Metallic Name Banner (right-aligned) */}
            <div
              className={`relative flex items-center justify-between border-y-[1.5px] border-l-[2px] pr-3 sm:pr-4.5 pl-3 sm:pl-4 py-[2px] sm:py-[3px] shadow-md ${
                isBossPhase2
                  ? 'border-fuchsia-300/90 bg-gradient-to-l from-[#4a044e]/95 via-[#2e0736]/92 to-[#020617]/90'
                  : 'border-amber-300/80 bg-gradient-to-l from-[#6b1111]/95 via-[#1f0a0a]/92 to-[#020617]/88'
              }`}
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 4.5% 100%)' }}
            >
              <span className={`hidden sm:inline-flex items-center gap-1 font-display text-[7px] lg:text-[8px] tracking-widest uppercase ${
                isBossPhase2 ? 'text-fuchsia-300 animate-pulse' : 'text-amber-300/90'
              }`}>
                {isBossPhase2 ? '⚡ PHASE II' : '⚔️ PHASE I'}
              </span>
              <span className="truncate font-display text-[7px] sm:text-[9.5px] lg:text-[10.5px] tracking-[0.06em] uppercase leading-none ml-auto">
                <span className={isBossPhase2 ? 'text-fuchsia-300' : 'text-rose-300'}>BOSS // </span>
                <span className="text-white">{villainLabel}</span>
              </span>
            </div>

            {/* Main Slanted Segmented Supernatural HP Bar (fills right -> left) */}
            <div
              className={`hud-hp-bar relative h-[16px] sm:h-[22px] lg:h-[26px] w-full p-[2px] sm:p-[2.5px] ${
                isBossPhase2
                  ? 'bg-gradient-to-l from-fuchsia-300 via-pink-300 to-purple-500 shadow-[0_3px_14px_rgba(217,70,239,0.55)]'
                  : 'bg-gradient-to-l from-amber-300 via-yellow-200 to-orange-500 shadow-[0_3px_10px_rgba(249,115,22,0.45)]'
              }`}
              style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 4% 100%)' }}
            >
              <div
                className="relative h-full w-full overflow-hidden bg-[#1e0707]"
                style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 3.6% 100%)' }}
              >
                {/* Delayed damage ghost trail anchored on the right edge */}
                <div
                  className="absolute inset-y-0 right-0 bg-gradient-to-l from-yellow-200 to-white transition-[width] duration-350 ease-out"
                  style={{ width: `${enemyTrack.trailPct}%` }}
                />
                {/* Active HP Fill anchored on the right edge */}
                <div
                  className="relative h-full ml-auto overflow-hidden transition-[width] duration-150 ease-out"
                  style={{ width: `${enemyTrack.pct}%`, background: redHpGrad }}
                >
                  <div className="battle-bar-shimmer-rev pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-yellow-100/45 to-transparent" />
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[36%] bg-white/22" />
                </div>
                {/* 50% Phase II Enrage Threshold Marker */}
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[2px] bg-white/65 shadow-[0_0_6px_#fff]" />
                {/* Mirrored slanted armored segment dividers */}
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(68deg, transparent 0px, transparent 10px, rgba(2,6,23,0.78) 10px, rgba(2,6,23,0.78) 13px)',
                  }}
                />
              </div>
            </div>

            {/* Thin glowing supernatural energy rail beneath Boss HP bar */}
            <div className="flex items-center justify-end pl-3 sm:pl-5 pr-2.5 sm:pr-4 h-[5px] sm:h-[7px]">
              <div className={`h-[3px] w-full rounded-full opacity-90 ${
                isBossPhase2
                  ? 'bg-gradient-to-l from-fuchsia-400 via-rose-500 to-purple-800/80'
                  : 'bg-gradient-to-l from-amber-400 via-orange-500 to-red-700/80'
              }`} />
            </div>

            {/* Bottom HP Readout + Live Supernatural Skill / Action Callout */}
            <div className="flex items-end justify-between gap-1 pr-3 sm:pr-4.5 pl-1 sm:pl-2 leading-none">
              <span className={`inline-flex items-center gap-1 font-display text-[7px] sm:text-[8px] lg:text-[9px] uppercase tabular-nums ${
                hud.bossSkillLabel
                  ? 'text-yellow-300 animate-pulse'
                  : isBossPhase2
                  ? 'text-fuchsia-300'
                  : 'text-amber-300'
              }`}>
                <Flame className={`w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0 ${isBossPhase2 ? 'text-fuchsia-400' : 'text-orange-400'}`} />
                <span className="truncate max-w-[95px] sm:max-w-[140px]">
                  {hud.bossSkillLabel || (isBossPhase2 ? 'AWAKENED' : 'BOSS')}
                </span>
              </span>

              <div className="flex items-baseline gap-1 ml-auto">
                <span className={`font-display text-[8px] sm:text-[10px] tracking-wider ${isBossPhase2 ? 'text-fuchsia-300' : 'text-orange-400'}`}>HP</span>
                <span className="font-display text-[11px] sm:text-[15px] lg:text-[17px] text-white tabular-nums drop-shadow-[0_2px_0_rgba(0,0,0,0.9)]">
                  {Math.max(0, villainHp).toLocaleString()}
                </span>
                <span className="font-ui text-[8px] sm:text-[10px] font-bold text-slate-300/90 tabular-nums">
                  / {Math.max(1, villainMaxHp).toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}
