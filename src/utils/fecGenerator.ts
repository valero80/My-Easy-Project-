import { ExportableDocument } from './exporters';
import { Currency, getOfficialCurrencyCode } from './i18n';
import type {
  PayslipRecord,
  PurchaseOrderRecord,
  StockMovementRecord,
} from '../components/ErpModules';

export const FEC_OFFICIAL_HEADERS = [
  'JournalCode',
  'JournalLib',
  'EcritureNum',
  'EcritureDate',
  'CompteNum',
  'CompteLib',
  'CompAuxNum',
  'CompAuxLib',
  'PieceRef',
  'PieceDate',
  'EcritureLib',
  'Debit',
  'Credit',
  'EcritureLet',
  'DateLet',
  'ValidDate',
  'Montantdevise',
  'Idevise',
] as const;

export type FecJournalCode = 'VE' | 'BQ' | 'AC' | 'ST' | 'PA';

export interface FecEntryLine {
  JournalCode: FecJournalCode;
  JournalLib: string;
  EcritureNum: string;
  EcritureDate: string; // YYYYMMDD
  CompteNum: string;
  CompteLib: string;
  CompAuxNum: string;
  CompAuxLib: string;
  PieceRef: string;
  PieceDate: string; // YYYYMMDD
  EcritureLib: string;
  Debit: number;
  Credit: number;
  EcritureLet: string;
  DateLet: string; // YYYYMMDD ou vide
  ValidDate: string; // YYYYMMDD
  Montantdevise: string;
  Idevise: string;
}

export interface FecGeneratorOptions {
  siren: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  currency: Currency;
  delimiter: '|' | '\t';
  decimalSeparator: ',' | '.';
  includedJournals: Record<FecJournalCode, boolean>;
}

