import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  History,
  Minus,
  Package,
  Plus,
  Search,
} from 'lucide-react';
import type {
  CatalogItem,
  PurchaseOrderRecord,
  StockMovementRecord,
} from './ErpModules';
import { Currency, formatCurrency } from '../utils/i18n';

export interface CatalogManualPriceChangeRecord {
  id: string;
  itemId: string;
  sku: string;
  itemName: string;
  date: string;
  previousPrice: number;
  newPrice: number;
  sourceLabel: string;
  operatorName: string;
  note?: string;
}

export interface PurchasePriceVariationEvent {
  id: string;
  date: string;
  sourceType: 'purchase_order' | 'stock_receipt' | 'catalog_revision' | 'catalog_baseline';
  sourceLabel: string;
  reference: string;
  counterparty: string;
  qty: number;
  unitPrice: number;
  previousPrice: number | null;
  deltaAmount: number | null;
  deltaPct: number | null;
}

export interface CatalogItemVariationSummary {
  item: CatalogItem;
  events: PurchasePriceVariationEvent[];
  currentCatalogPrice: number;
  initialRecordedPrice: number;
  latestObservedPrice: number;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
  deltaAmount: number;
  deltaPct: number;
  trend: 'up' | 'down' | 'stable';
  lastChangedDate: string;
}

const STORAGE_KEY_PREFIX = 'mep_catalog_purchase_price_variations_v1_';

export function loadCatalogManualPriceChanges(
  tenantId: string
): CatalogManualPriceChangeRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${tenantId || 'default'}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCatalogManualPriceChanges(
  tenantId: string,
  records: CatalogManualPriceChangeRecord[]
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      `${STORAGE_KEY_PREFIX}${tenantId || 'default'}`,
      JSON.stringify(records.slice(0, 600))
    );
    window.dispatchEvent(new Event('mep-catalog-price-history-updated'));
  } catch {
    // ignore storage quota errors
  }
}

