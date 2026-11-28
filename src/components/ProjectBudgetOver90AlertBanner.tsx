import React from 'react';
import { AlertTriangle, ArrowRight, Eye, ShieldAlert } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';

export interface ProjectBudget90Metrics {
  projectId: string;
  projectName: string;
  clientName: string;
  status: string;
  budgetAllocated: number;
  actualExpenses: number;
  consumptionPct: number;
  remainingBudget: number;
  overrunAmount: number;
  exceeds90Pct: boolean;
  exceeds100Pct: boolean;
  currency: Currency;
}

export interface BudgetComputableProject {
  id: string;
  name: string;
  clientName?: string;
  status?: string;
  budget?: number;
  spent?: number;
  currency?: Currency | string;
}

export interface BudgetComputableStockMovement {
  movementType?: string;
  totalValue?: number;
  quantity?: number;
  unitCost?: number;
  unitCostHT?: number;
  projectId?: string;
  projectName?: string;
}

export interface BudgetComputablePurchaseOrder {
  status?: string;
  totalTTC?: number;
  totalHT?: number;
  projectId?: string;
  projectName?: string;
}

export function computeProjectBudget90MetricsMap(
  projects: BudgetComputableProject[],
  stockMovements: BudgetComputableStockMovement[],
  purchaseOrders: BudgetComputablePurchaseOrder[],
  fallbackCurrency: Currency
): Record<string, ProjectBudget90Metrics> {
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

  const result: Record<string, ProjectBudget90Metrics> = {};
  (projects || []).forEach((proj) => {
    const budgetAllocated = Math.max(0, Number(proj.budget) || 0);
    const nameKey = (proj.name || '').trim().toLowerCase();
    const ledgerOut =
      (stockOutByProject.get(proj.id) || stockOutByProject.get(nameKey) || 0) +
      (poCostByProject.get(proj.id) || poCostByProject.get(nameKey) || 0);
    const actualExpenses = Math.max(Math.max(0, Number(proj.spent) || 0), ledgerOut);
    const consumptionPct =
      budgetAllocated > 0 ? Math.round((actualExpenses / budgetAllocated) * 1000) / 10 : 0;
    const remainingBudget = budgetAllocated - actualExpenses;
    const overrunAmount = Math.max(0, actualExpenses - budgetAllocated);
    const exceeds90Pct = budgetAllocated > 0 && consumptionPct > 90;
    const exceeds100Pct = budgetAllocated > 0 && consumptionPct > 100;

    result[proj.id] = {
      projectId: proj.id,
      projectName: proj.name,
      clientName: proj.clientName || 'Client non renseigné',
      status: proj.status || 'active',
      budgetAllocated,
      actualExpenses,
      consumptionPct,
      remainingBudget,
      overrunAmount,
      exceeds90Pct,
      exceeds100Pct,
      currency: (proj.currency || fallbackCurrency) as Currency,
    };
  });

  return result;
}

export interface ProjectCardBudgetOver90BannerProps {
  metrics?: ProjectBudget90Metrics | null;
  compact?: boolean;
}

