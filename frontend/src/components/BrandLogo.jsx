import React from 'react';

export default function BrandLogo({ size = 40, animated = false, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${animated ? 'lc-brand-svg-animated' : ''} ${className}`.trim()}
      aria-label="LOCAL CRICKET emblem"
    >
      <defs>
        <linearGradient id="lcLogoGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="60%" stopColor="#059669" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <linearGradient id="lcGoldGrad" x1="20" y1="14" x2="46" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>

      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#lcLogoGrad)" />
      <rect x="5" y="5" width="54" height="54" rx="15" stroke="rgba(255,255,255,0.22)" strokeWidth="2" />

      {/* Stumps + Bails */}
      <g stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" className="lc-logo-stumps">
        <line x1="24" y1="20" x2="24" y2="46" />
        <line x1="32" y1="18" x2="32" y2="46" />
        <line x1="40" y1="20" x2="40" y2="46" />
        <path d="M22.5 18.5L28 16.8L32 18L36 16.8L41.5 18.5" stroke="url(#lcGoldGrad)" strokeWidth="2.5" />
      </g>

      {/* Cricket Ball Seam Emblem */}
      <g className="lc-logo-ball">
        <circle cx="44" cy="41" r="9.5" fill="#0f2942" stroke="#ffffff" strokeWidth="2.2" />
        <path
          d="M38.5 34.5C41.8 38.2 41.8 43.8 38.5 47.5"
          stroke="#fbbf24"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeDasharray="2.5 2.5"
        />
        <path
          d="M49.5 34.5C46.2 38.2 46.2 43.8 49.5 47.5"
          stroke="#fbbf24"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeDasharray="2.5 2.5"
        />
      </g>
    </svg>
  );
}
