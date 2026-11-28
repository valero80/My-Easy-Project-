import {
  ExportableDocument,
  parseDocumentRubriquesFromSummary,
} from './exporters';
import type {
  PayslipRecord,
  PurchaseOrderRecord,
  StockMovementRecord,
} from '../components/ErpModules';
import type { ProjectFollowUpNote } from '../components/ProjectFollowUpNotesModule';
import type { ProjectModificationHistoryEntry } from '../components/ProjectModificationHistoryPanel';

export interface ProjectJsonExportSections {
  includeOverviewAndBudget: boolean;
  includeScheduleAndPhases: boolean;
  includeDocumentsAndInvoices: boolean;
  includeProcurementAndOrders: boolean;
  includeInventoryMovements: boolean;
  includePayrollAndHr: boolean;
  includeNotesAndHistory: boolean;
  includeAuditTraces: boolean;
}

export const DEFAULT_PROJECT_JSON_EXPORT_SECTIONS: ProjectJsonExportSections = {
  includeOverviewAndBudget: true,
  includeScheduleAndPhases: true,
  includeDocumentsAndInvoices: true,
  includeProcurementAndOrders: true,
  includeInventoryMovements: true,
  includePayrollAndHr: true,
  includeNotesAndHistory: true,
  includeAuditTraces: true,
};

export interface StandardizedProjectJsonBuildInput {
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
  sections: ProjectJsonExportSections;
}

function computeDeterministicChecksumHex(input: string): string {
  // Deterministic 64-bit FNV-1a + DJB2 hybrid digest for interoperability integrity verification
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 = ((h2 << 5) + h2) ^ code;
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `mep-chk-${part1}${part2}`;
}

