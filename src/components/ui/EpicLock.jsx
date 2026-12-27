import { useId } from 'react';

export default function EpicLock({ size = 'level', final = false, label = null }) {
  const isStage = size === 'stage';
  const badgeDim = isStage ? 92 : 52;
  const iconSize = isStage ? 58 : 32;
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const uid = `${size}-${final ? 'f' : 'n'}-${rawId}`;

  return (
    <div className="pointer-events-none flex flex-col items-center justify-center gap-2 select-none">
      {/* Smooth static dark circular medallion with bold solid frame */}
      <div
        className={`flex items-center justify-center rounded-full border-[3px] shadow-[0_10px_24px_rgba(0,0,0,0.75)] ${
          final
            ? 'border-amber-400/85 bg-slate-950/92'
            : 'border-slate-300/75 bg-slate-950/90'
        }`}
        style={{ width: badgeDim, height: badgeDim }}
      >
        {/* Bold, crisp, solid static padlock SVG */}
        <svg
          viewBox="0 0 64 64"
          width={iconSize}
          height={iconSize}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`shk-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#94a3b8" />
              <stop offset="45%" stopColor="#f8fafc" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>
            <linearGradient id={`bdy-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={final ? '#fde047' : '#f8fafc'} />
              <stop offset="55%" stopColor={final ? '#f59e0b' : '#cbd5e1'} />
              <stop offset="100%" stopColor={final ? '#b45309' : '#64748b'} />
            </linearGradient>
          </defs>

          {/* Thick steel shackle */}
          <path
            d="M20 30 V20 C20 12.2 25.4 7 32 7 C38.6 7 44 12.2 44 20 V30"
            fill="none"
            stroke="#020617"
            strokeWidth="11"
            strokeLinecap="round"
          />
          <path
            d="M20 30 V20 C20 12.2 25.4 7 32 7 C38.6 7 44 12.2 44 20 V30"
            fill="none"
            stroke={`url(#shk-${uid})`}
            strokeWidth="6.5"
            strokeLinecap="round"
          />

          {/* Bold armored lock body */}
          <rect
            x="11"
            y="27"
            width="42"
            height="30"
            rx="7"
            fill={`url(#bdy-${uid})`}
            stroke="#020617"
            strokeWidth="3.5"
          />

          {/* Smooth inner recessed bevel */}
          <rect
            x="15.5"
            y="31.5"
            width="33"
            height="21"
            rx="4"
            fill="none"
            stroke="rgba(15,23,42,0.28)"
            strokeWidth="2"
          />

          {/* Clean bold keyhole */}
          <circle cx="32" cy="39.5" r="4.3" fill="#0f172a" />
          <path
            d="M29.6 42 H34.4 L35.8 50 H28.2 Z"
            fill="#0f172a"
          />
        </svg>
      </div>

      {label && (
        <span
          className={`whitespace-nowrap rounded-full border-2 border-black font-cartoon uppercase tracking-wider shadow-[0_4px_10px_rgba(0,0,0,0.75)] ${
            isStage
              ? 'px-3 py-0.5 text-[10px] sm:text-xs'
              : 'px-2 py-[1px] text-[8px] sm:text-[9px]'
          } ${
            final
              ? 'bg-amber-400 text-slate-950'
              : 'bg-slate-950/92 text-slate-100'
          }`}
        >
          {label}
        </span>
      )}
    </div>
  );
}
