import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';

const COMPACT_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export interface DashboardCompactKpisViewProps {
  currency: Currency;
  currentMonthLabel: string;
  accountingPeriodLabel: string;
  totalBilled: number;
  totalCollected: number;
  pendingAmount: number;
  collectionRate: number;
  totalQuotesValue: number;
  quotesCount: number;
  invoicesCount: number;
  draftCount: number;
  revenueGrowthRatePct: number;
  deltaRevenueAmount: number;
  activeProjectsCount: number;
  totalProjectsCount: number;
  totalProjectsBudget: number;
  projectsAtRiskCount: number;
  overdueInvoices30Count: number;
  overdueInvoices30Amount: number;
  operatingResultHT: number;
  netVatPayable: number;
  totalExpensesHT: number;
  onExitCompactMode: () => void;
  onNavigateDocuments: () => void;
  onNavigateProjects: () => void;
  onNavigateAccounting: () => void;
}

export const DashboardCompactKpisView: React.FC<DashboardCompactKpisViewProps> = ({
  currency,
  currentMonthLabel,
  accountingPeriodLabel,
  totalBilled,
  totalCollected,
  pendingAmount,
  collectionRate,
  totalQuotesValue,
  quotesCount,
  invoicesCount,
  draftCount,
  revenueGrowthRatePct,
  deltaRevenueAmount,
  activeProjectsCount,
  totalProjectsCount,
  totalProjectsBudget,
  projectsAtRiskCount,
  overdueInvoices30Count,
  overdueInvoices30Amount,
  operatingResultHT,
  netVatPayable,
  totalExpensesHT,
  onExitCompactMode,
  onNavigateDocuments,
  onNavigateProjects,
  onNavigateAccounting,
}) => {
  const isGrowthPositive = revenueGrowthRatePct >= 0;
  const isResultPositive = operatingResultHT >= 0;
  const prefersReducedMotion = useReducedMotion();

  const cardTransition = (index: number) => ({
    duration: prefersReducedMotion ? 0 : 0.28,
    delay: prefersReducedMotion ? 0 : 0.04 + index * 0.045,
    ease: COMPACT_EASE,
  });

  return (
    <motion.section
      layout
      data-testid="dashboard-compact-kpis-only-view"
      aria-label="Vue Mode Compact — KPIs financiers essentiels"
      initial={prefersReducedMotion ? false : { opacity: 0, y: 14, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.99 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: COMPACT_EASE }}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* En-tête Mode Compact */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
              Mode Compact — KPIs Financiers Essentiels
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
            <span>Graphiques détaillés masqués</span>
            <span aria-hidden="true">·</span>
            <span>{currentMonthLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{currency}</span>
          </p>
        </div>

        <button
          type="button"
          data-testid="exit-dashboard-compact-mode-btn"
          onClick={onExitCompactMode}
          className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <span>Afficher les graphiques détaillés</span>
        </button>
      </div>

      {/* 4 KPIs Financiers Primaires — Zéro graphique, lecture instantanée */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
        {/* KPI 1 : Chiffre d'Affaires Facturé */}
        <motion.div
          layout="position"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={cardTransition(0)}
          className="p-5 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Chiffre d&apos;affaires facturé
            </span>
            <span
              className={`inline-flex items-center gap-1 font-mono font-semibold tabular-nums ${
                isGrowthPositive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {isGrowthPositive ? (
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 shrink-0" />
              )}
              {isGrowthPositive ? '+' : ''}
              {revenueGrowthRatePct}%
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white truncate">
            {formatCurrency(totalBilled, currency)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex items-center justify-between gap-2">
            <span>{invoicesCount} facture(s) · {draftCount} brouillon(s)</span>
            <span>
              {deltaRevenueAmount >= 0 ? '+' : ''}
              {formatCurrency(deltaRevenueAmount, currency)}
            </span>
          </div>
        </motion.div>

        {/* KPI 2 : Encaissements Réels */}
        <motion.div
          layout="position"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={cardTransition(1)}
          className="p-5 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Encaissements réels
            </span>
            <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              {collectionRate}%
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
            {formatCurrency(totalCollected, currency)}
          </div>
          <div className="space-y-1">
            <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 dark:bg-emerald-500 rounded-full"
                style={{ width: `${Math.min(100, Math.max(0, collectionRate))}%` }}
              />
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Taux de recouvrement global
            </div>
          </div>
        </motion.div>

        {/* KPI 3 : Créances en Attente */}
        <motion.div
          layout="position"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={cardTransition(2)}
          className="p-5 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Créances en attente
            </span>
            {overdueInvoices30Count > 0 ? (
              <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {overdueInvoices30Count} &gt; 30j
              </span>
            ) : (
              <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                Aucun retard &gt; 30j
              </span>
            )}
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400 truncate">
            {formatCurrency(pendingAmount, currency)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Impayés critiques (&gt; 30j) : {formatCurrency(overdueInvoices30Amount, currency)}
          </div>
        </motion.div>

        {/* KPI 4 : Résultat d'Exploitation Estimé */}
        <motion.div
          layout="position"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={cardTransition(3)}
          className="p-5 flex flex-col justify-between gap-2"
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Résultat d&apos;exploitation HT
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
              {accountingPeriodLabel}
            </span>
          </div>
          <div
            className={`text-2xl sm:text-3xl font-extrabold font-mono tabular-nums truncate ${
              isResultPositive
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCurrency(operatingResultHT, currency)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Charges période : {formatCurrency(totalExpensesHT, currency)}
          </div>
        </motion.div>
      </div>

      {/* Ligne Secondaire : Indicateurs Opérationnels & Fiscaux Clés */}
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={cardTransition(4)}
        className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-xs"
      >
        <div className="px-5 py-3.5">
          <div className="text-slate-500 dark:text-slate-400">Devis en portefeuille</div>
          <div className="mt-0.5 text-base font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(totalQuotesValue, currency)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {quotesCount} devis émis
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-slate-500 dark:text-slate-400">Budget projets actifs</div>
          <div className="mt-0.5 text-base font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(totalProjectsBudget, currency)}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {activeProjectsCount} actif(s) / {totalProjectsCount} total
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-slate-500 dark:text-slate-400">TVA nette à décaisser</div>
          <div className="mt-0.5 text-base font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">
            {formatCurrency(netVatPayable, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Sur la période comptable active
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-slate-500 dark:text-slate-400">Projets à risque (&gt; 5% écart)</div>
          <div
            className={`mt-0.5 text-base font-mono font-bold tabular-nums ${
              projectsAtRiskCount > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {projectsAtRiskCount} projet(s)
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {projectsAtRiskCount > 0 ? 'Attention budgétaire requise' : 'Budgets sous contrôle'}
          </div>
        </div>
      </motion.div>

      {/* Raccourcis de navigation rapide */}
      <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="text-slate-500 dark:text-slate-400">
          Accès direct aux vues détaillées sans quitter le mode compact :
        </span>
        <div className="flex flex-wrap items-center gap-4 font-semibold">
          <button
            type="button"
            onClick={onNavigateDocuments}
            className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Facturation &amp; Devis</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onNavigateProjects}
            className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Projets</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onNavigateAccounting}
            className="text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Comptabilité &amp; Liasses Fiscales</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </motion.section>
  );
};
