import { useEffect } from 'react';

interface BootSplashProps {
  onFinish: () => void;
}

export function BootSplash({ onFinish }: BootSplashProps) {
  useEffect(() => {
    const timer = setTimeout(onFinish, 1900);
    return () => clearTimeout(timer);
  }, [onFinish]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center px-6 select-none"
      data-testid="boot-splash"
    >
      <div className="ps4-boot-animate flex flex-col items-center text-center gap-6">
        <div className="w-24 h-24 rounded-2xl overflow-hidden shadow-[0_0_50px_rgba(37,99,235,0.28)] border border-slate-800/80">
          <img
            src="/assets/aistudio/LOGO_WORLD_WITH_GOD_66d9661f.png"
            alt="Logotipo ConectaFé"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-[0.22em] text-white">
            CONECTAFÉ
          </h1>
          <p className="text-xs tracking-[0.28em] text-slate-400 uppercase">
            Comunhão · Palavra · Vida Cristã
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onFinish}
        className="mt-12 text-xs text-slate-500 hover:text-slate-300 transition-colors px-4 py-2"
      >
        Continuar
      </button>
    </div>
  );
}
