import { useEffect, useState } from 'react';
import {
  Award,
  Camera,
  Check,
  Copy,
  Edit3,
  MessageSquare,
  Palette,
  PhoneCall,
  UserCheck,
  UserMinus,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, uploadImageFile } from '../services/api';
import type {
  AchievementItem,
  ChannelItem,
  EbookItem,
  PostItem,
  User,
  VideoItem,
} from '../types';
import { ImageCropModal } from './ImageCropModal';
import { RecordingsTab } from './RecordingsTab';
import { SafeImage } from './SafeImage';

interface ProfileViewProps {
  profileUserId: string;
  currentUser: User;
  onProfileUpdated: (user: User) => void;
  onStartDirectCall: (targetUserId: string, callType: 'audio' | 'video') => void;
  onOpenDmWithUser: (targetUserId: string) => void;
  initialRecordingId?: string | null;
  initialShareToken?: string | null;
  initialTab?: ProfileTab;
  onOpenThemes?: () => void;
}

type ProfileTab =
  | 'posts'
  | 'devotionals'
  | 'testimonies'
  | 'videos'
  | 'ebooks'
  | 'channels'
  | 'about'
  | 'recordings';

export function ProfileView({
  profileUserId,
  currentUser,
  onProfileUpdated,
  onStartDirectCall,
  onOpenDmWithUser,
  initialRecordingId,
  initialShareToken,
  initialTab,
  onOpenThemes,
}: ProfileViewProps) {
  const [profile, setProfile] = useState<User | null>(null);
  const [stats, setStats] = useState({ followersCount: 0, followingCount: 0, friendsCount: 0 });
  const [isFollowing, setIsFollowing] = useState(false);
  const [friendshipStatus, setFriendshipStatus] = useState<
    'none' | 'friends' | 'outgoing_pending' | 'incoming_pending'
  >('none');
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [ebooks, setEbooks] = useState<EbookItem[]>([]);
  const [activeTab, setActiveTab] = useState<ProfileTab>(
    initialRecordingId ? 'recordings' : initialTab || 'posts'
  );

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Cropper & Edit Profile modals
  const [cropMode, setCropMode] = useState<'avatar' | 'banner' | null>(null);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editDisplay, setEditDisplay] = useState('');
  const [editNick, setEditNick] = useState('');
  const [editBio, setEditBio] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const isMe = profileUserId === currentUser.id;

  const loadAll = async () => {
    const [uRes, pRes, vRes, eRes] = await Promise.all([
      apiFetch<{
        user: User;
        stats: { followersCount: number; followingCount: number; friendsCount: number };
        isFollowing: boolean;
        friendshipStatus: 'none' | 'friends' | 'outgoing_pending' | 'incoming_pending';
        achievements: AchievementItem[];
        channels: ChannelItem[];
      }>(`/api/users/${profileUserId}`),
      apiFetch<{ posts: PostItem[] }>(`/api/posts?authorId=${profileUserId}`),
      apiFetch<{ videos: VideoItem[] }>(`/api/videos?ownerId=${profileUserId}`),
      apiFetch<{ ebooks: EbookItem[] }>(`/api/ebooks?authorId=${profileUserId}`),
    ]);
    setProfile(uRes.user);
    setStats(uRes.stats);
    setIsFollowing(uRes.isFollowing);
    setFriendshipStatus(uRes.friendshipStatus);
    setAchievements(uRes.achievements);
    setChannels(uRes.channels);
    setPosts(pRes.posts);
    setVideos(vRes.videos);
    setEbooks(eRes.ebooks);
    setEditDisplay(uRes.user.displayName);
    setEditNick(uRes.user.username);
    setEditBio(uRes.user.bio);
  };

  useEffect(() => {
    loadAll();
  }, [profileUserId]);

  const handleToggleFollow = async () => {
    await apiFetch(`/api/users/${profileUserId}/follow`, {
      method: isFollowing ? 'DELETE' : 'POST',
    });
    await loadAll();
  };

  const handleFriendAction = async () => {
    if (friendshipStatus === 'none') {
      await apiFetch('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ targetUserId: profileUserId }),
      });
    } else if (friendshipStatus === 'incoming_pending') {
      await apiFetch('/api/friends/respond', {
        method: 'POST',
        body: JSON.stringify({ requesterId: profileUserId, accept: true }),
      });
    } else if (friendshipStatus === 'friends') {
      await apiFetch(`/api/friends/${profileUserId}`, { method: 'DELETE' });
    }
    await loadAll();
  };

  const handleSaveProfileText = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ user: User }>('/api/users/me', {
      method: 'PUT',
      body: JSON.stringify({ displayName: editDisplay, username: editNick, bio: editBio }),
    });
    onProfileUpdated(res.user);
    setShowEditProfile(false);
    await loadAll();
  };

  if (!profile) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="h-64 rounded-2xl bg-slate-900/60 animate-pulse" />
      </div>
    );
  }

  const tabs: { id: ProfileTab; label: string }[] = [
    { id: 'posts', label: 'Publicações' },
    { id: 'devotionals', label: 'Devocionais' },
    { id: 'testimonies', label: 'Testemunhos' },
    { id: 'videos', label: 'Vídeos' },
    { id: 'ebooks', label: 'E-books' },
    { id: 'channels', label: 'Canais' },
    { id: 'about', label: 'SOBRE' },
    { id: 'recordings', label: 'GRAVADOS' },
  ];

  const filteredPosts = posts.filter((p) => {
    if (activeTab === 'devotionals') return p.type === 'devotional';
    if (activeTab === 'testimonies') return p.type === 'testimony';
    return true;
  });

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6 cf-fade-in">
      <div className="cf-surface rounded-2xl overflow-hidden">
        {/* Profile Banner */}
        <div className="relative h-48 sm:h-64 w-full bg-slate-950 overflow-hidden">
          <SafeImage
            src={profile.bannerUrl}
            alt={`Banner de ${profile.displayName}`}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090e1c] via-black/35 to-transparent" />
          {isMe && (
            <button
              type="button"
              onClick={() => setCropMode('banner')}
              className="absolute top-4 right-4 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-black/70 hover:bg-black/90 text-xs font-medium text-white border border-white/15 backdrop-blur-md"
            >
              <Camera className="w-3.5 h-3.5 text-blue-400" />
              <span>Alterar banner</span>
            </button>
          )}
        </div>

        {/* Profile Header Info */}
        <div className="px-6 pb-6 -mt-14 relative z-10 space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <div className="relative w-28 h-28 rounded-full overflow-hidden border-4 border-[#0b1120] bg-slate-900 shrink-0 shadow-xl">
                <SafeImage
                  src={profile.avatarUrl}
                  alt={profile.displayName}
                  fallbackLabel={profile.displayName}
                  className="w-full h-full object-cover"
                />
                {isMe && (
                  <button
                    type="button"
                    onClick={() => setCropMode('avatar')}
                    aria-label="Editar foto de perfil"
                    className="absolute inset-x-0 bottom-0 py-1.5 bg-black/75 hover:bg-black/90 text-[11px] font-medium text-white flex items-center justify-center gap-1"
                  >
                    <Camera className="w-3 h-3" />
                    <span>Foto</span>
                  </button>
                )}
              </div>

              <div className="space-y-1 pb-1">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  {profile.displayName}
                </h1>
                <div className="text-xs sm:text-sm text-slate-400 flex flex-wrap items-center gap-2">
                  <span>@{profile.username}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-slate-200 font-medium">
                    {stats.followersCount} seguidores
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums text-slate-200 font-medium">
                    {stats.friendsCount} amigos
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isMe ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(profile.inviteCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2500);
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-amber-300"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>Convite: {profile.inviteCode}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEditProfile(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Editar perfil</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleToggleFollow}
                    className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      isFollowing
                        ? 'bg-slate-900 border-slate-700 text-slate-200'
                        : 'bg-blue-600 border-blue-500 text-white'
                    }`}
                  >
                    {isFollowing ? 'Seguindo' : 'Seguir'}
                  </button>

                  <button
                    type="button"
                    onClick={handleFriendAction}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white"
                  >
                    {friendshipStatus === 'friends' ? (
                      <>
                        <UserMinus className="w-3.5 h-3.5 text-slate-400" />
                        <span>Amigos</span>
                      </>
                    ) : friendshipStatus === 'outgoing_pending' ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5 text-amber-300" />
                        <span>Solicitado</span>
                      </>
                    ) : friendshipStatus === 'incoming_pending' ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Aceitar amizade</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5 text-blue-400" />
                        <span>Adicionar amigo</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenDmWithUser(profile.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
                    <span>Mensagem</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onStartDirectCall(profile.id, 'audio')}
                    aria-label="Chamada de áudio"
                    className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-400"
                  >
                    <PhoneCall className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartDirectCall(profile.id, 'video')}
                    aria-label="Chamada de vídeo"
                    className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-blue-400"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {profile.bio && <p className="text-sm text-slate-300 max-w-2xl">{profile.bio}</p>}

          {/* Profile Navigation Tabs */}
          <div className="flex items-center gap-4 overflow-x-auto border-t border-slate-800 pt-4 text-xs font-semibold">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`pb-2 border-b-2 whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === t.id
                    ? 'border-blue-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tab Content */}
      <div className="cf-surface rounded-2xl p-6">
        {(activeTab === 'posts' || activeTab === 'devotionals' || activeTab === 'testimonies') && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredPosts.length === 0 ? (
              <p className="text-sm text-slate-400 col-span-full py-8 text-center">
                Nenhuma publicação nesta categoria.
              </p>
            ) : (
              filteredPosts.map((p) => (
                <div
                  key={p.id}
                  className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2"
                >
                  <div className="text-xs text-amber-300 font-medium">{p.verseRef || p.type}</div>
                  <h3 className="font-display font-bold text-base text-white">
                    {p.title || p.content.slice(0, 48)}
                  </h3>
                  <p className="text-xs text-slate-300 line-clamp-4 whitespace-pre-line">
                    {p.content}
                  </p>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'videos' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {videos.length === 0 ? (
              <p className="text-sm text-slate-400 col-span-full py-8 text-center">
                Nenhum vídeo publicado ainda.
              </p>
            ) : (
              videos.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl overflow-hidden bg-slate-900/60 border border-slate-800"
                >
                  <div className="aspect-video bg-black">
                    <SafeImage
                      src={v.thumbnailUrl}
                      alt={v.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3.5 space-y-1">
                    <div className="font-semibold text-sm text-white truncate">{v.title}</div>
                    <div className="text-xs text-slate-400">
                      {v.category} · {v.visibility}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'ebooks' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {ebooks.length === 0 ? (
              <p className="text-sm text-slate-400 col-span-full py-8 text-center">
                Nenhum e-book publicado ainda.
              </p>
            ) : (
              ebooks.map((eb) => (
                <div
                  key={eb.id}
                  className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex gap-4"
                >
                  <SafeImage
                    src={eb.coverUrl}
                    alt={eb.title}
                    className="w-20 h-28 rounded-lg object-cover shrink-0"
                  />
                  <div className="space-y-1 min-w-0">
                    <h3 className="font-display font-bold text-sm text-white line-clamp-2">
                      {eb.title}
                    </h3>
                    <p className="text-xs text-slate-400 line-clamp-2">{eb.subtitle}</p>
                    <p className="text-[11px] text-amber-300">
                      {eb.pages?.length ? `${eb.pages.length} páginas` : `${eb.chapters.length} capítulos`}
                    </p>
                    {isMe && (
                      <p className="text-[11px] text-slate-400">
                        {eb.visibility === 'public'
                          ? 'Público'
                          : eb.visibility === 'private'
                            ? 'Privado'
                            : 'Rascunho'}
                      </p>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'channels' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {channels.length === 0 ? (
              <p className="text-sm text-slate-400 col-span-full py-8 text-center">
                Ainda não participa de nenhum canal.
              </p>
            ) : (
              channels.map((ch) => (
                <div
                  key={ch.id}
                  className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center gap-3"
                >
                  <SafeImage
                    src={ch.avatarUrl}
                    alt={ch.name}
                    className="w-12 h-12 rounded-xl object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-white truncate">{ch.name}</div>
                    <div className="text-xs text-slate-400 truncate">{ch.description}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'about' && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h2 className="font-display text-lg font-bold text-white">Sobre {profile.displayName}</h2>
              <p className="text-sm text-slate-300">
                {profile.bio || 'Sem biografia cadastrada.'}
              </p>
              <div className="text-xs text-slate-400">
                Código de convite: <span className="font-mono text-amber-300">{profile.inviteCode}</span>
              </div>
            </div>

            <div className="space-y-4 pt-4 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-300" />
                  <span>Conquistas ({achievements.filter((a) => a.unlocked).length}/10)</span>
                </h3>
                {isMe && onOpenThemes && (
                  <button
                    type="button"
                    onClick={onOpenThemes}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-semibold text-amber-200 transition-colors"
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>Temas das Conquistas</span>
                  </button>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-3" data-testid="achievements-grid">
                {achievements.map((a) => {
                  const pct = Math.min(100, Math.round((a.progress / Math.max(1, a.target)) * 100));
                  return (
                    <div
                      key={a.type}
                      className={`p-4 rounded-xl border space-y-2 transition-colors ${
                        a.unlocked
                          ? 'bg-gradient-to-br from-amber-950/35 via-slate-900/80 to-blue-950/30 border-amber-500/45'
                          : 'bg-slate-900/50 border-slate-800/80 opacity-80'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-400">
                              #{String(a.number).padStart(2, '0')}
                            </span>
                            <span
                              className={`text-sm font-semibold truncate ${
                                a.unlocked ? 'text-amber-300' : 'text-slate-200'
                              }`}
                            >
                              {a.title}
                            </span>
                          </div>
                          <p className="text-xs text-slate-300">{a.description}</p>
                        </div>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                            a.unlocked
                              ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {a.unlocked ? 'Desbloqueada' : 'Bloqueada'}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                          <span>Progresso</span>
                          <span>
                            {a.progress}/{a.target}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              a.unlocked ? 'bg-amber-400' : 'bg-blue-500/70'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      {a.channelName && (
                        <div className="text-[11px] text-blue-300 font-medium">
                          Canal: {a.channelName}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'recordings' && (
          <RecordingsTab
            profileUserId={profile.id}
            currentUser={currentUser}
            initialRecordingId={initialRecordingId}
            initialShareToken={initialShareToken}
          />
        )}
      </div>

      {/* Image Crop Modal for Avatar / Banner */}
      {cropMode && (
        <ImageCropModal
          title={cropMode === 'avatar' ? 'Ajustar foto de perfil' : 'Ajustar banner do perfil'}
          aspect={cropMode === 'avatar' ? 'square' : 'banner'}
          initialImageUrl={cropMode === 'avatar' ? profile.avatarUrl : profile.bannerUrl}
          onClose={() => setCropMode(null)}
          onSaveBlob={async (blob) => {
            const url = await uploadImageFile(blob, `${cropMode}.png`);
            const res = await apiFetch<{ user: User }>('/api/users/me', {
              method: 'PUT',
              body: JSON.stringify(cropMode === 'avatar' ? { avatarUrl: url } : { bannerUrl: url }),
            });
            onProfileUpdated(res.user);
            await loadAll();
          }}
        />
      )}

      {/* Edit Profile Info Modal */}
      {showEditProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Editar perfil"
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Editar Perfil</h2>
              <button type="button" onClick={() => setShowEditProfile(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveProfileText} className="space-y-4">
              <div>
                <label htmlFor="ed-name" className="block text-xs text-slate-300 mb-1">
                  Nome de exibição
                </label>
                <input
                  id="ed-name"
                  type="text"
                  required
                  value={editDisplay}
                  onChange={(e) => setEditDisplay(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="ed-nick" className="block text-xs text-slate-300 mb-1">
                  Nick (@usuario)
                </label>
                <input
                  id="ed-nick"
                  type="text"
                  required
                  value={editNick}
                  onChange={(e) => setEditNick(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="ed-bio" className="block text-xs text-slate-300 mb-1">
                  Biografia
                </label>
                <textarea
                  id="ed-bio"
                  rows={3}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditProfile(false)}
                  className="px-4 py-2 rounded-xl text-xs text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 text-xs font-semibold text-white"
                >
                  Salvar alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
