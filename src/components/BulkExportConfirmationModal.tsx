import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Layers, X } from 'lucide-react';

export type BulkExportFormat = 'Excel' | 'PDF';

export interface BulkExportBreakdownItem {
  label: string;
  count: number;
  unitLabel?: string;
}

export interface BulkExportConfirmationRequest {
  title: string;
  description?: string;
  format: BulkExportFormat;
  fileCount: number;
  recordCount: number;
  estimatedSizeKb?: number;
  dataBreakdown: BulkExportBreakdownItem[];
  fileNamesPreview?: string[];
  onConfirm: () => void | Promise<void>;
}

type BulkExportListener = (req: BulkExportConfirmationRequest) => void;

const bulkExportListeners = new Set<BulkExportListener>();

export function estimateExportSizeKb(recordCount: number, format: BulkExportFormat): number {
  const safeCount = Math.max(1, recordCount);
  if (format === 'Excel') {
    return Math.max(14, Math.round(12 + safeCount * 0.65));
  }
  return Math.max(28, Math.round(24 + safeCount * 1.45));
}

export function formatEstimatedVolume(sizeKb: number): string {
  if (sizeKb >= 1024) {
    return `~${(sizeKb / 1024).toFixed(2)} Mo`;
  }
  return `~${Math.max(1, Math.round(sizeKb))} Ko`;
}

/**
 * Ouvre la fenêtre de confirmation modale avant tout export massif vers Excel ou PDF.
 * Si le host modal n'est pas encore monté, exécute directement le callback par sécurité.
 */
export function requestBulkExportConfirmation(request: BulkExportConfirmationRequest): void {
  if (bulkExportListeners.size === 0) {
    void request.onConfirm();
    return;
  }
  bulkExportListeners.forEach((listener) => listener(request));
}

export const BulkExportConfirmationModal: React.FC = () => {
  const [pendingRequest, setPendingRequest] = useState<BulkExportConfirmationRequest | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const handler: BulkExportListener = (req) => {
      setIsExporting(false);
      setPendingRequest(req);
    };
    bulkExportListeners.add(handler);
    return () => {
      bulkExportListeners.delete(handler);
    };
  }, []);

  useEffect(() => {
    if (!pendingRequest) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) {
        setPendingRequest(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingRequest, isExporting]);

  if (!pendingRequest) return null;

  const isExcel = pendingRequest.format === 'Excel';
  const effectiveSizeKb =
    pendingRequest.estimatedSizeKb ??
    estimateExportSizeKb(pendingRequest.recordCount, pendingRequest.format);

  const handleConfirm = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      await pendingRequest.onConfirm();
    } finally {
      setIsExporting(false);
      setPendingRequest(null);
    }
  };

  return (
    <div
      data-testid="bulk-export-confirmation-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-export-modal-title"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isExporting) {
          setPendingRequest(null);
        }
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        {/* En-tête */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                isExcel
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                  : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400'
              }`}
            >
              {isExcel ? (
                <FileSpreadsheet className="w-5 h-5" />
              ) : (
                <FileText className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span>Confirmation d&apos;export massif</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Format {isExcel ? 'Excel (.xlsx)' : 'PDF (.pdf)'}
                </span>
              </div>
              <h2
                id="bulk-export-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white mt-0.5 leading-snug"
              >
                {pendingRequest.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            disabled={isExporting}
            onClick={() => setPendingRequest(null)}
            aria-label="Fermer la fenêtre de confirmation"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corps : Volume de données & Nombre de fichiers */}
        <div className="px-5 py-4 space-y-4 text-xs">
          {pendingRequest.description && (
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {pendingRequest.description}
            </p>
          )}

          {/* 3 Indicateurs Synthétiques */}
          <div className="grid grid-cols-3 divide-x divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 py-3">
            <div className="px-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Fichiers générés
              </div>
              <div
                data-testid="bulk-export-file-count"
                className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5"
              >
                {pendingRequest.fileCount}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {pendingRequest.fileCount > 1
                  ? `${pendingRequest.format} séparés`
                  : `Fichier ${pendingRequest.format}`}
              </div>
            </div>

            <div className="px-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Volume de lignes
              </div>
              <div
                data-testid="bulk-export-record-count"
                className="text-lg font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-0.5"
              >
                {pendingRequest.recordCount.toLocaleString('fr-FR')}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Enregistrement(s)
              </div>
            </div>

            <div className="px-3">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Taille estimée
              </div>
              <div
                data-testid="bulk-export-estimated-size"
                className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5"
              >
                {formatEstimatedVolume(effectiveSizeKb)}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Export local direct
              </div>
            </div>
          </div>

          {/* Détail du volume de données par jeu */}
          {pendingRequest.dataBreakdown.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                <span>Détail du volume de données inclus</span>
              </div>
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40">
                {pendingRequest.dataBreakdown.map((row, idx) => (
                  <div
                    key={`${row.label}_${idx}`}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <span className="text-slate-700 dark:text-slate-300">{row.label}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {row.count.toLocaleString('fr-FR')}{' '}
                      <span className="font-sans font-normal text-slate-500 dark:text-slate-400">
                        {row.unitLabel || 'élément(s)'}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Aperçu des fichiers concernés */}
          {pendingRequest.fileNamesPreview && pendingRequest.fileNamesPreview.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Fichier(s) concerné(s) ({pendingRequest.fileCount})
              </div>
              <ul className="space-y-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-2.5 max-h-28 overflow-y-auto font-mono text-[11px] text-slate-700 dark:text-slate-300">
                {pendingRequest.fileNamesPreview.slice(0, 6).map((fileName, idx) => (
                  <li key={`${fileName}_${idx}`} className="truncate">
                    {fileName}
                  </li>
                ))}
                {pendingRequest.fileNamesPreview.length > 6 && (
                  <li className="text-slate-500 dark:text-slate-400 font-sans">
                    + {pendingRequest.fileNamesPreview.length - 6} autre(s) fichier(s)…
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          <button
            type="button"
            disabled={isExporting}
            onClick={() => setPendingRequest(null)}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            Annuler
          </button>
          <button
            type="button"
            data-testid="bulk-export-confirm-btn"
            disabled={isExporting}
            onClick={() => void handleConfirm()}
            className={`px-4 py-2 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${
              isExcel
                ? 'bg-emerald-600 hover:bg-emerald-500'
                : 'bg-blue-600 hover:bg-blue-500'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>
              {isExporting
                ? 'Exportation en cours…'
                : `Confirmer l'export ${pendingRequest.format}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
