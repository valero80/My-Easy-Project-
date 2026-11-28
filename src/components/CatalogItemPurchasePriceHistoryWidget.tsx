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
import { Package, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { CatalogItem, PurchaseOrderRecord } from './ErpModules';
import { Currency, formatCurrency } from '../utils/i18n';

export interface CatalogItemPurchasePriceHistoryWidgetProps {
  catalogItems: CatalogItem[];
  purchaseOrders: PurchaseOrderRecord[];
  currency: Currency;
}

interface PurchasePricePoint {
  orderId: string;
  poNumber: string;
  date: string;
  label: string;
  supplierName: string;
  projectName: string;
  qty: number;
  unitPrice: number;
  deltaPctFromPrev: number | null;
  status: string;
  isCatalogBaseline?: boolean;
}

function normalizeKey(value?: string): string {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function extractMatchingOrdersForItem(
  item: CatalogItem,
  purchaseOrders: PurchaseOrderRecord[]
): PurchasePricePoint[] {
  const itemIdNorm = normalizeKey(item.id);
  const itemSkuNorm = normalizeKey(item.sku);
  const itemNameNorm = normalizeKey(item.name);

  const rawPoints: Array<Omit<PurchasePricePoint, 'deltaPctFromPrev'>> = [];

  for (const po of purchaseOrders) {
    if (po.status === 'cancelled') continue;
    const orderDate = po.date || po.orderDate || po.issueDate || new Date().toISOString().slice(0, 10);
    const poNum = po.poNumber || po.orderNumber || po.id.slice(0, 10);

    const poItems = Array.isArray(po.items) ? po.items : [];
    const poLines = Array.isArray(po.lines) ? po.lines : [];

    const matchedFromItems = poItems.filter((line) => {
      if (line.productId && normalizeKey(line.productId) === itemIdNorm) return true;
      if (itemSkuNorm && normalizeKey(line.sku) === itemSkuNorm) return true;
      if (itemNameNorm && normalizeKey(line.name) === itemNameNorm) return true;
      return false;
    });

    if (matchedFromItems.length > 0) {
      matchedFromItems.forEach((line, idx) => {
        const unitPrice = Number(line.unitPrice) || 0;
        if (unitPrice <= 0) return;
        rawPoints.push({
          orderId: `${po.id}_i_${idx}`,
          poNumber: poNum,
          date: orderDate,
          label: `${orderDate.slice(5)} · ${poNum}`,
          supplierName: po.supplierName || 'Fournisseur',
          projectName: po.projectName || 'Stock Magasin',
          qty: Number(line.qty) || 1,
          unitPrice,
          status: po.status,
        });
      });
    } else if (poLines.length > 0) {
      poLines.forEach((line: any, idx: number) => {
        const matches =
          (line.itemId && normalizeKey(line.itemId) === itemIdNorm) ||
          (itemSkuNorm && normalizeKey(line.sku) === itemSkuNorm) ||
          (itemNameNorm && normalizeKey(line.name || line.description) === itemNameNorm);
        const unitPrice = Number(line.unitCost ?? line.unitPrice ?? 0) || 0;
        if (!matches || unitPrice <= 0) return;
        rawPoints.push({
          orderId: `${po.id}_l_${idx}`,
          poNumber: poNum,
          date: orderDate,
          label: `${orderDate.slice(5)} · ${poNum}`,
          supplierName: po.supplierName || 'Fournisseur',
          projectName: po.projectName || 'Stock Magasin',
          qty: Number(line.quantity ?? line.qty ?? 1) || 1,
          unitPrice,
          status: po.status,
        });
      });
    }
  }

  rawPoints.sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return a.poNumber.localeCompare(b.poNumber);
  });

  return rawPoints.map((pt, idx) => {
    const prev = idx > 0 ? rawPoints[idx - 1] : null;
    const deltaPctFromPrev =
      prev && prev.unitPrice > 0
        ? Number((((pt.unitPrice - prev.unitPrice) / prev.unitPrice) * 100).toFixed(1))
        : null;
    return {
      ...pt,
      deltaPctFromPrev,
    };
  });
}

