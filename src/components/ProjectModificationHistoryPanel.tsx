import React, { useMemo, useState } from 'react';
import { ArrowRight, Clock, History, User } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';

export type ProjectTrackedField = 'name' | 'budget' | 'clientName' | 'status';

export interface ProjectFieldChange {
  field: ProjectTrackedField;
  label: string;
  oldValue: string;
  newValue: string;
}

export interface ProjectModificationHistoryEntry {
  id: string;
  projectId: string;
  projectName: string;
  authorName: string;
  authorRole?: string;
  timestamp: string;
  eventType: 'created' | 'updated';
  summary: string;
  changes: ProjectFieldChange[];
}

export function getProjectModificationHistoryStorageKey(tenantId: string): string {
  const safeTenant = (tenantId || 'default_tenant').trim() || 'default_tenant';
  return `mep_${safeTenant}_project_modification_history_v1`;
}

export function loadProjectModificationHistory(
  tenantId: string
): ProjectModificationHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getProjectModificationHistoryStorageKey(tenantId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ProjectModificationHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveProjectModificationHistory(
  tenantId: string,
  entries: ProjectModificationHistoryEntry[]
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      getProjectModificationHistoryStorageKey(tenantId),
      JSON.stringify(entries.slice(0, 1200))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function formatProjectStatusLabel(status?: string): string {
  const normalized = (status || '').trim().toLowerCase();
  switch (normalized) {
    case 'planning':
      return 'Planification';
    case 'active':
      return 'En cours';
    case 'review':
      return 'Revue / Recette';
    case 'completed':
      return 'Terminé';
    case 'on_hold':
    case 'paused':
      return 'En pause';
    case 'cancelled':
      return 'Annulé';
    default:
      return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Non défini';
  }
}

export interface ProjectComparableSnapshot {
  id: string;
  name: string;
  budget: number;
  clientName: string;
  status: string;
  currency?: Currency | string;
}

export function computeProjectFieldChanges(
  previous: ProjectComparableSnapshot,
  next: ProjectComparableSnapshot,
  fallbackCurrency: Currency
): ProjectFieldChange[] {
  const changes: ProjectFieldChange[] = [];
  const effectiveCurrency = (next.currency || previous.currency || fallbackCurrency) as Currency;

  const prevName = (previous.name || '').trim();
  const nextName = (next.name || '').trim();
  if (prevName !== nextName) {
    changes.push({
      field: 'name',
      label: 'Nom du projet',
      oldValue: prevName || 'Non renseigné',
      newValue: nextName || 'Non renseigné',
    });
  }

  const prevBudget = Number(previous.budget) || 0;
  const nextBudget = Number(next.budget) || 0;
  if (prevBudget !== nextBudget) {
    changes.push({
      field: 'budget',
      label: 'Budget',
      oldValue: formatCurrency(prevBudget, effectiveCurrency),
      newValue: formatCurrency(nextBudget, effectiveCurrency),
    });
  }

  const prevClient = (previous.clientName || '').trim();
  const nextClient = (next.clientName || '').trim();
  if (prevClient !== nextClient) {
    changes.push({
      field: 'clientName',
      label: 'Client',
      oldValue: prevClient || 'Non renseigné',
      newValue: nextClient || 'Non renseigné',
    });
  }

  const prevStatus = (previous.status || '').trim().toLowerCase();
  const nextStatus = (next.status || '').trim().toLowerCase();
  if (prevStatus !== nextStatus) {
    changes.push({
      field: 'status',
      label: 'Statut',
      oldValue: formatProjectStatusLabel(previous.status),
      newValue: formatProjectStatusLabel(next.status),
    });
  }

  return changes;
}

function formatHistoryDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export interface ProjectModificationHistoryPanelProps {
  project: ProjectComparableSnapshot & {
    projectManagerName?: string;
    lastModifiedBy?: string;
    dueDate?: string;
    createdAt?: string;
  };
  entries: ProjectModificationHistoryEntry[];
  currency: Currency;
  compact?: boolean;
}

const FIELD_FILTERS: Array<{ id: 'all' | ProjectTrackedField; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'name', label: 'Nom du projet' },
  { id: 'budget', label: 'Budget' },
  { id: 'clientName', label: 'Client' },
  { id: 'status', label: 'Statut' },
];

export const ProjectModificationHistoryPanel: React.FC<ProjectModificationHistoryPanelProps> = ({
  project,
  entries,
  currency,
  compact = false,
}) => {
  const [fieldFilter, setFieldFilter] = useState<'all' | ProjectTrackedField>('all');

  const projectEntries = useMemo(() => {
    const matched = (entries || [])
      .filter((entry) => entry.projectId === project.id)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const hasCreatedEntry = matched.some((e) => e.eventType === 'created');
    if (hasCreatedEntry) return matched;

    const effectiveCurrency = (project.currency || currency) as Currency;
    const baselineEntry: ProjectModificationHistoryEntry = {
      id: `baseline_${project.id}`,
      projectId: project.id,
      projectName: project.name,
      authorName: project.projectManagerName || project.lastModifiedBy || 'Équipe Projet',
      timestamp:
        project.createdAt && !Number.isNaN(new Date(project.createdAt).getTime())
          ? project.createdAt
          : new Date(Date.now() - 86400000).toISOString(),
      eventType: 'created',
      summary: 'Initialisation du projet',
      changes: [
        {
          field: 'name',
          label: 'Nom du projet',
          oldValue: '—',
          newValue: project.name || 'Sans nom',
        },
        {
          field: 'clientName',
          label: 'Client',
          oldValue: '—',
          newValue: project.clientName || 'Non renseigné',
        },
        {
          field: 'budget',
          label: 'Budget',
          oldValue: '—',
          newValue: formatCurrency(Number(project.budget) || 0, effectiveCurrency),
        },
        {
          field: 'status',
          label: 'Statut',
          oldValue: '—',
          newValue: formatProjectStatusLabel(project.status),
        },
      ],
    };

    return [...matched, baselineEntry];
  }, [entries, project, currency]);

  const countsByField = useMemo(() => {
    const counts: Record<'all' | ProjectTrackedField, number> = {
      all: projectEntries.length,
      name: 0,
      budget: 0,
      clientName: 0,
      status: 0,
    };
    projectEntries.forEach((entry) => {
      const seen = new Set<ProjectTrackedField>();
      entry.changes.forEach((ch) => {
        if (!seen.has(ch.field)) {
          seen.add(ch.field);
          counts[ch.field] += 1;
        }
      });
    });
    return counts;
  }, [projectEntries]);

  const filteredEntries = useMemo(() => {
    if (fieldFilter === 'all') return projectEntries;
    return projectEntries
      .map((entry) => ({
        ...entry,
        changes: entry.changes.filter((c) => c.field === fieldFilter),
      }))
      .filter((entry) => entry.changes.length > 0);
  }, [projectEntries, fieldFilter]);

  return (
    <section
      data-testid={`project-modification-history-${project.id}`}
      aria-label={`Historique des modifications — ${project.name}`}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden text-xs"
    >
      {/* En-tête */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
            <h4 className="font-bold text-slate-900 dark:text-white truncate">
              Historique des modifications
            </h4>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
            {projectEntries.length} {projectEntries.length > 1 ? 'entrées' : 'entrée'}
          </span>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Suivi des changements sur le nom du projet, le budget, le client et le statut.
        </p>

        {/* Filtres interactifs par champ suivi */}
        <div
          role="tablist"
          aria-label="Filtrer l'historique par champ modifié"
          className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800"
        >
          {FIELD_FILTERS.map((f) => {
            const active = fieldFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFieldFilter(f.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{f.label}</span>
                <span className="ml-1 font-mono text-[10px] opacity-75 tabular-nums">
                  ({countsByField[f.id]})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Liste chronologique des changements */}
      <div
        className={`divide-y divide-slate-200/80 dark:divide-slate-800/80 overflow-y-auto ${
          compact ? 'max-h-[460px]' : 'max-h-[560px]'
        }`}
      >
        {filteredEntries.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Aucune modification enregistrée pour ce filtre. Les prochaines mises à jour du projet apparaîtront ici automatiquement.
          </div>
        ) : (
          filteredEntries.map((entry) => (
            <article
              key={entry.id}
              data-testid={`project-history-entry-${entry.id}`}
              className="p-3.5 space-y-2 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <User className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    {entry.authorName}
                  </strong>
                  {entry.authorRole && (
                    <>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">{entry.authorRole}</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                  <Clock className="w-3 h-3 shrink-0" />
                  <time dateTime={entry.timestamp}>{formatHistoryDateTime(entry.timestamp)}</time>
                </div>
              </div>

              <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                {entry.eventType === 'created'
                  ? 'Création / Enregistrement initial du projet'
                  : entry.summary || 'Modification des informations du projet'}
              </div>

              {/* Détails champ par champ */}
              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {entry.changes.map((change, idx) => (
                  <div
                    key={`${entry.id}_${change.field}_${idx}`}
                    className="px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px]"
                  >
                    <span className="font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                      {change.label}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 sm:justify-end min-w-0">
                      {change.oldValue !== '—' && (
                        <>
                          <span className="text-slate-400 dark:text-slate-500 line-through font-mono tabular-nums break-all">
                            {change.oldValue}
                          </span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                        </>
                      )}
                      <span className="font-semibold text-slate-900 dark:text-white font-mono tabular-nums break-all">
                        {change.newValue}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          ))
        )}
      </div>
    </section>
  );
};
