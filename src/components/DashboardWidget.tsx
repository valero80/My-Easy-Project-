import React, { useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  FolderKanban,
  LayoutGrid,
  Columns3,
  AlertTriangle,
  X,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Wallet,
  GripVertical,
  Plus,
  Trash2,
  Users,
  Flag,
  Layers,
} from 'lucide-react';
import {
  ProjectBudget90Metrics,
  ProjectCardBudgetOver90Banner,
} from './ProjectBudgetOver90AlertBanner';

export type LifecycleStageKey = 'all' | 'planning' | 'active' | 'review' | 'completed';
export type SwimlaneGroupBy = 'none' | 'assignee' | 'priority';
export type ProjectPriorityLevel = 'high' | 'medium' | 'low';

export interface DashboardWidgetProjectItem {
  id: string;
  name: string;
  clientName?: string;
  budget: number;
  progress: number;
  status: string;
  dueDate?: string;
  category?: string;
  currency?: string;
  projectManagerName?: string;
  assignee?: string;
  priority?: ProjectPriorityLevel | string;
}

export interface DashboardWidgetDocumentItem {
  id: string;
  projectId: string;
  docNumber?: string;
  docType: 'quote' | 'proforma' | 'invoice' | string;
  status: string;
  totalAmount: number;
}

export interface LifecycleStageSummary {
  key: LifecycleStageKey;
  label: string;
  enLabel: string;
  subtitle: string;
  count: number;
  totalBudget: number;
  avgProgress: number;
}

export interface DashboardWidgetProps {
  projects: DashboardWidgetProjectItem[];
  documents: DashboardWidgetDocumentItem[];
  selectedStage: LifecycleStageKey;
  onSelectStage: (stage: LifecycleStageKey) => void;
  resolveProjectStage: (
    project: DashboardWidgetProjectItem
  ) => 'planning' | 'active' | 'review' | 'completed';
  formatCurrency: (amount: number, currencyCode?: any) => string;
  currency: string;
  onInspectProject?: (project: DashboardWidgetProjectItem) => void;
  onAddProject?: (initialStage?: 'planning' | 'active' | 'review' | 'completed') => void;
  onDeleteProject?: (projectId: string) => void;
  onMoveProjectStage?: (
    projectId: string,
    targetStage: 'planning' | 'active' | 'review' | 'completed'
  ) => void;
  budget90MetricsByProject?: Record<string, ProjectBudget90Metrics>;
}

const STAGE_META: Array<{
  key: 'planning' | 'active' | 'review' | 'completed';
  enLabel: 'Planning' | 'Active' | 'Review' | 'Completed';
  frLabel: string;
  subtitle: string;
  headerBg: string;
  badgeBg: string;
  borderClass: string;
  activeRingClass: string;
  progressColor: string;
  dotColor: string;
}> = [
  {
    key: 'planning',
    enLabel: 'Planning',
    frLabel: 'Planning',
    subtitle: 'Cadrage & Études (0–15%)',
    headerBg: 'bg-amber-500/10 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200',
    badgeBg: 'bg-amber-500 text-slate-950',
    borderClass: 'border-amber-200 dark:border-amber-800/70',
    activeRingClass: 'ring-2 ring-amber-500 border-amber-500 bg-amber-50/70 dark:bg-amber-950/40',
    progressColor: 'bg-amber-500',
    dotColor: 'bg-amber-500',
  },
  {
    key: 'active',
    enLabel: 'Active',
    frLabel: 'En cours',
    subtitle: 'Exécution opérationnelle (16–79%)',
    headerBg: 'bg-blue-500/10 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200',
    badgeBg: 'bg-blue-600 text-white',
    borderClass: 'border-blue-200 dark:border-blue-800/70',
    activeRingClass: 'ring-2 ring-blue-600 border-blue-600 bg-blue-50/70 dark:bg-blue-950/40',
    progressColor: 'bg-blue-600',
    dotColor: 'bg-blue-600',
  },
  {
    key: 'review',
    enLabel: 'Review',
    frLabel: 'Revue',
    subtitle: 'Contrôle Qualité & Recette (80–99%)',
    headerBg: 'bg-purple-500/10 dark:bg-purple-950/50 text-purple-900 dark:text-purple-200',
    badgeBg: 'bg-purple-600 text-white',
    borderClass: 'border-purple-200 dark:border-purple-800/70',
    activeRingClass: 'ring-2 ring-purple-600 border-purple-600 bg-purple-50/70 dark:bg-purple-950/40',
    progressColor: 'bg-purple-600',
    dotColor: 'bg-purple-600',
  },
  {
    key: 'completed',
    enLabel: 'Completed',
    frLabel: 'Terminé',
    subtitle: 'Projets Livrés & Clôturés (100%)',
    headerBg: 'bg-emerald-500/10 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200',
    badgeBg: 'bg-emerald-600 text-white',
    borderClass: 'border-emerald-200 dark:border-emerald-800/70',
    activeRingClass: 'ring-2 ring-emerald-600 border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40',
    progressColor: 'bg-emerald-600',
    dotColor: 'bg-emerald-600',
  },
];

const PRIORITY_META: Record<
  ProjectPriorityLevel,
  { label: string; enLabel: string; badgeClass: string; dotClass: string }
> = {
  high: {
    label: 'Priorité Haute (Critique)',
    enLabel: 'High Priority',
    badgeClass:
      'bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800',
    dotClass: 'bg-rose-500',
  },
  medium: {
    label: 'Priorité Moyenne (Standard)',
    enLabel: 'Medium Priority',
    badgeClass:
      'bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800',
    dotClass: 'bg-amber-500',
  },
  low: {
    label: 'Priorité Normale (Planifiée)',
    enLabel: 'Low Priority',
    badgeClass:
      'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800',
    dotClass: 'bg-emerald-500',
  },
};

