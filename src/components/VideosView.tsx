import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Film,
  ListVideo,
  Lock,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
  Flag,
} from 'lucide-react';
import { apiFetch, uploadImageFile, uploadVideoFile, withAuthQuery } from '../services/api';
import type { PlaylistItem, User, VideoChapter, VideoItem } from '../types';
import { SafeImage } from './SafeImage';
import { ReportModal } from './ReportModal';

interface VideosViewProps {
  currentUser: User;
  initialVideoId?: string | null;
  initialVideoToken?: string | null;
  onOpenUserProfile: (userId: string) => void;
}

const CATEGORIES = [
  'Todos',
  'Ensino Bíblico',
  'Pregação',
  'Louvor e Adoração',
  'Testemunho',
  'Devocional',
  'Estudo em Grupo',
  'Família Cristã',
];

export function VideosView({
  currentUser,
  initialVideoId,
  initialVideoToken,
  onOpenUserProfile,
}: VideosViewProps) {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>([]);
  const [tab, setTab] = useState<'explore' | 'mine' | 'playlists'>('explore');
  const [category, setCategory] = useState('Todos');
  const [loading, setLoading] = useState(true);

  // Player state
  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [activePlaylist, setActivePlaylist] = useState<PlaylistItem | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Uploader Modal state
  const [showUpload, setShowUpload] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [vidCategory, setVidCategory] = useState('Ensino Bíblico');
  const [ageRating, setAgeRating] = useState('Livre');
  const [visibility, setVisibility] = useState<'public' | 'private' | 'unlisted' | 'draft'>('public');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState('');
  const [transcript, setTranscript] = useState('');
  const [chapters, setChapters] = useState<VideoChapter[]>([]);
  const [thumbUrl, setThumbUrl] = useState('/src/assets/images/channel_worship_banner_1796497608387.jpg');
  const [uploadedFile, setUploadedFile] = useState<{ fileName: string; mimeType: string } | null>(null);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rejectionMessage, setRejectionMessage] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [uploadError, setUploadError] = useState('');

  // Chapter manual input
  const [newChapSec, setNewChapSec] = useState('0');
  const [newChapTitle, setNewChapTitle] = useState('');

  // Playlist creation modal
  const [showNewPlaylist, setShowNewPlaylist] = useState(false);
  const [plName, setPlName] = useState('');
  const [plDesc, setPlDesc] = useState('');
  const [plVis, setPlVis] = useState<'public' | 'private' | 'unlisted'>('public');
  const [copiedMsg, setCopiedMsg] = useState('');
  const [reportVideo, setReportVideo] = useState<{ id: string; label: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const q =
        tab === 'mine'
          ? `?ownerId=${currentUser.id}&includeMine=1`
          : category !== 'Todos'
            ? `?category=${encodeURIComponent(category)}`
            : '';
      const [vRes, pRes] = await Promise.all([
        apiFetch<{ videos: VideoItem[] }>(`/api/videos${q}`),
        apiFetch<{ playlists: PlaylistItem[] }>('/api/playlists'),
      ]);
      setVideos(vRes.videos);
      setPlaylists(pRes.playlists);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [tab, category]);

  useEffect(() => {
    if (initialVideoId) {
      const tokenQ = initialVideoToken ? `?token=${encodeURIComponent(initialVideoToken)}` : '';
      apiFetch<{ video: VideoItem }>(`/api/videos/${initialVideoId}${tokenQ}`)
        .then((res) => setActiveVideo(res.video))
        .catch(() => {});
    }
  }, [initialVideoId, initialVideoToken]);

  const handleVideoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    setUploadingVideo(true);
    try {
      const res = await uploadVideoFile(file);
      setUploadedFile(res);
      if (!title) {
        setTitle(file.name.replace(/\.[^/.]+$/, ''));
      }
    } catch (err: any) {
      setUploadError(err?.message || 'Falha ao enviar MP4.');
    } finally {
      setUploadingVideo(false);
    }
  };

  const handleThumbChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadImageFile(file, file.name);
    setThumbUrl(url);
  };

  const handleAiAnalyze = async () => {
    setUploadError('');
    setAiLoading(true);
    try {
      const res = await apiFetch<{
        suggestedTitle: string;
        suggestedDescription: string;
        suggestedCategory: string;
        chapters: VideoChapter[];
      }>('/api/videos/ai-analyze', {
        method: 'POST',
        body: JSON.stringify({ title, description, transcript }),
      });
      setTitle(res.suggestedTitle);
      setDescription(res.suggestedDescription);
      if (CATEGORIES.includes(res.suggestedCategory)) {
        setVidCategory(res.suggestedCategory);
      }
      setChapters(res.chapters || []);
    } catch (err: any) {
      setUploadError(err?.message || 'Erro ao analisar com IA.');
    } finally {
      setAiLoading(false);
    }
  };

  const submitVideo = async (requestHumanReview = false) => {
    setUploadError('');
    setRejectionMessage('');
    setRejectionReason('');
    if (!uploadedFile) {
      setUploadError('Envie um arquivo de vídeo MP4 primeiro.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch('/api/videos', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          thumbnailUrl: thumbUrl,
          videoFileName: uploadedFile.fileName,
          mimeType: uploadedFile.mimeType,
          category: vidCategory,
          ageRating,
          visibility,
          chapters,
          transcript,
          playlistId: selectedPlaylistId || undefined,
          requestHumanReview,
        }),
      });
      setShowUpload(false);
      setTitle('');
      setDescription('');
      setTranscript('');
      setChapters([]);
      setUploadedFile(null);
      setTab('mine');
      await loadData();
    } catch (err: any) {
      if (err?.status === 422) {
        setRejectionMessage(err.message);
        setRejectionReason(err.payload?.reason || '');
      } else {
        setUploadError(err?.message || 'Erro ao publicar vídeo.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openVideo = async (v: VideoItem) => {
    const tokenQ = v.unlistedToken ? `?token=${encodeURIComponent(v.unlistedToken)}` : '';
    const res = await apiFetch<{ video: VideoItem }>(`/api/videos/${v.id}${tokenQ}`);
    setActiveVideo(res.video);
  };

  const handleUpdateVisibility = async (videoId: string, nextVis: VideoItem['visibility']) => {
    const res = await apiFetch<{ unlistedToken: string | null }>(`/api/videos/${videoId}`, {
      method: 'PUT',
      body: JSON.stringify({ visibility: nextVis }),
    });
    if (activeVideo?.id === videoId) {
      setActiveVideo((prev) =>
        prev ? { ...prev, visibility: nextVis, unlistedToken: res.unlistedToken } : null
      );
    }
    await loadData();
  };

  const handleDeleteVideo = async (videoId: string) => {
    await apiFetch(`/api/videos/${videoId}`, { method: 'DELETE' });
    setActiveVideo(null);
    await loadData();
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plName.trim()) return;
    await apiFetch('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ name: plName, description: plDesc, visibility: plVis }),
    });
    setPlName('');
    setPlDesc('');
    setShowNewPlaylist(false);
    await loadData();
  };

  const handleReorderPlaylist = async (pl: PlaylistItem, idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= pl.videos.length) return;
    const copy = [...pl.videos];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    await apiFetch(`/api/playlists/${pl.id}/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ videoIds: copy.map((v) => v.id) }),
    });
    await loadData();
  };

  const handleRemoveFromPlaylist = async (plId: string, videoId: string) => {
    await apiFetch(`/api/playlists/${plId}/items/${videoId}`, { method: 'DELETE' });
    await loadData();
  };

  const copyUnlistedLink = async (v: VideoItem) => {
    const url = `${window.location.origin}/?videoId=${v.id}&token=${v.unlistedToken || ''}`;
    await navigator.clipboard.writeText(url);
    setCopiedMsg('Link não listado copiado!');
    setTimeout(() => setCopiedMsg(''), 3000);
  };

  const formatSec = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8 cf-fade-in">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <p className="text-xs font-medium tracking-wider text-blue-400 uppercase">
            Estúdio Cristão
          </p>
          <h1 className="font-display text-3xl font-bold text-white">Vídeos & Playlists</h1>
          <p className="text-sm text-slate-400">
            Envie vídeos em MP4, organize capítulos com IA, gerencie playlists e controle a visibilidade.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowNewPlaylist(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white"
          >
            <ListVideo className="w-4 h-4 text-blue-400" />
            <span>Nova playlist</span>
          </button>
          <button
            type="button"
            onClick={() => setShowUpload(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
          >
            <Upload className="w-4 h-4" />
            <span>Enviar vídeo MP4</span>
          </button>
        </div>
      </div>

      {/* Tabs & Categories */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800 w-fit">
          {[
            { id: 'explore', label: 'Explorar' },
            { id: 'mine', label: 'Meus Vídeos' },
            { id: 'playlists', label: 'Playlists' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'explore' && (
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filtrar categoria de vídeo"
            className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>

      {tab === 'playlists' ? (
        <div className="space-y-6">
          {playlists.length === 0 ? (
            <div className="cf-surface rounded-2xl p-12 text-center space-y-3">
              <ListVideo className="w-8 h-8 text-blue-400 mx-auto" />
              <h2 className="font-display text-lg font-semibold text-white">Nenhuma playlist criada</h2>
              <p className="text-sm text-slate-400">
                Crie playlists para organizar séries de estudos bíblicos e louvores.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {playlists.map((pl) => (
                <div key={pl.id} className="cf-surface rounded-2xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-white">{pl.name}</h2>
                      <p className="text-xs text-slate-400">
                        {pl.ownerDisplayName} · {pl.videos.length} vídeos · {pl.visibility}
                      </p>
                      {pl.description && (
                        <p className="text-xs text-slate-300 mt-1">{pl.description}</p>
                      )}
                    </div>
                    {pl.videos.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActivePlaylist(pl);
                          openVideo(pl.videos[0]);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white shrink-0"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Assistir</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {pl.videos.map((v, idx) => (
                      <div
                        key={v.id}
                        className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActivePlaylist(pl);
                            openVideo(v);
                          }}
                          className="flex items-center gap-3 min-w-0 text-left flex-1"
                        >
                          <span className="text-xs font-mono text-slate-500 w-5">{idx + 1}</span>
                          <SafeImage
                            src={v.thumbnailUrl}
                            alt={v.title}
                            className="w-14 h-9 rounded object-cover shrink-0"
                          />
                          <span className="text-xs font-medium text-white truncate">{v.title}</span>
                        </button>

                        {pl.ownerId === currentUser.id && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleReorderPlaylist(pl, idx, -1)}
                              aria-label="Mover para cima"
                              className="p-1 text-slate-400 hover:text-white"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReorderPlaylist(pl, idx, 1)}
                              aria-label="Mover para baixo"
                              className="p-1 text-slate-400 hover:text-white"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveFromPlaylist(pl.id, v.id)}
                              aria-label="Remover da playlist"
                              className="p-1 text-slate-400 hover:text-red-300"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-64 rounded-2xl bg-slate-900/60 animate-pulse" />
          ))}
        </div>
      ) : videos.length === 0 ? (
        <div className="cf-surface rounded-2xl p-12 text-center space-y-3">
          <Film className="w-8 h-8 text-blue-400 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-white">Nenhum vídeo disponível</h2>
          <p className="text-sm text-slate-400">
            Envie um vídeo MP4 cristão para inaugurar esta seção do seu canal.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {videos.map((v) => (
            <article
              key={v.id}
              className="cf-surface cf-ps-focus rounded-2xl overflow-hidden flex flex-col justify-between"
            >
              <button
                type="button"
                onClick={() => openVideo(v)}
                className="text-left focus:outline-none group"
              >
                <div className="relative aspect-video bg-black overflow-hidden">
                  <SafeImage
                    src={v.thumbnailUrl}
                    alt={v.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-xs text-white">
                    <span>{v.category}</span>
                    {v.visibility !== 'public' && (
                      <span className="inline-flex items-center gap-1 text-amber-300">
                        <Lock className="w-3 h-3" />
                        {v.visibility === 'private'
                          ? 'Privado'
                          : v.visibility === 'unlisted'
                            ? 'Não listado'
                            : 'Rascunho'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-4 space-y-1.5">
                  <h2 className="font-display font-bold text-base text-white line-clamp-2">
                    {v.title}
                  </h2>
                  <div className="text-xs text-slate-400">
                    {v.ownerDisplayName} · <span className="tabular-nums">{v.viewsCount}</span> visualizações
                  </div>
                </div>
              </button>
            </article>
          ))}
        </div>
      )}

      {/* Upload Video Modal */}
      {showUpload && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Enviar vídeo MP4"
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-3xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-white">Publicar Vídeo Cristão</h2>
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {rejectionMessage && (
              <div className="p-4 rounded-xl bg-red-950/60 border border-red-700/70 space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-red-200">
                  <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
                  <span>{rejectionMessage}</span>
                </div>
                {rejectionReason && <p className="text-xs text-red-300">{rejectionReason}</p>}
                <button
                  type="button"
                  onClick={() => submitVideo(true)}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-white"
                >
                  Solicitar revisão humana
                </button>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="p-4 rounded-xl bg-slate-900/80 border border-dashed border-slate-700 hover:border-blue-500 cursor-pointer flex flex-col items-center justify-center text-center gap-2">
                <Upload className="w-6 h-6 text-blue-400" />
                <span className="text-xs font-semibold text-white">
                  {uploadingVideo
                    ? 'Enviando MP4...'
                    : uploadedFile
                      ? 'Arquivo MP4 pronto!'
                      : 'Selecionar vídeo MP4'}
                </span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/*"
                  onChange={handleVideoFileChange}
                  className="sr-only"
                />
              </label>

              <label className="p-4 rounded-xl bg-slate-900/80 border border-dashed border-slate-700 hover:border-blue-500 cursor-pointer flex flex-col items-center justify-center text-center gap-2">
                <Film className="w-6 h-6 text-amber-300" />
                <span className="text-xs font-semibold text-white">Enviar miniatura personalizada</span>
                <input type="file" accept="image/*" onChange={handleThumbChange} className="sr-only" />
              </label>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="vid-title" className="block text-xs font-medium text-slate-300 mb-1">
                  Título
                </label>
                <input
                  id="vid-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Título do vídeo"
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="vid-vis" className="block text-xs font-medium text-slate-300 mb-1">
                  Visibilidade
                </label>
                <select
                  id="vid-vis"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as any)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                >
                  <option value="public">Público</option>
                  <option value="unlisted">Não listado (somente link autorizado)</option>
                  <option value="private">Privado (somente você)</option>
                  <option value="draft">Rascunho</option>
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="vid-cat" className="block text-xs font-medium text-slate-300 mb-1">
                  Categoria
                </label>
                <select
                  id="vid-cat"
                  value={vidCategory}
                  onChange={(e) => setVidCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                >
                  {CATEGORIES.filter((c) => c !== 'Todos').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="vid-age" className="block text-xs font-medium text-slate-300 mb-1">
                  Classificação etária
                </label>
                <select
                  id="vid-age"
                  value={ageRating}
                  onChange={(e) => setAgeRating(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                >
                  <option value="Livre">Livre</option>
                  <option value="10+">10+</option>
                  <option value="12+">12+</option>
                  <option value="14+">14+</option>
                </select>
              </div>
              <div>
                <label htmlFor="vid-pl" className="block text-xs font-medium text-slate-300 mb-1">
                  Playlist
                </label>
                <select
                  id="vid-pl"
                  value={selectedPlaylistId}
                  onChange={(e) => setSelectedPlaylistId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                >
                  <option value="">Sem playlist</option>
                  {playlists
                    .filter((p) => p.ownerId === currentUser.id)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="vid-desc" className="block text-xs font-medium text-slate-300 mb-1">
                Descrição
              </label>
              <textarea
                id="vid-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descreva a mensagem do vídeo..."
                className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
              />
            </div>

            <div className="p-4 rounded-xl bg-blue-950/30 border border-blue-800/40 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-blue-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>Transcrição & Assistente de Capítulos por IA</span>
                </span>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={handleAiAnalyze}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {aiLoading ? 'Analisando...' : 'Sugerir capítulos e metadados'}
                </button>
              </div>
              <textarea
                rows={3}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder="Cole a transcrição ou roteiro do vídeo para a IA sugerir capítulos, título e classificação..."
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
              />

              {/* Editable Chapters */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">Capítulos ({chapters.length})</div>
                {chapters.map((ch, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-amber-300 w-14">{formatSec(ch.timestampSec)}</span>
                    <input
                      type="text"
                      value={ch.title}
                      onChange={(e) =>
                        setChapters((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                        )
                      }
                      className="flex-1 px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setChapters((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={newChapSec}
                    onChange={(e) => setNewChapSec(e.target.value)}
                    placeholder="Seg"
                    className="w-20 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={newChapTitle}
                    onChange={(e) => setNewChapTitle(e.target.value)}
                    placeholder="Nome do capítulo"
                    className="flex-1 px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newChapTitle.trim()) return;
                      setChapters((prev) => [
                        ...prev,
                        { timestampSec: Number(newChapSec) || 0, title: newChapTitle.trim() },
                      ]);
                      setNewChapTitle('');
                    }}
                    className="px-3 py-1.5 rounded bg-slate-800 text-xs text-white"
                  >
                    + Capítulo
                  </button>
                </div>
              </div>
            </div>

            {uploadError && <p className="text-xs text-red-400">{uploadError}</p>}

            <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                className="px-4 py-2 rounded-xl text-xs text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => submitVideo(false)}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50"
              >
                {submitting ? 'Verificando e salvando...' : 'Publicar vídeo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Video Player Modal */}
      {activeVideo && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label={activeVideo.title}
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-xl font-bold text-white truncate">
                {activeVideo.title}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setActiveVideo(null);
                  setActivePlaylist(null);
                }}
                className="p-2 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl overflow-hidden bg-black aspect-video">
              <video
                ref={videoRef}
                controls
                playsInline
                poster={activeVideo.thumbnailUrl}
                src={withAuthQuery(activeVideo.videoStreamUrl)}
                className="w-full h-full"
              />
            </div>

            {copiedMsg && <p className="text-xs text-emerald-300">{copiedMsg}</p>}

            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <button
                type="button"
                onClick={() => {
                  const uid = activeVideo.ownerId;
                  setActiveVideo(null);
                  onOpenUserProfile(uid);
                }}
                className="flex items-center gap-3 text-left"
              >
                <div className="w-10 h-10 rounded-full overflow-hidden">
                  <SafeImage
                    src={activeVideo.ownerAvatarUrl}
                    alt={activeVideo.ownerDisplayName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">
                    {activeVideo.ownerDisplayName}
                  </div>
                  <div className="text-xs text-slate-400">
                    {activeVideo.category} · {activeVideo.ageRating} ·{' '}
                    <span className="tabular-nums">{activeVideo.viewsCount}</span> visualizações
                  </div>
                </div>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                {activeVideo.visibility === 'unlisted' && (
                  <button
                    type="button"
                    onClick={() => copyUnlistedLink(activeVideo)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
                  >
                    <Copy className="w-3.5 h-3.5 text-blue-400" />
                    <span>Copiar link não listado</span>
                  </button>
                )}

                {activeVideo.ownerId !== currentUser.id && (
                  <button
                    type="button"
                    onClick={() => setReportVideo({ id: activeVideo.id, label: activeVideo.title })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 hover:text-amber-300"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Denunciar</span>
                  </button>
                )}

                {activeVideo.ownerId === currentUser.id && (
                  <>
                    <select
                      value={activeVideo.visibility}
                      onChange={(e) =>
                        handleUpdateVisibility(activeVideo.id, e.target.value as any)
                      }
                      aria-label="Alterar visibilidade do vídeo"
                      className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                    >
                      <option value="public">Público</option>
                      <option value="unlisted">Não listado</option>
                      <option value="private">Privado</option>
                      <option value="draft">Rascunho</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleDeleteVideo(activeVideo.id)}
                      className="p-2 rounded-lg text-red-300 hover:bg-red-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {activeVideo.description && (
              <p className="text-sm text-slate-300 whitespace-pre-line">{activeVideo.description}</p>
            )}

            {activeVideo.chapters?.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-300">Capítulos do vídeo</h3>
                <div className="flex flex-wrap gap-2">
                  {activeVideo.chapters.map((ch, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (videoRef.current) {
                          videoRef.current.currentTime = ch.timestampSec;
                          videoRef.current.play().catch(() => {});
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-blue-950/60 border border-slate-800 text-xs text-slate-200 flex items-center gap-2"
                    >
                      <span className="font-mono text-amber-300">{formatSec(ch.timestampSec)}</span>
                      <span>{ch.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activePlaylist && (
              <div className="space-y-2 pt-3 border-t border-slate-800">
                <h3 className="text-xs font-semibold text-blue-300">
                  Playlist: {activePlaylist.name}
                </h3>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {activePlaylist.videos.map((pv) => (
                    <button
                      key={pv.id}
                      type="button"
                      onClick={() => openVideo(pv)}
                      className={`px-3 py-2 rounded-lg text-xs shrink-0 border ${
                        pv.id === activeVideo.id
                          ? 'bg-blue-600/30 border-blue-500 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300'
                      }`}
                    >
                      {pv.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Playlist Modal */}
      {showNewPlaylist && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Criar playlist"
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Nova Playlist</h2>
              <button type="button" onClick={() => setShowNewPlaylist(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreatePlaylist} className="space-y-4">
              <div>
                <label htmlFor="pl-name" className="block text-xs font-medium text-slate-300 mb-1">
                  Nome
                </label>
                <input
                  id="pl-name"
                  type="text"
                  required
                  value={plName}
                  onChange={(e) => setPlName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="pl-desc" className="block text-xs font-medium text-slate-300 mb-1">
                  Descrição
                </label>
                <textarea
                  id="pl-desc"
                  rows={2}
                  value={plDesc}
                  onChange={(e) => setPlDesc(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="pl-vis" className="block text-xs font-medium text-slate-300 mb-1">
                  Visibilidade
                </label>
                <select
                  id="pl-vis"
                  value={plVis}
                  onChange={(e) => setPlVis(e.target.value as any)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
                >
                  <option value="public">Pública</option>
                  <option value="unlisted">Não listada</option>
                  <option value="private">Privada</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewPlaylist(false)}
                  className="px-4 py-2 rounded-xl text-xs text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 text-xs font-semibold text-white"
                >
                  <Check className="w-3.5 h-3.5 inline mr-1" /> Criar playlist
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reportVideo && (
        <ReportModal
          targetType="video"
          targetId={reportVideo.id}
          targetLabel={reportVideo.label}
          onClose={() => setReportVideo(null)}
        />
      )}
    </div>
  );
}
