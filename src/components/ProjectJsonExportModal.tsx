import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileJson,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROJECT_JSON_EXPORT_SECTIONS,
  ProjectJsonExportSections,
  buildStandardizedProjectJsonPackage,
  triggerProjectJsonDownload,
} from '../utils/projectJsonExporter';
import type { ExportableDocument } from '../utils/exporters';
import type {
  PayslipRecord,
  PurchaseOrderRecord,
  StockMovementRecord,
} from './ErpModules';
import type { ProjectFollowUpNote } from './ProjectFollowUpNotesModule';
import type { ProjectModificationHistoryEntry } from './ProjectModificationHistoryPanel';

export interface ProjectJsonExportModalProps {
  project: Record<string, any>;
  organization: {
    tenantId: string;
    companyName: string;
    isu?: string;
    countryCode?: string;
    countryName?: string;
    defaultCurrency: string;
  };
  exportedBy: {
    fullName: string;
    role: string;
    email?: string;
  };
  documents: ExportableDocument[];
  purchaseOrders: PurchaseOrderRecord[];
  stockMovements: StockMovementRecord[];
  payslips: PayslipRecord[];
  followUpNotes: ProjectFollowUpNote[];
  modificationHistory: ProjectModificationHistoryEntry[];
  auditTraces: Array<Record<string, any>>;
  onClose: () => void;
  onExportCompleted?: (filename: string, sizeBytes: number) => void;
  onTriggerToast?: (msg: string) => void;
}

export const ProjectJsonExportModal: React.FC<ProjectJsonExportModalProps> = ({
  project,
  organization,
  exportedBy,
  documents,
  purchaseOrders,
  stockMovements,
  payslips,
  followUpNotes,
  modificationHistory,
  auditTraces,
  onClose,
  onExportCompleted,
  onTriggerToast,
}) => {
  const [sections, setSections] = useState<ProjectJsonExportSections>(
    DEFAULT_PROJECT_JSON_EXPORT_SECTIONS
  );
  const [prettyPrint, setPrettyPrint] = useState(true);
  const [copied, setCopied] = useState(false);

  const built = useMemo(
    () =>
      buildStandardizedProjectJsonPackage({
        project,
        organization,
        exportedBy,
        documents,
        purchaseOrders,
        stockMovements,
        payslips,
        followUpNotes,
        modificationHistory,
        auditTraces,
        sections,
      }),
    [
      project,
      organization,
      exportedBy,
      documents,
      purchaseOrders,
      stockMovements,
      payslips,
      followUpNotes,
      modificationHistory,
      auditTraces,
      sections,
    ]
  );

  const jsonPreviewText = useMemo(() => {
    const full = prettyPrint
      ? JSON.stringify(built.payload, null, 2)
      : JSON.stringify(built.payload);
    return full.length > 9000
      ? `${full.slice(0, 9000)}\n\n... (${full.length.toLocaleString('fr-FR')} caractères au total — fichier complet inclus au téléchargement)`
      : full;
  }, [built.payload, prettyPrint]);

  const formattedSizeKb = useMemo(() => {
    const bytes = Number(built.payload?.integrity?.payloadBytes) || 0;
    return bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} Ko` : `${bytes} o`;
  }, [built.payload]);

  const toggleSection = (key: keyof ProjectJsonExportSections) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleDownload = () => {
    const filename = triggerProjectJsonDownload(
      built.payload,
      String(project.name || project.id),
      prettyPrint
    );
    onExportCompleted?.(filename, Number(built.payload?.integrity?.payloadBytes) || 0);
    onTriggerToast?.(`Export JSON standardisé téléchargé : ${filename}`);
  };

  const handleCopy = async () => {
    try {
      const serialized = prettyPrint
        ? JSON.stringify(built.payload, null, 2)
        : JSON.stringify(built.payload);
      await navigator.clipboard.writeText(serialized);
      setCopied(true);
      onTriggerToast?.('Payload JSON complet copié dans le presse-papiers.');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      onTriggerToast?.('Impossible de copier automatiquement : utilisez le bouton Télécharger JSON.');
    }
  };

  const sectionItems: Array<{
    key: keyof ProjectJsonExportSections;
    label: string;
    meta: string;
  }> = [
    {
      key: 'includeOverviewAndBudget',
      label: 'Fiche projet & Synthèse financière',
      meta: 'Budget, dépenses réelles, facturé, encaissé',
    },
    {
      key: 'includeScheduleAndPhases',
      label: 'Planning & Phases Gantt',
      meta: `${built.counts.phases} phase(s)`,
    },
    {
      key: 'includeDocumentsAndInvoices',
      label: 'Devis, Proformas & Factures (rubriques & TVA)',
      meta: `${built.counts.documents} pièce(s)`,
    },
    {
      key: 'includeProcurementAndOrders',
      label: 'Achats & Bons de commande fournisseurs',
      meta: `${built.counts.purchaseOrders} commande(s)`,
    },
    {
      key: 'includeInventoryMovements',
      label: 'Mouvements de stock affectés',
      meta: `${built.counts.stockMovements} mouvement(s)`,
    },
    {
      key: 'includePayrollAndHr',
      label: 'Paie & Main-d’œuvre imputée',
      meta: `${built.counts.payslips} bulletin(s)`,
    },
    {
      key: 'includeNotesAndHistory',
      label: 'Notes de suivi & Historique des modifications',
      meta: `${built.counts.notes} note(s) · ${built.counts.modifications} modif.`,
    },
    {
      key: 'includeAuditTraces',
      label: 'Traces d’audit liées au projet',
      meta: `${built.counts.auditTraces} trace(s)`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        data-testid="project-json-export-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <FileJson className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Export interopérable JSON standardisé</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">Schéma v1.0.0 (ISO-8601)</span>
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5 truncate">
              {project.name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Client : {project.clientName || 'Non renseigné'} · Taille estimée :{' '}
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {formattedSizeKb}
              </span>{' '}
              · Empreinte :{' '}
              <span className="font-mono text-[11px]">
                {built.payload?.integrity?.checksum}
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre d'export JSON"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Périmètre des données à inclure */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Périmètre du fichier JSON
              </h4>
              <button
                type="button"
                onClick={() => setSections(DEFAULT_PROJECT_JSON_EXPORT_SECTIONS)}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Tout cocher
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
              {sectionItems.map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-2.5 p-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={sections[item.key]}
                    onChange={() => toggleSection(item.key)}
                    className="mt-0.5 rounded text-blue-600"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      {item.meta}
                    </div>
                  </div>
                </label>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={prettyPrint}
                onChange={(e) => setPrettyPrint(e.target.checked)}
                className="rounded text-blue-600"
              />
              <span>Formater le JSON indenté (lisible humain / outils BI &amp; ERP)</span>
            </label>
          </div>

          {/* Aperçu JSON en direct */}
          <div className="lg:col-span-7 flex flex-col min-h-[280px]">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Aperçu structuré du payload JSON
              </h4>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                UTF-8 · application/json
              </span>
            </div>
            <pre className="flex-1 max-h-[380px] overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 text-emerald-300 p-3.5 text-[11px] leading-relaxed font-mono">
              {jsonPreviewText}
            </pre>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Compatible avec ERP externes, Power BI, SAP, Odoo, Sage et scripts d&apos;import API.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
            >
              Fermer
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Copié' : 'Copier JSON'}</span>
            </button>
            <button
              type="button"
              data-testid="confirm-download-project-json-btn"
              onClick={handleDownload}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Télécharger le fichier .JSON</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
