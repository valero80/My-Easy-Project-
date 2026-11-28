import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Package,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { CatalogItem } from './ErpModules';

export interface CategoryStockThresholdRule {
  category: string;
  minStockQty: number;
  criticalDaysThreshold: number;
  warningDaysThreshold: number;
  burnRateWindowDays?: 30 | 60 | 90 | 180;
  burnRateMultiplier?: number;
  useBurnRateDynamicThreshold?: boolean;
  autoAlertEnabled: boolean;
  updatedAt: string;
}

export type CategoryStockThresholdsMap = Record<string, CategoryStockThresholdRule>;

export function normalizeStockCategoryKey(raw?: string): string {
  return (raw || 'Général')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function getCategoryStockThresholdsStorageKey(tenantId: string): string {
  const safeTenant = (tenantId || 'default_tenant').trim() || 'default_tenant';
  return `mep_${safeTenant}_category_stock_thresholds_v1`;
}

export function loadCategoryStockThresholds(tenantId: string): CategoryStockThresholdsMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(getCategoryStockThresholdsStorageKey(tenantId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as CategoryStockThresholdsMap;
  } catch {
    return {};
  }
}

export function saveCategoryStockThresholds(
  tenantId: string,
  rules: CategoryStockThresholdsMap
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getCategoryStockThresholdsStorageKey(tenantId), JSON.stringify(rules));
  } catch {
    // Ignore storage quota errors
  }
}

export interface ResolvedItemStockThresholds {
  minStockQty: number;
  criticalDaysThreshold: number;
  warningDaysThreshold: number;
  burnRateWindowDays: 30 | 60 | 90 | 180;
  burnRateMultiplier: number;
  useBurnRateDynamicThreshold: boolean;
  autoAlertEnabled: boolean;
  hasCustomCategoryRule: boolean;
  matchedCategoryLabel?: string;
}

export function resolveCategoryThresholdForItem(
  item: Pick<CatalogItem, 'category' | 'minStockThreshold' | 'minStockAlert'>,
  rulesMap: CategoryStockThresholdsMap | undefined,
  defaultLeadTimeDays = 7
): ResolvedItemStockThresholds {
  const itemMin = Math.max(0, Number(item.minStockThreshold ?? item.minStockAlert) || 0);
  const key = normalizeStockCategoryKey(item.category);
  const rule = rulesMap?.[key];

  if (rule) {
    const criticalDays = Math.max(1, Math.round(Number(rule.criticalDaysThreshold) || 7));
    const warningDays = Math.max(
      criticalDays + 1,
      Math.round(Number(rule.warningDaysThreshold) || 21)
    );
    const minStockQty =
      Number(rule.minStockQty) > 0 ? Math.max(0, Math.round(Number(rule.minStockQty))) : itemMin;
    const rawWin = Number(rule.burnRateWindowDays);
    const burnRateWindowDays: 30 | 60 | 90 | 180 =
      rawWin === 30 || rawWin === 60 || rawWin === 90 || rawWin === 180 ? rawWin : 60;
    const rawMult = Number(rule.burnRateMultiplier);
    const burnRateMultiplier =
      Number.isFinite(rawMult) && rawMult >= 0.5 && rawMult <= 3 ? Number(rawMult.toFixed(2)) : 1.0;

    return {
      minStockQty,
      criticalDaysThreshold: criticalDays,
      warningDaysThreshold: warningDays,
      burnRateWindowDays,
      burnRateMultiplier,
      useBurnRateDynamicThreshold: rule.useBurnRateDynamicThreshold !== false,
      autoAlertEnabled: rule.autoAlertEnabled !== false,
      hasCustomCategoryRule: true,
      matchedCategoryLabel: rule.category,
    };
  }

  return {
    minStockQty: itemMin,
    criticalDaysThreshold: Math.max(7, defaultLeadTimeDays),
    warningDaysThreshold: 21,
    burnRateWindowDays: 60,
    burnRateMultiplier: 1.0,
    useBurnRateDynamicThreshold: true,
    autoAlertEnabled: true,
    hasCustomCategoryRule: false,
  };
}

export interface CategoryStockThresholdConfigPanelProps {
  catalogItems: CatalogItem[];
  rulesMap: CategoryStockThresholdsMap;
  onSaveRules: (nextRules: CategoryStockThresholdsMap) => void;
  onTriggerToast?: (msg: string) => void;
}

const DEFAULT_FALLBACK_CATEGORIES = [
  'Matériaux de Construction',
  'Électricité & Câblage',
  'Plomberie & Sanitaire',
  'Outillage & Équipement',
  'Consommables Chantier',
];

export const CategoryStockThresholdConfigPanel: React.FC<
  CategoryStockThresholdConfigPanelProps
