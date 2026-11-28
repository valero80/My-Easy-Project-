import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Search,
} from 'lucide-react';
import { ExportableDocument } from '../utils/exporters';
import { Currency, formatCurrency } from '../utils/i18n';
import {
  downloadOfficialFecFile,
  FEC_OFFICIAL_HEADERS,
  FecJournalCode,
  generateCompliantFecFromOperationalData,
} from '../utils/fecGenerator';
import type {
  PayslipRecord,
  PurchaseOrderRecord,
  StockMovementRecord,
} from './ErpModules';

export interface AccountingFecGeneratorPanelProps {
  companyName: string;
  defaultTaxId?: string;
  startDate: string;
  endDate: string;
  currency: Currency;
  documents: ExportableDocument[];
  purchaseOrders: PurchaseOrderRecord[];
  stockMovements: StockMovementRecord[];
  payslips: PayslipRecord[];
  onTriggerToast?: (msg: string) => void;
}

const JOURNAL_META: Array<{ code: FecJournalCode; label: string; source: string }> = [
  { code: 'VE', label: 'VE — Ventes', source: 'Factures clients' },
  { code: 'BQ', label: 'BQ — Banque', source: 'Encaissements' },
  { code: 'AC', label: 'AC — Achats', source: 'Commandes fournisseurs' },
  { code: 'ST', label: 'ST — Stocks', source: 'Mouvements magasin' },
  { code: 'PA', label: 'PA — Paie', source: 'Bulletins de salaire' },
];

function extractInitialSiren(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(0, 9);
  return '123456789';
}

