import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Percent,
  Plus,
  RotateCcw,
  Save,
  Star,
  Trash2,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';

export type VatTierCategory =
  | 'standard'
  | 'intermediate'
  | 'reduced'
  | 'super_reduced'
  | 'exempt'
  | 'custom';

export interface VatTierRate {
  id: string;
  code: string;
  label: string;
  ratePct: number;
  category: VatTierCategory;
  isDefault?: boolean;
  active: boolean;
  description?: string;
}

export interface MultiTierVatBreakdownRow {
  tierId: string;
  code: string;
  label: string;
  ratePct: number;
  baseHT: number;
  taxAmount: number;
  lineCount: number;
}

export interface MultiTierVatComputationResult {
  totalBaseHT: number;
  totalTaxAmount: number;
  effectiveBlendedRatePct: number;
  hasMixedRates: boolean;
  rows: MultiTierVatBreakdownRow[];
}

export interface VatComputableLineItem {
  id: string;
  description: string;
  qty: number;
  unitPrice: number;
  stockable?: boolean;
  vatRatePct?: number;
  vatTierCode?: string;
}

export interface VatComputableRubrique {
  id: string;
  title: string;
  laborPercentage: number;
  items: VatComputableLineItem[];
}

const VAT_TIERS_STORAGE_PREFIX = 'mep_multi_tier_vat_rates_v1_';

export function getDefaultVatTiersForCountry(statutoryVatRate: number): VatTierRate[] {
  const normal = Number.isFinite(statutoryVatRate) && statutoryVatRate >= 0
    ? Number(statutoryVatRate.toFixed(2))
    : 18;

  const isFrenchLike = Math.abs(normal - 20) < 0.01;
  const intermediate = isFrenchLike ? 10 : Math.max(0, Number((normal * 0.5).toFixed(1)));
  const reduced = isFrenchLike ? 5.5 : Math.max(0, Number((normal * 0.25).toFixed(1)));

  return [
    {
      id: 'vat_standard',
      code: 'TVA-N',
      label: `Taux Normal (${normal}%)`,
      ratePct: normal,
      category: 'standard',
      isDefault: true,
      active: true,
      description: 'Taux légal de droit commun applicable aux fournitures et prestations standards.',
    },
    {
      id: 'vat_intermediate',
      code: 'TVA-I',
      label: `Taux Intermédiaire (${intermediate}%)`,
      ratePct: intermediate,
      category: 'intermediate',
      active: true,
      description: 'Travaux de rénovation, maintenance ou prestations éligibles au taux intermédiaire.',
    },
    {
      id: 'vat_reduced',
      code: 'TVA-R',
      label: `Taux Réduit (${reduced}%)`,
      ratePct: reduced,
      category: 'reduced',
      active: true,
      description: 'Équipements à haute performance énergétique, biens de première nécessité ou travaux éligibles.',
    },
    {
      id: 'vat_super_reduced',
      code: 'TVA-SR',
      label: 'Taux Super-Réduit (2.1%)',
      ratePct: 2.1,
      category: 'super_reduced',
      active: isFrenchLike,
      description: 'Taux particulier applicable aux produits et services spécifiques réglementés.',
    },
    {
      id: 'vat_exempt',
      code: 'TVA-0',
      label: 'Exonéré / Export (0%)',
      ratePct: 0,
      category: 'exempt',
      active: true,
      description: 'Prestations exonérées de TVA, exportations hors zone fiscale ou autoliquidation.',
    },
  ];
}

