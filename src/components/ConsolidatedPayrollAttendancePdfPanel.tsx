import React, { useMemo, useState } from 'react';
import { CalendarRange, FileDown, Fingerprint, QrCode } from 'lucide-react';
import {
  ConsolidatedEmployeeSummaryRow,
  DocumentCustomizationConfig,
  exportConsolidatedPayrollAndAttendanceToPDF,
  ExportableProject,
} from '../utils/exporters';
import { Currency, formatCurrency } from '../utils/i18n';
import type {
  BiometricAttendanceRecord,
  EmployeeRecord,
  PayslipRecord,
} from './ErpModules';

export interface ConsolidatedPayrollAttendancePdfPanelProps {
  companyName: string;
  companyLogo?: string;
  currency: Currency;
  signatoryName?: string;
  docCustomization?: DocumentCustomizationConfig;
  employees: EmployeeRecord[];
  payslips: PayslipRecord[];
  attendanceRecords: BiometricAttendanceRecord[];
  projects: ExportableProject[];
  onTriggerToast?: (msg: string) => void;
}

function toIsoYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeRecordDate(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const ym = trimmed.match(/^(\d{4})-(\d{2})$/);
  if (ym) return `${ym[1]}-${ym[2]}-15`;
  const fr = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (fr) return `${fr[3]}-${fr[2]}-${fr[1]}`;
  return '';
}

export const ConsolidatedPayrollAttendancePdfPanel: React.FC<
  ConsolidatedPayrollAttendancePdfPanelProps
