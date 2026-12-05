import { useEffect, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  Music,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, uploadImageFile } from '../services/api';
import type { PostItem, User, WorshipSong } from '../types';
import { SafeImage } from './SafeImage';

interface DevotionalsViewProps {
  currentUser: User;
  onOpenUserProfile: (userId: string) => void;
}

export function DevotionalsView({ currentUser, onOpenUserProfile }: DevotionalsViewProps) {
  const [devotionals, setDevotionals] = useState<PostItem[]>([]);
  const [tab, setTab] = useState<'public' | 'drafts'>('public');
  const [loading, setLoading] = useState(true);

  // Composer / Editor state
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [verseRef, setVerseRef] = useState('');
  const [imageUrl, setImageUrl] = useState('/src/assets/images/devotional_sunrise_cover_1796497606915.jpg');
  const [songs, setSongs] = useState<WorshipSong[]>([]);
  const [aiTopic, setAiTopic] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Viewer modal
  const [selected, setSelected] = useState<PostItem | null>(null);

  const loadDevotionals = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ posts: PostItem[] }>(
        `/api/posts?type=devotional&includeDrafts=${tab === 'drafts' ? '1' : '0'}`
      );
      const list =
        tab === 'drafts'
          ? res.posts.filter((p) => p.status === 'draft' && p.authorId === currentUser.id)
          : res.posts.filter((p) => p.status === 'published');
      setDevotionals(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDevotionals();
  }, [tab]);

  const openNewEditor = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setVerseRef('');
    setImageUrl('/src/assets/images/devotional_sunrise_cover_1796497606915.jpg');
    setSongs([]);
    setAiTopic('');
    setError('');
    setShowEditor(true);
  };

  const openEditEditor = (d: PostItem) => {
    setEditingId(d.id);
    setTitle(d.title);
    setContent(d.content);
    setVerseRef(d.verseRef);
    setImageUrl(d.imageUrl || '/src/assets/images/devotional_sunrise_cover_1796497606915.jpg');
    setSongs(d.musicSuggestions || []);
    setAiTopic('');
    setError('');
    setShowEditor(true);
  };

  const handleAiAssist = async (mode: 'generate' | 'improve') => {
    setError('');
    const input = mode === 'generate' ? aiTopic : content;
    if (!input.trim()) {
      setError(
        mode === 'generate'
          ? 'Escreva um tema para a IA criar o devocional.'
          : 'Escreva um rascunho de texto antes de pedir para a IA melhorar.'
      );
      return;
    }
    setAiLoading(true);
    try {
      const res = await apiFetch<{
        title: string;
        content: string;
        verseRef: string;
        songs: WorshipSong[];
      }>('/api/ai/devotional', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          topicOrDraft: input,
          currentTitle: title,
        }),
      });
      setTitle(res.title);
      setContent(res.content);
      setVerseRef(res.verseRef);
      setSongs(res.songs || []);
    } catch (err: any) {
      setError(err?.message || 'Erro ao consultar assistente de IA.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadImageFile(file, file.name);
    setImageUrl(url);
  };

  const handleSave = async (status: 'published' | 'draft') => {
    setError('');
    if (!content.trim()) {
      setError('O texto do devocional não pode ficar vazio.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        type: 'devotional',
        title,
        content,
        verseRef,
        musicSuggestions: songs,
        imageUrl,
        visibility: status === 'draft' ? 'draft' : 'public',
        status,
      };
      if (editingId) {
        await apiFetch(`/api/posts/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/posts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowEditor(false);
      await loadDevotionals();
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar devocional.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/posts/${id}`, { method: 'DELETE' });
    setSelected(null);
    await loadDevotionals();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8 cf-fade-in">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-2">
          <p className="text-xs font-medium tracking-wider text-amber-300 uppercase">
            Palavra Diária
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
            Devocionais da Comunidade
          </h1>
          <p className="text-sm text-slate-400">
            Leia devocionais públicos de toda a rede ou escreva os seus com apoio editorial inteligente.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewEditor}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Escrever devocional</span>
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800 w-fit">
        <button
          type="button"
          onClick={() => setTab('public')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            tab === 'public' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Devocionais Públicos
        </button>
        <button
          type="button"
          onClick={() => setTab('drafts')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            tab === 'drafts' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          Meus Rascunhos
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-80 rounded-2xl bg-slate-900/60 animate-pulse" />
          ))}
        </div>
      ) : devotionals.length === 0 ? (
        <div className="cf-surface rounded-2xl p-12 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-amber-300 mx-auto" />
          <h2 className="font-display text-lg font-semibold text-white">
            {tab === 'drafts' ? 'Nenhum rascunho salvo' : 'Nenhum devocional publicado'}
          </h2>
          <p className="text-sm text-slate-400">
            Crie seu devocional agora e compartilhe uma palavra de fé.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {devotionals.map((d) => (
            <article
              key={d.id}
              className="cf-surface cf-ps-focus rounded-2xl overflow-hidden flex flex-col justify-between"
            >
              <button
                type="button"
                onClick={() => setSelected(d)}
                className="text-left focus:outline-none flex-1 flex flex-col"
              >
                <div className="relative h-44 w-full overflow-hidden">
                  <SafeImage
                    src={d.imageUrl || '/src/assets/images/devotional_sunrise_cover_1796497606915.jpg'}
                    alt={d.title || 'Devocional'}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#090e1c] via-black/30 to-transparent" />
                </div>
                <div className="p-5 space-y-2.5 flex-1">
                  {d.verseRef && (
                    <div className="text-xs font-semibold text-amber-300">{d.verseRef}</div>
                  )}
                  <h2 className="font-display text-lg font-bold text-white line-clamp-2">
                    {d.title || 'Devocional'}
                  </h2>
                  <p className="text-xs text-slate-300 line-clamp-3 leading-relaxed">{d.content}</p>
                </div>
              </button>

              <div className="px-5 py-3.5 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                <button
                  type="button"
                  onClick={() => onOpenUserProfile(d.authorId)}
                  className="hover:text-white truncate font-medium"
                >
                  {d.authorDisplayName}
                </button>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Heart className="w-3.5 h-3.5" />
                    {d.likesCount}
                  </span>
                  {d.authorId === currentUser.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditEditor(d)}
                        aria-label={`Editar ${d.title}`}
                        className="p-1 text-slate-300 hover:text-blue-300"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(d.id)}
                        aria-label={`Excluir ${d.title}`}
                        className="p-1 text-slate-300 hover:text-red-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* AI Devotional Editor Modal */}
      {showEditor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Editor de Devocional"
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-3xl p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-white">
                {editingId ? 'Editar Devocional' : 'Novo Devocional'}
              </h2>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                aria-label="Fechar editor"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* AI Assistant Panel */}
            <div className="p-4 rounded-xl bg-blue-950/30 border border-blue-800/40 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
                <Sparkles className="w-4 h-4" />
                <span>Assistente Editorial de IA para Devocionais</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  placeholder="Digite um tema (ex: vencer a ansiedade com fé em Filipenses 4)..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => handleAiAssist('generate')}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50"
                >
                  {aiLoading ? 'Gerando...' : 'Gerar devocional'}
                </button>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => handleAiAssist('improve')}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-100 whitespace-nowrap disabled:opacity-50"
                >
                  Melhorar meu texto
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="dev-title" className="block text-xs font-medium text-slate-300 mb-1">
                    Título do devocional
                  </label>
                  <input
                    id="dev-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Título do devocional"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label htmlFor="dev-verse" className="block text-xs font-medium text-slate-300 mb-1">
                    Versículo base
                  </label>
                  <input
                    id="dev-verse"
                    type="text"
                    value={verseRef}
                    onChange={(e) => setVerseRef(e.target.value)}
                    placeholder="ex: Filipenses 4:6-7"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="dev-body" className="block text-xs font-medium text-slate-300 mb-1">
                  Texto do devocional (revise e edite livremente antes de publicar)
                </label>
                <textarea
                  id="dev-body"
                  rows={7}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Escreva a reflexão devocional..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white leading-relaxed focus:outline-none focus:border-blue-500"
                />
              </div>

              {songs.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Music className="w-3.5 h-3.5 text-amber-300" />
                    <span>Louvores sugeridos</span>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {songs.map((s, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">{s.title}</div>
                          <div className="text-[11px] text-slate-400 truncate">{s.artist}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[11px]">
                          <a
                            href={s.youtubeUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-red-300 hover:underline inline-flex items-center gap-0.5"
                          >
                            YouTube <ExternalLink className="w-3 h-3" />
                          </a>
                          <a
                            href={s.letrasUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-300 hover:underline inline-flex items-center gap-0.5"
                          >
                            Letras <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white cursor-pointer">
                  <ImageIcon className="w-4 h-4 text-blue-400" />
                  <span>Alterar banner do devocional</span>
                  <input type="file" accept="image/*" onChange={handleUploadImage} className="sr-only" />
                </label>
              </div>

              {error && <p className="text-xs text-red-400">{error}</p>}

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('draft')}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                >
                  Salvar rascunho
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('published')}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                >
                  {saving ? 'Publicando...' : 'Publicar devocional'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Devotional Reader Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label={selected.title || 'Devocional'}
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="relative h-52 w-full overflow-hidden">
              <SafeImage
                src={selected.imageUrl || '/src/assets/images/devotional_sunrise_cover_1796497606915.jpg'}
                alt={selected.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0b1120] via-black/40 to-transparent" />
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Fechar leitura"
                className="absolute top-4 right-4 p-2 rounded-full bg-black/60 text-white hover:bg-black/80"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 sm:p-8 space-y-5">
              {selected.verseRef && (
                <div className="text-sm font-semibold text-amber-300">{selected.verseRef}</div>
              )}
              <h2 className="font-display text-2xl font-bold text-white">{selected.title}</h2>
              <div className="text-xs text-slate-400">
                Por {selected.authorDisplayName} · @{selected.authorUsername}
              </div>
              <div className="text-sm sm:text-base text-slate-200 leading-relaxed whitespace-pre-line">
                {selected.content}
              </div>

              {selected.musicSuggestions?.length > 0 && (
                <div className="pt-4 border-t border-slate-800 space-y-2.5">
                  <h3 className="text-xs font-semibold text-slate-300">Louvores recomendados</h3>
                  {selected.musicSuggestions.map((s, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">{s.title}</div>
                        <div className="text-[11px] text-slate-400">{s.artist}</div>
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <a
                          href={s.youtubeUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-red-300 hover:underline inline-flex items-center gap-1"
                        >
                          YouTube <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={s.letrasUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-300 hover:underline inline-flex items-center gap-1"
                        >
                          Letras <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
