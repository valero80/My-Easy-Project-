import React, { useMemo, useState } from 'react';
import { CalendarCheck2, Clock, Users, CheckCircle2, RotateCcw, CalendarRange } from 'lucide-react';
import {
  EmployeeRecord,
  BiometricAttendanceRecord,
  AuditTraceRecord,
} from './ErpModules';

interface AutoEmployeeAttendanceGeneratorPanelProps {
  tenantId: string;
  companyName: string;
  employees: EmployeeRecord[];
  attendanceRecords: BiometricAttendanceRecord[];
  onUpdateAttendanceRecords: React.Dispatch<React.SetStateAction<BiometricAttendanceRecord[]>>;
  onRecordAuditTrace?: (
    module: AuditTraceRecord['module'],
    action: string,
    reference: string,
    details: string
  ) => void;
  onTriggerToast: (msg: string) => void;
}

type WorkdayPattern = 'mon_fri' | 'mon_sat' | 'all_days';

const parseTimeToMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map((v) => Number(v) || 0);
  return h * 60 + m;
};

const computeNetDailyHoursAndBreak = (
  checkIn: string,
  breakStart: string,
  breakEnd: string,
  checkOut: string
): { netHours: number; breakMinutes: number; overtimeHours: number } => {
  const startMin = parseTimeToMinutes(checkIn);
  const endMin = parseTimeToMinutes(checkOut);
  const bStart = parseTimeToMinutes(breakStart);
  const bEnd = parseTimeToMinutes(breakEnd);
  const breakMinutes = bEnd > bStart ? bEnd - bStart : 0;
  const totalMin = Math.max(0, endMin - startMin - breakMinutes);
  const netHours = Number((totalMin / 60).toFixed(2));
  const overtimeHours = Math.max(0, Number((netHours - 8).toFixed(2)));
  return { netHours, breakMinutes, overtimeHours };
};

const enumerateDatesInRange = (
  startDate: string,
  endDate: string,
  pattern: WorkdayPattern
): string[] => {
  if (!startDate || !endDate || startDate > endDate) return [];
  const dates: string[] = [];
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) return [];

  const maxDays = 366;
  const cursor = new Date(start.getTime());
  let count = 0;

  while (cursor.getTime() <= end.getTime() && count < maxDays) {
    const dayOfWeek = cursor.getDay(); // 0 = Sun, 6 = Sat
    const included =
      pattern === 'all_days' ||
      (pattern === 'mon_sat' && dayOfWeek !== 0) ||
      (pattern === 'mon_fri' && dayOfWeek !== 0 && dayOfWeek !== 6);

    if (included) {
      const yyyy = cursor.getFullYear();
      const mm = String(cursor.getMonth() + 1).padStart(2, '0');
      const dd = String(cursor.getDate()).padStart(2, '0');
      dates.push(`${yyyy}-${mm}-${dd}`);
    }
    cursor.setDate(cursor.getDate() + 1);
    count += 1;
  }
  return dates;
};

export const AutoEmployeeAttendanceGeneratorPanel: React.FC<
  AutoEmployeeAttendanceGeneratorPanelProps
