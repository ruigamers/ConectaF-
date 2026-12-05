import { useCallback, useEffect, useRef, useState } from 'react';
import { PhoneIncoming, X } from 'lucide-react';
import { apiFetch, setAuthToken } from './services/api';
import type {
  ActiveCallSession,
  AppThemeId,
  MessageItem,
  NotificationItem,
  User,
} from './types';
import { BootSplash } from './components/BootSplash';
import { ProfileSwitcher } from './components/ProfileSwitcher';
import { AuthScreen } from './components/AuthScreen';
import { TopNav, type NavTab } from './components/TopNav';
import { FeedView } from './components/FeedView';
import { DevotionalsView } from './components/DevotionalsView';
import { ChannelsView } from './components/ChannelsView';
import { VideosView } from './components/VideosView';
import { ProfileView } from './components/ProfileView';
import { MessagesAndFriendsView } from './components/MessagesAndFriendsView';
import { BibleAndEbooksView } from './components/BibleAndEbooksView';
import { CallOverlay } from './components/CallOverlay';
import { AchievementToast, type UnlockedTrophyPayload } from './components/AchievementToast';
import { AdminView } from './components/AdminView';
import { ThemeBackdrop } from './components/ThemeBackdrop';
import { ScepterSeaIntro } from './components/ScepterSeaIntro';
import { ThemePickerModal } from './components/ThemePickerModal';
import { registerServiceWorkerSafe, showLocalNotificationIfPermitted } from './services/pushNotifications';