export const CatalogItemPurchasePriceHistoryWidget: React.FC<
  CatalogItemPurchasePriceHistoryWidgetProps
> = ({ catalogItems, purchaseOrders, currency }) => {
  // Compter les commandes par article pour pré-sélectionner l'article le plus documenté
  const itemOrderCounts = useMemo(() => {
    const map = new Map<string, number>();
    catalogItems.forEach((item) => {
      map.set(item.id, extractMatchingOrdersForItem(item, purchaseOrders).length);
    });
    return map;
  }, [catalogItems, purchaseOrders]);

  const [selectedItemId, setSelectedItemId] = useState<string>(() => {
    if (catalogItems.length === 0) return '';
    const sorted = [...catalogItems].sort(
      (a, b) =>
        extractMatchingOrdersForItem(b, purchaseOrders).length -
        extractMatchingOrdersForItem(a, purchaseOrders).length
    );
    return sorted[0]?.id || catalogItems[0].id;
  });

  useEffect(() => {
    if (catalogItems.length === 0) {
      setSelectedItemId('');
      return;
    }
    if (!catalogItems.some((c) => c.id === selectedItemId)) {
      const sorted = [...catalogItems].sort(
        (a, b) => (itemOrderCounts.get(b.id) || 0) - (itemOrderCounts.get(a.id) || 0)
      );
      setSelectedItemId(sorted[0]?.id || catalogItems[0].id);
    }
  }, [catalogItems, selectedItemId, itemOrderCounts]);

  const selectedItem = useMemo(
    () => catalogItems.find((c) => c.id === selectedItemId) || catalogItems[0] || null,
    [catalogItems, selectedItemId]
  );

  const orderHistoryPoints = useMemo(() => {
    if (!selectedItem) return [];
    return extractMatchingOrdersForItem(selectedItem, purchaseOrders);
  }, [selectedItem, purchaseOrders]);

  const currentCatalogPurchasePrice = useMemo(() => {
    if (!selectedItem) return 0;
    return Number(selectedItem.purchasePriceHT ?? selectedItem.purchasePrice ?? 0) || 0;
  }, [selectedItem]);

  // Données tracées sur le LineChart : commandes historiques + point de référence catalogue si < 2 commandes
  const chartPoints = useMemo<PurchasePricePoint[]>(() => {
    if (!selectedItem) return [];
    if (orderHistoryPoints.length >= 2) {
      return orderHistoryPoints;
    }
    const baselinePoint: PurchasePricePoint = {
      orderId: `baseline_${selectedItem.id}`,
      poNumber: 'Tarif Catalogue',
      date: new Date().toISOString().slice(0, 10),
      label: 'Réf. Catalogue',
      supplierName: 'Prix d’achat de référence',
      projectName: selectedItem.warehouseLocation || 'Catalogue',
      qty: 1,
      unitPrice: currentCatalogPurchasePrice,
      deltaPctFromPrev: null,
      status: 'catalog',
      isCatalogBaseline: true,
    };
    if (orderHistoryPoints.length === 1) {
      const only = orderHistoryPoints[0];
      const deltaPct =
        only.unitPrice > 0
          ? Number((((currentCatalogPurchasePrice - only.unitPrice) / only.unitPrice) * 100).toFixed(1))
          : null;
      return [only, { ...baselinePoint, deltaPctFromPrev: deltaPct }];
    }
    return currentCatalogPurchasePrice > 0 ? [baselinePoint] : [];
  }, [selectedItem, orderHistoryPoints, currentCatalogPurchasePrice]);

  const stats = useMemo(() => {
    const source = orderHistoryPoints.length > 0 ? orderHistoryPoints : chartPoints;
    if (source.length === 0) {
      return { min: 0, max: 0, avg: 0, latest: currentCatalogPurchasePrice, totalDeltaPct: 0 };
    }
    const prices = source.map((p) => p.unitPrice);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const avg = Math.round(prices.reduce((s, v) => s + v, 0) / prices.length);
    const first = source[0].unitPrice;
    const latest = source[source.length - 1].unitPrice;
    const totalDeltaPct =
      first > 0 && source.length >= 2
        ? Number((((latest - first) / first) * 100).toFixed(1))
        : 0;
    return { min, max, avg, latest, totalDeltaPct };
  }, [orderHistoryPoints, chartPoints, currentCatalogPurchasePrice]);

  return (
    <section
      data-testid="catalog-purchase-price-history-widget"
      aria-label="Historique d'évolution du prix d'achat par article au fil des commandes"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      {/* En-tête + Sélecteur d'article */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Package className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
            <span>Évolution du Prix d&apos;Achat Fournisseur par Article</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Suivez la variation du prix unitaire d&apos;achat d&apos;un article du catalogue au fil des bons de commande fournisseurs (BC) enregistrés.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <span>Article :</span>
            <select
              data-testid="catalog-price-history-item-select"
              value={selectedItem?.id || ''}
              onChange={(e) => setSelectedItemId(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-semibold text-slate-900 dark:text-white max-w-[300px] truncate cursor-pointer"
            >
              {catalogItems.length === 0 ? (
                <option value="">Aucun article dans le catalogue</option>
              ) : (
                catalogItems.map((item) => {
                  const count = itemOrderCounts.get(item.id) || 0;
                  return (
                    <option key={item.id} value={item.id}>
                      [{item.sku}] {item.name} ({count} BC)
                    </option>
                  );
                })
              )}
            </select>
          </label>
        </div>
      </div>

      {!selectedItem ? (
        <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
          Ajoutez des articles au catalogue pour suivre l&apos;historique de leurs prix d&apos;achat.
        </div>
      ) : (
        <>
          {/* Bandeau KPI de l'article sélectionné */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Prix catalogue actuel</div>
              <div className="font-mono font-bold tabular-nums text-sm text-slate-900 dark:text-white mt-0.5 truncate">
                {formatCurrency(currentCatalogPurchasePrice, currency)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">par {selectedItem.unit || 'u'}</div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Dernier prix d&apos;achat</div>
              <div className="font-mono font-bold tabular-nums text-sm text-blue-600 dark:text-sky-400 mt-0.5 truncate">
                {formatCurrency(stats.latest, currency)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {orderHistoryPoints.length} commande(s)
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Prix moyen constaté</div>
              <div className="font-mono font-bold tabular-nums text-sm text-slate-900 dark:text-white mt-0.5 truncate">
                {formatCurrency(stats.avg, currency)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">Moyenne historique</div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Fourchette Min / Max</div>
              <div className="font-mono font-bold tabular-nums text-xs text-slate-900 dark:text-white mt-1 truncate">
                {formatCurrency(stats.min, currency)} – {formatCurrency(stats.max, currency)}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">Amplitude tarifaire</div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 col-span-2 lg:col-span-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Variation globale</div>
              <div
                className={`font-mono font-bold tabular-nums text-sm mt-0.5 inline-flex items-center gap-1 ${
                  stats.totalDeltaPct > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : stats.totalDeltaPct < 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {stats.totalDeltaPct > 0 ? (
                  <TrendingUp className="w-4 h-4" />
                ) : stats.totalDeltaPct < 0 ? (
                  <TrendingDown className="w-4 h-4" />
                ) : (
                  <Minus className="w-4 h-4" />
                )}
                <span>
                  {stats.totalDeltaPct > 0 ? '+' : ''}
                  {stats.totalDeltaPct}%
                </span>
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                {stats.totalDeltaPct > 0
                  ? 'Hausse coût achat'
                  : stats.totalDeltaPct < 0
                    ? 'Baisse coût achat'
                    : 'Tarif stable'}
              </div>
            </div>
          </div>

          {/* Graphique Linéaire Recharts */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                Courbe du prix unitaire d&apos;achat — [{selectedItem.sku}] {selectedItem.name}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {orderHistoryPoints.length === 0
                  ? 'Aucune commande fournisseur passée (référence catalogue affichée)'
                  : `${orderHistoryPoints.length} bon(s) de commande fournisseur analysé(s)`}
              </span>
            </div>

            {chartPoints.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Définissez un prix d&apos;achat ou créez un bon de commande fournisseur pour tracer l&apos;évolution tarifaire.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={chartPoints}
                    margin={{ top: 12, right: 20, left: 8, bottom: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.25} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickMargin={8}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      width={78}
                      tickFormatter={(v) =>
                        Number(v || 0) >= 1000
                          ? `${Math.round(Number(v || 0) / 1000)}k`
                          : String(v)
                      }
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const pt = payload[0].payload as PurchasePricePoint;
                        return (
                          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 shadow-lg text-xs space-y-1">
                            <div className="font-bold text-slate-900 dark:text-white flex items-center justify-between gap-4">
                              <span>{pt.poNumber}</span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {pt.date}
                              </span>
                            </div>
                            <div className="text-slate-600 dark:text-slate-300">
                              Fournisseur : <strong>{pt.supplierName}</strong>
                            </div>
                            <div className="font-mono font-bold text-blue-600 dark:text-sky-400">
                              Prix unitaire : {formatCurrency(pt.unitPrice, currency)} / {selectedItem.unit || 'u'}
                            </div>
                            {!pt.isCatalogBaseline && (
                              <div className="text-[11px] text-slate-500">
                                Qté commandée : <strong className="font-mono">{pt.qty}</strong> · {pt.projectName}
                              </div>
                            )}
                            {pt.deltaPctFromPrev !== null && (
                              <div
                                className={`text-[11px] font-mono font-semibold ${
                                  pt.deltaPctFromPrev > 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : pt.deltaPctFromPrev < 0
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-slate-500'
                                }`}
                              >
                                Évolution vs précédent : {pt.deltaPctFromPrev > 0 ? '+' : ''}
                                {pt.deltaPctFromPrev}%
                              </div>
                            )}
                          </div>
                        );
                      }}
                    />
                    {currentCatalogPurchasePrice > 0 && (
                      <ReferenceLine
                        y={currentCatalogPurchasePrice}
                        stroke="#64748b"
                        strokeDasharray="4 4"
                        label={{
                          value: 'Catalogue actuel',
                          position: 'insideTopRight',
                          fill: '#64748b',
                          fontSize: 10,
                        }}
                      />
                    )}
                    <Line
                      type="monotone"
                      dataKey="unitPrice"
                      name="Prix d'achat unitaire"
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      dot={{ r: 4.5, fill: '#2563eb', stroke: '#ffffff', strokeWidth: 2 }}
                      activeDot={{ r: 6.5, fill: '#1d4ed8', stroke: '#ffffff', strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Tableau détaillé des commandes passées pour cet article */}
          {orderHistoryPoints.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">N° Commande (BC)</th>
                    <th className="py-2 px-3">Fournisseur</th>
                    <th className="py-2 px-3 text-right">Qté</th>
                    <th className="py-2 px-3 text-right">Prix unitaire</th>
                    <th className="py-2 px-3 text-right">Variation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {orderHistoryPoints.map((pt) => (
                    <tr
                      key={pt.orderId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {pt.date}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-white">
                        {pt.poNumber}
                      </td>
                      <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                        {pt.supplierName}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {pt.qty} {selectedItem.unit || 'u'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatCurrency(pt.unitPrice, currency)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {pt.deltaPctFromPrev === null ? (
                          <span className="text-slate-400">Référence</span>
                        ) : (
                          <span
                            className={`font-semibold ${
                              pt.deltaPctFromPrev > 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : pt.deltaPctFromPrev < 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500'
                            }`}
                          >
                            {pt.deltaPctFromPrev > 0 ? '+' : ''}
                            {pt.deltaPctFromPrev}%
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
};
