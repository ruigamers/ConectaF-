import { useEffect, useState } from 'react';
import { Check, Lock, Palette, RotateCcw, Sparkles, X } from 'lucide-react';
import { apiFetch } from '../services/api';
import type { AppThemeId, ThemeStateItem, User } from '../types';

interface ThemePickerModalProps {
  currentTheme: AppThemeId;
  onClose: () => void;
  onThemeApplied: (theme: AppThemeId, user: User) => void;
}

export function ThemePickerModal({
  currentTheme,
  onClose,
  onThemeApplied,
}: ThemePickerModalProps) {
  const [themes, setThemes] = useState<ThemeStateItem[]>([]);
  const [unlockedCount, setUnlockedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setLoading(true);
    apiFetch<{ unlockedCount: number; selectedTheme: AppThemeId; themes: ThemeStateItem[] }>(
      '/api/themes'
    )
      .then((res) => {
        setThemes(res.themes);
        setUnlockedCount(res.unlockedCount);
      })
      .catch(() => {
        setErrorMsg('Não foi possível carregar os temas das conquistas.');
      })
      .finally(() => setLoading(false));
  }, []);

  const handleSelectTheme = async (themeId: AppThemeId) => {
    setErrorMsg('');
    setSavingId(themeId);
    try {
      const res = await apiFetch<{ selectedTheme: AppThemeId; user: User }>(
        '/api/themes/select',
        {
          method: 'PUT',
          body: JSON.stringify({ themeId }),
        }
      );
      onThemeApplied(res.selectedTheme, res.user);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Este tema ainda está bloqueado pelas suas conquistas.');
    } finally {
      setSavingId(null);
    }
  };

  const groups: { title: string; subtitle: string; items: ThemeStateItem[] }[] = [
    {
      title: 'Tema padrão',
      subtitle: 'Disponível sempre para alternar quando quiser',
      items: themes.filter((t) => t.requiredAchievements === 0),
    },
    {
      title: 'Desbloqueado com 3 conquistas',
      subtitle: '1º marco de conquistas no ConectaFé',
      items: themes.filter((t) => t.requiredAchievements === 3),
    },
    {
      title: 'Desbloqueado com 7 conquistas (3 temas)',
      subtitle: '2º marco de conquistas no ConectaFé',
      items: themes.filter((t) => t.requiredAchievements === 7),
    },
    {
      title: 'Todas as 10 conquistas (4 temas)',
      subtitle: 'Recompensa máxima para quem completou os 10 troféus',
      items: themes.filter((t) => t.requiredAchievements === 10),
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Temas desbloqueados por conquistas"
      data-testid="theme-picker-modal"
    >
      <div className="cf-surface-elevated rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-800 flex items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <Palette className="w-5 h-5 text-amber-300" />
              <span>Temas do ConectaFé</span>
            </h2>
            <p className="text-xs text-slate-400">
              Você tem{' '}
              <span className="font-semibold text-amber-300 tabular-nums">
                {unlockedCount}/10 conquistas
              </span>
              . Ative qualquer tema liberado ou volte ao Tema Original quando desejar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar seletor de temas"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {currentTheme !== 'original' && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-900/80 border border-slate-700">
              <span className="text-xs text-slate-300">
                Tema personalizado ativo no momento. Deseja restaurar o visual clássico?
              </span>
              <button
                type="button"
                disabled={savingId !== null}
                onClick={() => handleSelectTheme('original')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white border border-slate-600"
              >
                <RotateCcw className="w-3.5 h-3.5 text-blue-400" />
                <span>Voltar ao Tema Original</span>
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-950/50 border border-red-700/60 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="h-48 rounded-xl bg-slate-900/50 animate-pulse" />
          ) : (
            groups.map((grp) => (
              <section key={grp.title} className="space-y-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>{grp.title}</span>
                  </h3>
                  <p className="text-[11px] text-slate-400">{grp.subtitle}</p>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  {grp.items.map((theme) => {
                    const active = currentTheme === theme.id;
                    const disabled = !theme.unlocked || savingId !== null;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleSelectTheme(theme.id)}
                        data-testid={`theme-card-${theme.id}`}
                        className={`text-left p-3.5 rounded-xl border transition-all flex items-start gap-3.5 ${
                          active
                            ? 'border-amber-400 bg-amber-950/25 shadow-[0_0_0_1px_rgba(251,191,36,0.25)]'
                            : theme.unlocked
                              ? 'border-slate-800 bg-slate-900/65 hover:border-blue-500/50 hover:bg-slate-900'
                              : 'border-slate-800/70 bg-slate-950/60 opacity-65 cursor-not-allowed'
                        }`}
                      >
                        <div
                          className="w-12 h-12 rounded-xl shrink-0 border border-white/15 flex items-center justify-center shadow-inner"
                          style={{ background: theme.previewGradient }}
                        >
                          {active ? (
                            <Check className="w-5 h-5 text-white drop-shadow" />
                          ) : !theme.unlocked ? (
                            <Lock className="w-4 h-4 text-white/85 drop-shadow" />
                          ) : null}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-sm font-bold text-white truncate">
                              {theme.name}
                            </span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                                active
                                  ? 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                                  : theme.unlocked
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {active
                                ? 'Ativo'
                                : theme.unlocked
                                  ? 'Desbloqueado'
                                  : `${theme.requiredAchievements} conquistas`}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed">
                            {theme.description}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
