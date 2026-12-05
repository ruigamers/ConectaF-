import type { CSSProperties } from 'react';
import type { AppThemeId } from '../types';

interface ThemeBackdropProps {
  theme: AppThemeId;
}

const PARTICLE_SLOTS = Array.from({ length: 16 }, (_, idx) => ({
  id: idx,
  left: `${(idx * 6.4 + 3) % 96}%`,
  dur: `${8.5 + (idx % 5) * 1.9}s`,
  delay: `${-(idx * 1.15)}s`,
  drift: `${idx % 2 === 0 ? 34 : -30}px`,
  size: 12 + (idx % 4) * 5,
}));

const DOVE_SLOTS = Array.from({ length: 7 }, (_, idx) => ({
  id: idx,
  top: `${12 + idx * 11}%`,
  dur: `${12 + (idx % 3) * 3.5}s`,
  delay: `${-(idx * 2.1)}s`,
  scale: 0.78 + (idx % 3) * 0.18,
}));

export function ThemeBackdrop({ theme }: ThemeBackdropProps) {
  if (theme === 'original') return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
      data-testid="theme-backdrop"
      data-active-theme={theme}
    >
      {theme === 'red_sea' && (
        <div className="absolute inset-x-0 bottom-0 h-[55vh] opacity-75">
          <svg
            viewBox="0 0 1440 320"
            preserveAspectRatio="none"
            className="w-[110%] h-full cf-anim-wave"
          >
            <path
              fill="rgba(185, 28, 28, 0.34)"
              d="M0,192L80,181.3C160,171,320,149,480,165.3C640,181,800,235,960,240C1120,245,1280,203,1360,181.3L1440,160L1440,320L0,320Z"
            />
            <path
              fill="rgba(220, 38, 38, 0.24)"
              d="M0,256L96,240C192,224,384,192,576,197.3C768,203,960,245,1152,250.7C1344,256,1440,224,1440,224L1440,320L0,320Z"
            />
          </svg>
        </div>
      )}

      {theme === 'pink_petals' &&
        PARTICLE_SLOTS.map((p) => (
          <span
            key={p.id}
            className="cf-anim-fall absolute top-0 rounded-tl-full rounded-br-full bg-gradient-to-br from-pink-300/80 to-rose-500/75 shadow-sm shadow-pink-400/30"
            style={
              {
                left: p.left,
                width: `${p.size}px`,
                height: `${Math.round(p.size * 0.72)}px`,
                '--dur': p.dur,
                '--delay': p.delay,
                '--drift-x': p.drift,
              } as CSSProperties
            }
          />
        ))}

      {theme === 'green_leaves' &&
        PARTICLE_SLOTS.map((p) => (
          <svg
            key={p.id}
            viewBox="0 0 24 24"
            className="cf-anim-fall absolute top-0 text-emerald-400/75"
            style={
              {
                left: p.left,
                width: `${p.size + 4}px`,
                height: `${p.size + 4}px`,
                '--dur': p.dur,
                '--delay': p.delay,
                '--drift-x': p.drift,
              } as CSSProperties
            }
          >
            <path
              fill="currentColor"
              d="M17 8C8 10 5.9 16.17 3.82 21.34L5.71 22l1-2.3A4.49 4.49 0 0 0 8 20C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75C7 8 17 8 17 8Z"
            />
          </svg>
        ))}

      {theme === 'golden' &&
        PARTICLE_SLOTS.map((p) => (
          <span
            key={p.id}
            className="cf-anim-float-up absolute bottom-0 rounded-full bg-amber-300/80 shadow-[0_0_14px_rgba(251,191,36,0.7)]"
            style={
              {
                left: p.left,
                width: `${Math.max(4, p.size - 8)}px`,
                height: `${Math.max(4, p.size - 8)}px`,
                '--dur': p.dur,
                '--delay': p.delay,
                '--drift-x': p.drift,
              } as CSSProperties
            }
          />
        ))}

      {theme === 'flying_doves' &&
        DOVE_SLOTS.map((d) => (
          <svg
            key={d.id}
            viewBox="0 0 64 40"
            className="cf-anim-dove absolute left-0 text-white/80 drop-shadow-[0_4px_12px_rgba(186,230,253,0.45)]"
            style={
              {
                top: d.top,
                width: `${Math.round(52 * d.scale)}px`,
                height: `${Math.round(34 * d.scale)}px`,
                '--dur': d.dur,
                '--delay': d.delay,
              } as CSSProperties
            }
          >
            <path
              fill="currentColor"
              d="M6 26c11-3 18-10 23-22 2 8 6 14 13 17 6-4 12-6 18-5-5 3-8 7-11 11-9 2-17 1-24-3-6 5-13 6-19 2Z"
            />
          </svg>
        ))}

      {theme === 'scepter_sea' && (
        <>
          <div className="cf-anim-wave absolute inset-y-0 left-0 w-28 sm:w-44 bg-gradient-to-r from-cyan-500/30 via-sky-500/12 to-transparent border-r border-cyan-300/20" />
          <div className="cf-anim-wave absolute inset-y-0 right-0 w-28 sm:w-44 bg-gradient-to-l from-cyan-500/30 via-sky-500/12 to-transparent border-l border-cyan-300/20" />
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-56 bg-gradient-to-b from-amber-300/10 via-amber-400/5 to-transparent blur-2xl" />
        </>
      )}

      {theme === 'tech_red' && (
        <>
          <div className="cf-anim-scan absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-red-500/20 to-transparent border-y border-red-500/25" />
          <div className="absolute top-20 right-10 w-3 h-3 rounded-full bg-red-500/60 shadow-[0_0_20px_rgba(239,68,68,0.85)]" />
          <div className="absolute bottom-24 left-12 w-2.5 h-2.5 rounded-full bg-red-400/60 shadow-[0_0_16px_rgba(248,113,113,0.85)]" />
        </>
      )}

      {theme === 'hand_of_god' && (
        <div className="cf-anim-beam absolute inset-x-0 top-0 flex justify-center">
          <svg viewBox="0 0 600 420" className="w-[620px] max-w-full opacity-35">
            <defs>
              <linearGradient id="godLightGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fde68a" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#818cf8" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon points="220,0 380,0 520,420 80,420" fill="url(#godLightGrad)" />
            <path
              fill="#fef3c7"
              fillOpacity="0.45"
              d="M278 24c14 0 24 12 24 26v58l18-24c8-10 22-8 26 4 4 10-1 22-10 31l-22 24c8-2 18 3 22 12 4 10-2 22-14 27l-38 14c-16 6-34 2-46-10l-22-22c-8-8-8-22 2-29 8-6 18-5 25 2l11 11V50c0-14 10-26 24-26Z"
            />
          </svg>
        </div>
      )}
    </div>
  );
}