function resolveProjectPriority(
  proj: DashboardWidgetProjectItem,
  isOverBudget: boolean,
  overridePriority?: ProjectPriorityLevel
): ProjectPriorityLevel {
  if (overridePriority) return overridePriority;
  const raw = String(proj.priority || '').toLowerCase();
  if (raw === 'high' || raw === 'haute' || raw === 'critique') return 'high';
  if (raw === 'low' || raw === 'normale' || raw === 'basse') return 'low';
  if (raw === 'medium' || raw === 'moyenne') return 'medium';
  if (isOverBudget || (Number(proj.budget) || 0) >= 25000000) return 'high';
  if ((Number(proj.progress) || 0) >= 100) return 'low';
  return 'medium';
}

const DEFAULT_ASSIGNEES = [
  'Ing. Marc Kouassi (Chef de Projet)',
  'Mme Aïcha Diallo (Direction Technique)',
  'M. Jean-Luc Ndiaye (Conducteur Travaux)',
];

function resolveProjectAssignee(
  proj: DashboardWidgetProjectItem,
  index: number,
  overrideAssignee?: string
): string {
  if (overrideAssignee) return overrideAssignee;
  const candidate = (proj.projectManagerName || proj.assignee || '').trim();
  if (candidate) return candidate;
  const hash = String(proj.id || proj.name || index)
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return DEFAULT_ASSIGNEES[hash % DEFAULT_ASSIGNEES.length];
}

