import { useEffect, useState } from 'react';
import {
  Calendar,
  Camera,
  Dices,
  LogOut as LeaveIcon,
  PhoneCall,
  Plus,
  Send,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
  Flag,
  Clock,
  Mail,
  Check,
} from 'lucide-react';
import { apiFetch, uploadImageFile } from '../services/api';
import type {
  ChannelInviteItem,
  ChannelItem,
  ChannelMember,
  PostItem,
  ScheduleEntry,
  User,
} from '../types';
import { ImageCropModal } from './ImageCropModal';
import { SafeImage } from './SafeImage';
import { ReportModal } from './ReportModal';

interface ChannelsViewProps {
  currentUser: User;
  onStartChannelCall: (channelId: string, channelName: string, callType: 'audio' | 'video') => void;
  onOpenUserProfile: (userId: string) => void;
}

export function ChannelsView({
  currentUser,
  onStartChannelCall,
  onOpenUserProfile,
}: ChannelsViewProps) {
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    channel: ChannelItem;
    members: ChannelMember[];
    schedule: ScheduleEntry[];
  } | null>(null);
  const [channelPosts, setChannelPosts] = useState<PostItem[]>([]);
  const [subTab, setSubTab] = useState<'feed' | 'calendar' | 'members'>('feed');

  // Filter tabs ("Meus canais" / "Descobrir")
  const [channelScope, setChannelScope] = useState<'mine' | 'discover'>('discover');

  // Create Channel Modal
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newAvatarUrl, setNewAvatarUrl] = useState('');
  const [newVisibility, setNewVisibility] = useState<'public' | 'private'>('public');
  const [newMeetingDay, setNewMeetingDay] = useState('Sábado');
  const [newMeetingTime, setNewMeetingTime] = useState('19:30');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Channel Post Composer
  const [postText, setPostText] = useState('');
  const [postTitle, setPostTitle] = useState('');
  const [postType, setPostType] = useState<'post' | 'devotional'>('devotional');

  // Banner Crop Modal
  const [showBannerCrop, setShowBannerCrop] = useState(false);

  // Roulette wheel animation & invites/schedule state
  const [spinning, setSpinning] = useState(false);
  const [wheelAngle, setWheelAngle] = useState(0);
  const [rouletteMsg, setRouletteMsg] = useState('');
  const [rouletteTime, setRouletteTime] = useState('19:00');
  const [manualDate, setManualDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [manualTime, setManualTime] = useState('19:00');
  const [manualLeaderId, setManualLeaderId] = useState('');
  const [manualTheme, setManualTheme] = useState('');
  const [invites, setInvites] = useState<ChannelInviteItem[]>([]);
  const [inviteQuery, setInviteQuery] = useState('');
  const [inviteStatusMsg, setInviteStatusMsg] = useState('');
  const [reportChannel, setReportChannel] = useState<{ id: string; label: string } | null>(null);
  const [confirmDeleteChannel, setConfirmDeleteChannel] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [deletingChannel, setDeletingChannel] = useState(false);
  const [deleteChannelError, setDeleteChannelError] = useState('');

  const loadChannels = async () => {
    const [res, invRes] = await Promise.all([
      apiFetch<{ channels: ChannelItem[] }>('/api/channels'),
      apiFetch<{ invites: ChannelInviteItem[] }>('/api/channels/invites/mine').catch(() => ({
        invites: [],
      })),
    ]);
    setChannels(res.channels);
    setInvites(invRes.invites);
    if (!selectedId && res.channels.length > 0) {
      setSelectedId(res.channels[0].id);
    }
  };

  const loadDetail = async (id: string) => {
    const [dRes, pRes] = await Promise.all([
      apiFetch<{ channel: ChannelItem; members: ChannelMember[]; schedule: ScheduleEntry[] }>(
        `/api/channels/${id}`
      ),
      apiFetch<{ posts: PostItem[] }>(`/api/posts?channelId=${id}`),
    ]);
    setDetail(dRes);
    setChannelPosts(pRes.posts);
    if (dRes.members.length > 0 && !manualLeaderId) {
      setManualLeaderId(dRes.members[0].id);
    }
  };

  useEffect(() => {
    loadChannels();
    apiFetch('/api/achievements/discover-channels', { method: 'POST' }).catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
    }
  }, [selectedId]);

  const handleUploadNewAvatar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const url = await uploadImageFile(file, file.name);
      setNewAvatarUrl(url);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const res = await apiFetch<{ id: string }>('/api/channels', {
      method: 'POST',
      body: JSON.stringify({
        name: newName,
        description: newDesc,
        avatarUrl: newAvatarUrl || undefined,
        visibility: newVisibility,
        meetingDay: newMeetingDay,
        meetingTime: newMeetingTime,
      }),
    });
    setNewName('');
    setNewDesc('');
    setNewAvatarUrl('');
    setNewVisibility('public');
    setNewMeetingDay('Sábado');
    setNewMeetingTime('19:30');
    setShowCreate(false);
    setChannelScope('mine');
    await loadChannels();
    setSelectedId(res.id);
  };

  const handleJoinOrLeave = async (ch: ChannelItem) => {
    await apiFetch(`/api/channels/${ch.id}/${ch.isMember ? 'leave' : 'join'}`, {
      method: 'POST',
    });
    await loadChannels();
    await loadDetail(ch.id);
  };

  const handleToggleRouletteParticipation = async (ch: ChannelItem) => {
    await apiFetch(`/api/channels/${ch.id}/roulette-opt`, {
      method: 'PUT',
      body: JSON.stringify({ participates: !ch.participatesInRoulette }),
    });
    await loadDetail(ch.id);
  };

  const handleSpinRoulette = async () => {
    if (!detail) return;
    setRouletteMsg('');
    setSpinning(true);
    setWheelAngle((prev) => prev + 1080 + Math.floor(Math.random() * 360));
    try {
      const res = await apiFetch<{ assignments: { weekStartDate: string; leaderDisplayName: string }[] }>(
        `/api/channels/${detail.channel.id}/roulette`,
        { method: 'POST', body: JSON.stringify({ scheduledTime: rouletteTime }) }
      );
      setTimeout(async () => {
        setSpinning(false);
        setRouletteMsg(
          `Roleta concluída! ${res.assignments.length} semana(s) sorteadas (${rouletteTime}) e notificadas aos líderes.`
        );
        await loadDetail(detail.channel.id);
      }, 900);
    } catch (err: any) {
      setSpinning(false);
      setRouletteMsg(err?.message || 'Não foi possível sortear novas semanas.');
    }
  };

  const handleManualSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !manualLeaderId) return;
    setRouletteMsg('');
    try {
      await apiFetch(`/api/channels/${detail.channel.id}/schedule`, {
        method: 'POST',
        body: JSON.stringify({
          date: manualDate,
          scheduledTime: manualTime,
          leaderUserId: manualLeaderId,
          theme: manualTheme,
        }),
      });
      setManualTheme('');
      setRouletteMsg(`Devocional agendado para ${manualDate} às ${manualTime}.`);
      await loadDetail(detail.channel.id);
    } catch (err: any) {
      setRouletteMsg(err?.message || 'Erro ao agendar devocional.');
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !inviteQuery.trim()) return;
    setInviteStatusMsg('');
    try {
      const res = await apiFetch<{ invitedUser: User }>(
        `/api/channels/${detail.channel.id}/invite`,
        {
          method: 'POST',
          body: JSON.stringify({ usernameOrCode: inviteQuery.trim() }),
        }
      );
      setInviteQuery('');
      setInviteStatusMsg(`Convite enviado para ${res.invitedUser.displayName}!`);
    } catch (err: any) {
      setInviteStatusMsg(err?.message || 'Não foi possível enviar convite.');
    }
  };

  const handleRespondInvite = async (inviteId: string, accept: boolean) => {
    await apiFetch(`/api/channels/invites/${inviteId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ accept }),
    });
    await loadChannels();
  };

  const handleDeleteSchedule = async (scheduleId: string) => {
    if (!detail) return;
    await apiFetch(`/api/channels/${detail.channel.id}/schedule/${scheduleId}`, {
      method: 'DELETE',
    });
    await loadDetail(detail.channel.id);
  };

  const handlePublishInChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !postText.trim()) return;
    await apiFetch('/api/posts', {
      method: 'POST',
      body: JSON.stringify({
        type: postType,
        title: postTitle,
        content: postText,
        channelId: detail.channel.id,
        visibility: 'channel',
        status: 'published',
      }),
    });
    setPostTitle('');
    setPostText('');
    await loadDetail(detail.channel.id);
  };

  const handleDeleteChannel = async () => {
    if (!confirmDeleteChannel) return;
    setDeleteChannelError('');
    setDeletingChannel(true);
    try {
      const targetId = confirmDeleteChannel.id;
      await apiFetch(`/api/channels/${targetId}`, { method: 'DELETE' });
      setConfirmDeleteChannel(null);
      const remaining = channels.filter((c) => c.id !== targetId);
      setChannels(remaining);
      setChannelPosts([]);
      if (remaining.length > 0) {
        setSelectedId(remaining[0].id);
      } else {
        setSelectedId(null);
        setDetail(null);
      }
      await loadChannels();
    } catch (err: any) {
      setDeleteChannelError(err?.message || 'Não foi possível apagar o canal.');
    } finally {
      setDeletingChannel(false);
    }
  };

  const isOwner = detail?.channel.creatorId === currentUser.id;
  const isAdmin =
    detail?.channel.myRole === 'admin' || detail?.channel.creatorId === currentUser.id;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 cf-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Canais devocionais</h1>
          <p className="text-sm text-slate-400">
            Comunidades que estudam a Bíblia juntas e organizam cada encontro.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#1b2b4b] hover:bg-[#233963] border border-slate-700/80 text-sm font-semibold text-white whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Criar canal</span>
        </button>
      </div>

      {/* Scope Switch: Meus canais vs Descobrir */}
      {(() => {
        const myChannelsCount = channels.filter((c) => c.isMember).length;
        return (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setChannelScope('mine')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                channelScope === 'mine'
                  ? 'bg-[#121626] text-white cf-gold-active'
                  : 'bg-[#0e111d] border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              Meus canais ({myChannelsCount})
            </button>
            <button
              type="button"
              onClick={() => setChannelScope('discover')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                channelScope === 'discover'
                  ? 'bg-[#121626] text-white cf-gold-active'
                  : 'bg-[#0e111d] border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              Descobrir
            </button>
          </div>
        );
      })()}

      {/* Pending Channel Invites */}
      {invites.length > 0 && (
        <div className="cf-surface rounded-2xl p-4 space-y-3 border border-blue-500/40">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
            <Mail className="w-4 h-4" />
            <span>Convites recebidos para canais ({invites.length})</span>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">{inv.channelName}</div>
                  <div className="text-xs text-slate-400 truncate">
                    Convite de {inv.inviterName}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleRespondInvite(inv.id, true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-xs font-semibold text-white"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Aceitar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespondInvite(inv.id, false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300"
                  >
                    Recusar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Horizontal Channel Strip */}
      {(() => {
        const visibleChannels =
          channelScope === 'mine' ? channels.filter((c) => c.isMember) : channels;
        if (visibleChannels.length === 0) {
          return (
            <div className="cf-surface rounded-2xl p-10 text-center space-y-2 border border-dashed border-slate-800">
              <Users className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300 font-medium">
                {channelScope === 'mine'
                  ? 'Você ainda não participa de nenhum canal.'
                  : 'Nenhum canal criado ainda.'}
              </p>
              <p className="text-xs text-slate-500">
                Clique em &ldquo;Criar canal&rdquo; para iniciar uma nova célula ou grupo devocional.
              </p>
            </div>
          );
        }
        return (
          <div className="flex items-stretch gap-4 overflow-x-auto pb-2">
            {visibleChannels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setSelectedId(ch.id)}
                className={`cf-surface rounded-2xl p-4 w-64 shrink-0 text-left transition-all border ${
                  selectedId === ch.id
                    ? 'cf-gold-active bg-[#14192a]'
                    : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl overflow-hidden shrink-0 border border-slate-700">
                    <SafeImage
                      src={ch.avatarUrl}
                      alt={ch.name}
                      fallbackLabel={ch.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-semibold text-sm text-white truncate">
                      {ch.name}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums truncate">
                      {ch.membersCount ?? 1} membros · {ch.meetingDay || 'Sábado'}{' '}
                      {ch.meetingTime || '19:30'}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        );
      })()}

      {/* Selected Channel Workspace */}
      {detail && (
        <div className="cf-surface rounded-2xl overflow-hidden">
          {/* Cropped Channel Banner */}
          <div className="relative h-52 sm:h-64 w-full overflow-hidden bg-slate-950">
            <SafeImage
              src={detail.channel.bannerUrl}
              alt={`Banner de ${detail.channel.name}`}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090e1c] via-black/40 to-transparent" />

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowBannerCrop(true)}
                className="absolute top-4 right-4 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-black/70 hover:bg-black/90 text-xs font-medium text-white border border-white/15 backdrop-blur-md"
              >
                <Camera className="w-3.5 h-3.5 text-blue-400" />
                <span>Ajustar banner do canal</span>
              </button>
            )}

            <div className="absolute bottom-5 left-6 right-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex items-end gap-4">
                <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-slate-800 shrink-0 shadow-lg">
                  <SafeImage
                    src={detail.channel.avatarUrl}
                    alt={detail.channel.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    {detail.channel.name}
                  </h2>
                  <p className="text-xs text-slate-300 line-clamp-2 max-w-xl">
                    {detail.channel.description}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {detail.channel.isMember && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        onStartChannelCall(detail.channel.id, detail.channel.name, 'audio')
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white"
                    >
                      <PhoneCall className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Chamada Áudio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onStartChannelCall(detail.channel.id, detail.channel.name, 'video')
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                    >
                      <Video className="w-3.5 h-3.5" />
                      <span>Chamada Vídeo</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => handleJoinOrLeave(detail.channel)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    detail.channel.isMember
                      ? 'bg-slate-900/90 border-slate-700 text-slate-300 hover:text-red-300'
                      : 'bg-blue-600 border-blue-500 text-white'
                  }`}
                >
                  {detail.channel.isMember ? (
                    <>
                      <LeaveIcon className="w-3.5 h-3.5" />
                      <span>Sair do canal</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Entrar no canal</span>
                    </>
                  )}
                </button>

                {isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteChannelError('');
                      setConfirmDeleteChannel({
                        id: detail.channel.id,
                        name: detail.channel.name,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-950/80 hover:bg-red-900 border border-red-700/70 text-xs font-semibold text-red-200 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Apagar canal</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setReportChannel({ id: detail.channel.id, label: detail.channel.name })
                  }
                  aria-label="Denunciar canal"
                  className="p-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-400 hover:text-amber-300"
                >
                  <Flag className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Sub-Tabs */}
          <div className="px-6 pt-4 border-b border-slate-800/80 flex items-center gap-6 text-xs font-semibold">
            {[
              { id: 'feed', label: 'Publicações & Devocionais' },
              { id: 'calendar', label: 'Calendário & Roleta' },
              { id: 'members', label: `Membros (${detail.members.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as any)}
                className={`pb-3 border-b-2 transition-colors whitespace-nowrap ${
                  subTab === t.id
                    ? 'border-blue-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-6">
            {subTab === 'feed' && (
              <div className="space-y-6">
                {detail.channel.isMember && (
                  <form
                    onSubmit={handlePublishInChannel}
                    className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <input
                        type="text"
                        value={postTitle}
                        onChange={(e) => setPostTitle(e.target.value)}
                        placeholder="Título da mensagem ou devocional no canal..."
                        className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                      />
                      <select
                        value={postType}
                        onChange={(e) => setPostType(e.target.value as any)}
                        className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                      >
                        <option value="devotional">Devocional</option>
                        <option value="post">Publicação</option>
                      </select>
                    </div>
                    <div className="flex gap-2">
                      <textarea
                        rows={2}
                        value={postText}
                        onChange={(e) => setPostText(e.target.value)}
                        placeholder="Compartilhe com os irmãos deste canal..."
                        className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="submit"
                        aria-label="Publicar no canal"
                        className="px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                )}

                {channelPosts.length === 0 ? (
                  <p className="text-sm text-slate-400 py-6 text-center">
                    Ainda não há publicações neste canal.
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-4">
                    {channelPosts.map((p) => (
                      <div
                        key={p.id}
                        className="p-4 rounded-xl bg-slate-900/50 border border-slate-800 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <button
                            type="button"
                            onClick={() => onOpenUserProfile(p.authorId)}
                            className="font-semibold text-white hover:underline"
                          >
                            {p.authorDisplayName}
                          </button>
                          <span>{p.type === 'devotional' ? 'Devocional' : 'Publicação'}</span>
                        </div>
                        {p.title && (
                          <h3 className="font-display font-bold text-base text-white">{p.title}</h3>
                        )}
                        <p className="text-sm text-slate-300 whitespace-pre-line">{p.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {subTab === 'calendar' && (
              <div className="grid lg:grid-cols-12 gap-8 items-start">
                {/* Roulette Wheel & Controls */}
                <div className="lg:col-span-5 p-6 rounded-2xl bg-slate-900/60 border border-slate-800 space-y-5 text-center">
                  <div className="space-y-1">
                    <h3 className="font-display text-lg font-bold text-white">
                      Roleta de Devocionais Semanais
                    </h3>
                    <p className="text-xs text-slate-400">
                      Sorteia os participantes ativos sem duplicar datas já agendadas.
                    </p>
                  </div>

                  {/* Animated CSS Conic Wheel */}
                  <div className="relative w-48 h-48 mx-auto">
                    <div
                      className="w-full h-full rounded-full border-4 border-slate-700 shadow-2xl transition-transform duration-1000 ease-out flex items-center justify-center"
                      style={{
                        transform: `rotate(${wheelAngle}deg)`,
                        background:
                          'conic-gradient(#1d4ed8 0deg 90deg, #0f172a 90deg 180deg, #b45309 180deg 270deg, #1e3a8a 270deg 360deg)',
                      }}
                    >
                      <div className="w-16 h-16 rounded-full bg-[#05070d] border border-slate-600 flex items-center justify-center">
                        <Dices className="w-6 h-6 text-amber-300" />
                      </div>
                    </div>
                  </div>

                  {detail.channel.isMember && (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(detail.channel.participatesInRoulette)}
                        onChange={() => handleToggleRouletteParticipation(detail.channel)}
                        className="rounded accent-blue-600"
                      />
                      <span>Participar dos sorteios semanais</span>
                    </label>
                  )}

                  {isAdmin && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-center gap-2 text-xs text-slate-300">
                        <Clock className="w-3.5 h-3.5 text-blue-400" />
                        <label htmlFor="roulette-time">Horário padrão:</label>
                        <input
                          id="roulette-time"
                          type="time"
                          value={rouletteTime}
                          onChange={(e) => setRouletteTime(e.target.value)}
                          className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-white"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={spinning}
                        onClick={handleSpinRoulette}
                        className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        <Dices className="w-4 h-4" />
                        <span>{spinning ? 'Sorteando...' : 'Girar Roleta (próximas semanas)'}</span>
                      </button>
                    </div>
                  )}

                  {rouletteMsg && (
                    <p className="text-xs text-blue-300 bg-blue-950/40 p-2.5 rounded-lg">
                      {rouletteMsg}
                    </p>
                  )}
                </div>

                {/* Weekly Schedule Table & Manual Assignment */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-blue-400" />
                      <span>Escala Semanal de Liderança</span>
                    </h3>
                  </div>

                  {isAdmin && detail.members.length > 0 && (
                    <form
                      onSubmit={handleManualSchedule}
                      className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 grid sm:grid-cols-2 gap-3"
                    >
                      <input
                        type="date"
                        required
                        value={manualDate}
                        onChange={(e) => setManualDate(e.target.value)}
                        aria-label="Data do devocional"
                        className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                      />
                      <input
                        type="time"
                        required
                        value={manualTime}
                        onChange={(e) => setManualTime(e.target.value)}
                        aria-label="Horário do devocional"
                        className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                      />
                      <select
                        value={manualLeaderId}
                        onChange={(e) => setManualLeaderId(e.target.value)}
                        aria-label="Líder do devocional"
                        className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                      >
                        {detail.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.displayName} (@{m.username})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={manualTheme}
                        onChange={(e) => setManualTheme(e.target.value)}
                        placeholder="Tema do devocional (opcional)"
                        className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="sm:col-span-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                      >
                        Definir líder e horário manualmente
                      </button>
                    </form>
                  )}

                  {detail.schedule.length === 0 ? (
                    <p className="text-sm text-slate-400 py-8 text-center border border-slate-800 rounded-xl">
                      Nenhuma semana sorteada ainda.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {detail.schedule.map((entry) => (
                        <div
                          key={entry.id}
                          className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 border border-slate-700">
                              <SafeImage
                                src={entry.leaderAvatarUrl}
                                alt={entry.leaderName}
                                fallbackLabel={entry.leaderName}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {entry.leaderName}
                              </div>
                              <div className="text-xs text-slate-400 tabular-nums">
                                {entry.weekStartDate} às {entry.scheduledTime || '19:00'} · {entry.theme}
                              </div>
                            </div>
                          </div>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSchedule(entry.id)}
                              aria-label={`Remover escala de ${entry.weekStartDate}`}
                              className="p-2 text-slate-400 hover:text-red-300"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {subTab === 'members' && (
              <div className="space-y-5">
                {detail.channel.isMember && (
                  <form
                    onSubmit={handleSendInvite}
                    className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
                  >
                    <input
                      type="text"
                      value={inviteQuery}
                      onChange={(e) => setInviteQuery(e.target.value)}
                      placeholder="Convidar por @usuario ou código CF-XXXXXX..."
                      className="flex-1 px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white shrink-0"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Enviar convite</span>
                    </button>
                    {inviteStatusMsg && (
                      <span className="text-xs text-blue-300">{inviteStatusMsg}</span>
                    )}
                  </form>
                )}

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {detail.members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onOpenUserProfile(m.id)}
                      className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-blue-500/50 flex items-center gap-3 text-left transition-colors"
                    >
                      <div className="w-11 h-11 rounded-full overflow-hidden shrink-0">
                        <SafeImage
                          src={m.avatarUrl}
                          alt={m.displayName}
                          fallbackLabel={m.displayName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{m.displayName}</div>
                        <div className="text-xs text-slate-400 truncate">
                          @{m.username} · {m.role === 'admin' ? 'Administrador' : 'Membro'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Channel Modal (matching Novo canal devocional preview) */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Novo canal devocional"
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-md p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Novo canal devocional</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Fechar criação de canal"
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateChannel} className="space-y-4">
              {/* Foto do canal */}
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full overflow-hidden bg-indigo-500/80 border border-indigo-300/30 flex items-center justify-center shrink-0 text-white font-bold text-lg">
                  {newAvatarUrl ? (
                    <SafeImage
                      src={newAvatarUrl}
                      alt="Foto do canal"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>✝</span>
                  )}
                </div>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-slate-300" />
                  <span>{uploadingAvatar ? 'Enviando...' : 'Foto do canal'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadNewAvatar}
                    className="sr-only"
                  />
                </label>
              </div>

              <div>
                <label htmlFor="ch-name" className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Nome do canal
                </label>
                <input
                  id="ch-name"
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex.: Célula Getsêmani"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0d101b] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70"
                />
              </div>

              <div>
                <label htmlFor="ch-desc" className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Descrição
                </label>
                <textarea
                  id="ch-desc"
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Qual é o propósito deste canal?"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0d101b] border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70"
                />
              </div>

              <div>
                <label htmlFor="ch-admin" className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Administrador
                </label>
                <input
                  id="ch-admin"
                  type="text"
                  readOnly
                  value={currentUser.displayName}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#101320] border border-slate-800/80 text-sm text-slate-200 cursor-default"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Tipo de canal
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setNewVisibility('public')}
                    className={`py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                      newVisibility === 'public'
                        ? 'bg-[#121626] text-white cf-gold-active'
                        : 'bg-[#101320] border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    Público
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewVisibility('private')}
                    className={`py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                      newVisibility === 'private'
                        ? 'bg-[#121626] text-white cf-gold-active'
                        : 'bg-[#101320] border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    Privado
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ch-day" className="block text-xs font-semibold text-slate-200 mb-1.5">
                    Dia do encontro
                  </label>
                  <select
                    id="ch-day"
                    value={newMeetingDay}
                    onChange={(e) => setNewMeetingDay(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#0d101b] border border-slate-800 text-xs text-white"
                  >
                    {[
                      'Domingo',
                      'Segunda-feira',
                      'Terça-feira',
                      'Quarta-feira',
                      'Quinta-feira',
                      'Sexta-feira',
                      'Sábado',
                    ].map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ch-time" className="block text-xs font-semibold text-slate-200 mb-1.5">
                    Horário
                  </label>
                  <input
                    id="ch-time"
                    type="time"
                    value={newMeetingTime}
                    onChange={(e) => setNewMeetingTime(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#0d101b] border border-slate-800 text-xs text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-[#1d3461] hover:bg-[#24427a] text-xs font-semibold text-white transition-colors"
              >
                Criar canal
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Channel Banner Crop Modal */}
      {showBannerCrop && detail && (
        <ImageCropModal
          title="Recortar banner do canal"
          aspect="banner"
          initialImageUrl={detail.channel.bannerUrl}
          onClose={() => setShowBannerCrop(false)}
          onSaveBlob={async (blob) => {
            const url = await uploadImageFile(blob, 'channel-banner.png');
            await apiFetch(`/api/channels/${detail.channel.id}`, {
              method: 'PUT',
              body: JSON.stringify({ bannerUrl: url }),
            });
            await loadDetail(detail.channel.id);
          }}
        />
      )}

      {reportChannel && (
        <ReportModal
          targetType="channel"
          targetId={reportChannel.id}
          targetLabel={reportChannel.label}
          onClose={() => setReportChannel(null)}
        />
      )}

      {confirmDeleteChannel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão do canal"
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-md p-6 space-y-4 border border-red-800/50">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-red-400" />
                <span>Apagar canal</span>
              </h2>
              <button
                type="button"
                disabled={deletingChannel}
                onClick={() => setConfirmDeleteChannel(null)}
                aria-label="Fechar confirmação de exclusão"
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">
              Tem certeza que deseja apagar permanentemente o canal{' '}
              <span className="font-semibold text-white">&ldquo;{confirmDeleteChannel.name}&rdquo;</span>?
              Todos os membros, escalas da roleta e publicações exclusivas deste canal serão
              removidos.
            </p>

            {deleteChannelError && (
              <p className="text-xs text-red-400 bg-red-950/40 border border-red-800/50 rounded-xl p-2.5">
                {deleteChannelError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingChannel}
                onClick={() => setConfirmDeleteChannel(null)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingChannel}
                onClick={handleDeleteChannel}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white disabled:opacity-50"
              >
                {deletingChannel ? 'Apagando...' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
