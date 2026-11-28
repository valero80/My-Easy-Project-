import React, { useEffect, useMemo, useState } from 'react';
import { FileCheck2, FileText, Image as ImageIcon, ShieldCheck } from 'lucide-react';

export interface DossierFileThumbnailItem {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  category: 'site_photo' | 'technical_pdf' | 'meeting_minutes' | 'hse_quality_report';
  projectName: string;
  subfolderName: string;
  fileSizeKb: number;
  dataUrl: string;
  notesOrMinutesSummary?: string;
  uploadedAt: string;
}

interface DossierFileThumbnailProps {
  item: DossierFileThumbnailItem;
  variant?: 'card' | 'mini';
  onClick?: () => void;
}

function formatThumbSize(kb: number): string {
  const safe = Math.max(0, Number(kb) || 0);
  if (safe >= 1024) return `${(safe / 1024).toFixed(1)} Mo`;
  return `${Math.round(safe)} Ko`;
}

function extractTextSnippetFromDataUrl(item: DossierFileThumbnailItem): string[] {
  const rawNotes = (item.notesOrMinutesSummary || '').trim();
  if (rawNotes) {
    return rawNotes
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^=+$/.test(l) && !/^-+$/.test(l))
      .slice(0, 6);
  }
  if (item.dataUrl && item.dataUrl.startsWith('data:text/plain')) {
    try {
      const commaIdx = item.dataUrl.indexOf(',');
      if (commaIdx !== -1) {
        const decoded = decodeURIComponent(item.dataUrl.slice(commaIdx + 1));
        return decoded
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l && !/^=+$/.test(l) && !/^-+$/.test(l))
          .slice(0, 6);
      }
    } catch {
      // ignore
    }
  }
  return [];
}

function isPdfDocument(item: DossierFileThumbnailItem): boolean {
  const mime = (item.mimeType || '').toLowerCase();
  const name = (item.fileName || '').toLowerCase();
  return (
    mime === 'application/pdf' ||
    name.endsWith('.pdf') ||
    (item.dataUrl || '').startsWith('data:application/pdf') ||
    item.category === 'technical_pdf'
  );
}

function isRealBinaryPdfDataUrl(item: DossierFileThumbnailItem): boolean {
  return Boolean(
    item.dataUrl &&
      (item.dataUrl.startsWith('data:application/pdf') ||
        (item.mimeType === 'application/pdf' && item.dataUrl.startsWith('blob:')))
  );
}

