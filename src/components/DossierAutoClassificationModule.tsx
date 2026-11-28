import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FolderKanban,
  FolderSync,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';

export type AutoClassifiableDocCategory =
  | 'site_photo'
  | 'technical_pdf'
  | 'meeting_minutes'
  | 'hse_quality_report';

export interface DocumentAutoClassificationRule {
  id: string;
  label: string;
  targetSubfolder: string;
  category: AutoClassifiableDocCategory;
  keywords: string[];
  mimePrefixes: string[];
  extensions: string[];
  enabled: boolean;
  priority: number;
}

export interface DossierAutoClassificationConfig {
  enabled: boolean;
  rules: DocumentAutoClassificationRule[];
  updatedAt: string;
}

export interface DocumentClassificationMatch {
  matched: boolean;
  ruleId: string | null;
  ruleLabel: string;
  targetSubfolder: string;
  category: AutoClassifiableDocCategory;
  matchedTokens: string[];
}

export const AUTO_CLASSIFICATION_DEFAULT_SUBFOLDERS: string[] = [
  'Rapports Technique',
  'Factures Clients',
  'Contrats',
  'PV Réception',
  'Photos de Chantier',
];

export const DEFAULT_DOCUMENT_AUTO_CLASSIFICATION_RULES: DocumentAutoClassificationRule[] = [
  {
    id: 'rule_pv_reception',
    label: 'PV de Réception & Comptes-Rendus',
    targetSubfolder: 'PV Réception',
    category: 'meeting_minutes',
    keywords: [
      'pv',
      'reception',
      'proces-verbal',
      'proces_verbal',
      'proces verbal',
      'constat',
      'livraison',
      'validation',
      'commission',
      'reunion',
      'compte-rendu',
      'compte rendu',
      'cr ',
      'cr_',
      'cr-',
    ],
    mimePrefixes: [],
    extensions: [],
    enabled: true,
    priority: 100,
  },
  {
    id: 'rule_factures_clients',
    label: 'Factures Clients, Devis & Paiements',
    targetSubfolder: 'Factures Clients',
    category: 'technical_pdf',
    keywords: [
      'facture',
      'invoice',
      'proforma',
      'devis',
      'avoir',
      'recu',
      'paiement',
      'acompte',
      'decompte',
      'reglement',
      'fac-',
      'fac_',
      'pro-',
      'dev-',
      'inv-',
    ],
    mimePrefixes: [],
    extensions: [],
    enabled: true,
    priority: 95,
  },
  {
    id: 'rule_contrats',
    label: 'Contrats, Marchés & Avenants',
    targetSubfolder: 'Contrats',
    category: 'technical_pdf',
    keywords: [
      'contrat',
      'contract',
      'marche',
      'avenant',
      'convention',
      'accord',
      'cctp',
      'ccap',
      'cahier des charges',
      'nda',
      'confidentialite',
      'engagement',
      'sous-traitance',
      'bon de commande',
    ],
    mimePrefixes: [],
    extensions: [],
    enabled: true,
    priority: 90,
  },
  {
    id: 'rule_rapports_technique',
    label: 'Rapports Technique, Plans & Études',
    targetSubfolder: 'Rapports Technique',
    category: 'hse_quality_report',
    keywords: [
      'rapport',
      'technique',
      'etude',
      'calcul',
      'plan',
      'schema',
      'doe',
      'as-built',
      'audit',
      'essai',
      'test',
      'mesure',
      'inspection',
      'diagnostic',
      'qhse',
      'hse',
      'securite',
      'qualite',
      'fiche technique',
      'spec',
    ],
    mimePrefixes: ['application/pdf'],
    extensions: ['.dwg', '.dxf', '.pdf', '.xlsx', '.xls', '.csv'],
    enabled: true,
    priority: 75,
  },
  {
    id: 'rule_photos_chantier',
    label: 'Photos de Chantier & Inspections Visuelles',
    targetSubfolder: 'Photos de Chantier',
    category: 'site_photo',
    keywords: ['photo', 'chantier', 'img_', 'dsc', 'image', 'visite', 'site', 'avant', 'apres'],
    mimePrefixes: ['image/'],
    extensions: ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.gif', '.svg'],
    enabled: true,
    priority: 65,
  },
];

