import { useEffect, useRef, useState } from 'react';
import { Check, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';

interface ImageCropModalProps {
  title: string;
  aspect: 'square' | 'banner';
  initialImageUrl?: string;
  onClose: () => void;
  onSaveBlob: (blob: Blob) => Promise<void>;
}

export function ImageCropModal({
  title,
  aspect,
  initialImageUrl,
  onClose,
  onSaveBlob,
}: ImageCropModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const canvasW = aspect === 'square' ? 360 : 540;
  const canvasH = aspect === 'square' ? 360 : 180;

  useEffect(() => {
    if (!initialImageUrl) return;
    let cancelled = false;

    const loadImg = (withCors: boolean) => {
      const img = new Image();
      if (withCors) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        if (cancelled) return;
        setImgEl(img);
        setZoom(1);
        setOffset({ x: 0, y: 0 });
        setError('');
      };
      img.onerror = () => {
        if (cancelled) return;
        if (withCors) {
          loadImg(false);
        } else {
          setError('Não foi possível carregar a imagem atual. Escolha uma foto do seu dispositivo.');
        }
      };
      img.src = initialImageUrl;
    };

    loadImg(true);
    return () => {
      cancelled = true;
    };
  }, [initialImageUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, canvasW, canvasH);

    if (imgEl) {
      const baseScale = Math.max(canvasW / imgEl.width, canvasH / imgEl.height);
      const scale = baseScale * zoom;
      const drawW = imgEl.width * scale;
      const drawH = imgEl.height * scale;
      const dx = (canvasW - drawW) / 2 + offset.x;
      const dy = (canvasH - drawH) / 2 + offset.y;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgEl, dx, dy, drawW, drawH);
    }

    // Subtle framing grid
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, canvasW - 1, canvasH - 1);
  }, [imgEl, zoom, offset, canvasW, canvasH]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setImgEl(img);
        setZoom(1);
        setOffset({ x: 0, y: 0 });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    setDragging(true);
    dragStart.current = { x: e.clientX - offset.x, y: e.clientY - offset.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    setOffset({
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y,
    });
  };

  const handlePointerUp = () => setDragging(false);

  const handleSave = async () => {
    if (!imgEl) {
      setError('Selecione uma imagem primeiro.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const outCanvas = document.createElement('canvas');
      outCanvas.width = aspect === 'square' ? 512 : 1440;
      outCanvas.height = aspect === 'square' ? 512 : 480;
      const ctx = outCanvas.getContext('2d');
      if (!ctx) throw new Error('Canvas indisponível.');

      const ratio = outCanvas.width / canvasW;
      const baseScale = Math.max(outCanvas.width / imgEl.width, outCanvas.height / imgEl.height);
      const scale = baseScale * zoom;
      const drawW = imgEl.width * scale;
      const drawH = imgEl.height * scale;
      const dx = (outCanvas.width - drawW) / 2 + offset.x * ratio;
      const dy = (outCanvas.height - drawH) / 2 + offset.y * ratio;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgEl, dx, dy, drawW, drawH);

      let blob: Blob | null = null;
      try {
        blob = await new Promise<Blob | null>((resolve) =>
          outCanvas.toBlob((b) => resolve(b), 'image/png', 0.95)
        );
      } catch {
        throw new Error(
          'Esta imagem externa bloqueia edição direta no navegador. Selecione uma foto do seu aparelho usando "Escolher foto".'
        );
      }
      if (!blob) throw new Error('Falha ao processar recorte.');
      await onSaveBlob(blob);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Erro ao salvar imagem.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="cf-surface-elevated rounded-2xl w-full max-w-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-display font-semibold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar editor de imagem"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-4">
          <div className="overflow-hidden rounded-xl border border-slate-700/70 bg-[#05070d] max-w-full">
            <canvas
              ref={canvasRef}
              width={canvasW}
              height={canvasH}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              className="cursor-grab active:cursor-grabbing touch-none max-w-full h-auto block"
            />
          </div>
          <p className="text-xs text-slate-400">
            Arraste a imagem para ajustar o enquadramento sem distorcer as proporções.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-medium text-white cursor-pointer transition-colors">
            <Upload className="w-4 h-4 text-blue-400" />
            <span>Escolher foto</span>
            <input type="file" accept="image/*" onChange={handleFileChange} className="sr-only" />
          </label>

          <div className="flex items-center gap-3 flex-1 min-w-[200px] max-w-xs">
            <ZoomOut className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Ajustar zoom da imagem"
              className="w-full accent-blue-500"
            />
            <ZoomIn className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
        </div>

        {error && <p className="text-sm text-red-400">{error}</p>}

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-white/5 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !imgEl}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>{saving ? 'Salvando...' : 'Salvar enquadramento'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