> = ({ catalogItems, rulesMap, onSaveRules, onTriggerToast }) => {
  const [draftRules, setDraftRules] = useState<CategoryStockThresholdsMap>(() => ({
    ...rulesMap,
  }));
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newMinStockQty, setNewMinStockQty] = useState('10');
  const [newCriticalDays, setNewCriticalDays] = useState('7');
  const [newWarningDays, setNewWarningDays] = useState('21');
  const [savedFeedback, setSavedFeedback] = useState(false);

  // Synchroniser si changement de tenant ou règles externes
  React.useEffect(() => {
    setDraftRules({ ...rulesMap });
  }, [rulesMap]);

  const discoveredCategories = useMemo(() => {
    const map = new Map<string, { label: string; itemCount: number }>();

    catalogItems
      .filter((it) => it && it.itemType !== 'service' && it.stockable !== false)
      .forEach((it) => {
        const label = (it.category || 'Général').trim() || 'Général';
        const key = normalizeStockCategoryKey(label);
        const existing = map.get(key);
        if (existing) {
          existing.itemCount += 1;
        } else {
          map.set(key, { label, itemCount: 1 });
        }
      });

    Object.entries(draftRules).forEach(([key, rule]) => {
      if (!map.has(key)) {
        map.set(key, { label: rule.category, itemCount: 0 });
      }
    });

    if (map.size === 0) {
      DEFAULT_FALLBACK_CATEGORIES.forEach((cat) => {
        map.set(normalizeStockCategoryKey(cat), { label: cat, itemCount: 0 });
      });
    }

    return Array.from(map.entries())
      .map(([key, meta]) => ({
        key,
        label: meta.label,
        itemCount: meta.itemCount,
        rule: draftRules[key] || null,
      }))
      .sort((a, b) => b.itemCount - a.itemCount || a.label.localeCompare(b.label, 'fr'));
  }, [catalogItems, draftRules]);

  const configuredCount = Object.keys(draftRules).length;

  const updateCategoryField = (
    key: string,
    label: string,
    patch: Partial<CategoryStockThresholdRule>
  ) => {
    setDraftRules((prev) => {
      const current: CategoryStockThresholdRule = prev[key] || {
        category: label,
        minStockQty: 10,
        criticalDaysThreshold: 7,
        warningDaysThreshold: 21,
        autoAlertEnabled: true,
        updatedAt: new Date().toISOString(),
      };
      const nextRule: CategoryStockThresholdRule = {
        ...current,
        ...patch,
        category: label,
        updatedAt: new Date().toISOString(),
      };
      if (nextRule.warningDaysThreshold <= nextRule.criticalDaysThreshold) {
        nextRule.warningDaysThreshold = nextRule.criticalDaysThreshold + 5;
      }
      return {
        ...prev,
        [key]: nextRule,
      };
    });
    setSavedFeedback(false);
  };

  const handleRemoveRule = (key: string) => {
    setDraftRules((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    setSavedFeedback(false);
  };

  const handleAddCustomCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newCategoryName.trim();
    if (!label) return;
    const key = normalizeStockCategoryKey(label);
    const minQty = Math.max(0, Math.round(Number(newMinStockQty) || 0));
    const critDays = Math.max(1, Math.round(Number(newCriticalDays) || 7));
    const warnDays = Math.max(critDays + 1, Math.round(Number(newWarningDays) || 21));

    const nextRules: CategoryStockThresholdsMap = {
      ...draftRules,
      [key]: {
        category: label,
        minStockQty: minQty,
        criticalDaysThreshold: critDays,
        warningDaysThreshold: warnDays,
        autoAlertEnabled: true,
        updatedAt: new Date().toISOString(),
      },
    };
    setDraftRules(nextRules);
    onSaveRules(nextRules);
    setNewCategoryName('');
    setSavedFeedback(true);
    onTriggerToast?.(
      `Seuil personnalisé enregistré pour la catégorie « ${label} » (${minQty} u · critique ≤ ${critDays} j).`
    );
  };

  const handleSaveAll = () => {
    onSaveRules(draftRules);
    setSavedFeedback(true);
    onTriggerToast?.(
      `Seuils d'alerte de stock enregistrés (${Object.keys(draftRules).length} catégorie(s) configurée(s)) et appliqués au widget de rupture de stock.`
    );
  };

  const handleResetAll = () => {
    setDraftRules({});
    onSaveRules({});
    setSavedFeedback(false);
    onTriggerToast?.('Seuils personnalisés par catégorie réinitialisés aux valeurs par défaut.');
  };

  return (
    <section
      id="settings-category-stock-thresholds"
      data-testid="category-stock-threshold-config-panel"
      aria-label="Configuration des seuils d'alerte de stock par catégorie de produit"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-blue-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Seuils d&apos;alerte de stock par catégorie de produit
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Définissez des seuils personnalisés (stock minimum en unités et autonomie critique en jours) par catégorie. Ces règles pilotent directement le widget prédictif de rupture de stock et les alertes automatiques.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            {configuredCount} catégorie(s) personnalisée(s)
          </span>
          <button
            type="button"
            onClick={handleResetAll}
            disabled={configuredCount === 0}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réinitialiser</span>
          </button>
          <button
            type="button"
            data-testid="save-category-stock-thresholds-btn"
            onClick={handleSaveAll}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Enregistrer les seuils</span>
          </button>
        </div>
      </div>

      {savedFeedback && (
        <div className="px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            Configuration active : les nouveaux seuils par catégorie sont appliqués en temps réel dans le widget de rupture de stock.
          </span>
        </div>
      )}

      {/* Tableau de configuration par catégorie */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              <th className="py-2.5 px-3">Catégorie de produit</th>
              <th className="py-2.5 px-3 text-right">Stock min. (unités)</th>
              <th className="py-2.5 px-3 text-right">Seuil critique (jours)</th>
              <th className="py-2.5 px-3 text-right">Seuil surveillance (jours)</th>
              <th className="py-2.5 px-3 text-center">Alerte auto</th>
              <th className="py-2.5 px-3 text-right">Statut / Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {discoveredCategories.map(({ key, label, itemCount, rule }) => {
              const isConfigured = Boolean(rule);
              const minQty = rule ? rule.minStockQty : 10;
              const critDays = rule ? rule.criticalDaysThreshold : 7;
              const warnDays = rule ? rule.warningDaysThreshold : 21;
              const autoAlert = rule ? rule.autoAlertEnabled : true;

              return (
                <tr
                  key={key}
                  data-testid={`category-threshold-row-${key}`}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-950/60 transition-colors"
                >
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2">
                      <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{label}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {itemCount} article(s) stockable(s)
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="py-2.5 px-3 text-right">
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      aria-label={`Stock minimum pour ${label}`}
                      value={minQty}
                      onChange={(e) =>
                        updateCategoryField(key, label, {
                          minStockQty: Math.max(0, Math.round(Number(e.target.value) || 0)),
                        })
                      }
                      className="w-24 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-right font-mono tabular-nums text-xs text-slate-900 dark:text-white"
                    />
                  </td>

                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        max={180}
                        aria-label={`Seuil critique en jours pour ${label}`}
                        value={critDays}
                        onChange={(e) =>
                          updateCategoryField(key, label, {
                            criticalDaysThreshold: Math.max(
                              1,
                              Math.min(180, Math.round(Number(e.target.value) || 1))
                            ),
                          })
                        }
                        className="w-20 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-right font-mono tabular-nums text-xs text-slate-900 dark:text-white"
                      />
                      <span className="text-slate-500 font-mono">j</span>
                    </div>
                  </td>

                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="number"
                        min={2}
                        max={365}
                        aria-label={`Seuil de surveillance en jours pour ${label}`}
                        value={warnDays}
                        onChange={(e) =>
                          updateCategoryField(key, label, {
                            warningDaysThreshold: Math.max(
                              critDays + 1,
                              Math.min(365, Math.round(Number(e.target.value) || critDays + 1))
                            ),
                          })
                        }
                        className="w-20 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-right font-mono tabular-nums text-xs text-slate-900 dark:text-white"
                      />
                      <span className="text-slate-500 font-mono">j</span>
                    </div>
                  </td>

                  <td className="py-2.5 px-3 text-center">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoAlert}
                      onClick={() =>
                        updateCategoryField(key, label, {
                          autoAlertEnabled: !autoAlert,
                        })
                      }
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        autoAlert
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <BellRing className="w-3 h-3" />
                      <span>{autoAlert ? 'Activée' : 'Désactivée'}</span>
                    </button>
                  </td>

                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <span
                        className={`text-[11px] font-medium ${
                          isConfigured
                            ? 'text-blue-600 dark:text-sky-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {isConfigured ? 'Personnalisé' : 'Par défaut'}
                      </span>
                      {isConfigured && (
                        <button
                          type="button"
                          onClick={() => handleRemoveRule(key)}
                          title={`Supprimer la règle personnalisée pour ${label}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Formulaire d'ajout d'une nouvelle catégorie personnalisée */}
      <form
        onSubmit={handleAddCustomCategory}
        className="pt-3 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
      >
        <div className="sm:col-span-5">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Ajouter une règle pour une catégorie
          </label>
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="Ex : Quincaillerie, Câbles HTA, Peinture..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Stock min.
          </label>
          <input
            type="number"
            min={0}
            value={newMinStockQty}
            onChange={(e) => setNewMinStockQty(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-right font-mono tabular-nums text-xs text-slate-900 dark:text-white"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Critique (j)
          </label>
          <input
            type="number"
            min={1}
            max={180}
            value={newCriticalDays}
            onChange={(e) => setNewCriticalDays(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-right font-mono tabular-nums text-xs text-slate-900 dark:text-white"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={!newCategoryName.trim()}
            className="w-full px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-45 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Ajouter la catégorie</span>
          </button>
        </div>
      </form>
    </section>
  );
};
