import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  FileDown,
  GitBranch,
  GripHorizontal,
  Link2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Route,
  Timer,
  Users,
} from 'lucide-react';
import {
  DocumentCustomizationConfig,
  ExportableProject,
  ProjectExecutionStep,
  exportFullGanttScheduleToA3PDF,
  exportInteractiveProjectGanttToPDF,
} from '../utils/exporters';
import { Currency, formatCurrency } from '../utils/i18n';

export interface InteractiveProjectsGanttWidgetProps {
  projects: ExportableProject[];
  currency: Currency;
  companyName?: string;
  companyLogo?: string;
  docCustomization?: DocumentCustomizationConfig;
  currentCollaboratorName?: string;
  collaborators?: string[];
  onUpdateProject: (updatedProject: ExportableProject, auditReason?: string) => void;
  onTriggerToast?: (msg: string) => void;
}

interface PhaseTimerEntry {
  accumulatedSeconds: number;
  runningStartedAt: number | null;
  runningCollaborator: string | null;
  estimatedHoursOverride?: number;
  collaboratorSeconds: Record<string, number>;
}

const GANTT_PHASE_TIMERS_STORAGE_KEY = 'mep_gantt_phase_timers_v1';

function loadPhaseTimersFromStorage(): Record<string, PhaseTimerEntry> {
  try {
    const raw = localStorage.getItem(GANTT_PHASE_TIMERS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function formatSecondsHMS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatHoursShort(totalSeconds: number): string {
  const hours = Math.max(0, totalSeconds) / 3600;
  if (hours < 1) {
    return `${Math.round(Math.max(0, totalSeconds) / 60)} min`;
  }
  return `${hours.toFixed(1)} h`;
}

interface ResolvedGanttPhase {
  index: number;
  phaseNumber: number;
  title: string;
  tradeName: string;
  startDay: number;
  durationDays: number;
  endDay: number;
  progressPct: number;
  dependsOnPhase: number | null;
  hasConflict: boolean;
  isCritical: boolean;
  step: ProjectExecutionStep;
}

interface ActiveDragState {
  mode: 'resize-start' | 'resize-end' | 'move';
  phaseIndex: number;
  startClientX: number;
  initialStartDay: number;
  initialDurationDays: number;
  currentStartDay: number;
  currentDurationDays: number;
}

type TimelineScale = 'day' | 'week' | 'month';

const ROW_HEIGHT = 60;

function parseDurationDaysFromStep(raw?: string): number {
  if (!raw) return 14;
  const lower = raw.toLowerCase();
  const nums = lower.match(/\d+/g)?.map(Number) || [];
  if (nums.length === 0) return 14;
  const val = nums.length >= 2 ? Math.round((nums[0] + nums[1]) / 2) : nums[0];
  if (lower.includes('mois')) return Math.max(5, val * 30);
  if (lower.includes('semaine')) return Math.max(3, val * 7);
  return Math.max(1, val);
}

function addDaysToIso(baseIso: string, offsetDays: number): string {
  const base = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) {
    const fallback = new Date();
    fallback.setUTCDate(fallback.getUTCDate() + offsetDays);
    return fallback.toISOString().slice(0, 10);
  }
  const d = new Date(base.getTime() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const from = new Date(`${fromIso}T00:00:00Z`);
  const to = new Date(`${toIso}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

function formatShortFrDate(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

function buildStepsForProject(project: ExportableProject): ProjectExecutionStep[] {
  if (project.structuredSteps && project.structuredSteps.length > 0) {
    return project.structuredSteps.map((s, idx) => ({
      ...s,
      phaseNumber: Number(s.phaseNumber) || idx + 1,
    }));
  }

  const trades =
    project.involvedTrades && project.involvedTrades.length > 0
      ? project.involvedTrades
      : [
          'Études & Implantation',
          'Approvisionnement & Préparation',
          'Exécution Principale',
          'Contrôle Qualité & Réception',
        ];

  const baseProgress = Math.max(0, Math.min(100, Number(project.progress) || 0));

  return trades.map((trade, idx) => {
    const segStart = (idx / trades.length) * 100;
    const segEnd = ((idx + 1) / trades.length) * 100;
    const stepProgress =
      baseProgress >= segEnd
        ? 100
        : baseProgress <= segStart
          ? 0
          : Math.round(((baseProgress - segStart) / (segEnd - segStart)) * 100);

    return {
      id: `phase_${project.id}_${idx + 1}`,
      phaseNumber: idx + 1,
      tradeName: trade,
      title: `Phase ${idx + 1} — ${trade}`,
      processDetails: `Exécution technique et coordination du lot ${trade}`,
      duration: '14 jours',
      startDayOffset: idx * 14,
      dependsOnPhase: idx === 0 ? null : idx,
      deliverable: `PV de validation — ${trade}`,
      progressPct: stepProgress,
    };
  });
}

function wouldCreateCycle(
  phases: ResolvedGanttPhase[],
  targetPhaseNum: number,
  candidatePredNum: number | null
): boolean {
  if (candidatePredNum === null) return false;
  if (candidatePredNum === targetPhaseNum) return true;
  const visited = new Set<number>([targetPhaseNum]);
  let cursor: number | null = candidatePredNum;
  let guard = 0;
  while (cursor !== null && guard < 50) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    const predPhase = phases.find((p) => p.phaseNumber === cursor);
    cursor = predPhase ? predPhase.dependsOnPhase : null;
    guard += 1;
  }
  return false;
}

export const InteractiveProjectsGanttWidget: React.FC<InteractiveProjectsGanttWidgetProps> = ({
  projects,
  currency,
  companyName = 'My Easy Project',
  companyLogo,
  docCustomization,
  currentCollaboratorName = 'Chef de Projet',
  collaborators = [],
  onUpdateProject,
  onTriggerToast,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(() => projects[0]?.id || '');
  const [scale, setScale] = useState<TimelineScale>('week');
  const [showDependencies, setShowDependencies] = useState<boolean>(true);
  const [autoCascade, setAutoCascade] = useState<boolean>(true);
  const [highlightCritical, setHighlightCritical] = useState<boolean>(true);
  const [dragState, setDragState] = useState<ActiveDragState | null>(null);
  const [editingPhaseIndex, setEditingPhaseIndex] = useState<number | null>(null);
  const [lastAutoScheduleNotice, setLastAutoScheduleNotice] = useState<string | null>(null);

  // Minuteurs temps réel par phase active (persistés en localStorage)
  const [phaseTimers, setPhaseTimers] = useState<Record<string, PhaseTimerEntry>>(() =>
    loadPhaseTimersFromStorage()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [selectedCollaborator, setSelectedCollaborator] = useState<string>(
    currentCollaboratorName
  );

  const collaboratorOptions = useMemo(() => {
    const unique = new Set<string>();
    if (currentCollaboratorName.trim()) unique.add(currentCollaboratorName.trim());
    collaborators.forEach((c) => {
      if (c && c.trim()) unique.add(c.trim());
    });
    if (unique.size === 0) unique.add('Collaborateur');
    return Array.from(unique);
  }, [currentCollaboratorName, collaborators]);

  useEffect(() => {
    if (!collaboratorOptions.includes(selectedCollaborator)) {
      setSelectedCollaborator(collaboratorOptions[0]);
    }
  }, [collaboratorOptions, selectedCollaborator]);

  // Sauvegarde automatique des minuteurs
  useEffect(() => {
    try {
      localStorage.setItem(GANTT_PHASE_TIMERS_STORAGE_KEY, JSON.stringify(phaseTimers));
    } catch {
      // ignore quota errors
    }
  }, [phaseTimers]);

  // Horloge temps réel 1s tant qu'au moins un minuteur tourne
  const hasAnyRunningTimer = useMemo(
    () => Object.values(phaseTimers).some((entry) => entry.runningStartedAt !== null),
    [phaseTimers]
  );

  useEffect(() => {
    if (!hasAnyRunningTimer) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasAnyRunningTimer]);

  const timelineRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<ActiveDragState | null>(null);
  dragStateRef.current = dragState;

  useEffect(() => {
    if (projects.length === 0) {
      setSelectedProjectId('');
      return;
    }
    if (!projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  const baseStartIso = useMemo(() => {
    if (!selectedProject) return new Date().toISOString().slice(0, 10);
    const pAny = selectedProject as ExportableProject & { startDate?: string };
    if (pAny.startDate && /^\d{4}-\d{2}-\d{2}/.test(pAny.startDate)) {
      return pAny.startDate.slice(0, 10);
    }
    return new Date().toISOString().slice(0, 10);
  }, [selectedProject]);

  const rawSteps = useMemo<ProjectExecutionStep[]>(
    () => (selectedProject ? buildStepsForProject(selectedProject) : []),
    [selectedProject]
  );

  // Résolution des positions (startDay, durationDays, endDay, dépendances & chemin critique)
  const resolvedPhases = useMemo<ResolvedGanttPhase[]>(() => {
    let cursorDay = 0;
    const base = rawSteps.map((step, index) => {
      const phaseNumber = Number(step.phaseNumber) || index + 1;
      const durationDays = parseDurationDaysFromStep(step.duration);
      const startDay =
        typeof step.startDayOffset === 'number' && !Number.isNaN(step.startDayOffset)
          ? Math.max(0, Math.round(step.startDayOffset))
          : cursorDay;
      const dependsOnPhase =
        step.dependsOnPhase !== undefined
          ? step.dependsOnPhase
          : index === 0
            ? null
            : Number(rawSteps[index - 1]?.phaseNumber) || index;

      cursorDay = Math.max(cursorDay, startDay + durationDays);

      return {
        index,
        phaseNumber,
        title: step.title || `Phase ${phaseNumber}`,
        tradeName: step.tradeName || 'Exécution',
        startDay,
        durationDays,
        endDay: startDay + durationDays,
        progressPct: Math.max(0, Math.min(100, Math.round(Number(step.progressPct) || 0))),
        dependsOnPhase,
        hasConflict: false,
        isCritical: false,
        step,
      };
    });

    // Appliquer le prévisualisation live pendant un glisser-déposer
    const withLiveDrag = base.map((p) => {
      if (dragState && dragState.phaseIndex === p.index) {
        return {
          ...p,
          startDay: dragState.currentStartDay,
          durationDays: dragState.currentDurationDays,
          endDay: dragState.currentStartDay + dragState.currentDurationDays,
        };
      }
      return p;
    });

    // Calcul des conflits de dépendance et du chemin critique (chaîne la plus longue jusqu'à la fin)
    const maxEndDay = withLiveDrag.reduce((max, p) => Math.max(max, p.endDay), 1);
    const byPhaseNum = new Map<number, (typeof withLiveDrag)[number]>();
    withLiveDrag.forEach((p) => byPhaseNum.set(p.phaseNumber, p));

    // Marquer les conflits (successeur commence avant la fin de son prédécesseur)
    withLiveDrag.forEach((p) => {
      if (p.dependsOnPhase !== null) {
        const pred = byPhaseNum.get(p.dependsOnPhase);
        if (pred && p.startDay < pred.endDay) {
          p.hasConflict = true;
        }
      }
    });

    // Remonter la chaîne critique depuis la ou les phases terminant à maxEndDay
    const criticalSet = new Set<number>();
    const markCriticalBackwards = (phaseNum: number, guard = 0) => {
      if (guard > 40 || criticalSet.has(phaseNum)) return;
      criticalSet.add(phaseNum);
      const current = byPhaseNum.get(phaseNum);
      if (current && current.dependsOnPhase !== null) {
        markCriticalBackwards(current.dependsOnPhase, guard + 1);
      }
    };
    withLiveDrag
      .filter((p) => p.endDay >= maxEndDay - 1)
      .forEach((p) => markCriticalBackwards(p.phaseNumber));

    return withLiveDrag.map((p) => ({
      ...p,
      isCritical: criticalSet.has(p.phaseNumber),
    }));
  }, [rawSteps, dragState]);

  const totalHorizonDays = useMemo(() => {
    const maxEnd = resolvedPhases.reduce((m, p) => Math.max(m, p.endDay), 30);
    return Math.max(35, Math.ceil((maxEnd + 10) / 7) * 7);
  }, [resolvedPhases]);

  const dayWidthPx = scale === 'day' ? 28 : scale === 'week' ? 14 : 7;
  const chartWidthPx = Math.max(720, totalHorizonDays * dayWidthPx);

  const todayOffsetDays = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return diffDaysIso(baseStartIso, todayIso);
  }, [baseStartIso]);

  const projectDueOffsetDays = useMemo(() => {
    if (!selectedProject?.dueDate || !/^\d{4}-\d{2}-\d{2}/.test(selectedProject.dueDate)) {
      return null;
    }
    return diffDaysIso(baseStartIso, selectedProject.dueDate.slice(0, 10));
  }, [selectedProject, baseStartIso]);

  const persistUpdatedPhases = (
    nextPhases: Array<{
      index: number;
      startDay: number;
      durationDays: number;
      dependsOnPhase: number | null;
    }>,
    reason: string
  ) => {
    if (!selectedProject) return;

    // 1) Calculer les dates calendrier de chaque phase avant recadrage global
    const computedBounds = rawSteps.map((orig, idx) => {
      const target = nextPhases.find((p) => p.index === idx);
      const startDay = target ? Math.max(0, Math.round(target.startDay)) : idx * 14;
      const durationDays = target ? Math.max(1, Math.round(target.durationDays)) : 14;
      const dependsOnPhase = target ? target.dependsOnPhase : orig.dependsOnPhase ?? null;
      return { orig, idx, startDay, durationDays, endDay: startDay + durationDays, dependsOnPhase };
    });

    const minStartDay =
      computedBounds.length > 0 ? Math.min(...computedBounds.map((b) => b.startDay)) : 0;
    const maxEndDay =
      computedBounds.length > 0 ? Math.max(...computedBounds.map((b) => b.endDay)) : 14;

    const nextProjectStartIso = addDaysToIso(baseStartIso, minStartDay);
    const nextProjectDueIso = addDaysToIso(baseStartIso, maxEndDay);
    const totalSpanDays = Math.max(1, maxEndDay - minStartDay);

    const updatedSteps: ProjectExecutionStep[] = computedBounds.map(
      ({ orig, idx, startDay, durationDays, dependsOnPhase }) => {
        const rebasedOffset = Math.max(0, startDay - minStartDay);
        return {
          ...orig,
          phaseNumber: Number(orig.phaseNumber) || idx + 1,
          duration: `${durationDays} jour${durationDays > 1 ? 's' : ''}`,
          startDayOffset: rebasedOffset,
          startDate: addDaysToIso(baseStartIso, startDay),
          endDate: addDaysToIso(baseStartIso, startDay + durationDays),
          dependsOnPhase,
        };
      }
    );

    const updatedProject: ExportableProject & { startDate?: string } = {
      ...selectedProject,
      startDate: nextProjectStartIso,
      dueDate: nextProjectDueIso,
      structuredSteps: updatedSteps,
    };

    const scheduleSyncNote = `Planning général mis à jour : ${formatShortFrDate(nextProjectStartIso)} → ${formatShortFrDate(nextProjectDueIso)} (${totalSpanDays} j)`;
    setLastAutoScheduleNotice(scheduleSyncNote);

    onUpdateProject(updatedProject, `${reason} (${scheduleSyncNote})`);
    onTriggerToast?.(`${reason} · Échéance projet synchronisée au ${formatShortFrDate(nextProjectDueIso)}.`);
  };

  // Gestion globale des événements pointer pour un glisser-déposer fluide (début, fin, déplacement)
  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const current = dragStateRef.current;
      if (!current) return;
      const deltaPx = e.clientX - current.startClientX;
      const deltaDays = Math.round(deltaPx / dayWidthPx);

      if (current.mode === 'resize-end') {
        const nextDuration = Math.max(1, Math.min(365, current.initialDurationDays + deltaDays));
        if (nextDuration !== current.currentDurationDays) {
          setDragState({ ...current, currentDurationDays: nextDuration });
        }
      } else if (current.mode === 'resize-start') {
        const fixedEndDay = current.initialStartDay + current.initialDurationDays;
        const maxStartDay = Math.max(0, fixedEndDay - 1);
        const nextStart = Math.max(0, Math.min(maxStartDay, current.initialStartDay + deltaDays));
        const nextDuration = Math.max(1, fixedEndDay - nextStart);
        if (
          nextStart !== current.currentStartDay ||
          nextDuration !== current.currentDurationDays
        ) {
          setDragState({
            ...current,
            currentStartDay: nextStart,
            currentDurationDays: nextDuration,
          });
        }
      } else {
        const nextStart = Math.max(0, Math.min(365, current.initialStartDay + deltaDays));
        if (nextStart !== current.currentStartDay) {
          setDragState({ ...current, currentStartDay: nextStart });
        }
      }
    };

    const handlePointerUp = () => {
      const finalDrag = dragStateRef.current;
      setDragState(null);
      if (!finalDrag) return;

      const changed =
        finalDrag.currentStartDay !== finalDrag.initialStartDay ||
        finalDrag.currentDurationDays !== finalDrag.initialDurationDays;
      if (!changed) return;

      const working = resolvedPhases.map((p) => ({
        index: p.index,
        phaseNumber: p.phaseNumber,
        startDay:
          p.index === finalDrag.phaseIndex ? finalDrag.currentStartDay : p.startDay,
        durationDays:
          p.index === finalDrag.phaseIndex ? finalDrag.currentDurationDays : p.durationDays,
        dependsOnPhase: p.dependsOnPhase,
      }));

      // Cascade automatique des successeurs dépendants si activée
      if (autoCascade) {
        let changedInPass = true;
        let guard = 0;
        while (changedInPass && guard < 20) {
          changedInPass = false;
          guard += 1;
          for (const item of working) {
            if (item.dependsOnPhase !== null) {
              const pred = working.find((w) => w.phaseNumber === item.dependsOnPhase);
              if (pred) {
                const predEnd = pred.startDay + pred.durationDays;
                if (item.startDay < predEnd) {
                  item.startDay = predEnd;
                  changedInPass = true;
                }
              }
            }
          }
        }
      }

      const editedPhase = resolvedPhases[finalDrag.phaseIndex];
      const newStartLabel = formatShortFrDate(addDaysToIso(baseStartIso, finalDrag.currentStartDay));
      const newEndLabel = formatShortFrDate(
        addDaysToIso(baseStartIso, finalDrag.currentStartDay + finalDrag.currentDurationDays)
      );
      const reason =
        finalDrag.mode === 'resize-start'
          ? `Gantt : date de début de « ${editedPhase?.title} » déplacée au ${newStartLabel} (${finalDrag.currentDurationDays} j)`
          : finalDrag.mode === 'resize-end'
            ? `Gantt : date de fin de « ${editedPhase?.title} » déplacée au ${newEndLabel} (${finalDrag.currentDurationDays} j)`
            : `Gantt : « ${editedPhase?.title} » replanifiée du ${newStartLabel} au ${newEndLabel}`;

      persistUpdatedPhases(working, reason);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [Boolean(dragState), dayWidthPx, autoCascade, resolvedPhases, baseStartIso]);

  const handleManualPhaseDatesChange = (
    phaseIndex: number,
    nextStartIso: string,
    nextEndIso: string
  ) => {
    const phase = resolvedPhases[phaseIndex];
    if (!phase || !nextStartIso || !nextEndIso) return;
    const rawStartOffset = Math.max(0, diffDaysIso(baseStartIso, nextStartIso));
    const rawEndOffset = diffDaysIso(baseStartIso, nextEndIso);
    const nextDuration = Math.max(1, rawEndOffset - rawStartOffset);

    const working = resolvedPhases.map((p) => ({
      index: p.index,
      phaseNumber: p.phaseNumber,
      startDay: p.index === phaseIndex ? rawStartOffset : p.startDay,
      durationDays: p.index === phaseIndex ? nextDuration : p.durationDays,
      dependsOnPhase: p.dependsOnPhase,
    }));

    if (autoCascade) {
      let changedInPass = true;
      let guard = 0;
      while (changedInPass && guard < 20) {
        changedInPass = false;
        guard += 1;
        for (const item of working) {
          if (item.dependsOnPhase !== null) {
            const pred = working.find((w) => w.phaseNumber === item.dependsOnPhase);
            if (pred && item.startDay < pred.startDay + pred.durationDays) {
              item.startDay = pred.startDay + pred.durationDays;
              changedInPass = true;
            }
          }
        }
      }
    }

    persistUpdatedPhases(
      working,
      `Gantt : dates de « ${phase.title} » mises à jour (${formatShortFrDate(nextStartIso)} → ${formatShortFrDate(addDaysToIso(baseStartIso, rawStartOffset + nextDuration))})`
    );
  };

  const handleChangeDependency = (phaseIndex: number, nextPredPhaseNum: number | null) => {
    const target = resolvedPhases[phaseIndex];
    if (!target) return;
    if (wouldCreateCycle(resolvedPhases, target.phaseNumber, nextPredPhaseNum)) {
      onTriggerToast?.(
        'Dépendance circulaire détectée : impossible de lier cette phase à un de ses successeurs.'
      );
      return;
    }

    const working = resolvedPhases.map((p) => ({
      index: p.index,
      phaseNumber: p.phaseNumber,
      startDay: p.startDay,
      durationDays: p.durationDays,
      dependsOnPhase: p.index === phaseIndex ? nextPredPhaseNum : p.dependsOnPhase,
    }));

    if (autoCascade && nextPredPhaseNum !== null) {
      const pred = working.find((w) => w.phaseNumber === nextPredPhaseNum);
      const curr = working.find((w) => w.index === phaseIndex);
      if (pred && curr && curr.startDay < pred.startDay + pred.durationDays) {
        curr.startDay = pred.startDay + pred.durationDays;
      }
    }

    persistUpdatedPhases(
      working,
      nextPredPhaseNum !== null
        ? `Gantt : Phase ${target.phaseNumber} dépend désormais de la Phase ${nextPredPhaseNum}.`
        : `Gantt : dépendance supprimée pour la Phase ${target.phaseNumber}.`
    );
  };

  const handleAddPhase = () => {
    if (!selectedProject) return;
    const nextNum =
      resolvedPhases.reduce((m, p) => Math.max(m, p.phaseNumber), 0) + 1;
    const lastPhase = resolvedPhases[resolvedPhases.length - 1];
    const startDay = lastPhase ? lastPhase.endDay : 0;
    const newEndDay = startDay + 10;
    const newStep: ProjectExecutionStep = {
      id: `phase_${selectedProject.id}_${Date.now()}`,
      phaseNumber: nextNum,
      tradeName: 'Exécution',
      title: `Phase ${nextNum} — Nouvelle étape`,
      processDetails: 'Étape planifiée depuis le diagramme de Gantt interactif',
      duration: '10 jours',
      startDayOffset: startDay,
      startDate: addDaysToIso(baseStartIso, startDay),
      endDate: addDaysToIso(baseStartIso, newEndDay),
      dependsOnPhase: lastPhase ? lastPhase.phaseNumber : null,
      deliverable: `Livrable Phase ${nextNum}`,
      progressPct: 0,
    };

    const nextSteps = [...rawSteps, newStep];
    const maxEnd = Math.max(
      newEndDay,
      resolvedPhases.reduce((m, p) => Math.max(m, p.endDay), 0)
    );
    const nextDueIso = addDaysToIso(baseStartIso, maxEnd);
    const updatedProject: ExportableProject & { startDate?: string } = {
      ...selectedProject,
      startDate: baseStartIso,
      dueDate: nextDueIso,
      structuredSteps: nextSteps,
    };
    const syncNote = `Planning général étendu jusqu'au ${formatShortFrDate(nextDueIso)} (${maxEnd} j)`;
    setLastAutoScheduleNotice(syncNote);
    onUpdateProject(
      updatedProject,
      `Gantt : nouvelle étape « ${newStep.title} » ajoutée au planning (${syncNote}).`
    );
    onTriggerToast?.(`Nouvelle étape « ${newStep.title} » ajoutée · Échéance projet : ${formatShortFrDate(nextDueIso)}.`);
  };

  const handleResetSequentialChain = () => {
    if (!selectedProject || resolvedPhases.length === 0) return;
    let cursor = 0;
    const working = resolvedPhases.map((p, idx) => {
      const startDay = cursor;
      cursor += p.durationDays;
      return {
        index: p.index,
        startDay,
        durationDays: p.durationDays,
        dependsOnPhase: idx === 0 ? null : resolvedPhases[idx - 1].phaseNumber,
      };
    });
    persistUpdatedPhases(
      working,
      `Gantt : enchaînement séquentiel des ${working.length} phase(s) recalculé.`
    );
  };

  // Graduations temporelles
  const ticks = useMemo(() => {
    const step = scale === 'day' ? 3 : scale === 'week' ? 7 : 15;
    const result: Array<{ day: number; label: string }> = [];
    for (let d = 0; d <= totalHorizonDays; d += step) {
      result.push({
        day: d,
        label:
          scale === 'week'
            ? `S${Math.floor(d / 7) + 1} · ${formatShortFrDate(addDaysToIso(baseStartIso, d))}`
            : formatShortFrDate(addDaysToIso(baseStartIso, d)),
      });
    }
    return result;
  }, [scale, totalHorizonDays, baseStartIso]);

  const minPhaseStartDay = useMemo(
    () => (resolvedPhases.length > 0 ? Math.min(...resolvedPhases.map((p) => p.startDay)) : 0),
    [resolvedPhases]
  );
  const maxPhaseEndDay = useMemo(
    () => resolvedPhases.reduce((m, p) => Math.max(m, p.endDay), 0),
    [resolvedPhases]
  );
  const totalProjectDurationDays = Math.max(0, maxPhaseEndDay - minPhaseStartDay);
  const dependencyLinksCount = resolvedPhases.filter((p) => p.dependsOnPhase !== null).length;
  const conflictsCount = resolvedPhases.filter((p) => p.hasConflict).length;

  // Helpers pour les minuteurs temps réel des phases actives
  const getPhaseTimerKey = (phaseNumber: number) =>
    `${selectedProject?.id || 'none'}::P${phaseNumber}`;

  const getElapsedSecondsForPhase = (phaseNumber: number): number => {
    const entry = phaseTimers[getPhaseTimerKey(phaseNumber)];
    if (!entry) return 0;
    const liveDelta =
      entry.runningStartedAt !== null
        ? Math.max(0, Math.floor((nowMs - entry.runningStartedAt) / 1000))
        : 0;
    return entry.accumulatedSeconds + liveDelta;
  };

  const getEstimatedHoursForPhase = (phase: ResolvedGanttPhase): number => {
    const entry = phaseTimers[getPhaseTimerKey(phase.phaseNumber)];
    if (entry?.estimatedHoursOverride && entry.estimatedHoursOverride > 0) {
      return entry.estimatedHoursOverride;
    }
    return Math.max(1, phase.durationDays * 8);
  };

  const handleTogglePhaseTimer = (phase: ResolvedGanttPhase) => {
    if (!selectedProject) return;
    const key = getPhaseTimerKey(phase.phaseNumber);
    const now = Date.now();
    setNowMs(now);
    setPhaseTimers((prev) => {
      const existing: PhaseTimerEntry = prev[key] || {
        accumulatedSeconds: 0,
        runningStartedAt: null,
        runningCollaborator: null,
        collaboratorSeconds: {},
      };

      if (existing.runningStartedAt !== null) {
        const delta = Math.max(0, Math.floor((now - existing.runningStartedAt) / 1000));
        const activeCollab = existing.runningCollaborator || selectedCollaborator;
        const nextCollabMap = {
          ...existing.collaboratorSeconds,
          [activeCollab]: (existing.collaboratorSeconds[activeCollab] || 0) + delta,
        };
        onTriggerToast?.(
          `Minuteur mis en pause sur « ${phase.title} » (+${formatSecondsHMS(delta)} pour ${activeCollab}).`
        );
        return {
          ...prev,
          [key]: {
            ...existing,
            accumulatedSeconds: existing.accumulatedSeconds + delta,
            runningStartedAt: null,
            runningCollaborator: null,
            collaboratorSeconds: nextCollabMap,
          },
        };
      }

      onTriggerToast?.(
        `Minuteur temps réel démarré sur « ${phase.title} » (${selectedCollaborator}).`
      );
      return {
        ...prev,
        [key]: {
          ...existing,
          runningStartedAt: now,
          runningCollaborator: selectedCollaborator,
        },
      };
    });
  };

  const handleAddQuickTimeToPhase = (phase: ResolvedGanttPhase, addMinutes: number) => {
    if (!selectedProject) return;
    const key = getPhaseTimerKey(phase.phaseNumber);
    const addSec = addMinutes * 60;
    setPhaseTimers((prev) => {
      const existing: PhaseTimerEntry = prev[key] || {
        accumulatedSeconds: 0,
        runningStartedAt: null,
        runningCollaborator: null,
        collaboratorSeconds: {},
      };
      return {
        ...prev,
        [key]: {
          ...existing,
          accumulatedSeconds: existing.accumulatedSeconds + addSec,
          collaboratorSeconds: {
            ...existing.collaboratorSeconds,
            [selectedCollaborator]:
              (existing.collaboratorSeconds[selectedCollaborator] || 0) + addSec,
          },
        },
      };
    });
    onTriggerToast?.(
      `+${addMinutes} min enregistrées pour ${selectedCollaborator} sur « ${phase.title} ».`
    );
  };

  const handleResetPhaseTimer = (phase: ResolvedGanttPhase) => {
    if (!selectedProject) return;
    const key = getPhaseTimerKey(phase.phaseNumber);
    setPhaseTimers((prev) => {
      const existing = prev[key];
      return {
        ...prev,
        [key]: {
          accumulatedSeconds: 0,
          runningStartedAt: null,
          runningCollaborator: null,
          estimatedHoursOverride: existing?.estimatedHoursOverride,
          collaboratorSeconds: {},
        },
      };
    });
    onTriggerToast?.(`Minuteur réinitialisé pour « ${phase.title} ».`);
  };

  const handleUpdateEstimatedHours = (phase: ResolvedGanttPhase, rawHours: string) => {
    if (!selectedProject) return;
    const parsed = Math.max(1, Math.min(2000, Number(rawHours) || phase.durationDays * 8));
    const key = getPhaseTimerKey(phase.phaseNumber);
    setPhaseTimers((prev) => {
      const existing: PhaseTimerEntry = prev[key] || {
        accumulatedSeconds: 0,
        runningStartedAt: null,
        runningCollaborator: null,
        collaboratorSeconds: {},
      };
      return {
        ...prev,
        [key]: {
          ...existing,
          estimatedHoursOverride: parsed,
        },
      };
    });
  };

  const activePhases = useMemo(
    () => resolvedPhases.filter((p) => p.progressPct < 100),
    [resolvedPhases]
  );

  const timerSummary = useMemo(() => {
    let totalEstimatedHours = 0;
    let totalElapsedSeconds = 0;
    let runningCount = 0;
    activePhases.forEach((p) => {
      const key = getPhaseTimerKey(p.phaseNumber);
      const entry = phaseTimers[key];
      totalEstimatedHours += getEstimatedHoursForPhase(p);
      totalElapsedSeconds += getElapsedSecondsForPhase(p.phaseNumber);
      if (entry?.runningStartedAt !== null && entry?.runningStartedAt !== undefined) {
        runningCount += 1;
      }
    });
    const ratioPct =
      totalEstimatedHours > 0
        ? Math.round((totalElapsedSeconds / (totalEstimatedHours * 3600)) * 100)
        : 0;
    return {
      totalEstimatedHours,
      totalElapsedSeconds,
      runningCount,
      ratioPct,
    };
  }, [activePhases, phaseTimers, nowMs, selectedProject?.id]);

  const handleExportCurrentProjectGanttPdf = () => {
    if (!selectedProject) return;
    const overallStartIso = addDaysToIso(baseStartIso, minPhaseStartDay);
    const overallEndIso = addDaysToIso(baseStartIso, maxPhaseEndDay);
    const fileName = exportInteractiveProjectGanttToPDF({
      project: selectedProject,
      phases: resolvedPhases.map((ph) => ({
        phaseNumber: ph.phaseNumber,
        title: ph.title,
        tradeName: ph.tradeName,
        startDay: ph.startDay,
        durationDays: ph.durationDays,
        endDay: ph.endDay,
        startDateIso: addDaysToIso(baseStartIso, ph.startDay),
        endDateIso: addDaysToIso(baseStartIso, ph.endDay),
        progressPct: ph.progressPct,
        dependsOnPhase: ph.dependsOnPhase,
        isCritical: ph.isCritical,
        hasConflict: ph.hasConflict,
        estimatedHours: getEstimatedHoursForPhase(ph),
        loggedSeconds: getElapsedSecondsForPhase(ph.phaseNumber),
      })),
      totalDurationDays: Math.max(1, totalProjectDurationDays),
      overallStartIso,
      overallEndIso,
      companyName,
      companyLogo,
      currency,
      customization: docCustomization,
    });
    onTriggerToast?.(
      `Planning Gantt complet exporté en PDF (${fileName}) pour « ${selectedProject.name} ».`
    );
  };

  const handleExportAllPortfolioGanttA3Pdf = () => {
    if (projects.length === 0) return;
    exportFullGanttScheduleToA3PDF({
      projects,
      companyName,
      companyLogo,
      currency,
      customization: docCustomization,
    });
    onTriggerToast?.(
      `Planning directeur multi-projets exporté en PDF A3 Paysage (${projects.length} projet(s)).`
    );
  };

  return (
    <section
      data-testid="interactive-projects-gantt-widget"
      aria-label="Diagramme de Gantt interactif des projets avec dépendances et glisser-déposer"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      {/* En-tête */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Route className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
            <span>Planning Gantt Interactif — Dépendances &amp; Durées par Glisser-Déposer</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
            <span>Glissez le bord gauche (début) ou droit (fin) d&apos;une phase, ou déplacez la barre complète</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-blue-700 dark:text-sky-300 font-semibold">
              Planning général auto-synchronisé ({totalProjectDurationDays} jour(s))
            </span>
          </p>
        </div>

        {/* Contrôles */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            data-testid="interactive-gantt-project-select"
            value={selectedProject?.id || ''}
            onChange={(e) => {
              setSelectedProjectId(e.target.value);
              setEditingPhaseIndex(null);
              setLastAutoScheduleNotice(null);
            }}
            aria-label="Sélectionner le projet à planifier dans le Gantt"
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white max-w-[260px] truncate cursor-pointer"
          >
            {projects.length === 0 ? (
              <option value="">Aucun projet disponible</option>
            ) : (
              projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.progress}%)
                </option>
              ))
            )}
          </select>

          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'day', label: 'Jours' },
                { id: 'week', label: 'Semaines' },
                { id: 'month', label: 'Mois' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScale(opt.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  scale === opt.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowDependencies((v) => !v)}
            aria-pressed={showDependencies}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              showDependencies
                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-sky-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>Dépendances ({dependencyLinksCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setAutoCascade((v) => !v)}
            aria-pressed={autoCascade}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              autoCascade
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
            title="Décaler automatiquement les phases dépendantes lorsqu'une phase précédente est prolongée"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Cascade auto : {autoCascade ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={handleAddPhase}
            disabled={!selectedProject}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter phase</span>
          </button>

          <button
            type="button"
            onClick={handleResetSequentialChain}
            disabled={!selectedProject || resolvedPhases.length === 0}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-slate-700 dark:text-slate-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            title="Réaligner séquentiellement les phases selon leurs durées actuelles"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réaligner</span>
          </button>

          <button
            type="button"
            data-testid="interactive-gantt-export-pdf-btn"
            onClick={handleExportCurrentProjectGanttPdf}
            disabled={!selectedProject || resolvedPhases.length === 0}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            title="Générer une vue PDF exportable du planning complet de ce projet (barres Gantt, dépendances, chemin critique et temps)"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Exporter Planning PDF</span>
          </button>

          {projects.length > 1 && (
            <button
              type="button"
              data-testid="interactive-gantt-export-portfolio-a3-pdf-btn"
              onClick={handleExportAllPortfolioGanttA3Pdf}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              title="Exporter l'ensemble du portefeuille projets au format PDF A3 Paysage"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Portefeuille A3 PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Bandeau résumé projet sélectionné */}
      {selectedProject ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-900 dark:text-white">
                {selectedProject.name}
              </span>
              <span aria-hidden="true">·</span>
              <span>Client : {selectedProject.clientName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Budget : {formatCurrency(selectedProject.budget, currency)}
              </span>
              <span aria-hidden="true">·</span>
              <span
                data-testid="gantt-overall-project-schedule-span"
                className="inline-flex items-center gap-1 font-mono tabular-nums font-semibold text-blue-700 dark:text-sky-300"
              >
                <Calendar className="w-3.5 h-3.5 text-blue-500" />
                {formatShortFrDate(addDaysToIso(baseStartIso, minPhaseStartDay))} →{' '}
                {formatShortFrDate(addDaysToIso(baseStartIso, maxPhaseEndDay))}
              </span>
              {lastAutoScheduleNotice && (
                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  · {lastAutoScheduleNotice}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={highlightCritical}
                  onChange={(e) => setHighlightCritical(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-rose-600"
                />
                <span>Chemin critique</span>
              </label>

              {conflictsCount > 0 ? (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{conflictsCount} chevauchement(s) de dépendance</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Dépendances cohérentes</span>
                </span>
              )}
            </div>
          </div>

          {/* Éditeur rapide de dates exactes lorsqu'une phase est sélectionnée */}
          {editingPhaseIndex !== null && resolvedPhases[editingPhaseIndex] && (() => {
            const targetPhase = resolvedPhases[editingPhaseIndex];
            const phaseStartIso = addDaysToIso(baseStartIso, targetPhase.startDay);
            const phaseEndIso = addDaysToIso(baseStartIso, targetPhase.endDay);
            return (
              <div
                data-testid="gantt-inline-date-editor"
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-950/30 text-xs"
              >
                <div className="font-semibold text-slate-900 dark:text-white">
                  Ajustement précis — P{targetPhase.phaseNumber} : {targetPhase.title}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    <span>Début :</span>
                    <input
                      type="date"
                      value={phaseStartIso}
                      onChange={(e) =>
                        handleManualPhaseDatesChange(
                          targetPhase.index,
                          e.target.value,
                          phaseEndIso < e.target.value
                            ? addDaysToIso(e.target.value, 1)
                            : phaseEndIso
                        )
                      }
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    <span>Fin :</span>
                    <input
                      type="date"
                      min={addDaysToIso(phaseStartIso, 1)}
                      value={phaseEndIso}
                      onChange={(e) =>
                        handleManualPhaseDatesChange(
                          targetPhase.index,
                          phaseStartIso,
                          e.target.value
                        )
                      }
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditingPhaseIndex(null)}
                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Zone Gantt split : Colonne Phases & Dépendances (gauche) + Timeline Drag & Drop (droite) */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/40 dark:bg-slate-950/40">
            <div className="grid grid-cols-1 lg:grid-cols-12">
              {/* Colonne gauche : Liste des phases & sélecteur de dépendance */}
              <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <div className="h-10 px-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <span>Étapes &amp; Phases ({resolvedPhases.length})</span>
                  <span>Dépendance / Durée</span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {resolvedPhases.map((phase) => {
                    const isActiveDrag = dragState?.phaseIndex === phase.index;
                    return (
                      <div
                        key={`${selectedProject.id}_row_${phase.phaseNumber}_${phase.index}`}
                        style={{ height: ROW_HEIGHT }}
                        className={`px-3.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                          isActiveDrag
                            ? 'bg-blue-50/70 dark:bg-blue-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            <span className="font-mono tabular-nums text-slate-400 mr-1.5">
                              P{phase.phaseNumber}
                            </span>
                            {phase.title}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate font-mono tabular-nums">
                            <span>
                              {formatShortFrDate(addDaysToIso(baseStartIso, phase.startDay))} →{' '}
                              {formatShortFrDate(addDaysToIso(baseStartIso, phase.endDay))}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{phase.progressPct}%</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingPhaseIndex((cur) =>
                                cur === phase.index ? null : phase.index
                              )
                            }
                            title="Éditer précisément les dates de début et de fin"
                            className={`p-1 rounded border transition-colors cursor-pointer ${
                              editingPhaseIndex === phase.index
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600'
                            }`}
                          >
                            <Calendar className="w-3 h-3" />
                          </button>
                          {phase.progressPct < 100 && (() => {
                            const tEntry = phaseTimers[getPhaseTimerKey(phase.phaseNumber)];
                            const isRunning = tEntry?.runningStartedAt !== null && tEntry?.runningStartedAt !== undefined;
                            return (
                              <button
                                type="button"
                                data-testid={`gantt-inline-timer-btn-${phase.phaseNumber}`}
                                onClick={() => handleTogglePhaseTimer(phase)}
                                title={
                                  isRunning
                                    ? `Mettre en pause le minuteur (${formatSecondsHMS(getElapsedSecondsForPhase(phase.phaseNumber))})`
                                    : `Démarrer le minuteur temps réel (${selectedCollaborator})`
                                }
                                className={`p-1 rounded border transition-colors cursor-pointer ${
                                  isRunning
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600'
                                }`}
                              >
                                {isRunning ? (
                                  <Pause className="w-3 h-3" />
                                ) : (
                                  <Play className="w-3 h-3" />
                                )}
                              </button>
                            );
                          })()}
                          <select
                            aria-label={`Prédécesseur de la phase ${phase.phaseNumber}`}
                            value={phase.dependsOnPhase === null ? '' : String(phase.dependsOnPhase)}
                            onChange={(e) =>
                              handleChangeDependency(
                                phase.index,
                                e.target.value ? Number(e.target.value) : null
                              )
                            }
                            className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-mono text-slate-700 dark:text-slate-300 cursor-pointer max-w-[84px]"
                          >
                            <option value="">Libre</option>
                            {resolvedPhases
                              .filter((other) => other.phaseNumber !== phase.phaseNumber)
                              .map((other) => (
                                <option key={other.phaseNumber} value={other.phaseNumber}>
                                  Après P{other.phaseNumber}
                                </option>
                              ))}
                          </select>
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-700 dark:text-slate-300 w-9 text-right">
                            {phase.durationDays}j
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Colonne droite : Timeline scrollable avec barres déplaçables/redimensionnables et flèches SVG */}
              <div
                ref={timelineRef}
                className="lg:col-span-8 overflow-x-auto select-none"
              >
                <div style={{ width: chartWidthPx }} className="relative">
                  {/* En-tête des graduations temporelles */}
                  <div className="h-10 border-b border-slate-200 dark:border-slate-800 relative bg-slate-50 dark:bg-slate-950/70">
                    {ticks.map((tick) => (
                      <div
                        key={tick.day}
                        style={{ left: tick.day * dayWidthPx }}
                        className="absolute top-0 bottom-0 border-l border-slate-200/80 dark:border-slate-800 pl-1.5 flex items-center text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap"
                      >
                        {tick.label}
                      </div>
                    ))}
                  </div>

                  {/* Corps des barres + grille verticale + calque SVG des dépendances */}
                  <div
                    className="relative"
                    style={{ height: Math.max(ROW_HEIGHT, resolvedPhases.length * ROW_HEIGHT) }}
                  >
                    {/* Lignes de grille verticales */}
                    {ticks.map((tick) => (
                      <div
                        key={`grid_${tick.day}`}
                        style={{ left: tick.day * dayWidthPx }}
                        className="absolute top-0 bottom-0 border-l border-slate-200/50 dark:border-slate-800/50 pointer-events-none"
                      />
                    ))}

                    {/* Lignes horizontales */}
                    {resolvedPhases.map((phase) => (
                      <div
                        key={`bgrow_${phase.index}`}
                        style={{ top: phase.index * ROW_HEIGHT, height: ROW_HEIGHT }}
                        className="absolute left-0 right-0 border-b border-slate-100 dark:border-slate-800/60 pointer-events-none"
                      />
                    ))}

                    {/* Calque SVG des flèches de dépendances */}
                    {showDependencies && (
                      <svg
                        width={chartWidthPx}
                        height={Math.max(ROW_HEIGHT, resolvedPhases.length * ROW_HEIGHT)}
                        className="absolute inset-0 pointer-events-none z-10 overflow-visible"
                      >
                        <defs>
                          <marker
                            id="gantt-arrow-normal"
                            markerWidth="7"
                            markerHeight="7"
                            refX="6"
                            refY="3.5"
                            orient="auto"
                          >
                            <polygon points="0 0, 7 3.5, 0 7" fill="#6366F1" />
                          </marker>
                          <marker
                            id="gantt-arrow-critical"
                            markerWidth="7"
                            markerHeight="7"
                            refX="6"
                            refY="3.5"
                            orient="auto"
                          >
                            <polygon points="0 0, 7 3.5, 0 7" fill="#DC2626" />
                          </marker>
                          <marker
                            id="gantt-arrow-conflict"
                            markerWidth="7"
                            markerHeight="7"
                            refX="6"
                            refY="3.5"
                            orient="auto"
                          >
                            <polygon points="0 0, 7 3.5, 0 7" fill="#D97706" />
                          </marker>
                        </defs>

                        {resolvedPhases.map((succ) => {
                          if (succ.dependsOnPhase === null) return null;
                          const pred = resolvedPhases.find(
                            (p) => p.phaseNumber === succ.dependsOnPhase
                          );
                          if (!pred) return null;

                          const x1 = pred.endDay * dayWidthPx;
                          const y1 = pred.index * ROW_HEIGHT + ROW_HEIGHT / 2;
                          const x2 = succ.startDay * dayWidthPx;
                          const y2 = succ.index * ROW_HEIGHT + ROW_HEIGHT / 2;

                          const isCritLink =
                            highlightCritical && pred.isCritical && succ.isCritical;
                          const strokeColor = succ.hasConflict
                            ? '#D97706'
                            : isCritLink
                              ? '#DC2626'
                              : '#6366F1';
                          const markerId = succ.hasConflict
                            ? 'url(#gantt-arrow-conflict)'
                            : isCritLink
                              ? 'url(#gantt-arrow-critical)'
                              : 'url(#gantt-arrow-normal)';

                          const midX = x2 >= x1 + 14 ? (x1 + x2) / 2 : x1 + 14;
                          const dPath =
                            x2 >= x1 + 14
                              ? `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2 - 2} ${y2}`
                              : `M ${x1} ${y1} L ${x1 + 12} ${y1} L ${x1 + 12} ${(y1 + y2) / 2} L ${Math.max(4, x2 - 12)} ${(y1 + y2) / 2} L ${Math.max(4, x2 - 12)} ${y2} L ${x2 - 2} ${y2}`;

                          return (
                            <path
                              key={`dep_${pred.phaseNumber}_${succ.phaseNumber}`}
                              d={dPath}
                              fill="none"
                              stroke={strokeColor}
                              strokeWidth={isCritLink ? 2 : 1.5}
                              strokeDasharray={succ.hasConflict ? '4 3' : undefined}
                              markerEnd={markerId}
                            />
                          );
                        })}
                      </svg>
                    )}

                    {/* Repère vertical « Aujourd'hui » */}
                    {todayOffsetDays >= 0 && todayOffsetDays <= totalHorizonDays && (
                      <div
                        style={{ left: todayOffsetDays * dayWidthPx }}
                        className="absolute top-0 bottom-0 border-l-2 border-emerald-500/80 pointer-events-none z-10"
                      >
                        <span className="absolute -top-0.5 left-1 px-1 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-mono font-bold whitespace-nowrap">
                          Aujourd&apos;hui
                        </span>
                      </div>
                    )}

                    {/* Repère vertical « Échéance projet » */}
                    {projectDueOffsetDays !== null &&
                      projectDueOffsetDays >= 0 &&
                      projectDueOffsetDays <= totalHorizonDays && (
                        <div
                          style={{ left: projectDueOffsetDays * dayWidthPx }}
                          className="absolute top-0 bottom-0 border-l-2 border-dashed border-rose-500/80 pointer-events-none z-10"
                        >
                          <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-rose-600 text-white text-[9px] font-mono font-bold whitespace-nowrap">
                            Échéance
                          </span>
                        </div>
                      )}

                    {/* Barres interactives de phase avec poignées début (gauche), corps (déplacement) et fin (droite) */}
                    {resolvedPhases.map((phase) => {
                      const leftPx = phase.startDay * dayWidthPx;
                      const widthPx = Math.max(36, phase.durationDays * dayWidthPx);
                      const isDraggingThis = dragState?.phaseIndex === phase.index;

                      const barStyleClass = phase.hasConflict
                        ? 'bg-amber-600 dark:bg-amber-500 text-white'
                        : highlightCritical && phase.isCritical
                          ? 'bg-rose-600 dark:bg-rose-500 text-white'
                          : phase.progressPct >= 100
                            ? 'bg-emerald-600 dark:bg-emerald-500 text-white'
                            : 'bg-blue-600 dark:bg-sky-500 text-white';

                      const deltaStart = isDraggingThis
                        ? dragState.currentStartDay - dragState.initialStartDay
                        : 0;
                      const deltaEnd = isDraggingThis
                        ? dragState.currentStartDay +
                          dragState.currentDurationDays -
                          (dragState.initialStartDay + dragState.initialDurationDays)
                        : 0;

                      return (
                        <div
                          key={`bar_${phase.index}`}
                          data-testid={`gantt-phase-bar-${phase.phaseNumber}`}
                          style={{
                            top: phase.index * ROW_HEIGHT + 12,
                            left: leftPx,
                            width: widthPx,
                            height: ROW_HEIGHT - 24,
                          }}
                          onPointerDown={(e) => {
                            if ((e.target as HTMLElement).dataset.resizeHandle === 'true') return;
                            e.preventDefault();
                            setDragState({
                              mode: 'move',
                              phaseIndex: phase.index,
                              startClientX: e.clientX,
                              initialStartDay: phase.startDay,
                              initialDurationDays: phase.durationDays,
                              currentStartDay: phase.startDay,
                              currentDurationDays: phase.durationDays,
                            });
                          }}
                          title={`${phase.title} · ${formatShortFrDate(addDaysToIso(baseStartIso, phase.startDay))} → ${formatShortFrDate(addDaysToIso(baseStartIso, phase.endDay))} (${phase.durationDays} j) · Glissez les bords gauche/droit pour ajuster début/fin`}
                          className={`absolute z-20 rounded-md flex items-center justify-between px-3.5 text-[11px] font-medium cursor-grab active:cursor-grabbing transition-shadow ${barStyleClass} ${
                            isDraggingThis
                              ? 'ring-2 ring-slate-900 dark:ring-white shadow-lg z-30'
                              : 'shadow-2xs hover:shadow-md'
                          }`}
                        >
                          {/* Barre d'avancement interne */}
                          <div
                            style={{ width: `${phase.progressPct}%` }}
                            className="absolute inset-y-0 left-0 bg-black/15 rounded-l-md pointer-events-none"
                          />

                          {/* Poignée gauche : glisser-déposer la date de DÉBUT */}
                          <div
                            data-resize-handle="true"
                            data-resize-edge="start"
                            data-testid={`gantt-phase-resize-start-handle-${phase.phaseNumber}`}
                            role="slider"
                            aria-label={`Modifier la date de début de la phase ${phase.phaseNumber} par glisser-déposer`}
                            aria-valuemin={0}
                            aria-valuemax={Math.max(0, phase.endDay - 1)}
                            aria-valuenow={phase.startDay}
                            tabIndex={0}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              setDragState({
                                mode: 'resize-start',
                                phaseIndex: phase.index,
                                startClientX: e.clientX,
                                initialStartDay: phase.startDay,
                                initialDurationDays: phase.durationDays,
                                currentStartDay: phase.startDay,
                                currentDurationDays: phase.durationDays,
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                                e.preventDefault();
                                const delta = e.key === 'ArrowRight' ? 1 : -1;
                                const fixedEnd = phase.startDay + phase.durationDays;
                                const nextStart = Math.max(
                                  0,
                                  Math.min(fixedEnd - 1, phase.startDay + delta)
                                );
                                const nextDur = Math.max(1, fixedEnd - nextStart);
                                const working = resolvedPhases.map((p) => ({
                                  index: p.index,
                                  startDay: p.index === phase.index ? nextStart : p.startDay,
                                  durationDays: p.index === phase.index ? nextDur : p.durationDays,
                                  dependsOnPhase: p.dependsOnPhase,
                                }));
                                persistUpdatedPhases(
                                  working,
                                  `Gantt : début de « ${phase.title} » déplacé au ${formatShortFrDate(addDaysToIso(baseStartIso, nextStart))}`
                                );
                              }
                            }}
                            title="Glisser pour avancer ou reculer la date de début de cette phase"
                            className="absolute left-0 top-0 bottom-0 w-3 cursor-ew-resize flex items-center justify-center rounded-l-md bg-black/20 hover:bg-black/40 transition-colors z-20"
                          >
                            <span className="w-0.5 h-3.5 bg-white/90 rounded-full pointer-events-none" />
                          </div>

                          <div className="relative z-10 flex items-center gap-1.5 min-w-0 px-1">
                            <GripHorizontal className="w-3 h-3 opacity-75 shrink-0" />
                            <span className="truncate font-semibold">
                              P{phase.phaseNumber} · {phase.durationDays}j
                            </span>
                          </div>

                          {/* Poignée droite : glisser-déposer la date de FIN */}
                          <div
                            data-resize-handle="true"
                            data-resize-edge="end"
                            data-testid={`gantt-phase-resize-handle-${phase.phaseNumber}`}
                            role="slider"
                            aria-label={`Modifier la date de fin de la phase ${phase.phaseNumber} par glisser-déposer`}
                            aria-valuemin={1}
                            aria-valuemax={365}
                            aria-valuenow={phase.durationDays}
                            tabIndex={0}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              setDragState({
                                mode: 'resize-end',
                                phaseIndex: phase.index,
                                startClientX: e.clientX,
                                initialStartDay: phase.startDay,
                                initialDurationDays: phase.durationDays,
                                currentStartDay: phase.startDay,
                                currentDurationDays: phase.durationDays,
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                                e.preventDefault();
                                const delta = e.key === 'ArrowRight' ? 1 : -1;
                                const nextDur = Math.max(1, Math.min(365, phase.durationDays + delta));
                                const working = resolvedPhases.map((p) => ({
                                  index: p.index,
                                  startDay: p.startDay,
                                  durationDays: p.index === phase.index ? nextDur : p.durationDays,
                                  dependsOnPhase: p.dependsOnPhase,
                                }));
                                persistUpdatedPhases(
                                  working,
                                  `Gantt : fin de « ${phase.title} » déplacée (${nextDur} jour(s))`
                                );
                              }
                            }}
                            title="Glisser pour avancer ou repousser la date de fin de cette phase"
                            className="absolute right-0 top-0 bottom-0 w-3 cursor-ew-resize flex items-center justify-center rounded-r-md bg-black/20 hover:bg-black/40 transition-colors z-20"
                          >
                            <span className="w-0.5 h-3.5 bg-white/90 rounded-full pointer-events-none" />
                          </div>

                          {/* Infobulle flottante en direct pendant le glisser-déposer */}
                          {isDraggingThis && (
                            <div className="absolute -top-9 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded bg-slate-900 text-white font-mono tabular-nums text-[10px] whitespace-nowrap shadow-lg pointer-events-none z-40">
                              {formatShortFrDate(addDaysToIso(baseStartIso, dragState.currentStartDay))}{' '}
                              →{' '}
                              {formatShortFrDate(
                                addDaysToIso(
                                  baseStartIso,
                                  dragState.currentStartDay + dragState.currentDurationDays
                                )
                              )}{' '}
                              ({dragState.currentDurationDays}j
                              {dragState.mode === 'resize-start' && deltaStart !== 0
                                ? ` · début ${deltaStart > 0 ? `+${deltaStart}` : deltaStart}j`
                                : dragState.mode === 'resize-end' && deltaEnd !== 0
                                  ? ` · fin ${deltaEnd > 0 ? `+${deltaEnd}` : deltaEnd}j`
                                  : dragState.mode === 'move' && deltaStart !== 0
                                    ? ` · ${deltaStart > 0 ? `+${deltaStart}` : deltaStart}j`
                                    : ''}
                              )
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Légende discrète */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-rose-600 inline-block" />
                <span>Chemin critique</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-blue-600 inline-block" />
                <span>Phase standard</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-emerald-600 inline-block" />
                <span>Phase achevée (100%)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-amber-600 inline-block" />
                <span>Chevauchement de dépendance</span>
              </span>
            </div>
            <span className="font-mono tabular-nums">
              {resolvedPhases.length} phase(s) · {dependencyLinksCount} lien(s) de dépendance
            </span>
          </div>

          {/* Panneau Minuteur Temps Réel par Phase Active — Temps Estimé vs Temps Passé Collaborateurs */}
          <div
            data-testid="gantt-realtime-phase-timers-panel"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-4"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Timer className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    Minuteur Temps Réel des Phases Actives — Temps Estimé vs Temps Passé
                  </span>
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Chronométrez le temps réel consacré par chaque collaborateur sur les phases en cours (&lt; 100%) et comparez-le aux heures estimées (8 h / jour par défaut, ajustables).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <Users className="w-3.5 h-3.5 text-slate-400" />
                  <span>Collaborateur actif :</span>
                  <select
                    data-testid="gantt-timer-collaborator-select"
                    value={selectedCollaborator}
                    onChange={(e) => setSelectedCollaborator(e.target.value)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer"
                  >
                    {collaboratorOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {/* Synthèse KPI Temps Estimé vs Passé */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Phases actives</div>
                <div className="font-mono font-bold tabular-nums text-base text-slate-900 dark:text-white mt-0.5">
                  {activePhases.length}{' '}
                  <span className="text-[11px] font-normal text-slate-500">
                    ({timerSummary.runningCount} en cours)
                  </span>
                </div>
              </div>
              <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Temps estimé total</div>
                <div className="font-mono font-bold tabular-nums text-base text-slate-900 dark:text-white mt-0.5">
                  {timerSummary.totalEstimatedHours} h
                </div>
              </div>
              <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Temps passé cumulé</div>
                <div className="font-mono font-bold tabular-nums text-base text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {formatSecondsHMS(timerSummary.totalElapsedSeconds)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Consommation budget temps</div>
                <div
                  className={`font-mono font-bold tabular-nums text-base mt-0.5 ${
                    timerSummary.ratioPct > 100
                      ? 'text-rose-600 dark:text-rose-400'
                      : timerSummary.ratioPct >= 85
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-blue-600 dark:text-sky-400'
                  }`}
                >
                  {timerSummary.ratioPct}%
                </div>
              </div>
            </div>

            {activePhases.length === 0 ? (
              <div className="py-5 text-center text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                Toutes les phases de ce projet sont achevées à 100%.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activePhases.map((phase) => {
                  const key = getPhaseTimerKey(phase.phaseNumber);
                  const entry = phaseTimers[key];
                  const isRunning =
                    entry?.runningStartedAt !== null && entry?.runningStartedAt !== undefined;
                  const elapsedSec = getElapsedSecondsForPhase(phase.phaseNumber);
                  const estimatedHours = getEstimatedHoursForPhase(phase);
                  const estimatedSec = estimatedHours * 3600;
                  const pctConsumed =
                    estimatedSec > 0 ? Math.round((elapsedSec / estimatedSec) * 100) : 0;
                  const isOverBudget = elapsedSec > estimatedSec;
                  const isNearBudget = !isOverBudget && pctConsumed >= 85;
                  const remainingSec = estimatedSec - elapsedSec;

                  // Ventilation par collaborateur (incluant session en cours)
                  const collabTotals: Record<string, number> = {
                    ...(entry?.collaboratorSeconds || {}),
                  };
                  if (isRunning && entry?.runningStartedAt) {
                    const activeCollab = entry.runningCollaborator || selectedCollaborator;
                    const liveDelta = Math.max(
                      0,
                      Math.floor((nowMs - entry.runningStartedAt) / 1000)
                    );
                    collabTotals[activeCollab] = (collabTotals[activeCollab] || 0) + liveDelta;
                  }
                  const collabEntries = Object.entries(collabTotals).filter(([, sec]) => sec > 0);

                  return (
                    <div
                      key={`timer_card_${key}`}
                      data-testid={`gantt-phase-timer-card-${phase.phaseNumber}`}
                      className={`p-3.5 rounded-lg border transition-colors ${
                        isRunning
                          ? 'border-emerald-400 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/20'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[11px] text-slate-500 dark:text-slate-400">
                              P{phase.phaseNumber}
                            </span>
                            <span className="font-semibold text-xs text-slate-900 dark:text-white truncate">
                              {phase.title}
                            </span>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              · {phase.tradeName} ({phase.progressPct}%)
                            </span>
                            {isRunning && (
                              <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono font-semibold text-[10px]">
                                EN COURS · {entry?.runningCollaborator || selectedCollaborator}
                              </span>
                            )}
                          </div>

                          {/* Barre de comparaison Temps Passé vs Temps Estimé */}
                          <div className="flex items-center gap-2.5 pt-1">
                            <div className="flex-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                              <div
                                style={{ width: `${Math.min(100, pctConsumed)}%` }}
                                className={`h-full rounded-full transition-all duration-300 ${
                                  isOverBudget
                                    ? 'bg-rose-600'
                                    : isNearBudget
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-600'
                                }`}
                              />
                            </div>
                            <span
                              className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                                isOverBudget
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : isNearBudget
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {pctConsumed}% ·{' '}
                              {isOverBudget
                                ? `Dépassement +${formatHoursShort(Math.abs(remainingSec))}`
                                : `Reste ${formatHoursShort(remainingSec)}`}
                            </span>
                          </div>

                          {/* Ventilation collaborateurs */}
                          {collabEntries.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <Clock className="w-3 h-3 shrink-0" />
                              {collabEntries.map(([name, sec]) => (
                                <span
                                  key={name}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono tabular-nums text-[10px]"
                                >
                                  {name}: {formatSecondsHMS(sec)}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Horloge live + Estimation éditable + Contrôles */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-right">
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Temps passé
                            </div>
                            <div
                              data-testid={`gantt-phase-timer-clock-${phase.phaseNumber}`}
                              className={`font-mono font-bold tabular-nums text-sm ${
                                isRunning
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {formatSecondsHMS(elapsedSec)}
                            </div>
                          </div>

                          <label className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col">
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">
                              Estimé (h)
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={2000}
                              value={estimatedHours}
                              onChange={(e) => handleUpdateEstimatedHours(phase, e.target.value)}
                              aria-label={`Temps estimé en heures pour la phase ${phase.phaseNumber}`}
                              className="w-16 bg-transparent font-mono font-bold tabular-nums text-xs text-slate-900 dark:text-white focus:outline-none"
                            />
                          </label>

                          <button
                            type="button"
                            data-testid={`gantt-phase-timer-toggle-${phase.phaseNumber}`}
                            onClick={() => handleTogglePhaseTimer(phase)}
                            className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                              isRunning
                                ? 'bg-amber-600 hover:bg-amber-500 text-white'
                                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            }`}
                          >
                            {isRunning ? (
                              <>
                                <Pause className="w-3.5 h-3.5" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5" />
                                <span>Démarrer</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleAddQuickTimeToPhase(phase, 30)}
                            title="Ajouter rapidement 30 minutes pointées par le collaborateur actif"
                            className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-mono text-[11px] font-semibold cursor-pointer"
                          >
                            +30m
                          </button>

                          <button
                            type="button"
                            onClick={() => handleResetPhaseTimer(phase)}
                            disabled={elapsedSec === 0 && !isRunning}
                            title="Réinitialiser le chronomètre de cette phase"
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-slate-500 dark:text-slate-400 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Créez un premier projet pour visualiser et ajuster ses phases dans le diagramme de Gantt interactif.
        </div>
      )}
    </section>
  );
};
