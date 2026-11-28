import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BellOff,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Download,
  Mail,
  PackageCheck,
  Search,
  Send,
  ShoppingCart,
  SlidersHorizontal,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import type { CatalogItem, StockMovementRecord } from './ErpModules';
import {
  CategoryStockThresholdsMap,
  resolveCategoryThresholdForItem,
} from './CategoryStockThresholdConfigPanel';

export interface PredictiveStockRuptureItem {
  item: CatalogItem;
  currentStock: number;
  minStockAlert: number;
  effectiveCriticalDays: number;
  effectiveWarningDays: number;
  autoAlertEnabled: boolean;
  hasCustomCategoryRule: boolean;
  matchedCategoryLabel?: string;
  historicalOutTotal: number;
  movementsCount: number;
  dailyConsumptionRate: number;
  daysUntilRupture: number | null;
  estimatedRuptureDate: string;
  recommendedOrderByDate: string;
  suggestedReorderQty: number;
  estimatedOrderCostHT: number;
  riskLevel: 'rupture' | 'critical' | 'warning' | 'healthy' | 'inactive';
  riskLabel: string;
  barColor: string;
  shortName: string;
}

export interface PredictiveStockRuptureWidgetProps {
  catalogItems: CatalogItem[];
  stockMovements: StockMovementRecord[];
  currency: Currency;
  tenantId?: string;
  categoryThresholds?: CategoryStockThresholdsMap;
  onOpenCategoryThresholdSettings?: () => void;
  autoEmailEnabled?: boolean;
  defaultAlertRecipientEmail?: string;
  onToggleAutoEmail?: (enabled: boolean) => void;
  onDispatchStockRuptureEmail?: (
    item: PredictiveStockRuptureItem,
    recipientEmail: string,
    isManual?: boolean
  ) => void | Promise<void>;
  onGeneratePurchaseOrder?: (
    items: Array<CatalogItem & { recommendedOrderQty: number; unitCostHT: number }>
  ) => void;
  onOpenWarehouse?: () => void;
  onTriggerToast?: (msg: string) => void;
}

type RiskFilter = 'all' | 'urgent' | 'to_order' | 'healthy';

