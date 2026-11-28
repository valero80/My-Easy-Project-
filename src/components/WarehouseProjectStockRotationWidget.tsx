import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownUp, Download, Package, RefreshCw, Search } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import type { ExportableProject } from '../utils/exporters';
import type {
  CatalogItem,
  PurchaseOrderRecord,
  StockMovementRecord,
  WarehouseSiteRecord,
} from './ErpModules';

export interface ProjectStockRotationMetric {
  projectId: string;
  projectName: string;
  clientName: string;
  totalBudget: number;
  materialConsumedValue: number;
  materialInboundValue: number;
  residualStockValue: number;
  averageStockValue: number;
  stockRotationRate: number;
  avgCoverageDays: number | null;
  materialBudgetUtilizationPct: number;
  outMovementsCount: number;
  inMovementsCount: number;
  unitsConsumed: number;
  statusBand: 'over' | 'sustained' | 'controlled' | 'idle';
  statusLabel: string;
  barColor: string;
}

export interface WarehouseProjectStockRotationWidgetProps {
  projects: ExportableProject[];
  stockMovements: StockMovementRecord[];
  catalogItems: CatalogItem[];
  warehouses: WarehouseSiteRecord[];
  purchaseOrders?: PurchaseOrderRecord[];
  currency: Currency;
  onTriggerToast?: (msg: string) => void;
}

type RotationSortKey =
  | 'utilization_desc'
  | 'rotation_desc'
  | 'consumed_desc'
  | 'budget_desc';

function formatCompactAxis(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}Md`;
  if (abs >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${Math.round(val / 1_000)}k`;
  return String(Math.round(val));
}

function truncateLabel(text: string, maxLen = 22): string {
  const clean = (text || 'Projet').trim();
  return clean.length <= maxLen ? clean : `${clean.slice(0, maxLen - 1)}…`;
}

export const WarehouseProjectStockRotationWidget: React.FC<
  WarehouseProjectStockRotationWidgetProps