export const ProjectCardBudgetOver90Banner: React.FC<ProjectCardBudgetOver90BannerProps> = ({
  metrics,
  compact = false,
}) => {
  if (!metrics || !metrics.exceeds90Pct) return null;

  const isCriticalOverrun = metrics.exceeds100Pct;

  return (
    <div
      role="alert"
      data-testid={`project-card-budget-90-banner-${metrics.projectId}`}
      className={`rounded-lg border overflow-hidden ${
        isCriticalOverrun
          ? 'border-rose-500/80 dark:border-rose-600 bg-rose-50 dark:bg-rose-950/75 text-rose-950 dark:text-rose-100'
          : 'border-amber-500/80 dark:border-amber-500/80 bg-amber-50 dark:bg-amber-950/75 text-amber-950 dark:text-amber-100'
      }`}
    >
      {/* Bandeau coloré supérieur haute lisibilité */}
      <div
        className={`px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-white ${
          isCriticalOverrun ? 'bg-rose-600 dark:bg-rose-700' : 'bg-amber-600 dark:bg-amber-600'
        }`}
      >
        <div className="flex items-center gap-1.5 font-bold text-[11px] min-w-0">
          {isCriticalOverrun ? (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="truncate">
            {isCriticalOverrun
              ? 'Alerte dépassement budgétaire (> 100% du budget alloué)'
              : 'Alerte seuil budgétaire critique (> 90% du budget alloué)'}
          </span>
        </div>
        <span className="font-mono font-extrabold text-[11px] tabular-nums whitespace-nowrap shrink-0">
          {metrics.consumptionPct.toFixed(1)}% consommé
        </span>
      </div>

      {!compact && (
        <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>
              Dépenses réelles :{' '}
              <strong className="font-mono tabular-nums">
                {formatCurrency(metrics.actualExpenses, metrics.currency)}
              </strong>
            </span>
            <span aria-hidden="true" className="opacity-50">
              /
            </span>
            <span>
              Budget alloué :{' '}
              <strong className="font-mono tabular-nums">
                {formatCurrency(metrics.budgetAllocated, metrics.currency)}
              </strong>
            </span>
          </div>
          <span className="font-mono font-bold tabular-nums">
            {isCriticalOverrun
              ? `Dépassement : +${formatCurrency(metrics.overrunAmount, metrics.currency)}`
              : `Marge restante : ${formatCurrency(Math.max(0, metrics.remainingBudget), metrics.currency)}`}
          </span>
        </div>
      )}
    </div>
  );
};

export interface DashboardBudgetOver90AlertBannerProps {
  items: ProjectBudget90Metrics[];
  currency: Currency;
  onInspectProject: (projectId: string) => void;
  onGoToProjects: () => void;
}

export const DashboardBudgetOver90AlertBanner: React.FC<
  DashboardBudgetOver90AlertBannerProps
> = ({ items, currency, onInspectProject, onGoToProjects }) => {
  if (!items || items.length === 0) return null;

  const hasOver100 = items.some((it) => it.exceeds100Pct);

  return (
    <section
      role="alert"
      data-testid="dashboard-budget-over-90-banner"
      aria-label="Alerte budgétaire projets dépassant 90% du budget alloué"
      className={`rounded-xl border overflow-hidden shadow-xs ${
        hasOver100
          ? 'border-rose-500/80 dark:border-rose-600 bg-rose-50/90 dark:bg-rose-950/45'
          : 'border-amber-500/80 dark:border-amber-600 bg-amber-50/90 dark:bg-amber-950/45'
      }`}
    >
      {/* Bandeau coloré principal dans le Dashboard */}
      <div
        className={`px-4 sm:px-5 py-3 text-white flex flex-wrap items-center justify-between gap-3 ${
          hasOver100 ? 'bg-rose-600 dark:bg-rose-700' : 'bg-amber-600 dark:bg-amber-600'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {hasOver100 ? (
            <ShieldAlert className="w-5 h-5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          )}
          <div className="min-w-0">
            <h2 className="text-sm font-bold leading-snug">
              Alerte budgétaire critique — {items.length}{' '}
              {items.length > 1 ? 'projets dépassent' : 'projet dépasse'} 90% du budget alloué
            </h2>
            <p className="text-[11px] text-white/90 mt-0.5">
              Les dépenses réelles constatées franchissent le seuil de vigilance de 90% et nécessitent un arbitrage immédiat.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onGoToProjects}
          className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>Voir l&apos;onglet Projets</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Liste détaillée des projets en alerte > 90% */}
      <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {items.map((item) => {
          const barWidth = Math.min(100, Math.max(0, item.consumptionPct));
          return (
            <div
              key={item.projectId}
              data-testid={`dashboard-budget-90-item-${item.projectId}`}
              className="rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onInspectProject(item.projectId)}
                    className="text-xs font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-sky-400 text-left truncate block w-full cursor-pointer"
                  >
                    {item.projectName}
                  </button>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {item.clientName}
                  </div>
                </div>
                <span
                  className={`font-mono font-extrabold text-xs tabular-nums whitespace-nowrap shrink-0 ${
                    item.exceeds100Pct
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {item.consumptionPct.toFixed(1)}%
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      item.exceeds100Pct ? 'bg-rose-600' : 'bg-amber-500'
                    }`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  <span>{formatCurrency(item.actualExpenses, item.currency || currency)}</span>
                  <span className="text-slate-400">/</span>
                  <span>{formatCurrency(item.budgetAllocated, item.currency || currency)}</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    item.exceeds100Pct
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {item.exceeds100Pct
                    ? `Dépassement +${formatCurrency(item.overrunAmount, item.currency || currency)}`
                    : `Reste ${formatCurrency(Math.max(0, item.remainingBudget), item.currency || currency)}`}
                </span>
                <button
                  type="button"
                  onClick={() => onInspectProject(item.projectId)}
                  className="text-blue-600 dark:text-sky-400 hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Détails</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
