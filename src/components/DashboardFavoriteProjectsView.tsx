import React, { useMemo } from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  FileText,
  FolderKanban,
  RefreshCw,
  Route,
  Star,
  TrendingUp,
} from 'lucide-react';
import { ExportableProject } from '../utils/exporters';
import { Currency, formatCurrency } from '../utils/i18n';
import {
  ProjectBudget90Metrics,
  ProjectCardBudgetOver90Banner,
} from './ProjectBudgetOver90AlertBanner';

export interface DashboardFavoriteProjectsViewProps {
  projects: ExportableProject[];
  favoriteProjectIds: string[];
  currency: Currency;
  enterprisesCount: number;
  pendingSyncCount?: number;
  isSuperAdminScoped: boolean;
  budget90MetricsByProject?: Record<string, ProjectBudget90Metrics>;
  onToggleFavorite: (project: ExportableProject) => void;
  onOpenProjectDetails: (project: ExportableProject) => void;
  onCreateInvoiceForProject: (projectId: string) => void;
  onGoToProjectsTab: () => void;
  onSwitchSubView: (
    subView: 'overview' | 'favorites' | 'offline_sync_logs' | 'enterprises_directory'
  ) => void;
}

export const DashboardFavoriteProjectsView: React.FC<DashboardFavoriteProjectsViewProps> = ({
  projects,
  favoriteProjectIds,
  currency,
  enterprisesCount,
  pendingSyncCount = 0,
  isSuperAdminScoped,
  budget90MetricsByProject = {},
  onToggleFavorite,
  onOpenProjectDetails,
  onCreateInvoiceForProject,
  onGoToProjectsTab,
  onSwitchSubView,
}) => {
  const favoriteSet = useMemo(() => new Set(favoriteProjectIds), [favoriteProjectIds]);

  const favoriteProjects = useMemo(
    () => projects.filter((p) => favoriteSet.has(p.id)),
    [projects, favoriteSet]
  );

  const suggestedProjects = useMemo(
    () =>
      projects
        .filter((p) => !favoriteSet.has(p.id))
        .slice(0, 6),
    [projects, favoriteSet]
  );

  const summary = useMemo(() => {
    const totalBudget = favoriteProjects.reduce((s, p) => s + (Number(p.budget) || 0), 0);
    const totalBilled = favoriteProjects.reduce((s, p) => s + (Number(p.billedAmount) || 0), 0);
    const totalPaid = favoriteProjects.reduce((s, p) => s + (Number(p.paidAmount) || 0), 0);
    const avgProgress =
      favoriteProjects.length > 0
        ? Math.round(
            favoriteProjects.reduce((s, p) => s + (Number(p.progress) || 0), 0) /
              favoriteProjects.length
          )
        : 0;
    const collectionRate = totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 100) : 0;
    return {
      totalBudget,
      totalBilled,
      totalPaid,
      avgProgress,
      collectionRate,
    };
  }, [favoriteProjects]);

  return (
    <div data-testid="dashboard-favorites-view" className="space-y-6">
      {/* Barre de navigation interne du Tableau de Bord */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSwitchSubView('overview')}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
          >
            Vue d&apos;Ensemble Exécutive
          </button>
          <button
            type="button"
            onClick={() => onSwitchSubView('favorites')}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-slate-950 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Star className="w-3.5 h-3.5 fill-slate-950" />
            <span>Favoris</span>
            <span className="px-1.5 py-0.5 rounded bg-slate-950/15 font-mono text-[10px] tabular-nums">
              {favoriteProjects.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchSubView('offline_sync_logs')}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Logs Sync</span>
            {pendingSyncCount > 0 && (
              <span className="font-mono text-[10px] tabular-nums">({pendingSyncCount})</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onSwitchSubView('enterprises_directory')}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>
              {isSuperAdminScoped ? 'Annuaire de Mes Entreprises' : 'Annuaire des Entreprises'}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-mono text-[10px]">
              {enterprisesCount}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={onGoToProjectsTab}
          className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <FolderKanban className="w-3.5 h-3.5" />
          <span>Gérer tous les projets</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* En-tête Vue Favoris */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 pb-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-500 fill-amber-400 shrink-0" />
              <span>Projets Favoris &amp; Prioritaires</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Accès instantané aux chantiers et missions stratégiques épinglés depuis l&apos;onglet Projets.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            {favoriteProjects.length} / {projects.length} projet(s) en favoris
          </span>
        </div>

        {/* Synthèse KPI des projets favoris */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Projets prioritaires</div>
            <div className="font-mono font-bold tabular-nums text-xl text-slate-900 dark:text-white mt-1">
              {favoriteProjects.length}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Avancement moyen : <strong className="font-mono tabular-nums">{summary.avgProgress}%</strong>
            </div>
          </div>
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Budget cumulé (Favoris)</div>
            <div className="font-mono font-bold tabular-nums text-lg text-slate-900 dark:text-white mt-1 truncate">
              {formatCurrency(summary.totalBudget, currency)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Enveloppe allouée</div>
          </div>
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">CA Facturé (Favoris)</div>
            <div className="font-mono font-bold tabular-nums text-lg text-blue-600 dark:text-sky-400 mt-1 truncate">
              {formatCurrency(summary.totalBilled, currency)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">Pièces validées</div>
          </div>
          <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Encaissé (Favoris)</div>
            <div className="font-mono font-bold tabular-nums text-lg text-emerald-600 dark:text-emerald-400 mt-1 truncate">
              {formatCurrency(summary.totalPaid, currency)}
            </div>
            <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono mt-0.5">
              Taux : {summary.collectionRate}%
            </div>
          </div>
        </div>

        {/* Liste des projets favoris ou état vide guidé */}
        {favoriteProjects.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/50 p-6 text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-full bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 flex items-center justify-center">
              <Star className="w-5 h-5 text-amber-500" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Aucun projet prioritaire épinglé pour le moment
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cliquez sur l&apos;étoile « Ajouter aux favoris » sur n&apos;importe quelle carte de l&apos;onglet Projets, ou épinglez rapidement un projet ci-dessous.
              </p>
            </div>

            {suggestedProjects.length > 0 && (
              <div className="pt-2 max-w-2xl mx-auto">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  Épingler rapidement un projet existant :
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {suggestedProjects.map((proj) => (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => onToggleFavorite(proj)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-amber-400 dark:hover:border-amber-500 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Star className="w-3.5 h-3.5 text-amber-500" />
                      <span className="truncate max-w-[200px]">{proj.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={onGoToProjectsTab}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FolderKanban className="w-3.5 h-3.5" />
                <span>Ouvrir l&apos;onglet Projets</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {favoriteProjects.map((proj) => {
              const progress = Math.max(0, Math.min(100, Math.round(Number(proj.progress) || 0)));
              const billingPct =
                proj.budget > 0 ? Math.min(100, Math.round((proj.billedAmount / proj.budget) * 100)) : 0;
              const isOverBudget = proj.billedAmount > proj.budget;

              return (
                <article
                  key={proj.id}
                  data-testid={`favorite-project-card-${proj.id}`}
                  className="rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-white dark:bg-slate-950/60 p-5 flex flex-col justify-between gap-4 hover:border-amber-400 dark:hover:border-amber-600 transition-colors"
                >
                  <div className="space-y-3">
                    <ProjectCardBudgetOver90Banner metrics={budget90MetricsByProject[proj.id]} />
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3
                          onClick={() => onOpenProjectDetails(proj)}
                          className="text-sm sm:text-base font-bold text-slate-900 dark:text-white hover:text-blue-600 dark:hover:text-sky-400 cursor-pointer truncate"
                        >
                          {proj.name}
                        </h3>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {proj.clientName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                            <Calendar className="w-3 h-3" />
                            Échéance {proj.dueDate}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(proj)}
                        aria-label={`Retirer ${proj.name} des favoris`}
                        title="Retirer des favoris"
                        className="p-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/60 cursor-pointer shrink-0"
                      >
                        <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                      </button>
                    </div>

                    {/* Avancement */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1">
                          <TrendingUp className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                          Avancement technique
                        </span>
                        <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                          {progress}% · Facturé {billingPct}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          style={{ width: `${progress}%` }}
                          className={`h-full rounded-full transition-all duration-300 ${
                            progress >= 100
                              ? 'bg-emerald-600'
                              : isOverBudget
                                ? 'bg-rose-600'
                                : 'bg-blue-600'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Indicateurs financiers */}
                    <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                        <div className="text-slate-500 text-[10px]">Budget</div>
                        <div className="font-mono font-bold tabular-nums text-slate-900 dark:text-white truncate">
                          {formatCurrency(proj.budget, proj.currency || currency)}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                        <div className="text-slate-500 text-[10px]">Facturé</div>
                        <div
                          className={`font-mono font-bold tabular-nums truncate ${
                            isOverBudget
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-blue-600 dark:text-sky-400'
                          }`}
                        >
                          {formatCurrency(proj.billedAmount, proj.currency || currency)}
                        </div>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                        <div className="text-slate-500 text-[10px]">Encaissé</div>
                        <div className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
                          {formatCurrency(proj.paidAmount, proj.currency || currency)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Actions rapides */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onOpenProjectDetails(proj)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Ouvrir la fiche</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onCreateInvoiceForProject(proj.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Facturer</span>
                      </button>
                      <button
                        type="button"
                        onClick={onGoToProjectsTab}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Route className="w-3.5 h-3.5" />
                        <span>Gantt</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
