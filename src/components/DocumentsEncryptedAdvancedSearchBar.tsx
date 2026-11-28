import React from 'react';
import { KeyRound, Lock, PackageSearch, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';

export type DocumentAdvancedSearchScope =
  | 'all'
  | 'encrypted_notes'
  | 'item_reference'
  | 'metadata';

export interface DocumentsEncryptedAdvancedSearchBarProps {
  query: string;
  onQueryChange: (val: string) => void;
  scope: DocumentAdvancedSearchScope;
  onScopeChange: (scope: DocumentAdvancedSearchScope) => void;
  itemRefKeyword: string;
  onItemRefKeywordChange: (val: string) => void;
  encryptedNoteKeyword: string;
  onEncryptedNoteKeywordChange: (val: string) => void;
  isDecryptingOnTheFly: boolean;
  decryptedDocsCount: number;
  totalEncryptedDocsCount: number;
  matchedDocsCount: number;
  totalDocsCount: number;
  encryptedMatchCount: number;
  onForceRefreshDecryption: () => void;
  onResetAll: () => void;
}

const SCOPE_OPTIONS: Array<{ id: DocumentAdvancedSearchScope; label: string }> = [
  { id: 'all', label: 'Tout (métadonnées + articles + chiffré)' },
  { id: 'encrypted_notes', label: 'Contenu chiffré (E2EE)' },
  { id: 'item_reference', label: 'Référence article / SKU' },
  { id: 'metadata', label: 'N° / Client / Projet' },
];

export const DocumentsEncryptedAdvancedSearchBar: React.FC<
  DocumentsEncryptedAdvancedSearchBarProps
> = ({
  query,
  onQueryChange,
  scope,
  onScopeChange,
  itemRefKeyword,
  onItemRefKeywordChange,
  encryptedNoteKeyword,
  onEncryptedNoteKeywordChange,
  isDecryptingOnTheFly,
  decryptedDocsCount,
  totalEncryptedDocsCount,
  matchedDocsCount,
  totalDocsCount,
  encryptedMatchCount,
  onForceRefreshDecryption,
  onResetAll,
}) => {
  const hasActiveFilter =
    Boolean(query.trim()) ||
    Boolean(itemRefKeyword.trim()) ||
    Boolean(encryptedNoteKeyword.trim()) ||
    scope !== 'all';

  return (
    <section
      data-testid="documents-encrypted-advanced-search-bar"
      aria-label="Barre de recherche avancée dans les documents et contenus chiffrés"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 text-xs"
    >
      {/* Ligne 1 : Titre + statut déchiffrement à la volée */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <h3 className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
            Recherche avancée &amp; déchiffrement à la volée (AES-256-GCM)
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          {isDecryptingOnTheFly ? (
            <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-sky-400 font-semibold">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Déchiffrement à la volée en cours…</span>
            </span>
          ) : (
            <span className="font-mono tabular-nums">
              {decryptedDocsCount}/{totalEncryptedDocsCount} contenu(s) E2EE indexé(s)
            </span>
          )}
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
            {matchedDocsCount} / {totalDocsCount} document(s)
          </span>
          <button
            type="button"
            onClick={onForceRefreshDecryption}
            title="Relancer le déchiffrement à la volée avec la clé E2EE active"
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
          </button>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={onResetAll}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-3 h-3" />
              <span>Réinitialiser</span>
            </button>
          )}
        </div>
      </div>

      {/* Ligne 2 : Champ principal + filtres dédiés référence article & note confidentielle chiffrée */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div className="relative md:col-span-5">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            data-testid="documents-advanced-search-input"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Mot-clé global : n° facture, client, référence article ou note chiffrée..."
            aria-label="Recherche globale dans les documents et contenus chiffrés"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="relative md:col-span-3">
          <PackageSearch className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            data-testid="documents-search-item-ref-input"
            value={itemRefKeyword}
            onChange={(e) => onItemRefKeywordChange(e.target.value)}
            placeholder="Référence article / SKU..."
            aria-label="Filtrer par référence article ou SKU"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="relative md:col-span-4">
          <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            data-testid="documents-search-encrypted-note-input"
            value={encryptedNoteKeyword}
            onChange={(e) => onEncryptedNoteKeywordChange(e.target.value)}
            placeholder="Mot-clé dans note confidentielle chiffrée..."
            aria-label="Filtrer par mot-clé sur le contenu chiffré"
            className="w-full rounded-lg border border-emerald-300/80 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/20 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white focus:border-emerald-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Ligne 3 : Sélecteur de périmètre de recherche */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div
          role="tablist"
          aria-label="Périmètre de recherche des documents"
          className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
        >
          {SCOPE_OPTIONS.map((opt) => {
            const active = scope === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onScopeChange(opt.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {(encryptedNoteKeyword.trim() || (query.trim() && encryptedMatchCount > 0)) && (
          <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300 font-mono tabular-nums">
            {encryptedMatchCount} correspondance(s) trouvée(s) dans les contenus chiffrés déchiffrés à la volée
          </span>
        )}
      </div>
    </section>
  );
};