function renderDocumentCanvasThumbnail(item: DossierFileThumbnailItem): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    const width = 440;
    const height = 276;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const isPdf = isPdfDocument(item);
    const isMinutes = item.category === 'meeting_minutes';
    const isQhse = item.category === 'hse_quality_report';

    const accent = isPdf
      ? '#DC2626'
      : isMinutes
        ? '#D97706'
        : isQhse
          ? '#7C3AED'
          : '#2563EB';
    const accentSoft = isPdf
      ? '#FEF2F2'
      : isMinutes
        ? '#FFFBEB'
        : isQhse
          ? '#F5F3FF'
          : '#EFF6FF';
    const docTag = isPdf
      ? 'PDF'
      : isMinutes
        ? 'PV / CR'
        : isQhse
          ? 'QHSE'
          : 'DOC';

    // Desk / mat background
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, 0, width, height);

    // Subtle blueprint drafting grid for technical PDFs
    if (isPdf) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < width; gx += 22) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, height);
        ctx.stroke();
      }
      for (let gy = 0; gy < height; gy += 22) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(width, gy);
        ctx.stroke();
      }
    }

    // Back stacked sheet (depth cue)
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(66, 22, width - 124, height - 30);

    // Main A4 document sheet with folded corner
    const sheetX = 56;
    const sheetY = 14;
    const sheetW = width - 112;
    const sheetH = height - 22;
    const foldSize = 26;

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(sheetX, sheetY);
    ctx.lineTo(sheetX + sheetW - foldSize, sheetY);
    ctx.lineTo(sheetX + sheetW, sheetY + foldSize);
    ctx.lineTo(sheetX + sheetW, sheetY + sheetH);
    ctx.lineTo(sheetX, sheetY + sheetH);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Corner fold triangle
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(sheetX + sheetW - foldSize, sheetY);
    ctx.lineTo(sheetX + sheetW - foldSize, sheetY + foldSize);
    ctx.lineTo(sheetX + sheetW, sheetY + foldSize);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Header band inside sheet
    ctx.fillStyle = accent;
    ctx.fillRect(sheetX, sheetY, sheetW - foldSize, 8);

    // Format tag stamp
    ctx.fillStyle = accentSoft;
    ctx.fillRect(sheetX + 16, sheetY + 20, 62, 22);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.strokeRect(sheetX + 16, sheetY + 20, 62, 22);
    ctx.fillStyle = accent;
    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(docTag, sheetX + 24, sheetY + 35);

    // File size & date top-right
    ctx.fillStyle = '#64748B';
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    const metaRight = `${formatThumbSize(item.fileSizeKb)} · ${new Date(
      item.uploadedAt
    ).toLocaleDateString('fr-FR')}`;
    ctx.fillText(metaRight, sheetX + 90, sheetY + 35);

    // Document Title on the sheet
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    const cleanTitle = (item.title || item.fileName || 'Document').slice(0, 38);
    ctx.fillText(
      cleanTitle + ((item.title || '').length > 38 ? '…' : ''),
      sheetX + 16,
      sheetY + 62
    );

    // Project subtitle
    ctx.fillStyle = '#475569';
    ctx.font = '600 10.5px system-ui, -apple-system, sans-serif';
    const projLine = `${item.projectName} · ${item.subfolderName}`.slice(0, 48);
    ctx.fillText(projLine, sheetX + 16, sheetY + 79);

    // Hairline divider
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sheetX + 16, sheetY + 90);
    ctx.lineTo(sheetX + sheetW - 16, sheetY + 90);
    ctx.stroke();

    const snippets = extractTextSnippetFromDataUrl(item);

    if (snippets.length > 0) {
      ctx.fillStyle = '#334155';
      ctx.font = '400 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      snippets.slice(0, 6).forEach((line, idx) => {
        const y = sheetY + 109 + idx * 18;
        if (y < sheetY + sheetH - 28) {
          const clipped = line.slice(0, 46) + (line.length > 46 ? '…' : '');
          ctx.fillText(clipped, sheetX + 16, y);
        }
      });
    } else if (isPdf) {
      // Miniature technical schematic preview inside PDF page
      const boxX = sheetX + 18;
      const boxY = sheetY + 102;
      const boxW = sheetW - 36;
      const boxH = 88;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      // Technical schematic lines
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(boxX + 16, boxY + 16, 94, 54);
      ctx.strokeRect(boxX + 124, boxY + 16, boxW - 140, 24);
      ctx.strokeRect(boxX + 124, boxY + 46, boxW - 140, 24);
      ctx.beginPath();
      ctx.moveTo(boxX + 110, boxY + 32);
      ctx.lineTo(boxX + 124, boxY + 32);
      ctx.moveTo(boxX + 110, boxY + 58);
      ctx.lineTo(boxX + 124, boxY + 58);
      ctx.stroke();

      // Dimension lines below
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(sheetX + 18, sheetY + 202, sheetW - 86, 6);
      ctx.fillRect(sheetX + 18, sheetY + 214, sheetW - 130, 6);
    } else {
      // Structured miniature text lines
      const lineWidths = [0.88, 0.95, 0.78, 0.92, 0.65, 0.84];
      lineWidths.forEach((ratio, idx) => {
        ctx.fillStyle = idx % 3 === 0 ? '#94A3B8' : '#CBD5E1';
        ctx.fillRect(sheetX + 16, sheetY + 106 + idx * 17, (sheetW - 32) * ratio, 7);
      });
    }

    // Bottom footer filename bar
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(sheetX + 1, sheetY + sheetH - 24, sheetW - 2, 23);
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(sheetX + 1, sheetY + sheetH - 24);
    ctx.lineTo(sheetX + sheetW - 1, sheetY + sheetH - 24);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    const fileLabel = (item.fileName || item.title).slice(0, 44);
    ctx.fillText(fileLabel, sheetX + 14, sheetY + sheetH - 9);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export const DossierFileThumbnail: React.FC<DossierFileThumbnailProps> = ({
  item,
  variant = 'card',
  onClick,
}) => {
  const isImage = (item.mimeType || '').startsWith('image/');
  const isSvg = (item.mimeType || '').toLowerCase().includes('svg');
  const isPdf = isPdfDocument(item);
  const hasRealPdfBinary = isRealBinaryPdfDataUrl(item);

  const [generatedImageThumb, setGeneratedImageThumb] = useState<string | null>(null);
  const [imageDimensions, setImageDimensions] = useState<string | null>(null);
  const [imageError, setImageError] = useState<boolean>(false);

  // Generate downscaled canvas thumbnail for raster images to accelerate grid rendering and capture dimensions
  useEffect(() => {
    setImageError(false);
    setGeneratedImageThumb(null);
    setImageDimensions(null);

    if (!isImage || !item.dataUrl || isSvg) return;

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setImageDimensions(`${img.naturalWidth}×${img.naturalHeight}`);
      }
      try {
        const targetW = variant === 'mini' ? 96 : 440;
        const targetH = variant === 'mini' ? 96 : 276;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Center-crop cover draw
        const srcRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
        const dstRatio = targetW / targetH;
        let sx = 0;
        let sy = 0;
        let sw = img.naturalWidth;
        let sh = img.naturalHeight;
        if (srcRatio > dstRatio) {
          sw = img.naturalHeight * dstRatio;
          sx = (img.naturalWidth - sw) / 2;
        } else {
          sh = img.naturalWidth / dstRatio;
          sy = (img.naturalHeight - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        if (!cancelled) setGeneratedImageThumb(dataUrl);
      } catch {
        // Fallback to raw image dataUrl
      }
    };
    img.onerror = () => {
      if (!cancelled) setImageError(true);
    };
    img.src = item.dataUrl;

    return () => {
      cancelled = true;
    };
  }, [isImage, isSvg, item.dataUrl, variant]);

  // Generate canvas document miniature for PDFs & structured documents
  const generatedDocThumb = useMemo(() => {
    if (isImage) return null;
    return renderDocumentCanvasThumbnail(item);
  }, [isImage, item]);

  const extensionLabel = useMemo(() => {
    const extMatch = (item.fileName || '').match(/\.([a-z0-9]{2,5})$/i);
    if (extMatch) return extMatch[1].toUpperCase();
    if (isPdf) return 'PDF';
    if (isImage) return 'IMG';
    return 'DOC';
  }, [item.fileName, isImage, isPdf]);

  if (variant === 'mini') {
    const miniSrc = isImage ? generatedImageThumb || item.dataUrl : generatedDocThumb;
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer relative group"
        title={`Aperçu : ${item.title}`}
      >
        {miniSrc && !imageError ? (
          <img
            src={miniSrc}
            alt={item.title}
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
            className="w-full h-full object-cover"
          />
        ) : isImage ? (
          <ImageIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
        ) : isPdf ? (
          <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400" />
        ) : item.category === 'hse_quality_report' ? (
          <ShieldCheck className="w-4 h-4 text-violet-600 dark:text-violet-400" />
        ) : (
          <FileCheck2 className="w-4 h-4 text-amber-600 dark:text-amber-400" />
        )}
      </button>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick?.();
        }
      }}
      aria-label={`Ouvrir l'aperçu de ${item.title}`}
      className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      {isImage && item.dataUrl && !imageError ? (
        <img
          src={generatedImageThumb || item.dataUrl}
          alt={item.title}
          referrerPolicy="no-referrer"
          onError={() => setImageError(true)}
          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
        />
      ) : generatedDocThumb ? (
        <>
          <img
            src={generatedDocThumb}
            alt={`Vignette ${item.title}`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
          {hasRealPdfBinary && (
            <iframe
              src={`${item.dataUrl}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
              title={`Aperçu PDF ${item.title}`}
              tabIndex={-1}
              className="absolute inset-0 w-full h-full border-0 pointer-events-none bg-transparent"
            />
          )}
        </>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400">
          {isImage ? (
            <ImageIcon className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
          ) : isPdf ? (
            <FileText className="w-8 h-8 text-rose-600 dark:text-rose-400" />
          ) : item.category === 'hse_quality_report' ? (
            <ShieldCheck className="w-8 h-8 text-violet-600 dark:text-violet-400" />
          ) : (
            <FileCheck2 className="w-8 h-8 text-amber-600 dark:text-amber-400" />
          )}
          <span className="text-[11px] font-medium text-center line-clamp-2 max-w-[220px]">
            {item.fileName || item.title}
          </span>
        </div>
      )}

      {/* Measured contrast scrim for crisp bottom format & dimension telemetry */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent px-3 py-2 flex items-end justify-between gap-2">
        <span className="text-[10px] font-mono font-semibold text-white tracking-wide">
          {extensionLabel}
          {imageDimensions ? ` · ${imageDimensions}` : ''}
        </span>
        <span className="text-[10px] font-mono tabular-nums text-slate-200">
          {formatThumbSize(item.fileSizeKb)}
        </span>
      </div>

      {/* Subtle hover affordance */}
      <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/15 transition-colors duration-150 flex items-center justify-center">
        <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 px-3 py-1.5 rounded-md bg-slate-950/85 text-white text-[11px] font-semibold">
          Ouvrir l&apos;aperçu
        </span>
      </div>
    </div>
  );
};
