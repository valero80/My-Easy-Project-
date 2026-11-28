import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  Eye,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import {
  BudgetComputableProject,
  BudgetComputablePurchaseOrder,
  BudgetComputableStockMovement,
} from './ProjectBudgetOver90AlertBanner';

export interface RiskComputableProject extends BudgetComputableProject {
  progress?: number;
  dueDate?: string;
  billedAmount?: number;
}

export type ProjectRiskTier = 'actual_over_5' | 'projected_eac_over_5' | 'watch_under_5';

export interface ProjectBudgetRiskItem {
  projectId: string;
  projectName: string;
  clientName: string;
  status: string;
  dueDate: string;
  progress: number;
  budgetAllocated: number;
  actualExpenses: number;
  /** Budget - Dépenses réelles (négatif = dépassement) */
  directVarianceAmount: number;
  /** ((Budget - Dépenses réelles) / Budget) * 100 (ex: -12.4 signifie dépassement de 12.4%) */
  directVariancePct: number;
  /** Coût estimé à terminaison (EAC) basé sur l'avancement physique */
  projectedCostEAC: number;
  /** Écart budgétaire projeté à terminaison (%) */
  projectedVariancePct: number;
  projectedVarianceAmount: number;
  /** Écart retenu pour le classement prioritaire (direct si dépassé, sinon EAC) */
  effectiveVariancePct: number;
  effectiveVarianceAmount: number;
  consumptionPct: number;
  riskTier: ProjectRiskTier;
  currency: Currency;
}

export function computeProjectsAtRiskByBudgetVariance(
  projects: RiskComputableProject[],
  stockMovements: BudgetComputableStockMovement[],
  purchaseOrders: BudgetComputablePurchaseOrder[],
  fallbackCurrency: Currency,
  thresholdPct: number = 5
): ProjectBudgetRiskItem[] {
  const stockOutByProject = new Map<string, number>();
  (stockMovements || []).forEach((mv) => {
    if (!mv || mv.movementType !== 'OUT') return;
    const cost = Math.max(
      0,
      Number(mv.totalValue) ||
        (Number(mv.quantity) || 0) * (Number(mv.unitCostHT ?? mv.unitCost) || 0)
    );
    if (cost <= 0) return;
    const key = mv.projectId || (mv.projectName || '').trim().toLowerCase();
    if (!key) return;
    stockOutByProject.set(key, (stockOutByProject.get(key) || 0) + cost);
  });

  const poCostByProject = new Map<string, number>();
  (purchaseOrders || []).forEach((po) => {
    if (!po || po.status === 'cancelled') return;
    const cost = Math.max(0, Number(po.totalTTC) || Number(po.totalHT) || 0);
    if (cost <= 0) return;
    const key = po.projectId || (po.projectName || '').trim().toLowerCase();
    if (!key) return;
    poCostByProject.set(key, (poCostByProject.get(key) || 0) + cost);
  });

  const items: ProjectBudgetRiskItem[] = [];

  (projects || []).forEach((proj) => {
    const budgetAllocated = Math.max(0, Number(proj.budget) || 0);
    if (budgetAllocated <= 0) return;

    const nameKey = (proj.name || '').trim().toLowerCase();
    const ledgerOut =
      (stockOutByProject.get(proj.id) || stockOutByProject.get(nameKey) || 0) +
      (poCostByProject.get(proj.id) || poCostByProject.get(nameKey) || 0);

    const actualExpenses = Math.max(Math.max(0, Number(proj.spent) || 0), ledgerOut);
    const progress = Math.max(0, Math.min(100, Number(proj.progress) || 0));
    const consumptionPct = Number(((actualExpenses / budgetAllocated) * 100).toFixed(1));

    const directVarianceAmount = budgetAllocated - actualExpenses;
    const directVariancePct = Number(((directVarianceAmount / budgetAllocated) * 100).toFixed(1));

    const projectedCostEAC =
      progress >= 15 && progress < 100 && actualExpenses > 0
        ? Math.round(actualExpenses / (progress / 100))
        : actualExpenses;
    const projectedVarianceAmount = budgetAllocated - projectedCostEAC;
    const projectedVariancePct = Number(
      ((projectedVarianceAmount / budgetAllocated) * 100).toFixed(1)
    );

    const isActualRisk = directVariancePct < -thresholdPct;
    const isProjectedRisk = !isActualRisk && projectedVariancePct < -thresholdPct;

    const riskTier: ProjectRiskTier = isActualRisk
      ? 'actual_over_5'
      : isProjectedRisk
        ? 'projected_eac_over_5'
        : 'watch_under_5';

    const effectiveVariancePct = isActualRisk
      ? directVariancePct
      : isProjectedRisk
        ? projectedVariancePct
        : directVariancePct;

    const effectiveVarianceAmount = isActualRisk
      ? directVarianceAmount
      : isProjectedRisk
        ? projectedVarianceAmount
        : directVarianceAmount;

    items.push({
      projectId: proj.id,
      projectName: proj.name,
      clientName: proj.clientName || 'Client non renseigné',
      status: proj.status || 'active',
      dueDate: proj.dueDate || 'Non définie',
      progress,
      budgetAllocated,
      actualExpenses,
      directVarianceAmount,
      directVariancePct,
      projectedCostEAC,
      projectedVariancePct,
      projectedVarianceAmount,
      effectiveVariancePct,
      effectiveVarianceAmount,
      consumptionPct,
      riskTier,
      currency: (proj.currency || fallbackCurrency) as Currency,
    });
  });

  // Tri prioritaire : d'abord écarts réels > 5% (pire écart en premier), puis projections EAC > 5%, puis surveillance
  const tierRank: Record<ProjectRiskTier, number> = {
    actual_over_5: 0,
    projected_eac_over_5: 1,
    watch_under_5: 2,
  };

  return items.sort((a, b) => {
    if (tierRank[a.riskTier] !== tierRank[b.riskTier]) {
      return tierRank[a.riskTier] - tierRank[b.riskTier];
    }
    if (a.effectiveVariancePct !== b.effectiveVariancePct) {
      return a.effectiveVariancePct - b.effectiveVariancePct;
    }
    return a.effectiveVarianceAmount - b.effectiveVarianceAmount;
  });
}