export function recordCatalogManualPriceChange(
  tenantId: string,
  entry: Omit<CatalogManualPriceChangeRecord, 'id' | 'date'> & { date?: string }
): CatalogManualPriceChangeRecord {
  const rec: CatalogManualPriceChangeRecord = {
    id: `cpr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    date: entry.date || new Date().toISOString().slice(0, 10),
    itemId: entry.itemId,
    sku: entry.sku,
    itemName: entry.itemName,
    previousPrice: Math.max(0, Number(entry.previousPrice) || 0),
    newPrice: Math.max(0, Number(entry.newPrice) || 0),
    sourceLabel: entry.sourceLabel || 'Révision tarif catalogue',
    operatorName: entry.operatorName || 'Gestionnaire ERP',
    note: entry.note,
  };
  const existing = loadCatalogManualPriceChanges(tenantId);
  saveCatalogManualPriceChanges(tenantId, [rec, ...existing]);
  return rec;
}

function normalizeText(value?: string): string {
  return String(value || '').trim().toLowerCase();
}

function buildVariationEventsForItem(
  item: CatalogItem,
  purchaseOrders: PurchaseOrderRecord[],
  stockMovements: StockMovementRecord[],
  manualChanges: CatalogManualPriceChangeRecord[]
): PurchasePriceVariationEvent[] {
  const itemIdNorm = normalizeText(item.id);
  const itemSkuNorm = normalizeText(item.sku);
  const itemNameNorm = normalizeText(item.name);

  const raw: Array<
    Omit<PurchasePriceVariationEvent, 'previousPrice' | 'deltaAmount' | 'deltaPct'>
  > = [];

  // 1. Bons de commande fournisseurs
  for (const po of purchaseOrders) {
    if (po.status === 'cancelled') continue;
    const poDate =
      po.date || po.orderDate || po.issueDate || new Date().toISOString().slice(0, 10);
    const poRef = po.poNumber || po.orderNumber || po.id.slice(0, 10);

    const poItems = Array.isArray(po.items) ? po.items : [];
    const poLines = Array.isArray(po.lines) ? po.lines : [];

    let matchedAny = false;
    poItems.forEach((line, idx) => {
      const matches =
        (line.productId && normalizeText(line.productId) === itemIdNorm) ||
        (itemSkuNorm && normalizeText(line.sku) === itemSkuNorm) ||
        (itemNameNorm && normalizeText(line.name) === itemNameNorm);
      const price = Number(line.unitPrice) || 0;
      if (!matches || price <= 0) return;
      matchedAny = true;
      raw.push({
        id: `po_i_${po.id}_${idx}`,
        date: poDate.slice(0, 10),
        sourceType: 'purchase_order',
        sourceLabel: 'Bon de commande',
        reference: poRef,
        counterparty: po.supplierName || 'Fournisseur',
        qty: Number(line.qty) || 1,
        unitPrice: price,
      });
    });

    if (!matchedAny && poLines.length > 0) {
      poLines.forEach((line: any, idx: number) => {
        const matches =
          (line.itemId && normalizeText(line.itemId) === itemIdNorm) ||
          (itemSkuNorm && normalizeText(line.sku) === itemSkuNorm) ||
          (itemNameNorm && normalizeText(line.name || line.description) === itemNameNorm);
        const price = Number(line.unitCost ?? line.unitPrice ?? 0) || 0;
        if (!matches || price <= 0) return;
        raw.push({
          id: `po_l_${po.id}_${idx}`,
          date: poDate.slice(0, 10),
          sourceType: 'purchase_order',
          sourceLabel: 'Bon de commande',
          reference: poRef,
          counterparty: po.supplierName || 'Fournisseur',
          qty: Number(line.quantity ?? line.qty ?? 1) || 1,
          unitPrice: price,
        });
      });
    }
  }

  // 2. Entrées en stock valorisées
  for (const mv of stockMovements) {
    if (mv.movementType !== 'IN') continue;
    const matches =
      (mv.productId && normalizeText(mv.productId) === itemIdNorm) ||
      (itemSkuNorm && normalizeText(mv.productSku) === itemSkuNorm) ||
      (itemNameNorm && normalizeText(mv.productName || mv.itemName) === itemNameNorm);
    const price = Number(mv.unitCostHT ?? mv.unitCost) || 0;
    if (!matches || price <= 0) continue;
    raw.push({
      id: `mv_${mv.id}`,
      date: String(mv.date || new Date().toISOString().slice(0, 10)).slice(0, 10),
      sourceType: 'stock_receipt',
      sourceLabel: 'Entrée stock',
      reference: mv.voucherNumber || mv.id.slice(0, 10),
      counterparty: mv.warehouseName || 'Magasin',
      qty: Number(mv.quantity) || 1,
      unitPrice: price,
    });
  }

  // 3. Révisions manuelles du prix d'achat catalogue
  manualChanges.forEach((mc) => {
    const matches =
      normalizeText(mc.itemId) === itemIdNorm ||
      (itemSkuNorm && normalizeText(mc.sku) === itemSkuNorm);
    if (!matches || mc.newPrice <= 0) return;
    raw.push({
      id: mc.id,
      date: mc.date.slice(0, 10),
      sourceType: 'catalog_revision',
      sourceLabel: mc.sourceLabel || 'Révision catalogue',
      reference: mc.note ? mc.note.slice(0, 28) : 'Maj tarif',
      counterparty: mc.operatorName || 'ERP',
      qty: 1,
      unitPrice: mc.newPrice,
    });
  });

  raw.sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return a.id.localeCompare(b.id);
  });

  const currentCatalogPrice =
    Number(item.purchasePriceHT ?? item.purchasePrice ?? 0) || 0;

  if (raw.length === 0 && currentCatalogPrice > 0) {
    raw.push({
      id: `base_${item.id}`,
      date: new Date().toISOString().slice(0, 10),
      sourceType: 'catalog_baseline',
      sourceLabel: 'Tarif catalogue',
      reference: item.sku || 'REF',
      counterparty: item.warehouseLocation || 'Catalogue ERP',
      qty: 1,
      unitPrice: currentCatalogPrice,
    });
  } else if (
    raw.length > 0 &&
    currentCatalogPrice > 0 &&
    Math.abs(raw[raw.length - 1].unitPrice - currentCatalogPrice) > 0.01
  ) {
    raw.push({
      id: `current_${item.id}`,
      date: new Date().toISOString().slice(0, 10),
      sourceType: 'catalog_baseline',
      sourceLabel: 'Tarif catalogue actuel',
      reference: item.sku || 'CAT',
      counterparty: 'Fiche article ERP',
      qty: 1,
      unitPrice: currentCatalogPrice,
    });
  }

  return raw.map((ev, idx) => {
    const prev = idx > 0 ? raw[idx - 1] : null;
    const deltaAmount = prev ? Number((ev.unitPrice - prev.unitPrice).toFixed(2)) : null;
    const deltaPct =
      prev && prev.unitPrice > 0
        ? Number((((ev.unitPrice - prev.unitPrice) / prev.unitPrice) * 100).toFixed(1))
        : null;
    return {
      ...ev,
      previousPrice: prev ? prev.unitPrice : null,
      deltaAmount,
      deltaPct,
    };
  });
}

export interface CatalogPurchasePriceVariationsPanelProps {
  tenantId: string;
  catalogItems: CatalogItem[];
  purchaseOrders: PurchaseOrderRecord[];
  stockMovements: StockMovementRecord[];
  currency: Currency;
  operatorName?: string;
  onUpdateItemPurchasePrice?: (
    itemId: string,
    newPurchasePrice: number,
    note?: string
  ) => void;
  onTriggerToast?: (msg: string) => void;
}

export const CatalogPurchasePriceVariationsPanel: React.FC<
  CatalogPurchasePriceVariationsPanelProps
> = ({
  tenantId,
  catalogItems,
  purchaseOrders,
  stockMovements,
  currency,
  operatorName = 'Responsable Achats',
  onUpdateItemPurchasePrice,
  onTriggerToast,
}) => {
  const [manualChanges, setManualChanges] = useState<CatalogManualPriceChangeRecord[]>(
    () => loadCatalogManualPriceChanges(tenantId)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [trendFilter, setTrendFilter] = useState<'all' | 'up' | 'down' | 'stable'>('all');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [newPriceInput, setNewPriceInput] = useState('');
  const [revisionNoteInput, setRevisionNoteInput] = useState('');

  useEffect(() => {
    setManualChanges(loadCatalogManualPriceChanges(tenantId));
    const onUpdated = () => setManualChanges(loadCatalogManualPriceChanges(tenantId));
    window.addEventListener('mep-catalog-price-history-updated', onUpdated);
    return () =>
      window.removeEventListener('mep-catalog-price-history-updated', onUpdated);
  }, [tenantId]);

  const summaries = useMemo<CatalogItemVariationSummary[]>(() => {
    return catalogItems.map((item) => {
      const events = buildVariationEventsForItem(
        item,
        purchaseOrders,
        stockMovements,
        manualChanges
      );
      const currentCatalogPrice =
        Number(item.purchasePriceHT ?? item.purchasePrice ?? 0) || 0;
      const prices = events.map((e) => e.unitPrice).filter((p) => p > 0);
      const initialRecordedPrice = prices.length > 0 ? prices[0] : currentCatalogPrice;
      const latestObservedPrice =
        prices.length > 0 ? prices[prices.length - 1] : currentCatalogPrice;
      const minPrice = prices.length > 0 ? Math.min(...prices) : currentCatalogPrice;
      const maxPrice = prices.length > 0 ? Math.max(...prices) : currentCatalogPrice;
      const avgPrice =
        prices.length > 0
          ? Math.round(prices.reduce((s, p) => s + p, 0) / prices.length)
          : currentCatalogPrice;
      const deltaAmount = Number((latestObservedPrice - initialRecordedPrice).toFixed(2));
      const deltaPct =
        initialRecordedPrice > 0 && events.length >= 2
          ? Number((((latestObservedPrice - initialRecordedPrice) / initialRecordedPrice) * 100).toFixed(1))
          : 0;
      const trend: 'up' | 'down' | 'stable' =
        deltaPct > 0.2 ? 'up' : deltaPct < -0.2 ? 'down' : 'stable';
      const lastChangedDate =
        events.length > 0 ? events[events.length - 1].date : new Date().toISOString().slice(0, 10);

      return {
        item,
        events,
        currentCatalogPrice,
        initialRecordedPrice,
        latestObservedPrice,
        minPrice,
        maxPrice,
        avgPrice,
        deltaAmount,
        deltaPct,
        trend,
        lastChangedDate,
      };
    });
  }, [catalogItems, purchaseOrders, stockMovements, manualChanges]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    catalogItems.forEach((c) => {
      const cat = (c.tradeCategory || c.category || '').trim();
      if (cat) set.add(cat);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [catalogItems]);

  const filteredSummaries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summaries.filter((s) => {
      if (categoryFilter !== 'all') {
        const cat = (s.item.tradeCategory || s.item.category || '').trim();
        if (cat !== categoryFilter) return false;
      }
      if (trendFilter !== 'all' && s.trend !== trendFilter) return false;
      if (q) {
        const hay = `${s.item.sku} ${s.item.name} ${s.item.category} ${s.item.tradeCategory || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [summaries, searchQuery, categoryFilter, trendFilter]);

  useEffect(() => {
    if (filteredSummaries.length === 0) {
      setSelectedItemId('');
      return;
    }
    if (!filteredSummaries.some((s) => s.item.id === selectedItemId)) {
      const sorted = [...filteredSummaries].sort(
        (a, b) => Math.abs(b.deltaPct) - Math.abs(a.deltaPct) || b.events.length - a.events.length
      );
      setSelectedItemId(sorted[0].item.id);
    }
  }, [filteredSummaries, selectedItemId]);

  const selectedSummary = useMemo(
    () =>
      filteredSummaries.find((s) => s.item.id === selectedItemId) ||
      filteredSummaries[0] ||
      null,
    [filteredSummaries, selectedItemId]
  );

  const globalKpis = useMemo(() => {
    const total = summaries.length;
    const upCount = summaries.filter((s) => s.trend === 'up').length;
    const downCount = summaries.filter((s) => s.trend === 'down').length;
    const stableCount = summaries.filter((s) => s.trend === 'stable').length;
    const avgVariationPct =
      total > 0
        ? Number(
            (summaries.reduce((acc, s) => acc + s.deltaPct, 0) / total).toFixed(1)
          )
        : 0;
    return { total, upCount, downCount, stableCount, avgVariationPct };
  }, [summaries]);

  const handleRecordPriceRevision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSummary) return;
    const nextPrice = Number(newPriceInput);
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
      onTriggerToast?.("Saisissez un nouveau prix d'achat unitaire strictement positif.");
      return;
    }
    const prevPrice = selectedSummary.currentCatalogPrice;
    recordCatalogManualPriceChange(tenantId, {
      itemId: selectedSummary.item.id,
      sku: selectedSummary.item.sku,
      itemName: selectedSummary.item.name,
      previousPrice: prevPrice,
      newPrice: nextPrice,
      sourceLabel: 'Révision manuelle ERP',
      operatorName,
      note: revisionNoteInput.trim() || 'Actualisation tarif fournisseur',
    });
    setManualChanges(loadCatalogManualPriceChanges(tenantId));
    onUpdateItemPurchasePrice?.(
      selectedSummary.item.id,
      nextPrice,
      revisionNoteInput.trim() || undefined
    );
    setNewPriceInput('');
    setRevisionNoteInput('');
    onTriggerToast?.(
      `Variation enregistrée pour [${selectedSummary.item.sku}] ${selectedSummary.item.name} : ${formatCurrency(prevPrice, currency)} → ${formatCurrency(nextPrice, currency)}.`
    );
  };

  const handleExportCsv = () => {
    const headers = [
      'SKU',
      'Article',
      'Catégorie',
      'Unité',
      'Prix Initial',
      'Prix Actuel',
      'Min',
      'Max',
      'Moyenne',
      'Variation Montant',
      'Variation %',
      'Nb Événements',
      'Dernière Date',
    ];
    const rows = filteredSummaries.map((s) => [
      s.item.sku,
      s.item.name,
      s.item.tradeCategory || s.item.category || '',
      s.item.unit || 'u',
      s.initialRecordedPrice,
      s.latestObservedPrice,
      s.minPrice,
      s.maxPrice,
      s.avgPrice,
      s.deltaAmount,
      `${s.deltaPct}%`,
      s.events.length,
      s.lastChangedDate,
    ]);
    const csv = [headers, ...rows]
      .map((line) =>
        line.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')
      )
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Historique_Variations_Prix_Achat_Catalogue_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast?.(
      `Export CSV généré pour ${filteredSummaries.length} article(s) du catalogue.`
    );
  };

  return (
    <section
      data-testid="catalog-purchase-price-variations-panel"
      aria-label="Panneau d'historique des variations de prix d'achat pour chaque article du catalogue"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* En-tête */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <History className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Module ERP · Contrôle des coûts fournisseurs</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{globalKpis.total} article(s)</span>
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            Historique des Variations de Prix d&apos;Achat du Catalogue
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Consultez pour chaque article du catalogue toutes les évolutions de coût d&apos;achat issues des bons de commande, réceptions stock et révisions tarifaires.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredSummaries.length === 0}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter CSV</span>
          </button>
        </div>
      </div>

      {/* Bandeau KPI global */}
      <div className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 text-xs">
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Articles suivis</div>
          <div className="font-mono tabular-nums text-lg font-bold text-slate-900 dark:text-white mt-0.5">
            {globalKpis.total}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">En hausse (coût +)</div>
          <div className="font-mono tabular-nums text-lg font-bold text-rose-600 dark:text-rose-400 mt-0.5">
            {globalKpis.upCount}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">En baisse (économie)</div>
          <div className="font-mono tabular-nums text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
            {globalKpis.downCount}
          </div>
        </div>
        <div className="p-3.5">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Tarifs stables</div>
          <div className="font-mono tabular-nums text-lg font-bold text-slate-700 dark:text-slate-300 mt-0.5">
            {globalKpis.stableCount}
          </div>
        </div>
        <div className="p-3.5 col-span-2 lg:col-span-1">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Variation moyenne</div>
          <div
            className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${
              globalKpis.avgVariationPct > 0
                ? 'text-rose-600 dark:text-rose-400'
                : globalKpis.avgVariationPct < 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            {globalKpis.avgVariationPct > 0 ? '+' : ''}
            {globalKpis.avgVariationPct}%
          </div>
        </div>
      </div>

      {/* Barre de filtres */}
      <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher SKU, article, catégorie..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filtrer par catégorie d'article"
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <option value="all">Toutes les catégories ({categories.length})</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
          {(
            [
              { id: 'all', label: 'Tous' },
              { id: 'up', label: 'En hausse' },
              { id: 'down', label: 'En baisse' },
              { id: 'stable', label: 'Stables' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTrendFilter(opt.id)}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                trendFilter === opt.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Vue Maître-Détail : Liste de tous les articles + Détail historique de l'article sélectionné */}
      {catalogItems.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucun article dans le catalogue ERP. Créez des références articles pour suivre automatiquement leurs variations de prix d&apos;achat.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200 dark:divide-slate-800">
          {/* Colonne gauche : Tableau de tous les articles du catalogue */}
          <div className="xl:col-span-7 overflow-x-auto max-h-[540px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 z-10">
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4">Article &amp; SKU</th>
                  <th className="py-2.5 px-3 text-right">Initial</th>
                  <th className="py-2.5 px-3 text-right">Actuel</th>
                  <th className="py-2.5 px-3 text-right">Variation</th>
                  <th className="py-2.5 px-3 text-right">Relevés</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredSummaries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      Aucun article ne correspond aux filtres sélectionnés.
                    </td>
                  </tr>
                ) : (
                  filteredSummaries.map((row) => {
                    const isSelected = selectedSummary?.item.id === row.item.id;
                    return (
                      <tr
                        key={row.item.id}
                        onClick={() => setSelectedItemId(row.item.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/80 dark:bg-blue-950/35'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[230px]">
                            {row.item.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono">{row.item.sku}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[140px]">
                              {row.item.tradeCategory || row.item.category}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {formatCurrency(row.initialRecordedPrice, currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatCurrency(row.latestObservedPrice, currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={`inline-flex items-center justify-end gap-0.5 font-bold ${
                              row.trend === 'up'
                                ? 'text-rose-600 dark:text-rose-400'
                                : row.trend === 'down'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {row.trend === 'up' ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : row.trend === 'down' ? (
                              <ArrowDownRight className="w-3.5 h-3.5" />
                            ) : (
                              <Minus className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {row.deltaPct > 0 ? '+' : ''}
                              {row.deltaPct}%
                            </span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.events.length}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Colonne droite : Détail chronologique & courbe de l'article sélectionné */}
          <div className="xl:col-span-5 p-4 sm:p-5 space-y-4 bg-slate-50/30 dark:bg-slate-950/20">
            {!selectedSummary ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Sélectionnez un article dans le tableau pour consulter son historique détaillé.
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="min-w-0">
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{selectedSummary.item.sku}</span>
                      <span aria-hidden="true">·</span>
                      <span>Unité : {selectedSummary.item.unit || 'u'}</span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                      {selectedSummary.item.name}
                    </h3>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-slate-500">Fourchette Min / Max</div>
                    <div className="font-mono tabular-nums text-xs font-bold text-slate-800 dark:text-slate-200">
                      {formatCurrency(selectedSummary.minPrice, currency)} –{' '}
                      {formatCurrency(selectedSummary.maxPrice, currency)}
                    </div>
                  </div>
                </div>

                {/* Courbe d'évolution Recharts */}
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={selectedSummary.events}
                      margin={{ top: 8, right: 12, left: 4, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        tickMargin={6}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        width={62}
                        tickFormatter={(v) =>
                          Number(v) >= 1000 ? `${Math.round(Number(v) / 1000)}k` : String(v)
                        }
                      />
                      <Tooltip
                        formatter={(val: any) => [
                          formatCurrency(Number(val) || 0, currency),
                          "Prix d'achat",
                        ]}
                        contentStyle={{
                          fontSize: '11px',
                          borderRadius: '8px',
                          border: '1px solid #cbd5e1',
                        }}
                      />
                      {selectedSummary.avgPrice > 0 && (
                        <ReferenceLine
                          y={selectedSummary.avgPrice}
                          stroke="#64748b"
                          strokeDasharray="4 4"
                        />
                      )}
                      <Line
                        type="monotone"
                        dataKey="unitPrice"
                        stroke="#2563eb"
                        strokeWidth={2.2}
                        dot={{ r: 3.5, fill: '#2563eb', stroke: '#ffffff', strokeWidth: 1.5 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {/* Formulaire rapide d'enregistrement d'une nouvelle variation de prix d'achat */}
                <form
                  onSubmit={handleRecordPriceRevision}
                  className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end text-xs"
                >
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Nouveau prix d&apos;achat
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={newPriceInput}
                      onChange={(e) => setNewPriceInput(e.target.value)}
                      placeholder={String(selectedSummary.currentCatalogPrice || 0)}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono tabular-nums text-xs"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Motif / Fournisseur
                    </label>
                    <input
                      type="text"
                      value={revisionNoteInput}
                      onChange={(e) => setRevisionNoteInput(e.target.value)}
                      placeholder="Ex: Nouveau barème fournisseur"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      className="w-full py-1.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Enregistrer</span>
                    </button>
                  </div>
                </form>

                {/* Journal chronologique des variations de l'article */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Journal chronologique des relevés ({selectedSummary.events.length})
                  </div>
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
                    {[...selectedSummary.events].reverse().map((ev) => (
                      <div
                        key={ev.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {ev.sourceLabel} · {ev.reference}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{ev.date}</span> · {ev.counterparty}
                          </div>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {formatCurrency(ev.unitPrice, currency)}
                          </div>
                          {ev.deltaPct !== null && (
                            <div
                              className={`text-[10px] font-semibold ${
                                ev.deltaPct > 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : ev.deltaPct < 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-400'
                              }`}
                            >
                              {ev.deltaPct > 0 ? '+' : ''}
                              {ev.deltaPct}%
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