type AppStage = 'boot' | 'switcher' | 'auth' | 'app';

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';
  const initialVideoId = params.get('videoId');
  const initialVideoToken = params.get('token');
  const initialRecordingId = params.get('recordingId');
  const initialShareToken = params.get('shareToken');
  const initialCallCode = params.get('callCode');

  const [stage, setStage] = useState<AppStage>(autostart ? 'auth' : 'boot');
  const [deviceAccounts, setDeviceAccounts] = useState<User[]>([]);
  const [switcherLoading, setSwitcherLoading] = useState(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  // App navigation state
  const [activeTab, setActiveTab] = useState<NavTab>(
    initialVideoId ? 'videos' : initialRecordingId ? 'profile' : 'feed'
  );
  const [viewedProfileId, setViewedProfileId] = useState<string | null>(null);
  const [profileInitialTab, setProfileInitialTab] = useState<'posts' | 'about' | undefined>(
    undefined
  );
  const [globalSearch, setGlobalSearch] = useState('');
  const [chatUserId, setChatUserId] = useState<string | null>(null);

  // Notifications & Real-time WebSocket state
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [realtimeDm, setRealtimeDm] = useState<{
    conversationId: string;
    message: MessageItem;
    status: string;
  } | null>(null);

  // Calls & Join Call Code Modal
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [incomingCallInvite, setIncomingCallInvite] = useState<any | null>(null);
  const [showJoinCodeModal, setShowJoinCodeModal] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState(initialCallCode || '');
  const [joinCodeError, setJoinCodeError] = useState('');
  const [incomingWsEvent, setIncomingWsEvent] = useState<{ event: string; payload: any } | null>(
    null
  );
  const [trophyQueue, setTrophyQueue] = useState<UnlockedTrophyPayload[]>([]);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showScepterIntro, setShowScepterIntro] = useState(false);
  const lastScepterUserRef = useRef<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const activeTheme: AppThemeId = currentUser?.selectedTheme || 'original';

  useEffect(() => {
    document.documentElement.dataset.theme = activeTheme;
    return () => {
      delete document.documentElement.dataset.theme;
    };
  }, [activeTheme]);

  useEffect(() => {
    if (stage === 'app' && currentUser && activeTheme === 'scepter_sea') {
      if (lastScepterUserRef.current !== currentUser.id) {
        lastScepterUserRef.current = currentUser.id;
        setShowScepterIntro(true);
      }
    } else if (stage !== 'app') {
      lastScepterUserRef.current = null;
      setShowScepterIntro(false);
    }
  }, [stage, currentUser?.id, activeTheme]);

  const loadDeviceAccounts = useCallback(async () => {
    try {
      const res = await apiFetch<{ accounts: User[] }>('/api/auth/device-accounts');
      setDeviceAccounts(res.accounts);
      return res.accounts;
    } catch {
      return [];
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  useEffect(() => {
    loadDeviceAccounts();
  }, [loadDeviceAccounts]);

  // Connect WebSocket when authenticated
  useEffect(() => {
    if (!currentUser) {
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }

    loadNotifications();
    registerServiceWorkerSafe();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      import('./services/api').then(({ getAuthToken }) => {
        const tok = getAuthToken();
        if (tok && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ event: 'auth', payload: { token: tok } }));
        }
      });
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data) as { event: string; payload: any };
        setIncomingWsEvent(parsed);

        if (parsed.event === 'notification:new') {
          setNotifications((prev) => [parsed.payload, ...prev]);
        } else if (parsed.event === 'dm:message') {
          setRealtimeDm(parsed.payload);
        } else if (parsed.event === 'call:invite') {
          setIncomingCallInvite(parsed.payload);
          showLocalNotificationIfPermitted(
            `Chamada de ${parsed.payload?.hostName || 'ConectaFé'}`,
            parsed.payload?.channelName || 'Chamada privada recebida'
          );
        } else if (parsed.event === 'achievement:unlocked' && parsed.payload) {
          setTrophyQueue((prev) => [...prev, parsed.payload as UnlockedTrophyPayload]);
        } else if (parsed.event === 'devotional:reminder' && parsed.payload) {
          const title =
            parsed.payload.kind === 'hour'
              ? 'Agora é sua Hora de liderar o devocional!'
              : 'Hoje é seu dia de liderar o devocional!';
          showLocalNotificationIfPermitted(
            title,
            `Canal "${parsed.payload.channelName}" às ${parsed.payload.scheduledTime}`
          );
        }
      } catch {
        // Ignore malformed messages
      }
    };

    return () => {
      ws.close();
    };
  }, [currentUser?.id, loadNotifications]);

  const handleFinishBoot = useCallback(async () => {
    const accounts = await loadDeviceAccounts();
    if (accounts.length === 1 && (initialVideoId || initialRecordingId || initialCallCode)) {
      // Direct entry when 1 saved device account exists and opening a direct link
      try {
        const res = await apiFetch<{ token: string; user: User }>(
          '/api/auth/switch-device-account',
          { method: 'POST', body: JSON.stringify({ userId: accounts[0].id }) }
        );
        setAuthToken(res.token);
        setCurrentUser(res.user);
        setStage('app');
        return;
      } catch {
        // Fall through to switcher
      }
    }
    setStage(accounts.length > 0 ? 'switcher' : 'auth');
  }, [loadDeviceAccounts, initialVideoId, initialRecordingId, initialCallCode]);

  const handleSelectDeviceAccount = async (userId: string) => {
    setSwitcherLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>(
        '/api/auth/switch-device-account',
        {
          method: 'POST',
          body: JSON.stringify({ userId }),
        }
      );
      setAuthToken(res.token);
      setCurrentUser(res.user);
      setViewedProfileId(null);
      setChatUserId(null);
      setShowNotifications(false);
      setActiveTab(initialVideoId ? 'videos' : initialRecordingId ? 'profile' : 'feed');
      setStage('app');
      if (initialCallCode) {
        joinCallByCode(initialCallCode);
      }
    } catch {
      setStage('auth');
    } finally {
      setSwitcherLoading(false);
    }
  };

  const handleRemoveLocalAccount = async (userId: string) => {
    await apiFetch(`/api/auth/device-accounts/${userId}`, { method: 'DELETE' });
    const next = await loadDeviceAccounts();
    if (next.length === 0) {
      setStage('auth');
    }
  };

  const handleAuthenticated = async (user: User, token: string) => {
    setAuthToken(token);
    setCurrentUser(user);
    setViewedProfileId(null);
    setChatUserId(null);
    setShowNotifications(false);
    setActiveTab(initialVideoId ? 'videos' : initialRecordingId ? 'profile' : 'feed');
    await loadDeviceAccounts();
    setStage('app');
    if (initialCallCode) {
      joinCallByCode(initialCallCode);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setCurrentUser(null);
    const accounts = await loadDeviceAccounts();
    setStage(accounts.length > 0 ? 'switcher' : 'auth');
  };

  const startCall = async (opts: {
    callType: 'audio' | 'video';
    channelId?: string;
    channelName?: string;
    invitedUserIds?: string[];
  }) => {
    const res = await apiFetch<{
      callId: string;
      roomCode: string;
      callType: 'audio' | 'video';
      channelId: string | null;
      channelName: string | null;
    }>('/api/calls', {
      method: 'POST',
      body: JSON.stringify({
        callType: opts.callType,
        channelId: opts.channelId,
        invitedUserIds: opts.invitedUserIds,
      }),
    });
    setActiveCall({ ...res, isHost: true });
  };

  const joinCallByCode = async (code: string) => {
    setJoinCodeError('');
    try {
      const res = await apiFetch<{ call: any }>(
        `/api/calls/join/${encodeURIComponent(code.trim())}`
      );
      setActiveCall({
        callId: res.call.id,
        roomCode: res.call.roomCode,
        callType: res.call.callType,
        channelId: res.call.channelId,
        channelName: res.call.channelName,
        isHost: res.call.hostId === currentUser?.id,
      });
      setShowJoinCodeModal(false);
      setIncomingCallInvite(null);
    } catch (err: any) {
      setJoinCodeError(err?.message || 'Não foi possível entrar nesta chamada.');
    }
  };

  if (stage === 'boot') {
    return <BootSplash onFinish={handleFinishBoot} />;
  }

  if (stage === 'switcher') {
    return (
      <ProfileSwitcher
        accounts={deviceAccounts}
        loading={switcherLoading}
        onSelectAccount={handleSelectDeviceAccount}
        onRemoveLocalAccount={handleRemoveLocalAccount}
        onAddAnotherAccount={() => setStage('auth')}
      />
    );
  }

  if (stage === 'auth' || !currentUser) {
    return (
      <AuthScreen
        hasDeviceAccounts={deviceAccounts.length > 0}
        onBackToSwitcher={() => setStage('switcher')}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen cf-ambient-bg flex flex-col overflow-x-hidden relative">
      <ThemeBackdrop theme={activeTheme} />
      <TopNav
        user={currentUser}
        activeTab={activeTab}
        unreadNotifications={unreadCount}
        notifications={notifications}
        showNotifications={showNotifications}
        onToggleNotifications={() => setShowNotifications((s) => !s)}
        onMarkAllNotificationsRead={async () => {
          await apiFetch('/api/notifications/read-all', { method: 'POST' });
          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: 1 })));
        }}
        onNavigate={(tab) => {
          setShowNotifications(false);
          setActiveTab(tab);
        }}
        onOpenMyProfile={() => {
          setViewedProfileId(currentUser.id);
          setProfileInitialTab('posts');
          setActiveTab('profile');
        }}
        onOpenAchievements={() => {
          setViewedProfileId(currentUser.id);
          setProfileInitialTab('about');
          setActiveTab('profile');
        }}
        onOpenThemes={() => {
          setShowNotifications(false);
          setShowThemePicker(true);
        }}
        searchQuery={globalSearch}
        onSearchChange={setGlobalSearch}
        onSwitchAccount={async () => {
          await loadDeviceAccounts();
          setStage('switcher');
        }}
        onLogout={handleLogout}
        onJoinCallCode={() => setShowJoinCodeModal(true)}
      />

      <main className="flex-1 relative z-10">
        {activeTab === 'feed' && (
          <FeedView
            currentUser={currentUser}
            externalSearch={globalSearch}
            onExploreChannels={() => setActiveTab('channels')}
            onOpenUserProfile={(uid) => {
              setViewedProfileId(uid);
              setProfileInitialTab('posts');
              setActiveTab('profile');
            }}
          />
        )}

        {activeTab === 'devotionals' && (
          <DevotionalsView
            currentUser={currentUser}
            onOpenUserProfile={(uid) => {
              setViewedProfileId(uid);
              setActiveTab('profile');
            }}
          />
        )}

        {activeTab === 'channels' && (
          <ChannelsView
            currentUser={currentUser}
            onStartChannelCall={(channelId, channelName, callType) =>
              startCall({ callType, channelId, channelName })
            }
            onOpenUserProfile={(uid) => {
              setViewedProfileId(uid);
              setActiveTab('profile');
            }}
          />
        )}

        {activeTab === 'videos' && (
          <VideosView
            currentUser={currentUser}
            initialVideoId={initialVideoId}
            initialVideoToken={initialVideoToken}
            onOpenUserProfile={(uid) => {
              setViewedProfileId(uid);
              setActiveTab('profile');
            }}
          />
        )}

        {activeTab === 'study' && (
          <BibleAndEbooksView
            currentUser={currentUser}
            onOpenUserProfile={(uid) => {
              setViewedProfileId(uid);
              setActiveTab('profile');
            }}
          />
        )}

        {activeTab === 'messages' && (
          <MessagesAndFriendsView
            currentUser={currentUser}
            initialChatUserId={chatUserId}
            realtimeMessageEvent={realtimeDm}
            onOpenUserProfile={(uid) => {
              setViewedProfileId(uid);
              setActiveTab('profile');
            }}
            onStartDirectCall={(uid, callType) =>
              startCall({ callType, invitedUserIds: [uid] })
            }
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            profileUserId={viewedProfileId || currentUser.id}
            currentUser={currentUser}
            initialTab={profileInitialTab}
            onOpenThemes={() => setShowThemePicker(true)}
            onProfileUpdated={(u) => setCurrentUser(u)}
            onStartDirectCall={(uid, callType) =>
              startCall({ callType, invitedUserIds: [uid] })
            }
            onOpenDmWithUser={(uid) => {
              setChatUserId(uid);
              setActiveTab('messages');
            }}
            initialRecordingId={initialRecordingId}
            initialShareToken={initialShareToken}
          />
        )}

        {activeTab === 'admin' &&
          (currentUser.role === 'admin' || currentUser.role === 'moderator') && (
            <AdminView
              currentUser={currentUser}
              onOpenUserProfile={(uid) => {
                setViewedProfileId(uid);
                setActiveTab('profile');
              }}
            />
          )}
      </main>

      <AchievementToast
        trophy={trophyQueue[0] || null}
        onDismiss={() => setTrophyQueue((prev) => prev.slice(1))}
      />

      {/* Incoming Call Invite Banner */}
      {incomingCallInvite && !activeCall && (
        <div className="fixed bottom-6 right-6 z-50 cf-surface-elevated rounded-2xl p-4 w-80 shadow-2xl border border-blue-500/50 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-600/20 flex items-center justify-center text-blue-400">
              <PhoneIncoming className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-white">
                Chamada de {incomingCallInvite.hostName}
              </div>
              <div className="text-[11px] text-slate-400">
                {incomingCallInvite.channelName || 'Chamada privada'} ·{' '}
                {incomingCallInvite.callType === 'video' ? 'Vídeo' : 'Áudio'}
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => joinCallByCode(incomingCallInvite.roomCode)}
              className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
            >
              Aceitar
            </button>
            <button
              type="button"
              onClick={() => setIncomingCallInvite(null)}
              className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
            >
              Recusar
            </button>
          </div>
        </div>
      )}

      {/* Join Call By Code Modal */}
      {showJoinCodeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Entrar em chamada"
        >
          <div className="cf-surface-elevated rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                Entrar em chamada por código
              </h2>
              <button type="button" onClick={() => setShowJoinCodeModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                joinCallByCode(joinCodeInput);
              }}
              className="space-y-3"
            >
              <input
                type="text"
                required
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="ex: CALL-XXXXXX"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm font-mono uppercase text-white"
              />
              {joinCodeError && <p className="text-xs text-red-400">{joinCodeError}</p>}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowJoinCodeModal(false)}
                  className="px-4 py-2 rounded-xl text-xs text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 text-xs font-semibold text-white"
                >
                  Entrar na chamada
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Active WebRTC Call Overlay */}
      {activeCall && (
        <CallOverlay
          call={activeCall}
          currentUser={currentUser}
          wsRef={wsRef}
          incomingWsEvent={incomingWsEvent}
          onCloseCall={() => setActiveCall(null)}
          onRecordingSaved={() => {
            loadNotifications();
          }}
        />
      )}

      {showThemePicker && (
        <ThemePickerModal
          currentTheme={activeTheme}
          onClose={() => setShowThemePicker(false)}
          onThemeApplied={(theme, updatedUser) => {
            setCurrentUser(updatedUser);
            if (theme === 'scepter_sea') {
              setShowThemePicker(false);
              setShowScepterIntro(true);
            }
          }}
        />
      )}

      {showScepterIntro && <ScepterSeaIntro onComplete={() => setShowScepterIntro(false)} />}
    </div>
  );
}
