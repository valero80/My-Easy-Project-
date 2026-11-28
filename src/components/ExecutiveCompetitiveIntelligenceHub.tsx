import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Clock,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { ExportableDocument, ExportableProject } from '../utils/exporters';
import { Currency, formatCurrency } from '../utils/i18n';
import type {
  BiometricAttendanceRecord,
  CatalogItem,
  EmployeeRecord,
  PayslipRecord,
  PurchaseOrderRecord,
  StockMovementRecord,
} from './ErpModules';

export interface ExecutiveCompetitiveIntelligenceHubProps {
  projects: ExportableProject[];
  documents: Array<ExportableDocument & { projectId?: string }>;
  catalogItems: CatalogItem[];
  stockMovements: StockMovementRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  employees: EmployeeRecord[];
  payslips: PayslipRecord[];
  attendanceRecords: BiometricAttendanceRecord[];
  currency: Currency;
  onNavigateTab?: (tab: string) => void;
}

export const ExecutiveCompetitiveIntelligenceHub: React.FC<
  ExecutiveCompetitiveIntelligenceHubProps
> = ({
  projects,
  documents,
  catalogItems,
  stockMovements,
  purchaseOrders,
  employees,
  payslips,
  attendanceRecords,
  currency,
  onNavigateTab,
}) => {
  // Simulateur What-If (scénarios financiers en temps réel)
  const [priceDeltaPct, setPriceDeltaPct] = useState<number>(0);
  const [materialCostDeltaPct, setMaterialCostDeltaPct] = useState<number>(0);
  const [payrollDeltaPct, setPayrollDeltaPct] = useState<number>(0);
  const [dsoReductionDays, setDsoReductionDays] = useState<number>(0);

  // 1. Balance Âgée Clients (Aging Receivables) & DSO réel
  const agingAnalysis = useMemo(() => {
    const today = new Date();
    const todayMs = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();

    const buckets = [
      { id: 'current', label: 'Non échues', amount: 0, count: 0, color: '#16A34A' },
      { id: 'd1_30', label: '1 – 30 jours', amount: 0, count: 0, color: '#2563EB' },
      { id: 'd31_60', label: '31 – 60 jours', amount: 0, count: 0, color: '#D97706' },
      { id: 'd61_90', label: '61 – 90 jours', amount: 0, count: 0, color: '#EA580C' },
      { id: 'd90_plus', label: '> 90 jours', amount: 0, count: 0, color: '#DC2626' },
    ];

    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalReceivables = 0;
    let overdueAmount = 0;
    let weightedDaysSum = 0;

    documents
      .filter((d) => d && d.docType === 'invoice' && d.status !== 'cancelled' && d.status !== 'draft')
      .forEach((doc) => {
        const total = Math.max(0, Number(doc.totalAmount) || 0);
        const paid = Math.min(total, Math.max(0, Number(doc.paidAmount) || 0));
        const remaining = Math.max(0, total - paid);
        totalInvoiced += total;
        totalPaid += paid;
        if (remaining <= 0) return;

        totalReceivables += remaining;
        const dueDate = doc.dueDate ? new Date(doc.dueDate) : null;
        const issueDate = doc.issueDate ? new Date(doc.issueDate) : null;
        const daysSinceIssue =
          issueDate && !Number.isNaN(issueDate.getTime())
            ? Math.max(0, Math.round((todayMs - issueDate.getTime()) / 86400000))
            : 30;
        weightedDaysSum += remaining * daysSinceIssue;

        const overdueDays =
          dueDate && !Number.isNaN(dueDate.getTime())
            ? Math.floor((todayMs - dueDate.getTime()) / 86400000)
            : 0;

        if (overdueDays <= 0) {
          buckets[0].amount += remaining;
          buckets[0].count += 1;
        } else if (overdueDays <= 30) {
          buckets[1].amount += remaining;
          buckets[1].count += 1;
          overdueAmount += remaining;
        } else if (overdueDays <= 60) {
          buckets[2].amount += remaining;
          buckets[2].count += 1;
          overdueAmount += remaining;
        } else if (overdueDays <= 90) {
          buckets[3].amount += remaining;
          buckets[3].count += 1;
          overdueAmount += remaining;
        } else {
          buckets[4].amount += remaining;
          buckets[4].count += 1;
          overdueAmount += remaining;
        }
      });

    const dsoDays =
      totalReceivables > 0 ? Math.round(weightedDaysSum / totalReceivables) : 0;
    const recoveryRatePct =
      totalInvoiced > 0 ? Number(((totalPaid / totalInvoiced) * 100).toFixed(1)) : 100;

    return {
      buckets: buckets.map((b) => ({ ...b, amount: Math.round(b.amount) })),
      totalInvoiced: Math.round(totalInvoiced),
      totalReceivables: Math.round(totalReceivables),
      overdueAmount: Math.round(overdueAmount),
      dsoDays,
      recoveryRatePct,
    };
  }, [documents]);

  // 2. Productivité & Rentabilité Horaire par Projet (Croisement Pointage + Paie + CA)
  const projectHourlyProductivity = useMemo(() => {
    return projects
      .map((proj) => {
        const nameLower = (proj.name || '').trim().toLowerCase();
        const projHours = attendanceRecords
          .filter((a) => (a.projectName || '').trim().toLowerCase() === nameLower)
          .reduce((s, a) => s + (Number(a.netWorkedHours) || 0), 0);

        const projLaborCost = payslips
          .filter((ps) => (ps.projectName || '').trim().toLowerCase() === nameLower)
          .reduce(
            (s, ps) => s + (Number(ps.grossSalary) || 0) + (Number(ps.employerCharges) || 0),
            0
          );

        const projRev = Math.max(Number(proj.billedAmount) || 0, Number(proj.budget) || 0);
        const revPerHour = projHours > 0 ? Math.round(projRev / projHours) : 0;
        const laborCostPerHour = projHours > 0 ? Math.round(projLaborCost / projHours) : 0;

        return {
          projectId: proj.id,
          projectName: proj.name,
          clientName: proj.clientName,
          workedHours: Number(projHours.toFixed(1)),
          revenue: Math.round(projRev),
          laborCost: Math.round(projLaborCost),
          revPerHour,
          laborCostPerHour,
        };
      })
      .sort((a, b) => b.workedHours - a.workedHours || b.revenue - a.revenue)
      .slice(0, 6);
  }, [projects, attendanceRecords, payslips]);

  // 3. Simulateur de Scénarios (What-If) sur données réelles
  const whatIfSimulation = useMemo(() => {
    const baseRevenue = projects.reduce(
      (s, p) => s + Math.max(Number(p.billedAmount) || 0, Number(p.budget) || 0),
      0
    );
    const baseMaterialAndPo =
      stockMovements
        .filter((m) => m.movementType === 'OUT')
        .reduce((s, m) => s + (Number(m.totalValue) || 0), 0) +
      purchaseOrders
        .filter((po) => po.status !== 'cancelled')
        .reduce((s, po) => s + (Number(po.totalHT || po.totalTTC) || 0), 0);
    const basePayroll = payslips.reduce(
      (s, ps) => s + (Number(ps.grossSalary) || 0) + (Number(ps.employerCharges) || 0),
      0
    );
    const baseSpentFallback = projects.reduce((s, p) => s + (Number(p.spent) || 0), 0);
    const effectiveMaterial = Math.max(baseMaterialAndPo, Math.max(0, baseSpentFallback - basePayroll));

    const baseMargin = baseRevenue - (effectiveMaterial + basePayroll);
    const simRevenue = baseRevenue * (1 + priceDeltaPct / 100);
    const simMaterial = effectiveMaterial * (1 + materialCostDeltaPct / 100);
    const simPayroll = basePayroll * (1 + payrollDeltaPct / 100);
    const simMargin = simRevenue - (simMaterial + simPayroll);
    const marginDelta = Math.round(simMargin - baseMargin);
    const cashFreedFromDso = Math.round(
      agingAnalysis.dsoDays > 0
        ? (agingAnalysis.totalReceivables * Math.min(dsoReductionDays, agingAnalysis.dsoDays)) /
            Math.max(1, agingAnalysis.dsoDays)
        : 0
    );

    return {
      baseMargin: Math.round(baseMargin),
      simMargin: Math.round(simMargin),
      marginDelta,
      cashFreedFromDso,
      simMarginPct: simRevenue > 0 ? Number(((simMargin / simRevenue) * 100).toFixed(1)) : 0,
    };
  }, [
    projects,
    stockMovements,
    purchaseOrders,
    payslips,
    priceDeltaPct,
    materialCostDeltaPct,
    payrollDeltaPct,
    dsoReductionDays,
    agingAnalysis,
  ]);

  // 4. Plan d'Actions Opérationnelles Prioritaires (déterministe, 100% câblé)
  const priorityActions = useMemo(() => {
    const actions: Array<{
      id: string;
      domain: string;
      title: string;
      metric: string;
      targetTab: string;
      actionLabel: string;
    }> = [];

    if (agingAnalysis.overdueAmount > 0) {
      actions.push({
        id: 'overdue_invoices',
        domain: 'Recouvrement',
        title: 'Factures clients échues en attente de relance',
        metric: `${formatCurrency(agingAnalysis.overdueAmount, currency)} (DSO ${agingAnalysis.dsoDays} j)`,
        targetTab: 'documents',
        actionLabel: 'Ouvrir Facturation',
      });
    }

    const lowStockCount = catalogItems.filter(
      (c) =>
        c.itemType !== 'service' &&
        c.stockable !== false &&
        (Number(c.stockQty) || 0) <= (Number(c.minStockThreshold ?? c.minStockAlert) || 0)
    ).length;
    if (lowStockCount > 0) {
      actions.push({
        id: 'low_stock',
        domain: 'Approvisionnement',
        title: 'Références en rupture ou sous seuil critique',
        metric: `${lowStockCount} article(s) à réapprovisionner`,
        targetTab: 'warehouse',
        actionLabel: 'Ouvrir Magasin',
      });
    }

    const draftPayslipsCount = payslips.filter((p) => p.status === 'draft').length;
    if (draftPayslipsCount > 0) {
      actions.push({
        id: 'draft_payslips',
        domain: 'Paie & RH',
        title: 'Bulletins de paie en brouillon à valider',
        metric: `${draftPayslipsCount} bulletin(s) en attente`,
        targetTab: 'payroll',
        actionLabel: 'Ouvrir Paie',
      });
    }

    const activeEmpCount = employees.filter((e) => e.status === 'active').length;
    const lateCount = attendanceRecords.filter((a) => a.status === 'late').length;
    if (lateCount > 0 || activeEmpCount > 0) {
      actions.push({
        id: 'hr_attendance',
        domain: 'Assiduité',
        title: 'Suivi biométrique & productivité des équipes terrain',
        metric: `${activeEmpCount} actif(s) · ${lateCount} retard(s) enregistré(s)`,
        targetTab: 'attendance',
        actionLabel: 'Ouvrir Présences',
      });
    }

    return actions;
  }, [agingAnalysis, catalogItems, payslips, employees, attendanceRecords, currency]);

  return (
    <section
      data-testid="executive-competitive-intelligence-hub"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-6"
    >
      {/* En-tête */}
      <div>
        <div className="flex items-center gap-2">
          <TrendingUp className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Pilotage Avancé — Balance Âgée Clients (DSO), Productivité Horaire &amp; Simulateur What-If
          </h3>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Outils décisionnels de niveau direction générale combinant le recouvrement créances, la rentabilité horaire terrain et la simulation immédiate d&apos;impact sur la marge et la trésorerie.
        </p>
      </div>

      {/* Bloc 1 : Balance âgée & Simulateur What-If */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Balance Âgée Clients & DSO */}
        <div className="xl:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Balance Âgée des Créances Clients</span>
            </span>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span>
                DSO : <strong className="text-slate-900 dark:text-white">{agingAnalysis.dsoDays} j</strong>
              </span>
              <span>·</span>
              <span>
                Recouvrement :{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {agingAnalysis.recoveryRatePct}%
                </strong>
              </span>
              <span>·</span>
              <span>
                Échu :{' '}
                <strong className="text-rose-600 dark:text-rose-400">
                  {formatCurrency(agingAnalysis.overdueAmount, currency)}
                </strong>
              </span>
            </div>
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={agingAnalysis.buckets}
                margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#94A3B8"
                  strokeOpacity={0.22}
                />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  width={60}
                  tickFormatter={(v) =>
                    v >= 1_000_000
                      ? `${(v / 1_000_000).toFixed(1)}M`
                      : v >= 1_000
                      ? `${Math.round(v / 1_000)}k`
                      : String(v)
                  }
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  formatter={(value: any) => [formatCurrency(Number(value) || 0, currency), 'Encours']}
                />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={42}>
                  {agingAnalysis.buckets.map((b) => (
                    <Cell key={b.id} fill={b.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Simulateur What-If Direction Générale */}
        <div className="xl:col-span-5 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Simulateur What-If (Marge &amp; Cash)</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setPriceDeltaPct(0);
                setMaterialCostDeltaPct(0);
                setPayrollDeltaPct(0);
                setDsoReductionDays(0);
              }}
              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Réinitialiser
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-600 dark:text-slate-300">Révision prix de vente</span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {priceDeltaPct >= 0 ? '+' : ''}
                  {priceDeltaPct}%
                </span>
              </div>
              <input
                type="range"
                min={-15}
                max={20}
                step={1}
                value={priceDeltaPct}
                onChange={(e) => setPriceDeltaPct(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-600 dark:text-slate-300">
                  Variation coûts matières &amp; achats
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {materialCostDeltaPct >= 0 ? '+' : ''}
                  {materialCostDeltaPct}%
                </span>
              </div>
              <input
                type="range"
                min={-20}
                max={25}
                step={1}
                value={materialCostDeltaPct}
                onChange={(e) => setMaterialCostDeltaPct(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-600 dark:text-slate-300">
                  Variation masse salariale
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {payrollDeltaPct >= 0 ? '+' : ''}
                  {payrollDeltaPct}%
                </span>
              </div>
              <input
                type="range"
                min={-15}
                max={20}
                step={1}
                value={payrollDeltaPct}
                onChange={(e) => setPayrollDeltaPct(Number(e.target.value))}
                className="w-full accent-indigo-600"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-slate-600 dark:text-slate-300">
                  Accélération recouvrement (DSO)
                </span>
                <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                  -{dsoReductionDays} jours
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={45}
                step={5}
                value={dsoReductionDays}
                onChange={(e) => setDsoReductionDays(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 font-mono tabular-nums">
            <div>
              <div className="text-[11px] font-sans text-slate-500">Marge simulée</div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {formatCurrency(whatIfSimulation.simMargin, currency)} ({whatIfSimulation.simMarginPct}%)
              </div>
              <div
                className={`text-[11px] font-semibold ${
                  whatIfSimulation.marginDelta >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {whatIfSimulation.marginDelta >= 0 ? '+' : ''}
                {formatCurrency(whatIfSimulation.marginDelta, currency)} vs actuel
              </div>
            </div>

            <div>
              <div className="text-[11px] font-sans text-slate-500">Trésorerie libérée (DSO)</div>
              <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                +{formatCurrency(whatIfSimulation.cashFreedFromDso, currency)}
              </div>
              <div className="text-[11px] font-sans text-slate-500">
                Impact cash immédiat
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bloc 2 : Productivité Horaire Terrain & Actions Prioritaires */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
        {/* Rentabilité horaire par projet */}
        <div className="xl:col-span-7 space-y-2.5">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Productivité &amp; Coût Horaire Terrain par Projet</span>
          </div>
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-3">Projet</th>
                  <th className="py-2 px-3 text-right">Heures Pointées</th>
                  <th className="py-2 px-3 text-right">CA / Heure</th>
                  <th className="py-2 px-3 text-right">Coût MO / Heure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                {projectHourlyProductivity.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 px-3 text-center font-sans text-slate-500">
                      Aucun projet enregistré.
                    </td>
                  </tr>
                ) : (
                  projectHourlyProductivity.map((p) => (
                    <tr key={p.projectId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 font-sans">
                        <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[200px]">
                          {p.projectName}
                        </div>
                        <div className="text-[10px] text-slate-500">{p.clientName}</div>
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {p.workedHours > 0 ? `${p.workedHours} h` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        {p.revPerHour > 0 ? `${formatCurrency(p.revPerHour, currency)}/h` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300">
                        {p.laborCostPerHour > 0
                          ? `${formatCurrency(p.laborCostPerHour, currency)}/h`
                          : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Actions prioritaires câblées */}
        <div className="xl:col-span-5 space-y-2.5">
          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
            Actions Opérationnelles Prioritaires
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
            {priorityActions.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                Aucune anomalie critique détectée sur les créances, stocks ou paies.
              </div>
            ) : (
              priorityActions.map((act) => (
                <div
                  key={act.id}
                  className="p-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      {act.domain}
                    </div>
                    <div className="font-medium text-slate-900 dark:text-white truncate">
                      {act.title}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {act.metric}
                    </div>
                  </div>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(act.targetTab)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{act.actionLabel}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
