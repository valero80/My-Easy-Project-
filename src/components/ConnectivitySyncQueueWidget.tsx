import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';

export interface DeferredSyncQueueEntry {
  id: string;
  timestamp: string;
  entityType: 'Projet' | 'Document' | 'Dossier' | 'Stock';
  reference: string;
  action: string;
  author: string;
  status?: 'pending' | 'failed' | 'retrying' | 'synced';
  failureReason?: string;
  retryCount?: number;
  lastAttemptAt?: string;
}

export interface ResyncBatchProgressState {
  isRunning: boolean;
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  currentItemId: string | null;
  currentItemLabel: string;
  startedAt: string | null;
  completedAt: string | null;
  stepLog: Array<{
    id: string;
    reference: string;
    outcome: 'succeeded' | 'failed';
    message: string;
    at: string;
  }>;
}

export const INITIAL_RESYNC_PROGRESS_STATE: ResyncBatchProgressState = {
  isRunning: false,
  total: 0,
  processed: 0,
  succeeded: 0,
  failed: 0,
  currentItemId: null,
  currentItemLabel: '',
  startedAt: null,
  completedAt: null,
  stepLog: [],
};

export interface ConnectivitySyncIndicatorWidgetProps {
  isEffectiveOnline: boolean;
  isBrowserOnline: boolean;
  simulatedOfflineMode: boolean;
  lastSyncAt: string;
  queue: DeferredSyncQueueEntry[];
  resyncProgress: ResyncBatchProgressState;
  retryingItemId: string | null;
  onToggleSimulatedOffline: () => void;
  onRetrySingleOperation: (itemId: string) => void;
  onRetryOperationsBatch: (itemIds: string[], label?: string) => void;
  onRemoveOperation: (itemId: string) => void;
  onSimulateFailedOperation: () => void;
  onOpenFullSyncPage?: () => void;
}

