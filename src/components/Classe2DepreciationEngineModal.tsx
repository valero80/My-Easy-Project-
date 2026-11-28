import React, { useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  Calculator,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { formatAmountSpaced } from '../utils/i18n';

export interface Classe2FixedAssetRecord {
  id: string;
  assetCode: string;
  accountClass2: string; // e.g., '215400', '218200', '218300', '231300', '244100'
  accountAmort28: string; // e.g., '281540', '281820', '281830', '283130', '284410'
  designation: string;
  acquisitionDate: string; // YYYY-MM-DD
  grossValue: number;
  residualValue: number;
  usefulLifeYears: number;
  method: 'linear' | 'degressive';
  sourceOrigin: 'auto_plan_comptable' | 'manuel';
}

export interface ComputedClasse2ScheduleRow {
  asset: Classe2FixedAssetRecord;
  annualRatePct: number;
  effectiveRatePct: number;
  depreciableBase: number;
  priorDepreciation: number;
  periodDepreciation: number;
  cumulativeDepreciation: number;
  netBookValue: number;
  statusLabel: 'En cours d’amortissement' | 'Totalement amorti';
  multiYearPlan: Array<{
    fiscalYear: number;
    prorataDays: number;
    openingVnc: number;
    annuity: number;
    cumulativeDepr: number;
    closingVnc: number;
  }>;
}

export const CLASSE2_ACCOUNT_OPTIONS = [
  {
    account2: '213100',
    account28: '281310',
    label: '213100 — Logiciels, Licences & Progiciels (Classe 21)',
    defaultYears: 4,
  },
  {
    account2: '215400',
    account28: '281540',
    label: '215400 — Matériel Industriel, Engins & Outillage (Classe 21/24)',
    defaultYears: 5,
  },
  {
    account2: '218200',
    account28: '281820',
    label: '218200 — Matériel de Transport & Véhicules (Classe 24)',
    defaultYears: 5,
  },
  {
    account2: '218300',
    account28: '281830',
    label: '218300 — Matériel Informatique & Serveurs (Classe 24)',
    defaultYears: 3,
  },
  {
    account2: '231300',
    account28: '283130',
    label: '231300 — Bâtiments, Ateliers & Installations Techniques (Classe 23)',
    defaultYears: 20,
  },
  {
    account2: '244100',
    account28: '284410',
    label: '244100 — Mobilier, Matériel de Bureau & Agencements (Classe 24)',
    defaultYears: 10,
  },
];

function getDegressiveCoefficient(years: number): number {
  if (years <= 4) return 1.5;
  if (years <= 6) return 2.0;
  return 2.5;
}

export function computeClasse2AssetDepreciationSchedule(
  asset: Classe2FixedAssetRecord,
  periodStartDate: string,
  periodEndDate: string
): ComputedClasse2ScheduleRow {
  const gross = Math.max(0, Number(asset.grossValue) || 0);
  const residual = Math.min(gross, Math.max(0, Number(asset.residualValue) || 0));
  const depreciableBase = Math.max(0, Number((gross - residual).toFixed(2)));
  const life = Math.max(1, Math.round(Number(asset.usefulLifeYears) || 5));

  const linearRate = 100 / life;
  const coeff = asset.method === 'degressive' ? getDegressiveCoefficient(life) : 1;
  const effectiveRate = Number((linearRate * coeff).toFixed(2));

  const acqDate = new Date(`${asset.acquisitionDate || `${new Date().getFullYear()}-01-01`}T00:00:00Z`);
  const acqYear = Number.isNaN(acqDate.getTime()) ? new Date().getUTCFullYear() : acqDate.getUTCFullYear();
  const acqMonth = Number.isNaN(acqDate.getTime()) ? 0 : acqDate.getUTCMonth();
  const acqDay = Number.isNaN(acqDate.getTime()) ? 1 : acqDate.getUTCDate();

  // Prorata temporis sur base 360 jours (norme OHADA / fiscale) pour la 1ère année
  const firstYearDaysElapsed = Math.max(1, Math.min(360, (11 - acqMonth) * 30 + (30 - acqDay + 1)));

  const multiYearPlan: ComputedClasse2ScheduleRow['multiYearPlan'] = [];
  let remainingBase = depreciableBase;
  let runningCumul = 0;

  for (let idx = 0; idx < life + 1 && remainingBase > 0.01; idx++) {
    const fiscalYear = acqYear + idx;
    const yearsLeft = Math.max(1, life - idx);
    const prorataDays = idx === 0 ? firstYearDaysElapsed : 360;
    const prorataRatio = prorataDays / 360;

    let annuity = 0;
    if (asset.method === 'degressive') {
      const degressiveAmt = remainingBase * (effectiveRate / 100) * prorataRatio;
      const linearSwitchAmt = remainingBase / yearsLeft;
      annuity = Math.max(degressiveAmt, linearSwitchAmt);
    } else {
      annuity = depreciableBase * (linearRate / 100) * prorataRatio;
    }

    annuity = Math.min(remainingBase, Number(annuity.toFixed(2)));
    if (idx === life && remainingBase > 0) {
      annuity = Number(remainingBase.toFixed(2));
    }

    const openingVnc = Number((gross - runningCumul).toFixed(2));
    runningCumul = Number((runningCumul + annuity).toFixed(2));
    remainingBase = Math.max(0, Number((depreciableBase - runningCumul).toFixed(2)));
    const closingVnc = Math.max(residual, Number((gross - runningCumul).toFixed(2)));

    multiYearPlan.push({
      fiscalYear,
      prorataDays,
      openingVnc,
      annuity,
      cumulativeDepr: runningCumul,
      closingVnc,
    });
  }

  const targetYear = Number(periodEndDate.slice(0, 4)) || new Date().getFullYear();
  const startMs = new Date(`${periodStartDate}T00:00:00Z`).getTime();
  const endMs = new Date(`${periodEndDate}T00:00:00Z`).getTime();
  const periodDays =
    !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs
      ? Math.min(365, Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1))
      : 365;
  const periodFraction = Math.min(1, periodDays / 365);

  const priorRows = multiYearPlan.filter((r) => r.fiscalYear < targetYear);
  const currentYearRow = multiYearPlan.find((r) => r.fiscalYear === targetYear);

  const priorDepreciation = Number(
    priorRows.reduce((s, r) => s + r.annuity, 0).toFixed(2)
  );
  const rawPeriodDepr = currentYearRow ? currentYearRow.annuity * periodFraction : 0;
  const periodDepreciation = Math.min(
    Math.max(0, Number((depreciableBase - priorDepreciation).toFixed(2))),
    Number(rawPeriodDepr.toFixed(2))
  );
  const cumulativeDepreciation = Number((priorDepreciation + periodDepreciation).toFixed(2));
  const netBookValue = Math.max(residual, Number((gross - cumulativeDepreciation).toFixed(2)));

  return {
    asset,
    annualRatePct: Number(linearRate.toFixed(2)),
    effectiveRatePct: effectiveRate,
    depreciableBase,
    priorDepreciation,
    periodDepreciation,
    cumulativeDepreciation,
    netBookValue,
    statusLabel: netBookValue <= residual + 0.01 ? 'Totalement amorti' : 'En cours d’amortissement',
    multiYearPlan,
  };
}

