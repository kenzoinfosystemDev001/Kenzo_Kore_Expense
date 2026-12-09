import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCw, Maximize2, Download, Loader2, ExternalLink } from 'lucide-react';
import { downloadFileAutomatically } from '../utils/downloadHelper';

/** True when the URL clearly points at a PDF (file extension or data URI mime type). */
export const isPdfUrl = (url?: string) =>
  !!url && (url.toLowerCase().split('?')[0].endsWith('.pdf') || url.startsWith('data:application/pdf'));

/** Turn a data: URI into a blob: URL (browsers refuse to render data: PDFs in frames). */
const dataUriToBlobUrl = (dataUri: string) => {
  const [head, body] = dataUri.split(',');
  const mime = head.match(/data:([^;]+)/)?.[1] || 'application/octet-stream';
  const bytes = head.includes(';base64') ? atob(body) : decodeURIComponent(body);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return URL.createObjectURL(new Blob([arr], { type: mime }));
};

interface ReceiptViewerProps {
  url: string;
  title?: string;
  onClose: () => void;
}

/**
 * Full-screen viewer for receipts: zoomable/rotatable images and an inline PDF reader,
 * so admins can inspect bills without downloading them.
 */
export const ReceiptViewer: React.FC<ReceiptViewerProps> = ({ url, title = 'Receipt', onClose }) => {
  const [kind, setKind] = useState<'image' | 'pdf' | null>(isPdfUrl(url) ? 'pdf' : null);
  const [src, setSrc] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  // Resolve the URL into something we can render inline
  useEffect(() => {
    let objectUrl = '';
    let cancelled = false;

    const resolve = async () => {
      try {
        if (url.startsWith('data:')) {
          const pdf = url.startsWith('data:application/pdf');
          setKind(pdf ? 'pdf' : 'image');
          if (pdf) {
            objectUrl = dataUriToBlobUrl(url);
            setSrc(objectUrl);
          } else {
            setSrc(url);
          }
          return;
        }
        if (url.startsWith('blob:')) {
          setKind(prev => prev || 'image');
          setSrc(url);
          return;
        }
        // Remote file: fetch it so PDFs render inline instead of being force-downloaded
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setKind(blob.type === 'application/pdf' || isPdfUrl(url) ? 'pdf' : 'image');
        setSrc(objectUrl);
      } catch {
        // CORS or network issue: fall back to the original URL
        if (!cancelled) {
          setKind(isPdfUrl(url) ? 'pdf' : 'image');
          setSrc(url);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    resolve().finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);

  // Keyboard shortcuts: Esc closes, +/- zoom, 0 resets
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (kind !== 'image') return;
      if (e.key === '+' || e.key === '=') setScale(s => Math.min(s + 0.25, 6));
      if (e.key === '-') setScale(s => Math.max(s - 0.25, 0.25));
      if (e.key === '0') reset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [kind, onClose]);

  const reset = () => {
    setScale(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const onWheel = (e: React.WheelEvent) => {
    if (kind !== 'image') return;
    setScale(s => Math.min(Math.max(s + (e.deltaY < 0 ? 0.15 : -0.15), 0.25), 6));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (kind !== 'image') return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    setOffset({ x: drag.current.ox + e.clientX - drag.current.x, y: drag.current.oy + e.clientY - drag.current.y });
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const toolBtn =
    'p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-gray-200 hover:text-white transition cursor-pointer';

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`${title} viewer`}
    >
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-[#090A0F]/90">
        <span className="text-sm font-semibold text-white truncate">{title}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {kind === 'image' && (
            <>
              <button type="button" className={toolBtn} title="Zoom out (-)" onClick={() => setScale(s => Math.max(s - 0.25, 0.25))}>
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs text-gray-300 w-12 text-center tabular-nums">{Math.round(scale * 100)}%</span>
              <button type="button" className={toolBtn} title="Zoom in (+)" onClick={() => setScale(s => Math.min(s + 0.25, 6))}>
                <ZoomIn className="w-4 h-4" />
              </button>
              <button type="button" className={toolBtn} title="Rotate" onClick={() => setRotation(r => (r + 90) % 360)}>
                <RotateCw className="w-4 h-4" />
              </button>
              <button type="button" className={toolBtn} title="Fit to screen (0)" onClick={reset}>
                <Maximize2 className="w-4 h-4" />
              </button>
            </>
          )}
          {src && (
            <a href={src} target="_blank" rel="noopener noreferrer" className={toolBtn} title="Open in new tab">
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
          <button
            type="button"
            className={toolBtn}
            title="Download"
            onClick={() => downloadFileAutomatically(url, `${title.replace(/\s+/g, '_')}_Receipt`)}
          >
            <Download className="w-4 h-4" />
          </button>
          <button type="button" className={`${toolBtn} ml-2`} title="Close (Esc)" onClick={onClose}>
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div
        className={`flex-1 overflow-hidden flex items-center justify-center ${kind === 'image' ? (scale > 1 ? 'cursor-grab active:cursor-grabbing' : '') : ''}`}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onClick={e => {
          if (e.target === e.currentTarget && kind === 'image' && scale === 1) onClose();
        }}
      >
        {loading || !src ? (
          <Loader2 className="w-8 h-8 text-[#00C8FF] animate-spin" />
        ) : kind === 'pdf' ? (
          <iframe src={src} title={`${title} PDF`} className="w-full h-full bg-white" />
        ) : (
          <img
            src={src}
            alt={title}
            draggable={false}
            className="max-w-[95vw] max-h-[85vh] object-contain select-none transition-transform duration-75"
            style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale}) rotate(${rotation}deg)` }}
          />
        )}
      </div>

      {kind === 'image' && (
        <div className="text-center text-[10px] text-gray-500 py-2">
          Scroll to zoom · drag to move · Esc to close
        </div>
      )}
    </div>
  );
};
