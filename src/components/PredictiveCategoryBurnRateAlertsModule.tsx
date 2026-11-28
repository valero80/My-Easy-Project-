import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellOff,
  BellRing,
  CheckCircle2,
  Flame,
  Plus,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { CatalogItem, StockMovementRecord } from './ErpModules';
import {
  CategoryStockThresholdRule,
  CategoryStockThresholdsMap,
  normalizeStockCategoryKey,
} from './CategoryStockThresholdConfigPanel';

export interface CategoryBurnRateAlertMetrics {
  key: string;
  label: string;
  itemsCount: number;
  totalCurrentStock: number;
  windowOutUnits: number;
  outMovementsCount: number;
  rawDailyBurnRate: number;
  adjustedDailyBurnRate: number;
  recent30DailyBurnRate: number;
  burnRateTrendPct: number;
  projectedCoverageDays: number | null;
  recommendedMinStockFromBurn: number;
  effectiveCriticalDays: number;
  effectiveWarningDays: number;
  effectiveWindowDays: 30 | 60 | 90 | 180;
  effectiveMultiplier: number;
  autoAlertEnabled: boolean;
  useBurnRateDynamicThreshold: boolean;
  isConfigured: boolean;
  status: 'critical' | 'warning' | 'healthy' | 'inactive';
  statusLabel: string;
  exposedItemsCount: number;
  rule: CategoryStockThresholdRule | null;
}

export interface PredictiveCategoryBurnRateAlertsModuleProps {
  catalogItems: CatalogItem[];
  stockMovements: StockMovementRecord[];
  rulesMap: CategoryStockThresholdsMap;
  onSaveRules: (nextRules: CategoryStockThresholdsMap) => void;
  onTriggerCategoryAlert?: (metrics: CategoryBurnRateAlertMetrics) => void;
  onTriggerToast?: (msg: string) => void;
}

const DEFAULT_CATEGORIES = [
  'Matériaux de Construction',
  'Électricité & Câblage',
  'Plomberie & Sanitaire',
  'Outillage & Équipement',
  'Consommables Chantier',
];

function parseDateMs(raw?: string): number | null {
  if (!raw) return null;
  const iso = raw.slice(0, 10);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const dt = new Date(raw);
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime();
}

export const PredictiveCategoryBurnRateAlertsModule: React.FC<
  PredictiveCategoryBurnRateAlertsModuleProps