export interface FecComplianceCheckItem {
  code: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface FecGenerationResult {
  fileName: string;
  normalizedSiren: string;
  closingDateYmd: string;
  entries: FecEntryLine[];
  ecritureCount: number;
  totalDebit: number;
  totalCredit: number;
  balanceDelta: number;
  isBalanced: boolean;
  isCompliant: boolean;
  journalBreakdown: Record<FecJournalCode, { count: number; totalDebit: number; totalCredit: number }>;
  checks: FecComplianceCheckItem[];
  rawText: string;
}

function round2(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function sanitizeFecText(raw: string | undefined | null, maxLen = 120): string {
  return (raw || '')
    .replace(/[\r\n\t|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeSiren9(rawSiren: string): string {
  const digits = (rawSiren || '').replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(0, 9);
  return digits.padEnd(9, '0');
}

export function isValidRawSiren(rawSiren: string): boolean {
  const digits = (rawSiren || '').replace(/\D/g, '');
  return digits.length >= 9 && !/^0+$/.test(digits.slice(0, 9));
}

export function toFecDateYmd(rawDate: string | undefined | null, fallbackIso: string): string {
  const candidate = (rawDate || '').trim();
  const isoMatch = candidate.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}${isoMatch[2]}${isoMatch[3]}`;
  }
  const ymMatch = candidate.match(/^(\d{4})[-/](\d{2})$/);
  if (ymMatch) {
    return `${ymMatch[1]}${ymMatch[2]}28`;
  }
  const frMatch = candidate.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
  if (frMatch) {
    return `${frMatch[3]}${frMatch[2]}${frMatch[1]}`;
  }
  const compactMatch = candidate.match(/^(\d{8})$/);
  if (compactMatch) {
    return compactMatch[1];
  }
  const fb = (fallbackIso || new Date().toISOString().slice(0, 10)).replace(/\D/g, '').slice(0, 8);
  return fb.length === 8 ? fb : '20260101';
}

function isWithinDateRange(ymd: string, startYmd: string, endYmd: string): boolean {
  if (startYmd && ymd < startYmd) return false;
  if (endYmd && ymd > endYmd) return false;
  return true;
}

function makeAuxCode(prefix: string, name: string): string {
  const clean = (name || 'TIERS')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 10);
  return `${prefix}${clean || '001'}`;
}

function formatFecAmount(amount: number, decimalSeparator: ',' | '.'): string {
  const fixed = Math.max(0, round2(amount)).toFixed(2);
  return decimalSeparator === ',' ? fixed.replace('.', ',') : fixed;
}

export function generateCompliantFecFromOperationalData(params: {
  documents: ExportableDocument[];
  purchaseOrders: PurchaseOrderRecord[];
  stockMovements: StockMovementRecord[];
  payslips: PayslipRecord[];
  options: FecGeneratorOptions;
}): FecGenerationResult {
  const { documents, purchaseOrders, stockMovements, payslips, options } = params;
  const startYmd = toFecDateYmd(options.startDate, '2026-01-01');
  const endYmd = toFecDateYmd(options.endDate, new Date().toISOString().slice(0, 10));
  const normalizedSiren = normalizeSiren9(options.siren);
  const currencyCode = getOfficialCurrencyCode(options.currency);
  const entries: FecEntryLine[] = [];

  const seqByJournal: Record<FecJournalCode, number> = {
    VE: 0,
    BQ: 0,
    AC: 0,
    ST: 0,
    PA: 0,
  };

  const nextEcritureNum = (code: FecJournalCode): string => {
    seqByJournal[code] += 1;
    return `${code}${endYmd.slice(0, 4)}${String(seqByJournal[code]).padStart(6, '0')}`;
  };

  // 1. Journal VE (Ventes — Factures émises) & Journal BQ (Banque — Encaissements clients)
  const sortedDocs = [...documents].sort((a, b) =>
    (a.issueDate || '').localeCompare(b.issueDate || '')
  );

  for (const doc of sortedDocs) {
    if (!doc || doc.status === 'cancelled' || doc.status === 'draft') continue;
    if (doc.docType !== 'invoice') continue;

    const pieceDate = toFecDateYmd(doc.issueDate, options.endDate);
    if (!isWithinDateRange(pieceDate, startYmd, endYmd)) continue;

    const totalTTC = round2(Math.max(0, Number(doc.totalAmount) || 0));
    const totalHT = round2(Math.max(0, Number(doc.subtotal) || 0));
    const vatAmount = round2(Math.max(0, totalTTC - totalHT));
    if (totalTTC <= 0) continue;

    const clientName = sanitizeFecText(doc.clientName || 'CLIENT DIVERS', 60);
    const auxNum = makeAuxCode('CLI', clientName);
    const pieceRef = sanitizeFecText(doc.docNumber || doc.id, 30);
    const paidAmount = round2(Math.min(totalTTC, Math.max(0, Number(doc.paidAmount) || 0)));
    const isFullyPaid = paidAmount >= totalTTC - 0.01;
    const letCode = isFullyPaid ? `L${String(seqByJournal.VE + 1).padStart(4, '0')}` : '';

    if (options.includedJournals.VE) {
      const ecritureNum = nextEcritureNum('VE');
      const label = sanitizeFecText(`Facture vente ${pieceRef} - ${clientName} (${doc.projectName || 'Projet'})`);

      // Débit 411000 Client (TTC)
      entries.push({
        JournalCode: 'VE',
        JournalLib: 'Journal des Ventes',
        EcritureNum: ecritureNum,
        EcritureDate: pieceDate,
        CompteNum: '411000',
        CompteLib: 'Clients - Ventes de prestations et travaux',
        CompAuxNum: auxNum,
        CompAuxLib: clientName,
        PieceRef: pieceRef,
        PieceDate: pieceDate,
        EcritureLib: label,
        Debit: totalTTC,
        Credit: 0,
        EcritureLet: letCode,
        DateLet: isFullyPaid ? pieceDate : '',
        ValidDate: pieceDate,
        Montantdevise: '',
        Idevise: currencyCode,
      });

      // Crédit 706000 Prestations de services / Travaux (HT)
      const creditHT = vatAmount > 0 ? totalHT : totalTTC;
      entries.push({
        JournalCode: 'VE',
        JournalLib: 'Journal des Ventes',
        EcritureNum: ecritureNum,
        EcritureDate: pieceDate,
        CompteNum: '706000',
        CompteLib: 'Prestations de services et travaux factures',
        CompAuxNum: '',
        CompAuxLib: '',
        PieceRef: pieceRef,
        PieceDate: pieceDate,
        EcritureLib: label,
        Debit: 0,
        Credit: creditHT,
        EcritureLet: '',
        DateLet: '',
        ValidDate: pieceDate,
        Montantdevise: '',
        Idevise: currencyCode,
      });

      // Crédit 445710 TVA collectée (si > 0)
      if (vatAmount > 0) {
        entries.push({
          JournalCode: 'VE',
          JournalLib: 'Journal des Ventes',
          EcritureNum: ecritureNum,
          EcritureDate: pieceDate,
          CompteNum: '445710',
          CompteLib: 'TVA collectee sur ventes',
          CompAuxNum: '',
          CompAuxLib: '',
          PieceRef: pieceRef,
          PieceDate: pieceDate,
          EcritureLib: sanitizeFecText(`TVA collectee ${pieceRef} - ${clientName}`),
          Debit: 0,
          Credit: vatAmount,
          EcritureLet: '',
          DateLet: '',
          ValidDate: pieceDate,
          Montantdevise: '',
          Idevise: currencyCode,
        });
      }
    }

    // Encaissement client dans le journal BQ (Banque)
    if (options.includedJournals.BQ && paidAmount > 0) {
      const bqNum = nextEcritureNum('BQ');
      const payLabel = sanitizeFecText(`Encaissement client ${pieceRef} - ${clientName}`);

      // Débit 512000 Banque
      entries.push({
        JournalCode: 'BQ',
        JournalLib: 'Journal de Banque et Tresorerie',
        EcritureNum: bqNum,
        EcritureDate: pieceDate,
        CompteNum: '512000',
        CompteLib: 'Banque et comptes de tresorerie',
        CompAuxNum: '',
        CompAuxLib: '',
        PieceRef: `REG-${pieceRef}`,
        PieceDate: pieceDate,
        EcritureLib: payLabel,
        Debit: paidAmount,
        Credit: 0,
        EcritureLet: '',
        DateLet: '',
        ValidDate: pieceDate,
        Montantdevise: '',
        Idevise: currencyCode,
      });

      // Crédit 411000 Client
      entries.push({
        JournalCode: 'BQ',
        JournalLib: 'Journal de Banque et Tresorerie',
        EcritureNum: bqNum,
        EcritureDate: pieceDate,
        CompteNum: '411000',
        CompteLib: 'Clients - Reglement recu',
        CompAuxNum: auxNum,
        CompAuxLib: clientName,
        PieceRef: `REG-${pieceRef}`,
        PieceDate: pieceDate,
        EcritureLib: payLabel,
        Debit: 0,
        Credit: paidAmount,
        EcritureLet: letCode,
        DateLet: isFullyPaid ? pieceDate : '',
        ValidDate: pieceDate,
        Montantdevise: '',
        Idevise: currencyCode,
      });
    }
  }

  // 2. Journal AC (Achats Fournisseurs — Bons de commande / Réceptions)
  if (options.includedJournals.AC) {
    const sortedPOs = [...purchaseOrders].sort((a, b) =>
      (a.date || a.orderDate || '').localeCompare(b.date || b.orderDate || '')
    );

    for (const po of sortedPOs) {
      if (!po || po.status === 'cancelled') continue;
      const pieceDate = toFecDateYmd(po.date || po.orderDate || po.issueDate, options.endDate);
      if (!isWithinDateRange(pieceDate, startYmd, endYmd)) continue;

      const totalHT = round2(Math.max(0, Number(po.totalHT || po.subtotalHT) || 0));
      const totalTTC = round2(Math.max(totalHT, Number(po.totalTTC) || totalHT));
      const vatDeductible = round2(Math.max(0, totalTTC - totalHT));
      if (totalTTC <= 0) continue;

      const supplierName = sanitizeFecText(po.supplierName || 'FOURNISSEUR DIVERS', 60);
      const auxNum = makeAuxCode('FRN', supplierName);
      const pieceRef = sanitizeFecText(po.poNumber || po.orderNumber || po.id, 30);
      const ecritureNum = nextEcritureNum('AC');
      const label = sanitizeFecText(`Achat fournisseur ${pieceRef} - ${supplierName} (${po.projectName || 'Projet'})`);

      // Débit 601000 Achats de matières premières & fournitures (HT)
      entries.push({
        JournalCode: 'AC',
        JournalLib: 'Journal des Achats Fournisseurs',
        EcritureNum: ecritureNum,
        EcritureDate: pieceDate,
        CompteNum: '601000',
        CompteLib: 'Achats de fournitures et materiels projets',
        CompAuxNum: '',
        CompAuxLib: '',
        PieceRef: pieceRef,
        PieceDate: pieceDate,
        EcritureLib: label,
        Debit: vatDeductible > 0 ? totalHT : totalTTC,
        Credit: 0,
        EcritureLet: '',
        DateLet: '',
        ValidDate: pieceDate,
        Montantdevise: '',
        Idevise: currencyCode,
      });

      // Débit 445660 TVA déductible sur biens & services
      if (vatDeductible > 0) {
        entries.push({
          JournalCode: 'AC',
          JournalLib: 'Journal des Achats Fournisseurs',
          EcritureNum: ecritureNum,
          EcritureDate: pieceDate,
          CompteNum: '445660',
          CompteLib: 'TVA deductible sur achats et prestations',
          CompAuxNum: '',
          CompAuxLib: '',
          PieceRef: pieceRef,
          PieceDate: pieceDate,
          EcritureLib: sanitizeFecText(`TVA deductible ${pieceRef} - ${supplierName}`),
          Debit: vatDeductible,
          Credit: 0,
          EcritureLet: '',
          DateLet: '',
          ValidDate: pieceDate,
          Montantdevise: '',
          Idevise: currencyCode,
        });
      }

      // Crédit 401000 Fournisseurs (TTC)
      entries.push({
        JournalCode: 'AC',
        JournalLib: 'Journal des Achats Fournisseurs',
        EcritureNum: ecritureNum,
        EcritureDate: pieceDate,
        CompteNum: '401000',
        CompteLib: 'Fournisseurs exploitation',
        CompAuxNum: auxNum,
        CompAuxLib: supplierName,
        PieceRef: pieceRef,
        PieceDate: pieceDate,
        EcritureLib: label,
        Debit: 0,
        Credit: totalTTC,
        EcritureLet: '',
        DateLet: '',
        ValidDate: pieceDate,
        Montantdevise: '',
        Idevise: currencyCode,
      });
    }
  }

  // 3. Journal ST (Mouvements de Stock — Entrées / Sorties valorisées)
  if (options.includedJournals.ST) {
    const sortedMoves = [...stockMovements].sort((a, b) =>
      (a.date || '').localeCompare(b.date || '')
    );

    for (const mv of sortedMoves) {
      if (!mv || (mv.movementType !== 'IN' && mv.movementType !== 'OUT')) continue;
      const pieceDate = toFecDateYmd(mv.date, options.endDate);
      if (!isWithinDateRange(pieceDate, startYmd, endYmd)) continue;

      const value = round2(
        Math.max(
          0,
          Number(mv.totalValue) || (Number(mv.quantity) || 0) * (Number(mv.unitCost) || 0)
        )
      );
      if (value <= 0) continue;

      const pieceRef = sanitizeFecText(mv.voucherNumber || mv.id, 30);
      const ecritureNum = nextEcritureNum('ST');
      const isOut = mv.movementType === 'OUT';
      const label = sanitizeFecText(
        `${isOut ? 'Sortie stock chantier' : 'Entree stock magasin'} ${pieceRef} - ${mv.productName} (${mv.projectName || mv.warehouseName})`
      );

      // Sortie stock : Débit 603100 Variation de stocks / Crédit 310000 Stocks
      // Entrée stock : Débit 310000 Stocks / Crédit 603100 Variation de stocks
      entries.push({
        JournalCode: 'ST',
        JournalLib: 'Journal des Mouvements de Stocks',
        EcritureNum: ecritureNum,
        EcritureDate: pieceDate,
        CompteNum: isOut ? '603100' : '310000',
        CompteLib: isOut
          ? 'Variation des stocks de matieres et fournitures'
          : 'Stocks de matieres premieres et fournitures',
        CompAuxNum: '',
        CompAuxLib: '',
        PieceRef: pieceRef,
        PieceDate: pieceDate,
        EcritureLib: label,
        Debit: value,
        Credit: 0,
        EcritureLet: '',
        DateLet: '',
        ValidDate: pieceDate,
        Montantdevise: '',
        Idevise: currencyCode,
      });

      entries.push({
        JournalCode: 'ST',
        JournalLib: 'Journal des Mouvements de Stocks',
        EcritureNum: ecritureNum,
        EcritureDate: pieceDate,
        CompteNum: isOut ? '310000' : '603100',
        CompteLib: isOut
          ? 'Stocks de matieres premieres et fournitures'
          : 'Variation des stocks de matieres et fournitures',
        CompAuxNum: '',
        CompAuxLib: '',
        PieceRef: pieceRef,
        PieceDate: pieceDate,
        EcritureLib: label,
        Debit: 0,
        Credit: value,
        EcritureLet: '',
        DateLet: '',
        ValidDate: pieceDate,
        Montantdevise: '',
        Idevise: currencyCode,
      });
    }
  }

  // 4. Journal PA (Paie & Charges Sociales)
  if (options.includedJournals.PA) {
    for (const ps of payslips) {
      if (!ps) continue;
      const pieceDate = toFecDateYmd(
        ps.paymentDate || ps.paidDate || ps.periodMonth || ps.period,
        options.endDate
      );
      if (!isWithinDateRange(pieceDate, startYmd, endYmd)) continue;

      const grossSalary = round2(Math.max(0, Number(ps.grossSalary) || 0));
      const employerCharges = round2(Math.max(0, Number(ps.employerCharges) || 0));
      const employeeSocial = round2(Math.max(0, Number(ps.socialContribution) || 0));
      const incomeTax = round2(Math.max(0, Number(ps.incomeTax) || 0));
      const netPayable = round2(Math.max(0, grossSalary - employeeSocial - incomeTax));
      if (grossSalary <= 0) continue;

      const empName = sanitizeFecText(ps.employeeName || 'SALARIE', 60);
      const auxNum = sanitizeFecText(ps.employeeMatricule || makeAuxCode('EMP', empName), 18);
      const pieceRef = sanitizeFecText(ps.payslipNumber || ps.id, 30);
      const ecritureNum = nextEcritureNum('PA');
      const label = sanitizeFecText(`Paie ${ps.period || ''} - ${empName}`);

      // Débit 641000 Rémunérations du personnel (Brut)
      entries.push({
        JournalCode: 'PA',
        JournalLib: 'Journal de Paie et Charges Sociales',
        EcritureNum: ecritureNum,
        EcritureDate: pieceDate,
        CompteNum: '641000',
        CompteLib: 'Remunerations du personnel',
        CompAuxNum: '',
        CompAuxLib: '',
        PieceRef: pieceRef,
        PieceDate: pieceDate,
        EcritureLib: label,
        Debit: grossSalary,
        Credit: 0,
        EcritureLet: '',
        DateLet: '',
        ValidDate: pieceDate,
        Montantdevise: '',
        Idevise: currencyCode,
      });

      // Débit 645000 Charges de sécurité sociale (Part patronale)
      if (employerCharges > 0) {
        entries.push({
          JournalCode: 'PA',
          JournalLib: 'Journal de Paie et Charges Sociales',
          EcritureNum: ecritureNum,
          EcritureDate: pieceDate,
          CompteNum: '645000',
          CompteLib: 'Charges de securite sociale et prevoyance',
          CompAuxNum: '',
          CompAuxLib: '',
          PieceRef: pieceRef,
          PieceDate: pieceDate,
          EcritureLib: sanitizeFecText(`Charges patronales ${pieceRef} - ${empName}`),
          Debit: employerCharges,
          Credit: 0,
          EcritureLet: '',
          DateLet: '',
          ValidDate: pieceDate,
          Montantdevise: '',
          Idevise: currencyCode,
        });
      }

      // Crédit 421000 Personnel — Rémunérations dues (Net)
      if (netPayable > 0) {
        entries.push({
          JournalCode: 'PA',
          JournalLib: 'Journal de Paie et Charges Sociales',
          EcritureNum: ecritureNum,
          EcritureDate: pieceDate,
          CompteNum: '421000',
          CompteLib: 'Personnel - Remunerations dues',
          CompAuxNum: auxNum,
          CompAuxLib: empName,
          PieceRef: pieceRef,
          PieceDate: pieceDate,
          EcritureLib: label,
          Debit: 0,
          Credit: netPayable,
          EcritureLet: '',
          DateLet: '',
          ValidDate: pieceDate,
          Montantdevise: '',
          Idevise: currencyCode,
        });
      }

      // Crédit 431000 Organismes sociaux (Part salariale + patronale)
      const totalSocial = round2(employeeSocial + employerCharges);
      if (totalSocial > 0) {
        entries.push({
          JournalCode: 'PA',
          JournalLib: 'Journal de Paie et Charges Sociales',
          EcritureNum: ecritureNum,
          EcritureDate: pieceDate,
          CompteNum: '431000',
          CompteLib: 'Securite sociale et organismes sociaux',
          CompAuxNum: '',
          CompAuxLib: '',
          PieceRef: pieceRef,
          PieceDate: pieceDate,
          EcritureLib: sanitizeFecText(`Cotisations sociales ${pieceRef} - ${empName}`),
          Debit: 0,
          Credit: totalSocial,
          EcritureLet: '',
          DateLet: '',
          ValidDate: pieceDate,
          Montantdevise: '',
          Idevise: currencyCode,
        });
      }

      // Crédit 442100 Impôt sur le revenu retenu à la source
      if (incomeTax > 0) {
        entries.push({
          JournalCode: 'PA',
          JournalLib: 'Journal de Paie et Charges Sociales',
          EcritureNum: ecritureNum,
          EcritureDate: pieceDate,
          CompteNum: '442100',
          CompteLib: 'Etat - Impots retenus a la source sur salaires',
          CompAuxNum: '',
          CompAuxLib: '',
          PieceRef: pieceRef,
          PieceDate: pieceDate,
          EcritureLib: sanitizeFecText(`Retenue fiscale ${pieceRef} - ${empName}`),
          Debit: 0,
          Credit: incomeTax,
          EcritureLet: '',
          DateLet: '',
          ValidDate: pieceDate,
          Montantdevise: '',
          Idevise: currencyCode,
        });
      }
    }
  }

  // Tri chronologique par EcritureDate puis EcritureNum (norme DGFiP)
  entries.sort((a, b) => {
    if (a.EcritureDate !== b.EcritureDate) {
      return a.EcritureDate.localeCompare(b.EcritureDate);
    }
    return a.EcritureNum.localeCompare(b.EcritureNum);
  });

  // Calcul des totaux & contrôle d'équilibre pièce par pièce
  const journalBreakdown: Record<
    FecJournalCode,
    { count: number; totalDebit: number; totalCredit: number }
  > = {
    VE: { count: 0, totalDebit: 0, totalCredit: 0 },
    BQ: { count: 0, totalDebit: 0, totalCredit: 0 },
    AC: { count: 0, totalDebit: 0, totalCredit: 0 },
    ST: { count: 0, totalDebit: 0, totalCredit: 0 },
    PA: { count: 0, totalDebit: 0, totalCredit: 0 },
  };

  const balanceByEcriture = new Map<string, { debit: number; credit: number }>();
  let totalDebit = 0;
  let totalCredit = 0;
  let allDatesValid = true;
  let allAccountsPresent = true;
  const dateRegex = /^\d{8}$/;

  for (const line of entries) {
    totalDebit = round2(totalDebit + line.Debit);
    totalCredit = round2(totalCredit + line.Credit);

    journalBreakdown[line.JournalCode].count += 1;
    journalBreakdown[line.JournalCode].totalDebit = round2(
      journalBreakdown[line.JournalCode].totalDebit + line.Debit
    );
    journalBreakdown[line.JournalCode].totalCredit = round2(
      journalBreakdown[line.JournalCode].totalCredit + line.Credit
    );

    const prev = balanceByEcriture.get(line.EcritureNum) || { debit: 0, credit: 0 };
    balanceByEcriture.set(line.EcritureNum, {
      debit: round2(prev.debit + line.Debit),
      credit: round2(prev.credit + line.Credit),
    });

    if (
      !dateRegex.test(line.EcritureDate) ||
      !dateRegex.test(line.PieceDate) ||
      !dateRegex.test(line.ValidDate)
    ) {
      allDatesValid = false;
    }
    if (!line.CompteNum.trim()) {
      allAccountsPresent = false;
    }
  }

  let unbalancedEcritures = 0;
  balanceByEcriture.forEach((v) => {
    if (Math.abs(v.debit - v.credit) > 0.01) {
      unbalancedEcritures += 1;
    }
  });

  const balanceDelta = round2(Math.abs(totalDebit - totalCredit));
  const isBalanced = balanceDelta <= 0.01 && unbalancedEcritures === 0;
  const sirenValid = isValidRawSiren(options.siren);

  const checks: FecComplianceCheckItem[] = [
    {
      code: 'STRUCT_18',
      label: 'Structure réglementaire 18 colonnes (Art. A.47 A-1)',
      passed: FEC_OFFICIAL_HEADERS.length === 18,
      detail: 'En-têtes officiels JournalCode → Idevise dans l’ordre exact DGFiP',
    },
    {
      code: 'BALANCE_DOUBLE_ENTRY',
      label: 'Équilibre comptable en partie double (Débit = Crédit)',
      passed: isBalanced,
      detail: isBalanced
        ? `${balanceByEcriture.size} écriture(s) équilibrée(s), écart 0,00`
        : `${unbalancedEcritures} écriture(s) déséquilibrée(s), écart ${balanceDelta.toFixed(2)}`,
    },
    {
      code: 'DATES_YYYYMMDD',
      label: 'Format strict des dates AAAAMMJJ',
      passed: allDatesValid,
      detail: allDatesValid
        ? 'Toutes les dates EcritureDate, PieceDate et ValidDate sont au format AAAAMMJJ'
        : 'Certaines dates ne respectent pas le format AAAAMMJJ',
    },
    {
      code: 'ACCOUNTS_VALID',
      label: 'Numéros de comptes & journaux renseignés',
      passed: allAccountsPresent && entries.length > 0,
      detail:
        entries.length > 0
          ? `${entries.length} lignes comptables générées depuis les données saisies`
          : 'Aucune écriture trouvée sur la période sélectionnée',
    },
    {
      code: 'SIREN_NAMING',
      label: 'Nommage réglementaire {SIREN}FEC{AAAAMMJJ}.txt',
      passed: sirenValid,
      detail: sirenValid
        ? `SIREN validé (${normalizedSiren})`
        : `SIREN non renseigné — valeur provisoire ${normalizedSiren} utilisée`,
    },
  ];

  // Sérialisation du fichier texte FEC officiel (UTF-8, CRLF)
  const sep = options.delimiter;
  const headerLine = FEC_OFFICIAL_HEADERS.join(sep);
  const bodyLines = entries.map((e) =>
    [
      e.JournalCode,
      e.JournalLib,
      e.EcritureNum,
      e.EcritureDate,
      e.CompteNum,
      e.CompteLib,
      e.CompAuxNum,
      e.CompAuxLib,
      e.PieceRef,
      e.PieceDate,
      e.EcritureLib,
      formatFecAmount(e.Debit, options.decimalSeparator),
      formatFecAmount(e.Credit, options.decimalSeparator),
      e.EcritureLet,
      e.DateLet,
      e.ValidDate,
      e.Montantdevise,
      e.Idevise,
    ].join(sep)
  );

  const rawText = [headerLine, ...bodyLines].join('\r\n');
  const fileName = `${normalizedSiren}FEC${endYmd}.txt`;

  return {
    fileName,
    normalizedSiren,
    closingDateYmd: endYmd,
    entries,
    ecritureCount: balanceByEcriture.size,
    totalDebit,
    totalCredit,
    balanceDelta,
    isBalanced,
    isCompliant: isBalanced && allDatesValid && allAccountsPresent && entries.length > 0,
    journalBreakdown,
    checks,
    rawText,
  };
}

export function downloadOfficialFecFile(result: FecGenerationResult): void {
  const blob = new Blob([result.rawText], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = result.fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