export const ConnectivitySyncIndicatorWidget: React.FC<ConnectivitySyncIndicatorWidgetProps> = ({
  isEffectiveOnline,
  isBrowserOnline,
  simulatedOfflineMode,
  lastSyncAt,
  queue,
  resyncProgress,
  retryingItemId,
  onToggleSimulatedOffline,
  onRetrySingleOperation,
  onRetryOperationsBatch,
  onRemoveOperation,
  onSimulateFailedOperation,
  onOpenFullSyncPage,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<'all' | 'failed' | 'pending'>('all');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

  const failedItems = useMemo(
    () => queue.filter((it) => it.status === 'failed'),
    [queue]
  );
  const pendingItems = useMemo(
    () => queue.filter((it) => it.status !== 'failed'),
    [queue]
  );

  const visibleItems = useMemo(() => {
    if (filterMode === 'failed') return failedItems;
    if (filterMode === 'pending') return pendingItems;
    return queue;
  }, [queue, failedItems, pendingItems, filterMode]);

  const selectedVisibleIds = useMemo(
    () => visibleItems.filter((it) => selectedIds[it.id]).map((it) => it.id),
    [visibleItems, selectedIds]
  );

  const progressPct = useMemo(() => {
    if (resyncProgress.total <= 0) return 0;
    return Math.min(100, Math.round((resyncProgress.processed / resyncProgress.total) * 100));
  }, [resyncProgress.processed, resyncProgress.total]);

  const toggleAllVisible = () => {
    if (visibleItems.length === 0) return;
    const allSelected = visibleItems.every((it) => selectedIds[it.id]);
    if (allSelected) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      visibleItems.forEach((it) => {
        next[it.id] = true;
      });
      setSelectedIds(next);
    }
  };

  return (
    <div className="relative">
      {/* Bouton indicateur de connectivité permanent dans l'en-tête */}
      <button
        type="button"
        data-testid="header-connectivity-sync-indicator"
        onClick={() => setDrawerOpen((v) => !v)}
        aria-expanded={drawerOpen}
        aria-label="Indicateur de connectivité et file d'attente de synchronisation manuelle"
        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
          resyncProgress.isRunning
            ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-sky-300'
            : !isEffectiveOnline
              ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
              : failedItems.length > 0
                ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
        }`}
      >
        {resyncProgress.isRunning ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-sky-400 shrink-0" />
        ) : !isEffectiveOnline ? (
          <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
        ) : failedItems.length > 0 ? (
          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
        ) : (
          <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        )}

        <span className="hidden md:inline">
          {resyncProgress.isRunning
            ? `Synchro ${progressPct}%`
            : !isEffectiveOnline
              ? 'Hors-ligne'
              : failedItems.length > 0
                ? `${failedItems.length} échec(s) sync`
                : queue.length > 0
                  ? `${queue.length} en attente`
                  : 'En ligne'}
        </span>

        {queue.length > 0 && (
          <span
            className={`font-mono tabular-nums text-[11px] font-bold px-1.5 py-0.5 rounded ${
              failedItems.length > 0
                ? 'bg-rose-600 text-white'
                : 'bg-slate-900 dark:bg-slate-700 text-white'
            }`}
          >
            {queue.length}
          </span>
        )}
      </button>

      {/* Panneau détaillé de la file d'attente de synchronisation manuelle */}
      {drawerOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-slate-950/25"
            onClick={() => setDrawerOpen(false)}
          />
          <div
            data-testid="connectivity-sync-queue-drawer"
            className="fixed right-3 sm:right-6 top-16 z-50 w-[calc(100vw-24px)] sm:w-[540px] max-h-[82vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-xs"
          >
            {/* En-tête du tiroir */}
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-slate-950">
              <div className="flex items-center gap-2.5 min-w-0">
                {isEffectiveOnline ? (
                  <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <CloudOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white truncate">
                    Connectivité &amp; File de Synchronisation Manuelle
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {isEffectiveOnline
                      ? `Passerelle active · Dernière synchro : ${lastSyncAt}`
                      : !isBrowserOnline
                        ? 'Coupure réseau navigateur détectée'
                        : 'Mode hors-ligne simulé actif'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Fermer le panneau de synchronisation"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Barre de progression détaillée de la re-synchronisation */}
            {(resyncProgress.isRunning || resyncProgress.total > 0) && (
              <div
                data-testid="resync-progress-banner"
                className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-blue-50/60 dark:bg-blue-950/30 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white min-w-0">
                    {resyncProgress.isRunning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-sky-400 shrink-0" />
                    ) : resyncProgress.failed > 0 ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    <span className="truncate">
                      {resyncProgress.isRunning
                        ? `Re-synchronisation : ${resyncProgress.currentItemLabel || 'Transfert en cours...'}`
                        : `Re-synchronisation terminée (${resyncProgress.succeeded} réussie(s), ${resyncProgress.failed} échec(s))`}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-sky-300 shrink-0">
                    {resyncProgress.processed}/{resyncProgress.total} ({progressPct}%)
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${progressPct}%` }}
                    className={`h-full transition-all duration-300 ${
                      resyncProgress.failed > 0 && !resyncProgress.isRunning
                        ? 'bg-amber-500'
                        : 'bg-blue-600 dark:bg-sky-500'
                    }`}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  <span>Réussies : {resyncProgress.succeeded}</span>
                  <span>Échouées : {resyncProgress.failed}</span>
                  <span>
                    Restantes : {Math.max(0, resyncProgress.total - resyncProgress.processed)}
                  </span>
                </div>
              </div>
            )}

            {/* Barre d'actions rapides */}
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid="retry-failed-ops-btn"
                  disabled={failedItems.length === 0 || resyncProgress.isRunning}
                  onClick={() =>
                    onRetryOperationsBatch(
                      failedItems.map((it) => it.id),
                      'Relance ciblée des opérations en échec'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Relancer les échecs ({failedItems.length})</span>
                </button>

                {selectedVisibleIds.length > 0 && (
                  <button
                    type="button"
                    data-testid="retry-selected-ops-btn"
                    disabled={resyncProgress.isRunning}
                    onClick={() => {
                      onRetryOperationsBatch(
                        selectedVisibleIds,
                        'Relance de la sélection manuelle'
                      );
                      setSelectedIds({});
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Relancer sélection ({selectedVisibleIds.length})</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="retry-all-ops-btn"
                  disabled={queue.length === 0 || resyncProgress.isRunning}
                  onClick={() =>
                    onRetryOperationsBatch(
                      queue.map((it) => it.id),
                      'Re-synchronisation complète de la file'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${resyncProgress.isRunning ? 'animate-spin' : ''}`}
                  />
                  <span>Tout relancer ({queue.length})</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleSimulatedOffline}
                  className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                    simulatedOfflineMode
                      ? 'border-amber-400 bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {simulatedOfflineMode ? 'Rétablir réseau' : 'Mode hors-ligne'}
                </button>
                <button
                  type="button"
                  onClick={onSimulateFailedOperation}
                  className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  title="Ajouter une opération en échec réseau de test dans la file"
                >
                  + Test échec
                </button>
              </div>
            </div>

            {/* Filtres de la file */}
            <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/50 dark:bg-slate-950/40">
              <div className="inline-flex items-center gap-1">
                {(
                  [
                    { id: 'all', label: `Toutes (${queue.length})` },
                    { id: 'failed', label: `Échouées (${failedItems.length})` },
                    { id: 'pending', label: `En attente (${pendingItems.length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterMode(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      filterMode === tab.id
                        ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {visibleItems.length > 0 && (
                <button
                  type="button"
                  onClick={toggleAllVisible}
                  className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  {visibleItems.every((it) => selectedIds[it.id])
                    ? 'Tout désélectionner'
                    : 'Tout sélectionner'}
                </button>
              )}
            </div>

            {/* Liste scrollable des opérations */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {visibleItems.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {queue.length === 0
                      ? 'File de synchronisation vide'
                      : 'Aucune opération dans ce filtre'}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Toutes vos modifications hors-ligne et opérations en échec apparaissent ici avec
                    leur motif détaillé et une relance unitaire.
                  </p>
                </div>
              ) : (
                visibleItems.map((item) => {
                  const isCurrentBatchItem =
                    resyncProgress.isRunning && resyncProgress.currentItemId === item.id;
                  const isRetrying =
                    isCurrentBatchItem ||
                    retryingItemId === item.id ||
                    item.status === 'retrying';
                  const isFailed = item.status === 'failed';

                  return (
                    <div
                      key={item.id}
                      className={`p-3.5 flex items-start gap-2.5 transition-colors ${
                        isCurrentBatchItem
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(selectedIds[item.id])}
                        disabled={resyncProgress.isRunning}
                        onChange={(e) =>
                          setSelectedIds((prev) => ({ ...prev, [item.id]: e.target.checked }))
                        }
                        aria-label={`Sélectionner ${item.reference}`}
                        className="mt-1 rounded border-slate-300 text-indigo-600 cursor-pointer"
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-bold text-slate-900 dark:text-white truncate">
                            <span className="font-mono text-[10px] uppercase text-indigo-600 dark:text-indigo-400 mr-1.5">
                              [{item.entityType}]
                            </span>
                            {item.reference}
                          </div>
                          <span
                            className={`font-mono text-[10px] font-bold shrink-0 ${
                              isRetrying
                                ? 'text-blue-600 dark:text-sky-400'
                                : isFailed
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {isRetrying
                              ? 'SYNCHRO...'
                              : isFailed
                                ? `ÉCHEC (${item.retryCount || 1} essai)`
                                : 'EN ATTENTE'}
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-700 dark:text-slate-300">
                          {item.action}
                        </div>

                        {item.failureReason && (
                          <div className="text-[10px] font-mono text-rose-700 dark:text-rose-300 bg-rose-50/80 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-900/60 rounded px-2 py-1">
                            {item.failureReason}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pt-0.5 text-[10px] text-slate-400 font-mono">
                          <span>
                            {new Date(item.timestamp).toLocaleTimeString('fr-FR')} · {item.author}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isRetrying || resyncProgress.isRunning}
                              onClick={() => onRetrySingleOperation(item.id)}
                              className="px-2 py-0.5 rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white font-sans font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${isRetrying ? 'animate-spin' : ''}`}
                              />
                              <span>Réessayer</span>
                            </button>
                            <button
                              type="button"
                              disabled={isRetrying || resyncProgress.isRunning}
                              onClick={() => onRemoveOperation(item.id)}
                              title="Supprimer cette opération de la file"
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Journal récent de la session de re-synchronisation + lien console complète */}
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {resyncProgress.stepLog.length > 0
                  ? `Dernier résultat : ${resyncProgress.stepLog[0].reference} (${
                      resyncProgress.stepLog[0].outcome === 'succeeded' ? 'OK' : 'Échec'
                    })`
                  : 'Reprise manuelle & suivi en temps réel'}
              </span>
              {onOpenFullSyncPage && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenFullSyncPage();
                  }}
                  className="text-[11px] font-semibold text-blue-600 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
                >
                  Ouvrir le journal complet →
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
