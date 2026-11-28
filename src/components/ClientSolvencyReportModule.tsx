import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Globe,
  ShieldAlert,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';
import {
  ClientProfileRecord,
  ClientSolvencyInvoiceLine,
  DocumentCustomizationConfig,
  ExportableDocument,
  ExportableProject,
  exportClientSolvencyReportToPDF,
} from '../utils/exporters';
import {
  Currency,
  Language,
  convertCurrencyAmount,
  formatCurrency,
  getOfficialCurrencyCode,
  resolveClientPreferredLanguage,
} from '../utils/i18n';

export interface ClientSolvencySummary {
  key: string;
  clientName: string;
  clientCode?: string;
  clientEmail?: string;
  clientPhone?: string;
  clientAddress?: string;
  clientRccm?: string;
  clientTaxId?: string;
  preferredLanguage: Language;
  preferredCurrency: Currency;
  solvencyClass: 'A' | 'B' | 'C' | 'D';
  solvencyIndex: number;
  riskLabel: string;
  orderDecisionHeadline: string;
  orderDecisionRecommendation: string;
  recommendedCreditCap: number;
  totalBilled: number;
  totalPaid: number;
  outstandingBalance: number;
  overdueAmount: number;
  collectionRatePct: number;
  cumulativeDelayDays: number;
  averageDelayDays: number;
  maxDelayDays: number;
  lateIncidentsCount: number;
  criticalOver30Count: number;
  onTimePaidCount: number;
  totalInvoicesCount: number;
  invoiceHistory: ClientSolvencyInvoiceLine[];
}

export type SolvencyDocumentInput = ExportableDocument & {
  paymentHistory?: Array<{
    date?: string;
    amount?: number;
  }>;
};

interface ClientSolvencyReportModuleProps {
  clientProfiles: ClientProfileRecord[];
  documents: SolvencyDocumentInput[];
  projects: ExportableProject[];
  currency: Currency;
  companyName: string;
  companyLogo?: string;
  docCustomization?: DocumentCustomizationConfig;
  analystName?: string;
  onReportGenerated?: (summary: ClientSolvencySummary, filename: string) => void;
}

const DAY_MS = 1000 * 60 * 60 * 24;

