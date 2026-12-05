import { useEffect, useState } from 'react';
import {
  Ban,
  BookOpen,
  CheckCircle2,
  Film,
  Flag,
  LayoutDashboard,
  Radio,
  Shield,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../services/api';
import type { ChannelItem, PostItem, ReportItem, User, UserRole, VideoItem } from '../types';
import { SafeImage } from './SafeImage';

interface AdminViewProps {
  currentUser: User;
  onOpenUserProfile: (userId: string) => void;
}

type AdminTab = 'overview' | 'users' | 'posts' | 'videos' | 'channels' | 'reports';

interface AdminOverviewData {
  counts: {
    users: number;
    posts: number;
    devotionals: number;
    testimonies: number;
    videos: number;
    pendingVideos: number;
    channels: number;
    ebooks: number;
    openReports: number;
  };
  auditLogs: {
    id: string;
    adminName: string;
    adminUsername: string;
    action: string;
    targetType: string;
    targetId: string;
    details: string;
    createdAt: string;
  }[];
}

interface AdminUserRow extends User {
  postsCount: number;
  videosCount: number;
}

export function AdminView({ currentUser, onOpenUserProfile }: AdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [channels, setChannels] = useState<ChannelItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, us, ps, vs, ch, rp] = await Promise.all([
        apiFetch<AdminOverviewData>('/api/admin/overview'),
        apiFetch<{ users: AdminUserRow[] }>('/api/admin/users'),
        apiFetch<{ posts: PostItem[] }>('/api/admin/posts'),
        apiFetch<{ videos: VideoItem[] }>('/api/admin/videos'),
        apiFetch<{ channels: ChannelItem[] }>('/api/admin/channels'),
        apiFetch<{ reports: ReportItem[] }>('/api/admin/reports'),
      ]);
      setOverview(ov);
      setUsers(us.users);
      setPosts(ps.posts);
      setVideos(vs.videos);
      setChannels(ch.channels);
      setReports(rp.reports);
    } catch (err: any) {
      setError(err?.message || 'Não foi possível carregar os dados administrativos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const flash = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const handleChangeRole = async (userId: string, role: UserRole) => {
    setError('');
    try {
      await apiFetch(`/api/admin/users/${userId}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      flash('Cargo atualizado com sucesso.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Erro ao alterar cargo.');
    }
  };

  const handleToggleBan = async (userId: string, banned: boolean) => {
    setError('');
    try {
      await apiFetch(`/api/admin/users/${userId}/ban`, {
        method: 'PUT',
        body: JSON.stringify({ banned }),
      });
      flash(banned ? 'Usuário suspenso.' : 'Suspensão removida.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Erro ao atualizar status do usuário.');
    }
  };

  const handleDeletePost = async (id: string) => {
    await apiFetch(`/api/admin/posts/${id}`, { method: 'DELETE' });
    flash('Publicação removida pela moderação.');
    await loadAll();
  };

  const handleReviewVideo = async (id: string, status: 'approved' | 'rejected') => {
    await apiFetch(`/api/admin/videos/${id}/review`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    flash(status === 'approved' ? 'Vídeo aprovado.' : 'Vídeo reprovado.');
    await loadAll();
  };

  const handleDeleteVideo = async (id: string) => {
    await apiFetch(`/api/admin/videos/${id}`, { method: 'DELETE' });
    flash('Vídeo removido pela moderação.');
    await loadAll();
  };

  const handleDeleteChannel = async (id: string) => {
    await apiFetch(`/api/admin/channels/${id}`, { method: 'DELETE' });
    flash('Canal removido pela moderação.');
    await loadAll();
  };

  const handleResolveReport = async (
    reportId: string,
    status: 'resolved' | 'dismissed',
    deleteTarget = false
  ) => {
    await apiFetch(`/api/admin/reports/${reportId}`, {
      method: 'PUT',
      body: JSON.stringify({ status, deleteTarget }),
    });
    flash(deleteTarget ? 'Denúncia resolvida e item removido.' : 'Denúncia atualizada.');
    await loadAll();
  };

  const tabItems: { id: AdminTab; label: string; icon: any; badge?: number }[] = [
    { id: 'overview', label: 'Visão Geral', icon: LayoutDashboard },
    { id: 'users', label: `Usuários (${users.length})`, icon: Users },
    { id: 'posts', label: `Publicações (${posts.length})`, icon: BookOpen },
    {
      id: 'videos',
      label: `Vídeos (${videos.length})`,
      icon: Film,
      badge: overview?.counts.pendingVideos || 0,
    },
    { id: 'channels', label: `Canais (${channels.length})`, icon: Radio },
    {
      id: 'reports',
      label: `Denúncias (${reports.length})`,
      icon: Flag,
      badge: overview?.counts.openReports || 0,
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6 cf-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium tracking-wider text-amber-300 uppercase flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5" />
            <span>Administração & Moderação ({currentUser.role === 'admin' ? 'Administrador' : 'Moderador'})</span>
          </p>
          <h1 className="font-display text-3xl font-bold text-white">Painel Administrativo</h1>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-950/60 border border-emerald-700/60 text-xs text-emerald-200">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-red-950/60 border border-red-700/60 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabItems.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                active
                  ? 'bg-blue-600 border-blue-500 text-white'
                  : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {Boolean(t.badge) && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-black text-[10px] font-bold tabular-nums">
                  {t.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="h-64 rounded-2xl bg-slate-900/60 animate-pulse" />
      ) : (
        <>
          {tab === 'overview' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Usuários reais', value: overview.counts.users },
                  { label: 'Publicações', value: overview.counts.posts },
                  { label: 'Devocionais', value: overview.counts.devotionals },
                  { label: 'Vídeos', value: overview.counts.videos },
                  { label: 'Canais', value: overview.counts.channels },
                  { label: 'E-books', value: overview.counts.ebooks },
                  { label: 'Testemunhos', value: overview.counts.testimonies },
                  { label: 'Vídeos p/ revisão', value: overview.counts.pendingVideos },
                  { label: 'Denúncias abertas', value: overview.counts.openReports },
                ].map((stat) => (
                  <div key={stat.label} className="cf-surface rounded-2xl p-4 space-y-1">
                    <div className="text-xs text-slate-400">{stat.label}</div>
                    <div className="font-display text-2xl font-bold text-white tabular-nums">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="cf-surface rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-white">
                  Registro de Auditoria Administrativa
                </h2>
                {overview.auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-400">Nenhuma ação administrativa registrada ainda.</p>
                ) : (
                  <div className="space-y-2">
                    {overview.auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5">
                          <span className="font-semibold text-white">{log.adminName}</span>{' '}
                          <span className="text-blue-300 font-mono">{log.action}</span>{' '}
                          <span className="text-slate-400">
                            ({log.targetType}: {log.targetId})
                          </span>
                          {log.details && <div className="text-slate-400">{log.details}</div>}
                        </div>
                        <span className="text-slate-500 tabular-nums">
                          {new Date(log.createdAt).toLocaleString('pt-BR')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'users' && (
            <div className="cf-surface rounded-2xl p-5 space-y-3">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <button
                    type="button"
                    onClick={() => onOpenUserProfile(u.id)}
                    className="flex items-center gap-3 text-left min-w-0"
                  >
                    <div className="w-10 h-10 rounded-full overflow-hidden border border-slate-700 shrink-0">
                      <SafeImage
                        src={u.avatarUrl}
                        alt={u.displayName}
                        fallbackLabel={u.displayName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {u.displayName}{' '}
                        {u.isBanned && (
                          <span className="text-[11px] text-red-400 font-mono">(Suspenso)</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 truncate">
                        @{u.username} · {u.email} · {u.postsCount} posts · {u.videosCount} vídeos
                      </div>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {currentUser.role === 'admin' && (
                      <select
                        value={u.role}
                        onChange={(e) => handleChangeRole(u.id, e.target.value as UserRole)}
                        disabled={u.id === currentUser.id}
                        aria-label={`Cargo de ${u.displayName}`}
                        className="px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white disabled:opacity-50"
                      >
                        <option value="user">Usuário</option>
                        <option value="moderator">Moderador</option>
                        <option value="admin">Administrador</option>
                      </select>
                    )}

                    {u.id !== currentUser.id && (
                      <button
                        type="button"
                        onClick={() => handleToggleBan(u.id, !u.isBanned)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          u.isBanned
                            ? 'bg-emerald-950/50 border-emerald-700 text-emerald-300'
                            : 'bg-red-950/50 border-red-800 text-red-300'
                        }`}
                      >
                        {u.isBanned ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Reativar</span>
                          </>
                        ) : (
                          <>
                            <Ban className="w-3.5 h-3.5" />
                            <span>Suspender</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'posts' && (
            <div className="cf-surface rounded-2xl p-5 space-y-3">
              {posts.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">Nenhuma publicação registrada.</p>
              ) : (
                posts.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex items-start justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs text-blue-300 font-medium">
                        {p.authorDisplayName} (@{p.authorUsername}) · {p.type} · {p.visibility}
                      </div>
                      <div className="text-sm font-semibold text-white truncate">
                        {p.title || p.content.slice(0, 80)}
                      </div>
                      <p className="text-xs text-slate-400 line-clamp-2">{p.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePost(p.id)}
                      aria-label="Excluir publicação"
                      className="p-2 rounded-lg text-red-300 hover:bg-red-950/50 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'videos' && (
            <div className="cf-surface rounded-2xl p-5 space-y-3">
              {videos.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">Nenhum vídeo enviado ainda.</p>
              ) : (
                videos.map((v) => (
                  <div
                    key={v.id}
                    className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{v.title}</div>
                      <div className="text-xs text-slate-400">
                        {v.ownerDisplayName} · {v.category} · Status:{' '}
                        <span className="font-mono text-amber-300">{v.christianCheckStatus}</span>
                      </div>
                      {v.christianCheckNote && (
                        <div className="text-xs text-slate-400">{v.christianCheckNote}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReviewVideo(v.id, 'approved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-xs text-emerald-300"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Aprovar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewVideo(v.id, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600/20 border border-amber-500/40 text-xs text-amber-300"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reprovar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteVideo(v.id)}
                        aria-label="Excluir vídeo"
                        className="p-2 rounded-lg text-red-300 hover:bg-red-950/50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'channels' && (
            <div className="cf-surface rounded-2xl p-5 space-y-3">
              {channels.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">Nenhum canal criado ainda.</p>
              ) : (
                channels.map((ch) => (
                  <div
                    key={ch.id}
                    className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{ch.name}</div>
                      <div className="text-xs text-slate-400 truncate">
                        Criador: {ch.creatorName} · {ch.membersCount ?? 0} membros · {ch.description}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteChannel(ch.id)}
                      aria-label={`Remover canal ${ch.name}`}
                      className="p-2 rounded-lg text-red-300 hover:bg-red-950/50 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div className="cf-surface rounded-2xl p-5 space-y-3">
              {reports.length === 0 ? (
                <p className="text-sm text-slate-400 text-center py-8">
                  Nenhuma denúncia registrada pela comunidade.
                </p>
              ) : (
                reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono uppercase text-amber-300">{rep.targetType}</span>
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-300">
                          Por {rep.reporterName} (@{rep.reporterUsername})
                        </span>
                        <span className="text-slate-500">·</span>
                        <span
                          className={`font-semibold ${
                            rep.status === 'open'
                              ? 'text-rose-400'
                              : rep.status === 'resolved'
                                ? 'text-emerald-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {rep.status}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-white">{rep.reason}</div>
                      {rep.details && <p className="text-xs text-slate-300">{rep.details}</p>}
                    </div>

                    {rep.status === 'open' && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleResolveReport(rep.id, 'resolved', true)}
                          className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
                        >
                          Remover item & resolver
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveReport(rep.id, 'resolved', false)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-xs text-emerald-300"
                        >
                          Marcar resolvida
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveReport(rep.id, 'dismissed', false)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300"
                        >
                          Arquivar
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
