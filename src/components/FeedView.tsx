import { useEffect, useState } from 'react';
import {
  BookOpen,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Plus,
  Search,
  Send,
  Share2,
  X,
  Bold,
  Italic,
  Quote,
  Flag,
  Check,
  Copy,
  Radio,
} from 'lucide-react';
import { apiFetch, uploadImageFile } from '../services/api';
import type { PostComment, PostItem, User } from '../types';
import { SafeImage } from './SafeImage';
import { ReportModal } from './ReportModal';

interface FeedViewProps {
  currentUser: User;
  externalSearch?: string;
  onOpenUserProfile: (userId: string) => void;
  onExploreChannels?: () => void;
  onSharePostInDm?: (post: PostItem) => void;
}

const DAILY_VERSES = [
  {
    ref: 'SALMOS 119:105',
    text: '“A tua palavra é lâmpada que ilumina os meus passos e luz que clareia o meu caminho.”',
  },
  {
    ref: 'FILIPENSES 4:13',
    text: '“Tudo posso naquele que me fortalece.”',
  },
  {
    ref: 'JOSUÉ 1:9',
    text: '“Seja forte e corajoso! Não se apavore nem desanime, pois o Senhor, o seu Deus, estará com você por onde você andar.”',
  },
];

export function FeedView({
  currentUser,
  externalSearch = '',
  onOpenUserProfile,
  onExploreChannels,
}: FeedViewProps) {
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'devotional' | 'testimony' | 'post'>('all');
  const [search, setSearch] = useState('');

  // Composer state
  const [showComposer, setShowComposer] = useState(false);
  const [postType, setPostType] = useState<'post' | 'devotional' | 'testimony'>('post');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [verseRef, setVerseRef] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'friends' | 'draft'>('public');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [composerError, setComposerError] = useState('');

  // Full post modal state
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState('');
  const [reportTarget, setReportTarget] = useState<{ id: string; label: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const dailyVerse = DAILY_VERSES[new Date().getDate() % DAILY_VERSES.length];

  useEffect(() => {
    setSearch(externalSearch);
  }, [externalSearch]);

  const loadPosts = async () => {
    setLoading(true);
    try {
      const q = filter === 'all' ? '' : `?type=${filter}`;
      const res = await apiFetch<{ posts: PostItem[] }>(`/api/posts${q}`);
      setPosts(res.posts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPosts();
  }, [filter]);

  const openPostDetail = async (postId: string) => {
    const res = await apiFetch<{ post: PostItem; comments: PostComment[] }>(`/api/posts/${postId}`);
    setSelectedPost(res.post);
    setComments(res.comments);
  };

  const handleToggleLike = async (postId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/posts/${postId}/like`, {
      method: 'POST',
    });
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, likedByMe: res.liked, likesCount: res.likesCount } : p))
    );
    if (selectedPost?.id === postId) {
      setSelectedPost((prev) =>
        prev ? { ...prev, likedByMe: res.liked, likesCount: res.likesCount } : null
      );
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPost || !commentText.trim()) return;
    const res = await apiFetch<{ comment: PostComment }>(`/api/posts/${selectedPost.id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: commentText }),
    });
    setComments((prev) => [...prev, res.comment]);
    setCommentText('');
    setPosts((prev) =>
      prev.map((p) =>
        p.id === selectedPost.id ? { ...p, commentsCount: p.commentsCount + 1 } : p
      )
    );
  };

  const handleSharePost = async (post: PostItem) => {
    const shareText = `${post.title || 'Publicação no ConectaFé'} — por ${post.authorDisplayName}\n${window.location.origin}/?post=${post.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: post.title || 'ConectaFé', text: shareText });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await navigator.clipboard.writeText(shareText);
    setFeedbackBanner('Link da publicação copiado para compartilhar!');
    setTimeout(() => setFeedbackBanner(''), 3000);
  };

  const handleUploadPostImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const url = await uploadImageFile(file, file.name);
      setImageUrl(url);
    } catch (err: any) {
      setComposerError(err?.message || 'Erro ao enviar imagem.');
    } finally {
      setUploadingImg(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setComposerError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          type: postType,
          title,
          content,
          verseRef,
          imageUrl,
          visibility: visibility === 'draft' ? 'draft' : visibility,
          status: visibility === 'draft' ? 'draft' : 'published',
        }),
      });
      setTitle('');
      setContent('');
      setVerseRef('');
      setImageUrl('');
      setShowComposer(false);
      await loadPosts();
    } catch (err: any) {
      setComposerError(err?.message || 'Não foi possível publicar.');
    } finally {
      setSubmitting(false);
    }
  };

  const insertFormat = (snippet: string) => {
    setContent((prev) => `${prev}${prev ? '\n' : ''}${snippet}`);
  };

  const visiblePosts = posts.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.title.toLowerCase().includes(q) ||
      p.content.toLowerCase().includes(q) ||
      p.authorDisplayName.toLowerCase().includes(q) ||
      p.verseRef.toLowerCase().includes(q)
    );
  });

  const typeLabel = (t: PostItem['type']) =>
    t === 'devotional' ? 'Devocional' : t === 'testimony' ? 'Testemunho' : 'Publicação';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 cf-fade-in">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Feed Column */}
        <div className="lg:col-span-8 space-y-6">
          <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Devocionais da Comunidade
              </h1>
              <p className="text-sm text-slate-400">
                Palavras que estão edificando irmãos hoje, {currentUser.displayName.split(' ')[0]}.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowComposer(true)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#1b2b4b] hover:bg-[#233963] border border-slate-700/80 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Publicar</span>
            </button>
          </section>

          {feedbackBanner && (
            <div className="p-3 rounded-xl bg-blue-950/60 border border-blue-700/50 text-xs text-blue-200">
              {feedbackBanner}
            </div>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'devotional', label: 'Devocionais' },
                { id: 'testimony', label: 'Testemunhos' },
                { id: 'post', label: 'Publicações' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id as any)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-full border whitespace-nowrap shrink-0 transition-colors ${
                    filter === tab.id
                      ? 'bg-[#121626] text-white cf-gold-active'
                      : 'bg-[#0e111d] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar publicações ou versículos..."
                aria-label="Buscar publicações"
                className="w-full pl-9 pr-3 py-2 rounded-full bg-[#0e111d] border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400/70"
              />
            </div>
          </div>

          {/* Square Clickable Feed Cards */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {[1, 2].map((k) => (
                <div key={k} className="aspect-square rounded-2xl bg-slate-900/70 animate-pulse" />
              ))}
            </div>
          ) : visiblePosts.length === 0 ? (
            <div className="cf-surface rounded-2xl p-12 text-center space-y-3">
              <BookOpen className="w-8 h-8 text-blue-400 mx-auto" />
              <h2 className="font-display text-lg font-semibold text-white">
                Nenhuma publicação encontrada
              </h2>
              <p className="text-sm text-slate-400">
                Seja o primeiro a compartilhar um devocional ou testemunho nesta categoria.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5" data-testid="feed-grid">
          {visiblePosts.map((post) => (
            <article
              key={post.id}
              className="group relative aspect-square rounded-2xl overflow-hidden cf-surface cf-ps-focus flex flex-col justify-between"
            >
              {/* Background Image (proportional object-cover, never stretched) */}
              {post.imageUrl ? (
                <SafeImage
                  src={post.imageUrl}
                  alt={post.title || 'Imagem da publicação'}
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              ) : (
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(37,99,235,0.22),transparent_55%),radial-gradient(circle_at_bottom_left,rgba(245,158,11,0.12),transparent_50%)] bg-[#091022]">
                  <BookOpen className="w-16 h-16 text-blue-400/15 absolute right-6 top-14" />
                </div>
              )}

              {/* Measured Scrim for WCAG AA Readability */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/55 to-black/30" />

              {/* Top Author & Metadata Row */}
              <div className="relative z-10 p-5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenUserProfile(post.authorId)}
                  className="flex items-center gap-2.5 text-left min-w-0 hover:opacity-90"
                >
                  <div className="w-9 h-9 rounded-full overflow-hidden border border-white/20 shrink-0">
                    <SafeImage
                      src={post.authorAvatarUrl}
                      alt={post.authorDisplayName}
                      fallbackLabel={post.authorDisplayName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {post.authorDisplayName}
                    </div>
                    <div className="text-[11px] text-slate-300 flex items-center gap-1.5 truncate">
                      <span>{typeLabel(post.type)}</span>
                      {post.channelName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{post.channelName}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              </div>

              {/* Clickable Content Body */}
              <button
                type="button"
                onClick={() => openPostDetail(post.id)}
                aria-label={`Abrir publicação: ${post.title || post.content.slice(0, 40)}`}
                className="relative z-10 px-5 text-left flex-1 flex flex-col justify-end pb-3 focus:outline-none"
              >
                {post.verseRef && (
                  <p className="text-xs font-medium text-amber-300 mb-1.5 truncate">
                    {post.verseRef}
                  </p>
                )}
                <h2 className="font-display text-lg font-bold text-white line-clamp-2 leading-snug mb-1.5">
                  {post.title || post.content.slice(0, 64)}
                </h2>
                <p className="text-xs text-slate-300 line-clamp-3 leading-relaxed">
                  {post.content}
                </p>
              </button>

              {/* Bottom Actions */}
              <div className="relative z-10 px-5 py-3.5 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={(e) => handleToggleLike(post.id, e)}
                    aria-label={`Curtir publicação (${post.likesCount})`}
                    className={`inline-flex items-center gap-1.5 transition-colors ${
                      post.likedByMe ? 'text-rose-400 font-semibold' : 'hover:text-white'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${post.likedByMe ? 'fill-current' : ''}`} />
                    <span className="tabular-nums">{post.likesCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPostDetail(post.id)}
                    aria-label={`Ver comentários (${post.commentsCount})`}
                    className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span className="tabular-nums">{post.commentsCount}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleSharePost(post)}
                  aria-label="Compartilhar publicação"
                  className="inline-flex items-center gap-1 hover:text-white transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Abrir</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
        </div>

        {/* Right Sidebar Column (Versículo do Dia, Canais devocionais, Caminhe com alguém) */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="cf-surface rounded-2xl p-5 space-y-3">
            <div className="text-[11px] font-semibold tracking-widest text-amber-300/90 uppercase">
              Versículo do dia
            </div>
            <div className="text-amber-300/70 font-serif text-xl leading-none">&ldquo;&rdquo;</div>
            <p className="text-sm font-medium text-white leading-relaxed">{dailyVerse.text}</p>
            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              {dailyVerse.ref}
            </p>
          </div>

          <div className="cf-surface rounded-2xl p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Radio className="w-4 h-4 text-violet-400" />
              <span>Canais devocionais</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Reúna sua comunidade para estudar a Bíblia e organizar quem conduz cada encontro.
            </p>
            {onExploreChannels && (
              <button
                type="button"
                onClick={onExploreChannels}
                className="w-full py-2.5 rounded-xl bg-[#101320] hover:bg-[#161b2e] border border-slate-800 text-xs font-semibold text-white transition-colors"
              >
                Explorar canais
              </button>
            )}
          </div>

          <div className="cf-surface rounded-2xl p-5 space-y-3">
            <div className="text-sm font-semibold text-white">Caminhe com alguém</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Encontre irmãos pelo usuário ou compartilhe seu código de convite:
            </p>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(currentUser.inviteCode);
                setCopiedCode(true);
                setTimeout(() => setCopiedCode(false), 2000);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b0e17] border border-slate-800 hover:border-amber-400/50 flex items-center justify-between text-xs font-mono text-slate-200 transition-colors"
            >
              <span>{currentUser.inviteCode}</span>
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>
          </div>
        </aside>
      </div>

      {/* Post Composer Modal */}
      {showComposer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Nova publicação"
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-white">Criar publicação</h2>
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                aria-label="Fechar editor"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePublish} className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'post', label: 'Publicação' },
                  { id: 'devotional', label: 'Devocional' },
                  { id: 'testimony', label: 'Testemunho' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPostType(opt.id as any)}
                    className={`py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                      postType === opt.id
                        ? 'bg-blue-600 border-blue-500 text-white'
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="post-title" className="block text-xs font-medium text-slate-300 mb-1">
                  Título
                </label>
                <input
                  id="post-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Título inspirador da sua publicação"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label htmlFor="post-verse" className="block text-xs font-medium text-slate-300 mb-1">
                  Referência bíblica (opcional)
                </label>
                <input
                  id="post-verse"
                  type="text"
                  value={verseRef}
                  onChange={(e) => setVerseRef(e.target.value)}
                  placeholder="ex: Salmos 23:1-3"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="post-content" className="text-xs font-medium text-slate-300">
                    Conteúdo
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => insertFormat('**destaque**')}
                      title="Negrito"
                      className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white"
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat('*reflexão*')}
                      title="Itálico"
                      className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white"
                    >
                      <Italic className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => insertFormat('> Palavra de fé')}
                      title="Citação"
                      className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-white"
                    >
                      <Quote className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <textarea
                  id="post-content"
                  rows={5}
                  required
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Escreva seu texto, devocional ou testemunho..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white cursor-pointer">
                  <ImageIcon className="w-4 h-4 text-blue-400" />
                  <span>{uploadingImg ? 'Enviando...' : imageUrl ? 'Trocar imagem' : 'Inserir imagem'}</span>
                  <input type="file" accept="image/*" onChange={handleUploadPostImage} className="sr-only" />
                </label>

                <div className="flex items-center gap-2">
                  <label htmlFor="post-vis" className="text-xs text-slate-400">
                    Visibilidade:
                  </label>
                  <select
                    id="post-vis"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as any)}
                    className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-white"
                  >
                    <option value="public">Público</option>
                    <option value="friends">Somente Amigos</option>
                    <option value="draft">Salvar Rascunho</option>
                  </select>
                </div>
              </div>

              {imageUrl && (
                <div className="relative rounded-xl overflow-hidden border border-slate-800 max-h-56">
                  <SafeImage src={imageUrl} alt="Prévia" className="w-full h-48 object-cover" />
                </div>
              )}

              {composerError && <p className="text-xs text-red-400">{composerError}</p>}

              <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowComposer(false)}
                  className="px-4 py-2 rounded-xl text-sm text-slate-300 hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Salvando...' : visibility === 'draft' ? 'Salvar rascunho' : 'Publicar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full Post Detail Modal */}
      {selectedPost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label={selectedPost.title || 'Publicação completa'}
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            {selectedPost.imageUrl && (
              <div className="w-full max-h-80 overflow-hidden bg-black">
                <SafeImage
                  src={selectedPost.imageUrl}
                  alt={selectedPost.title || 'Imagem'}
                  className="w-full max-h-80 object-contain mx-auto"
                />
              </div>
            )}

            <div className="p-6 sm:p-8 space-y-6">
              <div className="flex items-start justify-between gap-4">
                <button
                  type="button"
                  onClick={() => {
                    const uid = selectedPost.authorId;
                    setSelectedPost(null);
                    onOpenUserProfile(uid);
                  }}
                  className="flex items-center gap-3 text-left hover:opacity-90"
                >
                  <div className="w-11 h-11 rounded-full overflow-hidden border border-slate-700">
                    <SafeImage
                      src={selectedPost.authorAvatarUrl}
                      alt={selectedPost.authorDisplayName}
                      fallbackLabel={selectedPost.authorDisplayName}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <div className="font-semibold text-white text-sm">
                      {selectedPost.authorDisplayName}
                    </div>
                    <div className="text-xs text-slate-400">
                      @{selectedPost.authorUsername} · {typeLabel(selectedPost.type)}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedPost(null)}
                  aria-label="Fechar publicação"
                  className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3">
                {selectedPost.verseRef && (
                  <p className="text-sm font-semibold text-amber-300">{selectedPost.verseRef}</p>
                )}
                {selectedPost.title && (
                  <h2 className="font-display text-2xl font-bold text-white leading-snug">
                    {selectedPost.title}
                  </h2>
                )}
                <div className="text-sm sm:text-base text-slate-200 leading-relaxed whitespace-pre-line">
                  {selectedPost.content}
                </div>
              </div>

              <div className="flex items-center gap-4 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => handleToggleLike(selectedPost.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                    selectedPost.likedByMe
                      ? 'bg-rose-950/50 border-rose-700/60 text-rose-300'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${selectedPost.likedByMe ? 'fill-current' : ''}`} />
                  <span className="tabular-nums">{selectedPost.likesCount} curtidas</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSharePost(selectedPost)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartilhar</span>
                </button>

                {selectedPost.authorId !== currentUser.id && (
                  <button
                    type="button"
                    onClick={() =>
                      setReportTarget({
                        id: selectedPost.id,
                        label: selectedPost.title || selectedPost.content.slice(0, 40),
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-900 border border-slate-800 text-slate-400 hover:text-amber-300 ml-auto"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Denunciar</span>
                  </button>
                )}
              </div>

              {/* Comments */}
              <div className="space-y-4 pt-4 border-t border-slate-800">
                <h3 className="font-display text-sm font-semibold text-white">
                  Comentários ({comments.length})
                </h3>
                <form onSubmit={handleAddComment} className="flex gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Escreva uma palavra de edificação..."
                    className="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    aria-label="Enviar comentário"
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
                <div className="space-y-3">
                  {comments.map((c) => (
                    <div key={c.id} className="flex gap-3 p-3 rounded-xl bg-slate-900/60">
                      <div className="w-8 h-8 rounded-full overflow-hidden shrink-0">
                        <SafeImage
                          src={c.authorAvatarUrl}
                          alt={c.authorDisplayName}
                          fallbackLabel={c.authorDisplayName}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs font-semibold text-white">{c.authorDisplayName}</div>
                        <p className="text-xs text-slate-300 leading-relaxed">{c.content}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {reportTarget && (
        <ReportModal
          targetType="post"
          targetId={reportTarget.id}
          targetLabel={reportTarget.label}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
}