function parseIsoDayMs(raw?: string): number | null {
  const clean = (raw || '').trim().slice(0, 10);
  if (!clean) return null;
  const dt = new Date(`${clean}T00:00:00`);
  const ms = dt.getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function computeClientSolvencyProfiles(
  clientProfiles: ClientProfileRecord[],
  documents: SolvencyDocumentInput[],
  projects: ExportableProject[],
  displayCurrency: Currency
): ClientSolvencySummary[] {
  const baseCurr = getOfficialCurrencyCode(displayCurrency);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayMs = today.getTime();

  type ClientBucket = {
    key: string;
    clientName: string;
    profile?: ClientProfileRecord;
    docs: SolvencyDocumentInput[];
  };

  const buckets = new Map<string, ClientBucket>();

  const ensureBucket = (rawName: string, profile?: ClientProfileRecord): ClientBucket | null => {
    const cleanName = (rawName || '').trim();
    if (!cleanName) return null;
    const key = cleanName.toLowerCase();
    const existing = buckets.get(key);
    if (existing) {
      if (profile && !existing.profile) existing.profile = profile;
      return existing;
    }
    const created: ClientBucket = {
      key,
      clientName: cleanName,
      profile,
      docs: [],
    };
    buckets.set(key, created);
    return created;
  };

  clientProfiles.forEach((cp) => {
    ensureBucket(cp.displayName || cp.name, cp);
  });
  projects.forEach((p) => {
    ensureBucket(p.clientName);
  });
  documents.forEach((d) => {
    const bucket = ensureBucket(d.clientName, d.clientProfile);
    if (bucket) {
      bucket.docs.push(d);
    }
  });

  const results: ClientSolvencySummary[] = [];

  buckets.forEach((bucket) => {
    const billingDocs = bucket.docs.filter(
      (d) => d.status !== 'cancelled' && (d.docType === 'invoice' || d.docType === 'proforma')
    );

    let totalBilled = 0;
    let totalPaid = 0;
    let outstandingBalance = 0;
    let overdueAmount = 0;
    let cumulativeDelayDays = 0;
    let maxDelayDays = 0;
    let lateIncidentsCount = 0;
    let criticalOver30Count = 0;
    let onTimePaidCount = 0;

    const invoiceHistory: ClientSolvencyInvoiceLine[] = billingDocs
      .map((docItem) => {
        const docCurr = getOfficialCurrencyCode(docItem.currency || baseCurr);
        const totalConverted = convertCurrencyAmount(
          Math.max(0, Number(docItem.totalAmount) || 0),
          docCurr,
          baseCurr
        );
        const paidConverted = Math.min(
          totalConverted,
          convertCurrencyAmount(Math.max(0, Number(docItem.paidAmount) || 0), docCurr, baseCurr)
        );
        const remainingConverted = Math.max(0, Number((totalConverted - paidConverted).toFixed(2)));

        const isSettled =
          docItem.status === 'paid' || (totalConverted > 0 && remainingConverted <= 0.01);

        const dueMs = parseIsoDayMs(docItem.dueDate);
        const historyEntries = Array.isArray(docItem.paymentHistory)
          ? [...docItem.paymentHistory].sort((a, b) =>
              (a.date || '').localeCompare(b.date || '')
            )
          : [];
        const latestPaymentDate =
          historyEntries.length > 0 ? historyEntries[historyEntries.length - 1].date : undefined;
        const latestPayMs = parseIsoDayMs(latestPaymentDate);

        let delayDays = 0;
        let statusLabel = 'Émis';
        let paymentDateLabel = latestPaymentDate || '—';

        if (docItem.status === 'draft') {
          statusLabel = 'Brouillon';
          paymentDateLabel = '—';
        } else if (isSettled) {
          if (dueMs !== null && latestPayMs !== null && latestPayMs > dueMs) {
            delayDays = Math.floor((latestPayMs - dueMs) / DAY_MS);
          }
          if (delayDays > 0) {
            statusLabel = `Payé (+${delayDays}j)`;
            lateIncidentsCount += 1;
            if (delayDays > 30) criticalOver30Count += 1;
          } else {
            statusLabel = 'Payé à temps';
            onTimePaidCount += 1;
          }
        } else {
          if (dueMs !== null && todayMs > dueMs) {
            delayDays = Math.floor((todayMs - dueMs) / DAY_MS);
          }
          if (delayDays > 0) {
            statusLabel = paidConverted > 0 ? `Partiel · Retard (+${delayDays}j)` : `En retard (+${delayDays}j)`;
            overdueAmount += remainingConverted;
            lateIncidentsCount += 1;
            if (delayDays > 30) criticalOver30Count += 1;
          } else {
            statusLabel = paidConverted > 0 ? 'Partiel · À échéance' : 'À échéance';
          }
        }

        if (docItem.status !== 'draft') {
          totalBilled += totalConverted;
          totalPaid += paidConverted;
          outstandingBalance += remainingConverted;
          cumulativeDelayDays += delayDays;
          if (delayDays > maxDelayDays) maxDelayDays = delayDays;
        }

        return {
          docNumber: docItem.docNumber,
          projectName: docItem.projectName || 'Projet',
          issueDate: (docItem.issueDate || '').slice(0, 10) || '—',
          dueDate: (docItem.dueDate || '').slice(0, 10) || '—',
          totalAmount: Number(totalConverted.toFixed(2)),
          paidAmount: Number(paidConverted.toFixed(2)),
          remainingAmount: remainingConverted,
          statusLabel,
          paymentDateLabel,
          delayDays,
          currency: baseCurr,
        };
      })
      .sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || ''));

    const activeInvoicesCount = billingDocs.filter((d) => d.status !== 'draft').length;
    const collectionRatePct =
      totalBilled > 0 ? Math.min(100, (totalPaid / totalBilled) * 100) : 100;
    const overdueShare = totalBilled > 0 ? overdueAmount / totalBilled : 0;
    const averageDelayDays =
      lateIncidentsCount > 0 ? Math.round(cumulativeDelayDays / lateIncidentsCount) : 0;

    let solvencyIndex = 100;
    if (activeInvoicesCount > 0) {
      const overduePenalty = Math.min(35, Math.round(overdueShare * 55));
      const delayPenalty = Math.min(30, Math.round(cumulativeDelayDays * 0.45));
      const criticalPenalty = Math.min(20, criticalOver30Count * 10);
      const collectionPenalty =
        collectionRatePct < 100 ? Math.min(15, Math.round((100 - collectionRatePct) * 0.15)) : 0;
      solvencyIndex = Math.max(
        5,
        Math.min(100, 100 - overduePenalty - delayPenalty - criticalPenalty - collectionPenalty)
      );
    }

    let solvencyClass: 'A' | 'B' | 'C' | 'D' = 'A';
    let riskLabel = 'Solvabilité Excellente';
    let orderDecisionHeadline = 'Feu vert — Validation standard autorisée';
    let orderDecisionRecommendation =
      'Historique de règlement maîtrisé. Les prochaines commandes peuvent être engagées selon les conditions contractuelles habituelles (échéance 30 jours) dans la limite du plafond conseillé.';
    let creditCapMultiplier = 0.5;

    if (solvencyIndex >= 80 && criticalOver30Count === 0) {
      solvencyClass = 'A';
      riskLabel = 'Solvabilité Excellente';
      orderDecisionHeadline = 'Feu vert — Validation standard autorisée';
      orderDecisionRecommendation =
        activeInvoicesCount === 0
          ? 'Aucun incident de paiement enregistré à ce jour. Validation des premières commandes recommandée avec acompte de démarrage standard (30%).'
          : 'Comportement de paiement fiable et retards négligeables. Les prochaines commandes peuvent être validées aux conditions standards avec suivi trimestriel.';
      creditCapMultiplier = 0.55;
    } else if (solvencyIndex >= 60) {
      solvencyClass = 'B';
      riskLabel = 'Solvabilité Satisfaisante';
      orderDecisionHeadline = 'Validation sous acompte renforcé (30% à 40%)';
      orderDecisionRecommendation =
        'Quelques décalages de trésorerie observés sur les échéances passées. Exiger un acompte ferme de 30% à 40% à la commande et une facturation par jalons d’avancement.';
      creditCapMultiplier = 0.35;
    } else if (solvencyIndex >= 40) {
      solvencyClass = 'C';
      riskLabel = 'Risque Élevé · Sous Surveillance';
      orderDecisionHeadline = 'Validation conditionnelle — Acompte 50% & apurement requis';
      orderDecisionRecommendation =
        'Retards cumulés significatifs et/ou encours échu élevé. Conditionner toute nouvelle commande au règlement préalable des factures échues et à un acompte minimum de 50% avant approvisionnement.';
      creditCapMultiplier = 0.15;
    } else {
      solvencyClass = 'D';
      riskLabel = 'Risque Critique · Défaut';
      orderDecisionHeadline = 'Suspension du crédit — Paiement comptant exigé';
      orderDecisionRecommendation =
        'Exposition critique aux impayés et retards sévères (> 30 jours). Bloquer tout nouvel encours à crédit ; exiger l’apurement intégral des arriérés et un prépaiement à 100% ou garantie bancaire pour toute nouvelle commande.';
      creditCapMultiplier = 0;
    }

    const baseCreditFloor = convertCurrencyAmount(2500, 'EUR', baseCurr);
    const recommendedCreditCap =
      solvencyClass === 'D'
        ? 0
        : Math.max(
            totalBilled > 0 ? Math.round(totalBilled * creditCapMultiplier) : Math.round(baseCreditFloor),
            solvencyClass === 'A' ? Math.round(baseCreditFloor) : 0
          );

    const profile = bucket.profile;
    const preferredLanguage = resolveClientPreferredLanguage(
      profile?.preferredLanguage ||
        bucket.docs.find((d) => d.preferredLanguage)?.preferredLanguage,
      'fr'
    );

    results.push({
      key: bucket.key,
      clientName: bucket.clientName,
      clientCode: profile?.clientCode,
      clientEmail: profile?.email || bucket.docs.find((d) => d.clientEmail)?.clientEmail,
      clientPhone: profile?.phone || profile?.whatsappPhone || bucket.docs.find((d) => d.clientPhone)?.clientPhone,
      clientAddress:
        [profile?.address, profile?.city, profile?.country].filter(Boolean).join(', ') ||
        bucket.docs.find((d) => d.clientAddress)?.clientAddress,
      clientRccm: profile?.rccmNumber || bucket.docs.find((d) => d.clientRccmOrId)?.clientRccmOrId,
      clientTaxId:
        profile?.taxIdNumber ||
        profile?.nifNumber ||
        bucket.docs.find((d) => d.clientTaxId)?.clientTaxId,
      preferredLanguage,
      preferredCurrency: getOfficialCurrencyCode(
        profile?.preferredCurrency ||
          bucket.docs.find((d) => d.clientCurrency)?.clientCurrency ||
          baseCurr
      ),
      solvencyClass,
      solvencyIndex,
      riskLabel,
      orderDecisionHeadline,
      orderDecisionRecommendation,
      recommendedCreditCap,
      totalBilled: Number(totalBilled.toFixed(2)),
      totalPaid: Number(totalPaid.toFixed(2)),
      outstandingBalance: Number(outstandingBalance.toFixed(2)),
      overdueAmount: Number(overdueAmount.toFixed(2)),
      collectionRatePct: Number(collectionRatePct.toFixed(1)),
      cumulativeDelayDays,
      averageDelayDays,
      maxDelayDays,
      lateIncidentsCount,
      criticalOver30Count,
      onTimePaidCount,
      totalInvoicesCount: activeInvoicesCount,
      invoiceHistory,
    });
  });

  // Sort high risk & overdue clients first so financial controllers see critical accounts right away
  return results.sort((a, b) => {
    if (a.solvencyIndex !== b.solvencyIndex) return a.solvencyIndex - b.solvencyIndex;
    if (a.overdueAmount !== b.overdueAmount) return b.overdueAmount - a.overdueAmount;
    return b.totalBilled - a.totalBilled;
  });
}