> = ({
  catalogItems,
  stockMovements,
  rulesMap,
  onSaveRules,
  onTriggerCategoryAlert,
  onTriggerToast,
}) => {
  const [draftRules, setDraftRules] = useState<CategoryStockThresholdsMap>(() => ({
    ...rulesMap,
  }));
  const [statusFilter, setStatusFilter] = useState<'all' | 'alerts' | 'configured'>('all');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newWindowDays, setNewWindowDays] = useState<30 | 60 | 90 | 180>(60);
  const [newCriticalDays, setNewCriticalDays] = useState('10');
  const [newMultiplier, setNewMultiplier] = useState('1.2');
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    setDraftRules({ ...rulesMap });
  }, [rulesMap]);

  const categoryAnalytics = useMemo<CategoryBurnRateAlertMetrics[]>(() => {
    const now = new Date();
    const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 86400000;
    const recent30Cutoff = todayMs - 30 * dayMs;
    const prev30Cutoff = todayMs - 60 * dayMs;

    const stockableItems = catalogItems.filter(
      (item) => item && item.itemType !== 'service' && item.stockable !== false
    );
    const outMovements = stockMovements.filter((m) => m && m.movementType === 'OUT');

    // Index catalog items by category key
    const catBuckets = new Map<string, { label: string; items: CatalogItem[] }>();
    stockableItems.forEach((item) => {
      const label = (item.category || 'Général').trim() || 'Général';
      const key = normalizeStockCategoryKey(label);
      const bucket = catBuckets.get(key);
      if (bucket) {
        bucket.items.push(item);
      } else {
        catBuckets.set(key, { label, items: [item] });
      }
    });

    Object.entries(draftRules).forEach(([key, rule]) => {
      if (!catBuckets.has(key)) {
        catBuckets.set(key, { label: rule.category, items: [] });
      }
    });

    if (catBuckets.size === 0) {
      DEFAULT_CATEGORIES.forEach((label) => {
        catBuckets.set(normalizeStockCategoryKey(label), { label, items: [] });
      });
    }

    // Build lookup sets per item to match stock OUT movements accurately
    const results: CategoryBurnRateAlertMetrics[] = [];

    catBuckets.forEach((bucket, key) => {
      const rule = draftRules[key] || null;
      const effectiveWindowDays: 30 | 60 | 90 | 180 =
        rule?.burnRateWindowDays === 30 ||
        rule?.burnRateWindowDays === 60 ||
        rule?.burnRateWindowDays === 90 ||
        rule?.burnRateWindowDays === 180
          ? rule.burnRateWindowDays
          : 60;
      const effectiveCriticalDays = Math.max(1, Math.round(Number(rule?.criticalDaysThreshold) || 10));
      const effectiveWarningDays = Math.max(
        effectiveCriticalDays + 2,
        Math.round(Number(rule?.warningDaysThreshold) || Math.max(21, effectiveCriticalDays * 2))
      );
      const effectiveMultiplier =
        rule?.burnRateMultiplier && rule.burnRateMultiplier >= 0.5 && rule.burnRateMultiplier <= 3
          ? Number(rule.burnRateMultiplier.toFixed(2))
          : 1.2;
      const autoAlertEnabled = rule ? rule.autoAlertEnabled !== false : true;
      const useBurnRateDynamicThreshold = rule ? rule.useBurnRateDynamicThreshold !== false : true;

      const itemIdSet = new Set(bucket.items.map((it) => it.id));
      const itemSkuSet = new Set(
        bucket.items.map((it) => (it.sku || '').trim().toLowerCase()).filter(Boolean)
      );
      const itemNameSet = new Set(
        bucket.items.map((it) => (it.name || '').trim().toLowerCase()).filter(Boolean)
      );

      const matchedOutMoves = outMovements.filter((mv) => {
        if (mv.productId && itemIdSet.has(mv.productId)) return true;
        if (mv.itemId && itemIdSet.has(mv.itemId)) return true;
        const sku = (mv.productSku || '').trim().toLowerCase();
        if (sku && itemSkuSet.has(sku)) return true;
        const name = (mv.productName || mv.itemName || '').trim().toLowerCase();
        if (name && itemNameSet.has(name)) return true;
        return false;
      });

      const windowCutoff = todayMs - effectiveWindowDays * dayMs;
      let windowOutUnits = 0;
      let outMovementsCount = 0;
      let recent30Units = 0;
      let prev30Units = 0;
      let earliestMs = todayMs;

      for (const mv of matchedOutMoves) {
        const qty = Math.max(0, Number(mv.quantity) || 0);
        if (qty <= 0) continue;
        const dMs = parseDateMs(mv.date) ?? todayMs;
        if (dMs >= windowCutoff) {
          windowOutUnits += qty;
          outMovementsCount += 1;
          if (dMs < earliestMs) earliestMs = dMs;
        }
        if (dMs >= recent30Cutoff) {
          recent30Units += qty;
        } else if (dMs >= prev30Cutoff) {
          prev30Units += qty;
        }
      }

      // Fallback if all historical OUT movements are older than the selected window
      if (windowOutUnits === 0 && matchedOutMoves.length > 0) {
        for (const mv of matchedOutMoves) {
          const qty = Math.max(0, Number(mv.quantity) || 0);
          if (qty <= 0) continue;
          const dMs = parseDateMs(mv.date) ?? todayMs;
          windowOutUnits += qty;
          outMovementsCount += 1;
          if (dMs < earliestMs) earliestMs = dMs;
        }
      }

      const spanDays = Math.max(
        7,
        Math.min(effectiveWindowDays, Math.ceil((todayMs - earliestMs) / dayMs) + 1)
      );
      const windowDailyRate = windowOutUnits > 0 ? windowOutUnits / spanDays : 0;
      const recent30DailyBurnRate = recent30Units > 0 ? recent30Units / Math.min(30, spanDays) : 0;
      const prev30DailyRate = prev30Units > 0 ? prev30Units / 30 : 0;

      // Weighted velocity: 60% recent 30d + 40% historical window
      const rawDailyBurnRate =
        recent30DailyBurnRate > 0 && windowDailyRate > 0
          ? Number((recent30DailyBurnRate * 0.6 + windowDailyRate * 0.4).toFixed(2))
          : Number(windowDailyRate.toFixed(2));
      const adjustedDailyBurnRate = Number((rawDailyBurnRate * effectiveMultiplier).toFixed(2));

      const burnRateTrendPct =
        prev30DailyRate > 0
          ? Math.round(((recent30DailyBurnRate - prev30DailyRate) / prev30DailyRate) * 100)
          : recent30DailyBurnRate > 0
          ? 100
          : 0;

      const totalCurrentStock = bucket.items.reduce(
        (acc, it) => acc + Math.max(0, Number(it.stockQty) || 0),
        0
      );

      let projectedCoverageDays: number | null = null;
      if (bucket.items.length > 0 && totalCurrentStock <= 0) {
        projectedCoverageDays = 0;
      } else if (adjustedDailyBurnRate > 0) {
        projectedCoverageDays = Math.max(0, Math.floor(totalCurrentStock / adjustedDailyBurnRate));
      }

      const recommendedMinStockFromBurn =
        adjustedDailyBurnRate > 0
          ? Math.max(1, Math.ceil(adjustedDailyBurnRate * effectiveCriticalDays))
          : rule?.minStockQty || 10;

      // Count individual items in this category exposed under threshold
      const exposedItemsCount = bucket.items.filter((it) => {
        const stock = Math.max(0, Number(it.stockQty) || 0);
        const itemRuleMin = rule?.minStockQty || Number(it.minStockThreshold ?? it.minStockAlert) || 0;
        if (stock <= 0) return true;
        if (itemRuleMin > 0 && stock <= itemRuleMin) return true;
        if (adjustedDailyBurnRate > 0 && bucket.items.length > 0) {
          const avgPerItemBurn = adjustedDailyBurnRate / bucket.items.length;
          if (avgPerItemBurn > 0 && stock / avgPerItemBurn <= effectiveCriticalDays) {
            return true;
          }
        }
        return false;
      }).length;

      let status: CategoryBurnRateAlertMetrics['status'] = 'healthy';
      let statusLabel = 'Autonomie couverte';

      if (
        (projectedCoverageDays !== null && projectedCoverageDays <= effectiveCriticalDays) ||
        (bucket.items.length > 0 && totalCurrentStock <= 0)
      ) {
        status = 'critical';
        statusLabel = `Alerte critique (≤ ${effectiveCriticalDays} j)`;
      } else if (projectedCoverageDays !== null && projectedCoverageDays <= effectiveWarningDays) {
        status = 'warning';
        statusLabel = `Surveillance (≤ ${effectiveWarningDays} j)`;
      } else if (rawDailyBurnRate === 0) {
        status = 'inactive';
        statusLabel = 'Sans sortie historique';
      }

      results.push({
        key,
        label: bucket.label,
        itemsCount: bucket.items.length,
        totalCurrentStock: Math.round(totalCurrentStock * 100) / 100,
        windowOutUnits: Math.round(windowOutUnits * 100) / 100,
        outMovementsCount,
        rawDailyBurnRate,
        adjustedDailyBurnRate,
        recent30DailyBurnRate: Number(recent30DailyBurnRate.toFixed(2)),
        burnRateTrendPct,
        projectedCoverageDays,
        recommendedMinStockFromBurn,
        effectiveCriticalDays,
        effectiveWarningDays,
        effectiveWindowDays,
        effectiveMultiplier,
        autoAlertEnabled,
        useBurnRateDynamicThreshold,
        isConfigured: Boolean(rule),
        status,
        statusLabel,
        exposedItemsCount,
        rule,
      });
    });

    return results.sort((a, b) => {
      const rank = { critical: 0, warning: 1, healthy: 2, inactive: 3 };
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      return b.adjustedDailyBurnRate - a.adjustedDailyBurnRate || a.label.localeCompare(b.label, 'fr');
    });
  }, [catalogItems, stockMovements, draftRules]);

  const filteredCategories = useMemo(() => {
    if (statusFilter === 'alerts') {
      return categoryAnalytics.filter((c) => c.status === 'critical' || c.status === 'warning');
    }
    if (statusFilter === 'configured') {
      return categoryAnalytics.filter((c) => c.isConfigured);
    }
    return categoryAnalytics;
  }, [categoryAnalytics, statusFilter]);

  const summary = useMemo(() => {
    const criticalCount = categoryAnalytics.filter((c) => c.status === 'critical').length;
    const warningCount = categoryAnalytics.filter((c) => c.status === 'warning').length;
    const totalDailyBurn = categoryAnalytics.reduce((s, c) => s + c.adjustedDailyBurnRate, 0);
    const activeAutoRules = categoryAnalytics.filter((c) => c.isConfigured && c.autoAlertEnabled).length;
    return {
      criticalCount,
      warningCount,
      totalDailyBurn: Number(totalDailyBurn.toFixed(2)),
      activeAutoRules,
    };
  }, [categoryAnalytics]);

  const updateCategoryRule = (
    cat: CategoryBurnRateAlertMetrics,
    patch: Partial<CategoryStockThresholdRule>
  ) => {
    setDraftRules((prev) => {
      const existing: CategoryStockThresholdRule = prev[cat.key] || {
        category: cat.label,
        minStockQty: cat.recommendedMinStockFromBurn,
        criticalDaysThreshold: cat.effectiveCriticalDays,
        warningDaysThreshold: cat.effectiveWarningDays,
        burnRateWindowDays: cat.effectiveWindowDays,
        burnRateMultiplier: cat.effectiveMultiplier,
        useBurnRateDynamicThreshold: true,
        autoAlertEnabled: true,
        updatedAt: new Date().toISOString(),
      };
      const next: CategoryStockThresholdRule = {
        ...existing,
        ...patch,
        category: cat.label,
        updatedAt: new Date().toISOString(),
      };
      if (next.warningDaysThreshold <= next.criticalDaysThreshold) {
        next.warningDaysThreshold = next.criticalDaysThreshold + 7;
      }
      return {
        ...prev,
        [cat.key]: next,
      };
    });
    setSavedFeedback(false);
  };

  const handleAutoCalibrateAllFromBurnRate = () => {
    const calibrated: CategoryStockThresholdsMap = { ...draftRules };
    let count = 0;
    categoryAnalytics.forEach((cat) => {
      if (cat.rawDailyBurnRate > 0 || cat.itemsCount > 0) {
        const critDays = cat.effectiveCriticalDays;
        const warnDays = Math.max(critDays + 7, Math.round(critDays * 2));
        const mult = cat.effectiveMultiplier;
        const recMin =
          cat.adjustedDailyBurnRate > 0
            ? Math.max(1, Math.ceil(cat.adjustedDailyBurnRate * critDays))
            : Math.max(5, Math.ceil(cat.totalCurrentStock * 0.2));
        calibrated[cat.key] = {
          category: cat.label,
          minStockQty: recMin,
          criticalDaysThreshold: critDays,
          warningDaysThreshold: warnDays,
          burnRateWindowDays: cat.effectiveWindowDays,
          burnRateMultiplier: mult,
          useBurnRateDynamicThreshold: true,
          autoAlertEnabled: true,
          updatedAt: new Date().toISOString(),
        };
        count += 1;
      }
    });
    setDraftRules(calibrated);
    onSaveRules(calibrated);
    setSavedFeedback(true);
    onTriggerToast?.(
      `${count} catégorie(s) calibrée(s) automatiquement à partir du burn rate historique observé dans les mouvements de stock.`
    );
  };

  const handleSaveAll = () => {
    onSaveRules(draftRules);
    setSavedFeedback(true);
    onTriggerToast?.(
      `Alertes prédictives burn rate enregistrées (${Object.keys(draftRules).length} catégorie(s)) et synchronisées avec le moteur de rupture de stock.`
    );
  };

  const handleResetAll = () => {
    setDraftRules({});
    onSaveRules({});
    setSavedFeedback(false);
    onTriggerToast?.('Règles prédictives par catégorie réinitialisées.');
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newCategoryName.trim();
    if (!label) return;
    const key = normalizeStockCategoryKey(label);
    const critDays = Math.max(1, Math.min(180, Math.round(Number(newCriticalDays) || 10)));
    const mult = Math.max(0.5, Math.min(3, Number(newMultiplier) || 1.2));
    const nextRules: CategoryStockThresholdsMap = {
      ...draftRules,
      [key]: {
        category: label,
        minStockQty: 10,
        criticalDaysThreshold: critDays,
        warningDaysThreshold: Math.max(critDays + 7, critDays * 2),
        burnRateWindowDays: newWindowDays,
        burnRateMultiplier: Number(mult.toFixed(2)),
        useBurnRateDynamicThreshold: true,
        autoAlertEnabled: true,
        updatedAt: new Date().toISOString(),
      },
    };
    setDraftRules(nextRules);
    onSaveRules(nextRules);
    setNewCategoryName('');
    setSavedFeedback(true);
    onTriggerToast?.(
      `Alerte prédictive ajoutée pour « ${label} » (fenêtre ${newWindowDays}j · coeff. ${mult.toFixed(2)}x · alerte ≤ ${critDays}j).`
    );
  };

  return (
    <section
      data-testid="predictive-category-burn-rate-alerts-module"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* En-tête */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
              Alertes de Stock Prédictives par Catégorie (Burn Rate Historique)
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configurez des seuils dynamiques par famille de produits à partir de la vitesse réelle de consommation observée dans les sorties magasin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="calibrate-burn-rate-rules-btn"
            onClick={handleAutoCalibrateAllFromBurnRate}
            className="px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            title="Calculer et appliquer automatiquement les seuils minimums de chaque catégorie selon le burn rate historique"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Calibrer sur Burn Rate</span>
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            disabled={Object.keys(draftRules).length === 0}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 text-slate-700 dark:text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Réinitialiser</span>
          </button>
          <button
            type="button"
            data-testid="save-burn-rate-alerts-btn"
            onClick={handleSaveAll}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span>Enregistrer</span>
          </button>
        </div>
      </div>

      {/* Bandeau KPI synthétique (single elevation, tabular-nums) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-xs">
        <div className="px-4 py-3">
          <div className="text-slate-500 dark:text-slate-400">Catégories en alerte critique</div>
          <div className="mt-0.5 text-lg font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {summary.criticalCount}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              · {summary.warningCount} sous surveillance
            </span>
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-500 dark:text-slate-400">Burn rate cumulé (ajusté)</div>
          <div className="mt-0.5 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {summary.totalDailyBurn.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">u / jour</span>
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-500 dark:text-slate-400">Sorties magasin analysées</div>
          <div className="mt-0.5 text-lg font-mono font-bold tabular-nums text-slate-900 dark:text-white">
            {stockMovements.filter((m) => m.movementType === 'OUT').length}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">mouvements</span>
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-500 dark:text-slate-400">Règles actives</div>
          <div className="mt-0.5 text-lg font-mono font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
            {summary.activeAutoRules}{' '}
            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
              / {categoryAnalytics.length} catégories
            </span>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {savedFeedback && (
          <div className="px-3.5 py-2 rounded-lg border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Règles prédictives burn rate appliquées en temps réel dans les prévisions de rupture de stock et les notifications.
            </span>
          </div>
        )}

        {/* Barre de filtrage */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 font-semibold">
            {(
              [
                { id: 'all', label: `Toutes (${categoryAnalytics.length})` },
                {
                  id: 'alerts',
                  label: `En alerte (${summary.criticalCount + summary.warningCount})`,
                },
                {
                  id: 'configured',
                  label: `Personnalisées (${categoryAnalytics.filter((c) => c.isConfigured).length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Calcul pondéré : 60% vélocité 30 derniers jours + 40% historique de la fenêtre × coefficient de sécurité.
          </span>
        </div>

        {/* Matrice des catégories & Burn Rate */}
        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-3">Catégorie &amp; Stock</th>
                <th className="py-2.5 px-3 text-right">Burn Rate Historique</th>
                <th className="py-2.5 px-3 text-right">Autonomie Projetée</th>
                <th className="py-2.5 px-3">Fenêtre</th>
                <th className="py-2.5 px-3">Coeff. Sécurité</th>
                <th className="py-2.5 px-3 text-right">Seuil Alerte (j)</th>
                <th className="py-2.5 px-3 text-right">Stock Min. Suggéré</th>
                <th className="py-2.5 px-3">Statut Prédictif</th>
                <th className="py-2.5 px-3 text-right">Alerte</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {filteredCategories.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-8 px-4 text-center text-slate-500 dark:text-slate-400"
                  >
                    Aucune catégorie ne correspond à ce filtre.
                  </td>
                </tr>
              ) : (
                filteredCategories.map((cat) => (
                  <tr
                    key={cat.key}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {cat.label}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {cat.itemsCount} réf. · Stock : {cat.totalCurrentStock} u
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {cat.adjustedDailyBurnRate.toFixed(2)} u/j
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-end gap-1">
                        <span>{cat.windowOutUnits} u / {cat.outMovementsCount} sorties</span>
                        {cat.burnRateTrendPct !== 0 && (
                          <span
                            className={
                              cat.burnRateTrendPct > 15
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : cat.burnRateTrendPct < -10
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-500'
                            }
                          >
                            ({cat.burnRateTrendPct > 0 ? '+' : ''}
                            {cat.burnRateTrendPct}%)
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <span
                        className={`font-bold ${
                          cat.status === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : cat.status === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {cat.projectedCoverageDays === null ? '∞' : `${cat.projectedCoverageDays} j`}
                      </span>
                      {cat.exposedItemsCount > 0 && (
                        <div className="text-[10px] text-rose-600 dark:text-rose-400">
                          {cat.exposedItemsCount} réf. exposée(s)
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3">
                      <select
                        aria-label={`Fenêtre burn rate pour ${cat.label}`}
                        value={cat.effectiveWindowDays}
                        onChange={(e) =>
                          updateCategoryRule(cat, {
                            burnRateWindowDays: Number(e.target.value) as 30 | 60 | 90 | 180,
                          })
                        }
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-900 dark:text-white"
                      >
                        <option value={30}>30 j</option>
                        <option value={60}>60 j</option>
                        <option value={90}>90 j</option>
                        <option value={180}>180 j</option>
                      </select>
                    </td>

                    <td className="py-2.5 px-3">
                      <select
                        aria-label={`Coefficient sécurité burn rate pour ${cat.label}`}
                        value={cat.effectiveMultiplier}
                        onChange={(e) =>
                          updateCategoryRule(cat, {
                            burnRateMultiplier: Number(e.target.value),
                          })
                        }
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-900 dark:text-white"
                      >
                        <option value={1}>1.0x (Standard)</option>
                        <option value={1.2}>1.2x (Prudent)</option>
                        <option value={1.35}>1.35x (Chantier dense)</option>
                        <option value={1.5}>1.5x (Pic saisonnier)</option>
                      </select>
                    </td>

                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          max={180}
                          aria-label={`Seuil critique jours pour ${cat.label}`}
                          value={cat.effectiveCriticalDays}
                          onChange={(e) =>
                            updateCategoryRule(cat, {
                              criticalDaysThreshold: Math.max(
                                1,
                                Math.min(180, Math.round(Number(e.target.value) || 1))
                              ),
                            })
                          }
                          className="w-16 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-right font-mono tabular-nums text-[11px] text-slate-900 dark:text-white"
                        />
                        <span className="font-mono text-slate-400">j</span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                        {cat.recommendedMinStockFromBurn} u
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateCategoryRule(cat, {
                            minStockQty: cat.recommendedMinStockFromBurn,
                          })
                        }
                        className="text-[10px] font-sans text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 underline cursor-pointer"
                      >
                        Appliquer ({cat.rule?.minStockQty ?? 'auto'})
                      </button>
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          cat.status === 'critical'
                            ? 'text-rose-700 dark:text-rose-400'
                            : cat.status === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : cat.status === 'healthy'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {cat.status === 'critical' ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : cat.status === 'warning' ? (
                          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        ) : cat.status === 'healthy' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Activity className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{cat.statusLabel}</span>
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={cat.autoAlertEnabled}
                          onClick={() =>
                            updateCategoryRule(cat, {
                              autoAlertEnabled: !cat.autoAlertEnabled,
                            })
                          }
                          className={`p-1.5 rounded-md border cursor-pointer transition-colors ${
                            cat.autoAlertEnabled
                              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-400'
                          }`}
                          title={
                            cat.autoAlertEnabled
                              ? 'Alerte prédictive activée (cliquer pour mettre en pause)'
                              : 'Alerte prédictive en pause (cliquer pour activer)'
                          }
                        >
                          {cat.autoAlertEnabled ? (
                            <BellRing className="w-3.5 h-3.5" />
                          ) : (
                            <BellOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {onTriggerCategoryAlert &&
                          (cat.status === 'critical' || cat.status === 'warning') && (
                            <button
                              type="button"
                              onClick={() => onTriggerCategoryAlert(cat)}
                              className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              title="Déclencher immédiatement une alerte prédictive pour cette catégorie"
                            >
                              <Send className="w-3 h-3" />
                              <span>Alerter</span>
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Ajout rapide d'une catégorie personnalisée */}
        <form
          onSubmit={handleAddCategory}
          className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
        >
          <div className="sm:col-span-4">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Nouvelle catégorie à surveiller
            </label>
            <input
              type="text"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder="Ex : Câbles BT/HTA, Ciment, Quincaillerie..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Fenêtre burn rate
            </label>
            <select
              value={newWindowDays}
              onChange={(e) => setNewWindowDays(Number(e.target.value) as 30 | 60 | 90 | 180)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
            >
              <option value={30}>30 jours</option>
              <option value={60}>60 jours</option>
              <option value={90}>90 jours</option>
              <option value={180}>180 jours</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Coeff. sécurité
            </label>
            <select
              value={newMultiplier}
              onChange={(e) => setNewMultiplier(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white"
            >
              <option value="1">1.0x</option>
              <option value="1.2">1.2x</option>
              <option value="1.35">1.35x</option>
              <option value="1.5">1.5x</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Seuil critique (j)
            </label>
            <input
              type="number"
              min={1}
              max={180}
              value={newCriticalDays}
              onChange={(e) => setNewCriticalDays(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-right font-mono tabular-nums text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={!newCategoryName.trim()}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-45 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Ajouter</span>
            </button>
          </div>
        </form>
      </div>
    </section>
  );
};
