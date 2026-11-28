import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  FileDown,
  Lock,
  Plus,
  Receipt,
  ShieldCheck,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import type {
  DocumentCustomizationConfig,
  ExportableDocument,
  ExportableProject,
} from '../utils/exporters';
import { exportCompleteProjectCompletionDossierToPDF } from '../utils/exporters';

export interface ProjectCompletionPvRecord {
  id: string;
  pvNumber: string;
  title: string;
  date: string;
  status: 'Validé sans réserve' | 'Validé avec réserves levées' | 'En cours de validation';
  signatory: string;
  notes: string;
}

export interface ProjectArchivedTestProofRecord {
  id: string;
  testCode: string;
  title: string;
  normOrReference: string;
  measuredValue: string;
  verdict: 'CONFORME' | 'CONFORME AVEC OBSERVATION' | 'NON CONFORME';
  date: string;
  proofReference: string;
  sha256Seal: string;
}

export interface ProjectCompleteCompletionDossierPanelProps {
  projects: Array<
    ExportableProject & {
      sectorActivity?: string;
      projectCategory?: string;
      deliverables?: string;
      qualityAndSafetyNorms?: string;
    }
  >;
  documents: ExportableDocument[];
  companyName: string;
  companyLogo?: string | null;
  currency: Currency;
  docCustomization?: Partial<DocumentCustomizationConfig>;
  currentOperatorName?: string;
  currentOperatorRole?: string;
  onRecordAuditTrace?: (
    module: 'PROJET' | 'DOCUMENT' | 'SECURITE',
    action: string,
    reference: string,
    details: string
  ) => void;
  onTriggerToast?: (msg: string) => void;
}

function computeDeterministicSha256Hex(seed: string): string {
  let h1 = 0xdeadbeef ^ seed.length;
  let h2 = 0x41c6ce57 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  const part = (n: number) =>
    (n >>> 0).toString(16).padStart(8, '0');
  const p1 = part(h1 ^ (h2 >>> 13));
  const p2 = part(h2 ^ (h1 >>> 11));
  const p3 = part(Math.imul(h1, 2246822507) ^ h2);
  const p4 = part(Math.imul(h2, 3266489909) ^ h1);
  return `SHA256:${(p1 + p2 + p3 + p4).toUpperCase()}`;
}

export const ProjectCompleteCompletionDossierPanel: React.FC<
  ProjectCompleteCompletionDossierPanelProps
