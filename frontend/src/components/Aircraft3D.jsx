import React from 'react';

export default function Aircraft3D({ phase = 'waiting', multiplier = 1 }) {
  const isFlying = phase === 'flying';
  const isCrashed = phase === 'crashed';
  const boost = isFlying ? Math.min(1.6, 0.55 + Math.log(Math.max(1, multiplier)) * 0.42) : 0.28;
  const flameColor =
    multiplier >= 10
      ? '#fde047'
      : multiplier >= 5
        ? '#ff7a3d'
        : multiplier >= 2
          ? '#ff4d7e'
          : '#ff8a5b';

  return (
    <svg
      className={`aircraft-illustration ${isFlying ? 'aircraft-flying' : ''} ${isCrashed ? 'aircraft-crashed' : ''}`}
      viewBox="0 0 380 190"
      role="img"
      aria-label="HEROINE aircraft"
    >
      <defs>
        <linearGradient id="sr-fuselage" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="46%" stopColor="#e6ebf2" />
          <stop offset="78%" stopColor="#bcc4cf" />
          <stop offset="100%" stopColor="#7f8895" />
        </linearGradient>
        <linearGradient id="sr-wing" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="65%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#8692a2" />
        </linearGradient>
        <linearGradient id="sr-tail" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ff3b6b" />
          <stop offset="60%" stopColor="#d91649" />
          <stop offset="100%" stopColor="#8f0d32" />
        </linearGradient>
        <linearGradient id="sr-cockpit" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.9" />
          <stop offset="35%" stopColor="#1e293b" />
          <stop offset="100%" stopColor="#020617" />
        </linearGradient>
        <linearGradient id="sr-flame-outer" x1="1" y1="0.5" x2="0" y2="0.5">
          <stop offset="0%" stopColor="#fff7ed" stopOpacity="0.95" />
          <stop offset="32%" stopColor={flameColor} stopOpacity="0.9" />
          <stop offset="100%" stopColor="#e11d48" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sr-flame-core" x1="1" y1="0.5" x2="0" y2="0.5">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="55%" stopColor="#fef08a" stopOpacity="0.85" />
          <stop offset="100%" stopColor={flameColor} stopOpacity="0" />
        </linearGradient>
        <filter id="sr-glow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Jet afterburner plume */}
      {!isCrashed && (
        <g
          className={isFlying ? 'afterburner-live' : 'afterburner-idle'}
          transform={`translate(90, 128) scale(${boost}, ${0.8 + boost * 0.2})`}
          filter="url(#sr-glow)"
        >
          <path d="M0 -13 C-28 -16 -58 -6 -86 0 C-58 6 -28 16 0 13 Z" fill="url(#sr-flame-outer)" />
          <path d="M0 -7 C-20 -8 -40 -3 -58 0 C-40 3 -20 8 0 7 Z" fill="url(#sr-flame-core)" />
        </g>
      )}

      {/* Tail fin with racing stripe */}
      <path d="M77 74 L68 10 L114 10 L132 76 Z" fill="url(#sr-tail)" />
      <path d="M68 10 L114 10 L119 20 L70 20 Z" fill="#ff547d" opacity="0.9" />
      <path d="M79 44 L123 44 L126 52 L80 52 Z" fill="#ffffff" opacity="0.22" />

      {/* Rear horizontal stabilizer */}
      <path d="M94 98 L45 129 L51 143 L137 118 L165 106 Z" fill="#9ea8b6" />
      <path d="M94 98 L45 129 L48 134 L132 110 Z" fill="#e2e8f0" opacity="0.5" />

      {/* Under-wing */}
      <path d="M174 92 L117 177 L211 177 L239 102 Z" fill="url(#sr-wing)" />
      <path d="M167 91 L136 116 L234 116 L252 95 Z" fill="#e2e8f0" />
      <path d="M123 172 L209 172 L211 177 L117 177 Z" fill="#d91649" opacity="0.9" />

      {/* Main fuselage */}
      <path
        d="M88 73 L325 73 Q344 74 352 90 Q356 97 351 106 Q344 118 324 118 L90 118 Q77 116 77 102 L77 88 Q77 74 88 73 Z"
        fill="url(#sr-fuselage)"
      />
      {/* Top highlight */}
      <path d="M90 75 L324 75 Q337 75 344 83 L84 83 Z" fill="#ffffff" opacity="0.72" />
      {/* Crimson cheatline stripe */}
      <path d="M77 107 L347 107 Q342 112 332 113 L81 113 Z" fill="#d91649" />
      {/* Lower belly shadow */}
      <path d="M84 113 L334 113 Q328 118 320 118 L92 118 Q84 117 84 113 Z" fill="#64748b" opacity="0.5" />

      {/* Nose cone accent */}
      <path d="M332 76 Q347 81 352 96 Q349 109 336 114 L334 106 Q343 97 332 76 Z" fill="#d91649" opacity="0.92" />

      {/* Cockpit canopy */}
      <ellipse cx="290" cy="82" rx="22" ry="16" fill="url(#sr-cockpit)" stroke="#0f172a" strokeWidth="2.8" />
      <path d="M276 73 Q289 67 302 74" fill="none" stroke="#bae6fd" strokeWidth="2.6" strokeLinecap="round" opacity="0.75" />

      {/* Cabin portholes */}
      <circle cx="242" cy="86" r="2.8" fill="#1e293b" opacity="0.65" />
      <circle cx="253" cy="86" r="2.8" fill="#1e293b" opacity="0.65" />

      {/* Iconic HEROINE fuselage branding */}
      <text
        x="182"
        y="101"
        textAnchor="middle"
        fontFamily="Inter, Arial, Helvetica, sans-serif"
        fontSize="17"
        fontWeight="900"
        letterSpacing="1.6"
        fill="#d91649"
      >
        HEROINE
      </text>

      {/* Engine pod */}
      <path d="M98 115 L126 115 L112 146 Q104 152 88 145 L92 126 Z" fill="#1e293b" />
      <path d="M101 119 L121 119 L110 140 L96 140 Z" fill="#334155" />
      <ellipse cx="90" cy="133" rx="4" ry="11" fill="#0f172a" />

      {/* Wingtip navigation lights */}
      <circle className="nav-strobe" cx="122" cy="173" r="3.4" fill="#34d399" filter="url(#sr-glow)" />
      <circle className="nav-strobe-alt" cx="76" cy="13" r="3" fill="#ff3b6b" filter="url(#sr-glow)" />
    </svg>
  );
}