export const AccountingFecGeneratorPanel: React.FC<AccountingFecGeneratorPanelProps> = ({
  companyName,
  defaultTaxId,
  startDate,
  endDate,
  currency,
  documents,
  purchaseOrders,
  stockMovements,
  payslips,
  onTriggerToast,
}) => {
  const [siren, setSiren] = useState<string>(() => extractInitialSiren(defaultTaxId));
  const [delimiter, setDelimiter] = useState<'|' | '\t'>('|');
  const [decimalSeparator, setDecimalSeparator] = useState<',' | '.'>(',');
  const [includedJournals, setIncludedJournals] = useState<Record<FecJournalCode, boolean>>({
    VE: true,
    BQ: true,
    AC: true,
    ST: true,
    PA: true,
  });
  const [journalFilter, setJournalFilter] = useState<'ALL' | FecJournalCode>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showRawPreview, setShowRawPreview] = useState<boolean>(false);
  const [showAll18Columns, setShowAll18Columns] = useState<boolean>(false);

  const fecResult = useMemo(
    () =>
      generateCompliantFecFromOperationalData({
        documents,
        purchaseOrders,
        stockMovements,
        payslips,
        options: {
          siren,
          startDate,
          endDate,
          currency,
          delimiter,
          decimalSeparator,
          includedJournals,
        },
      }),
    [
      documents,
      purchaseOrders,
      stockMovements,
      payslips,
      siren,
      startDate,
      endDate,
      currency,
      delimiter,
      decimalSeparator,
      includedJournals,
    ]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fecResult.entries.filter((line) => {
      if (journalFilter !== 'ALL' && line.JournalCode !== journalFilter) return false;
      if (
        q &&
        !line.EcritureLib.toLowerCase().includes(q) &&
        !line.PieceRef.toLowerCase().includes(q) &&
        !line.CompteNum.includes(q) &&
        !line.CompAuxLib.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [fecResult.entries, journalFilter, searchQuery]);

  const toggleJournal = (code: FecJournalCode) => {
    setIncludedJournals((prev) => ({
      ...prev,
      [code]: !prev[code],
    }));
  };

  const handleDownloadFec = () => {
    downloadOfficialFecFile(fecResult);
    onTriggerToast?.(
      `Fichier FEC conforme (${fecResult.fileName}) généré — ${fecResult.entries.length} lignes équilibrées.`
    );
  };

  return (
    <section
      data-testid="accounting-fec-generator-panel"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      {/* En-tête + Action principale */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Générateur FEC Conforme DGFiP (Art. A.47 A-1 du LPF)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Génération directe des écritures comptables en partie double (18 colonnes réglementaires) depuis les factures, encaissements, achats fournisseurs, stocks et bulletins de paie saisis pour {companyName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowRawPreview((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {showRawPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showRawPreview ? 'Masquer aperçu brut' : 'Aperçu fichier brut'}</span>
          </button>

          <button
            type="button"
            data-testid="accounting-generate-fec-btn"
            onClick={handleDownloadFec}
            disabled={fecResult.entries.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>Générer le fichier FEC conforme (.txt)</span>
          </button>
        </div>
      </div>

      {/* Paramètres réglementaires FEC */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs">
        <div className="md:col-span-3 space-y-1">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">
            SIREN Entreprise (9 chiffres)
          </label>
          <input
            type="text"
            value={siren}
            maxLength={14}
            onChange={(e) => setSiren(e.target.value)}
            placeholder="123456789"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
          />
          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
            Fichier : {fecResult.fileName}
          </div>
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">
            Séparateur de champ
          </label>
          <select
            value={delimiter}
            onChange={(e) => setDelimiter(e.target.value as '|' | '\t')}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
          >
            <option value="|">Pipe | (DGFiP standard)</option>
            <option value={'\t'}>Tabulation (TSV)</option>
          </select>
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">
            Décimale
          </label>
          <select
            value={decimalSeparator}
            onChange={(e) => setDecimalSeparator(e.target.value as ',' | '.')}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
          >
            <option value=",">Virgule , (DGFiP)</option>
            <option value=".">Point .</option>
          </select>
        </div>

        <div className="md:col-span-5 space-y-1">
          <span className="block font-semibold text-slate-700 dark:text-slate-300">
            Journaux sources inclus ({startDate} → {endDate})
          </span>
          <div className="flex flex-wrap gap-2 pt-0.5">
            {JOURNAL_META.map((j) => (
              <label
                key={j.code}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer select-none"
                title={j.source}
              >
                <input
                  type="checkbox"
                  checked={includedJournals[j.code]}
                  onChange={() => toggleJournal(j.code)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {j.code}
                </span>
                <span className="text-[10px] font-mono tabular-nums text-slate-400">
                  ({fecResult.journalBreakdown[j.code].count})
                </span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* Synthèse chiffrée & contrôle d'équilibre */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="pt-1 lg:pt-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Écritures / Lignes FEC
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {fecResult.ecritureCount}{' '}
            <span className="text-xs font-normal text-slate-400">
              ({fecResult.entries.length} lignes)
            </span>
          </div>
        </div>

        <div className="pt-1 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Débit</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(fecResult.totalDebit, currency)}
          </div>
        </div>

        <div className="pt-1 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Crédit</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(fecResult.totalCredit, currency)}
          </div>
        </div>

        <div className="pt-1 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Contrôle de conformité
          </div>
          <div
            className={`text-sm font-bold mt-1.5 inline-flex items-center gap-1.5 ${
              fecResult.isCompliant
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {fecResult.isCompliant ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>
              {fecResult.isCompliant
                ? 'Conforme DGFiP — Équilibré'
                : fecResult.entries.length === 0
                ? 'Aucune écriture sur la période'
                : 'Vérification requise'}
            </span>
          </div>
        </div>
      </div>

      {/* Checklist de conformité réglementaire */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 text-[11px]">
        {fecResult.checks.map((chk) => (
          <div
            key={chk.code}
            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40"
          >
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              {chk.passed ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <span className="truncate">{chk.label}</span>
            </div>
            <p className="text-slate-500 dark:text-slate-400 mt-1 leading-snug">{chk.detail}</p>
          </div>
        ))}
      </div>

      {/* Aperçu texte brut FEC (optionnel) */}
      {showRawPreview && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 p-3.5 text-[11px] font-mono overflow-x-auto max-h-56">
          <div className="text-slate-400 mb-2">
            Aperçu brut UTF-8 ({fecResult.fileName}) — 20 premières lignes :
          </div>
          <pre className="whitespace-pre leading-relaxed">
            {fecResult.rawText.split('\r\n').slice(0, 21).join('\n')}
          </pre>
        </div>
      )}

      {/* Barre de filtrage du grand livre FEC */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setJournalFilter('ALL')}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              journalFilter === 'ALL'
                ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            Tous ({fecResult.entries.length})
          </button>
          {JOURNAL_META.map((j) => (
            <button
              key={j.code}
              type="button"
              onClick={() => setJournalFilter(j.code)}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                journalFilter === j.code
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {j.code} ({fecResult.journalBreakdown[j.code].count})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={showAll18Columns}
              onChange={(e) => setShowAll18Columns(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Afficher les 18 colonnes</span>
          </label>
          <div className="relative w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Compte, pièce, libellé..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </div>

      {/* Aperçu tabulaire des écritures FEC */}
      {filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucune écriture comptable générée pour cette période ou ces filtres. Élargissez la plage de dates ci-dessus ou vérifiez les journaux sélectionnés.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-[380px]">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              <tr>
                {showAll18Columns ? (
                  FEC_OFFICIAL_HEADERS.map((h) => (
                    <th key={h} className="py-2 px-2.5 whitespace-nowrap">
                      {h}
                    </th>
                  ))
                ) : (
                  <>
                    <th className="py-2 px-2.5 whitespace-nowrap">Journal</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">N° Écriture</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Date</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Compte</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Tiers Aux.</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">Pièce</th>
                    <th className="py-2 px-2.5">Libellé écriture</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">Débit</th>
                    <th className="py-2 px-2.5 text-right whitespace-nowrap">Crédit</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              {filteredEntries.slice(0, 120).map((line, idx) => (
                <tr
                  key={`${line.EcritureNum}-${line.CompteNum}-${idx}`}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  {showAll18Columns ? (
                    <>
                      <td className="py-1.5 px-2.5 font-bold text-indigo-600 dark:text-indigo-400">
                        {line.JournalCode}
                      </td>
                      <td className="py-1.5 px-2.5 font-sans whitespace-nowrap">{line.JournalLib}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.EcritureNum}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.EcritureDate}</td>
                      <td className="py-1.5 px-2.5 font-bold">{line.CompteNum}</td>
                      <td className="py-1.5 px-2.5 font-sans whitespace-nowrap">{line.CompteLib}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.CompAuxNum || '—'}</td>
                      <td className="py-1.5 px-2.5 font-sans whitespace-nowrap">{line.CompAuxLib || '—'}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.PieceRef}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.PieceDate}</td>
                      <td className="py-1.5 px-2.5 font-sans max-w-[260px] truncate">{line.EcritureLib}</td>
                      <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                        {line.Debit > 0 ? line.Debit.toFixed(2) : '0.00'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right whitespace-nowrap">
                        {line.Credit > 0 ? line.Credit.toFixed(2) : '0.00'}
                      </td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.EcritureLet || '—'}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.DateLet || '—'}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.ValidDate}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.Montantdevise || '—'}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">{line.Idevise}</td>
                    </>
                  ) : (
                    <>
                      <td className="py-1.5 px-2.5 font-bold text-indigo-600 dark:text-indigo-400">
                        {line.JournalCode}
                      </td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {line.EcritureNum}
                      </td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-500 dark:text-slate-400">
                        {line.EcritureDate}
                      </td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap font-semibold text-slate-900 dark:text-white">
                        {line.CompteNum}
                      </td>
                      <td className="py-1.5 px-2.5 font-sans whitespace-nowrap text-slate-600 dark:text-slate-300 max-w-[140px] truncate">
                        {line.CompAuxLib || '—'}
                      </td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        {line.PieceRef}
                      </td>
                      <td className="py-1.5 px-2.5 font-sans text-slate-800 dark:text-slate-200 max-w-[260px] truncate">
                        {line.EcritureLib}
                      </td>
                      <td className="py-1.5 px-2.5 text-right whitespace-nowrap text-slate-900 dark:text-white">
                        {line.Debit > 0 ? formatCurrency(line.Debit, currency) : '—'}
                      </td>
                      <td className="py-1.5 px-2.5 text-right whitespace-nowrap text-slate-900 dark:text-white">
                        {line.Credit > 0 ? formatCurrency(line.Credit, currency) : '—'}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {filteredEntries.length > 120 && (
            <div className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800">
              Affichage des 120 premières lignes sur {filteredEntries.length}. Toutes les lignes sont incluses dans le fichier FEC exporté.
            </div>
          )}
        </div>
      )}
    </section>
  );
};
