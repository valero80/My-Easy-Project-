import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, BarChart3, Eye } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import { ExportableDocument, ExportableProject } from '../utils/exporters';
import type { PurchaseOrderRecord, StockMovementRecord } from './ErpModules';

export interface ProjectGrossMarginPercentWidgetProps {
  projects: ExportableProject[];
  documents: Array<ExportableDocument & { projectId?: string }>;
  stockMovements: StockMovementRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  currency: Currency;
  onInspectProject?: (projectId: string) => void;
  onNavigateProjects?: () => void;
}

type MarginBandFilter = 'all' | 'high' | 'medium' | 'low';

interface ProjectGrossMarginRow {
  projectId: string;
  projectName: string;
  shortName: string;
  clientName: string;
  status: string;
  revenueBase: number;
  directCosts: number;
  grossMarginAmount: number;
  grossMarginPct: number;
  band: 'high' | 'medium' | 'low';
  bandLabel: string;
  barColor: string;
}

const MARGIN_COLORS = {
  high: '#16A34A', // Vert (> 25%)
  medium: '#EA580C', // Orange (12% - 25%)
  low: '#DC2626', // Rouge (< 12%)
} as const;

export function classifyGrossMarginBand(marginPct: number): {
  band: 'high' | 'medium' | 'low';
  label: string;
  color: string;
} {
  if (marginPct > 25) {
    return { band: 'high', label: 'Saine (> 25%)', color: MARGIN_COLORS.high };
  }
  if (marginPct >= 12) {
    return { band: 'medium', label: 'Sous surveillance (12–25%)', color: MARGIN_COLORS.medium };
  }
  return { band: 'low', label: 'Critique (< 12%)', color: MARGIN_COLORS.low };
}

