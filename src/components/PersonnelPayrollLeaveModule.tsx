import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  FileDown,
  FileSpreadsheet,
  Play,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import { exportPayslipToPDF } from '../utils/exporters';
import type {
  BiometricAttendanceRecord,
  EmployeeRecord,
  PayslipRecord,
} from './ErpModules';
import { HR_EVENT_SUBTYPES } from './ErpModules';

export interface CountryPayrollNormSummary {
  label: string;
  employeeSocialPct: number;
  employerSocialPct: number;
  incomeTaxPct: number;
}

export interface PersonnelPayrollLeaveModuleProps {
  employees: EmployeeRecord[];
  setEmployees: React.Dispatch<React.SetStateAction<EmployeeRecord[]>>;
  payslips: PayslipRecord[];
  setPayslips: React.Dispatch<React.SetStateAction<PayslipRecord[]>>;
  attendanceRecords: BiometricAttendanceRecord[];
  currency: Currency;
  companyName: string;
  companyLogo?: string;
  currentUserName: string;
  countryNorm: CountryPayrollNormSummary;
  payrollPeriod: string;
  setPayrollPeriod: (period: string) => void;
  onRecordAuditTrace: (
    module: 'RH_EMPLOYE' | 'PAIE',
    action: string,
    reference: string,
    details: string
  ) => void;
  onTriggerToast: (msg: string) => void;
  onOpenSinglePayslipModal: (employeeId?: string) => void;
}

const STATUTORY_ANNUAL_LEAVE_DAYS = 24;

function computeInclusiveDays(startDate: string, endDate?: string): number {
  if (!startDate) return 1;
  const start = new Date(`${startDate}T00:00:00`);
  const end = endDate ? new Date(`${endDate}T00:00:00`) : start;
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  const diffMs = end.getTime() - start.getTime();
  const days = Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, days);
}

