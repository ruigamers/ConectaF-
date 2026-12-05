import { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { apiFetch } from '../services/api';

interface ReportModalProps {
  targetType: 'post' | 'video' | 'channel' | 'user';
  targetId: string;
  targetLabel: string;
  onClose: () => void;
  onReported?: () => void;
}

const REPORT_REASONS = [
  'Conteúdo impróprio ou ofensivo',
  'Desrespeito ou discurso de ódio',
  'Spam ou fraude',
  'Material contrário aos princípios da comunidade',
  'Outro motivo',
];

export function ReportModal({
  targetType,
  targetId,
  targetLabel,
  onClose,
  onReported,
}: ReportModalProps) {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType, targetId, reason, details }),
      });
      setDone(true);
      onReported?.();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível enviar a denúncia.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Denunciar conteúdo"
    >
      <div className="cf-surface-elevated rounded-2xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-amber-300">
            <Flag className="w-4 h-4" />
            <h2 className="font-display text-lg font-bold text-white">Enviar denúncia</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela de denúncia"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {done ? (
          <div className="space-y-4">
            <p className="text-sm text-emerald-300 bg-emerald-950/40 border border-emerald-700/50 rounded-xl p-4">
              Sua denúncia sobre &ldquo;{targetLabel}&rdquo; foi registrada e enviada para análise da
              moderação.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-blue-600 text-xs font-semibold text-white"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs text-slate-400">
              Item denunciado: <span className="text-slate-200 font-medium">{targetLabel}</span>
            </p>

            <div>
              <label htmlFor="rep-reason" className="block text-xs font-medium text-slate-300 mb-1">
                Motivo principal
              </label>
              <select
                id="rep-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rep-details" className="block text-xs font-medium text-slate-300 mb-1">
                Detalhes adicionais (opcional)
              </label>
              <textarea
                id="rep-details"
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Descreva o contexto para ajudar a moderação..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white"
              />
            </div>

            {error && <p className="text-xs text-red-400">{error}</p>}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs text-slate-300 hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white disabled:opacity-60"
              >
                {submitting ? 'Enviando...' : 'Confirmar denúncia'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