export const ClientSolvencyReportModule: React.FC<ClientSolvencyReportModuleProps> = ({
  clientProfiles,
  documents,
  projects,
  currency,
  companyName,
  companyLogo,
  docCustomization,
  analystName,
  onReportGenerated,
}) => {
  const [riskFilter, setRiskFilter] = useState<'all' | 'watch' | 'delayed'>('all');
  const [selectedClientKey, setSelectedClientKey] = useState<string>('');
  const [lastExportedRef, setLastExportedRef] = useState<string | null>(null);

  const allProfiles = useMemo(
    () => computeClientSolvencyProfiles(clientProfiles, documents, projects, currency),
    [clientProfiles, documents, projects, currency]
  );

  const filteredProfiles = useMemo(() => {
    if (riskFilter === 'watch') {
      return allProfiles.filter((c) => c.solvencyClass === 'C' || c.solvencyClass === 'D');
    }
    if (riskFilter === 'delayed') {
      return allProfiles.filter((c) => c.cumulativeDelayDays > 0 || c.overdueAmount > 0);
    }
    return allProfiles;
  }, [allProfiles, riskFilter]);

  const activeClient = useMemo(() => {
    if (selectedClientKey) {
      const match = filteredProfiles.find((c) => c.key === selectedClientKey);
      if (match) return match;
      const fallbackMatch = allProfiles.find((c) => c.key === selectedClientKey);
      if (fallbackMatch) return fallbackMatch;
    }
    return filteredProfiles[0] || allProfiles[0] || null;
  }, [allProfiles, filteredProfiles, selectedClientKey]);

  const handleExportPdf = (target: ClientSolvencySummary) => {
    const filename = exportClientSolvencyReportToPDF({
      companyName,
      companyLogo,
      customization: docCustomization,
      currency,
      clientName: target.clientName,
      clientCode: target.clientCode,
      clientEmail: target.clientEmail,
      clientPhone: target.clientPhone,
      clientAddress: target.clientAddress,
      clientRccm: target.clientRccm,
      clientTaxId: target.clientTaxId,
      preferredLanguage: target.preferredLanguage,
      solvencyClass: target.solvencyClass,
      solvencyIndex: target.solvencyIndex,
      riskLabel: target.riskLabel,
      orderDecisionHeadline: target.orderDecisionHeadline,
      orderDecisionRecommendation: target.orderDecisionRecommendation,
      recommendedCreditCap: target.recommendedCreditCap,
      totalBilled: target.totalBilled,
      totalPaid: target.totalPaid,
      outstandingBalance: target.outstandingBalance,
      overdueAmount: target.overdueAmount,
      collectionRatePct: target.collectionRatePct,
      cumulativeDelayDays: target.cumulativeDelayDays,
      averageDelayDays: target.averageDelayDays,
      maxDelayDays: target.maxDelayDays,
      lateIncidentsCount: target.lateIncidentsCount,
      criticalOver30Count: target.criticalOver30Count,
      onTimePaidCount: target.onTimePaidCount,
      totalInvoicesCount: target.totalInvoicesCount,
      invoiceHistory: target.invoiceHistory,
      analystName,
    });
    setLastExportedRef(`${target.clientName} (${filename})`);
    onReportGenerated?.(target, filename);
  };

  const watchCount = allProfiles.filter(
    (c) => c.solvencyClass === 'C' || c.solvencyClass === 'D'
  ).length;
  const delayedCount = allProfiles.filter(
    (c) => c.cumulativeDelayDays > 0 || c.overdueAmount > 0
  ).length;

  const getClassTone = (cls: 'A' | 'B' | 'C' | 'D') => {
    switch (cls) {
      case 'A':
        return {
          text: 'text-emerald-700 dark:text-emerald-300',
          bg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/70',
          bar: 'bg-emerald-600 dark:bg-emerald-500',
          icon: <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />,
        };
      case 'B':
        return {
          text: 'text-blue-700 dark:text-blue-300',
          bg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900/70',
          bar: 'bg-blue-600 dark:bg-blue-500',
          icon: <FileCheck2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />,
        };
      case 'C':
        return {
          text: 'text-amber-800 dark:text-amber-300',
          bg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/70',
          bar: 'bg-amber-500 dark:bg-amber-400',
          icon: <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />,
        };
      default:
        return {
          text: 'text-rose-700 dark:text-rose-300',
          bg: 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/70',
          bar: 'bg-rose-600 dark:bg-rose-500',
          icon: <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />,
        };
    }
  };

  return (
    <section
      data-testid="client-solvency-report-module"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* Top Toolbar */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              Rapport PDF de Solvabilité Client &amp; Décision Commandes
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Évaluation basée sur l&apos;historique de règlement et les retards cumulés pour décider de l&apos;engagement des prochaines commandes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setRiskFilter('all')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                riskFilter === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Tous ({allProfiles.length})
            </button>
            <button
              type="button"
              onClick={() => setRiskFilter('watch')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                riskFilter === 'watch'
                  ? 'bg-white dark:bg-slate-800 text-rose-700 dark:text-rose-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              À risque C/D ({watchCount})
            </button>
            <button
              type="button"
              onClick={() => setRiskFilter('delayed')}
              className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                riskFilter === 'delayed'
                  ? 'bg-white dark:bg-slate-800 text-amber-700 dark:text-amber-300 shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              Retards ({delayedCount})
            </button>
          </div>

          {allProfiles.length > 0 && (
            <select
              aria-label="Sélectionner un client pour le rapport de solvabilité"
              value={activeClient?.key || ''}
              onChange={(e) => setSelectedClientKey(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 max-w-[230px]"
            >
              {(filteredProfiles.length > 0 ? filteredProfiles : allProfiles).map((c) => (
                <option key={c.key} value={c.key}>
                  {c.clientName} · Classe {c.solvencyClass} ({c.solvencyIndex}/100)
                </option>
              ))}
            </select>
          )}

          {activeClient && (
            <button
              type="button"
              data-testid="generate-client-solvency-pdf-btn"
              onClick={() => handleExportPdf(activeClient)}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Générer Rapport PDF</span>
            </button>
          )}
        </div>
      </div>

      {!activeClient ? (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucun compte client ou facture disponible pour établir un dossier de solvabilité.
        </div>
      ) : (
        <div className="p-5 space-y-5">
          {lastExportedRef && (
            <div className="px-3.5 py-2 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Rapport PDF de solvabilité généré : <strong className="font-mono">{lastExportedRef}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLastExportedRef(null)}
                className="text-[11px] font-semibold underline cursor-pointer shrink-0"
              >
                Masquer
              </button>
            </div>
          )}

          {/* Selected Client Decision Header */}
          {(() => {
            const tone = getClassTone(activeClient.solvencyClass);
            return (
              <div className={`rounded-xl border p-4 space-y-3 ${tone.bg}`}>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {activeClient.clientName}
                      </h3>
                      <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                        {[
                          activeClient.clientCode,
                          `PDF ${activeClient.preferredLanguage.toUpperCase()}`,
                          activeClient.preferredCurrency,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                    <div className={`mt-1.5 flex items-center gap-2 text-xs font-bold ${tone.text}`}>
                      {tone.icon}
                      <span>
                        Classe {activeClient.solvencyClass} — {activeClient.riskLabel} · {activeClient.orderDecisionHeadline}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
                        Indice de Solvabilité
                      </div>
                      <div className={`text-lg font-mono font-bold tabular-nums ${tone.text}`}>
                        {activeClient.solvencyIndex}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          /100
                        </span>
                      </div>
                    </div>
                    <div className="w-24 h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${tone.bar}`}
                        style={{ width: `${activeClient.solvencyIndex}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                    {activeClient.orderDecisionRecommendation}
                  </p>
                  <div className="shrink-0 sm:text-right">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 block">
                      Plafond Encours Conseillé
                    </span>
                    <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                      {activeClient.recommendedCreditCap > 0
                        ? formatCurrency(activeClient.recommendedCreditCap, currency)
                        : '0 (Prépaiement 100%)'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 4 Tabular Financial & Delay KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Facturé / Encaissé
              </div>
              <div className="mt-1 text-base font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(activeClient.totalBilled, currency)}
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                Encaissé : {formatCurrency(activeClient.totalPaid, currency)} ({activeClient.collectionRatePct.toFixed(1)}%)
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Encours Échu (Impayé)
              </div>
              <div
                className={`mt-1 text-base font-mono font-bold tabular-nums ${
                  activeClient.overdueAmount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {formatCurrency(activeClient.overdueAmount, currency)}
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Solde global dû : {formatCurrency(activeClient.outstandingBalance, currency)}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Retards Cumulés</span>
              </div>
              <div
                className={`mt-1 text-base font-mono font-bold tabular-nums ${
                  activeClient.cumulativeDelayDays > 30
                    ? 'text-rose-600 dark:text-rose-400'
                    : activeClient.cumulativeDelayDays > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {activeClient.cumulativeDelayDays} jour(s)
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Moy. {activeClient.averageDelayDays}j · Max {activeClient.maxDelayDays}j
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <TrendingDown className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                <span>Incidents &amp; Ponctualité</span>
              </div>
              <div className="mt-1 text-base font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {activeClient.lateIncidentsCount} incident(s)
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                &gt; 30j : {activeClient.criticalOver30Count} · À temps : {activeClient.onTimePaidCount}/{activeClient.totalInvoicesCount}
              </div>
            </div>
          </div>

          {/* Selected Client Invoice & Payment Delay History */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Historique des Factures &amp; Retards de Paiement — {activeClient.clientName}
              </span>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {activeClient.invoiceHistory.length} pièce(s) analysée(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3 font-semibold">Pièce</th>
                    <th className="py-2.5 px-3 font-semibold">Projet</th>
                    <th className="py-2.5 px-3 font-semibold">Échéance</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Montant TTC</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Encaissé</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Reste dû</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Retard</th>
                    <th className="py-2.5 px-3 font-semibold">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                  {activeClient.invoiceHistory.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="py-6 px-3 text-center text-slate-500 dark:text-slate-400"
                      >
                        Aucune facture ou proforma active enregistrée pour ce client.
                      </td>
                    </tr>
                  ) : (
                    activeClient.invoiceHistory.slice(0, 8).map((inv) => (
                      <tr
                        key={`${inv.docNumber}-${inv.dueDate}`}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {inv.docNumber}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                          {inv.projectName}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {inv.dueDate}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                          {formatCurrency(inv.totalAmount, currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(inv.paidAmount, currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {formatCurrency(inv.remainingAmount, currency)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            inv.delayDays > 30
                              ? 'text-rose-600 dark:text-rose-400'
                              : inv.delayDays > 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {inv.delayDays > 0 ? `+${inv.delayDays}j` : '0j'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 dark:text-slate-200 font-medium">
                          {inv.statusLabel}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Portfolio Quick-Access Solvency Matrix (1-click PDF per Client) */}
          {filteredProfiles.length > 1 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Comparatif de Solvabilité du Portefeuille Clients
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Cliquez sur une ligne pour consulter le détail ou exportez directement en PDF
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-3 font-semibold">Client</th>
                      <th className="py-2.5 px-3 font-semibold">Classe &amp; Score</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Encours Échu</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Retards Cumulés</th>
                      <th className="py-2.5 px-3 font-semibold">Langue PDF</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Rapport</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                    {filteredProfiles.map((clientRow) => {
                      const isSelected = activeClient.key === clientRow.key;
                      const tone = getClassTone(clientRow.solvencyClass);
                      return (
                        <tr
                          key={clientRow.key}
                          onClick={() => setSelectedClientKey(clientRow.key)}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                            {clientRow.clientName}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className={`font-mono font-bold tabular-nums ${tone.text}`}>
                              Classe {clientRow.solvencyClass} · {clientRow.solvencyIndex}/100
                            </span>
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                              clientRow.overdueAmount > 0
                                ? 'text-rose-600 dark:text-rose-400 font-bold'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {formatCurrency(clientRow.overdueAmount, currency)}
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                              clientRow.cumulativeDelayDays > 30
                                ? 'text-rose-600 dark:text-rose-400 font-bold'
                                : clientRow.cumulativeDelayDays > 0
                                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {clientRow.cumulativeDelayDays}j ({clientRow.lateIncidentsCount} inc.)
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <Globe className="w-3 h-3 text-slate-400" />
                              {clientRow.preferredLanguage.toUpperCase()}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedClientKey(clientRow.key);
                                handleExportPdf(clientRow);
                              }}
                              className="px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/50 hover:bg-indigo-600 hover:text-white text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <Download className="w-3 h-3" />
                              <span>PDF Solvabilité</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
