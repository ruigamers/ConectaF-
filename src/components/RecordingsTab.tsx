import { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  Globe,
  Lock,
  Mic,
  Play,
  Share2,
  ShieldOff,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { apiFetch, withAuthQuery } from '../services/api';
import type { RecordingItem, User } from '../types';

interface RecordingsTabProps {
  profileUserId: string;
  currentUser: User;
  initialRecordingId?: string | null;
  initialShareToken?: string | null;
}

export function RecordingsTab({
  profileUserId,
  currentUser,
  initialRecordingId,
  initialShareToken,
}: RecordingsTabProps) {
  const [subTab, setSubTab] = useState<'all' | 'private' | 'public'>('all');
  const [recordings, setRecordings] = useState<RecordingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<RecordingItem | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);

  const loadRecordings = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ recordings: RecordingItem[] }>(
        `/api/recordings?ownerId=${profileUserId}&tab=${subTab}`
      );
      setRecordings(res.recordings);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecordings();
  }, [profileUserId, subTab]);

  useEffect(() => {
    if (initialRecordingId) {
      const q = initialShareToken ? `?shareToken=${encodeURIComponent(initialShareToken)}` : '';
      apiFetch<{ recording: RecordingItem }>(`/api/recordings/${initialRecordingId}${q}`)
        .then((res) => setSelected(res.recording))
        .catch(() => {});
    }
  }, [initialRecordingId, initialShareToken]);

  const handleToggleVisibility = async (rec: RecordingItem) => {
    const nextVis = rec.visibility === 'private' ? 'public' : 'private';
    await apiFetch(`/api/recordings/${rec.id}`, {
      method: 'PUT',
      body: JSON.stringify({ visibility: nextVis }),
    });
    if (selected?.id === rec.id) {
      setSelected({ ...rec, visibility: nextVis });
    }
    await loadRecordings();
  };

  const handleGenerateShareLink = async (rec: RecordingItem) => {
    const res = await apiFetch<{ shareToken: string }>(`/api/recordings/${rec.id}`, {
      method: 'PUT',
      body: JSON.stringify({ action: 'create_share_link' }),
    });
    const url = `${window.location.origin}/?recordingId=${rec.id}&shareToken=${res.shareToken}`;
    await navigator.clipboard.writeText(url);
    setSelected((prev) => (prev ? { ...prev, shareToken: res.shareToken } : null));
    setStatusMsg('Link seguro com controle de acesso copiado!');
    setTimeout(() => setStatusMsg(''), 3500);
    await loadRecordings();
  };

  const handleRevokeShareLink = async (rec: RecordingItem) => {
    await apiFetch(`/api/recordings/${rec.id}`, {
      method: 'PUT',
      body: JSON.stringify({ action: 'revoke_share_link' }),
    });
    setSelected((prev) => (prev ? { ...prev, shareToken: null } : null));
    setStatusMsg('Link compartilhado revogado imediatamente.');
    setTimeout(() => setStatusMsg(''), 3500);
    await loadRecordings();
  };

  const handleDelete = async (recId: string) => {
    await apiFetch(`/api/recordings/${recId}`, { method: 'DELETE' });
    setSelected(null);
    await loadRecordings();
  };

  const handleGenerateSummary = async (rec: RecordingItem) => {
    setAiLoading(true);
    setStatusMsg('');
    try {
      const res = await apiFetch<{ transcript: string; summary: RecordingItem['aiSummary'] }>(
        `/api/recordings/${rec.id}/ai-summary`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setSelected((prev) =>
        prev ? { ...prev, transcript: res.transcript, aiSummary: res.summary } : null
      );
      await loadRecordings();
    } catch (err: any) {
      setStatusMsg(err?.message || 'Não foi possível gerar o resumo por IA.');
    } finally {
      setAiLoading(false);
    }
  };

  const seekTo = (sec: number) => {
    if (mediaRef.current) {
      mediaRef.current.currentTime = sec;
      mediaRef.current.play().catch(() => {});
    }
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const shareUrlFor = (rec: RecordingItem) =>
    rec.shareToken
      ? `${window.location.origin}/?recordingId=${rec.id}&shareToken=${rec.shareToken}`
      : `${window.location.origin}/?recordingId=${rec.id}`;

  return (
    <div className="space-y-6">
      {/* Mandatory 3 Sub-Tabs: GRAVADOS, PRIVADOS, PÚBLICOS */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800 w-fit">
        {[
          { id: 'all', label: 'GRAVADOS' },
          { id: 'private', label: 'PRIVADOS' },
          { id: 'public', label: 'PÚBLICOS' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as any)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
              subTab === t.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid sm:grid-cols-2 gap-4">
          {[1, 2].map((k) => (
            <div key={k} className="h-36 rounded-xl bg-slate-900/60 animate-pulse" />
          ))}
        </div>
      ) : recordings.length === 0 ? (
        <div className="p-10 rounded-2xl bg-slate-900/40 border border-slate-800 text-center space-y-2">
          <Video className="w-7 h-7 text-blue-400 mx-auto" />
          <h3 className="font-display font-semibold text-base text-white">
            Nenhuma gravação nesta aba
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            As gravações de chamadas em canais autorizadas por todos os participantes aparecem aqui, sempre privadas por padrão.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {recordings.map((rec) => (
            <div
              key={rec.id}
              className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-blue-500/40 transition-colors flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    {rec.mediaType === 'audio' ? (
                      <Mic className="w-3.5 h-3.5 text-amber-300" />
                    ) : (
                      <Video className="w-3.5 h-3.5 text-blue-400" />
                    )}
                    <span>{rec.channelName || 'Canal'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    {rec.visibility === 'private' ? (
                      <>
                        <Lock className="w-3 h-3 text-amber-300" />
                        <span>Privado</span>
                      </>
                    ) : (
                      <>
                        <Globe className="w-3 h-3 text-emerald-400" />
                        <span>Público</span>
                      </>
                    )}
                  </span>
                </div>

                <h3 className="font-display font-bold text-base text-white">{rec.title}</h3>
                <p className="text-xs text-slate-400 tabular-nums">
                  Duração: {formatDuration(rec.durationSec)} · Autorizado por:{' '}
                  {rec.authorizedBy.join(', ') || rec.ownerDisplayName}
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800/70">
                <button
                  type="button"
                  onClick={() => setSelected(rec)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Abrir gravação</span>
                </button>
                <a
                  href={withAuthQuery(`${rec.streamUrl}${rec.streamUrl.includes('?') ? '&' : '?'}download=1`)}
                  className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white px-2.5 py-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar</span>
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Recording Detail, Player, Share & AI Summary Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
          aria-label={selected.title}
        >
          <div className="cf-surface-elevated rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">{selected.title}</h2>
                <p className="text-xs text-slate-400">
                  Canal: {selected.channelName || 'Comunidade'} · Autorizado por:{' '}
                  {selected.authorizedBy.join(', ') || selected.ownerDisplayName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-2 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selected.mediaType === 'audio' ? (
              <audio
                ref={mediaRef as React.RefObject<HTMLAudioElement>}
                controls
                src={withAuthQuery(selected.streamUrl)}
                className="w-full"
              />
            ) : (
              <video
                ref={mediaRef as React.RefObject<HTMLVideoElement>}
                controls
                playsInline
                src={withAuthQuery(selected.streamUrl)}
                className="w-full max-h-96 rounded-xl bg-black"
              />
            )}

            {statusMsg && <p className="text-xs text-blue-300">{statusMsg}</p>}

            {/* Controls & Sharing */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => handleGenerateSummary(selected)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{aiLoading ? 'Resumindo com IA...' : 'Gerar resumo por IA'}</span>
                </button>

                <a
                  href={withAuthQuery(`${selected.streamUrl}${selected.streamUrl.includes('?') ? '&' : '?'}download=1`)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar arquivo</span>
                </a>
              </div>

              {selected.ownerId === currentUser.id && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleVisibility(selected)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white"
                  >
                    {selected.visibility === 'private' ? (
                      <>
                        <Globe className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Tornar pública</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5 text-amber-300" />
                        <span>Tornar privada</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(selected.id)}
                    className="p-2 rounded-xl text-red-300 hover:bg-red-950/40"
                    aria-label="Excluir gravação"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Secure Link & External Sharing */}
            <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-blue-400" />
                  <span>Compartilhamento com controle de acesso</span>
                </span>
                {selected.ownerId === currentUser.id && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateShareLink(selected)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{selected.shareToken ? 'Copiar link seguro' : 'Gerar link seguro'}</span>
                    </button>
                    {selected.shareToken && (
                      <button
                        type="button"
                        onClick={() => handleRevokeShareLink(selected)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-950/50 hover:bg-red-900/50 text-xs text-red-300"
                      >
                        <ShieldOff className="w-3 h-3" />
                        <span>Revogar link</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {(selected.visibility === 'public' || selected.shareToken) && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`Confira esta gravação no ConectaFé: ${shareUrlFor(selected)}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-950/50 border border-emerald-800/50 text-emerald-300 hover:bg-emerald-900/40"
                  >
                    WhatsApp <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrlFor(selected))}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-950/50 border border-blue-800/50 text-blue-300 hover:bg-blue-900/40"
                  >
                    Facebook <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>

            {/* AI Summary Panel */}
            {selected.aiSummary && (
              <div className="p-5 rounded-xl bg-blue-950/25 border border-blue-800/40 space-y-4">
                <h3 className="font-display text-base font-bold text-white">
                  Resumo Inteligente da Gravação
                </h3>

                <div className="grid sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <div className="font-semibold text-blue-300">Assuntos principais</div>
                    <ul className="list-disc list-inside text-slate-200 space-y-1">
                      {selected.aiSummary.mainTopics.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-amber-300">Versículos mencionados</div>
                    {selected.aiSummary.bibleVerses.length === 0 ? (
                      <p className="text-slate-400">Nenhum versículo identificado com segurança.</p>
                    ) : (
                      <ul className="list-disc list-inside text-slate-200 space-y-1">
                        {selected.aiSummary.bibleVerses.map((v, i) => (
                          <li key={i}>{v}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-200">Ensinamentos compartilhados</div>
                    <ul className="list-disc list-inside text-slate-300 space-y-1">
                      {selected.aiSummary.teachings.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-200">Conclusões</div>
                    <ul className="list-disc list-inside text-slate-300 space-y-1">
                      {selected.aiSummary.conclusions.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {selected.aiSummary.keyMoments?.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-800/70">
                    <div className="text-xs font-semibold text-white">
                      Momentos importantes (clique para ir ao trecho)
                    </div>
                    <div className="space-y-1.5">
                      {selected.aiSummary.keyMoments.map((m, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => seekTo(m.timestampSec)}
                          className="w-full p-2.5 rounded-lg bg-slate-900/80 hover:bg-blue-950/50 border border-slate-800 text-left flex items-start gap-3 text-xs"
                        >
                          <span className="font-mono text-amber-300 shrink-0">
                            {formatDuration(m.timestampSec)}
                          </span>
                          <div>
                            <div className="font-semibold text-white">{m.label}</div>
                            <div className="text-slate-400">{m.summary}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
