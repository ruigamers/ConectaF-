import { Plus, Trash2, ArrowRight } from 'lucide-react';
import type { User } from '../types';
import { SafeImage } from './SafeImage';

interface ProfileSwitcherProps {
  accounts: User[];
  loading: boolean;
  onSelectAccount: (userId: string) => void;
  onRemoveLocalAccount: (userId: string) => void;
  onAddAnotherAccount: () => void;
}

export function ProfileSwitcher({
  accounts,
  loading,
  onSelectAccount,
  onRemoveLocalAccount,
  onAddAnotherAccount,
}: ProfileSwitcherProps) {
  return (
    <div className="min-h-screen cf-ambient-bg flex flex-col justify-between px-6 py-10 sm:px-12">
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/LOGO_WORLD_WITH_GOD_66d9661f.png"
            alt="ConectaFé"
            className="w-9 h-9 rounded-lg object-cover border border-slate-700/70"
          />
          <span className="font-display text-lg font-bold tracking-wide text-white">ConectaFé</span>
        </div>
        <span className="text-xs text-slate-400">Seleção de usuário</span>
      </header>

      <main className="max-w-5xl w-full mx-auto my-auto py-12 space-y-10 cf-fade-in">
        <div className="space-y-2 text-center sm:text-left">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight">
            Quem está acessando agora?
          </h1>
          <p className="text-sm sm:text-base text-slate-400">
            Selecione uma conta salva neste dispositivo ou entre com outro perfil do ConectaFé.
          </p>
        </div>

        <div className="flex items-stretch gap-5 overflow-x-auto pb-4">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="cf-surface cf-ps-focus rounded-2xl p-5 w-56 shrink-0 flex flex-col justify-between gap-5 group"
            >
              <button
                type="button"
                disabled={loading}
                onClick={() => onSelectAccount(acc.id)}
                className="flex flex-col items-center text-center gap-4 focus:outline-none"
                aria-label={`Entrar como ${acc.displayName}`}
              >
                <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-slate-700 group-hover:border-blue-400 transition-colors">
                  <SafeImage
                    src={acc.avatarUrl}
                    alt={acc.displayName}
                    fallbackLabel={acc.displayName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1 w-full">
                  <div className="font-display font-semibold text-base text-white truncate">
                    {acc.displayName}
                  </div>
                  <div className="text-xs text-slate-400 truncate">@{acc.username}</div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 group-hover:text-blue-300">
                  <span>Entrar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => onRemoveLocalAccount(acc.id)}
                aria-label={`Remover ${acc.displayName} deste dispositivo`}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs text-slate-400 hover:text-red-300 hover:bg-red-950/30 transition-colors border-t border-slate-800/80 pt-3"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remover do dispositivo</span>
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={onAddAnotherAccount}
            className="cf-surface cf-ps-focus rounded-2xl p-5 w-56 shrink-0 flex flex-col items-center justify-center gap-4 text-slate-300 hover:text-white border-dashed border-slate-700"
          >
            <div className="w-16 h-16 rounded-full bg-slate-800/80 flex items-center justify-center border border-slate-700">
              <Plus className="w-7 h-7 text-blue-400" />
            </div>
            <div className="text-center space-y-1">
              <div className="font-display font-semibold text-sm">Adicionar conta</div>
              <div className="text-xs text-slate-400">Entrar ou criar perfil</div>
            </div>
          </button>
        </div>
      </main>

      <footer className="max-w-6xl w-full mx-auto text-xs text-slate-500 flex items-center justify-between">
        <span>Remover do dispositivo mantém sua conta segura no servidor.</span>
      </footer>
    </div>
  );
}