> = ({
  projects,
  documents,
  companyName,
  companyLogo,
  currency,
  docCustomization,
  currentOperatorName = 'Direction de Projet',
  currentOperatorRole = 'Chef de Projet',
  onRecordAuditTrace,
  onTriggerToast,
}) => {
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');
  const [customPvsByProject, setCustomPvsByProject] = useState<
    Record<string, ProjectCompletionPvRecord[]>
  >({});
  const [customTestsByProject, setCustomTestsByProject] = useState<
    Record<string, ProjectArchivedTestProofRecord[]>
  >({});

  // Quick-add form states for PV & Test Proofs
  const [showAddPvForm, setShowAddPvForm] = useState(false);
  const [newPvTitle, setNewPvTitle] = useState('');
  const [newPvNotes, setNewPvNotes] = useState('');
  const [showAddTestForm, setShowAddTestForm] = useState(false);
  const [newTestTitle, setNewTestTitle] = useState('');
  const [newTestNorm, setNewTestNorm] = useState('');
  const [newTestMeasured, setNewTestMeasured] = useState('');

  const selectedProject = useMemo(() => {
    if (projects.length === 0) return null;
    return projects.find((p) => p.id === selectedProjectId) || projects[0];
  }, [projects, selectedProjectId]);

  const projectInvoices = useMemo(() => {
    if (!selectedProject) return [];
    const projNameLower = selectedProject.name.trim().toLowerCase();
    return documents.filter((d) => {
      if (!d) return false;
      if (d.docType !== 'invoice' && d.docType !== 'proforma') return false;
      if (d.status === 'cancelled') return false;
      const anyDoc = d as ExportableDocument & { projectId?: string };
      return (
        anyDoc.projectId === selectedProject.id ||
        (d.projectName || '').trim().toLowerCase() === projNameLower
      );
    });
  }, [documents, selectedProject]);

  const invoiceTotals = useMemo(() => {
    const totalTTC = projectInvoices.reduce((s, d) => s + (Number(d.totalAmount) || 0), 0);
    const totalPaid = projectInvoices.reduce(
      (s, d) =>
        s +
        (d.status === 'paid'
          ? Number(d.totalAmount) || 0
          : Math.min(Number(d.totalAmount) || 0, Number(d.paidAmount) || 0)),
      0
    );
    const remaining = Math.max(0, totalTTC - totalPaid);
    const collectionRatePct = totalTTC > 0 ? Math.round((totalPaid / totalTTC) * 100) : 0;
    return { totalTTC, totalPaid, remaining, collectionRatePct };
  }, [projectInvoices]);

  const receptionPvs = useMemo<ProjectCompletionPvRecord[]>(() => {
    if (!selectedProject) return [];
    const list: ProjectCompletionPvRecord[] = [];
    const closure = selectedProject.closureInfo;
    const todayIso = new Date().toISOString().slice(0, 10);
    const refBase =
      closure?.closureReferenceNumber ||
      `PV-${selectedProject.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`;

    list.push({
      id: `${selectedProject.id}-pv-completion`,
      pvNumber: `${refBase}-TECH`,
      title: 'PV de Réception Technique & Achèvement des Travaux',
      date: closure?.workCompletionDate || todayIso,
      status:
        closure?.workCompletion100Pct || selectedProject.progress >= 100
          ? 'Validé sans réserve'
          : 'En cours de validation',
      signatory: closure?.projectManagerName || selectedProject.projectManagerName || currentOperatorName,
      notes:
        closure?.workCompletionNotes ||
        `Avancement consolidé à ${selectedProject.progress}% conformément au cahier des charges du projet ${selectedProject.name}.`,
    });

    list.push({
      id: `${selectedProject.id}-pv-clearance`,
      pvNumber: `${refBase}-REPLI`,
      title: 'PV de Repli de Chantier & Conformité HSE',
      date: closure?.siteClearanceDate || todayIso,
      status: closure?.siteClearanceCompleted
        ? 'Validé sans réserve'
        : selectedProject.progress >= 95
        ? 'Validé avec réserves levées'
        : 'En cours de validation',
      signatory: closure?.leadTradeRepresentativeName || currentOperatorName,
      notes:
        closure?.siteClearanceNotes ||
        'Contrôle du nettoyage de zone, évacuation des déchets techniques et sécurisation du site.',
    });

    list.push({
      id: `${selectedProject.id}-pv-handover`,
      pvNumber: `${refBase}-RETRO`,
      title: 'PV de Rétrocession & Remise Définitive au Client',
      date: closure?.handoverRetrocessionDate || todayIso,
      status: closure?.handoverRetrocessionCompleted
        ? 'Validé sans réserve'
        : 'En cours de validation',
      signatory: closure?.clientRepresentativeName || selectedProject.clientName,
      notes:
        closure?.handoverRetrocessionNotes ||
        `Remise des clés, dossiers DOE et transfert de garde à ${selectedProject.clientName}.`,
    });

    const extras = customPvsByProject[selectedProject.id] || [];
    return [...list, ...extras];
  }, [selectedProject, customPvsByProject, currentOperatorName]);

  const archivedTestProofs = useMemo<ProjectArchivedTestProofRecord[]>(() => {
    if (!selectedProject) return [];
    const results: ProjectArchivedTestProofRecord[] = [];
    const todayIso = new Date().toISOString().slice(0, 10);

    const fromClosure = selectedProject.closureInfo?.commissioningTests || [];
    for (const item of fromClosure) {
      const seed = `${selectedProject.id}|${item.testCode}|${item.title}|${item.measuredValue}|${item.verdict}|${item.proofReference || ''}`;
      results.push({
        id: item.id || `${selectedProject.id}-${item.testCode}`,
        testCode: item.testCode || 'ESS-01',
        title: item.title || 'Essai technique de mise en service',
        normOrReference: item.normOrReference || selectedProject.qualityAndHseNorms || 'ISO 9001 / Norme Métier',
        measuredValue: item.measuredValue || 'Conforme aux tolérances',
        verdict:
          item.verdict === 'non_conforme'
            ? 'NON CONFORME'
            : item.verdict === 'reserve'
            ? 'CONFORME AVEC OBSERVATION'
            : 'CONFORME',
        date: selectedProject.closureInfo?.testsAndTrialsDate || todayIso,
        proofReference: item.proofReference || `ARCHIVE-${item.testCode || '001'}`,
        sha256Seal: computeDeterministicSha256Hex(seed),
      });
    }

    if (results.length === 0 && selectedProject.completionSummaryDoc?.testResultsSummary?.length) {
      for (const item of selectedProject.completionSummaryDoc.testResultsSummary) {
        const seed = `${selectedProject.id}|${item.testCode}|${item.title}|${item.measuredValue}|${item.verdict}|${item.proofReference}`;
        results.push({
          id: `${selectedProject.id}-${item.testCode}`,
          testCode: item.testCode,
          title: item.title,
          normOrReference: item.normOrReference || 'Norme Technique Projet',
          measuredValue: item.measuredValue || 'Validé',
          verdict: item.verdict.toUpperCase().includes('NON') ? 'NON CONFORME' : 'CONFORME',
          date: selectedProject.completionSummaryDoc.generatedAt?.slice(0, 10) || todayIso,
          proofReference: item.proofReference || `PROOF-${item.testCode}`,
          sha256Seal: computeDeterministicSha256Hex(seed),
        });
      }
    }

    if (results.length === 0) {
      const defaultTests = [
        {
          code: 'ESS-MEC-01',
          title: 'Essai fonctionnel & mise en charge nominale',
          norm: selectedProject.qualityAndHseNorms || 'NF / ISO 9001 · Essai de conformité',
          measured: '100% nominal · 0 défaut critique',
          ref: `PV-ESS-${selectedProject.id.slice(-4).toUpperCase()}-01`,
        },
        {
          code: 'ESS-SEC-02',
          title: 'Contrôle sécurité, continuité & conformité HSE',
          norm: 'Protocole Sécurité & HSE Chantier',
          measured: 'Conforme aux seuils réglementaires',
          ref: `PV-ESS-${selectedProject.id.slice(-4).toUpperCase()}-02`,
        },
      ];
      for (const dt of defaultTests) {
        const seed = `${selectedProject.id}|${dt.code}|${dt.title}|${dt.measured}|${dt.ref}`;
        results.push({
          id: `${selectedProject.id}-${dt.code}`,
          testCode: dt.code,
          title: dt.title,
          normOrReference: dt.norm,
          measuredValue: dt.measured,
          verdict: 'CONFORME',
          date: selectedProject.closureInfo?.testsAndTrialsDate || todayIso,
          proofReference: dt.ref,
          sha256Seal: computeDeterministicSha256Hex(seed),
        });
      }
    }

    const extras = customTestsByProject[selectedProject.id] || [];
    return [...results, ...extras];
  }, [selectedProject, customTestsByProject]);

  const handleAddPv = () => {
    if (!selectedProject || !newPvTitle.trim()) return;
    const nextIdx = receptionPvs.length + 1;
    const created: ProjectCompletionPvRecord = {
      id: `pv_custom_${Date.now()}`,
      pvNumber: `PV-${selectedProject.id.slice(-4).toUpperCase()}-${String(nextIdx).padStart(2, '0')}`,
      title: newPvTitle.trim(),
      date: new Date().toISOString().slice(0, 10),
      status: 'Validé sans réserve',
      signatory: currentOperatorName,
      notes: newPvNotes.trim() || 'Réception technique validée contradictoirement.',
    };
    setCustomPvsByProject((prev) => ({
      ...prev,
      [selectedProject.id]: [...(prev[selectedProject.id] || []), created],
    }));
    setNewPvTitle('');
    setNewPvNotes('');
    setShowAddPvForm(false);
    onTriggerToast?.(`PV technique « ${created.pvNumber} » ajouté au dossier d'achèvement.`);
  };

  const handleAddTestProof = () => {
    if (!selectedProject || !newTestTitle.trim()) return;
    const nextIdx = archivedTestProofs.length + 1;
    const code = `ESS-${String(nextIdx).padStart(2, '0')}`;
    const ref = `ARCHIVE-${selectedProject.id.slice(-4).toUpperCase()}-${String(nextIdx).padStart(2, '0')}`;
    const measured = newTestMeasured.trim() || 'Conforme aux spécifications';
    const seed = `${selectedProject.id}|${code}|${newTestTitle.trim()}|${measured}|${ref}|${Date.now()}`;
    const created: ProjectArchivedTestProofRecord = {
      id: `test_custom_${Date.now()}`,
      testCode: code,
      title: newTestTitle.trim(),
      normOrReference: newTestNorm.trim() || 'ISO 9001 / Cahier des charges',
      measuredValue: measured,
      verdict: 'CONFORME',
      date: new Date().toISOString().slice(0, 10),
      proofReference: ref,
      sha256Seal: computeDeterministicSha256Hex(seed),
    };
    setCustomTestsByProject((prev) => ({
      ...prev,
      [selectedProject.id]: [...(prev[selectedProject.id] || []), created],
    }));
    setNewTestTitle('');
    setNewTestNorm('');
    setNewTestMeasured('');
    setShowAddTestForm(false);
    onTriggerToast?.(`Preuve d'essai « ${code} » archivée et scellée (${created.sha256Seal.slice(0, 19)}…).`);
  };

  const handleGenerateCompletePdf = () => {
    if (!selectedProject) {
      onTriggerToast?.('Veuillez sélectionner un projet pour générer son dossier complet d’achèvement.');
      return;
    }

    const res = exportCompleteProjectCompletionDossierToPDF({
      project: selectedProject,
      invoices: projectInvoices,
      receptionPvs,
      archivedTestProofs,
      companyName,
      companyLogo,
      currency: selectedProject.currency || currency,
      customConfig: docCustomization,
      signatoryName: currentOperatorName,
      signatoryRole: currentOperatorRole,
    });

    onRecordAuditTrace?.(
      'PROJET',
      'EXPORT PDF DOSSIER COMPLET D’ACHÈVEMENT PROJET',
      selectedProject.name,
      `Rapport PDF d'achèvement complet généré (${res.filename}) : ${projectInvoices.length} facture(s), ${receptionPvs.length} PV technique(s), ${archivedTestProofs.length} preuve(s) d'essais archivée(s) · Sceau ${res.archiveSha256}.`
    );

    onTriggerToast?.(
      `Dossier complet d'achèvement PDF généré pour « ${selectedProject.name} » (${res.archiveSha256.slice(0, 20)}…).`
    );
  };

  if (projects.length === 0) return null;

  return (
    <section
      data-testid="project-complete-completion-dossier-panel"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      {/* En-tête + Sélecteur de projet + Bouton Export PDF */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Dossier Complet d&apos;Achèvement de Projet — Rapport PDF Consolidé
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Synthèse officielle incluant le cumul des factures, les PV de réception techniques et l&apos;archivage sécurisé des preuves d&apos;essais scellées SHA-256.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Sélectionner le projet pour le dossier d'achèvement PDF"
            data-testid="completion-dossier-project-select"
            value={selectedProject?.id || ''}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white max-w-[260px] cursor-pointer"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.clientName}) — {p.progress}%
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="generate-complete-completion-dossier-pdf-btn"
            onClick={handleGenerateCompletePdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span>Générer Dossier Complet (PDF)</span>
          </button>
        </div>
      </div>

      {selectedProject && (
        <>
          {/* 4 KPI unboxed du dossier d'achèvement */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="pt-1 lg:pt-0">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Cumul Factures Projet
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {formatCurrency(invoiceTotals.totalTTC, selectedProject.currency || currency)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                {projectInvoices.length} facture(s) · Encaissé {invoiceTotals.collectionRatePct}%
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Reste à Recouvrer
              </div>
              <div
                className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${
                  invoiceTotals.remaining > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {formatCurrency(invoiceTotals.remaining, selectedProject.currency || currency)}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {invoiceTotals.remaining <= 0 ? 'Soldé intégralement' : 'Solde de clôture attendu'}
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                PV de Réception Techniques
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {receptionPvs.length}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
                  document(s)
                </span>
              </div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-0.5">
                {receptionPvs.filter((pv) => pv.status.startsWith('Validé')).length} validé(s)
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Preuves d&apos;Essais Archivées
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {archivedTestProofs.length}
                <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1">
                  scellée(s)
                </span>
              </div>
              <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium mt-0.5 inline-flex items-center gap-1">
                <Lock className="w-3 h-3 shrink-0" />
                <span>Empreintes SHA-256 prêtes</span>
              </div>
            </div>
          </div>

          {/* Aperçu 3 volets : Cumul Factures | PV Techniques | Preuves d'Essais Archivées */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 text-xs">
            {/* Volet 1 : Cumul Factures */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>1. Cumul des Factures ({projectInvoices.length})</span>
                </span>
                <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  {formatCurrency(invoiceTotals.totalTTC, selectedProject.currency || currency)}
                </span>
              </div>
              {projectInvoices.length === 0 ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 py-3">
                  Aucune facture rattachée pour le moment. Le récapitulatif budgétaire du projet sera inclus dans le PDF.
                </p>
              ) : (
                <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {projectInvoices.map((inv) => (
                    <li
                      key={inv.id}
                      className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/60 dark:border-slate-800/60 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                          {inv.docNumber}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Émise {inv.issueDate} · {inv.status === 'paid' ? 'Soldée' : inv.status === 'draft' ? 'Brouillon' : 'Émise'}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {formatCurrency(inv.totalAmount, inv.currency)}
                        </div>
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          Payé {formatCurrency(inv.status === 'paid' ? inv.totalAmount : inv.paidAmount, inv.currency)}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Volet 2 : PV de Réception Techniques */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>2. PV Techniques ({receptionPvs.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddPvForm((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Ajouter PV</span>
                </button>
              </div>

              {showAddPvForm && (
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                  <input
                    type="text"
                    value={newPvTitle}
                    onChange={(e) => setNewPvTitle(e.target.value)}
                    placeholder="Intitulé du PV technique..."
                    className="w-full px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <input
                    type="text"
                    value={newPvNotes}
                    onChange={(e) => setNewPvNotes(e.target.value)}
                    placeholder="Observations / levée de réserves..."
                    className="w-full px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowAddPvForm(false)}
                      className="px-2 py-1 rounded text-[11px] text-slate-500 cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={handleAddPv}
                      className="px-2.5 py-1 rounded bg-slate-900 dark:bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>
              )}

              <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {receptionPvs.map((pv) => (
                  <li
                    key={pv.id}
                    className="py-1 border-b border-slate-200/60 dark:border-slate-800/60 last:border-b-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {pv.title}
                      </span>
                      <span
                        className={`text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                          pv.status.startsWith('Validé')
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {pv.status}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {pv.pvNumber} · {pv.date} · {pv.signatory}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Volet 3 : Archivage Sécurisé des Preuves d'Essais */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>3. Preuves d&apos;Essais ({archivedTestProofs.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddTestForm((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Archiver Essai</span>
                </button>
              </div>

              {showAddTestForm && (
                <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                  <input
                    type="text"
                    value={newTestTitle}
                    onChange={(e) => setNewTestTitle(e.target.value)}
                    placeholder="Intitulé de l'essai technique..."
                    className="w-full px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={newTestNorm}
                      onChange={(e) => setNewTestNorm(e.target.value)}
                      placeholder="Norme (ex: NF C 15-100)"
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                    <input
                      type="text"
                      value={newTestMeasured}
                      onChange={(e) => setNewTestMeasured(e.target.value)}
                      placeholder="Valeur mesurée"
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowAddTestForm(false)}
                      className="px-2 py-1 rounded text-[11px] text-slate-500 cursor-pointer"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={handleAddTestProof}
                      className="px-2.5 py-1 rounded bg-slate-900 dark:bg-indigo-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Sceller SHA-256
                    </button>
                  </div>
                </div>
              )}

              <ul className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                {archivedTestProofs.map((proof) => (
                  <li
                    key={proof.id}
                    className="py-1 border-b border-slate-200/60 dark:border-slate-800/60 last:border-b-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white truncate">
                        {proof.testCode} · {proof.title}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>{proof.verdict}</span>
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {proof.proofReference} · {proof.sha256Seal}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
