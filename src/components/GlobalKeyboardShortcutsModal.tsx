import React, { useEffect, useMemo, useState } from 'react';
import { Keyboard, RotateCcw, Search, ShieldCheck, X } from 'lucide-react';
import {
  CustomShortcutDefinition,
  ShortcutActionId,
  formatKeyboardEventCombo,
} from './EnterpriseRealtimeProductivitySuite';

export interface BuiltinShortcutEntry {
  id: string;
  keys: string;
  label: string;
  description: string;
  category: 'Actions & Création' | 'Navigation & Modules' | 'Affichage & Outils';
  onExecute?: () => void;
}

export interface GlobalKeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  terminalId: string;
  builtinShortcuts: BuiltinShortcutEntry[];
  customShortcuts: CustomShortcutDefinition[];
  onExecuteCustomShortcut: (actionId: ShortcutActionId, combo: string) => void;
  onUpdateCustomShortcut?: (actionId: ShortcutActionId, newCombo: string) => void;
  onResetCustomShortcut?: (actionId: ShortcutActionId) => void;
  onOpenShortcutsSettings?: () => void;
  canReleaseTerminalSession: boolean;
  onReleaseTerminalSession?: () => void;
}

type CategoryFilter =
  | 'all'
  | 'Actions & Création'
  | 'Navigation & Modules'
  | 'Affichage & Outils'
  | 'Raccourcis Personnalisés';