function normalizeTextForClassifier(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function getDossierAutoClassifyStorageKey(tenantId: string): string {
  const safe = (tenantId || 'default').trim() || 'default';
  return `mep_${safe}_dossier_auto_classify_rules_v1`;
}

export function loadDossierAutoClassificationConfig(
  tenantId: string
): DossierAutoClassificationConfig {
  const fallback: DossierAutoClassificationConfig = {
    enabled: true,
    rules: DEFAULT_DOCUMENT_AUTO_CLASSIFICATION_RULES,
    updatedAt: new Date().toISOString(),
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(getDossierAutoClassifyStorageKey(tenantId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const rules =
      Array.isArray(parsed.rules) && parsed.rules.length > 0
        ? (parsed.rules as DocumentAutoClassificationRule[])
        : DEFAULT_DOCUMENT_AUTO_CLASSIFICATION_RULES;
    return {
      enabled: parsed.enabled !== false,
      rules,
      updatedAt: String(parsed.updatedAt || new Date().toISOString()),
    };
  } catch {
    return fallback;
  }
}

export function saveDossierAutoClassificationConfig(
  tenantId: string,
  config: DossierAutoClassificationConfig
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getDossierAutoClassifyStorageKey(tenantId), JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

export function classifyImportedDocument(params: {
  fileName: string;
  mimeType?: string;
  title?: string;
  notes?: string;
  rules: DocumentAutoClassificationRule[];
  fallbackSubfolder?: string;
  fallbackCategory?: AutoClassifiableDocCategory;
}): DocumentClassificationMatch {
  const cleanName = normalizeTextForClassifier(params.fileName || '');
  const cleanTitle = normalizeTextForClassifier(params.title || '');
  const cleanNotes = normalizeTextForClassifier(params.notes || '');
  const haystack = `${cleanName} ${cleanTitle} ${cleanNotes}`.trim();
  const mimeLower = String(params.mimeType || '').toLowerCase();

  const activeRules = [...params.rules]
    .filter((r) => r.enabled)
    .sort((a, b) => b.priority - a.priority);

  // Passe 1 : correspondance explicite par mots-clés (prioritaire sur l'extension générique .pdf / image)
  for (const rule of activeRules) {
    const matchedKeywords = rule.keywords
      .map((kw) => normalizeTextForClassifier(kw).trim())
      .filter((kw) => kw.length > 0 && haystack.includes(kw));

    if (matchedKeywords.length > 0) {
      return {
        matched: true,
        ruleId: rule.id,
        ruleLabel: rule.label,
        targetSubfolder: rule.targetSubfolder,
        category: rule.category,
        matchedTokens: matchedKeywords.slice(0, 3),
      };
    }
  }

  // Passe 2 : correspondance par type MIME ou extension de fichier
  for (const rule of activeRules) {
    const matchedMime = rule.mimePrefixes.find(
      (prefix) => prefix && mimeLower.startsWith(prefix.toLowerCase())
    );
    const matchedExt = rule.extensions.find(
      (ext) => ext && cleanName.endsWith(ext.toLowerCase())
    );

    if (matchedMime || matchedExt) {
      return {
        matched: true,
        ruleId: rule.id,
        ruleLabel: rule.label,
        targetSubfolder: rule.targetSubfolder,
        category: rule.category,
        matchedTokens: [matchedExt || matchedMime || 'type fichier'],
      };
    }
  }

  return {
    matched: false,
    ruleId: null,
    ruleLabel: 'Classement manuel par défaut',
    targetSubfolder: params.fallbackSubfolder || 'Rapports Technique',
    category: params.fallbackCategory || 'technical_pdf',
    matchedTokens: [],
  };
}

export interface DossierAutoClassificationPanelProps {
  config: DossierAutoClassificationConfig;
  existingDocsCount: number;
  onUpdateConfig: (next: DossierAutoClassificationConfig) => void;
  onReclassifyExistingDocuments: () => void;
  onTriggerToast?: (msg: string) => void;
}

export const DossierAutoClassificationPanel: React.FC<DossierAutoClassificationPanelProps> = ({
  config,
  existingDocsCount,
  onUpdateConfig,
  onReclassifyExistingDocuments,
  onTriggerToast,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [testSampleName, setTestSampleName] = useState('');
  const [newSubfolder, setNewSubfolder] = useState('');
  const [newKeywords, setNewKeywords] = useState('');
  const [newCategory, setNewCategory] = useState<AutoClassifiableDocCategory>('technical_pdf');

  const activeRulesCount = useMemo(
    () => config.rules.filter((r) => r.enabled).length,
    [config.rules]
  );

  const liveSimulation = useMemo(() => {
    const sample = testSampleName.trim();
    if (!sample) return null;
    const guessedMime = /\.(jpg|jpeg|png|webp|gif)$/i.test(sample)
      ? 'image/jpeg'
      : /\.pdf$/i.test(sample)
        ? 'application/pdf'
        : '';
    return classifyImportedDocument({
      fileName: sample,
      mimeType: guessedMime,
      title: sample,
      rules: config.rules,
    });
  }, [testSampleName, config.rules]);

  const handleToggleMaster = () => {
    const nextEnabled = !config.enabled;
    onUpdateConfig({
      ...config,
      enabled: nextEnabled,
      updatedAt: new Date().toISOString(),
    });
    onTriggerToast?.(
      nextEnabled
        ? 'Classement automatique des nouveaux documents importés activé.'
        : 'Classement automatique mis en pause (sélection manuelle du sous-dossier).'
    );
  };

  const handleToggleRule = (ruleId: string) => {
    onUpdateConfig({
      ...config,
      rules: config.rules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r)),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleEditRuleSubfolder = (ruleId: string, nextSubfolderName: string) => {
    onUpdateConfig({
      ...config,
      rules: config.rules.map((r) =>
        r.id === ruleId ? { ...r, targetSubfolder: nextSubfolderName } : r
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleEditRuleKeywords = (ruleId: string, rawCsv: string) => {
    const tokens = rawCsv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    onUpdateConfig({
      ...config,
      rules: config.rules.map((r) => (r.id === ruleId ? { ...r, keywords: tokens } : r)),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteRule = (ruleId: string) => {
    onUpdateConfig({
      ...config,
      rules: config.rules.filter((r) => r.id !== ruleId),
      updatedAt: new Date().toISOString(),
    });
    onTriggerToast?.('Règle de classement supprimée.');
  };

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    const subfolder = newSubfolder.trim();
    const kwList = newKeywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!subfolder || kwList.length === 0) {
      onTriggerToast?.(
        'Indiquez un nom de sous-dossier et au moins un mot-clé (séparés par des virgules).'
      );
      return;
    }

    const nextRule: DocumentAutoClassificationRule = {
      id: `rule_custom_${Date.now()}`,
      label: subfolder,
      targetSubfolder: subfolder,
      category: newCategory,
      keywords: kwList,
      mimePrefixes: [],
      extensions: [],
      enabled: true,
      priority: 110,
    };

    onUpdateConfig({
      ...config,
      rules: [nextRule, ...config.rules],
      updatedAt: new Date().toISOString(),
    });
    setNewSubfolder('');
    setNewKeywords('');
    onTriggerToast?.(`Nouvelle règle de classement automatique ajoutée → « ${subfolder} ».`);
  };

  const handleResetDefaults = () => {
    onUpdateConfig({
      enabled: true,
      rules: DEFAULT_DOCUMENT_AUTO_CLASSIFICATION_RULES,
      updatedAt: new Date().toISOString(),
    });
    onTriggerToast?.(
      'Règles de classement par défaut restaurées (Rapports Technique, Factures Clients, Contrats, PV Réception, Photos de Chantier).'
    );
  };

  return (
    <section
      data-testid="dossier-auto-classification-module"
      className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3 text-xs"
    >
      {/* En-tête compact + interrupteur */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-600/10 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
            <FolderKanban className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                Classement Automatique par Type de Document
              </h3>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  config.enabled
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {config.enabled
                  ? `Actif · ${activeRulesCount} règle(s)`
                  : 'Manuel (auto-tri en pause)'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Achemine automatiquement chaque nouveau fichier importé vers le bon sous-dossier (
              <strong className="text-slate-800 dark:text-slate-200">Rapports Technique</strong>,{' '}
              <strong className="text-slate-800 dark:text-slate-200">Factures Clients</strong>,{' '}
              <strong className="text-slate-800 dark:text-slate-200">Contrats</strong>,{' '}
              <strong className="text-slate-800 dark:text-slate-200">PV Réception</strong>,{' '}
              <strong className="text-slate-800 dark:text-slate-200">Photos de Chantier</strong>).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="toggle-dossier-auto-classify-btn"
            role="switch"
            aria-checked={config.enabled}
            onClick={handleToggleMaster}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              config.enabled
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{config.enabled ? 'Auto-classement : ON' : 'Auto-classement : OFF'}</span>
          </button>

          <button
            type="button"
            data-testid="reclassify-existing-dossiers-btn"
            onClick={onReclassifyExistingDocuments}
            disabled={existingDocsCount === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <FolderSync className="w-3.5 h-3.5 shrink-0" />
            <span>Reclasser existants ({existingDocsCount})</span>
          </button>

          <button
            type="button"
            data-testid="expand-auto-classify-rules-btn"
            onClick={() => setIsExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>{isExpanded ? 'Masquer les règles' : 'Configurer les règles'}</span>
          </button>
        </div>
      </div>

      {/* Panneau détaillé des règles + simulateur en direct */}
      {isExpanded && (
        <div className="pt-3 border-t border-indigo-200/70 dark:border-indigo-900/60 space-y-4">
          {/* Simulateur instantané */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <label
              htmlFor="auto-classify-test-input"
              className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap"
            >
              Tester un nom de fichier :
            </label>
            <input
              id="auto-classify-test-input"
              type="text"
              value={testSampleName}
              onChange={(e) => setTestSampleName(e.target.value)}
              placeholder="Ex: PV_Reception_Lot_Electricite.pdf, Facture_Client_2026.pdf, Contrat_Marche.docx..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
            {liveSimulation && (
              <div className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                → Sous-dossier :{' '}
                <span className="font-mono underline decoration-indigo-400">
                  {liveSimulation.targetSubfolder}
                </span>
                {liveSimulation.matchedTokens.length > 0 && (
                  <span className="text-slate-500 dark:text-slate-400 font-normal ml-1">
                    ({liveSimulation.matchedTokens.join(', ')})
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Tableau des règles actives */}
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-3 w-12">Actif</th>
                  <th className="py-2 px-3">Sous-dossier cible</th>
                  <th className="py-2 px-3">Mots-clés déclencheurs (séparés par virgule)</th>
                  <th className="py-2 px-3 text-right w-20">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {config.rules.map((rule) => (
                  <tr key={rule.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={() => handleToggleRule(rule.id)}
                        aria-label={`Activer la règle ${rule.targetSubfolder}`}
                        className="rounded border-slate-300 text-indigo-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-2 px-3 min-w-[180px]">
                      <input
                        type="text"
                        value={rule.targetSubfolder}
                        onChange={(e) => handleEditRuleSubfolder(rule.id, e.target.value)}
                        className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-white"
                      />
                    </td>
                    <td className="py-2 px-3 min-w-[280px]">
                      <input
                        type="text"
                        value={rule.keywords.join(', ')}
                        onChange={(e) => handleEditRuleKeywords(rule.id, e.target.value)}
                        className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-[11px] font-mono text-slate-700 dark:text-slate-300"
                      />
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteRule(rule.id)}
                        title="Supprimer cette règle"
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Ajout d'une nouvelle règle personnalisée */}
          <form
            onSubmit={handleAddRule}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
          >
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nouveau sous-dossier
              </label>
              <input
                type="text"
                value={newSubfolder}
                onChange={(e) => setNewSubfolder(e.target.value)}
                placeholder="Ex: Plans d'Exécution"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mots-clés (virgules)
              </label>
              <input
                type="text"
                value={newKeywords}
                onChange={(e) => setNewKeywords(e.target.value)}
                placeholder="Ex: plan, ferraillage, autocad, dwg"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Catégorie associée
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as AutoClassifiableDocCategory)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
              >
                <option value="technical_pdf">Plan / PDF Technique</option>
                <option value="meeting_minutes">PV / Compte-rendu</option>
                <option value="hse_quality_report">Rapport Technique / QHSE</option>
                <option value="site_photo">Photo de Chantier</option>
              </select>
            </div>
            <div className="sm:col-span-2 flex items-center gap-1.5">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </button>
              <button
                type="button"
                onClick={handleResetDefaults}
                title="Réinitialiser les règles par défaut"
                className="p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