> = ({
  companyName,
  companyLogo,
  currency,
  signatoryName,
  docCustomization,
  employees,
  payslips,
  attendanceRecords,
  projects,
  onTriggerToast,
}) => {
  const now = useMemo(() => new Date(), []);
  const [startDate, setStartDate] = useState<string>(() =>
    toIsoYmd(new Date(now.getFullYear(), now.getMonth(), 1))
  );
  const [endDate, setEndDate] = useState<string>(() => toIsoYmd(now));
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [includeCrossSummary, setIncludeCrossSummary] = useState<boolean>(true);
  const [includePayslipsDetail, setIncludePayslipsDetail] = useState<boolean>(true);
  const [includeAttendanceJournal, setIncludeAttendanceJournal] = useState<boolean>(true);

  const departments = useMemo(() => {
    const s = new Set<string>();
    employees.forEach((e) => {
      if (e.department) s.add(e.department);
    });
    payslips.forEach((p) => {
      if (p.employeeDepartment) s.add(p.employeeDepartment);
    });
    return Array.from(s).sort();
  }, [employees, payslips]);

  const projectNames = useMemo(() => {
    const s = new Set<string>();
    projects.forEach((p) => {
      if (p.name) s.add(p.name);
    });
    attendanceRecords.forEach((a) => {
      if (a.projectName) s.add(a.projectName);
    });
    return Array.from(s).sort();
  }, [projects, attendanceRecords]);

  const applyPreset = (preset: 'this_month' | 'prev_month' | 'quarter' | 'year') => {
    const today = new Date();
    if (preset === 'this_month') {
      setStartDate(toIsoYmd(new Date(today.getFullYear(), today.getMonth(), 1)));
      setEndDate(toIsoYmd(today));
    } else if (preset === 'prev_month') {
      setStartDate(toIsoYmd(new Date(today.getFullYear(), today.getMonth() - 1, 1)));
      setEndDate(toIsoYmd(new Date(today.getFullYear(), today.getMonth(), 0)));
    } else if (preset === 'quarter') {
      setStartDate(toIsoYmd(new Date(today.getFullYear(), today.getMonth() - 2, 1)));
      setEndDate(toIsoYmd(today));
    } else {
      setStartDate(`${today.getFullYear()}-01-01`);
      setEndDate(toIsoYmd(today));
    }
  };

  const { matchedPayslips, matchedAttendance, crossSummaryRows } = useMemo(() => {
    const empByMatricule = new Map<string, EmployeeRecord>();
    const empById = new Map<string, EmployeeRecord>();
    employees.forEach((e) => {
      empById.set(e.id, e);
      if (e.matricule) empByMatricule.set(e.matricule.trim().toLowerCase(), e);
    });

    const inRange = (isoDate: string): boolean => {
      if (!isoDate) return true;
      if (startDate && isoDate < startDate) return false;
      if (endDate && isoDate > endDate) return false;
      return true;
    };

    const mPayslips = payslips.filter((ps) => {
      const refDate = normalizeRecordDate(
        ps.paymentDate || ps.paidDate || ps.periodMonth || ps.period
      );
      if (!inRange(refDate)) return false;
      const emp =
        empById.get(ps.employeeId) ||
        empByMatricule.get((ps.employeeMatricule || '').trim().toLowerCase());
      const dept = ps.employeeDepartment || emp?.department || '';
      const proj = ps.projectName || emp?.assignedProjectName || '';
      if (departmentFilter !== 'all' && dept !== departmentFilter) return false;
      if (projectFilter !== 'all' && proj !== projectFilter) return false;
      return true;
    });

    const mAttendance = attendanceRecords.filter((att) => {
      const refDate = normalizeRecordDate(att.date);
      if (!inRange(refDate)) return false;
      const emp = empByMatricule.get((att.employeeMatricule || '').trim().toLowerCase());
      const dept = emp?.department || '';
      const proj = att.projectName || emp?.assignedProjectName || '';
      if (departmentFilter !== 'all' && dept !== departmentFilter) return false;
      if (projectFilter !== 'all' && proj !== projectFilter) return false;
      return true;
    });

    // Fusion par collaborateur
    const map = new Map<
      string,
      ConsolidatedEmployeeSummaryRow & { _confSum: number; _confCount: number; _methods: Set<string> }
    >();

    const ensureEntry = (
      matricule: string,
      name: string,
      dept: string,
      proj: string
    ) => {
      const key = (matricule || name).trim().toLowerCase();
      let row = map.get(key);
      if (!row) {
        row = {
          employeeMatricule: matricule || '—',
          employeeName: name || 'Collaborateur',
          department: dept || 'Direction & Opérations',
          projectName: proj || 'Siège / Transversal',
          payslipsCount: 0,
          grossTotal: 0,
          deductionsTotal: 0,
          employerChargesTotal: 0,
          netTotal: 0,
          attendanceDays: 0,
          netHoursTotal: 0,
          overtimeHoursTotal: 0,
          lateCount: 0,
          avgConfidencePct: 0,
          methodsLabel: '—',
          _confSum: 0,
          _confCount: 0,
          _methods: new Set<string>(),
        };
        map.set(key, row);
      }
      return row;
    };

    mPayslips.forEach((ps) => {
      const emp =
        empById.get(ps.employeeId) ||
        empByMatricule.get((ps.employeeMatricule || '').trim().toLowerCase());
      const row = ensureEntry(
        ps.employeeMatricule || emp?.matricule || '—',
        ps.employeeName || emp?.fullName || 'Collaborateur',
        ps.employeeDepartment || emp?.department || 'Direction & Opérations',
        ps.projectName || emp?.assignedProjectName || 'Siège / Transversal'
      );
      row.payslipsCount += 1;
      row.grossTotal += Number(ps.grossSalary) || 0;
      row.deductionsTotal +=
        Number(ps.totalDeductions) ||
        (Number(ps.socialContribution) || 0) + (Number(ps.incomeTax) || 0);
      row.employerChargesTotal += Number(ps.employerCharges) || 0;
      row.netTotal += Number(ps.netSalary) || 0;
    });

    mAttendance.forEach((att) => {
      const emp = empByMatricule.get((att.employeeMatricule || '').trim().toLowerCase());
      const row = ensureEntry(
        att.employeeMatricule || emp?.matricule || '—',
        att.employeeName || emp?.fullName || 'Collaborateur',
        emp?.department || 'Direction & Opérations',
        att.projectName || emp?.assignedProjectName || 'Siège / Transversal'
      );
      row.attendanceDays += 1;
      row.netHoursTotal += Number(att.netWorkedHours) || 0;
      row.overtimeHoursTotal += Number(att.overtimeHours) || 0;
      if (att.status === 'late') row.lateCount += 1;
      if (Number(att.confidenceScore) > 0) {
        row._confSum += Number(att.confidenceScore);
        row._confCount += 1;
      }
      row._methods.add(
        att.validationMethod === 'qr_code'
          ? 'QR'
          : att.validationMethod === 'face'
          ? 'Visage'
          : 'Empreinte'
      );
    });

    const summary: ConsolidatedEmployeeSummaryRow[] = Array.from(map.values())
      .map((r) => ({
        employeeMatricule: r.employeeMatricule,
        employeeName: r.employeeName,
        department: r.department,
        projectName: r.projectName,
        payslipsCount: r.payslipsCount,
        grossTotal: Math.round(r.grossTotal),
        deductionsTotal: Math.round(r.deductionsTotal),
        employerChargesTotal: Math.round(r.employerChargesTotal),
        netTotal: Math.round(r.netTotal),
        attendanceDays: r.attendanceDays,
        netHoursTotal: Number(r.netHoursTotal.toFixed(2)),
        overtimeHoursTotal: Number(r.overtimeHoursTotal.toFixed(2)),
        lateCount: r.lateCount,
        avgConfidencePct: r._confCount > 0 ? Math.round(r._confSum / r._confCount) : 0,
        methodsLabel: r._methods.size > 0 ? Array.from(r._methods).join(' / ') : '—',
      }))
      .sort((a, b) => b.netTotal - a.netTotal || b.attendanceDays - a.attendanceDays);

    return {
      matchedPayslips: mPayslips,
      matchedAttendance: mAttendance,
      crossSummaryRows: summary,
    };
  }, [employees, payslips, attendanceRecords, startDate, endDate, departmentFilter, projectFilter]);

  const totalNet = matchedPayslips.reduce((s, p) => s + (Number(p.netSalary) || 0), 0);
  const totalHours = matchedAttendance.reduce((s, a) => s + (Number(a.netWorkedHours) || 0), 0);
  const qrCount = matchedAttendance.filter((a) => a.validationMethod === 'qr_code').length;
  const bioCount = matchedAttendance.length - qrCount;

  const handleExportPdf = () => {
    if (!includeCrossSummary && !includePayslipsDetail && !includeAttendanceJournal) {
      onTriggerToast?.('Sélectionnez au moins une section à inclure dans le PDF.');
      return;
    }
    const fileName = exportConsolidatedPayrollAndAttendanceToPDF(
      matchedPayslips,
      matchedAttendance,
      crossSummaryRows,
      {
        companyName,
        companyLogo,
        currency,
        periodStartDate: startDate,
        periodEndDate: endDate,
        departmentFilter,
        projectFilter,
        includeCrossSummary,
        includePayslipsDetail,
        includeAttendanceJournal,
        signatoryName,
        customization: docCustomization,
      }
    );
    onTriggerToast?.(
      `Dossier PDF consolidé Paie & Présence généré (${fileName}) — ${matchedPayslips.length} bulletin(s), ${matchedAttendance.length} pointage(s).`
    );
  };

  return (
    <section
      data-testid="consolidated-payroll-attendance-pdf-panel"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CalendarRange className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Export PDF Consolidé — Fiches de Paie &amp; Présences (Biométrie / QR Code)
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Générez en un seul document officiel A4 paysage la synthèse croisée par collaborateur, les bulletins de paie et le journal certifié des pointages biométriques et QR sur la période choisie.
          </p>
        </div>

        <button
          type="button"
          data-testid="export-consolidated-payroll-attendance-pdf-btn"
          onClick={handleExportPdf}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <FileDown className="w-4 h-4 shrink-0" />
          <span>Exporter le dossier consolidé PDF</span>
        </button>
      </div>

      {/* Sélecteur de période & filtres */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs">
        <div className="md:col-span-4 space-y-1.5">
          <span className="block font-semibold text-slate-700 dark:text-slate-300">
            Raccourcis de période
          </span>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'this_month', label: 'Mois en cours' },
                { id: 'prev_month', label: 'Mois dernier' },
                { id: 'quarter', label: 'Trimestre' },
                { id: 'year', label: 'Année' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">Du</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
          />
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">Au</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
          />
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">
            Département
          </label>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
          >
            <option value="all">Tous</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2 space-y-1">
          <label className="block font-semibold text-slate-700 dark:text-slate-300">Projet</label>
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
          >
            <option value="all">Tous</option>
            {projectNames.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Sections incluses & aperçu chiffré */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pt-1">
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeCrossSummary}
              onChange={(e) => setIncludeCrossSummary(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Synthèse croisée collaborateurs ({crossSummaryRows.length})</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includePayslipsDetail}
              onChange={(e) => setIncludePayslipsDetail(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Fiches de paie ({matchedPayslips.length})</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeAttendanceJournal}
              onChange={(e) => setIncludeAttendanceJournal(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Journal Biométrie / QR ({matchedAttendance.length})</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <span>
            Net période : <strong className="text-slate-900 dark:text-white">{formatCurrency(totalNet, currency)}</strong>
          </span>
          <span className="inline-flex items-center gap-1">
            <Fingerprint className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {bioCount} bio
          </span>
          <span className="inline-flex items-center gap-1">
            <QrCode className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            {qrCount} QR
          </span>
          <span>
            Heures : <strong className="text-slate-900 dark:text-white">{totalHours.toFixed(1)} h</strong>
          </span>
        </div>
      </div>
    </section>
  );
};