export const GlobalKeyboardShortcutsModal: React.FC<GlobalKeyboardShortcutsModalProps> = ({
  isOpen,
  onClose,
  terminalId,
  builtinShortcuts,
  customShortcuts,
  onExecuteCustomShortcut,
  onUpdateCustomShortcut,
  onResetCustomShortcut,
  onOpenShortcutsSettings,
  canReleaseTerminalSession,
  onReleaseTerminalSession,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');
  const [recordingActionId, setRecordingActionId] = useState<ShortcutActionId | null>(null);
  const [recordFeedback, setRecordFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    setSelectedCategory('all');
    setRecordingActionId(null);
    setRecordFeedback(null);

    const handleKey = (e: KeyboardEvent) => {
      if (recordingActionId) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setRecordingActionId(null);
          setRecordFeedback(null);
          return;
        }
        const combo = formatKeyboardEventCombo(e);
        if (!combo) {
          setRecordFeedback('Utilisez Alt, Ctrl ou une touche F1–F12.');
          return;
        }
        const conflict = customShortcuts.find(
          (s) => s.id !== recordingActionId && s.currentCombo.toLowerCase() === combo.toLowerCase()
        );
        if (conflict) {
          setRecordFeedback(`Conflit : ${combo} est déjà utilisé par « ${conflict.label} ».`);
          return;
        }
        onUpdateCustomShortcut?.(recordingActionId, combo);
        setRecordingActionId(null);
        setRecordFeedback(null);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [isOpen, onClose, recordingActionId, customShortcuts, onUpdateCustomShortcut]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredBuiltins = useMemo(() => {
    if (selectedCategory === 'Raccourcis Personnalisés') return [];
    return builtinShortcuts.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!normalizedQuery) return true;
      return (
        item.label.toLowerCase().includes(normalizedQuery) ||
        item.description.toLowerCase().includes(normalizedQuery) ||
        item.keys.toLowerCase().includes(normalizedQuery) ||
        item.category.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [builtinShortcuts, selectedCategory, normalizedQuery]);

  const filteredCustoms = useMemo(() => {
    if (selectedCategory !== 'all' && selectedCategory !== 'Raccourcis Personnalisés') {
      return [];
    }
    return customShortcuts.filter((item) => {
      if (!normalizedQuery) return true;
      return (
        item.label.toLowerCase().includes(normalizedQuery) ||
        item.description.toLowerCase().includes(normalizedQuery) ||
        item.currentCombo.toLowerCase().includes(normalizedQuery) ||
        item.category.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [customShortcuts, selectedCategory, normalizedQuery]);

  const totalCount = builtinShortcuts.length + customShortcuts.length;
  const visibleCount = filteredBuiltins.length + filteredCustoms.length;

  if (!isOpen) return null;

  const categories: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: `Tous (${totalCount})` },
    { id: 'Actions & Création', label: 'Actions & Création' },
    { id: 'Navigation & Modules', label: 'Navigation & Modules' },
    { id: 'Affichage & Outils', label: 'Affichage & Outils' },
    {
      id: 'Raccourcis Personnalisés',
      label: `Personnalisés (${customShortcuts.length})`,
    },
  ];

  const renderKeyCombo = (combo: string) => {
    const alternatives = combo.split('/').map((part) => part.trim());
    return (
      <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
        {alternatives.map((alt, idx) => (
          <React.Fragment key={`${alt}_${idx}`}>
            {idx > 0 && <span className="text-[10px] text-slate-400 font-medium">ou</span>}
            <kbd className="px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono font-semibold text-[11px] shadow-2xs whitespace-nowrap">
              {alt}
            </kbd>
          </React.Fragment>
        ))}
      </div>
    );
  };

  return (
    <div
      data-testid="global-keyboard-shortcuts-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-shortcuts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-xs">
        {/* En-tête */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-900 dark:bg-sky-500/15 text-white dark:text-sky-300 border border-slate-800 dark:border-sky-500/30 font-mono font-semibold text-[10px]">
                <Keyboard className="w-3 h-3" />
                <span>Alt + H</span>
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {totalCount} raccourcis actifs · Terminal {terminalId}
              </span>
            </div>
            <h3
              id="global-shortcuts-modal-title"
              className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white mt-1.5"
            >
              Raccourcis Clavier Globaux de l&apos;Application
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Répertoire complet des raccourcis système et personnalisés. Cliquez sur une entrée pour exécuter l&apos;action immédiatement ou appuyez sur{' '}
              <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 font-mono text-[10px] text-slate-700 dark:text-slate-300">
                Échap
              </kbd>{' '}
              pour fermer.
            </p>
          </div>
          <button
            type="button"
            data-testid="close-global-shortcuts-modal"
            onClick={onClose}
            aria-label="Fermer la fenêtre des raccourcis clavier"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barre de recherche & filtres par catégorie */}
        <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-900">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="shortcuts-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un raccourci par action, module ou touche (ex: Facture, Alt+H, Gantt, Verrouiller)..."
              autoFocus
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                    selectedCategory === cat.id
                      ? 'bg-slate-900 dark:bg-sky-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            {onOpenShortcutsSettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShortcutsSettings();
                }}
                className="text-[11px] font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Personnaliser dans Paramètres →
              </button>
            )}
          </div>
        </div>

        {/* Liste scrollable des raccourcis */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
          {visibleCount === 0 ? (
            <div className="py-10 text-center text-slate-500 dark:text-slate-400">
              Aucun raccourci clavier ne correspond à « {searchQuery} ».
            </div>
          ) : (
            <>
              {filteredBuiltins.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Raccourcis Globaux Système ({filteredBuiltins.length})
                    </h4>
                    <span className="text-[11px] text-slate-400">Disponibles sur tout l&apos;espace</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {filteredBuiltins.map((sc) => {
                      const clickable = Boolean(sc.onExecute);
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          disabled={!clickable}
                          onClick={() => {
                            if (sc.onExecute) sc.onExecute();
                          }}
                          className={`p-3 rounded-xl border text-left flex flex-col justify-between gap-2 transition-colors ${
                            clickable
                              ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-blue-500 dark:hover:border-sky-500 cursor-pointer'
                              : 'border-slate-200/80 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-950/40 cursor-default'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                                {sc.label}
                              </div>
                              <span className="text-[10px] text-slate-400">{sc.category}</span>
                            </div>
                            {renderKeyCombo(sc.keys)}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            {sc.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredCustoms.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Raccourcis Personnalisés Utilisateur ({filteredCustoms.length})
                    </h4>
                    <span className="text-[11px] text-slate-400">
                      {recordingActionId
                        ? 'Enregistrement actif — appuyez sur la nouvelle combinaison (Échap pour annuler)'
                        : 'Profil actif · Personnalisation en direct'}
                    </span>
                  </div>
                  {recordFeedback && (
                    <div className="px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-[11px] font-medium">
                      {recordFeedback}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {filteredCustoms.map((sc) => {
                      const isModified =
                        sc.currentCombo.toLowerCase() !== sc.defaultCombo.toLowerCase();
                      const isRecording = recordingActionId === sc.id;
                      return (
                        <div
                          key={sc.id}
                          data-testid={`custom-shortcut-card-${sc.id}`}
                          className={`p-3 rounded-xl border text-left flex flex-col justify-between gap-2 transition-colors ${
                            isRecording
                              ? 'border-blue-600 dark:border-sky-400 bg-blue-50/70 dark:bg-sky-950/40 ring-2 ring-blue-500/25'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-blue-500 dark:hover:border-sky-500'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onExecuteCustomShortcut(sc.id, sc.currentCombo);
                              }}
                              className="min-w-0 text-left flex-1 cursor-pointer"
                            >
                              <div className="font-semibold text-slate-900 dark:text-white leading-snug">
                                {sc.label}
                              </div>
                              <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                                <span>{sc.category}</span>
                                {isModified && (
                                  <span className="text-blue-600 dark:text-sky-400 font-medium">
                                    · Personnalisé
                                  </span>
                                )}
                              </div>
                            </button>
                            {renderKeyCombo(sc.currentCombo)}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                            {sc.description}
                          </p>
                          {onUpdateCustomShortcut && (
                            <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                data-testid={`modal-record-shortcut-${sc.id}`}
                                onClick={() => {
                                  setRecordFeedback(null);
                                  setRecordingActionId(isRecording ? null : sc.id);
                                }}
                                className={`text-[11px] font-semibold cursor-pointer ${
                                  isRecording
                                    ? 'text-blue-700 dark:text-sky-300'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-sky-400'
                                }`}
                              >
                                {isRecording ? 'Appuyez sur une touche… (Annuler)' : 'Modifier la touche'}
                              </button>
                              {isModified && onResetCustomShortcut && (
                                <button
                                  type="button"
                                  onClick={() => onResetCustomShortcut(sc.id)}
                                  className="text-[10px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 cursor-pointer"
                                  title={`Rétablir ${sc.defaultCombo}`}
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Défaut ({sc.defaultCombo})</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pied de modale : Session Mono-Terminal */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 dark:text-white">
                Session Mono-Terminal Active ({terminalId})
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Raccourci d&apos;aide rapide : <span className="font-mono font-semibold">Alt + H</span> ou{' '}
                <span className="font-mono font-semibold">Ctrl + K</span>.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canReleaseTerminalSession && onReleaseTerminalSession && (
              <button
                type="button"
                onClick={onReleaseTerminalSession}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold whitespace-nowrap cursor-pointer"
              >
                Libérer ce Terminal
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
