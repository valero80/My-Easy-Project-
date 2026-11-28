import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Calendar,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  DocumentCustomizationConfig,
  ExportableDocument,
  ExportablePeriodicAccountingFiscalPlan,
  exportConsolidatedPeriodicFinancialAuditToPDF,
  exportPeriodicAccountingAndFiscalPlanToExcel,
  exportPeriodicAccountingAndFiscalPlanToOfficialFEC,
  exportPeriodicAccountingAndFiscalPlanToOfficialXML,
  exportPeriodicAccountingAndFiscalPlanToPDF,
} from '../utils/exporters';
import { Currency, formatCurrency } from '../utils/i18n';
import {
  downloadOfficialFecFile,
  generateCompliantFecFromOperationalData,
} from '../utils/fecGenerator';
import type {
  PayslipRecord,
  PurchaseOrderRecord,
  StockMovementRecord,
} from './ErpModules';

export interface SavedCustomAccountingPeriod {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  createdAt: string;
}

export interface CustomAccountingPeriodExportPanelProps {
  tenantId: string;
  companyName: string;
  companyLogo?: string;
  currency: Currency;
  startDate: string;
  endDate: string;
  periodType: 'Mensuel' | 'Trimestriel' | 'Semestriel' | 'Annuel' | 'Personnalisé';
  onChangeStartDate: (nextStart: string) => void;
  onChangeEndDate: (nextEnd: string) => void;
  onChangePeriodType: (
    nextType: 'Mensuel' | 'Trimestriel' | 'Semestriel' | 'Annuel' | 'Personnalisé'
  ) => void;
  periodicPlan: ExportablePeriodicAccountingFiscalPlan;
  documents: ExportableDocument[];
  purchaseOrders: PurchaseOrderRecord[];
  stockMovements: StockMovementRecord[];
  payslips: PayslipRecord[];
  docCustomization?: DocumentCustomizationConfig;
  defaultTaxId?: string;
  signatoryName?: string;
  signatoryRole?: string;
  enterpriseIsu?: string;
  onRecordAuditTrace?: (
    action: string,
    target: string,
    details: string
  ) => void;
  onTriggerToast?: (msg: string) => void;
}

function getSavedPeriodsStorageKey(tenantId: string): string {
  return `mep_${(tenantId || 'default').trim()}_saved_custom_accounting_periods_v1`;
}