export interface Classe2DepreciationEngineModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyName: string;
  countryName: string;
  accountingStandardLabel: string;
  officialCurrencyCode: string;
  periodLabel: string;
  periodStartDate: string;
  periodEndDate: string;
  assets: Classe2FixedAssetRecord[];
  onAddAsset: (asset: Classe2FixedAssetRecord) => void;
  onDeleteAsset: (assetId: string) => void;
  onPostDepreciationToJournal: (
    totalPeriodDepreciation: number,
    breakdownSummary: string
  ) => void;
  onTriggerToast?: (msg: string) => void;
}

export const Classe2DepreciationEngineModal: React.FC<Classe2DepreciationEngineModalProps> = ({
  isOpen,
  onClose,
  companyName,
  countryName,
  accountingStandardLabel,
  officialCurrencyCode,
  periodLabel,
  periodStartDate,
  periodEndDate,
  assets,
  onAddAsset,
  onDeleteAsset,
  onPostDepreciationToJournal,
  onTriggerToast,
}) => {
  const [selectedAssetId, setSelectedAssetId] = useState<string>('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newAccount2, setNewAccount2] = useState('215400');
  const [newDesignation, setNewDesignation] = useState('');
  const [newAcqDate, setNewAcqDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newGrossValue, setNewGrossValue] = useState('');
  const [newResidualValue, setNewResidualValue] = useState('0');
  const [newLifeYears, setNewLifeYears] = useState('5');
  const [newMethod, setNewMethod] = useState<'linear' | 'degressive'>('linear');

  const computedRows = useMemo(
    () =>
      assets.map((asset) =>
        computeClasse2AssetDepreciationSchedule(asset, periodStartDate, periodEndDate)
      ),
    [assets, periodStartDate, periodEndDate]
  );

  const activeAssetSchedule = useMemo(() => {
    if (computedRows.length === 0) return null;
    return computedRows.find((r) => r.asset.id === selectedAssetId) || computedRows[0];
  }, [computedRows, selectedAssetId]);

  const totals = useMemo(() => {
    return computedRows.reduce(
      (acc, r) => ({
        gross: Number((acc.gross + r.asset.grossValue).toFixed(2)),
        prior: Number((acc.prior + r.priorDepreciation).toFixed(2)),
        period: Number((acc.period + r.periodDepreciation).toFixed(2)),
        cumul: Number((acc.cumul + r.cumulativeDepreciation).toFixed(2)),
        vnc: Number((acc.vnc + r.netBookValue).toFixed(2)),
      }),
      { gross: 0, prior: 0, period: 0, cumul: 0, vnc: 0 }
    );
  }, [computedRows]);

  if (!isOpen) return null;

  const fmt = (amount: number) => `${formatAmountSpaced(amount)} ${officialCurrencyCode}`;

  const handleCreateAsset = (e: React.FormEvent) => {
    e.preventDefault();
    const gross = Number(newGrossValue);
    if (!newDesignation.trim() || !Number.isFinite(gross) || gross <= 0) {
      onTriggerToast?.('Veuillez saisir une désignation et une valeur brute supérieure à 0.');
      return;
    }
    const meta =
      CLASSE2_ACCOUNT_OPTIONS.find((o) => o.account2 === newAccount2) ||
      CLASSE2_ACCOUNT_OPTIONS[1];
    const nextAsset: Classe2FixedAssetRecord = {
      id: `c2_${Date.now()}`,
      assetCode: `IMM-${meta.account2.slice(0, 3)}-${String(assets.length + 1).padStart(2, '0')}`,
      accountClass2: meta.account2,
      accountAmort28: meta.account28,
      designation: newDesignation.trim(),
      acquisitionDate: newAcqDate,
      grossValue: Number(gross.toFixed(2)),
      residualValue: Math.max(0, Number(newResidualValue) || 0),
      usefulLifeYears: Math.max(1, Math.round(Number(newLifeYears) || meta.defaultYears)),
      method: newMethod,
      sourceOrigin: 'manuel',
    };
    onAddAsset(nextAsset);
    setSelectedAssetId(nextAsset.id);
    setNewDesignation('');
    setNewGrossValue('');
    setShowAddForm(false);
  };

  const handleExportDepreciationPDF = () => {
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    pdf.setFillColor(15, 23, 42);
    pdf.rect(0, 0, 297, 32, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.text(companyName.toUpperCase(), 14, 13);
    pdf.setTextColor(251, 191, 36);
    pdf.setFontSize(10);
    pdf.text(
      `TABLEAU AUTOMATIQUE D’AMORTISSEMENT DES ACTIFS IMMOBILISÉS — CLASSE 2 (${accountingStandardLabel})`,
      14,
      20
    );
    pdf.setTextColor(203, 213, 225);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.text(
      `Pays : ${countryName} · Période : ${periodLabel} · Devise : ${officialCurrencyCode} · Actifs : ${computedRows.length}`,
      14,
      27
    );

    autoTable(pdf, {
      startY: 38,
      head: [
        [
          'Code & Compte Cl.2',
          'Désignation de l’Actif Immobilisé',
          'Acq.',
          'Méthode / Taux',
          `Valeur Brute (${officialCurrencyCode})`,
          `Amort. Antérieurs`,
          `Dotation Période (681)`,
          `Cumul Amort. (28)`,
          `V.N.C Clôture`,
        ],
      ],
      body: computedRows.map((r) => [
        `${r.asset.assetCode}\n${r.asset.accountClass2} / ${r.asset.accountAmort28}`,
        r.asset.designation,
        r.asset.acquisitionDate,
        `${r.asset.method === 'degressive' ? 'Dégressif' : 'Linéaire'} (${r.effectiveRatePct}% · ${r.asset.usefulLifeYears}a)`,
        formatAmountSpaced(r.asset.grossValue),
        formatAmountSpaced(r.priorDepreciation),
        formatAmountSpaced(r.periodDepreciation),
        formatAmountSpaced(r.cumulativeDepreciation),
        formatAmountSpaced(r.netBookValue),
      ]),
      foot: [
        [
          'TOTAL CLASSE 2',
          `${computedRows.length} immobilisation(s)`,
          '—',
          '—',
          formatAmountSpaced(totals.gross),
          formatAmountSpaced(totals.prior),
          formatAmountSpaced(totals.period),
          formatAmountSpaced(totals.cumul),
          formatAmountSpaced(totals.vnc),
        ],
      ],
      styles: { fontSize: 7.5, cellPadding: 2.4 },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      footStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right' },
        8: { halign: 'right', fontStyle: 'bold' },
      },
    });

    if (activeAssetSchedule) {
      const lastY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 120;
      const startPlanY = lastY + 10 > 165 ? 18 : lastY + 10;
      if (startPlanY === 18) pdf.addPage();
      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.text(
        `PLAN PLURIANNUEL DÉTAILLÉ — ${activeAssetSchedule.asset.assetCode} : ${activeAssetSchedule.asset.designation}`,
        14,
        startPlanY
      );
      autoTable(pdf, {
        startY: startPlanY + 4,
        head: [
          [
            'Exercice',
            'Prorata (jours/360)',
            `VNC Ouverture (${officialCurrencyCode})`,
            `Annuité Amortissement (${officialCurrencyCode})`,
            `Cumul Amortissements (${officialCurrencyCode})`,
            `VNC Clôture (${officialCurrencyCode})`,
          ],
        ],
        body: activeAssetSchedule.multiYearPlan.map((p) => [
          String(p.fiscalYear),
          `${p.prorataDays} / 360`,
          formatAmountSpaced(p.openingVnc),
          formatAmountSpaced(p.annuity),
          formatAmountSpaced(p.cumulativeDepr),
          formatAmountSpaced(p.closingVnc),
        ]),
        styles: { fontSize: 7.5, cellPadding: 2.2 },
        headStyles: { fillColor: [29, 78, 216], textColor: [255, 255, 255] },
        columnStyles: {
          2: { halign: 'right' },
          3: { halign: 'right', fontStyle: 'bold' },
          4: { halign: 'right' },
          5: { halign: 'right', fontStyle: 'bold' },
        },
      });
    }

    const safeCompany = companyName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 28);
    pdf.save(`Tableau_Amortissement_Classe2_${safeCompany}_${periodEndDate}.pdf`);
    onTriggerToast?.('Tableau d’amortissement Classe 2 exporté en PDF A4.');
  };

  const handleExportDepreciationExcel = () => {
    const wb = XLSX.utils.book_new();
    const summaryRows = [
      ['TABLEAU AUTOMATIQUE D’AMORTISSEMENT DES ACTIFS IMMOBILISÉS (CLASSE 2)'],
      [`Entreprise : ${companyName}`, `Norme : ${accountingStandardLabel}`, `Période : ${periodLabel}`, `Devise : ${officialCurrencyCode}`],
      [],
      [
        'Code Actif',
        'Compte Classe 2',
        'Compte Amort. 28',
        'Désignation',
        'Date Acquisition',
        'Méthode',
        'Durée (ans)',
        'Taux (%)',
        'Valeur Brute',
        'Amort. Antérieurs',
        'Dotation Période (681)',
        'Amort. Cumulés',
        'VNC Clôture',
      ],
      ...computedRows.map((r) => [
        r.asset.assetCode,
        r.asset.accountClass2,
        r.asset.accountAmort28,
        r.asset.designation,
        r.asset.acquisitionDate,
        r.asset.method === 'degressive' ? 'Dégressif' : 'Linéaire',
        r.asset.usefulLifeYears,
        r.effectiveRatePct,
        r.asset.grossValue,
        r.priorDepreciation,
        r.periodDepreciation,
        r.cumulativeDepreciation,
        r.netBookValue,
      ]),
      [],
      [
        'TOTAL',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        totals.gross,
        totals.prior,
        totals.period,
        totals.cumul,
        totals.vnc,
      ],
    ];
    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Synthese_Classe_2');

    if (activeAssetSchedule) {
      const planRows = [
        [`PLAN PLURIANNUEL — ${activeAssetSchedule.asset.assetCode} (${activeAssetSchedule.asset.designation})`],
        ['Exercice', 'Prorata (j/360)', 'VNC Ouverture', 'Annuité', 'Cumul Amortissements', 'VNC Clôture'],
        ...activeAssetSchedule.multiYearPlan.map((p) => [
          p.fiscalYear,
          p.prorataDays,
          p.openingVnc,
          p.annuity,
          p.cumulativeDepr,
          p.closingVnc,
        ]),
      ];
      const wsPlan = XLSX.utils.aoa_to_sheet(planRows);
      XLSX.utils.book_append_sheet(wb, wsPlan, 'Plan_Pluriannuel');
    }

    XLSX.writeFile(wb, `Tableau_Amortissement_Classe2_${periodEndDate}.xlsx`);
    onTriggerToast?.('Tableau d’amortissement Classe 2 exporté au format Excel (.xlsx).');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-3 sm:p-5">
      <div className="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 shrink-0">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-blue-600 text-white shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <span className="font-bold text-blue-600 dark:text-blue-400">
                  Classe 2 — Plan Comptable ({accountingStandardLabel})
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{periodLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold">{officialCurrencyCode}</span>
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Tableau d&apos;Amortissement Automatique des Actifs Immobilisés (Classe 2)
              </h3>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddForm ? 'Fermer' : '+ Immobilisation Cl. 2'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportDepreciationPDF}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Exporter PDF A4</span>
            </button>
            <button
              type="button"
              onClick={handleExportDepreciationExcel}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exporter Excel</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {/* KPIs Classe 2 */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3.5">
              <div className="text-[11px] text-slate-500">Actifs Brut (Classe 2)</div>
              <div className="mt-1 text-base font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                {fmt(totals.gross)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3.5">
              <div className="text-[11px] text-slate-500">Amort. Antérieurs (28xx)</div>
              <div className="mt-1 text-base font-extrabold font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {fmt(totals.prior)}
              </div>
            </div>
            <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30 p-3.5">
              <div className="text-[11px] text-blue-700 dark:text-blue-300 font-semibold">
                Dotation Période (Cpte 6811)
              </div>
              <div className="mt-1 text-base font-extrabold font-mono tabular-nums text-blue-700 dark:text-blue-400">
                {fmt(totals.period)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3.5">
              <div className="text-[11px] text-slate-500">Amortissements Cumulés</div>
              <div className="mt-1 text-base font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {fmt(totals.cumul)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                Valeur Nette Comptable (VNC)
              </div>
              <div className="mt-1 text-base font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {fmt(totals.vnc)}
              </div>
            </div>
          </div>

          {/* Formulaire d'ajout d'une immobilisation Classe 2 */}
          {showAddForm && (
            <form
              onSubmit={handleCreateAsset}
              className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-4 space-y-3"
            >
              <h4 className="font-bold text-slate-900 dark:text-white">
                Enregistrer un Actif Immobilisé (Classe 2) pour Calcul Automatique
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="lg:col-span-2">
                  <label className="block font-semibold mb-1">Compte Plan Comptable (Classe 2) *</label>
                  <select
                    value={newAccount2}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewAccount2(val);
                      const opt = CLASSE2_ACCOUNT_OPTIONS.find((o) => o.account2 === val);
                      if (opt) setNewLifeYears(String(opt.defaultYears));
                    }}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                  >
                    {CLASSE2_ACCOUNT_OPTIONS.map((opt) => (
                      <option key={opt.account2} value={opt.account2}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="lg:col-span-2">
                  <label className="block font-semibold mb-1">Désignation de l&apos;immobilisation *</label>
                  <input
                    type="text"
                    required
                    value={newDesignation}
                    onChange={(e) => setNewDesignation(e.target.value)}
                    placeholder="Ex: Pelleteuse Hydraulique CAT 320 / Serveur Dell PowerEdge"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Date mise en service *</label>
                  <input
                    type="date"
                    required
                    value={newAcqDate}
                    onChange={(e) => setNewAcqDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Valeur Brute HT ({officialCurrencyCode}) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    value={newGrossValue}
                    onChange={(e) => setNewGrossValue(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Méthode &amp; Durée (ans) *</label>
                  <div className="flex gap-1.5">
                    <select
                      value={newMethod}
                      onChange={(e) => setNewMethod(e.target.value as 'linear' | 'degressive')}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-semibold"
                    >
                      <option value="linear">Linéaire</option>
                      <option value="degressive">Dégressif</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      max="50"
                      required
                      value={newLifeYears}
                      onChange={(e) => setNewLifeYears(e.target.value)}
                      className="w-16 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 font-mono text-center font-bold"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-semibold mb-1">
                    Valeur Résiduelle ({officialCurrencyCode})
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={newResidualValue}
                      onChange={(e) => setNewResidualValue(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer shrink-0"
                    >
                      Calculer
                    </button>
                  </div>
                </div>
              </div>
            </form>
          )}

          {/* Tableau récapitulatif des actifs immobilisés Classe 2 */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                <Layers className="w-4 h-4 text-blue-400" />
                <span>
                  Registre Automatisé des Immobilisations Amortissables (Classe 2 : {computedRows.length} poste(s))
                </span>
              </div>
              {totals.period > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onPostDepreciationToJournal(
                      totals.period,
                      `${computedRows.length} actif(s) Classe 2 (${periodLabel})`
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Imputer Dotation ({fmt(totals.period)}) au Livre-Journal (6811 → 28xx)</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[10px] font-bold uppercase text-slate-500">
                    <th className="py-2.5 px-3">Compte Cl. 2 / Code</th>
                    <th className="py-2.5 px-3">Immobilisation</th>
                    <th className="py-2.5 px-3">Méthode &amp; Taux</th>
                    <th className="py-2.5 px-3 text-right">Brut</th>
                    <th className="py-2.5 px-3 text-right">Antérieurs</th>
                    <th className="py-2.5 px-3 text-right">Dotation Période</th>
                    <th className="py-2.5 px-3 text-right">Cumul 28xx</th>
                    <th className="py-2.5 px-3 text-right">V.N.C Clôture</th>
                    <th className="py-2.5 px-3 text-right">Plan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {computedRows.map((row) => {
                    const isSelected = activeAssetSchedule?.asset.id === row.asset.id;
                    return (
                      <tr
                        key={row.asset.id}
                        onClick={() => setSelectedAssetId(row.asset.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-blue-600 dark:text-blue-400">
                            {row.asset.accountClass2}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {row.asset.assetCode} · Amort {row.asset.accountAmort28}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {row.asset.designation}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Acq. {row.asset.acquisitionDate} · {row.statusLabel}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-sans text-[11px]">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {row.asset.method === 'degressive' ? 'Dégressif' : 'Linéaire'}
                          </span>
                          <span className="block text-slate-500 font-mono">
                            {row.effectiveRatePct}% / an ({row.asset.usefulLifeYears} ans)
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold">
                          {fmt(row.asset.grossValue)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-slate-500">
                          {fmt(row.priorDepreciation)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-blue-600 dark:text-blue-400">
                          {fmt(row.periodDepreciation)}
                        </td>
                        <td className="py-2.5 px-3 text-right text-amber-600 dark:text-amber-400">
                          {fmt(row.cumulativeDepreciation)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {fmt(row.netBookValue)}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setSelectedAssetId(row.asset.id);
                              }}
                              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 font-sans text-[11px] font-semibold cursor-pointer"
                            >
                              {isSelected ? 'Affiché' : 'Détails'}
                            </button>
                            {row.asset.sourceOrigin === 'manuel' && (
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  onDeleteAsset(row.asset.id);
                                }}
                                className="p-1 rounded border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 cursor-pointer"
                                title="Supprimer cet actif personnalisé"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Plan pluriannuel détaillé année par année pour l'immobilisation sélectionnée */}
          {activeAssetSchedule && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-100 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900 dark:text-white">
                  Plan Pluriannuel d&apos;Amortissement —{' '}
                  <span className="font-mono text-blue-600 dark:text-blue-400">
                    {activeAssetSchedule.asset.accountClass2}
                  </span>{' '}
                  · {activeAssetSchedule.asset.designation}
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  Base amortissable : {fmt(activeAssetSchedule.depreciableBase)} · Taux effectif :{' '}
                  {activeAssetSchedule.effectiveRatePct}%
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-[10px] font-bold uppercase text-slate-500">
                      <th className="py-2 px-3">Exercice Fiscal</th>
                      <th className="py-2 px-3 text-center">Prorata Temporis</th>
                      <th className="py-2 px-3 text-right">VNC Ouverture</th>
                      <th className="py-2 px-3 text-right">Annuité d&apos;Amortissement</th>
                      <th className="py-2 px-3 text-right">Amortissements Cumulés</th>
                      <th className="py-2 px-3 text-right">VNC Clôture</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                    {activeAssetSchedule.multiYearPlan.map((yr) => (
                      <tr key={yr.fiscalYear} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                          Exercice {yr.fiscalYear}
                        </td>
                        <td className="py-2 px-3 text-center text-slate-500">
                          {yr.prorataDays} / 360 j
                        </td>
                        <td className="py-2 px-3 text-right">{fmt(yr.openingVnc)}</td>
                        <td className="py-2 px-3 text-right font-bold text-blue-600 dark:text-blue-400">
                          {fmt(yr.annuity)}
                        </td>
                        <td className="py-2 px-3 text-right text-amber-600 dark:text-amber-400">
                          {fmt(yr.cumulativeDepr)}
                        </td>
                        <td className="py-2 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {fmt(yr.closingVnc)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