export interface ProjectsAtRiskWidgetProps {
  projects: RiskComputableProject[];
  stockMovements: BudgetComputableStockMovement[];
  purchaseOrders: BudgetComputablePurchaseOrder[];
  currency: Currency;
  onInspectProject: (projectId: string) => void;
  onNavigateProjects: () => void;
}

type RiskFilterMode = 'priority_over_5' | 'actual_only' | 'all_portfolio';
type RiskSortMode = 'variance_pct' | 'variance_amount';

export const ProjectsAtRiskWidget: React.FC<ProjectsAtRiskWidgetProps> = ({
  projects,
  stockMovements,
  purchaseOrders,
  currency,
  onInspectProject,
  onNavigateProjects,
}) => {
  const [filterMode, setFilterMode] = useState<RiskFilterMode>('priority_over_5');
  const [sortMode, setSortMode] = useState<RiskSortMode>('variance_pct');

  const allEvaluated = useMemo(
    () =>
      computeProjectsAtRiskByBudgetVariance(
        projects,
        stockMovements,
        purchaseOrders,
        currency,
        5
      ),
    [projects, stockMovements, purchaseOrders, currency]
  );

  const actualOver5Items = useMemo(
    () => allEvaluated.filter((i) => i.riskTier === 'actual_over_5'),
    [allEvaluated]
  );

  const projectedOver5Items = useMemo(
    () => allEvaluated.filter((i) => i.riskTier === 'projected_eac_over_5'),
    [allEvaluated]
  );

  const priorityAtRiskItems = useMemo(
    () =>
      allEvaluated.filter(
        (i) => i.riskTier === 'actual_over_5' || i.riskTier === 'projected_eac_over_5'
      ),
    [allEvaluated]
  );

  const displayedItems = useMemo(() => {
    const base =
      filterMode === 'actual_only'
        ? actualOver5Items
        : filterMode === 'priority_over_5'
          ? priorityAtRiskItems
          : allEvaluated;

    return [...base].sort((a, b) => {
      if (sortMode === 'variance_amount') {
        return a.effectiveVarianceAmount - b.effectiveVarianceAmount;
      }
      const tierRank: Record<ProjectRiskTier, number> = {
        actual_over_5: 0,
        projected_eac_over_5: 1,
        watch_under_5: 2,
      };
      if (tierRank[a.riskTier] !== tierRank[b.riskTier]) {
        return tierRank[a.riskTier] - tierRank[b.riskTier];
      }
      return a.effectiveVariancePct - b.effectiveVariancePct;
    });
  }, [allEvaluated, actualOver5Items, priorityAtRiskItems, filterMode, sortMode]);

  const cumulativeNegativeVariance = useMemo(
    () =>
      priorityAtRiskItems.reduce(
        (sum, item) => sum + Math.min(0, item.effectiveVarianceAmount),
        0
      ),
    [priorityAtRiskItems]
  );

  const worstRiskProject = priorityAtRiskItems[0] || null;
  const riskSharePct =
    allEvaluated.length > 0
      ? Math.round((priorityAtRiskItems.length / allEvaluated.length) * 100)
      : 0;

  // Projets les plus proches du seuil lorsque 0 projet dépasse -5%
  const watchClosestItems = useMemo(
    () =>
      [...allEvaluated]
        .sort((a, b) => b.consumptionPct - a.consumptionPct)
        .slice(0, 3),
    [allEvaluated]
  );

  return (
    <section
      data-testid="dashboard-projects-at-risk-widget"
      aria-label="Projets à risque — Écart budgétaire négatif supérieur à 5%"
      className="dashboard-widget-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* En-tête structurée */}
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldAlert
              className={`w-4 h-4 shrink-0 ${
                priorityAtRiskItems.length > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
              Projets à risque
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>Seuil d&apos;alerte : écart budgétaire négatif &gt; 5%</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 font-medium">
              {actualOver5Items.length} dépassement(s) réel(s)
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 font-medium">
              {projectedOver5Items.length} dérive(s) EAC projetée(s)
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          {/* Contrôle segmenté de filtrage */}
          <div
            role="tablist"
            aria-label="Filtrer les projets à risque"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filterMode === 'priority_over_5'}
              onClick={() => setFilterMode('priority_over_5')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterMode === 'priority_over_5'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Priorité &gt; 5% ({priorityAtRiskItems.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterMode === 'actual_only'}
              onClick={() => setFilterMode('actual_only')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterMode === 'actual_only'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Écart réel ({actualOver5Items.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterMode === 'all_portfolio'}
              onClick={() => setFilterMode('all_portfolio')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterMode === 'all_portfolio'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Tous ({allEvaluated.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              setSortMode((prev) =>
                prev === 'variance_pct' ? 'variance_amount' : 'variance_pct'
              )
            }
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Inverser le critère de tri entre pourcentage d'écart et montant"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
            <span>{sortMode === 'variance_pct' ? 'Tri : Écart %' : 'Tri : Montant'}</span>
          </button>

          <button
            type="button"
            onClick={onNavigateProjects}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <span>Projets</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bandeau métriques synthétiques (séparateurs fins, zéro carte imbriquée) */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
        <div className="px-4 sm:px-6 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Projets en écart négatif &gt; 5%
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-2xl font-bold font-mono tabular-nums ${
                priorityAtRiskItems.length > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {priorityAtRiskItems.length}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              / {allEvaluated.length} évalué(s) · {riskSharePct}% du portefeuille
            </span>
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Écart budgétaire négatif cumulé
          </div>
          <div
            className={`mt-1 text-2xl font-bold font-mono tabular-nums truncate ${
              cumulativeNegativeVariance < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatCurrency(cumulativeNegativeVariance, currency)}
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Pire écart prioritaire constaté
          </div>
          {worstRiskProject ? (
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {worstRiskProject.effectiveVariancePct.toFixed(1)}%
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {worstRiskProject.projectName}
              </span>
            </div>
          ) : (
            <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Aucune dérive &gt; 5%</span>
            </div>
          )}
        </div>
      </div>

      {/* Corps : Tableau haute densité ou état sain avec suivi préventif */}
      {displayedItems.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/30">
                <th className="py-2.5 pl-4 sm:pl-6 pr-3 w-12">Priorité</th>
                <th className="py-2.5 px-3">Projet &amp; Client</th>
                <th className="py-2.5 px-3">Qualification</th>
                <th className="py-2.5 px-3 text-right">Budget alloué</th>
                <th className="py-2.5 px-3 text-right">Coût engagé / EAC</th>
                <th className="py-2.5 px-3 text-right">Écart budgétaire</th>
                <th className="py-2.5 px-3 w-36">Consommation</th>
                <th className="py-2.5 pl-3 pr-4 sm:pr-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {displayedItems.map((item, idx) => {
                const isActualRisk = item.riskTier === 'actual_over_5';
                const isProjectedRisk = item.riskTier === 'projected_eac_over_5';
                const referenceCost = isProjectedRisk
                  ? item.projectedCostEAC
                  : item.actualExpenses;
                const barPct = Math.min(100, Math.max(0, item.consumptionPct));

                return (
                  <tr
                    key={item.projectId}
                    data-testid={`project-at-risk-row-${item.projectId}`}
                    className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 pl-4 sm:pl-6 pr-3 font-mono font-bold tabular-nums text-slate-500 dark:text-slate-400">
                      {String(idx + 1).padStart(2, '0')}
                    </td>

                    <td className="py-3 px-3 min-w-[200px]">
                      <button
                        type="button"
                        onClick={() => onInspectProject(item.projectId)}
                        className="font-semibold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-sky-400 text-left cursor-pointer block truncate max-w-[280px]"
                      >
                        {item.projectName}
                      </button>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 truncate max-w-[280px]">
                        <span className="truncate">{item.clientName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {item.progress}% avancement
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      {isActualRisk ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-400">
                          <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                          <span>Dépassement réel</span>
                        </span>
                      ) : isProjectedRisk ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Dérive EAC projetée</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Sous contrôle</span>
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatCurrency(item.budgetAllocated, item.currency)}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-white font-semibold whitespace-nowrap">
                      <div>{formatCurrency(referenceCost, item.currency)}</div>
                      {isProjectedRisk && (
                        <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                          Réel : {formatCurrency(item.actualExpenses, item.currency)}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div
                        className={`font-bold ${
                          item.effectiveVariancePct < -5
                            ? isActualRisk
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-400'
                            : item.effectiveVariancePct < 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {item.effectiveVariancePct > 0 ? '+' : ''}
                        {item.effectiveVariancePct.toFixed(1)}%
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.effectiveVarianceAmount > 0 ? '+' : ''}
                        {formatCurrency(item.effectiveVarianceAmount, item.currency)}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 mb-1">
                        <span>{item.consumptionPct.toFixed(1)}%</span>
                        <span className="text-slate-400">100%</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isActualRisk
                              ? 'bg-rose-600'
                              : isProjectedRisk
                                ? 'bg-amber-500'
                                : 'bg-emerald-600'
                          }`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </td>

                    <td className="py-3 pl-3 pr-4 sm:pr-6 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectProject(item.projectId)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                        <span>Inspecter</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="px-4 sm:px-6 py-6 flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Aucun projet en écart budgétaire négatif supérieur à 5%
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Les dépenses engagées sur vos {allEvaluated.length} projet(s) respectent le seuil de tolérance de -5%.
                </p>
              </div>
            </div>
            {allEvaluated.length > 0 && filterMode !== 'all_portfolio' && (
              <button
                type="button"
                onClick={() => setFilterMode('all_portfolio')}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                Afficher tout le portefeuille
              </button>
            )}
          </div>

          {watchClosestItems.length > 0 && (
            <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                Projets les plus proches du plafond budgétaire (veille préventive)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {watchClosestItems.map((proj) => (
                  <button
                    key={proj.projectId}
                    type="button"
                    onClick={() => onInspectProject(proj.projectId)}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 hover:border-slate-300 dark:hover:border-slate-700 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {proj.projectName}
                      </span>
                      <span className="text-xs font-mono font-bold tabular-nums text-slate-700 dark:text-slate-200 shrink-0">
                        {proj.consumptionPct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatCurrency(proj.actualExpenses, proj.currency)} /{' '}
                      {formatCurrency(proj.budgetAllocated, proj.currency)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