function loadSavedPeriods(tenantId: string): SavedCustomAccountingPeriod[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getSavedPeriodsStorageKey(tenantId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistSavedPeriods(tenantId: string, periods: SavedCustomAccountingPeriod[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getSavedPeriodsStorageKey(tenantId), JSON.stringify(periods));
  } catch {
    // ignore storage quota errors
  }
}

function formatDateFr(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export const CustomAccountingPeriodExportPanel: React.FC<
  CustomAccountingPeriodExportPanelProps
> = ({
  tenantId,
  companyName,
  companyLogo,
  currency,
  startDate,
  endDate,
  periodType,
  onChangeStartDate,
  onChangeEndDate,
  onChangePeriodType,
  periodicPlan,
  documents,
  purchaseOrders,
  stockMovements,
  payslips,
  docCustomization,
  defaultTaxId,
  signatoryName,
  signatoryRole,
  enterpriseIsu,
  onRecordAuditTrace,
  onTriggerToast,
}) => {
  const [savedPeriods, setSavedPeriods] = useState<SavedCustomAccountingPeriod[]>(() =>
    loadSavedPeriods(tenantId)
  );
  const [customPeriodName, setCustomPeriodName] = useState('');

  useEffect(() => {
    setSavedPeriods(loadSavedPeriods(tenantId));
  }, [tenantId]);

  const dateValidation = useMemo(() => {
    if (!startDate || !endDate) {
      return {
        isValid: false,
        error: 'Veuillez sélectionner une date de début et une date de clôture.',
        daysCount: 0,
      };
    }
    const startMs = new Date(`${startDate}T00:00:00`).getTime();
    const endMs = new Date(`${endDate}T00:00:00`).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      return {
        isValid: false,
        error: 'Format de date invalide.',
        daysCount: 0,
      };
    }
    if (startMs > endMs) {
      return {
        isValid: false,
        error: 'La date de début doit être antérieure ou égale à la date de clôture.',
        daysCount: 0,
      };
    }
    const daysCount = Math.floor((endMs - startMs) / 86400000) + 1;
    return {
      isValid: true,
      error: null,
      daysCount,
    };
  }, [startDate, endDate]);

  const targetedCounts = useMemo(() => {
    const invCount = documents.filter((d) => {
      if (d.status === 'cancelled' || d.status === 'draft') return false;
      const dt = (d.issueDate || '').slice(0, 10);
      return !dt || (dt >= startDate && dt <= endDate);
    }).length;
    const poCount = purchaseOrders.filter((po) => {
      const dt = (po.orderDate || '').slice(0, 10);
      return !dt || (dt >= startDate && dt <= endDate);
    }).length;
    const mvCount = stockMovements.filter((m) => {
      const dt = (m.date || '').slice(0, 10);
      return !dt || (dt >= startDate && dt <= endDate);
    }).length;
    const payCount = payslips.filter((p) => {
      const pMonth = (p.period || '').slice(0, 7);
      if (!pMonth || !/^\d{4}-\d{2}$/.test(pMonth)) return true;
      return pMonth >= startDate.slice(0, 7) && pMonth <= endDate.slice(0, 7);
    }).length;
    return {
      invCount,
      poCount,
      mvCount,
      payCount,
      totalRecords: invCount + poCount + mvCount + payCount,
    };
  }, [documents, purchaseOrders, stockMovements, payslips, startDate, endDate]);

  const applyQuickRange = (
    kind: 'month' | 'q1' | 'q2' | 'q3' | 'q4' | 's1' | 's2' | 'ytd' | 'prev_year'
  ) => {
    const now = new Date();
    const y = now.getFullYear();
    const todayIso = now.toISOString().slice(0, 10);
    let s = `${y}-01-01`;
    let e = todayIso;
    let pType: CustomAccountingPeriodExportPanelProps['periodType'] = 'Personnalisé';

    switch (kind) {
      case 'month':
        s = new Date(y, now.getMonth(), 1).toISOString().slice(0, 10);
        e = new Date(y, now.getMonth() + 1, 0).toISOString().slice(0, 10);
        pType = 'Mensuel';
        break;
      case 'q1':
        s = `${y}-01-01`;
        e = `${y}-03-31`;
        pType = 'Trimestriel';
        break;
      case 'q2':
        s = `${y}-04-01`;
        e = `${y}-06-30`;
        pType = 'Trimestriel';
        break;
      case 'q3':
        s = `${y}-07-01`;
        e = `${y}-09-30`;
        pType = 'Trimestriel';
        break;
      case 'q4':
        s = `${y}-10-01`;
        e = `${y}-12-31`;
        pType = 'Trimestriel';
        break;
      case 's1':
        s = `${y}-01-01`;
        e = `${y}-06-30`;
        pType = 'Semestriel';
        break;
      case 's2':
        s = `${y}-07-01`;
        e = `${y}-12-31`;
        pType = 'Semestriel';
        break;
      case 'ytd':
        s = `${y}-01-01`;
        e = `${y}-12-31`;
        pType = 'Annuel';
        break;
      case 'prev_year':
        s = `${y - 1}-01-01`;
        e = `${y - 1}-12-31`;
        pType = 'Annuel';
        break;
    }

    onChangeStartDate(s);
    onChangeEndDate(e);
    onChangePeriodType(pType);
  };

  const handleSaveCustomPeriod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dateValidation.isValid) return;
    const cleanLabel =
      customPeriodName.trim() || `Période ${formatDateFr(startDate)} → ${formatDateFr(endDate)}`;
    const newEntry: SavedCustomAccountingPeriod = {
      id: `per_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: cleanLabel,
      startDate,
      endDate,
      createdAt: new Date().toISOString(),
    };
    const next = [newEntry, ...savedPeriods.filter((p) => p.label !== cleanLabel)].slice(0, 8);
    setSavedPeriods(next);
    persistSavedPeriods(tenantId, next);
    setCustomPeriodName('');
    onTriggerToast?.(`Période comptable « ${cleanLabel} » enregistrée pour réutilisation rapide.`);
  };

  const handleDeleteSavedPeriod = (id: string) => {
    const next = savedPeriods.filter((p) => p.id !== id);
    setSavedPeriods(next);
    persistSavedPeriods(tenantId, next);
  };

  const handleExportTargetedPdf = () => {
    if (!dateValidation.isValid) return;
    exportPeriodicAccountingAndFiscalPlanToPDF(
      periodicPlan,
      companyName,
      companyLogo,
      docCustomization
    );
    onRecordAuditTrace?.(
      'EXPORT LIASSE FISCALE PDF CIBLÉE',
      `${startDate} -> ${endDate}`,
      `Liasse fiscale et bilan comptable PDF générés sur la période personnalisée du ${startDate} au ${endDate}.`
    );
    onTriggerToast?.(
      `Liasse fiscale & bilan PDF générés pour la période du ${formatDateFr(startDate)} au ${formatDateFr(endDate)}.`
    );
  };

  const handleExportTargetedAuditPdf = () => {
    if (!dateValidation.isValid) return;
    exportConsolidatedPeriodicFinancialAuditToPDF(
      periodicPlan,
      companyName,
      companyLogo,
      docCustomization,
      {
        signatoryName: signatoryName || 'Direction Financière',
        signatoryRole: signatoryRole || 'Direction Générale',
        enterpriseIsu,
      }
    );
    onRecordAuditTrace?.(
      'EXPORT AUDIT FINANCIER CONSOLIDÉ PDF',
      `${startDate} -> ${endDate}`,
      `Rapport consolidé d'audit financier et liasses fiscales généré pour ${startDate} au ${endDate}.`
    );
    onTriggerToast?.(
      `Audit financier consolidé PDF généré (${formatDateFr(startDate)} → ${formatDateFr(endDate)}).`
    );
  };

  const handleExportTargetedExcel = () => {
    if (!dateValidation.isValid) return;
    exportPeriodicAccountingAndFiscalPlanToExcel(periodicPlan, companyName);
    onRecordAuditTrace?.(
      'EXPORT LIASSE EXCEL CIBLÉE',
      `${startDate} -> ${endDate}`,
      `Classeur comptable & liasse fiscale Excel (.xlsx) généré du ${startDate} au ${endDate}.`
    );
    onTriggerToast?.(
      `Liasse comptable & fiscale Excel (.xlsx) exportée (${formatDateFr(startDate)} → ${formatDateFr(endDate)}).`
    );
  };

  const handleExportTargetedXml = () => {
    if (!dateValidation.isValid) return;
    exportPeriodicAccountingAndFiscalPlanToOfficialXML(periodicPlan, companyName);
    onRecordAuditTrace?.(
      'EXPORT LIASSE XML/EDI CIBLÉE',
      `${startDate} -> ${endDate}`,
      `Fichier XML/EDI-TDFC de télédéclaration fiscale généré du ${startDate} au ${endDate}.`
    );
    onTriggerToast?.(
      `Télédéclaration fiscale XML / EDI exportée (${formatDateFr(startDate)} → ${formatDateFr(endDate)}).`
    );
  };

  const handleExportTargetedFec = () => {
    if (!dateValidation.isValid) return;
    const fecResult = generateCompliantFecFromOperationalData({
      documents,
      purchaseOrders,
      stockMovements,
      payslips,
      options: {
        siren: defaultTaxId || '123456789',
        startDate,
        endDate,
        currency,
        delimiter: '|',
        decimalSeparator: ',',
        includedJournals: { VE: true, BQ: true, AC: true, ST: true, PA: true },
      },
    });
    if (fecResult.entries.length > 0) {
      downloadOfficialFecFile(fecResult);
      onRecordAuditTrace?.(
        'EXPORT FEC CONFORME CIBLÉ',
        fecResult.fileName,
        `FEC conforme DGFiP généré du ${startDate} au ${endDate} (${fecResult.entries.length} lignes).`
      );
      onTriggerToast?.(
        `FEC conforme (${fecResult.fileName}) exporté sur la période ${formatDateFr(startDate)} → ${formatDateFr(endDate)} (${fecResult.entries.length} lignes).`
      );
    } else {
      exportPeriodicAccountingAndFiscalPlanToOfficialFEC(periodicPlan, companyName);
      onRecordAuditTrace?.(
        'EXPORT SYNTHÈSE FEC CIBLÉE',
        `${startDate} -> ${endDate}`,
        `Synthèse FEC exportée pour la période personnalisée ${startDate} au ${endDate}.`
      );
      onTriggerToast?.(
        `Synthèse FEC exportée pour la période du ${formatDateFr(startDate)} au ${formatDateFr(endDate)}.`
      );
    }
  };

  const handleExportFinancialSummaryCsv = () => {
    if (!dateValidation.isValid) return;
    const headers = [
      'Période Début',
      'Période Clôture',
      'Rubrique / Classe',
      'Code',
      'Débit',
      'Crédit',
      'Solde Net',
      'Devise',
    ];
    const rows: string[] = [
      [
        startDate,
        endDate,
        '"Produits HT (Classe 7)"',
        'CL7',
        '0',
        periodicPlan.totalRevenueHT.toFixed(2),
        periodicPlan.totalRevenueHT.toFixed(2),
        currency,
      ].join(';'),
      [
        startDate,
        endDate,
        '"Charges & Masse Salariale (Classe 6)"',
        'CL6',
        periodicPlan.totalExpensesHT.toFixed(2),
        '0',
        (-periodicPlan.totalExpensesHT).toFixed(2),
        currency,
      ].join(';'),
      [
        startDate,
        endDate,
        '"TVA Nette à Décaisser"',
        'TVA',
        '0',
        periodicPlan.netVatPayable.toFixed(2),
        periodicPlan.netVatPayable.toFixed(2),
        currency,
      ].join(';'),
      [
        startDate,
        endDate,
        '"Résultat Net Après Impôt"',
        'RN',
        '0',
        Number(periodicPlan.netAfterTaxResultHT ?? periodicPlan.operatingResultHT ?? 0).toFixed(2),
        Number(periodicPlan.netAfterTaxResultHT ?? periodicPlan.operatingResultHT ?? 0).toFixed(2),
        currency,
      ].join(';'),
      ...periodicPlan.accountingClasses.map((cls) =>
        [
          startDate,
          endDate,
          `"${(cls.classTitle || '').replace(/"/g, '""')}"`,
          `"${cls.classNumber}"`,
          (Number(cls.debitTotal) || 0).toFixed(2),
          (Number(cls.creditTotal) || 0).toFixed(2),
          (Number(cls.netBalance) || 0).toFixed(2),
          currency,
        ].join(';')
      ),
    ];

    const blob = new Blob([`\uFEFF${[headers.join(';'), ...rows].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Export_Financier_Periode_${startDate}_${endDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onRecordAuditTrace?.(
      'EXPORT FINANCIER CSV CIBLÉ',
      `${startDate} -> ${endDate}`,
      `Export financier CSV généré pour la période personnalisée du ${startDate} au ${endDate}.`
    );
    onTriggerToast?.(
      `Export financier CSV généré pour la période du ${formatDateFr(startDate)} au ${formatDateFr(endDate)}.`
    );
  };

  return (
    <section
      data-testid="custom-accounting-period-export-panel"
      aria-label="Période comptable personnalisée et exports financiers ciblés"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* En-tête */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
              Période Comptable Personnalisée — Exports Financiers &amp; Liasses Fiscales Ciblées
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Définissez librement vos dates de début et de clôture pour isoler les écritures et générer instantanément vos bilans, liasses fiscales (PDF, Excel, XML/EDI) et fichiers FEC.
          </p>
        </div>

        <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
          {dateValidation.isValid ? (
            <span>
              Plage active : <strong className="text-slate-900 dark:text-white">{formatDateFr(startDate)}</strong> →{' '}
              <strong className="text-slate-900 dark:text-white">{formatDateFr(endDate)}</strong> ({dateValidation.daysCount} j · {periodType})
            </span>
          ) : (
            <span className="text-rose-600 dark:text-rose-400 font-semibold">Plage invalide</span>
          )}
        </div>
      </div>

      <div className="p-5 space-y-5">
        {/* Sélecteur Début / Fin + Raccourcis Fiscaux */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-3">
            <label
              htmlFor="custom-accounting-start-date"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Date de début de période
            </label>
            <input
              id="custom-accounting-start-date"
              data-testid="custom-accounting-start-date-input"
              type="date"
              value={startDate}
              onChange={(e) => {
                onChangeStartDate(e.target.value);
                onChangePeriodType('Personnalisé');
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="lg:col-span-3">
            <label
              htmlFor="custom-accounting-end-date"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Date de fin / clôture
            </label>
            <input
              id="custom-accounting-end-date"
              data-testid="custom-accounting-end-date-input"
              type="date"
              value={endDate}
              onChange={(e) => {
                onChangeEndDate(e.target.value);
                onChangePeriodType('Personnalisé');
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="lg:col-span-6 space-y-1.5">
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Raccourcis fiscaux rapides
            </span>
            <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
              {(
                [
                  { id: 'month', label: 'Mois en cours' },
                  { id: 'q1', label: 'T1' },
                  { id: 'q2', label: 'T2' },
                  { id: 'q3', label: 'T3' },
                  { id: 'q4', label: 'T4' },
                  { id: 's1', label: 'S1' },
                  { id: 's2', label: 'S2' },
                  { id: 'ytd', label: `Exercice ${new Date().getFullYear()}` },
                  { id: 'prev_year', label: `Exercice ${new Date().getFullYear() - 1}` },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyQuickRange(preset.id)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Erreur si dates inversées */}
        {!dateValidation.isValid && (
          <div className="px-3.5 py-2.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{dateValidation.error}</span>
          </div>
        )}

        {/* Enregistrement de périodes personnalisées réutilisables */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          <form onSubmit={handleSaveCustomPeriod} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={customPeriodName}
              onChange={(e) => setCustomPeriodName(e.target.value)}
              placeholder="Nommer cette période (ex : Clôture intermédiaire S1)..."
              className="w-64 sm:w-72 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={!dateValidation.isValid}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 text-slate-700 dark:text-slate-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Bookmark className="w-3.5 h-3.5 shrink-0" />
              <span>Mémoriser la période</span>
            </button>
          </form>

          {savedPeriods.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Enregistrées :</span>
              {savedPeriods.map((sp) => {
                const isActive = sp.startDate === startDate && sp.endDate === endDate;
                return (
                  <div
                    key={sp.id}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${
                      isActive
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onChangeStartDate(sp.startDate);
                        onChangeEndDate(sp.endDate);
                        onChangePeriodType('Personnalisé');
                      }}
                      className="cursor-pointer hover:underline whitespace-nowrap"
                      title={`${sp.startDate} au ${sp.endDate}`}
                    >
                      {sp.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedPeriod(sp.id)}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label={`Supprimer ${sp.label}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Aperçu chiffré du périmètre capturé sur la période personnalisée */}
        <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-xs">
          <div className="px-3.5 py-3">
            <div className="text-slate-500 dark:text-slate-400">Pièces dans la période</div>
            <div className="mt-0.5 text-base font-mono font-bold tabular-nums text-slate-900 dark:text-white">
              {targetedCounts.totalRecords}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {targetedCounts.invCount} fact. · {targetedCounts.poCount} achats · {targetedCounts.payCount} paie
            </div>
          </div>

          <div className="px-3.5 py-3">
            <div className="text-slate-500 dark:text-slate-400">Produits HT (Cl. 7)</div>
            <div className="mt-0.5 text-base font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatCurrency(periodicPlan.totalRevenueHT, currency)}
            </div>
          </div>

          <div className="px-3.5 py-3">
            <div className="text-slate-500 dark:text-slate-400">Charges HT (Cl. 6)</div>
            <div className="mt-0.5 text-base font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
              {formatCurrency(periodicPlan.totalExpensesHT, currency)}
            </div>
          </div>

          <div className="px-3.5 py-3">
            <div className="text-slate-500 dark:text-slate-400">TVA nette due</div>
            <div className="mt-0.5 text-base font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {formatCurrency(periodicPlan.netVatPayable, currency)}
            </div>
          </div>

          <div className="px-3.5 py-3">
            <div className="text-slate-500 dark:text-slate-400">Résultat net estimé</div>
            <div
              className={`mt-0.5 text-base font-mono font-bold tabular-nums ${
                Number(periodicPlan.netAfterTaxResultHT ?? periodicPlan.operatingResultHT ?? 0) >= 0
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrency(
                Number(periodicPlan.netAfterTaxResultHT ?? periodicPlan.operatingResultHT ?? 0),
                currency
              )}
            </div>
          </div>
        </div>

        {/* Barre d'Exports Financiers & Liasses Fiscales Ciblées */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            data-testid="custom-period-export-liasse-pdf-btn"
            onClick={handleExportTargetedPdf}
            disabled={!dateValidation.isValid}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <FileDown className="w-3.5 h-3.5 shrink-0" />
            <span>Liasse Fiscale &amp; Bilan (PDF)</span>
          </button>

          <button
            type="button"
            data-testid="custom-period-export-audit-pdf-btn"
            onClick={handleExportTargetedAuditPdf}
            disabled={!dateValidation.isValid}
            className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Audit Financier Consolidé (PDF)</span>
          </button>

          <button
            type="button"
            data-testid="custom-period-export-excel-btn"
            onClick={handleExportTargetedExcel}
            disabled={!dateValidation.isValid}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
            <span>Liasse Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            data-testid="custom-period-export-xml-btn"
            onClick={handleExportTargetedXml}
            disabled={!dateValidation.isValid}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Télédéclaration XML / EDI</span>
          </button>

          <button
            type="button"
            data-testid="custom-period-export-fec-btn"
            onClick={handleExportTargetedFec}
            disabled={!dateValidation.isValid}
            className="px-3.5 py-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-45 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Fichier FEC DGFiP (.txt)</span>
          </button>

          <button
            type="button"
            data-testid="custom-period-export-csv-btn"
            onClick={handleExportFinancialSummaryCsv}
            disabled={!dateValidation.isValid}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Synthèse Financière (.csv)</span>
          </button>
        </div>
      </div>
    </section>
  );
};