> = ({
  tenantId,
  companyName,
  employees,
  attendanceRecords,
  onUpdateAttendanceRecords,
  onRecordAuditTrace,
  onTriggerToast,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const firstDayOfMonthIso = `${todayIso.slice(0, 7)}-01`;

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    employees[0]?.id || '__ALL_ACTIVE__'
  );
  const [startDate, setStartDate] = useState<string>(firstDayOfMonthIso);
  const [endDate, setEndDate] = useState<string>(todayIso);
  const [workdayPattern, setWorkdayPattern] = useState<WorkdayPattern>('mon_fri');
  const [checkInTime, setCheckInTime] = useState<string>('08:00');
  const [breakStartTime, setBreakStartTime] = useState<string>('12:30');
  const [breakEndTime, setBreakEndTime] = useState<string>('13:30');
  const [checkOutTime, setCheckOutTime] = useState<string>('17:30');
  const [validationMethod, setValidationMethod] = useState<'qr_code' | 'fingerprint' | 'face'>(
    'qr_code'
  );
  const [siteLocation, setSiteLocation] = useState<string>('Siège / Chantier Principal');
  const [skipExistingDates, setSkipExistingDates] = useState<boolean>(true);
  const [lastBatchIds, setLastBatchIds] = useState<string[]>([]);

  const targetEmployees = useMemo(() => {
    if (selectedEmployeeId === '__ALL_ACTIVE__') {
      return employees.filter((e) => e.status === 'active');
    }
    const found = employees.find((e) => e.id === selectedEmployeeId);
    return found ? [found] : [];
  }, [employees, selectedEmployeeId]);

  const workingDates = useMemo(
    () => enumerateDatesInRange(startDate, endDate, workdayPattern),
    [startDate, endDate, workdayPattern]
  );

  const dailySchedule = useMemo(
    () => computeNetDailyHoursAndBreak(checkInTime, breakStartTime, breakEndTime, checkOutTime),
    [checkInTime, breakStartTime, breakEndTime, checkOutTime]
  );

  const existingKeySet = useMemo(() => {
    const keys = new Set<string>();
    attendanceRecords.forEach((rec) => {
      if (rec.employeeMatricule) {
        keys.add(`${rec.employeeMatricule.toLowerCase()}::${rec.date}`);
      }
      if (rec.employeeName) {
        keys.add(`${rec.employeeName.toLowerCase()}::${rec.date}`);
      }
    });
    return keys;
  }, [attendanceRecords]);

  const previewStats = useMemo(() => {
    let toCreate = 0;
    let skipped = 0;
    for (const emp of targetEmployees) {
      for (const date of workingDates) {
        const alreadyExists =
          (emp.matricule ? existingKeySet.has(`${emp.matricule.toLowerCase()}::${date}`) : false) ||
          existingKeySet.has(`${emp.fullName.toLowerCase()}::${date}`);
        if (skipExistingDates && alreadyExists) {
          skipped += 1;
        } else {
          toCreate += 1;
        }
      }
    }
    return {
      toCreate,
      skipped,
      totalHours: Number((toCreate * dailySchedule.netHours).toFixed(2)),
    };
  }, [targetEmployees, workingDates, existingKeySet, skipExistingDates, dailySchedule.netHours]);

  const handleGenerateAttendanceBatch = () => {
    if (targetEmployees.length === 0) {
      onTriggerToast('Veuillez sélectionner au moins un employé actif.');
      return;
    }
    if (workingDates.length === 0) {
      onTriggerToast('Veuillez définir une période valide (date de début ≤ date de fin).');
      return;
    }
    if (previewStats.toCreate === 0) {
      onTriggerToast('Tous les jours de cette période sont déjà émargés pour la sélection.');
      return;
    }

    const batchTag = `auto_att_${Date.now()}`;
    const generatedRecords: BiometricAttendanceRecord[] = [];
    const generatedIds: string[] = [];

    for (const emp of targetEmployees) {
      for (const date of workingDates) {
        const alreadyExists =
          (emp.matricule ? existingKeySet.has(`${emp.matricule.toLowerCase()}::${date}`) : false) ||
          existingKeySet.has(`${emp.fullName.toLowerCase()}::${date}`);
        if (skipExistingDates && alreadyExists) continue;

        const id = `${batchTag}_${emp.id}_${date}`;
        const mat = emp.matricule || `MAT-${emp.id.slice(-4).toUpperCase()}`;
        generatedIds.push(id);
        generatedRecords.push({
          id,
          date,
          checkInTime,
          breakStartTime,
          breakEndTime,
          breakDurationMinutes: dailySchedule.breakMinutes,
          checkOutTime,
          netWorkedHours: dailySchedule.netHours,
          overtimeHours: dailySchedule.overtimeHours,
          employeeMatricule: mat,
          employeeName: emp.fullName,
          contractType: emp.contractType || 'CDI',
          position: emp.position || 'Collaborateur',
          projectName: emp.assignedProjectName || siteLocation.trim() || companyName,
          validationMethod,
          biometricHash: `AUTO-${mat}-${date.replace(/-/g, '')}`,
          qrBadgePayload: `MEP-AUTO-ATT|${mat}|${date}|${checkInTime}-${checkOutTime}`,
          confidenceScore: 100,
          status: 'completed',
        });
      }
    }

    onUpdateAttendanceRecords((prev) => {
      const next = [...generatedRecords, ...prev];
      try {
        localStorage.setItem(`mep_${tenantId}_biometric_attendance`, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });

    setLastBatchIds(generatedIds);

    const targetLabel =
      selectedEmployeeId === '__ALL_ACTIVE__'
        ? `Tous les employés actifs (${targetEmployees.length})`
        : targetEmployees[0].fullName;

    onRecordAuditTrace?.(
      'RH_EMPLOYE',
      'GÉNÉRATION ÉMARGEMENTS AUTOMATIQUES',
      targetLabel,
      `${generatedRecords.length} émargement(s) généré(s) du ${startDate} au ${endDate} (${previewStats.totalHours} h nettes).`
    );

    onTriggerToast(
      `${generatedRecords.length} émargement(s) automatique(s) généré(s) pour ${targetLabel} (${startDate} → ${endDate}).`
    );
  };

  const handleUndoLastBatch = () => {
    if (lastBatchIds.length === 0) return;
    const idSet = new Set(lastBatchIds);
    onUpdateAttendanceRecords((prev) => {
      const next = prev.filter((r) => !idSet.has(r.id));
      try {
        localStorage.setItem(`mep_${tenantId}_biometric_attendance`, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
    setLastBatchIds([]);
    onTriggerToast(`Dernier lot de ${idSet.size} émargement(s) automatique(s) annulé.`);
  };

  return (
    <section
      data-testid="auto-employee-attendance-generator"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs space-y-4"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <CalendarRange className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Générateur d&apos;Émargements Automatiques sur Période
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Générez en un clic les feuilles de présence (arrivée, pause, départ et heures nettes) d&apos;un employé ou de toute l&apos;équipe sur une plage de dates définie.
            </p>
          </div>
        </div>

        {lastBatchIds.length > 0 && (
          <button
            type="button"
            onClick={handleUndoLastBatch}
            className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs font-semibold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Annuler le dernier lot ({lastBatchIds.length})</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Employé ciblé
          </label>
          <select
            value={selectedEmployeeId}
            onChange={(e) => setSelectedEmployeeId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
          >
            <option value="__ALL_ACTIVE__">
              Tous les employés actifs ({employees.filter((e) => e.status === 'active').length})
            </option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.fullName} {emp.matricule ? `(${emp.matricule})` : ''} — {emp.position}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Date de début
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Date de fin
          </label>
          <input
            type="date"
            value={endDate}
            min={startDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono text-slate-900 dark:text-white"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Jours ouvrés inclus
          </label>
          <select
            value={workdayPattern}
            onChange={(e) => setWorkdayPattern(e.target.value as WorkdayPattern)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
          >
            <option value="mon_fri">Lundi à Vendredi (5 j/semaine)</option>
            <option value="mon_sat">Lundi à Samedi (6 j/semaine)</option>
            <option value="all_days">Tous les jours (7 j/semaine)</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
            Arrivée
          </label>
          <input
            type="time"
            value={checkInTime}
            onChange={(e) => setCheckInTime(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
            Début pause
          </label>
          <input
            type="time"
            value={breakStartTime}
            onChange={(e) => setBreakStartTime(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
            Fin pause
          </label>
          <input
            type="time"
            value={breakEndTime}
            onChange={(e) => setBreakEndTime(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
            Départ
          </label>
          <input
            type="time"
            value={checkOutTime}
            onChange={(e) => setCheckOutTime(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
            Mode de pointage
          </label>
          <select
            value={validationMethod}
            onChange={(e) =>
              setValidationMethod(e.target.value as 'qr_code' | 'fingerprint' | 'face')
            }
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-white"
          >
            <option value="qr_code">Badge QR Code</option>
            <option value="fingerprint">Empreinte biométrique</option>
            <option value="face">Reconnaissance faciale</option>
          </select>
        </div>
        <div>
          <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
            Site / Projet par défaut
          </label>
          <input
            type="text"
            value={siteLocation}
            onChange={(e) => setSiteLocation(e.target.value)}
            placeholder="Siège / Chantier"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-white"
          />
        </div>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <label className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={skipExistingDates}
              onChange={(e) => setSkipExistingDates(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Ignorer les dates déjà émargées</span>
          </label>

          <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-indigo-500" />
              {targetEmployees.length} employé(s)
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarCheck2 className="w-3.5 h-3.5 text-emerald-500" />
              {previewStats.toCreate} émargement(s) à créer
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-blue-500" />
              {previewStats.totalHours} h ({dailySchedule.netHours} h/j)
            </span>
            {previewStats.skipped > 0 && (
              <span className="text-amber-600 dark:text-amber-400">
                {previewStats.skipped} doublon(s) ignoré(s)
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          data-testid="auto-attendance-generate-btn"
          onClick={handleGenerateAttendanceBatch}
          disabled={previewStats.toCreate === 0}
          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Générer les émargements ({previewStats.toCreate})</span>
        </button>
      </div>
    </section>
  );
};