export function loadTenantVatTiers(
  tenantId: string,
  statutoryVatRate: number
): VatTierRate[] {
  const defaults = getDefaultVatTiersForCountry(statutoryVatRate);
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(`${VAT_TIERS_STORAGE_PREFIX}${tenantId || 'default'}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return defaults;
    return parsed
      .filter((item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx) => ({
        id: String(item.id || `vat_tier_${idx}`),
        code: String(item.code || `TVA-${idx + 1}`).toUpperCase().slice(0, 12),
        label: String(item.label || `Palier TVA ${idx + 1}`),
        ratePct: Math.min(100, Math.max(0, Number(item.ratePct) || 0)),
        category: (
          ['standard', 'intermediate', 'reduced', 'super_reduced', 'exempt', 'custom'].includes(
            String(item.category)
          )
            ? String(item.category)
            : 'custom'
        ) as VatTierCategory,
        isDefault: Boolean(item.isDefault),
        active: item.active !== false,
        description: item.description ? String(item.description) : '',
      }));
  } catch {
    return defaults;
  }
}

export function saveTenantVatTiers(tenantId: string, tiers: VatTierRate[]): VatTierRate[] {
  const sanitized = tiers.map((t, idx) => ({
    ...t,
    id: t.id || `vat_tier_${Date.now()}_${idx}`,
    code: (t.code || `TVA-${idx + 1}`).trim().toUpperCase().slice(0, 12),
    label: (t.label || `TVA ${t.ratePct}%`).trim(),
    ratePct: Number(Math.min(100, Math.max(0, Number(t.ratePct) || 0)).toFixed(2)),
    active: t.active !== false,
  }));
  if (sanitized.length > 0 && !sanitized.some((t) => t.isDefault && t.active)) {
    const firstActive = sanitized.find((t) => t.active) || sanitized[0];
    firstActive.isDefault = true;
    firstActive.active = true;
  }
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(
        `${VAT_TIERS_STORAGE_PREFIX}${tenantId || 'default'}`,
        JSON.stringify(sanitized)
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return sanitized;
}

export function resetTenantVatTiers(
  tenantId: string,
  statutoryVatRate: number
): VatTierRate[] {
  const defaults = getDefaultVatTiersForCountry(statutoryVatRate);
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(`${VAT_TIERS_STORAGE_PREFIX}${tenantId || 'default'}`);
    } catch {
      // ignore
    }
  }
  return defaults;
}

/**
 * Calcule la ventilation TVA multi-niveaux ligne par ligne sur toutes les rubriques d'un document.
 * Pour les produits stockables, la part proportionnelle de Main d'Œuvre de la rubrique hérite du taux de TVA de la ligne.
 */
export function computeMultiTierVatBreakdown(
  rubriques: VatComputableRubrique[],
  defaultDocVatRatePct: number,
  tiers: VatTierRate[],
  includeVat: boolean,
  forcedLaborPct?: number
): MultiTierVatComputationResult {
  const buckets = new Map<
    string,
    {
      tierId: string;
      code: string;
      label: string;
      ratePct: number;
      baseHT: number;
      taxAmount: number;
      lineCount: number;
    }
  >();

  const findTierMeta = (ratePct: number, tierCode?: string) => {
    if (tierCode) {
      const byCode = tiers.find(
        (t) => t.code.toUpperCase() === tierCode.toUpperCase()
      );
      if (byCode && Math.abs(byCode.ratePct - ratePct) < 0.01) {
        return byCode;
      }
    }
    const byRate = tiers.find((t) => Math.abs(t.ratePct - ratePct) < 0.01);
    if (byRate) return byRate;
    return {
      id: `rate_${ratePct}`,
      code: ratePct === 0 ? 'TVA-0' : `TVA-${ratePct}`,
      label: ratePct === 0 ? 'Exonéré (0%)' : `TVA ${ratePct}%`,
      ratePct,
    };
  };

  let totalBaseHT = 0;
  let totalTaxAmount = 0;

  rubriques.forEach((rub) => {
    const validItems = rub.items.map((it) => {
      const qty = Math.max(0, Number(it.qty) || 0);
      const unitPrice = Math.max(0, Number(it.unitPrice) || 0);
      const lineTotal = Number((qty * unitPrice).toFixed(2));
      return {
        ...it,
        stockable: it.stockable !== false,
        lineTotal,
      };
    });

    const hasStockable = validItems.some(
      (it) => it.stockable && (it.lineTotal > 0 || it.description.trim() !== '')
    );
    const effectiveLaborPct =
      hasStockable
        ? typeof forcedLaborPct === 'number' && Number.isFinite(forcedLaborPct)
          ? Math.max(0, forcedLaborPct)
          : Math.max(0, Number(rub.laborPercentage) || 0)
        : 0;

    validItems.forEach((it) => {
      const laborShare = it.stockable
        ? Number(((it.lineTotal * effectiveLaborPct) / 100).toFixed(2))
        : 0;
      const taxableLineBase = Number((it.lineTotal + laborShare).toFixed(2));
      const lineRate = !includeVat
        ? 0
        : typeof it.vatRatePct === 'number' && Number.isFinite(it.vatRatePct)
          ? Math.min(100, Math.max(0, Number(it.vatRatePct.toFixed(2))))
          : Math.min(100, Math.max(0, Number(defaultDocVatRatePct.toFixed(2))));

      const lineTax = Number(((taxableLineBase * lineRate) / 100).toFixed(2));
      totalBaseHT = Number((totalBaseHT + taxableLineBase).toFixed(2));
      totalTaxAmount = Number((totalTaxAmount + lineTax).toFixed(2));

      const meta = findTierMeta(lineRate, it.vatTierCode);
      const key = `${lineRate.toFixed(2)}|${meta.code}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.baseHT = Number((existing.baseHT + taxableLineBase).toFixed(2));
        existing.taxAmount = Number((existing.taxAmount + lineTax).toFixed(2));
        existing.lineCount += 1;
      } else {
        buckets.set(key, {
          tierId: meta.id,
          code: meta.code,
          label: meta.label,
          ratePct: lineRate,
          baseHT: taxableLineBase,
          taxAmount: lineTax,
          lineCount: 1,
        });
      }
    });
  });

  const rows = Array.from(buckets.values()).sort((a, b) => b.ratePct - a.ratePct);
  const effectiveBlendedRatePct =
    totalBaseHT > 0 ? Number(((totalTaxAmount / totalBaseHT) * 100).toFixed(2)) : 0;
  const distinctRates = new Set(rows.map((r) => r.ratePct));

  return {
    totalBaseHT,
    totalTaxAmount,
    effectiveBlendedRatePct,
    hasMixedRates: distinctRates.size > 1,
    rows,
  };
}

