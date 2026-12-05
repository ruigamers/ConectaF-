import { useEffect, useState } from 'react';
import { Bell, BellRing, LogOut, MessageSquare, Palette, PhoneCall, Search, Settings2, Shield, Trophy, Users } from 'lucide-react';
import type { NotificationItem, NotificationPreferences, User } from '../types';
import { apiFetch } from '../services/api';
import {
  disableBrowserPushNotifications,
  enableBrowserPushNotifications,
  getNotificationPermissionState,
} from '../services/pushNotifications';
import { SafeImage } from './SafeImage';

export type NavTab =
  | 'feed'
  | 'devotionals'
  | 'channels'
  | 'videos'
  | 'study'
  | 'messages'
  | 'profile'
  | 'admin';

interface TopNavProps {
  user: User;
  activeTab: NavTab;
  unreadNotifications: number;
  notifications: NotificationItem[];
  showNotifications: boolean;
  onToggleNotifications: () => void;
  onMarkAllNotificationsRead: () => void;
  onNavigate: (tab: NavTab) => void;
  onOpenMyProfile: () => void;
  onOpenAchievements: () => void;
  onOpenThemes: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSwitchAccount: () => void;
  onLogout: () => void;
  onJoinCallCode: () => void;
}

const BASE_NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'feed', label: 'Início' },
  { id: 'devotionals', label: 'Devocionais' },
  { id: 'channels', label: 'Canais' },
  { id: 'videos', label: 'Vídeos' },
  { id: 'study', label: 'Bíblia & E-books' },
];

