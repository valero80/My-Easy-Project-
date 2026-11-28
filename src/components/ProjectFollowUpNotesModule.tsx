import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, MessageSquareText, Send, Trash2, User } from 'lucide-react';

export interface ProjectFollowUpNote {
  id: string;
  projectId: string;
  content: string;
  authorName: string;
  authorRole?: string;
  createdAt: string;
}

export type ProjectFollowUpNotesMap = Record<string, ProjectFollowUpNote[]>;

export function getProjectFollowUpNotesStorageKey(tenantId: string): string {
  const safeTenant = (tenantId || 'default_tenant').trim() || 'default_tenant';
  return `mep_${safeTenant}_project_followup_notes_v1`;
}

export function loadProjectFollowUpNotesMap(tenantId: string): ProjectFollowUpNotesMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(getProjectFollowUpNotesStorageKey(tenantId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as ProjectFollowUpNotesMap;
  } catch {
    return {};
  }
}

export function saveProjectFollowUpNotesMap(
  tenantId: string,
  map: ProjectFollowUpNotesMap
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getProjectFollowUpNotesStorageKey(tenantId), JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function formatNoteTimestamp(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString;
    return d.toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

export interface ProjectFollowUpNotesModuleProps {
  projectId: string;
  projectName: string;
  notes: ProjectFollowUpNote[];
  currentAuthorName: string;
  currentAuthorRole?: string;
  isLocked?: boolean;
  compact?: boolean;
  onAddNote: (projectId: string, content: string) => void;
  onDeleteNote?: (projectId: string, noteId: string) => void;
}

export const ProjectFollowUpNotesModule: React.FC<ProjectFollowUpNotesModuleProps> = ({
  projectId,
  projectName,
  notes,
  currentAuthorName,
  currentAuthorRole,
  isLocked = false,
  compact = false,
  onAddNote,
  onDeleteNote,
}) => {
  const [draft, setDraft] = useState('');
  const [isExpanded, setIsExpanded] = useState(true);

  const sortedNotes = useMemo(
    () =>
      [...(notes || [])].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [notes]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onAddNote(projectId, cleaned);
    setDraft('');
    setIsExpanded(true);
  };

  return (
    <section
      data-testid={`project-followup-notes-${projectId}`}
      aria-label={`Notes de suivi — ${projectName}`}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden text-xs"
    >
      {/* En-tête du module Notes de suivi */}
      <div className="px-3.5 py-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          className="flex items-center gap-2 text-left min-w-0 cursor-pointer group"
        >
          <MessageSquareText className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
          <span className="font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-sky-400 transition-colors">
            Notes de suivi
          </span>
          <span className="text-slate-400 dark:text-slate-500" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
            {sortedNotes.length} {sortedNotes.length > 1 ? 'annotations' : 'annotation'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-label={isExpanded ? 'Réduire les notes de suivi' : 'Afficher les notes de suivi'}
          className="p-1 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>

      {isExpanded && (
        <div className={compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'}>
          {/* Formulaire d'ajout d'annotation horodatée */}
          <form onSubmit={handleSubmit} className="space-y-1.5">
            <div className="flex items-stretch gap-2">
              <input
                type="text"
                data-testid={`project-followup-note-input-${projectId}`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={isLocked}
                maxLength={600}
                placeholder={
                  isLocked
                    ? 'Projet verrouillé — consultation des notes uniquement'
                    : 'Ajouter une note de suivi pour l’équipe projet...'
                }
                aria-label={`Nouvelle note de suivi pour ${projectName}`}
                className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                data-testid={`project-followup-note-submit-${projectId}`}
                disabled={isLocked || !draft.trim()}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:hover:bg-blue-600 text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Publier</span>
              </button>
            </div>
            {!isLocked && (
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-0.5">
                <span className="truncate">
                  Auteur :{' '}
                  <strong className="font-semibold text-slate-700 dark:text-slate-300">
                    {currentAuthorName}
                  </strong>
                  {currentAuthorRole ? ` · ${currentAuthorRole}` : ''}
                </span>
                <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0 tabular-nums">
                  Horodatage automatique
                </span>
              </div>
            )}
          </form>

          {/* Fil chronologique des notes de suivi */}
          {sortedNotes.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-200/70 dark:border-slate-800/80">
              Aucune note de suivi enregistrée pour le moment. Ajoutez une annotation pour coordonner l&apos;équipe projet.
            </p>
          ) : (
            <ul
              data-testid={`project-followup-notes-list-${projectId}`}
              className="divide-y divide-slate-200/80 dark:divide-slate-800/80 border-t border-slate-200/80 dark:border-slate-800/80 max-h-56 overflow-y-auto pr-1"
            >
              {sortedNotes.map((note) => (
                <li
                  key={note.id}
                  data-testid={`project-followup-note-item-${note.id}`}
                  className="py-2.5 first:pt-2.5 last:pb-1 flex items-start justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                        <User className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
                        <span>{note.authorName}</span>
                      </span>
                      {note.authorRole && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{note.authorRole}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <time
                        dateTime={note.createdAt}
                        className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums"
                      >
                        {formatNoteTimestamp(note.createdAt)}
                      </time>
                    </div>
                    <p className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                      {note.content}
                    </p>
                  </div>

                  {onDeleteNote && !isLocked && (
                    <button
                      type="button"
                      onClick={() => onDeleteNote(projectId, note.id)}
                      title="Supprimer cette note de suivi"
                      aria-label="Supprimer cette note de suivi"
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
