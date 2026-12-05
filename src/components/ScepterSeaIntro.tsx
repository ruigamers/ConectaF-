import { useEffect } from 'react';
import { motion } from 'motion/react';

interface ScepterSeaIntroProps {
  onComplete: () => void;
}

export function ScepterSeaIntro({ onComplete }: ScepterSeaIntroProps) {
  useEffect(() => {
    const timer = window.setTimeout(onComplete, 2700);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <div
      className="fixed inset-0 z-[75] overflow-hidden bg-[#03101c]/95 flex items-center justify-center"
      role="status"
      aria-label="Cetro abrindo o mar"
      data-testid="scepter-sea-intro"
    >
      {/* Left parting sea wall */}
      <motion.div
        initial={{ x: '0%' }}
        animate={{ x: '-92%' }}
        transition={{ delay: 0.75, duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-[#042f4b] via-[#0369a1]/90 to-[#22d3ee]/45 border-r-2 border-cyan-300/70"
      />

      {/* Right parting sea wall */}
      <motion.div
        initial={{ x: '0%' }}
        animate={{ x: '92%' }}
        transition={{ delay: 0.75, duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
        className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-[#042f4b] via-[#0369a1]/90 to-[#22d3ee]/45 border-l-2 border-cyan-300/70"
      />

      {/* Impact shockwave ring */}
      <motion.div
        initial={{ scale: 0.15, opacity: 0 }}
        animate={{ scale: 3.8, opacity: [0, 0.9, 0] }}
        transition={{ delay: 0.65, duration: 1.1, ease: 'easeOut' }}
        className="absolute w-44 h-44 rounded-full border-2 border-amber-300/90 shadow-[0_0_40px_rgba(251,191,36,0.75)]"
      />

      {/* Scepter striking down */}
      <div className="relative z-10 flex flex-col items-center gap-5 px-6 text-center">
        <motion.svg
          viewBox="0 0 80 180"
          className="w-16 h-36 drop-shadow-[0_0_24px_rgba(251,191,36,0.8)]"
          initial={{ y: -90, opacity: 0, rotate: -6 }}
          animate={{ y: [-90, 6, 0], opacity: 1, rotate: [-6, 0, 0] }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        >
          <defs>
            <linearGradient id="scepterGold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fef3c7" />
              <stop offset="50%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#b45309" />
            </linearGradient>
          </defs>
          <rect x="36" y="42" width="8" height="128" rx="4" fill="url(#scepterGold)" />
          <circle cx="40" cy="30" r="14" fill="url(#scepterGold)" />
          <path d="M35 20h10v20H35z" fill="#fffbeb" opacity="0.8" />
          <path d="M29 26h22v7H29z" fill="#fffbeb" opacity="0.8" />
        </motion.svg>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.85, duration: 0.5 }}
          className="space-y-1"
        >
          <p className="font-display text-lg font-bold text-amber-200 tracking-wide">
            O caminho nas águas se abriu
          </p>
          <p className="text-xs text-cyan-200/80">Tema especial · Todas as conquistas</p>
        </motion.div>
      </div>

      <button
        type="button"
        onClick={onComplete}
        className="absolute bottom-8 right-8 z-20 px-4 py-2 rounded-xl bg-black/50 hover:bg-black/75 border border-white/15 text-xs font-medium text-slate-200"
      >
        Pular
      </button>
    </div>
  );
}