export function buildStandardizedProjectJsonPackage(
  input: StandardizedProjectJsonBuildInput
): {
  payload: Record<string, any>;
  counts: {
    documents: number;
    purchaseOrders: number;
    stockMovements: number;
    payslips: number;
    notes: number;
    modifications: number;
    auditTraces: number;
    phases: number;
  };
} {
  const { project, organization, exportedBy, sections } = input;
  const projectId = String(project.id || '');
  const projectNameLower = String(project.name || '').trim().toLowerCase();

  const linkedDocuments = (input.documents || []).filter(
    (d) =>
      (d as any).projectId === projectId ||
      (projectNameLower &&
        String(d.projectName || '').trim().toLowerCase() === projectNameLower)
  );

  const linkedPurchaseOrders = (input.purchaseOrders || []).filter(
    (po) =>
      po.projectId === projectId ||
      (projectNameLower &&
        String(po.projectName || '').trim().toLowerCase() === projectNameLower)
  );

  const linkedStockMovements = (input.stockMovements || []).filter(
    (mv) =>
      mv.projectId === projectId ||
      (projectNameLower &&
        String(mv.projectName || '').trim().toLowerCase() === projectNameLower)
  );

  const linkedPayslips = (input.payslips || []).filter((ps: any) => {
    const psProjId = String(ps?.projectId || '');
    const psProjName = String(ps?.projectName || '').trim().toLowerCase();
    return (
      (psProjId && psProjId === projectId) ||
      (projectNameLower && psProjName === projectNameLower)
    );
  });

  const linkedNotes = (input.followUpNotes || []).filter(
    (n) => n.projectId === projectId
  );

  const linkedHistory = (input.modificationHistory || []).filter(
    (h) => h.projectId === projectId
  );

  const linkedAuditTraces = (input.auditTraces || []).filter((tr) => {
    const target = String(tr.target || '').toLowerCase();
    const details = String(tr.details || '').toLowerCase();
    return (
      (projectId && (target.includes(projectId.toLowerCase()) || details.includes(projectId.toLowerCase()))) ||
      (projectNameLower && (target.includes(projectNameLower) || details.includes(projectNameLower)))
    );
  });

  const structuredSteps: Array<Record<string, any>> = Array.isArray(project.structuredSteps)
    ? project.structuredSteps
    : [];

  const totalBilledTTC = linkedDocuments
    .filter((d) => (d.docType === 'invoice' || d.docType === 'proforma') && d.status !== 'cancelled')
    .reduce((sum, d) => sum + (Number(d.totalAmount) || 0), 0);

  const totalCollectedTTC = linkedDocuments
    .filter((d) => (d.docType === 'invoice' || d.docType === 'proforma') && d.status !== 'cancelled')
    .reduce((sum, d) => sum + (Number(d.paidAmount) || 0), 0);

  const totalStockOutCost = linkedStockMovements
    .filter((m) => m.movementType === 'OUT')
    .reduce(
      (sum, m) =>
        sum +
        (Number(m.totalValue) ||
          (Number(m.quantity) || 0) * (Number(m.unitCostHT) || 0)),
      0
    );

  const totalPurchaseOrdersHT = linkedPurchaseOrders
    .filter((po) => po.status !== 'cancelled')
    .reduce((sum, po) => sum + (Number(po.totalHT ?? (po as any).totalAmount) || 0), 0);

  const budgetAllocated = Number(project.budget) || 0;
  const actualExpenses = Number((totalStockOutCost + totalPurchaseOrdersHT).toFixed(2));
  const budgetVariance = Number((budgetAllocated - actualExpenses).toFixed(2));

  const body: Record<string, any> = {
    $schema: 'https://myeasyproject.app/schemas/project-interoperability-v1.json',
    schemaVersion: '1.0.0',
    standard: 'OpenERP-Project-JSON / ISO-8601',
    exportedAt: new Date().toISOString(),
    exportedBy: {
      fullName: exportedBy.fullName,
      role: exportedBy.role,
      email: exportedBy.email || null,
    },
    organization: {
      tenantId: organization.tenantId,
      companyName: organization.companyName,
      isu: organization.isu || null,
      countryCode: organization.countryCode || null,
      countryName: organization.countryName || null,
      defaultCurrency: organization.defaultCurrency,
    },
    projectIdentifier: {
      id: project.id,
      code: project.projectCode || project.id,
      name: project.name,
      clientName: project.clientName || '',
      clientEmail: project.clientEmail || null,
      status: project.status || 'in_progress',
      currency: project.currency || organization.defaultCurrency,
    },
  };

  if (sections.includeOverviewAndBudget) {
    body.overview = {
      description: project.description || '',
      projectCategory: project.projectCategory || null,
      involvedTrades: Array.isArray(project.involvedTrades) ? project.involvedTrades : [],
      managerName: project.managerName || project.assignedTo || null,
      startDate: project.startDate || null,
      dueDate: project.dueDate || null,
      progressPct: Number(project.progress) || 0,
      isFavorite: Boolean(project.isFavorite),
      isLocked: Boolean(project.isLocked),
      achievementCategory: project.achievementCategory || null,
      financialSummary: {
        currency: project.currency || organization.defaultCurrency,
        budgetAllocated,
        actualExpenses,
        stockOutCostHT: Number(totalStockOutCost.toFixed(2)),
        purchaseOrdersHT: Number(totalPurchaseOrdersHT.toFixed(2)),
        budgetVariance,
        budgetConsumptionPct:
          budgetAllocated > 0
            ? Number(((actualExpenses / budgetAllocated) * 100).toFixed(2))
            : 0,
        totalBilledTTC: Number(totalBilledTTC.toFixed(2)),
        totalCollectedTTC: Number(totalCollectedTTC.toFixed(2)),
        pendingReceivablesTTC: Number(Math.max(0, totalBilledTTC - totalCollectedTTC).toFixed(2)),
      },
    };
  }

  if (sections.includeScheduleAndPhases) {
    body.schedule = {
      startDate: project.startDate || null,
      dueDate: project.dueDate || null,
      phasesCount: structuredSteps.length,
      phases: structuredSteps.map((step, idx) => ({
        index: idx + 1,
        id: step.id || `phase_${idx + 1}`,
        title: step.title || step.name || `Phase ${idx + 1}`,
        trade: step.trade || step.tradeCategory || null,
        status: step.status || 'pending',
        progressPct: Number(step.progress ?? (step.completed ? 100 : 0)),
        startDate: step.startDate || null,
        endDate: step.endDate || step.dueDate || null,
        estimatedHours: Number(step.estimatedHours || 0),
        loggedSeconds: Number(step.loggedSeconds || 0),
        dependencies: Array.isArray(step.dependencies) ? step.dependencies : [],
      })),
    };
  }

  if (sections.includeDocumentsAndInvoices) {
    body.documents = linkedDocuments.map((doc) => {
      const parsed = parseDocumentRubriquesFromSummary(
        doc.itemsSummary || '',
        Number(doc.subtotal) || 0
      );
      return {
        id: doc.id,
        docNumber: doc.docNumber,
        docType: doc.docType,
        status: doc.status,
        issueDate: doc.issueDate,
        dueDate: doc.dueDate,
        currency: doc.currency,
        clientName: doc.clientName,
        subtotalHT: Number(doc.subtotal) || 0,
        taxRatePct: Number(doc.taxRate) || 0,
        taxAmount: Number(doc.taxAmount) || 0,
        totalTTC: Number(doc.totalAmount) || 0,
        paidAmount: Number(doc.paidAmount) || 0,
        rubriques: parsed.rubriques.map((rub) => ({
          id: rub.id,
          title: rub.title,
          tradeCategory: rub.tradeCategory || null,
          laborPercentage: rub.laborPercentage,
          materialSubtotalHT: rub.materialSubtotal,
          laborAmountHT: rub.laborAmount,
          rubriqueTotalHT: rub.rubriqueTotal,
          items: rub.items.map((item) => ({
            id: item.id,
            description: item.description,
            qty: item.qty,
            unitPriceHT: item.unitPrice,
            lineTotalHT: Number((item.qty * item.unitPrice).toFixed(2)),
            stockable: item.stockable !== false,
            vatRatePct:
              typeof item.vatRatePct === 'number' ? item.vatRatePct : Number(doc.taxRate) || 0,
          })),
        })),
      };
    });
  }

  if (sections.includeProcurementAndOrders) {
    body.procurement = linkedPurchaseOrders.map((po) => ({
      id: po.id,
      poNumber: po.poNumber,
      supplierName: po.supplierName,
      status: po.status,
      orderDate: po.orderDate,
      expectedDeliveryDate: po.expectedDeliveryDate || null,
      currency: po.currency || project.currency || organization.defaultCurrency,
      totalHT: Number(po.totalHT ?? (po as any).totalAmount) || 0,
      items: Array.isArray(po.items) ? po.items : [],
    }));
  }

  if (sections.includeInventoryMovements) {
    body.inventoryMovements = linkedStockMovements.map((mv) => ({
      id: mv.id,
      date: mv.date,
      movementType: mv.movementType,
      itemName: mv.itemName || mv.productName || '',
      sku: mv.productSku || null,
      quantity: Number(mv.quantity) || 0,
      unitCostHT: Number(mv.unitCostHT ?? mv.unitCost) || 0,
      totalValueHT: Number(mv.totalValue) || 0,
      warehouseName: mv.warehouseName || null,
      reference: mv.voucherNumber || null,
    }));
  }

  if (sections.includePayrollAndHr) {
    body.payroll = linkedPayslips.map((ps: any) => ({
      id: ps.id,
      employeeName: ps.employeeName || '',
      period: ps.period || ps.month || '',
      grossSalary: Number(ps.grossSalary || 0),
      netSalary: Number(ps.netSalary || 0),
      employerCharges: Number(ps.employerCharges || 0),
    }));
  }

  if (sections.includeNotesAndHistory) {
    body.collaboration = {
      followUpNotes: linkedNotes.map((n) => ({
        id: n.id,
        authorName: n.authorName,
        authorRole: n.authorRole || null,
        createdAt: n.createdAt,
        category: (n as any).category || 'general',
        content: n.content,
      })),
      modificationHistory: linkedHistory.map((h) => ({
        id: h.id,
        timestamp: h.timestamp,
        authorName: h.authorName,
        authorRole: h.authorRole || null,
        summary: h.summary || '',
        changes: h.changes || [],
      })),
    };
  }

  if (sections.includeAuditTraces) {
    body.auditTraces = linkedAuditTraces.slice(0, 250).map((tr) => ({
      id: tr.id,
      timestamp: tr.timestamp,
      category: tr.category,
      action: tr.action,
      actor: tr.actor || tr.user || null,
      target: tr.target || null,
      details: tr.details || '',
    }));
  }

  const canonical = JSON.stringify(body);
  body.integrity = {
    algorithm: 'MEP-FNV1A-DJB2-64',
    checksum: computeDeterministicChecksumHex(canonical),
    payloadBytes: new Blob([canonical]).size,
  };

  return {
    payload: body,
    counts: {
      documents: linkedDocuments.length,
      purchaseOrders: linkedPurchaseOrders.length,
      stockMovements: linkedStockMovements.length,
      payslips: linkedPayslips.length,
      notes: linkedNotes.length,
      modifications: linkedHistory.length,
      auditTraces: linkedAuditTraces.length,
      phases: structuredSteps.length,
    },
  };
}

export function triggerProjectJsonDownload(
  payload: Record<string, any>,
  projectName: string,
  prettyPrint = true
): string {
  const safeSlug = (projectName || 'projet')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `MEP_Project_${safeSlug || 'export'}_${dateStamp}.json`;
  const serialized = prettyPrint
    ? JSON.stringify(payload, null, 2)
    : JSON.stringify(payload);
  const blob = new Blob([serialized], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}
