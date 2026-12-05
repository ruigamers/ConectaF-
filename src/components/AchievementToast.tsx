import { useEffect } from 'react';
import { Trophy, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface UnlockedTrophyPayload {
  id: string;
  number: number;
  type: string;
  title: string;
  description: string;
  channelId?: string | null;
  channelName?: string;
}

interface AchievementToastProps {
  trophy: UnlockedTrophyPayload | null;
  onDismiss: () => void;
}

export function AchievementToast({ trophy, onDismiss }: AchievementToastProps) {
  useEffect(() => {
    if (!trophy) return;
    const timer = setTimeout(() => {
      onDismiss();
    }, 5200);
    return () => clearTimeout(timer);
  }, [trophy, onDismiss]);

  return (
    <div
      className="fixed top-20 right-4 sm:right-6 z-50 pointer-events-none max-w-sm w-[calc(100vw-2rem)] sm:w-96"
      aria-live="polite"
    >
      <AnimatePresence mode="wait">
        {trophy && (
          <motion.div
            key={trophy.id || trophy.type}
            initial={{ opacity: 0, x: 72, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 72, scale: 0.96 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-auto relative overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-r from-[#0b1224]/95 via-[#0f1a33]/95 to-[#090d1a]/95 backdrop-blur-xl shadow-[0_18px_50px_rgba(0,0,0,0.65)] p-4 flex items-start gap-3.5"
            role="status"
            data-testid="achievement-toast"
          >
            <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-300 via-amber-400 to-blue-500" />

            <div className="w-11 h-11 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shrink-0 shadow-inner">
              <Trophy className="w-5 h-5 text-amber-300" />
            </div>

            <div className="flex-1 min-w-0 space-y-0.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Ganhou uma Conquista
              </div>
              <div className="font-display text-sm font-bold text-white truncate">
                {trophy.title}
              </div>
              <p className="text-xs text-slate-300 leading-snug">{trophy.description}</p>
              {trophy.channelName && (
                <p className="text-[11px] font-medium text-blue-300 pt-0.5">
                  Canal: {trophy.channelName}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Fechar notificação de conquista"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
