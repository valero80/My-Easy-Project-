import React, { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Download } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import { exportConsolidatedPayrollChargesToCSV } from '../utils/exporters';
import type { EmployeeRecord, PayslipRecord } from './ErpModules';

export interface PayrollConsolidatedChargesExportBarProps {
  employees: EmployeeRecord[];
  payslips: PayslipRecord[];
  companyName: string;
  currency: Currency;
  defaultPeriod: string; // YYYY-MM
  employeeSocialPct?: number;
  employerSocialPct?: number;
  incomeTaxPct?: number;
  onRecordAuditTrace?: (
    module: 'PAIE',
    action: string,
    reference: string,
    details: string
  ) => void;
  onTriggerToast?: (msg: string) => void;
}

function getCurrentYm(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const PayrollConsolidatedChargesExportBar: React.FC<
  PayrollConsolidatedChargesExportBarProps
> = ({
  employees,
  payslips,
  companyName,
  currency,
  defaultPeriod,
  employeeSocialPct = 6.3,
  employerSocialPct = 16.45,
  incomeTaxPct = 8,
  onRecordAuditTrace,
  onTriggerToast,
}) => {
  const initialYm = (defaultPeriod || getCurrentYm()).slice(0, 7);
  const [startPeriod, setStartPeriod] = useState<string>(initialYm);
  const [endPeriod, setEndPeriod] = useState<string>(initialYm);
  const [includeActiveWithoutSlip, setIncludeActiveWithoutSlip] = useState<boolean>(true);
  const [hasCustomRange, setHasCustomRange] = useState<boolean>(false);

  useEffect(() => {
    if (!hasCustomRange && defaultPeriod) {
      const ym = defaultPeriod.slice(0, 7);
      setStartPeriod(ym);
      setEndPeriod(ym);
    }
  }, [defaultPeriod, hasCustomRange]);

  const applyPreset = (preset: 'selected_month' | 'quarter' | 'year' | 'all') => {
    const anchorYm = (defaultPeriod || getCurrentYm()).slice(0, 7);
    const [yStr, mStr] = anchorYm.split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const month = Number(mStr) || new Date().getMonth() + 1;

    if (preset === 'selected_month') {
      setStartPeriod(anchorYm);
      setEndPeriod(anchorYm);
      setHasCustomRange(false);
    } else if (preset === 'quarter') {
      const qStartMonth = Math.floor((month - 1) / 3) * 3 + 1;
      const qEndMonth = qStartMonth + 2;
      setStartPeriod(`${year}-${String(qStartMonth).padStart(2, '0')}`);
      setEndPeriod(`${year}-${String(qEndMonth).padStart(2, '0')}`);
      setHasCustomRange(true);
    } else if (preset === 'year') {
      setStartPeriod(`${year}-01`);
      setEndPeriod(`${year}-12`);
      setHasCustomRange(true);
    } else {
      setStartPeriod('');
      setEndPeriod('');
      setHasCustomRange(true);
    }
  };

  const previewSummary = useMemo(() => {
    const matchedSlips = (payslips || []).filter((slip) => {
      const pYm = (slip.period || '').slice(0, 7);
      if (!pYm) return false;
      if (startPeriod && pYm < startPeriod) return false;
      if (endPeriod && pYm > endPeriod) return false;
      return true;
    });

    const coveredEmpIds = new Set<string>();
    let totalGross = 0;
    let totalEmployeeCharges = 0;
    let totalEmployerCharges = 0;

    for (const slip of matchedSlips) {
      const empKey = slip.employeeId || slip.employeeMatricule || slip.employeeName;
      coveredEmpIds.add(empKey);
      const gross = Math.max(0, Number(slip.grossSalary) || 0);
      const empChg =
        slip.totalDeductions !== undefined
          ? Math.max(0, Number(slip.totalDeductions) || 0)
          : Math.round(gross * ((employeeSocialPct + incomeTaxPct) / 100));
      const emprChg =
        slip.employerCharges !== undefined
          ? Math.max(0, Number(slip.employerCharges) || 0)
          : Math.round(gross * (employerSocialPct / 100));
      totalGross += gross;
      totalEmployeeCharges += empChg;
      totalEmployerCharges += emprChg;
    }

    if (includeActiveWithoutSlip) {
      for (const emp of employees || []) {
        if (emp.status === 'terminated') continue;
        if (coveredEmpIds.has(emp.id) || coveredEmpIds.has(emp.matricule)) continue;
        coveredEmpIds.add(emp.id);
        const gross = Math.max(0, (Number(emp.baseSalary) || 0) + (Number(emp.transportAllowance) || 0));
        const isCdi = emp.contractType === 'CDI';
        const empChg = Math.round(
          gross * (((isCdi ? employeeSocialPct : 0) + (isCdi ? incomeTaxPct : 5)) / 100)
        );
        const emprChg = isCdi ? Math.round(gross * (employerSocialPct / 100)) : 0;
        totalGross += gross;
        totalEmployeeCharges += empChg;
        totalEmployerCharges += emprChg;
      }
    }

    return {
      employeeCount: coveredEmpIds.size,
      payslipCount: matchedSlips.length,
      totalGross: Math.round(totalGross),
      totalEmployeeCharges: Math.round(totalEmployeeCharges),
      totalEmployerCharges: Math.round(totalEmployerCharges),
      totalEmployerCost: Math.round(totalGross + totalEmployerCharges),
    };
  }, [
    payslips,
    employees,
    startPeriod,
    endPeriod,
    includeActiveWithoutSlip,
    employeeSocialPct,
    employerSocialPct,
    incomeTaxPct,
  ]);

  const handleExportCsv = () => {
    const res = exportConsolidatedPayrollChargesToCSV(
      employees,
      payslips,
      companyName,
      currency,
      {
        startPeriod,
        endPeriod,
        includeActiveEmployeesWithoutPayslip: includeActiveWithoutSlip,
        defaultEmployeeSocialPct: employeeSocialPct,
        defaultEmployerSocialPct: employerSocialPct,
        defaultIncomeTaxPct: incomeTaxPct,
      }
    );

    const periodDesc =
      startPeriod && endPeriod && startPeriod !== endPeriod
        ? `${startPeriod} au ${endPeriod}`
        : startPeriod || endPeriod || 'Toutes périodes';

    onRecordAuditTrace?.(
      'PAIE',
      'EXPORT_CSV_CHARGES_PATRONALES_SALARIALES',
      periodDesc,
      `Export CSV consolidé des charges patronales (${formatCurrency(res.totalEmployerCharges, currency)}) et salariales (${formatCurrency(res.totalEmployeeCharges, currency)}) pour ${res.employeeCount} employé(s) (${res.payslipCount} bulletin(s)).`
    );
    onTriggerToast?.(
      `CSV consolidé des charges patronales et salariales téléchargé (${res.employeeCount} employé(s) · ${res.filename}).`
    );
  };

  return (
    <section
      data-testid="payroll-consolidated-charges-csv-panel"
      aria-label="Export CSV consolidé des charges patronales et salariales"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-slate-200/80 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Export CSV Consolidé — Charges Patronales &amp; Salariales par Employé</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
            <span>Déclarations sociales, fiscales &amp; révision comptable</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {previewSummary.employeeCount} employé(s) · {previewSummary.payslipCount} bulletin(s)
            </span>
          </p>
        </div>

        <button
          type="button"
          data-testid="payroll-export-consolidated-charges-csv-btn"
          onClick={handleExportCsv}
          disabled={previewSummary.employeeCount === 0}
          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Exporter CSV Charges Patronales &amp; Salariales</span>
        </button>
      </div>

      {/* Contrôles de sélection de période */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <label htmlFor="payroll-charges-start-period" className="text-slate-500 dark:text-slate-400 font-medium">
              Du mois
            </label>
            <input
              id="payroll-charges-start-period"
              type="month"
              value={startPeriod}
              onChange={(e) => {
                setStartPeriod(e.target.value);
                setHasCustomRange(true);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="payroll-charges-end-period" className="text-slate-500 dark:text-slate-400 font-medium">
              Au mois
            </label>
            <input
              id="payroll-charges-end-period"
              type="month"
              value={endPeriod}
              min={startPeriod || undefined}
              onChange={(e) => {
                setEndPeriod(e.target.value);
                setHasCustomRange(true);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white"
            />
          </div>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            {[
              { id: 'selected_month' as const, label: 'Mois courant' },
              { id: 'quarter' as const, label: 'Trimestre' },
              { id: 'year' as const, label: 'Année' },
              { id: 'all' as const, label: 'Toutes périodes' },
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className="px-2.5 py-1 rounded-md text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeActiveWithoutSlip}
            onChange={(e) => setIncludeActiveWithoutSlip(e.target.checked)}
            className="rounded border-slate-300 dark:border-slate-700 text-emerald-600"
          />
          <span>Inclure employés actifs sans bulletin (estimation normée)</span>
        </label>
      </div>

      {/* Bandeau synthétique tabulaire */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-slate-800 pt-2 border-t border-slate-100 dark:border-slate-800/80">
        <div className="py-2 lg:py-0 lg:pr-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Brut consolidé</div>
          <div className="mt-0.5 text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(previewSummary.totalGross, currency)}
          </div>
        </div>
        <div className="py-2 lg:py-0 lg:px-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Charges salariales</div>
          <div className="mt-0.5 text-sm sm:text-base font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatCurrency(previewSummary.totalEmployeeCharges, currency)}
          </div>
        </div>
        <div className="py-2 lg:py-0 lg:px-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Charges patronales</div>
          <div className="mt-0.5 text-sm sm:text-base font-bold font-mono tabular-nums text-blue-600 dark:text-sky-400">
            {formatCurrency(previewSummary.totalEmployerCharges, currency)}
          </div>
        </div>
        <div className="py-2 lg:py-0 lg:pl-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Coût total employeur</div>
          <div className="mt-0.5 text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(previewSummary.totalEmployerCost, currency)}
          </div>
        </div>
      </div>
    </section>
  );
};