function overlapDaysInPeriod(
  startDate: string,
  endDate: string | undefined,
  periodYm: string
): number {
  if (!startDate || !periodYm || periodYm.length < 7) return 0;
  const [yStr, mStr] = periodYm.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return 0;
  const periodStart = new Date(Date.UTC(y, m - 1, 1));
  const periodEnd = new Date(Date.UTC(y, m, 0));
  const s = new Date(`${startDate}T00:00:00Z`);
  const e = new Date(`${(endDate || startDate)}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 0;
  const effectiveStart = s > periodStart ? s : periodStart;
  const effectiveEnd = e < periodEnd ? e : periodEnd;
  if (effectiveEnd < effectiveStart) return 0;
  return Math.floor((effectiveEnd.getTime() - effectiveStart.getTime()) / (1000 * 60 * 60 * 24)) + 1;
}

export const PersonnelPayrollLeaveModule: React.FC<PersonnelPayrollLeaveModuleProps> = ({
  employees,
  setEmployees,
  payslips,
  setPayslips,
  attendanceRecords,
  currency,
  companyName,
  companyLogo,
  currentUserName,
  countryNorm,
  payrollPeriod,
  setPayrollPeriod,
  onRecordAuditTrace,
  onTriggerToast,
  onOpenSinglePayslipModal,
}) => {
  const [activeAutomationTab, setActiveAutomationTab] = useState<'payroll' | 'leaves'>('payroll');
  const [searchQuery, setSearchQuery] = useState('');
  const [contractFilter, setContractFilter] = useState<'all' | 'CDI' | 'CDD' | 'Temporaire / Journalier'>('all');

  // Formulaire de demande / validation automatique de congé
  const [showLeaveForm, setShowLeaveForm] = useState(false);
  const [leaveEmployeeId, setLeaveEmployeeId] = useState<string>('');
  const [leaveSubType, setLeaveSubType] = useState<string>(HR_EVENT_SUBTYPES.leave[0]);
  const [leaveStartDate, setLeaveStartDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [leaveEndDate, setLeaveEndDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [leaveAllowance, setLeaveAllowance] = useState<string>('0');
  const [leaveNotes, setLeaveNotes] = useState<string>('');

  // Calcul automatisé des soldes de congés & impact paie par employé actif
  const employeeAutomationRows = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);

    return employees
      .filter((emp) => emp.status !== 'terminated')
      .map((emp) => {
        const leaveEvents = (emp.hrEvents || []).filter((ev) => ev.eventCategory === 'leave');
        let paidLeaveDaysUsed = 0;
        let unpaidLeaveDaysInPeriod = 0;
        let leaveAllowanceInPeriod = 0;
        let activeLeaveEvent: typeof leaveEvents[number] | null = null;

        leaveEvents.forEach((ev) => {
          const evStart = ev.startDate || ev.date;
          const evEnd = ev.endDate || evStart;
          const totalDays = computeInclusiveDays(evStart, evEnd);
          const isUnpaid = ev.subType.toLowerCase().includes('sans solde');

          if (!isUnpaid) {
            paidLeaveDaysUsed += totalDays;
          } else {
            unpaidLeaveDaysInPeriod += overlapDaysInPeriod(evStart, evEnd, payrollPeriod);
          }

          if (ev.financialImpactOrAllowance && evStart.startsWith(payrollPeriod)) {
            leaveAllowanceInPeriod += Number(ev.financialImpactOrAllowance) || 0;
          }

          if (evStart <= todayStr && evEnd >= todayStr) {
            activeLeaveEvent = ev;
          }
        });

        // Pointages enregistrés sur la période sélectionnée
        const periodAttendance = attendanceRecords.filter(
          (att) =>
            (att.employeeMatricule === emp.matricule ||
              att.employeeName.trim().toLowerCase() === emp.fullName.trim().toLowerCase()) &&
            att.date.startsWith(payrollPeriod)
        );
        const presentDaysRecorded = new Set(periodAttendance.map((a) => a.date)).size;

        const standardPeriodDays =
          emp.contractType === 'CDI'
            ? 22
            : emp.remunerationBasis === 'daily_rate'
            ? 22
            : emp.remunerationBasis === 'task_rate'
            ? 4
            : 1;

        const workedUnitsForPayroll =
          presentDaysRecorded > 0 && emp.remunerationBasis === 'daily_rate'
            ? presentDaysRecorded
            : Math.max(0, standardPeriodDays - unpaidLeaveDaysInPeriod);

        const baseGrossUnit =
          emp.contractType === 'CDI'
            ? emp.baseSalary
            : emp.remunerationBasis === 'daily_rate' || emp.remunerationBasis === 'task_rate'
            ? Math.round(emp.baseSalary * workedUnitsForPayroll * 100) / 100
            : emp.baseSalary;

        const dailyEquivalent = emp.contractType === 'CDI' ? emp.baseSalary / 22 : emp.baseSalary;
        const unpaidDeduction =
          emp.contractType === 'CDI' && unpaidLeaveDaysInPeriod > 0
            ? Math.round(dailyEquivalent * unpaidLeaveDaysInPeriod * 100) / 100
            : 0;

        const grossSalary = Math.max(
          0,
          Math.round(
            (baseGrossUnit - unpaidDeduction + (emp.transportAllowance || 0) + leaveAllowanceInPeriod) *
              100
          ) / 100
        );

        const socialRate = emp.contractType === 'CDI' ? countryNorm.employeeSocialPct : 0;
        const taxRate = emp.contractType === 'CDI' ? countryNorm.incomeTaxPct : 5;
        const socialContribution = Math.round(grossSalary * (socialRate / 100) * 100) / 100;
        const incomeTax = Math.round(grossSalary * (taxRate / 100) * 100) / 100;
        const totalDeductions = Math.round((socialContribution + incomeTax) * 100) / 100;
        const employerCharges =
          emp.contractType === 'CDI'
            ? Math.round(grossSalary * (countryNorm.employerSocialPct / 100) * 100) / 100
            : 0;
        const netSalary = Math.max(0, Math.round((grossSalary - totalDeductions) * 100) / 100);

        const existingSlip = payslips.find(
          (p) => p.employeeId === emp.id && p.period === payrollPeriod
        );

        const eligibleForStatutoryLeave = emp.contractType !== 'Temporaire / Journalier';
        const annualQuota = eligibleForStatutoryLeave ? STATUTORY_ANNUAL_LEAVE_DAYS : 0;
        const remainingLeaveDays = Math.max(0, annualQuota - paidLeaveDaysUsed);

        return {
          emp,
          leaveEvents,
          activeLeaveEvent,
          paidLeaveDaysUsed,
          unpaidLeaveDaysInPeriod,
          unpaidDeduction,
          leaveAllowanceInPeriod,
          eligibleForStatutoryLeave,
          annualQuota,
          remainingLeaveDays,
          presentDaysRecorded,
          workedUnitsForPayroll,
          grossSalary,
          socialContribution,
          incomeTax,
          totalDeductions,
          employerCharges,
          netSalary,
          existingSlip,
        };
      });
  }, [employees, attendanceRecords, payslips, payrollPeriod, countryNorm]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employeeAutomationRows.filter((row) => {
      if (contractFilter !== 'all' && row.emp.contractType !== contractFilter) return false;
      if (!q) return true;
      return (
        row.emp.fullName.toLowerCase().includes(q) ||
        row.emp.matricule.toLowerCase().includes(q) ||
        row.emp.position.toLowerCase().includes(q) ||
        row.emp.department.toLowerCase().includes(q)
      );
    });
  }, [employeeAutomationRows, searchQuery, contractFilter]);

  const summaryMetrics = useMemo(() => {
    const readyToGenerate = employeeAutomationRows.filter((r) => !r.existingSlip).length;
    const generatedCount = employeeAutomationRows.filter((r) => Boolean(r.existingSlip)).length;
    const totalEstimatedNet = employeeAutomationRows.reduce((s, r) => s + r.netSalary, 0);
    const totalEstimatedEmployerCost = employeeAutomationRows.reduce(
      (s, r) => s + r.grossSalary + r.employerCharges,
      0
    );
    const currentlyOnLeaveCount = employeeAutomationRows.filter(
      (r) => r.emp.status === 'on_leave' || Boolean(r.activeLeaveEvent)
    ).length;
    const totalRemainingLeaveDays = employeeAutomationRows.reduce(
      (s, r) => s + r.remainingLeaveDays,
      0
    );

    return {
      readyToGenerate,
      generatedCount,
      totalEstimatedNet,
      totalEstimatedEmployerCost,
      currentlyOnLeaveCount,
      totalRemainingLeaveDays,
    };
  }, [employeeAutomationRows]);

  const generatePayslipsForRows = (rows: typeof employeeAutomationRows) => {
    const pending = rows.filter((r) => !r.existingSlip);
    if (pending.length === 0) {
      onTriggerToast(
        `Tous les bulletins automatisés de la période ${payrollPeriod} sont déjà générés.`
      );
      return;
    }

    const periodClean = payrollPeriod.replace('-', '');
    const created: PayslipRecord[] = pending.map((r, idx) => {
      const slipNumber = `PAIE-${periodClean}-${String(payslips.length + idx + 1).padStart(3, '0')}`;
      return {
        id: `pay_auto_${Date.now()}_${idx}`,
        payslipNumber: slipNumber,
        period: payrollPeriod,
        periodicityLabel: r.emp.paymentPeriodicity,
        employeeId: r.emp.id,
        employeeMatricule: r.emp.matricule,
        employeeName: r.emp.fullName,
        employeeCategory: r.emp.workerCategory,
        employeePosition: r.emp.position,
        employeeDepartment: r.emp.department,
        contractType: r.emp.contractType,
        remunerationModeLabel:
          r.emp.contractType === 'CDI'
            ? `${countryNorm.label}${r.unpaidLeaveDaysInPeriod > 0 ? ` (-${r.unpaidLeaveDaysInPeriod}j sans solde)` : ''}`
            : `Auto Taux / Forfait (${r.workedUnitsForPayroll} u.)`,
        workedDays: r.workedUnitsForPayroll,
        baseSalary: Math.max(0, r.grossSalary - (r.emp.transportAllowance || 0) - r.leaveAllowanceInPeriod),
        overtimeHours: 0,
        overtimePay: 0,
        transportAllowance: r.emp.transportAllowance || 0,
        performanceBonus: r.leaveAllowanceInPeriod,
        grossSalary: r.grossSalary,
        socialContribution: r.socialContribution,
        incomeTax: r.incomeTax,
        salaryAdvance: r.unpaidDeduction,
        totalDeductions: r.totalDeductions,
        employerCharges: r.employerCharges,
        netSalary: r.netSalary,
        paymentMethod: r.emp.paymentMethod,
        status: 'validated',
        projectName: r.emp.assignedProjectName,
        countryNormsLabel: countryNorm.label,
      };
    });

    setPayslips((prev) => [...created, ...prev]);
    onRecordAuditTrace(
      'PAIE',
      'AUTOMATISATION_PAIE_CONGES',
      payrollPeriod,
      `${created.length} bulletin(s) généré(s) automatiquement (synchronisation congés & pointages) pour ${payrollPeriod}.`
    );
    onTriggerToast(
      `${created.length} bulletin(s) généré(s) et synchronisé(s) avec la comptabilité pour ${payrollPeriod}.`
    );
  };

  const handleSubmitAutomatedLeave = (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = employees.find((emp) => emp.id === leaveEmployeeId);
    if (!targetEmp) {
      onTriggerToast('Veuillez sélectionner un employé.');
      return;
    }
    if (targetEmp.contractType === 'Temporaire / Journalier') {
      onTriggerToast(
        'Règle RH : Les congés statutaires concernent les contrats CDI et CDD. Utilisez les missions ou permissions pour les journaliers.'
      );
      return;
    }

    const daysCount = computeInclusiveDays(leaveStartDate, leaveEndDate);
    const refCode = `CNG-${Date.now().toString().slice(-6)}`;
    const todayStr = new Date().toISOString().slice(0, 10);
    const allowanceNum = Math.max(0, Number(leaveAllowance) || 0);
    const isCurrentlyActive = leaveStartDate <= todayStr && (leaveEndDate || leaveStartDate) >= todayStr;

    const newLeaveAct = {
      id: `hrev_leave_${Date.now()}`,
      reference: refCode,
      eventCategory: 'leave' as const,
      subType: leaveSubType,
      title: `${leaveSubType} (${daysCount} jour(s))`,
      date: todayStr,
      startDate: leaveStartDate,
      endDate: leaveEndDate || leaveStartDate,
      employeeMatricule: targetEmp.matricule,
      employeeName: targetEmp.fullName,
      employeePosition: targetEmp.position,
      employeeContractType: targetEmp.contractType,
      projectName: targetEmp.assignedProjectName,
      financialImpactOrAllowance: allowanceNum,
      details:
        leaveNotes.trim() ||
        `Congé automatisé (${daysCount} jour(s) du ${leaveStartDate} au ${leaveEndDate || leaveStartDate}) synchronisé avec la paie.`,
      decisionMaker: currentUserName,
    };

    setEmployees((prev) =>
      prev.map((emp) =>
        emp.id === targetEmp.id
          ? {
              ...emp,
              status: isCurrentlyActive ? 'on_leave' : emp.status,
              hrEvents: [newLeaveAct, ...(emp.hrEvents || [])],
            }
          : emp
      )
    );

    onRecordAuditTrace(
      'RH_EMPLOYE',
      'CONGE_AUTOMATISE_VALIDE',
      targetEmp.matricule,
      `${leaveSubType} (${daysCount} j) du ${leaveStartDate} au ${leaveEndDate || leaveStartDate} validé pour ${targetEmp.fullName}.`
    );
    onTriggerToast(
      `Congé (${daysCount} j) validé pour ${targetEmp.fullName} et synchronisé avec la paie.`
    );
    setShowLeaveForm(false);
    setLeaveNotes('');
    setLeaveAllowance('0');
  };

  const handleReturnFromLeave = (emp: EmployeeRecord) => {
    setEmployees((prev) =>
      prev.map((item) =>
        item.id === emp.id ? { ...item, status: 'active' } : item
      )
    );
    onRecordAuditTrace(
      'RH_EMPLOYE',
      'RETOUR_DE_CONGE',
      emp.matricule,
      `Reprise de poste automatique enregistrée pour ${emp.fullName} (${emp.matricule}).`
    );
    onTriggerToast(`${emp.fullName} est de nouveau marqué(e) « En poste (Actif) ».`);
  };

  const handleExportAutomationCsv = () => {
    const rows = employeeAutomationRows.map((r) => ({
      Matricule: r.emp.matricule,
      Employe: r.emp.fullName,
      Contrat: r.emp.contractType,
      Statut: r.emp.status === 'on_leave' ? 'En congé' : 'En poste',
      Periode: payrollPeriod,
      UnitesTravaillees: r.workedUnitsForPayroll,
      CongesPayesPrisJours: r.paidLeaveDaysUsed,
      SoldeCongesRestantJours: r.remainingLeaveDays,
      CongesSansSoldePeriodeJours: r.unpaidLeaveDaysInPeriod,
      SalaireBrut: r.grossSalary,
      RetenuesTotal: r.totalDeductions,
      NetAPayer: r.netSalary,
      BulletinStatut: r.existingSlip ? r.existingSlip.payslipNumber : 'Prêt à générer',
    }));
    if (rows.length > 0) {
      const headers = Object.keys(rows[0]);
      const escapeCsv = (val: string | number) =>
        `"${String(val ?? '').replace(/"/g, '""')}"`;
      const csvLines = [
        headers.map(escapeCsv).join(';'),
        ...rows.map((row) =>
          headers.map((h) => escapeCsv((row as Record<string, string | number>)[h])).join(';')
        ),
      ];
      const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
        type: 'text/csv;charset=utf-8;',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Automatisation_Paie_Conges_${payrollPeriod}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
    onTriggerToast(`État automatisé Paie & Congés (${payrollPeriod}) exporté en CSV.`);
  };

  return (
    <section
      aria-label="Automatisation RH — Gestion de la Paie et des Congés"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      {/* En-tête du module intégré dans Personnel */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-bold text-blue-600 dark:text-blue-400">
              Automatisation RH · Paie &amp; Congés
            </span>
            <span aria-hidden="true">·</span>
            <span>Normes : {countryNorm.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Période {payrollPeriod}</span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white font-display">
            Gestion Automatisée de la Paie &amp; des Congés
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-3xl">
            Calcul automatique des bulletins selon le contrat, les pointages enregistrés et les congés (payés ou sans solde), avec suivi en temps réel des soldes de congés annuels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setActiveAutomationTab('payroll')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                activeAutomationTab === 'payroll'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wallet className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Paie Automatisée ({employeeAutomationRows.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveAutomationTab('leaves')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                activeAutomationTab === 'leaves'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Congés &amp; Absences ({summaryMetrics.currentlyOnLeaveCount} en cours)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bandeau synthétique 4 KPI tabulaires */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Masse Salariale Nette Estimée ({payrollPeriod})
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(summaryMetrics.totalEstimatedNet, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
            Coût employeur : {formatCurrency(summaryMetrics.totalEstimatedEmployerCost, currency)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Statut des Bulletins ({payrollPeriod})
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {summaryMetrics.generatedCount} / {employeeAutomationRows.length} édités
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {summaryMetrics.readyToGenerate} bulletin(s) prêt(s) à générer en lot
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Collaborateurs en Congé / Absence
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {summaryMetrics.currentlyOnLeaveCount} actif(s)
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Synchronisé automatiquement avec la paie
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Réserve Cumulée de Congés Payés
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summaryMetrics.totalRemainingLeaveDays} jour(s)
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Base statutaire : {STATUTORY_ANNUAL_LEAVE_DAYS} j/an (CDI/CDD)
          </div>
        </div>
      </div>

      {/* Barre de contrôles, période & actions d'automatisation */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[210px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrer par nom, matricule, poste..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs"
            />
          </div>

          <select
            value={contractFilter}
            onChange={(e) =>
              setContractFilter(e.target.value as 'all' | 'CDI' | 'CDD' | 'Temporaire / Journalier')
            }
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium"
          >
            <option value="all">Tous contrats ({employeeAutomationRows.length})</option>
            <option value="CDI">CDI</option>
            <option value="CDD">CDD</option>
            <option value="Temporaire / Journalier">Temporaire / Journalier</option>
          </select>

          <input
            type="month"
            value={payrollPeriod}
            onChange={(e) => setPayrollPeriod(e.target.value)}
            aria-label="Période de paie"
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono font-semibold"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportAutomationCsv}
            disabled={employeeAutomationRows.length === 0}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Export CSV RH</span>
          </button>

          {activeAutomationTab === 'payroll' ? (
            <>
              <button
                type="button"
                onClick={() => onOpenSinglePayslipModal(filteredRows[0]?.emp.id)}
                disabled={employees.length === 0}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-blue-600" />
                <span>Bulletin Individuel</span>
              </button>
              <button
                type="button"
                onClick={() => generatePayslipsForRows(filteredRows)}
                disabled={summaryMetrics.readyToGenerate === 0}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 shadow-xs"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  Lancer Paie Automatique ({summaryMetrics.readyToGenerate})
                </span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                const eligible = employeeAutomationRows.find((r) => r.eligibleForStatutoryLeave);
                if (eligible) setLeaveEmployeeId(eligible.emp.id);
                setShowLeaveForm((prev) => !prev);
              }}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showLeaveForm ? 'Fermer le formulaire' : 'Planifier & Valider un Congé'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Formulaire de planification / validation automatique de congé */}
      {activeAutomationTab === 'leaves' && showLeaveForm && (
        <form
          onSubmit={handleSubmitAutomatedLeave}
          className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white">
              Attribution &amp; Validation Automatique d&apos;un Congé
            </h3>
            <button
              type="button"
              onClick={() => setShowLeaveForm(false)}
              className="text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">
                Employé (CDI / CDD) *
              </label>
              <select
                required
                value={leaveEmployeeId}
                onChange={(e) => setLeaveEmployeeId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold"
              >
                <option value="">Sélectionner...</option>
                {employeeAutomationRows
                  .filter((r) => r.eligibleForStatutoryLeave)
                  .map((r) => (
                    <option key={r.emp.id} value={r.emp.id}>
                      [{r.emp.matricule}] {r.emp.fullName} (Solde : {r.remainingLeaveDays}j)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">
                Nature du Congé *
              </label>
              <select
                value={leaveSubType}
                onChange={(e) => setLeaveSubType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                {HR_EVENT_SUBTYPES.leave.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">
                Date de début *
              </label>
              <input
                type="date"
                required
                value={leaveStartDate}
                onChange={(e) => setLeaveStartDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>

            <div>
              <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">
                Date de fin *
              </label>
              <input
                type="date"
                required
                min={leaveStartDate}
                value={leaveEndDate}
                onChange={(e) => setLeaveEndDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>

            <div>
              <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">
                Indemnité / Prime ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={leaveAllowance}
                onChange={(e) => setLeaveAllowance(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <input
              type="text"
              value={leaveNotes}
              onChange={(e) => setLeaveNotes(e.target.value)}
              placeholder="Motif ou observations RH (ex: Remplacement assuré par l'équipe chantier B)..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
                Durée calculée : {computeInclusiveDays(leaveStartDate, leaveEndDate)} jour(s)
              </span>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer whitespace-nowrap"
              >
                Valider &amp; Synchroniser RH + Paie
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Tableau principal selon l'onglet actif */}
      {employeeAutomationRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
          <Users className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Aucun collaborateur actif disponible pour l&apos;automatisation Paie &amp; Congés
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Embauchez vos premiers employés ci-dessous afin de calculer automatiquement leurs bulletins de paie mensuels et leurs droits à congés.
          </p>
        </div>
      ) : activeAutomationTab === 'payroll' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-3.5">Collaborateur &amp; Matricule</th>
                  <th className="py-2.5 px-3.5">Contrat &amp; Présence</th>
                  <th className="py-2.5 px-3.5 text-right">Brut Calculé</th>
                  <th className="py-2.5 px-3.5 text-right">Impact Congés</th>
                  <th className="py-2.5 px-3.5 text-right">Retenues (Soc. + Impôt)</th>
                  <th className="py-2.5 px-3.5 text-right">Net à Payer</th>
                  <th className="py-2.5 px-3.5">État Bulletin</th>
                  <th className="py-2.5 px-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRows.map((row) => (
                  <tr
                    key={row.emp.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-3.5">
                      <div className="font-bold text-slate-900 dark:text-white uppercase">
                        {row.emp.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {row.emp.matricule} · {row.emp.position}
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {row.emp.contractType}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {row.presentDaysRecorded > 0
                          ? `${row.presentDaysRecorded} pointage(s) · ${row.workedUnitsForPayroll} u.`
                          : `Base ${row.workedUnitsForPayroll} u.`}
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatCurrency(row.grossSalary, currency)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[11px]">
                      {row.unpaidDeduction > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold">
                          -{formatCurrency(row.unpaidDeduction, currency)} ({row.unpaidLeaveDaysInPeriod}j SS)
                        </span>
                      ) : row.leaveAllowanceInPeriod > 0 ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          +{formatCurrency(row.leaveAllowanceInPeriod, currency)}
                        </span>
                      ) : (
                        <span className="text-slate-400">Aucun écart</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                      -{formatCurrency(row.totalDeductions, currency)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(row.netSalary, currency)}
                    </td>
                    <td className="py-2.5 px-3.5 text-[11px]">
                      {row.existingSlip ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{row.existingSlip.payslipNumber}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Prêt à générer</span>
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      {row.existingSlip ? (
                        <button
                          type="button"
                          onClick={() =>
                            exportPayslipToPDF(row.existingSlip!, currency, companyName, companyLogo)
                          }
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5 text-blue-600" />
                          <span>Bulletin PDF</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => generatePayslipsForRows([row])}
                          className="px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Générer</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-3.5">Collaborateur &amp; Contrat</th>
                  <th className="py-2.5 px-3.5 text-right">Droit Annuel</th>
                  <th className="py-2.5 px-3.5 text-right">Jours Pris</th>
                  <th className="py-2.5 px-3.5 text-right">Solde Restant</th>
                  <th className="py-2.5 px-3.5">Situation Actuelle / Dernier Congé</th>
                  <th className="py-2.5 px-3.5 text-right">Action RH</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredRows.map((row) => {
                  const latestLeave = row.leaveEvents[0];
                  return (
                    <tr
                      key={row.emp.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-3.5">
                        <div className="font-bold text-slate-900 dark:text-white uppercase">
                          {row.emp.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {row.emp.matricule} · {row.emp.contractType}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold">
                        {row.eligibleForStatutoryLeave ? `${row.annualQuota} j` : 'N/A (Temp.)'}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        {row.paidLeaveDaysUsed} j
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                        {row.eligibleForStatutoryLeave ? `${row.remainingLeaveDays} j` : '—'}
                      </td>
                      <td className="py-2.5 px-3.5 text-[11px]">
                        {row.emp.status === 'on_leave' ? (
                          <div className="text-amber-700 dark:text-amber-300 font-semibold">
                            En congé / absence
                            {latestLeave && (
                              <span className="block text-slate-500 font-normal">
                                {latestLeave.subType} ({latestLeave.startDate} → {latestLeave.endDate || latestLeave.startDate})
                              </span>
                            )}
                          </div>
                        ) : latestLeave ? (
                          <div className="text-slate-600 dark:text-slate-300">
                            Dernier : {latestLeave.subType}
                            <span className="block text-slate-400 font-mono">
                              {latestLeave.startDate} → {latestLeave.endDate || latestLeave.startDate}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">En poste — Aucun congé enregistré</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                        {row.emp.status === 'on_leave' ? (
                          <button
                            type="button"
                            onClick={() => handleReturnFromLeave(row.emp)}
                            className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Valider Retour</span>
                          </button>
                        ) : row.eligibleForStatutoryLeave ? (
                          <button
                            type="button"
                            onClick={() => {
                              setLeaveEmployeeId(row.emp.id);
                              setShowLeaveForm(true);
                            }}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Calendar className="w-3.5 h-3.5 text-blue-600" />
                            <span>Attribuer Congé</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Contrat journalier</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