function truncateLabel(text: string, maxLen = 18): string {
  const clean = (text || '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export const ProjectGrossMarginPercentWidget: React.FC<ProjectGrossMarginPercentWidgetProps> = ({
  projects,
  documents,
  stockMovements,
  purchaseOrders,
  currency,
  onInspectProject,
  onNavigateProjects,
}) => {
  const [bandFilter, setBandFilter] = useState<MarginBandFilter>('all');
  const [sortDirection, setSortDirection] = useState<'desc' | 'asc'>('desc');

  const computedRows = useMemo<ProjectGrossMarginRow[]>(() => {
    return projects.map((proj) => {
      const pId = proj.id;
      const pNameLower = (proj.name || '').trim().toLowerCase();

      const matchesProject = (candidateId?: string, candidateName?: string): boolean => {
        if (candidateId && candidateId === pId) return true;
        if (candidateName && pNameLower && candidateName.trim().toLowerCase() === pNameLower) {
          return true;
        }
        return false;
      };

      const linkedInvoicesRevenue = documents
        .filter(
          (d) =>
            d &&
            d.status !== 'cancelled' &&
            d.status !== 'draft' &&
            (d.docType === 'invoice' || d.docType === 'proforma') &&
            matchesProject(d.projectId, d.projectName)
        )
        .reduce((sum, d) => sum + Math.max(0, Number(d.subtotal || d.totalAmount) || 0), 0);

      const stockOutCost = stockMovements
        .filter((m) => m.movementType === 'OUT' && matchesProject(m.projectId, m.projectName))
        .reduce(
          (sum, m) =>
            sum +
            Math.max(
              0,
              Number(m.totalValue) || (Number(m.quantity) || 0) * (Number(m.unitCost) || 0)
            ),
          0
        );

      const poDirectCost = purchaseOrders
        .filter(
          (po) => po.status !== 'cancelled' && matchesProject(po.projectId, po.projectName)
        )
        .reduce((sum, po) => sum + Math.max(0, Number(po.totalHT || po.totalTTC) || 0), 0);

      const budget = Math.max(0, Number(proj.budget) || 0);
      const billed = Math.max(0, Number(proj.billedAmount) || 0);
      const spent = Math.max(0, Number(proj.spent) || 0);

      const revenueBase = Math.max(linkedInvoicesRevenue, billed, budget);
      const directCosts = Math.max(spent, Math.round(stockOutCost + poDirectCost));
      const grossMarginAmount = Math.round(revenueBase - directCosts);
      const rawPct = revenueBase > 0 ? (grossMarginAmount / revenueBase) * 100 : 0;
      const grossMarginPct = Number(Math.max(-100, Math.min(100, rawPct)).toFixed(1));

      const classification = classifyGrossMarginBand(grossMarginPct);

      return {
        projectId: proj.id,
        projectName: proj.name || 'Projet sans nom',
        shortName: truncateLabel(proj.name || 'Projet', 18),
        clientName: proj.clientName || 'Client',
        status: proj.status || 'active',
        revenueBase: Math.round(revenueBase),
        directCosts: Math.round(directCosts),
        grossMarginAmount,
        grossMarginPct,
        band: classification.band,
        bandLabel: classification.label,
        barColor: classification.color,
      };
    });
  }, [projects, documents, stockMovements, purchaseOrders]);

  const summary = useMemo(() => {
    const totalRevenue = computedRows.reduce((s, r) => s + r.revenueBase, 0);
    const totalMargin = computedRows.reduce((s, r) => s + r.grossMarginAmount, 0);
    const weightedAvgMarginPct =
      totalRevenue > 0 ? Number(((totalMargin / totalRevenue) * 100).toFixed(1)) : 0;
    const highCount = computedRows.filter((r) => r.band === 'high').length;
    const mediumCount = computedRows.filter((r) => r.band === 'medium').length;
    const lowCount = computedRows.filter((r) => r.band === 'low').length;

    return {
      totalRevenue,
      totalMargin,
      weightedAvgMarginPct,
      highCount,
      mediumCount,
      lowCount,
    };
  }, [computedRows]);

  const displayedRows = useMemo(() => {
    const filtered =
      bandFilter === 'all'
        ? computedRows
        : computedRows.filter((row) => row.band === bandFilter);
    return [...filtered].sort((a, b) =>
      sortDirection === 'desc'
        ? b.grossMarginPct - a.grossMarginPct
        : a.grossMarginPct - b.grossMarginPct
    );
  }, [computedRows, bandFilter, sortDirection]);

  const avgBand = classifyGrossMarginBand(summary.weightedAvgMarginPct);

  return (
    <section
      data-testid="dashboard-project-gross-margin-widget"
      aria-label="Marge brute par projet en pourcentage"
      className="dashboard-widget-card rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0"
    >
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Marge brute par projet (%)
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
            <span className="font-mono tabular-nums">
              {computedRows.length} projet(s) évalué(s)
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
              Vert &gt; 25%
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-orange-700 dark:text-orange-400 font-medium">
              Orange 12–25%
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-rose-700 dark:text-rose-400 font-medium">
              Rouge &lt; 12%
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          <div
            role="group"
            aria-label="Filtrer les projets par tranche de marge brute"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
          >
            {(
              [
                { id: 'all', label: `Tous (${computedRows.length})` },
                { id: 'high', label: `> 25% (${summary.highCount})` },
                { id: 'medium', label: `12–25% (${summary.mediumCount})` },
                { id: 'low', label: `< 12% (${summary.lowCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBandFilter(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  bandFilter === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            title="Inverser l'ordre de tri par pourcentage de marge brute"
          >
            {sortDirection === 'desc' ? (
              <ArrowDownWideNarrow className="w-3.5 h-3.5 text-slate-500" />
            ) : (
              <ArrowUpNarrowWide className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>{sortDirection === 'desc' ? 'Marge décroissante' : 'Marge croissante'}</span>
          </button>
        </div>
      </div>

      {/* Synthèse 4 colonnes sans empilement de cartes imbriquées */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Marge brute pondérée
          </div>
          <div
            className="text-xl font-extrabold font-mono tabular-nums"
            style={{ color: avgBand.color }}
          >
            {summary.weightedAvgMarginPct}%
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {formatCurrency(summary.totalMargin, currency)} · {avgBand.label}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Marge élevée (&gt; 25%)
          </div>
          <div className="text-xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.highCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Rentabilité cible atteinte
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Marge intermédiaire (12–25%)
          </div>
          <div className="text-xl font-extrabold font-mono tabular-nums text-orange-600 dark:text-orange-400">
            {summary.mediumCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Zone de vigilance coûts
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Marge critique (&lt; 12%)
          </div>
          <div className="text-xl font-extrabold font-mono tabular-nums text-rose-600 dark:text-rose-400">
            {summary.lowCount}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Action corrective recommandée
          </div>
        </div>
      </div>

      {/* Graphique Recharts BarChart coloré selon seuils >25% / 12-25% / <12% */}
      {displayedRows.length === 0 ? (
        <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Aucun projet ne correspond à cette tranche de marge brute.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ajustez le filtre ci-dessus ou créez un projet pour analyser sa rentabilité brute.
          </p>
          {bandFilter !== 'all' ? (
            <button
              type="button"
              onClick={() => setBandFilter('all')}
              className="mt-2 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
            >
              Afficher tous les projets
            </button>
          ) : onNavigateProjects ? (
            <button
              type="button"
              onClick={onNavigateProjects}
              className="mt-2 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
            >
              Ouvrir les projets
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={displayedRows}
                margin={{ top: 24, right: 20, left: 4, bottom: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.22} />
                <XAxis
                  dataKey="shortName"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  interval={0}
                  angle={displayedRows.length > 6 ? -18 : 0}
                  textAnchor={displayedRows.length > 6 ? 'end' : 'middle'}
                  height={displayedRows.length > 6 ? 52 : 30}
                />
                <YAxis
                  unit="%"
                  domain={[
                    (dataMin: number) => Math.min(0, Math.floor(dataMin / 10) * 10),
                    (dataMax: number) => Math.max(40, Math.ceil((dataMax + 8) / 10) * 10),
                  ]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                />
                <ReferenceLine
                  y={25}
                  stroke="#16A34A"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Seuil 25%',
                    position: 'insideTopRight',
                    fill: '#16A34A',
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                />
                <ReferenceLine
                  y={12}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                  label={{
                    value: 'Seuil 12%',
                    position: 'insideBottomRight',
                    fill: '#DC2626',
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as ProjectGrossMarginRow;
                    return (
                      <div className="rounded-lg bg-slate-900 text-slate-50 border border-slate-700 px-3.5 py-2.5 text-xs shadow-lg space-y-1.5 min-w-[230px]">
                        <div className="font-bold text-white">{row.projectName}</div>
                        <div className="text-[11px] text-slate-300">
                          {row.clientName} · {row.bandLabel}
                        </div>
                        <div className="border-t border-slate-700/80 pt-1.5 space-y-1 font-mono tabular-nums">
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-300 font-sans">Marge brute :</span>
                            <span className="font-bold" style={{ color: row.barColor }}>
                              {row.grossMarginPct}%
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-300 font-sans">Montant marge :</span>
                            <span>{formatCurrency(row.grossMarginAmount, currency)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-300 font-sans">Revenus / Budget :</span>
                            <span>{formatCurrency(row.revenueBase, currency)}</span>
                          </div>
                          <div className="flex items-center justify-between gap-4">
                            <span className="text-slate-300 font-sans">Coûts directs réels :</span>
                            <span>{formatCurrency(row.directCosts, currency)}</span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="grossMarginPct"
                  name="Marge brute (%)"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={44}
                  isAnimationActive={true}
                  animationDuration={650}
                  animationEasing="ease-out"
                >
                  {displayedRows.map((entry) => (
                    <Cell key={entry.projectId} fill={entry.barColor} />
                  ))}
                  <LabelList
                    dataKey="grossMarginPct"
                    position="top"
                    formatter={(val: unknown) => `${Number(val ?? 0)}%`}
                    style={{ fontSize: 11, fontWeight: 700, fill: '#475569' }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Tableau récapitulatif compact avec libellés explicites (accessibilité non limitée à la couleur) */}
          <div className="overflow-x-auto border-t border-slate-200/80 dark:border-slate-800 pt-3">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2 pr-3 font-semibold">Projet</th>
                  <th className="py-2 px-3 font-semibold">Client</th>
                  <th className="py-2 px-3 text-right font-semibold">Revenus / Budget</th>
                  <th className="py-2 px-3 text-right font-semibold">Coûts réels</th>
                  <th className="py-2 px-3 text-right font-semibold">Marge brute (%)</th>
                  <th className="py-2 px-3 font-semibold">Niveau</th>
                  {onInspectProject && <th className="py-2 pl-3 text-right font-semibold">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {displayedRows.slice(0, 8).map((row) => (
                  <tr
                    key={row.projectId}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">
                      {row.projectName}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                      {row.clientName}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {formatCurrency(row.revenueBase, currency)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {formatCurrency(row.directCosts, currency)}
                    </td>
                    <td
                      className="py-2 px-3 text-right font-mono tabular-nums font-bold"
                      style={{ color: row.barColor }}
                    >
                      {row.grossMarginPct}%
                    </td>
                    <td className="py-2 px-3 font-medium" style={{ color: row.barColor }}>
                      {row.bandLabel}
                    </td>
                    {onInspectProject && (
                      <td className="py-2 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => onInspectProject(row.projectId)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Détails</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