export const DashboardWidget: React.FC<DashboardWidgetProps> = ({
  projects,
  documents,
  selectedStage,
  onSelectStage,
  resolveProjectStage,
  formatCurrency,
  currency,
  onInspectProject,
  onAddProject,
  onDeleteProject,
  onMoveProjectStage,
  budget90MetricsByProject = {},
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [displayMode, setDisplayMode] = useState<'kanban' | 'cards'>('kanban');
  const [swimlaneGroupBy, setSwimlaneGroupBy] = useState<SwimlaneGroupBy>('none');
  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null);
  const [dragOverColumnKey, setDragOverColumnKey] = useState<string | null>(null);
  const [localPriorityOverrides, setLocalPriorityOverrides] = useState<
    Record<string, ProjectPriorityLevel>
  >({});
  const [localAssigneeOverrides, setLocalAssigneeOverrides] = useState<Record<string, string>>({});

  const enrichedProjects = useMemo(() => {
    const issuedByProject: Record<string, number> = {};
    for (const doc of documents) {
      if (doc.status === 'cancelled') continue;
      if (doc.docType === 'invoice' || doc.docType === 'proforma') {
        issuedByProject[doc.projectId] =
          (issuedByProject[doc.projectId] || 0) + (Number(doc.totalAmount) || 0);
      }
    }

    return projects.map((proj, index) => {
      const stage = resolveProjectStage(proj);
      const budget = Number(proj.budget) || 0;
      const issuedTotal = Number((issuedByProject[proj.id] || 0).toFixed(2));
      const budgetPct = budget > 0 ? Number(((issuedTotal / budget) * 100).toFixed(1)) : 0;
      const isOverBudget = budget > 0 && issuedTotal > budget;
      const priorityLevel = resolveProjectPriority(
        proj,
        isOverBudget,
        localPriorityOverrides[proj.id]
      );
      const assigneeName = resolveProjectAssignee(proj, index, localAssigneeOverrides[proj.id]);

      return {
        ...proj,
        stage,
        budget,
        issuedTotal,
        budgetPct,
        isOverBudget,
        priorityLevel,
        assigneeName,
      };
    });
  }, [projects, documents, resolveProjectStage, localPriorityOverrides, localAssigneeOverrides]);

  const stageData = useMemo(() => {
    const grouped: Record<
      'planning' | 'active' | 'review' | 'completed',
      {
        projects: typeof enrichedProjects;
        totalBudget: number;
        totalIssued: number;
        avgProgress: number;
        overBudgetCount: number;
      }
    > = {
      planning: { projects: [], totalBudget: 0, totalIssued: 0, avgProgress: 0, overBudgetCount: 0 },
      active: { projects: [], totalBudget: 0, totalIssued: 0, avgProgress: 0, overBudgetCount: 0 },
      review: { projects: [], totalBudget: 0, totalIssued: 0, avgProgress: 0, overBudgetCount: 0 },
      completed: { projects: [], totalBudget: 0, totalIssued: 0, avgProgress: 0, overBudgetCount: 0 },
    };

    for (const proj of enrichedProjects) {
      const st = proj.stage;
      grouped[st].projects.push(proj);
      grouped[st].totalBudget += proj.budget;
      grouped[st].totalIssued += proj.issuedTotal;
      if (proj.isOverBudget) {
        grouped[st].overBudgetCount += 1;
      }
    }

    (['planning', 'active', 'review', 'completed'] as const).forEach((k) => {
      const list = grouped[k].projects;
      grouped[k].avgProgress =
        list.length > 0
          ? Math.round(list.reduce((acc, p) => acc + (Number(p.progress) || 0), 0) / list.length)
          : 0;
    });

    return grouped;
  }, [enrichedProjects]);

  const swimlanes = useMemo(() => {
    if (swimlaneGroupBy === 'none') {
      return [
        {
          id: 'all_projects',
          laneType: 'none' as const,
          laneValue: 'all',
          title: 'Tous les Projets (All Projects)',
          subtitle: `${enrichedProjects.length} projet(s) au total`,
          badgeText: 'Status',
          dotClass: 'bg-indigo-500',
          projects: enrichedProjects,
        },
      ];
    }

    if (swimlaneGroupBy === 'priority') {
      return (['high', 'medium', 'low'] as const).map((prioKey) => {
        const meta = PRIORITY_META[prioKey];
        const matching = enrichedProjects.filter((p) => p.priorityLevel === prioKey);
        return {
          id: `prio_${prioKey}`,
          laneType: 'priority' as const,
          laneValue: prioKey,
          title: `${meta.enLabel} — ${meta.label}`,
          subtitle: `${matching.length} projet(s) dans ce couloir de priorité`,
          badgeText: `Priority: ${meta.enLabel}`,
          dotClass: meta.dotClass,
          projects: matching,
        };
      });
    }

    // Group by Assignee
    const assigneeMap = new Map<string, typeof enrichedProjects>();
    DEFAULT_ASSIGNEES.forEach((defaultName) => {
      assigneeMap.set(defaultName, []);
    });
    for (const p of enrichedProjects) {
      const list = assigneeMap.get(p.assigneeName) || [];
      list.push(p);
      assigneeMap.set(p.assigneeName, list);
    }

    return Array.from(assigneeMap.entries()).map(([assignee, list]) => ({
      id: `assignee_${assignee}`,
      laneType: 'assignee' as const,
      laneValue: assignee,
      title: `Assignee : ${assignee}`,
      subtitle: `${list.length} projet(s) assigné(s)`,
      badgeText: 'Assignee',
      dotClass: 'bg-blue-500',
      projects: list,
    }));
  }, [swimlaneGroupBy, enrichedProjects]);

  const totalAllBudget = useMemo(
    () => projects.reduce((sum, p) => sum + (Number(p.budget) || 0), 0),
    [projects]
  );

  const handleStageClick = (stageKey: 'planning' | 'active' | 'review' | 'completed') => {
    if (selectedStage === stageKey) {
      onSelectStage('all');
    } else {
      onSelectStage(stageKey);
    }
  };

  const handleCycleCardPriority = (
    e: React.MouseEvent,
    projId: string,
    currentPrio: ProjectPriorityLevel
  ) => {
    e.stopPropagation();
    const order: ProjectPriorityLevel[] = ['high', 'medium', 'low'];
    const next = order[(order.indexOf(currentPrio) + 1) % order.length];
    setLocalPriorityOverrides((prev) => ({ ...prev, [projId]: next }));
  };

  const handleCycleCardAssignee = (
    e: React.MouseEvent,
    projId: string,
    currentAssignee: string
  ) => {
    e.stopPropagation();
    const pool = Array.from(
      new Set([...DEFAULT_ASSIGNEES, ...enrichedProjects.map((p) => p.assigneeName)])
    );
    const idx = pool.indexOf(currentAssignee);
    const nextAssignee = pool[(idx + 1) % pool.length];
    setLocalAssigneeOverrides((prev) => ({ ...prev, [projId]: nextAssignee }));
  };

  const STAGE_ORDER: Array<'planning' | 'active' | 'review' | 'completed'> = [
    'planning',
    'active',
    'review',
    'completed',
  ];

  const renderTaskCard = (
    proj: (typeof enrichedProjects)[number],
    stageKey: 'planning' | 'active' | 'review' | 'completed'
  ) => {
    const prioMeta = PRIORITY_META[proj.priorityLevel];
    const currentStageIndex = STAGE_ORDER.indexOf(stageKey);
    const prevStage = currentStageIndex > 0 ? STAGE_ORDER[currentStageIndex - 1] : null;
    const nextStage =
      currentStageIndex >= 0 && currentStageIndex < STAGE_ORDER.length - 1
        ? STAGE_ORDER[currentStageIndex + 1]
        : null;

    return (
      <motion.div
        key={proj.id}
        layout
        layoutId={`kanban-task-card-${proj.id}`}
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.94 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : {
                layout: { type: 'spring', stiffness: 360, damping: 30, mass: 0.8 },
                opacity: { duration: 0.18 },
              }
        }
        draggable
        onDragStart={(e) => {
          const dragEvt = e as unknown as React.DragEvent<HTMLDivElement>;
          setDraggedProjectId(proj.id);
          if (dragEvt.dataTransfer) {
            dragEvt.dataTransfer.setData('text/plain', proj.id);
            dragEvt.dataTransfer.effectAllowed = 'move';
          }
        }}
        onDragEnd={() => {
          setDraggedProjectId(null);
          setDragOverColumnKey(null);
        }}
        onClick={() => {
          if (onInspectProject) {
            onInspectProject(proj);
          } else {
            handleStageClick(stageKey);
          }
        }}
        className={`task-card group relative p-2.5 pr-9 rounded-lg border bg-white dark:bg-slate-900 hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors cursor-pointer shadow-2xs space-y-1.5 ${
          budget90MetricsByProject[proj.id]?.exceeds100Pct
            ? 'border-rose-400 dark:border-rose-700'
            : budget90MetricsByProject[proj.id]?.exceeds90Pct
            ? 'border-amber-400 dark:border-amber-600'
            : 'border-slate-200/90 dark:border-slate-800'
        } ${
          draggedProjectId === proj.id ? 'opacity-50 ring-2 ring-indigo-500' : ''
        }`}
      >
        {/* Clearly visible, distinct drag-handle icon in the top-right corner of each .task-card, separated from card click/edit interactions */}
        <div
          data-testid="task-card-drag-handle"
          role="button"
          tabIndex={0}
          onClick={(e) => {
            e.stopPropagation();
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
          }}
          title="Drag handle — Glisser-déposer cette carte vers une autre colonne ou Swimlane"
          aria-label="Drag handle"
          className="drag-handle group/handle absolute top-1.5 right-1.5 z-10 inline-flex items-center justify-center w-6 h-6 rounded-md bg-indigo-50/90 dark:bg-slate-800 border border-indigo-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-300 group-hover:bg-indigo-100 group-hover:text-indigo-700 group-hover:border-indigo-300 dark:group-hover:bg-indigo-950/80 dark:group-hover:text-indigo-200 hover:scale-125 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 hover:shadow-md dark:hover:bg-indigo-500 dark:hover:text-white dark:hover:border-indigo-400 cursor-grab active:cursor-grabbing active:scale-110 transition-all duration-200 ease-out shadow-2xs"
        >
          <GripVertical className="w-3.5 h-3.5 transition-transform duration-200 ease-out group-hover/handle:scale-110" />
        </div>

        {/* Alerte visuelle > 90% budget alloué sur la carte Dashboard */}
        {budget90MetricsByProject[proj.id]?.exceeds90Pct && (
          <ProjectCardBudgetOver90Banner
            metrics={budget90MetricsByProject[proj.id]}
            compact
          />
        )}

        {/* Top Row: Project Name + Progress & Delete Action (clearly separated from top-right drag handle) */}
        <div className="flex items-start justify-between gap-1.5 pr-1">
          <div className="font-bold text-xs text-slate-900 dark:text-white leading-snug line-clamp-1">
            {proj.name}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold text-[10px] text-slate-700 dark:text-slate-300">
              {proj.progress}%
            </span>

            {onDeleteProject && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteProject(proj.id);
                }}
                title={`Effacer le projet « ${proj.name} »`}
                className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Assignee & Priority Badges */}
        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
          <button
            type="button"
            onClick={(e) => handleCycleCardAssignee(e, proj.id, proj.assigneeName)}
            title="Cliquez pour changer l'Assignee (Responsable) de cette carte"
            className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 truncate max-w-[62%] cursor-pointer"
          >
            <Users className="w-2.5 h-2.5 text-indigo-500 shrink-0" />
            <span className="truncate">{proj.assigneeName}</span>
          </button>
          <button
            type="button"
            onClick={(e) => handleCycleCardPriority(e, proj.id, proj.priorityLevel)}
            title="Cliquez pour changer la priorité (Priority) de cette carte"
            className={`px-1.5 py-0.5 rounded border text-[9px] font-bold inline-flex items-center gap-1 cursor-pointer ${prioMeta.badgeClass}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${prioMeta.dotClass}`} />
            <span>{prioMeta.enLabel.replace(' Priority', '')}</span>
          </button>
        </div>

        {proj.clientName && (
          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
            Client :{' '}
            <strong className="text-slate-700 dark:text-slate-300">{proj.clientName}</strong>
          </div>
        )}

        <div className="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-slate-100 dark:border-slate-800">
          <span className="text-slate-600 dark:text-slate-300 tabular-nums">
            Budget: <strong>{formatCurrency(proj.budget, proj.currency || currency)}</strong>
          </span>
          <div className="flex items-center gap-1.5">
            {proj.isOverBudget ? (
              <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 font-extrabold inline-flex items-center gap-0.5">
                <AlertTriangle className="w-2.5 h-2.5" />
                {proj.budgetPct}%
              </span>
            ) : (
              <span className="text-emerald-700 dark:text-emerald-400 font-bold tabular-nums">
                Émis: {proj.budgetPct}%
              </span>
            )}
            {onMoveProjectStage && (
              <div
                className="inline-flex items-center gap-0.5 ml-1"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  disabled={!prevStage}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (prevStage) onMoveProjectStage(proj.id, prevStage);
                  }}
                  title={prevStage ? `Déplacer vers ${prevStage}` : 'Première étape'}
                  aria-label="Étape précédente"
                  className="p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={!nextStage}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (nextStage) onMoveProjectStage(proj.id, nextStage);
                  }}
                  title={nextStage ? `Déplacer vers ${nextStage}` : 'Dernière étape'}
                  aria-label="Étape suivante"
                  className="p-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    );
  };

  return (
    <section
      aria-label="Kanban & Cartes de Cycle de Vie des Projets"
      className="dashboard-widget-kanban-board dashboard-widget-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-2xs space-y-4 transition-all duration-200 ease-out hover:translate-y-[-4px] hover:shadow-lg motion-reduce:hover:translate-y-0 print:hidden"
    >
      {/* Kanban Header bar with Swimlane Dropdown Control */}
      <div className="kanban-header flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-600 text-white shrink-0 shadow-xs">
            <FolderKanban className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                Tableau Kanban &amp; Filtrage Interactif par Cycle de Vie Projet
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-extrabold bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                Planning · Active · Review · Completed
              </span>
              {selectedStage !== 'all' && (
                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-extrabold bg-amber-500 text-slate-950">
                  FILTRE ACTIF : {selectedStage.toUpperCase()}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Cliquez sur une colonne Kanban ou regroupez les cartes par <strong>Swimlanes</strong> (
              <strong>Assignee</strong> ou <strong>Priority</strong>) pour piloter vos projets.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Dropdown Control in Kanban Header to group tasks by 'Assignee' or 'Priority' */}
          <div className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 bg-indigo-50/70 dark:bg-slate-950 border border-indigo-200 dark:border-indigo-800">
            <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <label
              htmlFor="kanban-header-swimlane-select"
              className="text-[11px] font-extrabold text-indigo-950 dark:text-indigo-200"
            >
              Swimlane :
            </label>
            <select
              id="kanban-header-swimlane-select"
              value={swimlaneGroupBy}
              onChange={(e) => {
                setSwimlaneGroupBy(e.target.value as SwimlaneGroupBy);
                setDisplayMode('kanban');
              }}
              aria-label="Regrouper les tâches par Swimlane (Status, Assignee ou Priority)"
              className="bg-transparent text-xs font-extrabold text-indigo-700 dark:text-indigo-300 cursor-pointer focus:outline-none"
            >
              <option value="none">Status (Default)</option>
              <option value="assignee">Assignee</option>
              <option value="priority">Priority</option>
            </select>
          </div>

          {/* Mode switcher: Kanban Board vs Compact Cards */}
          <div className="inline-flex rounded-lg p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setDisplayMode('kanban')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                displayMode === 'kanban'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Vue Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('cards')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                displayMode === 'cards'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Vue Cartes</span>
            </button>
          </div>

          <select
            value={selectedStage}
            onChange={(e) => onSelectStage(e.target.value as LifecycleStageKey)}
            aria-label="Sélecteur de filtrage par statut de projet"
            className="px-3 py-1.5 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="all">Tous les statuts ({projects.length} projets)</option>
            <option value="planning">
              Planning ({stageData.planning.projects.length} projet(s))
            </option>
            <option value="active">
              Active / En cours ({stageData.active.projects.length} projet(s))
            </option>
            <option value="review">
              Review / Revue ({stageData.review.projects.length} projet(s))
            </option>
            <option value="completed">
              Completed / Terminé ({stageData.completed.projects.length} projet(s))
            </option>
          </select>

          {onAddProject && (
            <button
              type="button"
              onClick={() => onAddProject('planning')}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Project</span>
            </button>
          )}

          {selectedStage !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectStage('all')}
              className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-rose-100"
            >
              <X className="w-3.5 h-3.5" />
              <span>Réinitialiser ({projects.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Quick Filter Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <button
          type="button"
          onClick={() => onSelectStage('all')}
          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1 ${
            selectedStage === 'all'
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800/60 text-slate-800 dark:text-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-xs font-extrabold tracking-tight">Tous les Projets</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-extrabold ${
                selectedStage === 'all'
                  ? 'bg-black/20 text-white'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {projects.length}
            </span>
          </div>
          <div
            className={`text-[10px] truncate ${
              selectedStage === 'all' ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Vue globale consolidée
          </div>
          <div className="pt-1 border-t border-current/10 flex items-center justify-between text-[10px] font-mono">
            <span className="truncate">{formatCurrency(totalAllBudget, currency)}</span>
            <span className="font-bold shrink-0">100% parc</span>
          </div>
        </button>

        {STAGE_META.map((meta) => {
          const group = stageData[meta.key];
          const isSelected = selectedStage === meta.key;
          return (
            <button
              key={meta.key}
              type="button"
              onClick={() => handleStageClick(meta.key)}
              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1 ${
                isSelected
                  ? meta.activeRingClass
                  : `${meta.borderClass} bg-slate-50/60 dark:bg-slate-950/50 hover:bg-slate-100/80 dark:hover:bg-slate-800/50`
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${meta.dotColor}`} />
                  <span>
                    {meta.enLabel}{' '}
                    <span className="font-normal text-[10px] opacity-75">({meta.frLabel})</span>
                  </span>
                </span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-extrabold ${meta.badgeBg}`}>
                  {group.projects.length}
                </span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {meta.subtitle}
              </div>
              <div className="pt-1 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[10px] font-mono text-slate-700 dark:text-slate-300">
                <span className="truncate">{formatCurrency(group.totalBudget, currency)}</span>
                <span className="font-bold shrink-0">{group.avgProgress}% moy.</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Kanban Swimlanes & Columns Container */}
      <div className="space-y-4 pt-1">
        {/* Swimlane Controls Bar */}
        <div className="swimlane-controls-bar flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
              Swimlanes (Group Task Cards By) :
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden md:inline">
              Regroupez les cartes par <strong>Assignee</strong> ou <strong>Priority</strong> en plus du statut projet
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Swimlane grouping options"
              className="inline-flex items-center gap-1 rounded-lg p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {(
                [
                  { id: 'none', label: 'Status (Default)', icon: Columns3 },
                  { id: 'assignee', label: 'Assignee', icon: Users },
                  { id: 'priority', label: 'Priority', icon: Flag },
                ] as const
              ).map((sw) => {
                const IconComp = sw.icon;
                const active = swimlaneGroupBy === sw.id;
                return (
                  <button
                    key={sw.id}
                    type="button"
                    onClick={() => setSwimlaneGroupBy(sw.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      active
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <IconComp className="w-3 h-3" />
                    <span>{sw.label}</span>
                  </button>
                );
              })}
            </div>

            <select
              value={swimlaneGroupBy}
              onChange={(e) => setSwimlaneGroupBy(e.target.value as SwimlaneGroupBy)}
              aria-label="Group task cards by swimlane"
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <option value="none">Swimlane: None (By Status Only)</option>
              <option value="assignee">Swimlane: Group by Assignee</option>
              <option value="priority">Swimlane: Group by Priority</option>
            </select>
          </div>
        </div>

        {/* Swimlane Rows & Kanban Columns with Framer Motion LayoutGroup for smooth cross-column glide */}
        <LayoutGroup id="kanban-task-board-layout">
        {swimlanes.map((lane) => (
          <div
            key={lane.id}
            data-swimlane-id={lane.id}
            data-swimlane-type={lane.laneType}
            className="swimlane-row space-y-2.5 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40"
          >
            <div className="swimlane-header flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${lane.dotClass}`} />
                <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                  {lane.title}
                </h3>
                <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/80 text-indigo-800 dark:text-indigo-300 font-mono text-[10px] font-bold">
                  {lane.badgeText}
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {lane.subtitle}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
              {STAGE_META.map((meta) => {
                const laneStageProjects = lane.projects.filter((p) => p.stage === meta.key);
                const laneStageBudget = laneStageProjects.reduce((s, p) => s + p.budget, 0);
                const laneStageIssued = laneStageProjects.reduce((s, p) => s + p.issuedTotal, 0);
                const laneStageAvgProgress =
                  laneStageProjects.length > 0
                    ? Math.round(
                        laneStageProjects.reduce((s, p) => s + (Number(p.progress) || 0), 0) /
                          laneStageProjects.length
                      )
                    : 0;
                const laneOverBudgetCount = laneStageProjects.filter((p) => p.isOverBudget).length;
                const isSelected = selectedStage === meta.key;
                const stageConsumptionPct =
                  laneStageBudget > 0
                    ? Math.min(100, Math.round((laneStageIssued / laneStageBudget) * 100))
                    : 0;
                const dropKey = `${lane.id}_${meta.key}`;

                return (
                  <div
                    key={dropKey}
                    data-column-stage={meta.key}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverColumnKey !== dropKey) {
                        setDragOverColumnKey(dropKey);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverColumnKey === dropKey) {
                        setDragOverColumnKey(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const pid = e.dataTransfer.getData('text/plain') || draggedProjectId;
                      setDragOverColumnKey(null);
                      setDraggedProjectId(null);
                      if (!pid) return;
                      if (lane.laneType === 'priority') {
                        setLocalPriorityOverrides((prev) => ({
                          ...prev,
                          [pid]: lane.laneValue as ProjectPriorityLevel,
                        }));
                      } else if (lane.laneType === 'assignee') {
                        setLocalAssigneeOverrides((prev) => ({
                          ...prev,
                          [pid]: lane.laneValue,
                        }));
                      }
                      if (onMoveProjectStage) {
                        onMoveProjectStage(pid, meta.key);
                      }
                    }}
                    className={`kanban-column rounded-xl border transition-all flex flex-col justify-between overflow-hidden ${
                      dragOverColumnKey === dropKey
                        ? 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/40'
                        : isSelected
                          ? meta.activeRingClass
                          : `${meta.borderClass} bg-slate-50/40 dark:bg-slate-950/40`
                    }`}
                  >
                    {/* Column Header (Clickable to filter Dashboard) */}
                    <div>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => handleStageClick(meta.key)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleStageClick(meta.key);
                          }
                        }}
                        className={`p-3 border-b ${meta.borderClass} ${meta.headerBg} cursor-pointer transition-opacity hover:opacity-95`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-full ${meta.dotColor}`} />
                            <span className="font-extrabold text-xs uppercase tracking-wider">
                              {meta.enLabel} · {meta.frLabel}
                            </span>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold ${meta.badgeBg}`}
                          >
                            {laneStageProjects.length} projet
                            {laneStageProjects.length > 1 ? 's' : ''}
                          </span>
                        </div>

                        <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] font-mono">
                          <div className="p-1.5 rounded bg-white/70 dark:bg-slate-900/70">
                            <span className="block text-[9px] uppercase opacity-70 font-sans font-bold">
                              Budget Alloué
                            </span>
                            <strong className="text-slate-900 dark:text-white truncate block">
                              {formatCurrency(laneStageBudget, currency)}
                            </strong>
                          </div>
                          <div className="p-1.5 rounded bg-white/70 dark:bg-slate-900/70">
                            <span className="block text-[9px] uppercase opacity-70 font-sans font-bold">
                              Facturé / Proforma
                            </span>
                            <strong className="text-slate-900 dark:text-white truncate block">
                              {formatCurrency(laneStageIssued, currency)}
                            </strong>
                          </div>
                        </div>

                        <div className="mt-2 space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-mono">
                            <span>Avancement moyen : {laneStageAvgProgress}%</span>
                            <span>Engagé : {stageConsumptionPct}%</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-white/60 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full ${meta.progressColor} transition-all duration-300`}
                              style={{
                                width: `${Math.min(100, Math.max(4, laneStageAvgProgress))}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Kanban Cards List (when displayMode === 'kanban' or empty state) */}
                      {displayMode === 'kanban' && (
                        <div className="p-2.5 space-y-2 max-h-64 overflow-y-auto">
                          {laneStageProjects.length === 0 ? (
                            <div className="kanban-empty-placeholder py-5 px-3 text-center text-[11px] text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg space-y-2">
                              <p className="font-semibold text-slate-500 dark:text-slate-400">
                                No projects here
                              </p>
                              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                                Aucun projet dans <strong>{meta.enLabel}</strong>
                              </p>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (onAddProject) {
                                    onAddProject(meta.key);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer shadow-2xs transition-colors"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Add Project</span>
                              </button>
                            </div>
                          ) : (
                            <AnimatePresence mode="popLayout" initial={false}>
                              {laneStageProjects.map((proj) => renderTaskCard(proj, meta.key))}
                            </AnimatePresence>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Column Footer action */}
                    <div className="px-3 py-2 border-t border-slate-200/60 dark:border-slate-800/80 bg-white/60 dark:bg-slate-900/60 flex items-center justify-between text-[10px]">
                      <button
                        type="button"
                        onClick={() => handleStageClick(meta.key)}
                        className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>
                          {isSelected
                            ? 'Afficher tous les projets'
                            : `Filtrer sur ${meta.enLabel}`}
                        </span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                      {laneOverBudgetCount > 0 && (
                        <span className="text-rose-600 dark:text-rose-400 font-mono font-bold">
                          {laneOverBudgetCount} dép. budget
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        </LayoutGroup>
      </div>
    </section>
  );
};

/* ============================================================================
   REAL-TIME BUDGET TRACKING MONITOR (PROJECT CREATION & INVOICING)
   Triggers a visual alert whenever the cumulative total of issued documents
   (invoices and proformas) exceeds the allocated project budget, warning
   the user before validation.
   ============================================================================ */
export interface RealtimeBudgetTrackingMonitorProps {
  mode: 'project' | 'document';
  projectName: string;
  allocatedBudget: number;
  currency: string;
  formatCurrency: (amount: number, currencyCode?: any) => string;
  documents: DashboardWidgetDocumentItem[];
  projectId?: string | null;
  editingDocumentId?: string | null;
  currentDocumentType?: 'quote' | 'proforma' | 'invoice' | string;
  currentDocumentAmount?: number;
}

export const RealtimeBudgetTrackingMonitor: React.FC<RealtimeBudgetTrackingMonitorProps> = ({
  mode,
  projectName,
  allocatedBudget,
  currency,
  formatCurrency,
  documents,
  projectId,
  editingDocumentId,
  currentDocumentType = 'invoice',
  currentDocumentAmount = 0,
}) => {
  const stats = useMemo(() => {
    const budget = Math.max(0, Number(allocatedBudget) || 0);
    const projectDocs = projectId
      ? documents.filter(
          (d) =>
            d.projectId === projectId &&
            d.status !== 'cancelled' &&
            (!editingDocumentId || d.id !== editingDocumentId)
        )
      : [];

    const existingInvoicesTotal = projectDocs
      .filter((d) => d.docType === 'invoice')
      .reduce((sum, d) => sum + (Number(d.totalAmount) || 0), 0);

    const existingProformasTotal = projectDocs
      .filter((d) => d.docType === 'proforma')
      .reduce((sum, d) => sum + (Number(d.totalAmount) || 0), 0);

    const existingQuotesTotal = projectDocs
      .filter((d) => d.docType === 'quote')
      .reduce((sum, d) => sum + (Number(d.totalAmount) || 0), 0);

    const existingIssuedInvoicesAndProformas = Number(
      (existingInvoicesTotal + existingProformasTotal).toFixed(2)
    );

    const currentAmount = Math.max(0, Number(currentDocumentAmount) || 0);
    const isCurrentIssuedDoc =
      mode === 'document' &&
      (currentDocumentType === 'invoice' || currentDocumentType === 'proforma');

    const cumulativeIssuedTotal = Number(
      (
        existingIssuedInvoicesAndProformas +
        (isCurrentIssuedDoc ? currentAmount : 0)
      ).toFixed(2)
    );

    const effectiveComparedTotal =
      mode === 'document' && !isCurrentIssuedDoc
        ? Math.max(cumulativeIssuedTotal, existingQuotesTotal + currentAmount)
        : cumulativeIssuedTotal;

    const consumptionPct =
      budget > 0 ? Number(((cumulativeIssuedTotal / budget) * 100).toFixed(1)) : 0;

    const effectivePct =
      budget > 0 ? Number(((effectiveComparedTotal / budget) * 100).toFixed(1)) : 0;

    const isIssuedExceedingBudget = budget > 0 && cumulativeIssuedTotal > budget;
    const isEffectiveExceedingBudget =
      budget > 0 && (cumulativeIssuedTotal > budget || effectiveComparedTotal > budget);

    const exceededAmount = Math.max(
      0,
      Number((Math.max(cumulativeIssuedTotal, effectiveComparedTotal) - budget).toFixed(2))
    );
    const exceededPct =
      budget > 0 && exceededAmount > 0
        ? Number(((exceededAmount / budget) * 100).toFixed(1))
        : 0;

    const maxCeiling110 = Number((budget * 1.1).toFixed(2));
    const isBlockedOver10Pct =
      budget > 0 &&
      (cumulativeIssuedTotal > maxCeiling110 || effectiveComparedTotal > maxCeiling110);

    const remainingBudget = Math.max(
      0,
      Number((budget - Math.max(cumulativeIssuedTotal, effectiveComparedTotal)).toFixed(2))
    );

    return {
      budget,
      existingInvoicesTotal,
      existingProformasTotal,
      existingQuotesTotal,
      existingIssuedInvoicesAndProformas,
      currentAmount,
      isCurrentIssuedDoc,
      cumulativeIssuedTotal,
      effectiveComparedTotal,
      consumptionPct,
      effectivePct,
      isIssuedExceedingBudget,
      isEffectiveExceedingBudget,
      exceededAmount,
      exceededPct,
      maxCeiling110,
      isBlockedOver10Pct,
      remainingBudget,
      issuedCount: projectDocs.filter(
        (d) => d.docType === 'invoice' || d.docType === 'proforma'
      ).length,
    };
  }, [
    allocatedBudget,
    documents,
    projectId,
    editingDocumentId,
    currentDocumentType,
    currentDocumentAmount,
    mode,
  ]);

  return (
    <div
      role={stats.isEffectiveExceedingBudget ? 'alert' : 'region'}
      aria-label="Moniteur de suivi budgétaire en temps réel"
      className={`rounded-xl border-2 p-3.5 transition-all space-y-3 ${
        stats.isBlockedOver10Pct
          ? 'border-rose-500 bg-rose-50/95 dark:bg-rose-950/50 text-rose-950 dark:text-rose-100'
          : stats.isEffectiveExceedingBudget
            ? 'border-amber-500 bg-amber-50/95 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100'
            : 'border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/40 dark:bg-slate-900/90 text-slate-900 dark:text-white'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div
            className={`p-2 rounded-lg text-white shrink-0 ${
              stats.isBlockedOver10Pct
                ? 'bg-rose-600 animate-pulse'
                : stats.isEffectiveExceedingBudget
                  ? 'bg-amber-600'
                  : 'bg-indigo-600'
            }`}
          >
            {stats.isEffectiveExceedingBudget ? (
              <ShieldAlert className="w-4 h-4" />
            ) : (
              <Wallet className="w-4 h-4" />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wider">
                Moniteur Budgétaire Temps Réel (Factures &amp; Proformas vs Budget Alloué)
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold ${
                  stats.isBlockedOver10Pct
                    ? 'bg-rose-600 text-white'
                    : stats.isEffectiveExceedingBudget
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-emerald-600 text-white'
                }`}
              >
                {stats.isBlockedOver10Pct
                  ? `DÉPASSEMENT CRITIQUE +${stats.exceededPct}% (> +10%)`
                  : stats.isEffectiveExceedingBudget
                    ? `ALERTE DÉPASSEMENT BUDGET (+${stats.exceededPct}%)`
                    : `CONFORME AU BUDGET (${stats.effectivePct}%)`}
              </span>
            </div>
            <p className="text-[11px] opacity-85 mt-0.5">
              Projet : <strong>{projectName || 'Nouveau projet en cours de cadrage'}</strong> ·{' '}
              Cumul des documents émis ({stats.issuedCount} facture(s)/proforma(s)) comparé en direct au budget alloué.
            </p>
          </div>
        </div>

        <div className="text-right font-mono shrink-0">
          <span className="block text-[10px] uppercase font-bold opacity-75">
            Taux d&apos;Engagement
          </span>
          <strong
            className={`text-base font-black ${
              stats.isBlockedOver10Pct
                ? 'text-rose-600 dark:text-rose-400'
                : stats.isEffectiveExceedingBudget
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {stats.effectivePct}%
          </strong>
        </div>
      </div>

      {/* KPI Breakdown Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono tabular-nums">
        <div className="p-2 rounded-lg bg-white/90 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-800">
          <span className="block font-sans text-[10px] font-bold uppercase text-slate-500">
            Budget Projet Alloué
          </span>
          <strong className="text-slate-900 dark:text-white text-xs sm:text-sm">
            {formatCurrency(stats.budget, currency)}
          </strong>
        </div>

        <div className="p-2 rounded-lg bg-white/90 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-800">
          <span className="block font-sans text-[10px] font-bold uppercase text-slate-500">
            Factures + Proformas Émises
          </span>
          <strong className="text-blue-700 dark:text-blue-300 text-xs sm:text-sm">
            {formatCurrency(stats.existingIssuedInvoicesAndProformas, currency)}
          </strong>
          <span className="block text-[9px] text-slate-400">
            FAC: {formatCurrency(stats.existingInvoicesTotal, currency)} · PRO:{' '}
            {formatCurrency(stats.existingProformasTotal, currency)}
          </span>
        </div>

        {mode === 'document' ? (
          <div className="p-2 rounded-lg bg-white/90 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-800">
            <span className="block font-sans text-[10px] font-bold uppercase text-slate-500">
              Cumul Projet après Validation
            </span>
            <strong
              className={`text-xs sm:text-sm ${
                stats.isEffectiveExceedingBudget
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {formatCurrency(stats.effectiveComparedTotal, currency)}
            </strong>
            <span className="block text-[9px] text-slate-400">
              Inclut ce document ({formatCurrency(stats.currentAmount, currency)})
            </span>
          </div>
        ) : (
          <div className="p-2 rounded-lg bg-white/90 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-800">
            <span className="block font-sans text-[10px] font-bold uppercase text-slate-500">
              Devis Initiaux Rattachés
            </span>
            <strong className="text-indigo-700 dark:text-indigo-300 text-xs sm:text-sm">
              {formatCurrency(stats.existingQuotesTotal, currency)}
            </strong>
            <span className="block text-[9px] text-slate-400">
              Plafond +10% : {formatCurrency(stats.maxCeiling110, currency)}
            </span>
          </div>
        )}

        <div className="p-2 rounded-lg bg-white/90 dark:bg-slate-950/80 border border-slate-200/80 dark:border-slate-800">
          <span className="block font-sans text-[10px] font-bold uppercase text-slate-500">
            {stats.isEffectiveExceedingBudget ? 'Écart de Dépassement' : 'Solde Budgétaire Dispo.'}
          </span>
          <strong
            className={`text-xs sm:text-sm ${
              stats.isEffectiveExceedingBudget
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {stats.isEffectiveExceedingBudget
              ? `+${formatCurrency(stats.exceededAmount, currency)}`
              : formatCurrency(stats.remainingBudget, currency)}
          </strong>
        </div>
      </div>

      {/* Live Progress Bar */}
      <div className="space-y-1">
        <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              stats.isBlockedOver10Pct
                ? 'bg-rose-600'
                : stats.isEffectiveExceedingBudget
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, stats.effectivePct))}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between text-[10px] font-mono opacity-80">
          <span>
            Cumul Factures &amp; Proformas : {formatCurrency(stats.cumulativeIssuedTotal, currency)} ({stats.consumptionPct}% du budget)
          </span>
          <span>
            Plafond de tolérance max (+10%) : {formatCurrency(stats.maxCeiling110, currency)}
          </span>
        </div>
      </div>

      {/* Visual Alert Banner when cumulative issued documents exceed allocated budget */}
      {stats.isEffectiveExceedingBudget && (
        <div className="p-3 rounded-xl border border-rose-400 dark:border-rose-700 bg-rose-100/90 dark:bg-rose-950/80 text-rose-950 dark:text-rose-100 flex items-start gap-2.5 text-xs">
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-extrabold uppercase tracking-wide text-rose-800 dark:text-rose-200">
              Alerte de Dépassement Budgétaire avant Validation (+{stats.exceededPct}%)
            </div>
            <p className="text-[11px] leading-relaxed">
              Le cumul des documents émis (Factures + Factures Proforma :{' '}
              <strong className="font-mono">
                {formatCurrency(stats.effectiveComparedTotal, currency)}
              </strong>
              ) dépasse le budget alloué au projet (
              <strong className="font-mono">{formatCurrency(stats.budget, currency)}</strong>) de{' '}
              <strong className="font-mono">
                +{formatCurrency(stats.exceededAmount, currency)}
              </strong>
              .{' '}
              {stats.isBlockedOver10Pct
                ? 'Ce dépassement excède le seuil maximal de +10% : veuillez ajuster le budget du projet ou réduire les montants avant de valider.'
                : 'Veuillez vérifier la conformité de cet engagement budgétaire avant de confirmer la validation.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardWidget;
