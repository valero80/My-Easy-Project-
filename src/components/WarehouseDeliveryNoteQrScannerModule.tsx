import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  PackagePlus,
  QrCode,
  ScanLine,
  Trash2,
  Upload,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Currency, formatCurrency } from '../utils/i18n';
import { ExportableGoodsReceipt, ExportableProject } from '../utils/exporters';
import type {
  AuditTraceRecord,
  CatalogItem,
  PurchaseOrderRecord,
  StockMovementRecord,
  WarehouseSiteRecord,
} from './ErpModules';

export interface WarehouseDeliveryNoteQrScannerModuleProps {
  companyName: string;
  currency: Currency;
  operatorName: string;
  catalogItems: CatalogItem[];
  setCatalogItems: React.Dispatch<React.SetStateAction<CatalogItem[]>>;
  warehouses: WarehouseSiteRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  setPurchaseOrders: React.Dispatch<React.SetStateAction<PurchaseOrderRecord[]>>;
  setStockMovements: React.Dispatch<React.SetStateAction<StockMovementRecord[]>>;
  projects: ExportableProject[];
  onRecordAuditTrace: (
    module: AuditTraceRecord['module'],
    action: string,
    reference: string,
    details: string
  ) => void;
  onTriggerToast: (msg: string) => void;
}

interface DecodedDeliveryLine {
  lineId: string;
  catalogItemId?: string;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  unitCost: number;
  currentStock: number;
  matched: boolean;
}

interface DecodedDeliveryNote {
  deliveryNoteRef: string;
  poNumber?: string;
  matchedPoId?: string;
  supplierName: string;
  projectId: string;
  projectName: string;
  warehouseId: string;
  rawPayload: string;
  decodedAt: string;
  lines: DecodedDeliveryLine[];
}

function buildDeliveryNoteQrPayload(params: {
  deliveryNoteRef: string;
  poNumber?: string;
  supplierName: string;
  projectId?: string;
  warehouseId?: string;
  items: Array<{ sku: string; name: string; qty: number; unitCost: number }>;
}): string {
  return JSON.stringify({
    v: 1,
    t: 'MEP_BL',
    bl: params.deliveryNoteRef,
    po: params.poNumber || '',
    sup: params.supplierName,
    pid: params.projectId || '',
    wh: params.warehouseId || '',
    it: params.items.map((item) => ({
      s: item.sku,
      n: item.name.slice(0, 48),
      q: item.qty,
      u: item.unitCost,
    })),
  });
}

export const WarehouseDeliveryNoteQrScannerModule: React.FC<
  WarehouseDeliveryNoteQrScannerModuleProps