export interface MultiTierVatConfigPanelProps {
  tiers: VatTierRate[];
  statutoryVatRate: number;
  countryName?: string;
  currency?: Currency;
  compact?: boolean;
  onSaveTiers: (nextTiers: VatTierRate[]) => void;
  onResetDefaults: () => void;
  onTriggerToast?: (msg: string) => void;
}

const CATEGORY_LABELS: Record<VatTierCategory, string> = {
  standard: 'Taux normal',
  intermediate: 'Taux intermédiaire',
  reduced: 'Taux réduit',
  super_reduced: 'Super-réduit',
  exempt: 'Exonéré / 0%',
  custom: 'Personnalisé',
};

export const MultiTierVatConfigPanel: React.FC<MultiTierVatConfigPanelProps> = ({
  tiers,
  statutoryVatRate,
  countryName = 'Pays de l’entreprise',
  currency = 'XOF',
  compact = false,
  onSaveTiers,
  onResetDefaults,
  onTriggerToast,
}) => {
  const [draftTiers, setDraftTiers] = useState<VatTierRate[]>(tiers);
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [newRate, setNewRate] = useState('10');
  const [newCategory, setNewCategory] = useState<VatTierCategory>('custom');
  const [newDescription, setNewDescription] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  useEffect(() => {
    setDraftTiers(tiers);
    setHasUnsavedChanges(false);
  }, [tiers]);

  const activeCount = useMemo(
    () => draftTiers.filter((t) => t.active).length,
    [draftTiers]
  );

  const updateTier = (id: string, patch: Partial<VatTierRate>) => {
    setDraftTiers((prev) =>
      prev.map((tier) => {
        if (patch.isDefault) {
          return tier.id === id
            ? { ...tier, ...patch, isDefault: true, active: true }
            : { ...tier, isDefault: false };
        }
        return tier.id === id ? { ...tier, ...patch } : tier;
      })
    );
    setHasUnsavedChanges(true);
  };

  const removeTier = (id: string) => {
    if (draftTiers.length <= 1) {
      onTriggerToast?.('Au moins un palier de TVA doit être conservé.');
      return;
    }
    setDraftTiers((prev) => prev.filter((t) => t.id !== id));
    setHasUnsavedChanges(true);
  };

  const handleAddTier = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedRate = Number(String(newRate).replace(',', '.'));
    if (!Number.isFinite(parsedRate) || parsedRate < 0 || parsedRate > 100) {
      onTriggerToast?.('Saisissez un taux de TVA valide compris entre 0 et 100%.');
      return;
    }
    const cleanLabel = newLabel.trim() || `TVA Personnalisée (${parsedRate}%)`;
    const cleanCode =
      newCode.trim().toUpperCase() || `TVA-${String(parsedRate).replace('.', '')}`;
    const created: VatTierRate = {
      id: `vat_custom_${Date.now().toString(36)}`,
      code: cleanCode.slice(0, 12),
      label: cleanLabel,
      ratePct: Number(parsedRate.toFixed(2)),
      category: newCategory,
      active: true,
      description: newDescription.trim() || 'Palier de TVA personnalisé applicable par ligne de rubrique.',
    };
    setDraftTiers((prev) => [...prev, created]);
    setNewCode('');
    setNewLabel('');
    setNewDescription('');
    setHasUnsavedChanges(true);
    onTriggerToast?.(`Palier « ${created.label} » ajouté (pensez à enregistrer).`);
  };

  const handlePersist = () => {
    onSaveTiers(draftTiers);
    setHasUnsavedChanges(false);
    onTriggerToast?.(
      `Grille TVA multi-niveaux enregistrée (${draftTiers.filter((t) => t.active).length} taux actifs).`
    );
  };

  const sampleBase = currency === 'XOF' || currency === 'XAF' ? 100000 : 1000;

  return (
    <section
      data-testid="multi-tier-vat-config-panel"
      aria-label="Configuration des taux de TVA multi-niveaux"
      className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
        compact ? 'p-4 space-y-3' : 'p-5 space-y-4'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Percent className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Fiscalité multi-taux</span>
            <span aria-hidden="true">·</span>
            <span>{countryName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {activeCount} taux actif(s) / {draftTiers.length}
            </span>
          </div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-0.5">
            Configuration des taux de TVA multi-niveaux
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Définissez plusieurs niveaux de TVA (normal, intermédiaire, réduit, exonéré ou personnalisé) applicables sélectivement à chaque ligne des rubriques dans l&apos;éditeur de documents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onResetDefaults();
              onTriggerToast?.(
                `Grille TVA réinitialisée sur le barème légal (${statutoryVatRate}%).`
              );
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Barème par défaut</span>
          </button>
          <button
            type="button"
            data-testid="save-multi-tier-vat-btn"
            onClick={handlePersist}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              hasUnsavedChanges
                ? 'bg-blue-600 hover:bg-blue-500 text-white'
                : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {hasUnsavedChanges ? 'Enregistrer les taux' : 'Enregistré'}
            </span>
          </button>
        </div>
      </div>

      {/* Tableau des paliers configurés */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <th className="py-2 pr-2">Code</th>
              <th className="py-2 px-2">Intitulé du palier</th>
              <th className="py-2 px-2">Catégorie</th>
              <th className="py-2 px-2 text-right">Taux (%)</th>
              {!compact && (
                <th className="py-2 px-2 text-right">
                  Simulation ({formatCurrency(sampleBase, currency)} HT)
                </th>
              )}
              <th className="py-2 px-2 text-center">Par défaut</th>
              <th className="py-2 px-2 text-center">Actif</th>
              <th className="py-2 pl-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {draftTiers.map((tier) => (
              <tr
                key={tier.id}
                className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                  !tier.active ? 'opacity-55' : ''
                }`}
              >
                <td className="py-2 pr-2">
                  <input
                    type="text"
                    value={tier.code}
                    maxLength={12}
                    onChange={(e) =>
                      updateTier(tier.id, { code: e.target.value.toUpperCase() })
                    }
                    className="w-20 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono font-bold text-slate-900 dark:text-white"
                  />
                </td>
                <td className="py-2 px-2 min-w-[180px]">
                  <input
                    type="text"
                    value={tier.label}
                    onChange={(e) => updateTier(tier.id, { label: e.target.value })}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-semibold text-slate-900 dark:text-white"
                  />
                </td>
                <td className="py-2 px-2">
                  <select
                    value={tier.category}
                    onChange={(e) =>
                      updateTier(tier.id, {
                        category: e.target.value as VatTierCategory,
                      })
                    }
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-slate-700 dark:text-slate-200"
                  >
                    {(Object.keys(CATEGORY_LABELS) as VatTierCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-2 px-2 text-right">
                  <div className="inline-flex items-center gap-1 justify-end">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={tier.ratePct}
                      onChange={(e) =>
                        updateTier(tier.id, {
                          ratePct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                        })
                      }
                      className="w-20 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono tabular-nums font-bold text-right text-slate-900 dark:text-white"
                    />
                    <span className="font-mono text-slate-500">%</span>
                  </div>
                </td>
                {!compact && (
                  <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    +{formatCurrency((sampleBase * tier.ratePct) / 100, currency)}
                  </td>
                )}
                <td className="py-2 px-2 text-center">
                  <button
                    type="button"
                    onClick={() => updateTier(tier.id, { isDefault: true })}
                    title="Définir comme taux par défaut"
                    className={`p-1 rounded-md cursor-pointer transition-colors ${
                      tier.isDefault
                        ? 'text-amber-500'
                        : 'text-slate-300 dark:text-slate-600 hover:text-amber-500'
                    }`}
                  >
                    <Star
                      className={`w-4 h-4 ${tier.isDefault ? 'fill-amber-500' : ''}`}
                    />
                  </button>
                </td>
                <td className="py-2 px-2 text-center">
                  <input
                    type="checkbox"
                    checked={tier.active}
                    disabled={tier.isDefault}
                    onChange={(e) =>
                      updateTier(tier.id, { active: e.target.checked })
                    }
                    className="rounded text-blue-600 cursor-pointer"
                    title={
                      tier.isDefault
                        ? 'Le taux par défaut reste toujours actif'
                        : 'Activer ou désactiver ce palier dans l’éditeur'
                    }
                  />
                </td>
                <td className="py-2 pl-2 text-right">
                  <button
                    type="button"
                    disabled={draftTiers.length <= 1 || tier.isDefault}
                    onClick={() => removeTier(tier.id)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                    title="Supprimer ce palier"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Formulaire d'ajout d'un nouveau palier de TVA */}
      <form
        onSubmit={handleAddTier}
        className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end text-xs"
      >
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Code
          </label>
          <input
            type="text"
            value={newCode}
            maxLength={12}
            onChange={(e) => setNewCode(e.target.value.toUpperCase())}
            placeholder="TVA-10"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
          />
        </div>
        <div className="sm:col-span-4">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Intitulé du nouveau taux
          </label>
          <input
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Ex: TVA Rénovation Habitat (10%)"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-900 dark:text-white"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Taux (%)
          </label>
          <input
            type="number"
            min="0"
            max="100"
            step="0.1"
            value={newRate}
            onChange={(e) => setNewRate(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums font-bold text-right text-slate-900 dark:text-white"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Catégorie
          </label>
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as VatTierCategory)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
          >
            {(Object.keys(CATEGORY_LABELS) as VatTierCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            className="w-full py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter</span>
          </button>
        </div>
        {!compact && (
          <div className="sm:col-span-12 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                Tous les taux actifs apparaissent immédiatement dans le sélecteur TVA de chaque ligne des rubriques lors de l&apos;édition d&apos;un devis ou d&apos;une facture.
              </span>
            </span>
          </div>
        )}
      </form>
    </section>
  );
};