> = ({
  projects,
  stockMovements,
  catalogItems,
  warehouses,
  purchaseOrders = [],
  currency,
  onTriggerToast,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<RotationSortKey>('utilization_desc');
  const [chartMetric, setChartMetric] = useState<'utilization' | 'rotation'>('utilization');

  const rows = useMemo<ProjectStockRotationMetric[]>(() => {
    const warehouseIdsByProject = new Map<string, Set<string>>();
    for (const wh of warehouses) {
      if (!wh || !wh.projectId) continue;
      if (!warehouseIdsByProject.has(wh.projectId)) {
        warehouseIdsByProject.set(wh.projectId, new Set());
      }
      warehouseIdsByProject.get(wh.projectId)!.add(wh.id);
    }

    const computeWarehouseStockValue = (projectId: string): number => {
      const whIds = warehouseIdsByProject.get(projectId);
      if (!whIds || whIds.size === 0) return 0;
      let total = 0;
      for (const item of catalogItems) {
        if (!item || item.itemType === 'service' || item.stockable === false) continue;
        const unitCost = Number(item.purchasePrice) || Number(item.unitPrice) || 0;
        if (unitCost <= 0) continue;
        if (item.stockByWarehouse && typeof item.stockByWarehouse === 'object') {
          for (const whId of whIds) {
            const qty = Number(item.stockByWarehouse[whId]) || 0;
            if (qty > 0) total += qty * unitCost;
          }
        } else if (item.warehouseId && whIds.has(item.warehouseId)) {
          total += Math.max(0, Number(item.stockQty) || 0) * unitCost;
        }
      }
      return total;
    };

    return projects.map((project) => {
      const totalBudget = Math.max(0, Number(project.budget) || 0);
      const projWhIds = warehouseIdsByProject.get(project.id);

      let outValue = 0;
      let inValue = 0;
      let outCount = 0;
      let inCount = 0;
      let unitsConsumed = 0;

      for (const mv of stockMovements) {
        if (!mv) continue;
        const directMatch =
          mv.projectId === project.id ||
          (mv.projectName &&
            project.name &&
            mv.projectName.trim().toLowerCase() === project.name.trim().toLowerCase());
        const targetWhMatch = Boolean(
          projWhIds && mv.targetWarehouseId && projWhIds.has(mv.targetWarehouseId)
        );
        const sourceWhMatch = Boolean(
          projWhIds && mv.sourceWarehouseId && projWhIds.has(mv.sourceWarehouseId)
        );

        if (!directMatch && !targetWhMatch && !sourceWhMatch) continue;

        const mvVal = Math.max(
          0,
          Number(mv.totalValue) || (Number(mv.quantity) || 0) * (Number(mv.unitCost) || 0)
        );
        const mvQty = Math.max(0, Number(mv.quantity) || 0);

        if (mv.movementType === 'OUT' && (directMatch || sourceWhMatch)) {
          outValue += mvVal;
          outCount += 1;
          unitsConsumed += mvQty;
        } else if (mv.movementType === 'IN' && (directMatch || targetWhMatch)) {
          inValue += mvVal;
          inCount += 1;
        } else if (mv.movementType === 'TRANSFER') {
          if (targetWhMatch && !sourceWhMatch) {
            inValue += mvVal;
            inCount += 1;
          } else if (sourceWhMatch && !targetWhMatch) {
            outValue += mvVal;
            outCount += 1;
            unitsConsumed += mvQty;
          }
        }
      }

      // Include delivered/ordered purchase orders tied to the project if no inbound stock movement recorded yet
      if (inValue === 0 && purchaseOrders.length > 0) {
        const poInbound = purchaseOrders
          .filter(
            (po) =>
              po &&
              po.status !== 'cancelled' &&
              (po.projectId === project.id ||
                (po.projectName &&
                  project.name &&
                  po.projectName.trim().toLowerCase() === project.name.trim().toLowerCase()))
          )
          .reduce((s, po) => s + Math.max(0, Number(po.totalHT) || Number(po.totalTTC) || 0), 0);
        inValue += poInbound;
      }

      const warehouseStockVal = computeWarehouseStockValue(project.id);
      const residualStockValue = Math.max(
        warehouseStockVal,
        Math.max(0, inValue - outValue)
      );

      // Average inventory valuation for standard Stock Turnover Rate (COGS / Avg Inventory)
      const averageStockValue =
        inValue > 0 || residualStockValue > 0
          ? Math.max(1, (Math.max(inValue, residualStockValue) + residualStockValue) / 2)
          : outValue > 0
            ? outValue
            : 0;

      const stockRotationRate =
        outValue > 0 && averageStockValue > 0
          ? Math.round((outValue / averageStockValue) * 100) / 100
          : 0;

      const avgCoverageDays =
        stockRotationRate > 0 ? Math.min(999, Math.round(365 / stockRotationRate)) : null;

      const materialBudgetUtilizationPct =
        totalBudget > 0 ? Math.round((outValue / totalBudget) * 1000) / 10 : 0;

      let statusBand: ProjectStockRotationMetric['statusBand'] = 'idle';
      let statusLabel = 'Aucun mouvement';
      let barColor = '#64748B';

      if (outValue > 0 || inValue > 0) {
        if (materialBudgetUtilizationPct >= 65) {
          statusBand = 'over';
          statusLabel = 'Tension budget matériaux';
          barColor = '#DC2626';
        } else if (materialBudgetUtilizationPct >= 40) {
          statusBand = 'sustained';
          statusLabel = 'Consommation soutenue';
          barColor = '#D97706';
        } else {
          statusBand = 'controlled';
          statusLabel = 'Maîtrisé';
          barColor = '#16A34A';
        }
      }

      return {
        projectId: project.id,
        projectName: project.name,
        clientName: project.clientName || 'Client',
        totalBudget,
        materialConsumedValue: Math.round(outValue),
        materialInboundValue: Math.round(inValue),
        residualStockValue: Math.round(residualStockValue),
        averageStockValue: Math.round(averageStockValue),
        stockRotationRate,
        avgCoverageDays,
        materialBudgetUtilizationPct,
        outMovementsCount: outCount,
        inMovementsCount: inCount,
        unitsConsumed,
        statusBand,
        statusLabel,
        barColor,
      };
    });
  }, [projects, stockMovements, catalogItems, warehouses, purchaseOrders]);

  const filteredAndSortedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? rows.filter(
          (r) =>
            r.projectName.toLowerCase().includes(q) ||
            r.clientName.toLowerCase().includes(q) ||
            r.statusLabel.toLowerCase().includes(q)
        )
      : rows;

    return [...filtered].sort((a, b) => {
      if (sortKey === 'utilization_desc') {
        return b.materialBudgetUtilizationPct - a.materialBudgetUtilizationPct;
      }
      if (sortKey === 'rotation_desc') {
        return b.stockRotationRate - a.stockRotationRate;
      }
      if (sortKey === 'consumed_desc') {
        return b.materialConsumedValue - a.materialConsumedValue;
      }
      return b.totalBudget - a.totalBudget;
    });
  }, [rows, searchQuery, sortKey]);

  const totals = useMemo(() => {
    const totalBudget = rows.reduce((s, r) => s + r.totalBudget, 0);
    const totalConsumed = rows.reduce((s, r) => s + r.materialConsumedValue, 0);
    const totalInbound = rows.reduce((s, r) => s + r.materialInboundValue, 0);
    const totalMovementsOut = rows.reduce((s, r) => s + r.outMovementsCount, 0);
    const totalMovementsIn = rows.reduce((s, r) => s + r.inMovementsCount, 0);
    const activeRotationRows = rows.filter((r) => r.stockRotationRate > 0);
    const avgRotation =
      activeRotationRows.length > 0
        ? Math.round(
            (activeRotationRows.reduce((s, r) => s + r.stockRotationRate, 0) /
              activeRotationRows.length) *
              100
          ) / 100
        : 0;
    const globalUtilizationPct =
      totalBudget > 0 ? Math.round((totalConsumed / totalBudget) * 1000) / 10 : 0;
    const topConsumer = [...rows].sort(
      (a, b) => b.materialBudgetUtilizationPct - a.materialBudgetUtilizationPct
    )[0];

    return {
      totalBudget,
      totalConsumed,
      totalInbound,
      totalMovementsOut,
      totalMovementsIn,
      avgRotation,
      globalUtilizationPct,
      topConsumer,
    };
  }, [rows]);

  const chartData = useMemo(() => {
    return filteredAndSortedRows.slice(0, 8).map((r) => ({
      ...r,
      shortName: truncateLabel(r.projectName, 20),
    }));
  }, [filteredAndSortedRows]);

  const handleExportCsv = () => {
    if (filteredAndSortedRows.length === 0) {
      onTriggerToast?.('Aucune statistique de rotation de stock à exporter.');
      return;
    }
    const headers = [
      'Projet',
      'Client',
      'Budget Total',
      'Matériaux Consommés (Sorties)',
      'Approvisionnements (Entrées)',
      'Stock Résiduel Estimé',
      'Taux Utilisation Matériaux / Budget (%)',
      'Indice Rotation Stock (x)',
      'Couverture Moyenne (jours)',
      'Nb Sorties',
      'Nb Entrées',
      'Statut',
    ];
    const csvRows = [
      headers.join(';'),
      ...filteredAndSortedRows.map((r) =>
        [
          `"${r.projectName.replace(/"/g, '""')}"`,
          `"${r.clientName.replace(/"/g, '""')}"`,
          r.totalBudget,
          r.materialConsumedValue,
          r.materialInboundValue,
          r.residualStockValue,
          r.materialBudgetUtilizationPct.toFixed(1),
          r.stockRotationRate.toFixed(2),
          r.avgCoverageDays !== null ? r.avgCoverageDays : 'N/A',
          r.outMovementsCount,
          r.inMovementsCount,
          `"${r.statusLabel}"`,
        ].join(';')
      ),
    ];
    const blob = new Blob(['\uFEFF' + csvRows.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rotation_stock_projets_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onTriggerToast?.(
      `Export CSV généré (${filteredAndSortedRows.length} projet(s) analysé(s)).`
    );
  };

  return (
    <section
      aria-label="Statistiques de rotation de stock par projet"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
    >
      {/* En-tête & contrôles */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <RefreshCw className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              Magasin &amp; Approvisionnements · {rows.length} projet(s) ·{' '}
              {totals.totalMovementsIn} entrée(s) / {totals.totalMovementsOut} sortie(s)
            </span>
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Rotation de Stock par Projet &amp; Taux d&apos;Utilisation Matériaux sur Budget Total
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setChartMetric('utilization')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                chartMetric === 'utilization'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Utilisation Budget (%)
            </button>
            <button
              type="button"
              onClick={() => setChartMetric('rotation')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                chartMetric === 'rotation'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Rotation Stock (×)
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter CSV</span>
          </button>
        </div>
      </div>

      {/* Bandeau KPI 4 colonnes unboxed */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="py-2 sm:py-0 sm:pr-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Matériaux consommés (Sorties)
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatCurrency(totals.totalConsumed, currency)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Entrées : {formatCurrency(totals.totalInbound, currency)}
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:px-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Taux d&apos;utilisation matériaux / Budget
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-xl font-bold font-mono tabular-nums ${
                totals.globalUtilizationPct >= 65
                  ? 'text-red-600 dark:text-red-400'
                  : totals.globalUtilizationPct >= 40
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {totals.globalUtilizationPct.toFixed(1)}%
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              sur {formatCompactAxis(totals.totalBudget)}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                totals.globalUtilizationPct >= 65
                  ? 'bg-red-600'
                  : totals.globalUtilizationPct >= 40
                    ? 'bg-amber-500'
                    : 'bg-emerald-600'
              }`}
              style={{ width: `${Math.min(100, totals.globalUtilizationPct)}%` }}
            />
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:px-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Indice moyen de rotation
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {totals.avgRotation.toFixed(2)}×
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {totals.avgRotation > 0
              ? `Couverture moyenne ≈ ${Math.round(365 / totals.avgRotation)} j`
              : 'En attente de sorties magasin'}
          </div>
        </div>

        <div className="py-2 sm:py-0 sm:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Projet le plus consommateur
          </div>
          <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            {totals.topConsumer && totals.topConsumer.materialConsumedValue > 0
              ? totals.topConsumer.projectName
              : 'Aucune sortie enregistrée'}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {totals.topConsumer && totals.topConsumer.materialConsumedValue > 0
              ? `${totals.topConsumer.materialBudgetUtilizationPct.toFixed(1)}% du budget · ${totals.topConsumer.stockRotationRate.toFixed(2)}×`
              : 'Enregistrez une sortie de stock projet'}
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
          <Package className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            Aucun projet disponible pour le calcul de rotation de stock
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Créez un projet avec un budget alloué puis enregistrez des entrées/sorties magasin pour suivre le taux d&apos;utilisation des matériaux.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Graphique Recharts comparatif */}
          <div className="xl:col-span-5 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {chartMetric === 'utilization'
                  ? 'Taux d’utilisation matériaux sur budget (%)'
                  : 'Indice de rotation de stock par projet (×)'}
              </span>
              <span className="font-mono tabular-nums">Top {chartData.length}</span>
            </div>

            <div className="h-[290px] w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/60 p-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  layout="vertical"
                  margin={{ top: 10, right: 20, left: 6, bottom: 6 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    horizontal={false}
                    stroke="rgba(148, 163, 184, 0.22)"
                  />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                    tickFormatter={(v) =>
                      chartMetric === 'utilization' ? `${v}%` : `${v}×`
                    }
                  />
                  <YAxis
                    type="category"
                    dataKey="shortName"
                    width={126}
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                  />
                  {chartMetric === 'utilization' && (
                    <ReferenceLine
                      x={50}
                      stroke="#D97706"
                      strokeDasharray="4 4"
                      label={{
                        value: 'Repère 50%',
                        position: 'top',
                        fill: '#D97706',
                        fontSize: 10,
                      }}
                    />
                  )}
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                    formatter={(val) =>
                      chartMetric === 'utilization'
                        ? [`${Number(val ?? 0).toFixed(1)}%`, 'Matériaux / Budget']
                        : [`${Number(val ?? 0).toFixed(2)}×`, 'Rotation de stock']
                    }
                  />
                  <Bar
                    dataKey={
                      chartMetric === 'utilization'
                        ? 'materialBudgetUtilizationPct'
                        : 'stockRotationRate'
                    }
                    radius={[0, 4, 4, 0]}
                    maxBarSize={20}
                  >
                    {chartData.map((entry) => (
                      <Cell
                        key={entry.projectId}
                        fill={
                          chartMetric === 'utilization'
                            ? entry.barColor
                            : entry.stockRotationRate >= 2
                              ? '#2563EB'
                              : entry.stockRotationRate > 0
                                ? '#0EA5E9'
                                : '#64748B'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Tableau détaillé par projet */}
          <div className="xl:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrer par projet, client ou statut..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <ArrowDownUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <select
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as RotationSortKey)}
                  aria-label="Trier les projets par statistique de stock"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  <option value="utilization_desc">Taux utilisation budget ↓</option>
                  <option value="rotation_desc">Indice rotation stock ↓</option>
                  <option value="consumed_desc">Matériaux consommés ↓</option>
                  <option value="budget_desc">Budget total ↓</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400">
                    <th className="py-2.5 px-3 font-semibold">Projet</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Matériaux / Budget</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Utilisation (%)</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Rotation</th>
                    <th className="py-2.5 px-3 font-semibold">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAndSortedRows.map((row) => (
                    <tr
                      key={row.projectId}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[190px]">
                          {row.projectName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[190px]">
                          {row.clientName} · {row.inMovementsCount} E / {row.outMovementsCount} S
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {formatCurrency(row.materialConsumedValue, currency)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          / {formatCurrency(row.totalBudget, currency)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex flex-col items-end gap-1 min-w-[92px]">
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              row.statusBand === 'over'
                                ? 'text-red-600 dark:text-red-400'
                                : row.statusBand === 'sustained'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : row.statusBand === 'controlled'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {row.materialBudgetUtilizationPct.toFixed(1)}%
                          </span>
                          <div className="w-20 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              style={{
                                width: `${Math.min(100, row.materialBudgetUtilizationPct)}%`,
                                backgroundColor: row.barColor,
                              }}
                              className="h-full"
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-blue-600 dark:text-blue-400">
                          {row.stockRotationRate.toFixed(2)}×
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.avgCoverageDays !== null ? `${row.avgCoverageDays} j` : '—'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            row.statusBand === 'over'
                              ? 'text-red-600 dark:text-red-400'
                              : row.statusBand === 'sustained'
                                ? 'text-amber-600 dark:text-amber-400'
                                : row.statusBand === 'controlled'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {row.statusLabel}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