> = ({
  companyName,
  currency,
  operatorName,
  catalogItems,
  setCatalogItems,
  warehouses,
  purchaseOrders,
  setPurchaseOrders,
  setStockMovements,
  projects,
  onRecordAuditTrace,
  onTriggerToast,
}) => {
  const defaultWarehouse = warehouses[0] || {
    id: 'wh_general',
    code: 'MAG-01',
    name: 'Magasin Central',
    location: 'Siège / Dépôt Principal',
    managerName: operatorName,
    capacityNote: '',
  };

  const stockableCatalog = useMemo(
    () => catalogItems.filter((item) => item.itemType === 'product' && item.stockable !== false),
    [catalogItems]
  );

  const receivablePurchaseOrders = useMemo(
    () =>
      purchaseOrders.filter(
        (po) => po.status !== 'cancelled' && po.status !== 'delivered' && po.items?.length > 0
      ),
    [purchaseOrders]
  );

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [scannerInput, setScannerInput] = useState('');
  const [decodedNote, setDecodedNote] = useState<DecodedDeliveryNote | null>(null);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>(defaultWarehouse.id);
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');
  const [selectedGeneratorPoId, setSelectedGeneratorPoId] = useState<string>(
    receivablePurchaseOrders[0]?.id || purchaseOrders[0]?.id || ''
  );
  const [recentScansCount, setRecentScansCount] = useState(0);
  const [showQrGenerator, setShowQrGenerator] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!selectedGeneratorPoId && (receivablePurchaseOrders[0]?.id || purchaseOrders[0]?.id)) {
      setSelectedGeneratorPoId(receivablePurchaseOrders[0]?.id || purchaseOrders[0]?.id || '');
    }
  }, [receivablePurchaseOrders, purchaseOrders, selectedGeneratorPoId]);

  useEffect(() => {
    return () => {
      if (scanTimerRef.current) {
        window.clearInterval(scanTimerRef.current);
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, []);

  const stopCameraScanner = () => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
  };

  const matchCatalogItem = (sku?: string, name?: string): CatalogItem | undefined => {
    const cleanSku = (sku || '').trim().toLowerCase();
    const cleanName = (name || '').trim().toLowerCase();
    if (cleanSku) {
      const exactSku = catalogItems.find((c) => c.sku.trim().toLowerCase() === cleanSku);
      if (exactSku) return exactSku;
    }
    if (cleanName) {
      const exactName = catalogItems.find((c) => c.name.trim().toLowerCase() === cleanName);
      if (exactName) return exactName;
      const partialName = catalogItems.find(
        (c) =>
          c.name.trim().toLowerCase().includes(cleanName) ||
          cleanName.includes(c.name.trim().toLowerCase())
      );
      if (partialName) return partialName;
    }
    return undefined;
  };

  const decodeDeliveryNotePayload = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;

    const nowTime = new Date().toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    let blRef = `BL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(
      Date.now()
    ).slice(-4)}`;
    let poNumber = '';
    let matchedPo: PurchaseOrderRecord | undefined;
    let supplierName = 'Fournisseur livré';
    let targetProjectId = selectedProjectId || projects[0]?.id || '';
    let targetWarehouseId = selectedWarehouseId || defaultWarehouse.id;
    let parsedLines: DecodedDeliveryLine[] = [];

    // 1. Format JSON structuré (MEP_BL ou JSON fournisseur générique)
    if (trimmed.startsWith('{')) {
      try {
        const obj = JSON.parse(trimmed) as Record<string, any>;
        blRef = String(obj.bl || obj.deliveryNoteRef || obj.blNumber || blRef).trim();
        poNumber = String(obj.po || obj.poNumber || '').trim();
        supplierName = String(obj.sup || obj.supplierName || obj.supplier || supplierName).trim();
        if (obj.pid || obj.projectId) targetProjectId = String(obj.pid || obj.projectId);
        if (obj.wh || obj.warehouseId) targetWarehouseId = String(obj.wh || obj.warehouseId);

        if (poNumber) {
          matchedPo = purchaseOrders.find(
            (p) => p.poNumber.trim().toLowerCase() === poNumber.toLowerCase()
          );
        }

        const rawItems: any[] = Array.isArray(obj.it)
          ? obj.it
          : Array.isArray(obj.items)
          ? obj.items
          : [];
        parsedLines = rawItems
          .map((it, idx) => {
            const skuVal = String(it.s || it.sku || '').trim();
            const nameVal = String(it.n || it.name || it.designation || skuVal).trim();
            const qtyVal = Math.max(0.01, Number(it.q ?? it.qty ?? it.quantity) || 1);
            const matchedCat = matchCatalogItem(skuVal, nameVal);
            const unitCostVal = Math.max(
              0,
              Number(it.u ?? it.unitCost ?? it.unitPrice) ||
                matchedCat?.purchasePrice ||
                matchedCat?.unitPrice ||
                0
            );
            return {
              lineId: `qr_line_${idx}_${Date.now()}`,
              catalogItemId: matchedCat?.id,
              sku: matchedCat?.sku || skuVal || `SKU-${idx + 1}`,
              name: matchedCat?.name || nameVal || 'Article livré',
              unit: matchedCat?.unit || 'u',
              qty: qtyVal,
              unitCost: unitCostVal,
              currentStock: matchedCat?.stockQty || 0,
              matched: Boolean(matchedCat),
            };
          })
          .filter((l) => l.qty > 0);
      } catch {
        // tombe dans le parseur texte ci-dessous
      }
    }

    // 2. Format délimité par | (ex: MEP-BL-V1|BL-2026-01|PO-001|SKU1:10;SKU2:5)
    if (parsedLines.length === 0 && trimmed.includes('|')) {
      const parts = trimmed.split('|').map((s) => s.trim());
      if (parts.length >= 2) {
        const candidateBl = parts.find((p) => /^BL[-_\s]/i.test(p)) || parts[1];
        if (candidateBl) blRef = candidateBl;
        const candidatePo = parts.find((p) => /^(PO|BC)[-_\s]/i.test(p));
        if (candidatePo) {
          poNumber = candidatePo;
          matchedPo = purchaseOrders.find(
            (p) => p.poNumber.trim().toLowerCase() === candidatePo.toLowerCase()
          );
        }
        const itemsToken = parts.find((p) => p.includes(':')) || '';
        if (itemsToken) {
          parsedLines = itemsToken
            .split(/[;,]/)
            .map((pair, idx) => {
              const [rawSku, rawQty] = pair.split(':').map((s) => s.trim());
              const matchedCat = matchCatalogItem(rawSku, rawSku);
              const qtyVal = Math.max(0.01, Number(rawQty) || 1);
              return {
                lineId: `qr_pipe_${idx}_${Date.now()}`,
                catalogItemId: matchedCat?.id,
                sku: matchedCat?.sku || rawSku || `SKU-${idx + 1}`,
                name: matchedCat?.name || rawSku || 'Article livré',
                unit: matchedCat?.unit || 'u',
                qty: qtyVal,
                unitCost: matchedCat?.purchasePrice || matchedCat?.unitPrice || 0,
                currentStock: matchedCat?.stockQty || 0,
                matched: Boolean(matchedCat),
              };
            })
            .filter((l) => Boolean(l.sku));
        }
      }
    }

    // 3. Référence directe de Bon de Commande (PO / BC) ou SKU article (ex: "SKU-001:15" ou "PO-2026-001")
    if (parsedLines.length === 0) {
      const poMatch = purchaseOrders.find(
        (p) =>
          p.poNumber.trim().toLowerCase() === trimmed.toLowerCase() ||
          trimmed.toLowerCase().includes(p.poNumber.trim().toLowerCase())
      );
      if (poMatch) {
        matchedPo = poMatch;
        poNumber = poMatch.poNumber;
        supplierName = poMatch.supplierName || supplierName;
        targetProjectId = poMatch.projectId || targetProjectId;
        targetWarehouseId = poMatch.warehouseId || targetWarehouseId;
        parsedLines = (poMatch.items || [])
          .map((it, idx) => {
            const remaining = Math.max(0, (Number(it.qty) || 0) - (Number(it.receivedQty) || 0));
            const qtyToReceive = remaining > 0 ? remaining : Number(it.qty) || 1;
            const matchedCat = matchCatalogItem(it.sku, it.name);
            return {
              lineId: `qr_po_${idx}_${Date.now()}`,
              catalogItemId: matchedCat?.id || it.productId,
              sku: matchedCat?.sku || it.sku,
              name: matchedCat?.name || it.name,
              unit: matchedCat?.unit || it.unit || 'u',
              qty: qtyToReceive,
              unitCost: Number(it.unitPrice) || matchedCat?.purchasePrice || 0,
              currentStock: matchedCat?.stockQty || 0,
              matched: Boolean(matchedCat),
            };
          })
          .filter((l) => l.qty > 0);
      } else {
        const [rawSku, rawQty] = trimmed.split(/[:x×]/i).map((s) => s.trim());
        const matchedCat = matchCatalogItem(rawSku, rawSku);
        if (matchedCat) {
          parsedLines = [
            {
              lineId: `qr_single_${Date.now()}`,
              catalogItemId: matchedCat.id,
              sku: matchedCat.sku,
              name: matchedCat.name,
              unit: matchedCat.unit,
              qty: Math.max(1, Number(rawQty) || 1),
              unitCost: matchedCat.purchasePrice || matchedCat.unitPrice || 0,
              currentStock: matchedCat.stockQty || 0,
              matched: true,
            },
          ];
        }
      }
    }

    if (parsedLines.length === 0) {
      setCameraError(
        `QR Code lu mais aucun article ou bon de commande correspondant trouvé pour « ${trimmed.slice(
          0,
          60
        )} ». Vérifiez le code SKU ou générez un QR de Bon de Livraison ci-dessous.`
      );
      return;
    }

    const matchedProject = projects.find((p) => p.id === targetProjectId);
    setCameraError('');
    setSelectedWarehouseId(
      warehouses.some((w) => w.id === targetWarehouseId) ? targetWarehouseId : defaultWarehouse.id
    );
    setSelectedProjectId(matchedProject?.id || projects[0]?.id || '');
    setDecodedNote({
      deliveryNoteRef: blRef,
      poNumber: poNumber || matchedPo?.poNumber,
      matchedPoId: matchedPo?.id,
      supplierName: matchedPo?.supplierName || supplierName,
      projectId: matchedProject?.id || matchedPo?.projectId || projects[0]?.id || '',
      projectName: matchedProject?.name || matchedPo?.projectName || projects[0]?.name || 'Stock Général',
      warehouseId: warehouses.some((w) => w.id === targetWarehouseId)
        ? targetWarehouseId
        : defaultWarehouse.id,
      rawPayload: trimmed,
      decodedAt: nowTime,
      lines: parsedLines,
    });
    stopCameraScanner();
    onTriggerToast(
      `Bon de livraison ${blRef} décodé par QR Code (${parsedLines.length} ligne(s) prête(s) pour entrée en stock).`
    );
  };

  const startCameraScanner = async () => {
    setCameraError('');
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "L'accès caméra direct n'est pas disponible sur ce navigateur. Utilisez l'import d'image QR, une douchette USB ou le chargement rapide d'un bon de livraison."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setIsCameraActive(true);

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 80);

      const BarcodeDetectorCtor = (window as any).BarcodeDetector;
      if (BarcodeDetectorCtor) {
        const detector = new BarcodeDetectorCtor({ formats: ['qr_code', 'code_128', 'ean_13'] });
        scanTimerRef.current = window.setInterval(async () => {
          if (!videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (Array.isArray(codes) && codes.length > 0 && codes[0]?.rawValue) {
              decodeDeliveryNotePayload(String(codes[0].rawValue));
            }
          } catch {
            // ignore transient frame decoding errors
          }
        }, 450);
      } else {
        setCameraError(
          "Caméra activée : ce navigateur ne supporte pas l'API BarcodeDetector native. Scannez via une douchette USB ou importez l'image du QR Code."
        );
      }
    } catch {
      setCameraError(
        "Impossible d'accéder à la caméra (permission refusée ou caméra absente). Utilisez la douchette QR, l'import d'image ou le générateur de BL ci-dessous."
      );
      setIsCameraActive(false);
    }
  };

  const handleQrImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError('');

    try {
      const BarcodeDetectorCtor = (window as any).BarcodeDetector;
      if (BarcodeDetectorCtor && typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(file);
        const detector = new BarcodeDetectorCtor({ formats: ['qr_code', 'code_128', 'ean_13'] });
        const codes = await detector.detect(bitmap);
        if (Array.isArray(codes) && codes.length > 0 && codes[0]?.rawValue) {
          decodeDeliveryNotePayload(String(codes[0].rawValue));
          e.target.value = '';
          return;
        }
      }
    } catch {
      // fallback below
    }

    setCameraError(
      "Aucun QR Code lisible détecté automatiquement dans cette image sur ce navigateur. Collez le contenu du QR dans le champ douchette ou chargez un Bon de Livraison ci-dessous."
    );
    e.target.value = '';
  };

  // Génération du QR Code pour un Bon de Commande existant ou un lot catalogue
  const previewQrData = useMemo(() => {
    const selectedPo = purchaseOrders.find((p) => p.id === selectedGeneratorPoId);
    if (selectedPo && selectedPo.items.length > 0) {
      const blNumber = `BL-${selectedPo.poNumber.replace(/[^A-Z0-9-]/gi, '')}`;
      const items = selectedPo.items.map((it) => {
        const rem = Math.max(0, (Number(it.qty) || 0) - (Number(it.receivedQty) || 0));
        return {
          sku: it.sku,
          name: it.name,
          qty: rem > 0 ? rem : Number(it.qty) || 1,
          unitCost: Number(it.unitPrice) || 0,
        };
      });
      return {
        label: `${blNumber} · ${selectedPo.supplierName} (${selectedPo.poNumber})`,
        payload: buildDeliveryNoteQrPayload({
          deliveryNoteRef: blNumber,
          poNumber: selectedPo.poNumber,
          supplierName: selectedPo.supplierName,
          projectId: selectedPo.projectId,
          warehouseId: selectedPo.warehouseId || defaultWarehouse.id,
          items,
        }),
      };
    }

    const fallbackItems = stockableCatalog.slice(0, 3);
    if (fallbackItems.length > 0) {
      const blNumber = `BL-LIV-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
      return {
        label: `${blNumber} · Lot catalogue (${fallbackItems.length} article(s))`,
        payload: buildDeliveryNoteQrPayload({
          deliveryNoteRef: blNumber,
          supplierName: `Fournisseur ${companyName}`,
          projectId: projects[0]?.id || '',
          warehouseId: defaultWarehouse.id,
          items: fallbackItems.map((it) => ({
            sku: it.sku,
            name: it.name,
            qty: Math.max(5, Number(it.minStockAlert) || 5),
            unitCost: it.purchasePrice || it.unitPrice || 0,
          })),
        }),
      };
    }

    return null;
  }, [
    purchaseOrders,
    selectedGeneratorPoId,
    stockableCatalog,
    companyName,
    projects,
    defaultWarehouse.id,
  ]);

  const handleConfirmStockInFromQr = () => {
    if (!decodedNote || decodedNote.lines.length === 0) return;

    const validLines = decodedNote.lines.filter((l) => l.qty > 0 && l.catalogItemId);
    if (validLines.length === 0) {
      onTriggerToast(
        "Aucune ligne n'est associée à un article du catalogue. Sélectionnez un article correspondant avant de valider."
      );
      return;
    }

    const targetWh =
      warehouses.find((w) => w.id === selectedWarehouseId) || defaultWarehouse;
    const targetProj = projects.find((p) => p.id === selectedProjectId);
    const today = new Date().toISOString().slice(0, 10);
    const receiptStamp = String(Date.now()).slice(-5);

    const createdMovements: StockMovementRecord[] = [];
    const qtyByItemId = new Map<string, { qty: number; unitCost: number }>();
    validLines.forEach((line) => {
      if (!line.catalogItemId) return;
      const cur = qtyByItemId.get(line.catalogItemId) || { qty: 0, unitCost: line.unitCost };
      cur.qty += line.qty;
      if (line.unitCost > 0) cur.unitCost = line.unitCost;
      qtyByItemId.set(line.catalogItemId, cur);
    });

    setCatalogItems((prevCatalog) =>
      prevCatalog.map((catItem) => {
        const incoming = qtyByItemId.get(catItem.id);
        if (!incoming || incoming.qty <= 0) return catItem;

        const prevTotalStock = Number(catItem.stockQty) || 0;
        const nextTotalStock = prevTotalStock + incoming.qty;
        const prevWhStock =
          catItem.stockByWarehouse && typeof catItem.stockByWarehouse[targetWh.id] === 'number'
            ? catItem.stockByWarehouse[targetWh.id]
            : catItem.warehouseId === targetWh.id
            ? prevTotalStock
            : 0;
        const nextWhMap = {
          ...(catItem.stockByWarehouse || {
            [catItem.warehouseId || targetWh.id]: prevTotalStock,
          }),
          [targetWh.id]: prevWhStock + incoming.qty,
        };
        const unitCost = incoming.unitCost > 0 ? incoming.unitCost : catItem.purchasePrice || catItem.unitPrice || 0;

        createdMovements.push({
          id: `mov_qr_${Date.now()}_${catItem.id}`,
          voucherNumber: `QR-IN-${receiptStamp}-${catItem.sku}`,
          date: today,
          movementType: 'IN',
          productId: catItem.id,
          productSku: catItem.sku,
          productName: catItem.name,
          unit: catItem.unit,
          quantity: incoming.qty,
          previousStock: prevTotalStock,
          newStock: nextTotalStock,
          unitCost,
          totalValue: Math.round(incoming.qty * unitCost * 100) / 100,
          projectId: targetProj?.id || decodedNote.projectId || '',
          projectName: targetProj?.name || decodedNote.projectName || 'Stock Général',
          projectType: catItem.projectType,
          projectTypeLabel: catItem.tradeCategory || catItem.category || 'Magasin',
          warehouseId: targetWh.id,
          warehouseName: targetWh.name,
          warehouseLocation: targetWh.location || 'Magasin',
          operatorName,
          reason: `Entrée rapide Scanner QR BL N° ${decodedNote.deliveryNoteRef}${
            decodedNote.poNumber ? ` (BC ${decodedNote.poNumber})` : ''
          }`,
          sourceDocReference: decodedNote.deliveryNoteRef,
          supplierName: decodedNote.supplierName,
          purchaseOrderId: decodedNote.matchedPoId,
        });

        return {
          ...catItem,
          stockQty: nextTotalStock,
          stockByWarehouse: nextWhMap,
        };
      })
    );

    if (createdMovements.length > 0) {
      setStockMovements((prev) => [...createdMovements, ...prev]);
    }

    // Si le QR Code correspond à un Bon de Commande existant, mettre à jour les quantités reçues et le statut
    if (decodedNote.matchedPoId) {
      setPurchaseOrders((prevPos) =>
        prevPos.map((po) => {
          if (po.id !== decodedNote.matchedPoId) return po;
          const updatedItems = po.items.map((item) => {
            const matchedLine = validLines.find(
              (l) =>
                l.sku.trim().toLowerCase() === item.sku.trim().toLowerCase() ||
                (item.productId && l.catalogItemId === item.productId)
            );
            if (!matchedLine) return item;
            return {
              ...item,
              receivedQty: (Number(item.receivedQty) || 0) + matchedLine.qty,
            };
          });
          const allDelivered = updatedItems.every(
            (it) => (Number(it.receivedQty) || 0) >= (Number(it.qty) || 0)
          );
          const nextStatus: PurchaseOrderRecord['status'] = allDelivered ? 'delivered' : 'partial';
          const receiptRecord: ExportableGoodsReceipt = {
            id: `gr_qr_${Date.now()}`,
            receiptNumber: `BR-QR-${receiptStamp}`,
            poNumber: po.poNumber,
            date: today,
            deliveryNoteRef: decodedNote.deliveryNoteRef,
            scannedFileName: `QR_${decodedNote.deliveryNoteRef}.qr`,
            supplierName: po.supplierName,
            projectName: targetProj?.name || po.projectName,
            warehouseName: targetWh.name,
            receiverName: operatorName,
            statusAfterReceipt: nextStatus,
            lines: validLines.map((l) => ({
              sku: l.sku,
              name: l.name,
              unit: l.unit,
              orderedQty: l.qty,
              previouslyReceivedQty: 0,
              receivedNowQty: l.qty,
              remainingQty: 0,
              unitPrice: l.unitCost,
            })),
            notes: 'Réception validée par Scanner QR Bon de Livraison',
          };
          return {
            ...po,
            status: nextStatus,
            items: updatedItems,
            receipts: [receiptRecord, ...(po.receipts || [])],
          };
        })
      );
    }

    const totalQtyEntered = validLines.reduce((s, l) => s + l.qty, 0);
    const totalValEntered = validLines.reduce((s, l) => s + l.qty * l.unitCost, 0);

    onRecordAuditTrace(
      'MAGASIN_STOCK',
      'ENTREE_STOCK_RAPIDE_SCANNER_QR_BL',
      decodedNote.deliveryNoteRef,
      `Entrée en stock rapide via Scanner QR BL (${validLines.length} référence(s), ${totalQtyEntered} unité(s), valeur ${formatCurrency(
        totalValEntered,
        currency
      )}) dans ${targetWh.name}.`
    );

    onTriggerToast(
      `Entrée en stock validée depuis le BL ${decodedNote.deliveryNoteRef} : ${validLines.length} référence(s) (+${totalQtyEntered} u.) ajoutées au magasin « ${targetWh.name} ».`
    );

    setRecentScansCount((prev) => prev + 1);
    setDecodedNote(null);
    setScannerInput('');
  };

  return (
    <section
      data-testid="warehouse-delivery-note-qr-scanner"
      aria-label="Scanner QR code des bons de livraison"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      {/* En-tête */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800 pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Magasin &amp; Réception Rapide</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{stockableCatalog.length} article(s) stockable(s)</span>
            {recentScansCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                  {recentScansCount} BL réceptionné(s) cette session
                </span>
              </>
            )}
          </div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            Scanner QR Code des Bons de Livraison (Entrée Rapide en Stock)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Scannez le QR Code d&apos;un bon de livraison par caméra, douchette USB ou image pour imputer automatiquement les entrées en magasin sans saisie manuelle.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => (isCameraActive ? stopCameraScanner() : void startCameraScanner())}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              isCameraActive
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
          >
            {isCameraActive ? (
              <>
                <CameraOff className="w-3.5 h-3.5" />
                <span>Arrêter la caméra</span>
              </>
            ) : (
              <>
                <Camera className="w-3.5 h-3.5" />
                <span>Scanner par caméra</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importer image QR</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleQrImageUpload(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setShowQrGenerator((prev) => !prev)}
            className={`px-3.5 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              showQrGenerator
                ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>{showQrGenerator ? 'Masquer étiquette QR BL' : 'Étiquette QR Bon de Livraison'}</span>
          </button>
        </div>
      </div>

      {/* Champ Douchette USB / Lecture directe QR Code */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          decodeDeliveryNotePayload(scannerInput);
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <div className="relative flex-1">
          <ScanLine className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            data-testid="warehouse-qr-scanner-input"
            value={scannerInput}
            onChange={(e) => setScannerInput(e.target.value)}
            placeholder="Scannez avec une douchette QR/code-barres ou collez un code BL / N° BC / SKU:Qté puis Entrée…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs font-mono text-slate-900 dark:text-white focus:border-blue-600 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          Décoder le BL
        </button>
      </form>

      {cameraError && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-800/80 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          {cameraError}
        </div>
      )}

      {/* Flux Caméra en direct */}
      {isCameraActive && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden relative max-w-md mx-auto">
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full h-60 object-cover"
          />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-44 h-44 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
          </div>
          <div className="absolute bottom-2 inset-x-0 text-center text-[11px] font-medium text-white">
            Positionnez le QR Code du Bon de Livraison dans le cadre
          </div>
        </div>
      )}

      {/* Générateur & Test rapide d'Étiquette QR Code de Bon de Livraison */}
      {showQrGenerator && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-2.5 flex-1 min-w-0">
            <div className="text-xs font-bold text-slate-900 dark:text-white">
              Étiquette QR Code de Bon de Livraison (Fournisseur / Réception)
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Sélectionnez un bon de commande actif (ou un lot du catalogue) pour afficher son QR Code de bon de livraison imprimable ou le charger instantanément dans le lecteur.
            </p>
            {purchaseOrders.length > 0 && (
              <select
                value={selectedGeneratorPoId}
                onChange={(e) => setSelectedGeneratorPoId(e.target.value)}
                className="w-full max-w-md rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              >
                {purchaseOrders.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.poNumber} — {po.supplierName} ({po.items.length} article(s) · {po.status})
                  </option>
                ))}
              </select>
            )}
            {previewQrData && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  data-testid="warehouse-qr-simulate-scan-btn"
                  onClick={() => decodeDeliveryNotePayload(previewQrData.payload)}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <ScanLine className="w-3.5 h-3.5" />
                  <span>Lire ce QR Code BL</span>
                </button>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-xs">
                  {previewQrData.label}
                </span>
              </div>
            )}
          </div>

          {previewQrData ? (
            <div className="p-2.5 rounded-lg bg-white border border-slate-200 shrink-0">
              <QRCodeSVG value={previewQrData.payload} size={112} level="M" />
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Ajoutez au moins un article stockable dans le catalogue pour générer un QR Code BL.
            </div>
          )}
        </div>
      )}

      {/* Prévisualisation & Validation immédiate du Bon de Livraison décodé */}
      {decodedNote && (
        <div
          data-testid="warehouse-qr-decoded-preview"
          className="rounded-lg border border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-4"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-emerald-200/80 dark:border-emerald-900/60 pb-3">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Bon de livraison décodé : {decodedNote.deliveryNoteRef}</span>
                {decodedNote.poNumber && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">BC {decodedNote.poNumber}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{decodedNote.decodedAt}</span>
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                Fournisseur : <strong className="text-slate-900 dark:text-white">{decodedNote.supplierName}</strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedWarehouseId}
                onChange={(e) => setSelectedWarehouseId(e.target.value)}
                aria-label="Magasin de destination"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              >
                {(warehouses.length > 0 ? warehouses : [defaultWarehouse]).map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    Dépôt : {wh.name}
                  </option>
                ))}
              </select>

              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                aria-label="Projet d'imputation"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
              >
                <option value="">Stock Général (sans projet)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    Projet : {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3">SKU &amp; Article</th>
                  <th className="py-2 px-2">Association Catalogue</th>
                  <th className="py-2 px-2 text-right">Stock Actuel</th>
                  <th className="py-2 px-2 text-right">Qté Reçue</th>
                  <th className="py-2 px-2 text-right">Coût Unit. ({currency})</th>
                  <th className="py-2 pl-2 text-right">Valeur</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {decodedNote.lines.map((line) => (
                  <tr key={line.lineId}>
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{line.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{line.sku}</div>
                    </td>
                    <td className="py-2 px-2">
                      <select
                        value={line.catalogItemId || ''}
                        onChange={(e) => {
                          const cat = catalogItems.find((c) => c.id === e.target.value);
                          setDecodedNote((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  lines: prev.lines.map((l) =>
                                    l.lineId === line.lineId
                                      ? {
                                          ...l,
                                          catalogItemId: cat?.id,
                                          sku: cat?.sku || l.sku,
                                          name: cat?.name || l.name,
                                          unit: cat?.unit || l.unit,
                                          currentStock: cat?.stockQty || 0,
                                          unitCost:
                                            l.unitCost > 0
                                              ? l.unitCost
                                              : cat?.purchasePrice || cat?.unitPrice || 0,
                                          matched: Boolean(cat),
                                        }
                                      : l
                                  ),
                                }
                              : prev
                          );
                        }}
                        className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-800 dark:text-slate-100 max-w-[200px]"
                      >
                        <option value="">Sélectionner article…</option>
                        {stockableCatalog.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.sku} — {cat.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {line.currentStock} {line.unit}
                    </td>
                    <td className="py-2 px-2 text-right">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={line.qty}
                        onChange={(e) => {
                          const nextQty = Math.max(0, Number(e.target.value) || 0);
                          setDecodedNote((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  lines: prev.lines.map((l) =>
                                    l.lineId === line.lineId ? { ...l, qty: nextQty } : l
                                  ),
                                }
                              : prev
                          );
                        }}
                        className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400"
                      />
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatCurrency(line.unitCost, currency)}
                    </td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatCurrency(line.qty * line.unitCost, currency)}
                    </td>
                    <td className="py-2 pl-2 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setDecodedNote((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  lines: prev.lines.filter((l) => l.lineId !== line.lineId),
                                }
                              : prev
                          )
                        }
                        className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Retirer cette ligne"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-emerald-200/80 dark:border-emerald-900/60">
            <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200">
              Total réceptionné :{' '}
              <strong>
                {formatCurrency(
                  decodedNote.lines.reduce((s, l) => s + l.qty * l.unitCost, 0),
                  currency
                )}
              </strong>{' '}
              ({decodedNote.lines.reduce((s, l) => s + l.qty, 0)} unité(s))
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDecodedNote(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                data-testid="warehouse-qr-confirm-stock-in-btn"
                onClick={handleConfirmStockInFromQr}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <PackagePlus className="w-3.5 h-3.5" />
                <span>Valider l&apos;entrée en stock</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
