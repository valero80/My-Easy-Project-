import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Layers,
  Route,
  X,
} from 'lucide-react';
import { ExportableProject } from '../utils/exporters';
import { Currency } from '../utils/i18n';
import { ProjectGanttChart } from './ProjectGanttChart';

export interface ProjectsGanttCpmModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: ExportableProject[];
  currency: Currency;
  companyName?: string;
  companyLogo?: string;
  onOpenExecutionPlan?: (project: any) => void;
  onExportExecutionPlanPdf?: (project: any) => void;
  onUpdateProject?: (updatedProject: any, auditReason?: string) => void;
  onEditProject?: (project: any) => void;
}

interface ActiveProjectCpmSummary {
  project: ExportableProject;
  phaseCount: number;
  dependencyCount: number;
  criticalPhaseCount: number;
  progressPct: number;
  isCompleted: boolean;
}

function isProjectActive(project: ExportableProject): boolean {
  const statusLower = (project.status || '').toLowerCase();
  const isLocked = Boolean(project.isLocked);
  const isCompletedStatus =
    statusLower === 'completed' ||
    statusLower === 'acheve' ||
    statusLower === 'achevé' ||
    statusLower === 'closed' ||
    statusLower === 'cloture' ||
    statusLower === 'clôturé' ||
    project.achievementCategory === 'completed_with_success';
  return !isLocked && !isCompletedStatus;
}

function summarizeProjectCpm(project: ExportableProject): ActiveProjectCpmSummary {
  const steps =
    project.structuredSteps && project.structuredSteps.length > 0
      ? project.structuredSteps
      : null;
  const phaseCount = steps
    ? steps.length
    : project.involvedTrades && project.involvedTrades.length > 0
    ? project.involvedTrades.length
    : 4;
  const dependencyCount = Math.max(0, phaseCount - 1);
  // Dans un séquencement de chantier multi-lots, les phases non achevées formant la chaîne critique
  const criticalPhaseCount = steps
    ? Math.max(
        1,
        steps.filter((s) => (Number(s.progressPct) || 0) < 100).length || steps.length
      )
    : Math.max(1, Math.ceil(phaseCount * 0.6));

  return {
    project,
    phaseCount,
    dependencyCount,
    criticalPhaseCount,
    progressPct: Math.max(0, Math.min(100, Math.round(Number(project.progress) || 0))),
    isCompleted: !isProjectActive(project),
  };
}

export const ProjectsGanttCpmModal: React.FC<ProjectsGanttCpmModalProps> = ({
  isOpen,
  onClose,
  projects,
  currency,
  companyName,
  companyLogo,
  onOpenExecutionPlan,
  onExportExecutionPlanPdf,
  onUpdateProject,
  onEditProject,
}) => {
  const [includeCompleted, setIncludeCompleted] = useState<boolean>(false);
  const [focusedProjectId, setFocusedProjectId] = useState<string>('');

  const activeProjects = useMemo(
    () => projects.filter((p) => isProjectActive(p)),
    [projects]
  );

  const visibleProjects = useMemo(() => {
    if (includeCompleted || activeProjects.length === 0) {
      return projects;
    }
    return activeProjects;
  }, [projects, activeProjects, includeCompleted]);

  const projectSummaries = useMemo(
    () => visibleProjects.map((p) => summarizeProjectCpm(p)),
    [visibleProjects]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    if (visibleProjects.length === 0) {
      setFocusedProjectId('');
      return;
    }
    const stillExists = visibleProjects.some((p) => p.id === focusedProjectId);
    if (!stillExists) {
      setFocusedProjectId(visibleProjects[0].id);
    }
  }, [isOpen, visibleProjects, focusedProjectId]);

  if (!isOpen) return null;

  const totalDependencies = projectSummaries.reduce((sum, s) => sum + s.dependencyCount, 0);
  const totalCriticalPhases = projectSummaries.reduce((sum, s) => sum + s.criticalPhaseCount, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-5 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="projects-gantt-cpm-modal-title"
      data-testid="projects-gantt-cpm-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-[1440px] max-h-[92vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        {/* En-tête de la vue Gantt & Chemin Critique */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-slate-900 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <Route className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h2
                id="projects-gantt-cpm-modal-title"
                className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate"
              >
                Vue Gantt — Dépendances &amp; Chemin Critique (CPM)
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Visualisation consolidée des enchaînements de phases, tâches bloquantes et marges libres pour chaque projet en cours.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none whitespace-nowrap shrink-0">
              <input
                type="checkbox"
                checked={includeCompleted}
                onChange={(e) => setIncludeCompleted(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Inclure projets achevés ({projects.length - activeProjects.length})</span>
            </label>

            <button
              type="button"
              onClick={onClose}
              data-testid="close-projects-gantt-cpm-modal-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              aria-label="Fermer la vue Gantt"
            >
              <X className="w-4 h-4" />
              <span>Fermer</span>
            </button>
          </div>
        </div>

        {/* Bandeau de synthèse & sélecteur rapide par projet en cours */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 shrink-0 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="pt-1 sm:pt-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Projets affichés
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {visibleProjects.length}
                <span className="text-xs font-normal text-slate-400 ml-1">
                  / {projects.length}
                </span>
              </div>
            </div>
            <div className="pt-1 sm:pt-0 sm:pl-4">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Projets en cours
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400 mt-0.5">
                {activeProjects.length}
              </div>
            </div>
            <div className="pt-1 sm:pt-0 sm:pl-4">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Dépendances inter-phases
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {totalDependencies}
              </div>
            </div>
            <div className="pt-1 sm:pt-0 sm:pl-4">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Phases sur chemin critique
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
                {totalCriticalPhases}
              </div>
            </div>
          </div>

          {projectSummaries.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {projectSummaries.map((item) => {
                const isSelected = item.project.id === focusedProjectId;
                return (
                  <button
                    key={item.project.id}
                    type="button"
                    onClick={() => setFocusedProjectId(item.project.id)}
                    className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer shrink-0 min-w-[200px] max-w-[260px] ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50 text-indigo-950 dark:text-indigo-100'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">
                        {item.project.name}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums font-bold shrink-0">
                        {item.progressPct}%
                      </span>
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="w-3 h-3" />
                        {item.phaseCount} ph.
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <GitBranch className="w-3 h-3" />
                        {item.dependencyCount} dép.
                      </span>
                      <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                        {item.isCompleted ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        {item.isCompleted ? 'Clos' : `${item.criticalPhaseCount} CPM`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Corps scrollable contenant le diagramme Gantt complet avec CPM activé */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/40 dark:bg-slate-950/40">
          {visibleProjects.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
              <Route className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Aucun projet en cours disponible pour le diagramme de Gantt.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Créez un projet ou activez l&apos;option « Inclure projets achevés » ci-dessus.
              </p>
            </div>
          ) : (
            <ProjectGanttChart
              projects={visibleProjects}
              currency={currency}
              companyName={companyName}
              companyLogo={companyLogo}
              initialSelectedProjectId={focusedProjectId || visibleProjects[0]?.id}
              initialHighlightCpm={true}
              onOpenExecutionPlan={onOpenExecutionPlan}
              onExportExecutionPlanPdf={onExportExecutionPlanPdf}
              onUpdateProject={onUpdateProject}
              onEditProject={onEditProject}
            />
          )}
        </div>
      </div>
    </div>
  );
};