export function TopNav({
  user,
  activeTab,
  unreadNotifications,
  notifications,
  showNotifications,
  onToggleNotifications,
  onMarkAllNotificationsRead,
  onNavigate,
  onOpenMyProfile,
  onOpenAchievements,
  onOpenThemes,
  searchQuery,
  onSearchChange,
  onSwitchAccount,
  onLogout,
  onJoinCallCode,
}: TopNavProps) {
  const [notifTab, setNotifTab] = useState<'list' | 'prefs'>('list');
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [pushStatusMsg, setPushStatusMsg] = useState('');
  const [permState, setPermState] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const isModOrAdmin = user.role === 'admin' || user.role === 'moderator';
  const navItems = isModOrAdmin
    ? [...BASE_NAV_ITEMS, { id: 'admin' as NavTab, label: 'Admin' }]
    : BASE_NAV_ITEMS;

  useEffect(() => {
    if (!showNotifications) return;
    setPermState(getNotificationPermissionState());
    apiFetch<{ preferences: NotificationPreferences }>('/api/notifications/preferences')
      .then((res) => setPrefs(res.preferences))
      .catch(() => {});
  }, [showNotifications]);

  const handleTogglePref = async (
    key: keyof Omit<NotificationPreferences, 'userId'>
  ) => {
    if (!prefs) return;
    const nextVal = !prefs[key];
    const updated = { ...prefs, [key]: nextVal };
    setPrefs(updated);
    try {
      const res = await apiFetch<{ preferences: NotificationPreferences }>(
        '/api/notifications/preferences',
        {
          method: 'PUT',
          body: JSON.stringify({ [key]: nextVal }),
        }
      );
      setPrefs(res.preferences);
      if (key === 'pushEnabled' && !nextVal) {
        await disableBrowserPushNotifications();
      }
    } catch {
      // Revert if network failed
      setPrefs(prefs);
    }
  };

  const handleEnablePush = async () => {
    setPushStatusMsg('');
    const result = await enableBrowserPushNotifications();
    setPermState(getNotificationPermissionState());
    if (result.ok) {
      setPushStatusMsg(
        result.reason || 'Notificações Push ativadas com sucesso para chamadas, devocionais e mensagens.'
      );
      if (prefs && !prefs.pushEnabled) {
        await handleTogglePref('pushEnabled');
      }
    } else {
      setPushStatusMsg(result.reason || 'Não foi possível ativar notificações push.');
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/75 bg-[#05070d]/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-16 flex items-center justify-between gap-1.5 sm:gap-4">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('feed')}
          className="flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 text-left focus:outline-none"
        >
          <img
            src="/assets/aistudio/LOGO_WORLD_WITH_GOD_66d9661f.png"
            alt="ConectaFé"
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover border border-slate-700/70"
          />
          <span className="font-display text-sm sm:text-lg font-bold tracking-wide text-white">ConectaFé</span>
        </button>

        {/* Zone 2: Horizontal PS5-inspired single-line text nav */}
        <nav
          aria-label="Navegação principal"
          className="hidden lg:flex items-center gap-4 xl:gap-5 text-sm font-medium"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-2 whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-1.5 ${
                  active ? 'text-white font-semibold' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {item.id === 'admin' && <Shield className="w-3.5 h-3.5 text-amber-300" />}
                <span>{item.label}</span>
                {active && (
                  <span className="absolute inset-x-0 -bottom-[1px] h-0.5 bg-blue-500 rounded-full" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Search, Actions, Clock & Profile */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <div className="relative hidden lg:block w-40 xl:w-48 mr-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                if (activeTab !== 'feed') onNavigate('feed');
              }}
              placeholder="Buscar na comunidade"
              aria-label="Buscar na comunidade"
              className="w-full pl-8 pr-3 py-1.5 rounded-full bg-[#0e111d] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70"
            />
          </div>

          <button
            type="button"
            onClick={onOpenThemes}
            aria-label="Temas do aplicativo"
            title="Temas das Conquistas"
            className="p-1.5 sm:p-2 rounded-xl text-slate-300 hover:text-amber-300 hover:bg-white/5 transition-colors"
          >
            <Palette className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenAchievements}
            aria-label="Minhas Conquistas"
            title="Conquistas"
            className="p-1.5 sm:p-2 rounded-xl text-slate-300 hover:text-amber-300 hover:bg-white/5 transition-colors"
          >
            <Trophy className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onJoinCallCode}
            aria-label="Entrar em chamada por código"
            title="Entrar em chamada por código"
            className="p-1.5 sm:p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
          >
            <PhoneCall className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('messages')}
            aria-label="Amigos e mensagens privadas"
            title="Amigos e Mensagens"
            className={`p-1.5 sm:p-2 rounded-xl transition-colors ${
              activeTab === 'messages'
                ? 'bg-blue-600/20 text-blue-300'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={onToggleNotifications}
              aria-label={`Notificações (${unreadNotifications} não lidas)`}
              className="relative p-1.5 sm:p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-blue-600 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            {showNotifications && (
              <div className="fixed sm:absolute right-3 left-3 sm:left-auto sm:right-0 mt-2 sm:w-96 cf-surface-elevated rounded-2xl shadow-2xl p-4 space-y-3 z-50">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 gap-2">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setNotifTab('list')}
                      className={`px-2.5 py-1 rounded-md font-semibold ${
                        notifTab === 'list' ? 'bg-blue-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      Alertas
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotifTab('prefs')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold ${
                        notifTab === 'prefs' ? 'bg-blue-600 text-white' : 'text-slate-400'
                      }`}
                    >
                      <Settings2 className="w-3 h-3" />
                      <span>Preferências</span>
                    </button>
                  </div>

                  {notifTab === 'list' && (
                    <button
                      type="button"
                      onClick={onMarkAllNotificationsRead}
                      className="text-xs text-blue-400 hover:text-blue-300"
                    >
                      Marcar lidas
                    </button>
                  )}
                </div>

                {notifTab === 'list' ? (
                  <div className="max-h-80 overflow-y-auto space-y-2">
                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-400 py-6 text-center">
                        Nenhuma notificação por enquanto.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`p-3 rounded-xl border text-left space-y-1 ${
                            n.isRead
                              ? 'bg-slate-900/40 border-slate-800/60 text-slate-300'
                              : 'bg-blue-950/35 border-blue-800/50 text-white'
                          }`}
                        >
                          <div className="text-xs font-semibold">{n.title}</div>
                          <div className="text-xs text-slate-400 leading-relaxed">{n.body}</div>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="space-y-3 max-h-96 overflow-y-auto">
                    <div className="p-3 rounded-xl bg-blue-950/30 border border-blue-700/40 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-blue-200">
                        <BellRing className="w-4 h-4 text-blue-400 shrink-0" />
                        <span>Alertas no dispositivo (Web Push)</span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        Receba avisos em tempo real quando for chamado para liderar devocionais
                        (&ldquo;Hoje é seu dia&rdquo; e &ldquo;Agora é sua Hora&rdquo;), receber
                        ligações ou novas mensagens.
                      </p>
                      <button
                        type="button"
                        onClick={handleEnablePush}
                        className="w-full py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                      >
                        {permState === 'granted'
                          ? 'Atualizar assinatura Push deste aparelho'
                          : 'Ativar notificações Push'}
                      </button>
                      {pushStatusMsg && (
                        <p className="text-[11px] text-emerald-300">{pushStatusMsg}</p>
                      )}
                    </div>

                    {prefs && (
                      <div className="space-y-2">
                        {(
                          [
                            { key: 'calls', label: 'Chamadas recebidas' },
                            { key: 'devotionals', label: 'Escalas e lembretes de devocional' },
                            { key: 'channels', label: 'Convites e novidades de canais' },
                            { key: 'friends', label: 'Amizades e seguidores' },
                            { key: 'messages', label: 'Mensagens privadas' },
                            { key: 'pushEnabled', label: 'Enviar notificações Push externas' },
                          ] as const
                        ).map((item) => (
                          <label
                            key={item.key}
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 text-xs text-slate-200 cursor-pointer"
                          >
                            <span>{item.label}</span>
                            <input
                              type="checkbox"
                              checked={prefs[item.key]}
                              onChange={() => handleTogglePref(item.key)}
                              className="rounded accent-blue-600"
                            />
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <span
            className="hidden sm:inline-block text-xs font-medium text-slate-400 tabular-nums px-1.5"
            aria-label="Hora atual"
          >
            {clockText}
          </span>

          <button
            type="button"
            onClick={onOpenMyProfile}
            aria-label="Abrir meu perfil"
            className="flex items-center gap-2 p-0.5 sm:pl-1.5 sm:pr-3 sm:py-1 rounded-xl hover:bg-white/5 transition-colors"
          >
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full overflow-hidden border border-slate-700">
              <SafeImage
                src={user.avatarUrl}
                alt={user.displayName}
                fallbackLabel={user.displayName}
                className="w-full h-full object-cover"
              />
            </div>
            <span className="hidden xl:inline text-xs font-semibold text-slate-200 max-w-[96px] truncate">
              {user.displayName}
            </span>
          </button>

          <button
            type="button"
            onClick={onSwitchAccount}
            aria-label="Alternar usuário"
            title="Alternar usuário"
            className="p-1.5 sm:p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <Users className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onLogout}
            aria-label="Encerrar sessão"
            title="Encerrar sessão"
            className="p-1.5 sm:p-2 rounded-xl text-slate-400 hover:text-red-300 hover:bg-red-950/30 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mobile horizontal scrollable tab strip */}
      <nav
        aria-label="Navegação móvel"
        className="lg:hidden flex items-center gap-4 px-4 pb-2.5 overflow-x-auto text-xs font-medium border-t border-slate-900"
      >
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`py-1.5 px-2 whitespace-nowrap shrink-0 rounded-lg transition-colors inline-flex items-center gap-1 ${
                active ? 'bg-blue-600/20 text-blue-300 font-semibold' : 'text-slate-400'
              }`}
            >
              {item.id === 'admin' && <Shield className="w-3 h-3 text-amber-300" />}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
