import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Building2, Download, FolderKanban, Search, Users } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import { ExportableProject } from '../utils/exporters';
import type { EmployeeRecord, PayslipRecord } from './ErpModules';

export interface HrPayrollCostSynthesisModuleProps {
  employees: EmployeeRecord[];
  payslips: PayslipRecord[];
  projects: ExportableProject[];
  currency: Currency;
  onTriggerToast?: (msg: string) => void;
}

type CostBasisMode = 'payslips_or_fallback' | 'strict_payslips' | 'employee_contracts';
type BreakdownTab = 'department' | 'project' | 'employees';

interface AggregatedCostRow {
  key: string;
  label: string;
  shortLabel: string;
  headcount: number;
  payslipsCount: number;
  netSalary: number;
  employeeDeductions: number;
  grossSalary: number;
  employerCharges: number;
  totalEmployerCost: number;
  avgCostPerEmployee: number;
  sharePct: number;
  sourceLabel: string;
}

function truncateLabel(value: string, maxLen = 18): string {
  const clean = (value || '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export const HrPayrollCostSynthesisModule: React.FC<HrPayrollCostSynthesisModuleProps> = ({
  employees,
  payslips,
  projects,
  currency,
  onTriggerToast,
}) => {
  const [selectedPeriod, setSelectedPeriod] = useState<string>('ALL');
  const [costBasis, setCostBasis] = useState<CostBasisMode>('payslips_or_fallback');
  const [activeBreakdownTab, setActiveBreakdownTab] = useState<BreakdownTab>('department');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    payslips.forEach((ps) => {
      if (ps.period) set.add(ps.period);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [payslips]);

  const filteredPayslips = useMemo(() => {
    if (selectedPeriod === 'ALL') return payslips;
    return payslips.filter((ps) => ps.period === selectedPeriod);
  }, [payslips, selectedPeriod]);

  // Normalisation de chaque fiche collaborateur croisée avec ses bulletins de paie
  const employeeCostLines = useMemo(() => {
    const empById = new Map<string, EmployeeRecord>();
    const empByMatricule = new Map<string, EmployeeRecord>();
    employees.forEach((emp) => {
      empById.set(emp.id, emp);
      if (emp.matricule) empByMatricule.set(emp.matricule.trim().toLowerCase(), emp);
    });

    const projectNameById = new Map<string, string>();
    projects.forEach((p) => projectNameById.set(p.id, p.name));

    interface Line {
      employeeId: string;
      matricule: string;
      fullName: string;
      position: string;
      department: string;
      projectName: string;
      contractType: string;
      payslipsCount: number;
      netSalary: number;
      employeeDeductions: number;
      grossSalary: number;
      employerCharges: number;
      totalEmployerCost: number;
      source: 'Bulletins de paie' | 'Fiche contrat (projection)';
    }

    const linesMap = new Map<string, Line>();

    // Initialiser depuis les fiches employés actives
    employees
      .filter((e) => e.status !== 'terminated')
      .forEach((emp) => {
        const projName =
          emp.assignedProjectName ||
          (emp.assignedProjectId ? projectNameById.get(emp.assignedProjectId) : '') ||
          'Siège / Transversal';
        linesMap.set(emp.id, {
          employeeId: emp.id,
          matricule: emp.matricule || emp.id,
          fullName: emp.fullName,
          position: emp.position || 'Collaborateur',
          department: emp.department || 'Direction & Opérations',
          projectName: projName,
          contractType: emp.contractType || 'CDI',
          payslipsCount: 0,
          netSalary: 0,
          employeeDeductions: 0,
          grossSalary: 0,
          employerCharges: 0,
          totalEmployerCost: 0,
          source: 'Fiche contrat (projection)',
        });
      });

    // Injecter les bulletins de paie réels
    if (costBasis !== 'employee_contracts') {
      filteredPayslips.forEach((ps) => {
        const matchedEmp =
          (ps.employeeId ? empById.get(ps.employeeId) : undefined) ||
          (ps.employeeMatricule
            ? empByMatricule.get(ps.employeeMatricule.trim().toLowerCase())
            : undefined);
        const key = matchedEmp?.id || ps.employeeId || ps.employeeMatricule || ps.id;
        const existing = linesMap.get(key);
        const gross = Math.max(0, Number(ps.grossSalary) || 0);
        const employer = Math.max(0, Number(ps.employerCharges) || 0);
        const net = Math.max(0, Number(ps.netSalary) || 0);
        const deductions = Math.max(
          0,
          Number(ps.totalDeductions) ||
            (Number(ps.socialContribution) || 0) + (Number(ps.incomeTax) || 0) ||
            Math.max(0, gross - net)
        );
        const resolvedDept =
          ps.employeeDepartment || matchedEmp?.department || 'Direction & Opérations';
        const resolvedProj =
          ps.projectName ||
          matchedEmp?.assignedProjectName ||
          (matchedEmp?.assignedProjectId
            ? projectNameById.get(matchedEmp.assignedProjectId)
            : '') ||
          'Siège / Transversal';

        if (existing) {
          existing.payslipsCount += 1;
          existing.grossSalary += gross;
          existing.employerCharges += employer;
          existing.netSalary += net;
          existing.employeeDeductions += deductions;
          existing.totalEmployerCost += gross + employer;
          existing.source = 'Bulletins de paie';
          if (ps.projectName) existing.projectName = ps.projectName;
          if (ps.employeeDepartment) existing.department = ps.employeeDepartment;
        } else {
          linesMap.set(key, {
            employeeId: key,
            matricule: ps.employeeMatricule || '—',
            fullName: ps.employeeName || 'Collaborateur',
            position: ps.employeePosition || 'Collaborateur',
            department: resolvedDept,
            projectName: resolvedProj,
            contractType: ps.contractType || 'CDI',
            payslipsCount: 1,
            netSalary: net,
            employeeDeductions: deductions,
            grossSalary: gross,
            employerCharges: employer,
            totalEmployerCost: gross + employer,
            source: 'Bulletins de paie',
          });
        }
      });
    }

    // Fallback projection contractuelle si demandé ou si aucun bulletin n'existe pour un employé
    if (costBasis === 'employee_contracts' || costBasis === 'payslips_or_fallback') {
      employees
        .filter((e) => e.status !== 'terminated')
        .forEach((emp) => {
          const entry = linesMap.get(emp.id);
          if (!entry) return;
          if (costBasis === 'employee_contracts' || entry.payslipsCount === 0) {
            const base = Math.max(0, Number(emp.baseSalary) || 0);
            const transport = Math.max(0, Number(emp.transportAllowance) || 0);
            const monthlyGross =
              emp.remunerationBasis === 'daily_rate' ? base * 22 + transport : base + transport;
            const estEmployer = Math.round(monthlyGross * 0.17);
            const estDeductions = Math.round(monthlyGross * 0.16);
            const estNet = Math.max(0, Math.round(monthlyGross - estDeductions));
            entry.grossSalary = Math.round(monthlyGross);
            entry.employerCharges = estEmployer;
            entry.employeeDeductions = estDeductions;
            entry.netSalary = estNet;
            entry.totalEmployerCost = Math.round(monthlyGross + estEmployer);
            entry.source = 'Fiche contrat (projection)';
          }
        });
    }

    const result = Array.from(linesMap.values());
    if (costBasis === 'strict_payslips') {
      return result.filter((l) => l.payslipsCount > 0);
    }
    return result.filter((l) => l.totalEmployerCost > 0 || l.payslipsCount > 0);
  }, [employees, filteredPayslips, projects, costBasis]);

  const aggregateBy = (selector: (l: (typeof employeeCostLines)[number]) => string) => {
    const map = new Map<string, AggregatedCostRow>();
    const totalAll = employeeCostLines.reduce((s, l) => s + l.totalEmployerCost, 0);

    employeeCostLines.forEach((line) => {
      const label = (selector(line) || 'Non affecté').trim();
      const key = label.toLowerCase();
      const prev = map.get(key);
      if (prev) {
        prev.headcount += 1;
        prev.payslipsCount += line.payslipsCount;
        prev.netSalary += line.netSalary;
        prev.employeeDeductions += line.employeeDeductions;
        prev.grossSalary += line.grossSalary;
        prev.employerCharges += line.employerCharges;
        prev.totalEmployerCost += line.totalEmployerCost;
        if (line.source === 'Bulletins de paie') prev.sourceLabel = 'Bulletins + Fiches RH';
      } else {
        map.set(key, {
          key,
          label,
          shortLabel: truncateLabel(label, 18),
          headcount: 1,
          payslipsCount: line.payslipsCount,
          netSalary: line.netSalary,
          employeeDeductions: line.employeeDeductions,
          grossSalary: line.grossSalary,
          employerCharges: line.employerCharges,
          totalEmployerCost: line.totalEmployerCost,
          avgCostPerEmployee: line.totalEmployerCost,
          sharePct: 0,
          sourceLabel: line.source,
        });
      }
    });

    return Array.from(map.values())
      .map((row) => ({
        ...row,
        netSalary: Math.round(row.netSalary),
        employeeDeductions: Math.round(row.employeeDeductions),
        grossSalary: Math.round(row.grossSalary),
        employerCharges: Math.round(row.employerCharges),
        totalEmployerCost: Math.round(row.totalEmployerCost),
        avgCostPerEmployee: row.headcount > 0 ? Math.round(row.totalEmployerCost / row.headcount) : 0,
        sharePct:
          totalAll > 0 ? Number(((row.totalEmployerCost / totalAll) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.totalEmployerCost - a.totalEmployerCost);
  };

  const byDepartment = useMemo(() => aggregateBy((l) => l.department), [employeeCostLines]);
  const byProject = useMemo(() => aggregateBy((l) => l.projectName), [employeeCostLines]);

  const kpis = useMemo(() => {
    const totalEmployerCost = employeeCostLines.reduce((s, l) => s + l.totalEmployerCost, 0);
    const totalGross = employeeCostLines.reduce((s, l) => s + l.grossSalary, 0);
    const totalEmployerCharges = employeeCostLines.reduce((s, l) => s + l.employerCharges, 0);
    const totalNet = employeeCostLines.reduce((s, l) => s + l.netSalary, 0);
    const headcount = employeeCostLines.length;
    const avgCost = headcount > 0 ? Math.round(totalEmployerCost / headcount) : 0;
    const chargesRatioPct =
      totalGross > 0 ? Number(((totalEmployerCharges / totalGross) * 100).toFixed(1)) : 0;

    return {
      totalEmployerCost: Math.round(totalEmployerCost),
      totalGross: Math.round(totalGross),
      totalEmployerCharges: Math.round(totalEmployerCharges),
      totalNet: Math.round(totalNet),
      headcount,
      avgCost,
      chargesRatioPct,
    };
  }, [employeeCostLines]);

  const filteredTableRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (activeBreakdownTab === 'department') {
      return byDepartment.filter((r) => !q || r.label.toLowerCase().includes(q));
    }
    if (activeBreakdownTab === 'project') {
      return byProject.filter((r) => !q || r.label.toLowerCase().includes(q));
    }
    return [];
  }, [activeBreakdownTab, byDepartment, byProject, searchQuery]);

  const filteredEmployeeRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employeeCostLines
      .filter(
        (l) =>
          !q ||
          l.fullName.toLowerCase().includes(q) ||
          l.department.toLowerCase().includes(q) ||
          l.projectName.toLowerCase().includes(q) ||
          l.matricule.toLowerCase().includes(q)
      )
      .sort((a, b) => b.totalEmployerCost - a.totalEmployerCost);
  }, [employeeCostLines, searchQuery]);

  const handleExportCsv = () => {
    const isDept = activeBreakdownTab === 'department';
    const isProj = activeBreakdownTab === 'project';
    let csv = '';
    if (isDept || isProj) {
      const rows = isDept ? byDepartment : byProject;
      const head = [
        isDept ? 'Département' : 'Projet',
        'Effectif',
        'Bulletins',
        'Net Versé',
        'Salaire Brut',
        'Charges Patronales',
        'Coût Employeur Total',
        'Coût Moyen / Employé',
        'Part (%)',
      ];
      const body = rows.map((r) =>
        [
          `"${r.label.replace(/"/g, '""')}"`,
          r.headcount,
          r.payslipsCount,
          r.netSalary,
          r.grossSalary,
          r.employerCharges,
          r.totalEmployerCost,
          r.avgCostPerEmployee,
          `${r.sharePct}%`,
        ].join(';')
      );
      csv = [head.join(';'), ...body].join('\r\n');
    } else {
      const head = [
        'Matricule',
        'Collaborateur',
        'Département',
        'Projet',
        'Net',
        'Brut',
        'Charges Patronales',
        'Coût Employeur Total',
        'Source',
      ];
      const body = filteredEmployeeRows.map((r) =>
        [
          r.matricule,
          `"${r.fullName.replace(/"/g, '""')}"`,
          `"${r.department.replace(/"/g, '""')}"`,
          `"${r.projectName.replace(/"/g, '""')}"`,
          Math.round(r.netSalary),
          Math.round(r.grossSalary),
          Math.round(r.employerCharges),
          Math.round(r.totalEmployerCost),
          `"${r.source}"`,
        ].join(';')
      );
      csv = [head.join(';'), ...body].join('\r\n');
    }
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Synthese_RH_Couts_Salariaux_${activeBreakdownTab}_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast?.('Synthèse RH des coûts salariaux exportée au format CSV.');
  };

  return (
    <section
      data-testid="hr-payroll-cost-synthesis-module"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-6"
    >
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Synthèse RH — Répartition des Coûts Salariaux par Département &amp; par Projet
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Ventilation consolidée de la masse salariale (salaire net, cotisations salariales et charges patronales) issue des fiches employés et des bulletins de paie.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            aria-label="Filtrer par période de paie"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">Toutes les périodes ({payslips.length} bulletins)</option>
            {availablePeriods.map((p) => (
              <option key={p} value={p}>
                Période : {p}
              </option>
            ))}
          </select>

          <select
            value={costBasis}
            onChange={(e) => setCostBasis(e.target.value as CostBasisMode)}
            aria-label="Mode de calcul des coûts salariaux"
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="payslips_or_fallback">Bulletins réels + Fiches RH</option>
            <option value="strict_payslips">Bulletins de paie uniquement</option>
            <option value="employee_contracts">Projection mensuelle contrats</option>
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 4 KPI unboxed */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="pt-1 lg:pt-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">Coût employeur total</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(kpis.totalEmployerCost, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {kpis.headcount} collaborateur(s) · {byDepartment.length} dép. · {byProject.length} projets
          </div>
        </div>

        <div className="pt-1 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Masse salariale brute</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(kpis.totalGross, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
            Net versé : {formatCurrency(kpis.totalNet, currency)}
          </div>
        </div>

        <div className="pt-1 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Charges patronales</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-0.5">
            {formatCurrency(kpis.totalEmployerCharges, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
            Taux moyen : {kpis.chargesRatioPct.toFixed(1)}% du brut
          </div>
        </div>

        <div className="pt-1 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Coût moyen / collaborateur
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-0.5">
            {formatCurrency(kpis.avgCost, currency)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Brut + charges employeur incluses
          </div>
        </div>
      </div>

      {/* Double graphique Recharts : Département vs Projet */}
      {employeeCostLines.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucune donnée salariale disponible pour ces filtres. Ajoutez un employé ou générez un bulletin de paie.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Graphique 1 : Par Département */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Coûts salariaux par Département</span>
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  {byDepartment.length} département(s)
                </span>
              </div>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={byDepartment.slice(0, 8)}
                    margin={{ top: 8, right: 12, left: 0, bottom: 26 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#94A3B8"
                      strokeOpacity={0.22}
                    />
                    <XAxis
                      dataKey="shortLabel"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      interval={0}
                      angle={-15}
                      textAnchor="end"
                      height={48}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      width={62}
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
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as AggregatedCostRow;
                        return (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3 text-xs space-y-1 min-w-[220px]">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {row.label}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.headcount} employé(s) · {row.sharePct}% de la masse totale
                            </div>
                            <div className="pt-1 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums space-y-0.5">
                              <div className="flex justify-between gap-3">
                                <span className="font-sans text-slate-500">Net :</span>
                                <span>{formatCurrency(row.netSalary, currency)}</span>
                              </div>
                              <div className="flex justify-between gap-3">
                                <span className="font-sans text-slate-500">Retenues :</span>
                                <span>{formatCurrency(row.employeeDeductions, currency)}</span>
                              </div>
                              <div className="flex justify-between gap-3">
                                <span className="font-sans text-slate-500">Charges patr. :</span>
                                <span>{formatCurrency(row.employerCharges, currency)}</span>
                              </div>
                              <div className="flex justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800 font-bold">
                                <span className="font-sans text-slate-700 dark:text-slate-200">
                                  Coût Total :
                                </span>
                                <span>{formatCurrency(row.totalEmployerCost, currency)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="netSalary"
                      name="Salaire Net"
                      stackId="dept"
                      fill="#2563EB"
                      maxBarSize={32}
                    />
                    <Bar
                      dataKey="employeeDeductions"
                      name="Cotisations & Impôts"
                      stackId="dept"
                      fill="#94A3B8"
                      maxBarSize={32}
                    />
                    <Bar
                      dataKey="employerCharges"
                      name="Charges Patronales"
                      stackId="dept"
                      fill="#D97706"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Graphique 2 : Par Projet */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5">
                  <FolderKanban className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Coûts salariaux imputés par Projet</span>
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  {byProject.length} projet(s) / centres
                </span>
              </div>
              <div className="h-[270px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={byProject.slice(0, 8)}
                    layout="vertical"
                    margin={{ top: 8, right: 18, left: 10, bottom: 8 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke="#94A3B8"
                      strokeOpacity={0.22}
                    />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      tickFormatter={(v) =>
                        v >= 1_000_000
                          ? `${(v / 1_000_000).toFixed(1)}M`
                          : v >= 1_000
                          ? `${Math.round(v / 1_000)}k`
                          : String(v)
                      }
                    />
                    <YAxis
                      type="category"
                      dataKey="shortLabel"
                      width={130}
                      tick={{ fontSize: 11, fill: '#64748B' }}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const row = payload[0].payload as AggregatedCostRow;
                        return (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3 text-xs space-y-1 min-w-[220px]">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {row.label}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {row.headcount} collaborateur(s) · {row.sharePct}% du total
                            </div>
                            <div className="pt-1 border-t border-slate-100 dark:border-slate-800 font-mono tabular-nums space-y-0.5">
                              <div className="flex justify-between gap-3">
                                <span className="font-sans text-slate-500">Brut :</span>
                                <span>{formatCurrency(row.grossSalary, currency)}</span>
                              </div>
                              <div className="flex justify-between gap-3">
                                <span className="font-sans text-slate-500">Charges patr. :</span>
                                <span>{formatCurrency(row.employerCharges, currency)}</span>
                              </div>
                              <div className="flex justify-between gap-3 font-bold pt-1 border-t border-slate-100 dark:border-slate-800">
                                <span className="font-sans text-slate-700 dark:text-slate-200">
                                  Coût Total :
                                </span>
                                <span>{formatCurrency(row.totalEmployerCost, currency)}</span>
                              </div>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="grossSalary"
                      name="Salaire Brut"
                      stackId="proj"
                      fill="#059669"
                      maxBarSize={20}
                    />
                    <Bar
                      dataKey="employerCharges"
                      name="Charges Patronales"
                      stackId="proj"
                      fill="#F59E0B"
                      radius={[0, 4, 4, 0]}
                      maxBarSize={20}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Onglets de ventilation détaillée */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'department', label: `Par Département (${byDepartment.length})` },
                  { id: 'project', label: `Par Projet (${byProject.length})` },
                  { id: 'employees', label: `Détail Collaborateurs (${employeeCostLines.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveBreakdownTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    activeBreakdownTab === tab.id
                      ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrer département, projet, nom..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-[340px]">
            {activeBreakdownTab !== 'employees' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">
                      {activeBreakdownTab === 'department' ? 'Département' : 'Projet / Centre'}
                    </th>
                    <th className="py-2.5 px-3 text-right">Effectif</th>
                    <th className="py-2.5 px-3 text-right">Salaire Net</th>
                    <th className="py-2.5 px-3 text-right">Salaire Brut</th>
                    <th className="py-2.5 px-3 text-right">Charges Patr.</th>
                    <th className="py-2.5 px-3 text-right">Coût Employeur</th>
                    <th className="py-2.5 px-3 text-right">Coût Moyen</th>
                    <th className="py-2.5 px-3 text-right">Part (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {filteredTableRows.map((row) => (
                    <tr
                      key={row.key}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {row.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.sourceLabel} · {row.payslipsCount} bulletin(s)
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {row.headcount}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {formatCurrency(row.netSalary, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {formatCurrency(row.grossSalary, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-amber-600 dark:text-amber-400">
                        {formatCurrency(row.employerCharges, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white">
                        {formatCurrency(row.totalEmployerCost, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600 dark:text-slate-400">
                        {formatCurrency(row.avgCostPerEmployee, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-indigo-600 dark:text-indigo-400">
                        {row.sharePct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Collaborateur</th>
                    <th className="py-2.5 px-3">Département</th>
                    <th className="py-2.5 px-3">Projet Affecté</th>
                    <th className="py-2.5 px-3 text-right">Net</th>
                    <th className="py-2.5 px-3 text-right">Brut</th>
                    <th className="py-2.5 px-3 text-right">Charges Patr.</th>
                    <th className="py-2.5 px-3 text-right">Coût Total</th>
                    <th className="py-2.5 px-3 text-right">Base</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {filteredEmployeeRows.map((row) => (
                    <tr
                      key={row.employeeId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-3 font-sans">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {row.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.matricule} · {row.position} ({row.contractType})
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-sans text-slate-700 dark:text-slate-300">
                        {row.department}
                      </td>
                      <td className="py-2.5 px-3 font-sans text-slate-700 dark:text-slate-300">
                        {row.projectName}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {formatCurrency(row.netSalary, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-300">
                        {formatCurrency(row.grossSalary, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-amber-600 dark:text-amber-400">
                        {formatCurrency(row.employerCharges, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-900 dark:text-white">
                        {formatCurrency(row.totalEmployerCost, currency)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-sans text-[11px] text-slate-500">
                        {row.source}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </section>
  );
};