function parseIsoDateSafe(raw?: string): Date | null {
  if (!raw) return null;
  const iso = raw.slice(0, 10);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function addDaysFormatted(base: Date, days: number): string {
  const next = new Date(base.getTime());
  next.setDate(next.getDate() + Math.max(0, Math.round(days)));
  return next.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function truncateLabel(value: string, maxLen = 22): string {
  const clean = (value || '').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

export const PredictiveStockRuptureWidget: React.FC<PredictiveStockRuptureWidgetProps> = ({
  catalogItems,
  stockMovements,
  currency,
  tenantId = 'default',
  categoryThresholds,
  onOpenCategoryThresholdSettings,
  autoEmailEnabled = true,
  defaultAlertRecipientEmail = '',
  onToggleAutoEmail,
  onDispatchStockRuptureEmail,
  onGeneratePurchaseOrder,
  onOpenWarehouse,
  onTriggerToast,
}) => {
  const [lookbackDays, setLookbackDays] = useState<30 | 60 | 90 | 365>(90);
  const [coverageTargetDays, setCoverageTargetDays] = useState<15 | 30 | 45 | 60>(30);
  const [supplierLeadTimeDays, setSupplierLeadTimeDays] = useState<number>(7);
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [alertRecipientEmail, setAlertRecipientEmail] = useState<string>(
    defaultAlertRecipientEmail || 'approvisionnement@entreprise.local'
  );
  const [dispatchedItemTimestamps, setDispatchedItemTimestamps] = useState<Record<string, string>>(
    {}
  );
  const autoNotifiedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (defaultAlertRecipientEmail && defaultAlertRecipientEmail.trim()) {
      setAlertRecipientEmail((prev) =>
        !prev || prev === 'approvisionnement@entreprise.local'
          ? defaultAlertRecipientEmail.trim()
          : prev
      );
    }
  }, [defaultAlertRecipientEmail]);

  const forecastItems = useMemo<PredictiveStockRuptureItem[]>(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const cutoffMs = todayStart.getTime() - lookbackDays * 86400000;
    const recent30Ms = todayStart.getTime() - 30 * 86400000;

    const stockableItems = catalogItems.filter(
      (item) => item && item.itemType !== 'service' && item.stockable !== false
    );

    const outMovements = stockMovements.filter((m) => m && m.movementType === 'OUT');

    return stockableItems
      .map((item) => {
        const currentStock = Math.max(0, Number(item.stockQty) || 0);
        const resolvedRule = resolveCategoryThresholdForItem(
          item,
          categoryThresholds,
          supplierLeadTimeDays
        );
        const minStockAlert = resolvedRule.minStockQty;
        const effectiveCriticalDays = resolvedRule.criticalDaysThreshold;
        const effectiveWarningDays = resolvedRule.warningDaysThreshold;
        const skuLower = (item.sku || '').trim().toLowerCase();
        const nameLower = (item.name || '').trim().toLowerCase();

        const itemOutMoves = outMovements.filter((m) => {
          if (m.productId && m.productId === item.id) return true;
          if (m.itemId && m.itemId === item.id) return true;
          if (skuLower && (m.productSku || '').trim().toLowerCase() === skuLower) return true;
          if (nameLower && (m.productName || m.itemName || '').trim().toLowerCase() === nameLower) {
            return true;
          }
          return false;
        });

        const effectiveLookbackDays = resolvedRule.hasCustomCategoryRule
          ? resolvedRule.burnRateWindowDays
          : lookbackDays;
        const effectiveCutoffMs = todayStart.getTime() - effectiveLookbackDays * 86400000;

        let windowOutQty = 0;
        let recent30OutQty = 0;
        let earliestMs = todayStart.getTime();
        let countedMoves = 0;

        for (const mv of itemOutMoves) {
          const qty = Math.max(0, Number(mv.quantity) || 0);
          if (qty <= 0) continue;
          const d = parseIsoDateSafe(mv.date);
          const dMs = d ? d.getTime() : todayStart.getTime();
          if (dMs >= effectiveCutoffMs) {
            windowOutQty += qty;
            countedMoves += 1;
            if (dMs < earliestMs) earliestMs = dMs;
          }
          if (dMs >= recent30Ms) {
            recent30OutQty += qty;
          }
        }

        // Si l'article n'a pas de sorties sur la fenêtre courante mais a un historique antérieur
        if (windowOutQty === 0 && itemOutMoves.length > 0) {
          for (const mv of itemOutMoves) {
            const qty = Math.max(0, Number(mv.quantity) || 0);
            if (qty <= 0) continue;
            const d = parseIsoDateSafe(mv.date);
            const dMs = d ? d.getTime() : todayStart.getTime();
            windowOutQty += qty;
            countedMoves += 1;
            if (dMs < earliestMs) earliestMs = dMs;
          }
        }

        const spanDays = Math.max(
          7,
          Math.min(
            effectiveLookbackDays,
            Math.ceil((todayStart.getTime() - earliestMs) / 86400000) + 1
          )
        );
        const windowDailyRate = windowOutQty > 0 ? windowOutQty / spanDays : 0;
        const recentDailyRate = recent30OutQty > 0 ? recent30OutQty / Math.min(30, spanDays) : 0;

        // Moyenne pondérée (60% tendance récente 30j + 40% historique fenêtre) * multiplicateur catégorie
        const rawDailyRate =
          recentDailyRate > 0 && windowDailyRate > 0
            ? recentDailyRate * 0.6 + windowDailyRate * 0.4
            : windowDailyRate;
        const dailyConsumptionRate = Number(
          (rawDailyRate * (resolvedRule.burnRateMultiplier || 1)).toFixed(2)
        );

        let daysUntilRupture: number | null = null;
        if (currentStock <= 0) {
          daysUntilRupture = 0;
        } else if (dailyConsumptionRate > 0) {
          daysUntilRupture = Math.max(0, Math.floor(currentStock / dailyConsumptionRate));
        }

        const estimatedRuptureDate =
          daysUntilRupture === null
            ? 'Aucune rupture prévue'
            : daysUntilRupture === 0
            ? 'Rupture active'
            : addDaysFormatted(todayStart, daysUntilRupture);

        const orderByOffset =
          daysUntilRupture === null ? null : Math.max(0, daysUntilRupture - supplierLeadTimeDays);
        const recommendedOrderByDate =
          orderByOffset === null
            ? '—'
            : orderByOffset === 0
            ? 'Immédiat'
            : addDaysFormatted(todayStart, orderByOffset);

        const targetStock =
          dailyConsumptionRate > 0
            ? Math.ceil(
                dailyConsumptionRate * (coverageTargetDays + supplierLeadTimeDays) +
                  minStockAlert
              )
            : minStockAlert > currentStock
            ? Math.ceil(minStockAlert * 1.5)
            : currentStock;

        const suggestedReorderQty = Math.max(0, targetStock - currentStock);
        const unitCostHT =
          Number(item.purchasePriceHT || item.purchasePrice) ||
          Math.round((Number(item.unitPrice) || 0) * 0.72);
        const estimatedOrderCostHT = Math.round(suggestedReorderQty * unitCostHT);

        let riskLevel: PredictiveStockRuptureItem['riskLevel'] = 'healthy';
        let riskLabel = 'Stock couvert';
        let barColor = '#16A34A';

        if (currentStock <= 0) {
          riskLevel = 'rupture';
          riskLabel = 'Rupture immédiate';
          barColor = '#DC2626';
        } else if (
          (daysUntilRupture !== null && daysUntilRupture <= effectiveCriticalDays) ||
          (minStockAlert > 0 && currentStock <= minStockAlert)
        ) {
          riskLevel = 'critical';
          riskLabel =
            minStockAlert > 0 && currentStock <= minStockAlert
              ? `Critique (≤ seuil ${minStockAlert})`
              : `Critique (≤ ${effectiveCriticalDays} j)`;
          barColor = '#DC2626';
        } else if (daysUntilRupture !== null && daysUntilRupture <= effectiveWarningDays) {
          riskLevel = 'warning';
          riskLabel = `Sous surveillance (≤ ${effectiveWarningDays} j)`;
          barColor = '#EA580C';
        } else if (dailyConsumptionRate === 0) {
          riskLevel = 'inactive';
          riskLabel = 'Sans sortie récente';
          barColor = '#64748B';
        }

        return {
          item,
          currentStock,
          minStockAlert,
          effectiveCriticalDays,
          effectiveWarningDays,
          autoAlertEnabled: resolvedRule.autoAlertEnabled,
          hasCustomCategoryRule: resolvedRule.hasCustomCategoryRule,
          matchedCategoryLabel: resolvedRule.matchedCategoryLabel,
          historicalOutTotal: Math.round(windowOutQty * 100) / 100,
          movementsCount: countedMoves,
          dailyConsumptionRate,
          daysUntilRupture,
          estimatedRuptureDate,
          recommendedOrderByDate,
          suggestedReorderQty,
          estimatedOrderCostHT,
          riskLevel,
          riskLabel,
          barColor,
          shortName: truncateLabel(item.name || item.sku, 20),
        };
      })
      .sort((a, b) => {
        const aDays = a.daysUntilRupture === null ? 99999 : a.daysUntilRupture;
        const bDays = b.daysUntilRupture === null ? 99999 : b.daysUntilRupture;
        if (aDays !== bDays) return aDays - bDays;
        return b.suggestedReorderQty - a.suggestedReorderQty;
      });
  }, [
    catalogItems,
    stockMovements,
    lookbackDays,
    coverageTargetDays,
    supplierLeadTimeDays,
    categoryThresholds,
  ]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return forecastItems.filter((row) => {
      if (riskFilter === 'urgent' && row.riskLevel !== 'rupture' && row.riskLevel !== 'critical') {
        return false;
      }
      if (riskFilter === 'to_order' && row.suggestedReorderQty <= 0) {
        return false;
      }
      if (riskFilter === 'healthy' && row.riskLevel !== 'healthy' && row.riskLevel !== 'inactive') {
        return false;
      }
      if (
        q &&
        !row.item.name.toLowerCase().includes(q) &&
        !(row.item.sku || '').toLowerCase().includes(q) &&
        !(row.item.category || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [forecastItems, riskFilter, searchQuery]);

  const chartData = useMemo(() => {
    return forecastItems
      .filter((r) => r.daysUntilRupture !== null)
      .slice(0, 10)
      .map((r) => ({
        ...r,
        cappedDays: Math.min(90, r.daysUntilRupture ?? 90),
      }));
  }, [forecastItems]);

  const summary = useMemo(() => {
    const urgentCount = forecastItems.filter(
      (r) => r.riskLevel === 'rupture' || r.riskLevel === 'critical'
    ).length;
    const toOrderRows = forecastItems.filter((r) => r.suggestedReorderQty > 0);
    const totalSuggestedUnits = toOrderRows.reduce((s, r) => s + r.suggestedReorderQty, 0);
    const totalReorderBudgetHT = toOrderRows.reduce((s, r) => s + r.estimatedOrderCostHT, 0);
    const soonest = forecastItems.find((r) => r.daysUntilRupture !== null);

    return {
      urgentCount,
      toOrderCount: toOrderRows.length,
      totalSuggestedUnits,
      totalReorderBudgetHT,
      soonest,
    };
  }, [forecastItems]);

  // Produits détectés en rupture imminente selon le seuil critique configuré par catégorie (ou < 7j par défaut)
  const customRulesActiveCount = useMemo(
    () => Object.keys(categoryThresholds || {}).length,
    [categoryThresholds]
  );

  const imminentUnder7DaysItems = useMemo(() => {
    return forecastItems.filter(
      (r) =>
        r.autoAlertEnabled &&
        ((r.daysUntilRupture !== null &&
          r.daysUntilRupture <= r.effectiveCriticalDays &&
          (r.dailyConsumptionRate > 0 || r.currentStock <= 0)) ||
          (r.minStockAlert > 0 && r.currentStock <= r.minStockAlert))
    );
  }, [forecastItems]);

  // Déclenchement automatique de notification e-mail (< 7 jours) dédupliqué par jour & niveau d'autonomie
  useEffect(() => {
    if (!autoEmailEnabled || !onDispatchStockRuptureEmail) return;
    const cleanEmail = alertRecipientEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) return;
    if (imminentUnder7DaysItems.length === 0) return;

    const todayIso = new Date().toISOString().slice(0, 10);
    const storageKey = `mep_${tenantId}_stock_rupture_7d_emailed_${todayIso}`;
    let persistedKeys: string[] = [];
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) persistedKeys = parsed;
      }
    } catch {
      persistedKeys = [];
    }

    const persistedSet = new Set<string>(persistedKeys);
    const newlyNotifiedIds: Record<string, string> = {};
    let didUpdateStorage = false;

    for (const row of imminentUnder7DaysItems) {
      const dedupeKey = `${row.item.id}:${row.daysUntilRupture}:${cleanEmail.toLowerCase()}`;
      if (autoNotifiedKeysRef.current.has(dedupeKey) || persistedSet.has(dedupeKey)) {
        continue;
      }
      autoNotifiedKeysRef.current.add(dedupeKey);
      persistedSet.add(dedupeKey);
      didUpdateStorage = true;
      newlyNotifiedIds[row.item.id] = new Date().toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      });
      void onDispatchStockRuptureEmail(row, cleanEmail, false);
    }

    if (didUpdateStorage) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(Array.from(persistedSet)));
      } catch {
        // Ignore quota errors
      }
    }
    if (Object.keys(newlyNotifiedIds).length > 0) {
      setDispatchedItemTimestamps((prev) => ({ ...prev, ...newlyNotifiedIds }));
    }
  }, [
    autoEmailEnabled,
    imminentUnder7DaysItems,
    alertRecipientEmail,
    tenantId,
    onDispatchStockRuptureEmail,
  ]);

  const handleManualDispatchAllUnder7Days = () => {
    if (imminentUnder7DaysItems.length === 0) {
      onTriggerToast?.('Aucun produit en rupture sous 7 jours détecté selon le burn rate actuel.');
      return;
    }
    const cleanEmail = alertRecipientEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      onTriggerToast?.("Veuillez saisir une adresse e-mail de destinataire valide pour l'alerte.");
      return;
    }
    const nowTime = new Date().toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const stamped: Record<string, string> = {};
    for (const row of imminentUnder7DaysItems) {
      stamped[row.item.id] = nowTime;
      void onDispatchStockRuptureEmail?.(row, cleanEmail, true);
    }
    setDispatchedItemTimestamps((prev) => ({ ...prev, ...stamped }));
  };

  const selectedToOrder = useMemo(() => {
    const explicit = forecastItems.filter(
      (r) => selectedIds[r.item.id] && r.suggestedReorderQty > 0
    );
    if (explicit.length > 0) return explicit;
    return forecastItems.filter(
      (r) =>
        r.suggestedReorderQty > 0 &&
        (r.riskLevel === 'rupture' || r.riskLevel === 'critical' || r.riskLevel === 'warning')
    );
  }, [forecastItems, selectedIds]);

  const handleTriggerReplenishmentPO = () => {
    if (selectedToOrder.length === 0) {
      onTriggerToast?.('Aucun article ne nécessite de réapprovisionnement pour ces paramètres.');
      return;
    }
    if (onGeneratePurchaseOrder) {
      onGeneratePurchaseOrder(
        selectedToOrder.map((row) => ({
          ...row.item,
          recommendedOrderQty: row.suggestedReorderQty,
          unitCostHT:
            Number(row.item.purchasePriceHT || row.item.purchasePrice) ||
            Math.round((Number(row.item.unitPrice) || 0) * 0.72),
        }))
      );
    } else if (onOpenWarehouse) {
      onOpenWarehouse();
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'SKU',
      'Article',
      'Stock Actuel',
      'Seuil Alerte',
      'Conso Jour (u/j)',
      'Jours Autonomie',
      'Date Rupture Estimée',
      'Commander Avant',
      'Qté Réappro Suggérée',
      'Budget Estimé HT',
      'Statut',
    ];
    const lines = filteredItems.map((r) =>
      [
        r.item.sku,
        `"${(r.item.name || '').replace(/"/g, '""')}"`,
        r.currentStock,
        r.minStockAlert,
        r.dailyConsumptionRate.toFixed(2),
        r.daysUntilRupture === null ? 'N/A' : r.daysUntilRupture,
        `"${r.estimatedRuptureDate}"`,
        `"${r.recommendedOrderByDate}"`,
        r.suggestedReorderQty,
        r.estimatedOrderCostHT,
        `"${r.riskLabel}"`,
      ].join(';')
    );
    const blob = new Blob([`\uFEFF${[headers.join(';'), ...lines].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Prevision_Rupture_Stock_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast?.(
      `Plan prédictif de réapprovisionnement exporté (${filteredItems.length} article(s)).`
    );
  };

  return (
    <section
      data-testid="predictive-stock-rupture-widget"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 transition-all duration-200 hover:-translate-y-1 hover:shadow-lg"
    >
      {/* En-tête & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Analyse Prédictive des Stocks — Dates de Rupture &amp; Réapprovisionnement
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Projection de la vitesse de consommation historique (sorties magasin) pour anticiper la date exacte de rupture par article et calculer les quantités optimales à commander.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenCategoryThresholdSettings && (
            <button
              type="button"
              data-testid="predictive-stock-open-category-thresholds-btn"
              onClick={onOpenCategoryThresholdSettings}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                Seuils par catégorie{customRulesActiveCount > 0 ? ` (${customRulesActiveCount})` : ''}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Plan Réappro (.csv)</span>
          </button>

          <button
            type="button"
            data-testid="predictive-stock-generate-po-btn"
            onClick={handleTriggerReplenishmentPO}
            disabled={selectedToOrder.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span>
              Commander ({selectedToOrder.length} réf.)
            </span>
          </button>
        </div>
      </div>

      {/* Paramètres de modélisation */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs">
        <div className="md:col-span-4 flex items-center justify-between gap-2">
          <span className="font-medium text-slate-600 dark:text-slate-300">
            Historique analysé
          </span>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            {([30, 60, 90, 365] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setLookbackDays(d)}
                className={`px-2 py-1 rounded-md font-semibold cursor-pointer whitespace-nowrap ${
                  lookbackDays === d
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {d === 365 ? '12m' : `${d}j`}
              </button>
            ))}
          </div>
        </div>

        <div className="md:col-span-4 flex items-center justify-between gap-2">
          <span className="font-medium text-slate-600 dark:text-slate-300">
            Couverture cible
          </span>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            {([15, 30, 45, 60] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setCoverageTargetDays(d)}
                className={`px-2 py-1 rounded-md font-semibold cursor-pointer whitespace-nowrap ${
                  coverageTargetDays === d
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {d}j
              </button>
            ))}
          </div>
        </div>

        <div className="md:col-span-4 flex items-center justify-between gap-2">
          <label
            htmlFor="predictive-lead-time-input"
            className="font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
          >
            Délai fournisseur (j)
          </label>
          <input
            id="predictive-lead-time-input"
            type="number"
            min={1}
            max={90}
            value={supplierLeadTimeDays}
            onChange={(e) =>
              setSupplierLeadTimeDays(Math.max(1, Math.min(90, Number(e.target.value) || 7)))
            }
            className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-right font-mono tabular-nums text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Bandeau de notification e-mail automatique pour rupture < 7 jours selon le burn rate */}
      <div
        data-testid="predictive-stock-auto-email-bar"
        className={`flex flex-col xl:flex-row xl:items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
          imminentUnder7DaysItems.length > 0
            ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30'
            : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40'
        }`}
      >
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <Mail
            className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
              imminentUnder7DaysItems.length > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-indigo-600 dark:text-indigo-400'
            }`}
          />
          <div className="min-w-0">
            <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                Alertes automatiques (E-mail / WhatsApp / SMS) — Seuils par catégorie &amp; burn rate
              </span>
              <span
                className={`font-mono tabular-nums font-bold ${
                  imminentUnder7DaysItems.length > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                · {imminentUnder7DaysItems.length} produit(s) sous seuil
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              {imminentUnder7DaysItems.length > 0
                ? autoEmailEnabled
                  ? `Notification multi-canal active : chaque produit dépassant le seuil critique de sa catégorie (${customRulesActiveCount} règle(s) active(s)) déclenche une alerte vers ${alertRecipientEmail}.`
                  : `${imminentUnder7DaysItems.length} produit(s) sous seuil critique : réactivez l'envoi auto ou déclenchez un envoi manuel.`
                : `Aucun article sous le seuil critique défini (${customRulesActiveCount > 0 ? `${customRulesActiveCount} catégorie(s) personnalisée(s)` : '7 jours par défaut'}). La surveillance reste active.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            type="email"
            aria-label="Adresse e-mail destinataire alerte rupture stock"
            value={alertRecipientEmail}
            onChange={(e) => setAlertRecipientEmail(e.target.value)}
            placeholder="achats@entreprise.com"
            className="w-52 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
          />

          <button
            type="button"
            data-testid="toggle-stock-rupture-auto-email-btn"
            onClick={() => onToggleAutoEmail?.(!autoEmailEnabled)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              autoEmailEnabled
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            {autoEmailEnabled ? (
              <BellRing className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <BellOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{autoEmailEnabled ? 'Auto < 7j : Activée' : 'Auto < 7j : Pause'}</span>
          </button>

          <button
            type="button"
            data-testid="dispatch-stock-rupture-email-now-btn"
            onClick={handleManualDispatchAllUnder7Days}
            disabled={imminentUnder7DaysItems.length === 0 || !onDispatchStockRuptureEmail}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5 shrink-0" />
            <span>Envoyer alerte ({imminentUnder7DaysItems.length})</span>
          </button>
        </div>
      </div>

      {/* 4 KPI unboxed */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-slate-200 dark:border-slate-800 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="pt-1 lg:pt-0">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Articles à risque critique
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
            {summary.urgentCount}
            <span className="text-xs font-normal text-slate-400 ml-1">
              / {forecastItems.length}
            </span>
          </div>
        </div>

        <div className="pt-1 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Rupture la plus proche
          </div>
          <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 truncate">
            {summary.soonest ? summary.soonest.estimatedRuptureDate : 'Aucune'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {summary.soonest ? summary.soonest.item.name : 'Stocks stables'}
          </div>
        </div>

        <div className="pt-1 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Quantité suggérée à commander
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {summary.totalSuggestedUnits.toLocaleString('fr-FR')}
            <span className="text-xs font-normal text-slate-400 ml-1">
              ({summary.toOrderCount} réf.)
            </span>
          </div>
        </div>

        <div className="pt-1 lg:pt-0 lg:pl-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Budget réappro estimé HT
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {formatCurrency(summary.totalReorderBudgetHT, currency)}
          </div>
        </div>
      </div>

      {/* Graphique jours d'autonomie restants */}
      {chartData.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Autonomie restante estimée (en jours) — 10 articles les plus exposés
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Seuil délai fournisseur : {supplierLeadTimeDays} j
            </span>
          </div>
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 6, right: 24, left: 10, bottom: 6 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke="#94A3B8"
                  strokeOpacity={0.22}
                />
                <XAxis
                  type="number"
                  domain={[0, 90]}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  tickFormatter={(v) => `${v}j`}
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={135}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                />
                <ReferenceLine
                  x={supplierLeadTimeDays}
                  stroke="#DC2626"
                  strokeDasharray="4 4"
                  label={{
                    value: `Délai ${supplierLeadTimeDays}j`,
                    position: 'top',
                    fill: '#DC2626',
                    fontSize: 10,
                  }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const row = payload[0].payload as PredictiveStockRuptureItem;
                    return (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3 text-xs space-y-1 min-w-[230px]">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {row.item.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.item.sku} · {row.riskLabel}
                        </div>
                        <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-0.5 font-mono tabular-nums">
                          <div className="flex justify-between gap-3">
                            <span className="font-sans text-slate-500">Stock actuel :</span>
                            <span className="font-semibold">
                              {row.currentStock} {row.item.unit}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3">
                            <span className="font-sans text-slate-500">Conso moyenne :</span>
                            <span>
                              {row.dailyConsumptionRate.toFixed(2)} {row.item.unit}/j
                            </span>
                          </div>
                          <div className="flex justify-between gap-3">
                            <span className="font-sans text-slate-500">Rupture estimée :</span>
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              {row.estimatedRuptureDate}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3">
                            <span className="font-sans text-slate-500">Réappro suggéré :</span>
                            <span className="font-bold text-indigo-600 dark:text-indigo-400">
                              +{row.suggestedReorderQty} {row.item.unit}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="cappedDays" radius={[0, 4, 4, 0]} maxBarSize={18}>
                  {chartData.map((entry) => (
                    <Cell key={entry.item.id} fill={entry.barColor} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Filtres et tableau prédictif */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Tous (${forecastItems.length})` },
              { id: 'urgent', label: `Critiques (${summary.urgentCount})` },
              { id: 'to_order', label: `À réapprovisionner (${summary.toOrderCount})` },
              {
                id: 'healthy',
                label: `Couverts (${forecastItems.filter((r) => r.riskLevel === 'healthy' || r.riskLevel === 'inactive').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRiskFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                riskFilter === tab.id
                  ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher SKU ou article..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          <PackageCheck className="w-6 h-6 mx-auto mb-2 text-slate-400" />
          Aucun article stockable ne correspond à ce filtre.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl max-h-[380px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2.5 px-3 w-8">Sel.</th>
                <th className="py-2.5 px-3">Article &amp; SKU</th>
                <th className="py-2.5 px-3 text-right">Stock Actuel</th>
                <th className="py-2.5 px-3 text-right">Conso / Jour</th>
                <th className="py-2.5 px-3 text-right">Autonomie</th>
                <th className="py-2.5 px-3 text-right">Rupture Estimée</th>
                <th className="py-2.5 px-3 text-right">Commander Avant</th>
                <th className="py-2.5 px-3 text-right">Qté Suggérée</th>
                <th className="py-2.5 px-3 text-right">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredItems.map((row) => (
                <tr
                  key={row.item.id}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <td className="py-2.5 px-3">
                    <input
                      type="checkbox"
                      checked={Boolean(selectedIds[row.item.id])}
                      disabled={row.suggestedReorderQty <= 0}
                      onChange={(e) =>
                        setSelectedIds((prev) => ({
                          ...prev,
                          [row.item.id]: e.target.checked,
                        }))
                      }
                      aria-label={`Sélectionner ${row.item.name}`}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {row.item.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {row.item.sku} · {row.movementsCount} sortie(s) ({row.historicalOutTotal}{' '}
                      {row.item.unit})
                      {row.hasCustomCategoryRule && (
                        <span className="ml-1.5 text-indigo-600 dark:text-indigo-400 font-sans font-semibold">
                          · Règle {row.matchedCategoryLabel}: min {row.minStockAlert} / {row.effectiveCriticalDays}j
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {row.currentStock}
                    </span>{' '}
                    <span className="text-slate-400">{row.item.unit}</span>
                    {row.minStockAlert > 0 && (
                      <div className="text-[10px] text-slate-400">
                        Seuil min : {row.minStockAlert}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {row.dailyConsumptionRate > 0
                      ? `${row.dailyConsumptionRate.toFixed(2)} ${row.item.unit}/j`
                      : '0 / j'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                    {row.daysUntilRupture === null ? '∞' : `${row.daysUntilRupture} j`}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    {row.estimatedRuptureDate}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {row.recommendedOrderByDate}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {row.suggestedReorderQty > 0 ? (
                      <div>
                        <div className="font-bold text-indigo-600 dark:text-indigo-400">
                          +{row.suggestedReorderQty} {row.item.unit}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatCurrency(row.estimatedOrderCostHT, currency)}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          row.riskLevel === 'rupture' || row.riskLevel === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : row.riskLevel === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {(row.riskLevel === 'rupture' || row.riskLevel === 'critical') && (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{row.riskLabel}</span>
                      </span>
                      {((row.daysUntilRupture !== null &&
                        row.daysUntilRupture <= row.effectiveCriticalDays &&
                        (row.dailyConsumptionRate > 0 || row.currentStock <= 0)) ||
                        (row.minStockAlert > 0 && row.currentStock <= row.minStockAlert)) && (
                          <div className="inline-flex items-center gap-1.5 text-[11px]">
                            {dispatchedItemTimestamps[row.item.id] ? (
                              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>E-mail {dispatchedItemTimestamps[row.item.id]}</span>
                              </span>
                            ) : null}
                            {onDispatchStockRuptureEmail && (
                              <button
                                type="button"
                                onClick={() => {
                                  const cleanEmail = alertRecipientEmail.trim();
                                  if (!cleanEmail || !cleanEmail.includes('@')) {
                                    onTriggerToast?.('Adresse e-mail destinataire invalide.');
                                    return;
                                  }
                                  const t = new Date().toLocaleTimeString('fr-FR', {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  });
                                  setDispatchedItemTimestamps((prev) => ({
                                    ...prev,
                                    [row.item.id]: t,
                                  }));
                                  void onDispatchStockRuptureEmail(row, cleanEmail, true);
                                }}
                                className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-semibold cursor-pointer"
                              >
                                <Mail className="w-3 h-3 shrink-0" />
                                <span>{dispatchedItemTimestamps[row.item.id] ? 'Renvoyer' : 'Alerter'}</span>
                              </button>
                            )}
                          </div>
                        )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
