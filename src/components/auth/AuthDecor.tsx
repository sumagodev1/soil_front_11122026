import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';

/** Decoration of the sign-in screen. All decorative (aria-hidden). */

/** Glossy green leaf, drawn pointing up-right; rotate/scale it with className or style. */
export function Leaf({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 120 120" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id="leaf-fill" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#1f8a3a" />
          <stop offset="0.6" stopColor="#43b649" />
          <stop offset="1" stopColor="#8fd36b" />
        </linearGradient>
      </defs>
      <path d="M10 110 C14 60 46 18 112 8 C104 70 70 104 10 110 Z" fill="url(#leaf-fill)" />
      <path d="M10 110 C40 80 70 48 104 16" fill="none" stroke="#d8f5c4" strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />
      {[0.3, 0.5, 0.7].map((t) => (
        <path
          key={t}
          d={`M${10 + 94 * t} ${110 - 94 * t} l${-10 + 30 * t} ${-4 - 10 * t}`}
          stroke="#d8f5c4"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.7"
        />
      ))}
    </svg>
  );
}

/**
 * Stand-in for the background photo: a farm field at sunrise (sky, low sun, tree line and crop
 * rows running to the horizon). Used until a photo is added as src/assets/login-bg.{jpg,png,webp}.
 */
export function SunriseField({ className }: { className?: string }) {
  const vx = 1040; // vanishing point (the sun)
  const vy = 470;
  const rows = Array.from({ length: 34 }, (_, i) => -900 + i * 120);
  return (
    <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className={cn('h-full w-full', className)} aria-hidden>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9fd0ee" />
          <stop offset="0.35" stopColor="#d9ecf3" />
          <stop offset="0.62" stopColor="#fdeec4" />
          <stop offset="0.78" stopColor="#ffd27a" />
        </linearGradient>
        <radialGradient id="sun" cx={vx} cy={vy} r="520" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fffbe6" />
          <stop offset="0.08" stopColor="#fff0b0" />
          <stop offset="0.3" stopColor="#ffd77a" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffd77a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="field" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7fa83a" />
          <stop offset="0.25" stopColor="#4e8f2a" />
          <stop offset="1" stopColor="#1f5e1a" />
        </linearGradient>
        <linearGradient id="rowShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2f6d1f" stopOpacity="0.2" />
          <stop offset="1" stopColor="#123d10" stopOpacity="0.75" />
        </linearGradient>
        <linearGradient id="haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe9a8" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffe9a8" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#sky)" />
      <rect width="1440" height="900" fill="url(#sun)" />
      {/* distant tree line */}
      <path
        d={`M0 ${vy} C60 ${vy - 22} 110 ${vy - 8} 160 ${vy - 26} C210 ${vy - 40} 260 ${vy - 10} 330 ${vy - 18} C420 ${vy - 30} 480 ${vy - 6} 560 ${vy - 14} C640 ${vy - 22} 700 ${vy - 4} 780 ${vy - 10} C880 ${vy - 16} 960 ${vy - 2} 1000 ${vy - 4} L1100 ${vy - 4} C1180 ${vy - 12} 1260 ${vy - 30} 1330 ${vy - 20} C1380 ${vy - 14} 1420 ${vy - 26} 1440 ${vy - 22} L1440 ${vy + 10} L0 ${vy + 10} Z`}
        fill="#4f6b3a"
        opacity="0.85"
      />
      <rect y={vy} width="1440" height={900 - vy} fill="url(#field)" />
      {/* crop rows converging on the sun */}
      {rows.map((x) => (
        <path key={x} d={`M${vx} ${vy} L${x} 900 L${x + 52} 900 Z`} fill="url(#rowShade)" />
      ))}
      {rows.map((x) => (
        <path key={`h${x}`} d={`M${vx} ${vy} L${x + 60} 900`} stroke="#9bd15a" strokeOpacity="0.35" strokeWidth="2" />
      ))}
      <rect y={vy - 20} width="1440" height="140" fill="url(#haze)" />
    </svg>
  );
}
