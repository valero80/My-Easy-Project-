import { Currency, formatCurrency } from './i18n';

export type EmailAlertTriggerType =
  | 'invoice_validated'
  | 'project_milestone'
  | 'budget_threshold_85'
  | 'stock_rupture_under_7d'
  | 'manual';

export interface ClientEmailAlertRecord {
  id: string;
  tenantId: string;
  triggerType: EmailAlertTriggerType;
  recipientName: string;
  recipientEmail: string;
  ccEmail?: string;
  subject: string;
  bodyText: string;
  plainTextBody?: string;
  relatedProjectId: string;
  relatedProjectName: string;
  projectName?: string;
  relatedDocId?: string;
  relatedDocNumber?: string;
  docNumber?: string;
  amountTTC?: number;
  currency?: Currency;
  milestonePct?: number;
  milestoneLabel?: string;
  milestoneTitle?: string;
  budgetAllocated?: number;
  actualExpenses?: number;
  budgetConsumptionPct?: number;
  sentAt: string;
  sentByUser: string;
  dispatchedByName?: string;
  dispatchedByRole?: string;
  deliveryStatus: 'dispatched' | 'sent_auto' | 'dispatched_mailto' | 'resent';
}

export interface EmailAutomationSettings {
  autoEmailOnInvoiceValidation: boolean;
  autoEmailOnMajorMilestone: boolean;
  autoEmailOnBudget85Threshold: boolean;
  autoEmailOnStockRupture7Days?: boolean;
  ccProjectManagerOnAlerts: boolean;
  majorMilestoneThresholds: number[];
  ccDirectionEmail: string;
  autoOpenMailClient: boolean;
}

export const DEFAULT_EMAIL_AUTOMATION_SETTINGS: EmailAutomationSettings = {
  autoEmailOnInvoiceValidation: true,
  autoEmailOnMajorMilestone: true,
  autoEmailOnBudget85Threshold: true,
  autoEmailOnStockRupture7Days: true,
  ccProjectManagerOnAlerts: true,
  majorMilestoneThresholds: [25, 50, 75, 100],
  ccDirectionEmail: '',
  autoOpenMailClient: false,
};

export function buildInvoiceValidatedEmail(params: {
  companyName: string;
  clientName: string;
  clientEmail?: string;
  projectName: string;
  docNumber: string;
  docType: 'quote' | 'proforma' | 'invoice';
  issueDate: string;
  dueDate: string;
  subtotal?: number;
  taxRate?: number;
  taxAmount?: number;
  totalAmount?: number;
  totalAmountFormatted?: string;
  currency: Currency;
  itemsSummary?: string;
  dedicatedAccountInfo?: string;
  operatorName?: string;
  validatedBy?: string;
}): { subject: string; body: string; plainTextBody: string; shortAlertMessage: string } {
  const docLabel =
    params.docType === 'invoice'
      ? 'Facture Définitive'
      : params.docType === 'proforma'
      ? 'Facture Proforma'
      : 'Devis Validé';

  const formattedTotal =
    params.totalAmountFormatted || formatCurrency(params.totalAmount || 0, params.currency);

  const subject = `[${params.companyName}] Validation officielle — ${docLabel} N° ${params.docNumber} (${params.projectName})`;

  const formattedLines = (params.itemsSummary || '')
    .split('\n')
    .filter(Boolean)
    .map((line, idx) => {
      if (line.includes('|')) {
        const [desc, qty, price] = line.split('|').map((s) => s.trim());
        return `  ${idx + 1}. ${desc} — Qté : ${qty} × ${formatCurrency(Number(price) || 0, params.currency)}`;
      }
      return `  ${idx + 1}. ${line}`;
    })
    .join('\n');

  const accountSection = params.dedicatedAccountInfo
    ? `\nCOORDONNÉES DE RÈGLEMENT (COMPTE DÉDIÉ AU PROJET) :\n  ${params.dedicatedAccountInfo}\n`
    : '';

  const detailsSection = formattedLines
    ? `\nDÉTAIL DES PRESTATIONS :\n${formattedLines}\n`
    : '';

  const signer = params.validatedBy || params.operatorName || 'Direction Financière';

  const body = `Madame, Monsieur ${params.clientName},

Nous vous informons que votre ${docLabel.toLowerCase()} N° ${params.docNumber} relative au projet « ${params.projectName} » a été officiellement validée par nos services.

RÉCAPITULATIF DU DOCUMENT FINANCIER :
  • Référence : ${params.docNumber} (${docLabel})
  • Projet rattaché : ${params.projectName}
  • Date d'émission : ${params.issueDate}
  • Date d'échéance : ${params.dueDate}
  • MONTANT TOTAL TTC : ${formattedTotal}
${detailsSection}${accountSection}
Notre équipe reste à votre entière disposition pour toute précision complémentaire.

Cordialement,
${signer}
${params.companyName}`;

  const shortAlertMessage = `E-mail automatique envoyé à ${params.clientName} (${params.clientEmail || 'email client'}) pour la validation de ${params.docNumber} (${formattedTotal}) — Projet ${params.projectName}.`;

  return { subject, body, plainTextBody: body, shortAlertMessage };
}

export function buildProjectMilestoneEmail(params: {
  companyName: string;
  clientName: string;
  clientEmail?: string;
  projectName: string;
  milestoneTitle?: string;
  milestoneLabel?: string;
  milestonePct?: number;
  progressPct?: number;
  phaseOrCycleLabel?: string;
  deliverableOrNotes?: string;
  projectManagerName: string;
  completedPhasesSummary?: string;
  nextStepsSummary?: string;
}): { subject: string; body: string; plainTextBody: string; shortAlertMessage: string } {
  const pct = params.milestonePct ?? params.progressPct ?? 0;
  const label = params.milestoneTitle || params.milestoneLabel || `Jalon ${pct}%`;
  const phaseInfo = params.phaseOrCycleLabel ? ` (${params.phaseOrCycleLabel})` : '';

  const subject = `[${params.companyName}] Jalon majeur atteint (${pct}%) — Projet ${params.projectName}`;

  const deliverableBlock = params.deliverableOrNotes
    ? `\nOBSERVATIONS & LIVRABLES VALIDÉS :\n  ${params.deliverableOrNotes}\n`
    : '';

  const phasesBlock = params.completedPhasesSummary
    ? `\nÉTAT D'AVANCEMENT DES PHASES :\n${params.completedPhasesSummary}\n`
    : '';

  const nextBlock = params.nextStepsSummary
    ? `\nPROCHAINES ÉTAPES :\n  ${params.nextStepsSummary}\n`
    : '';

  const body = `Madame, Monsieur ${params.clientName},

Nous avons le plaisir de vous notifier le franchissement d'un jalon majeur sur votre projet « ${params.projectName} ».

DÉTAILS DU JALON ATTEINT :
  • Jalon validé : ${label}${phaseInfo}
  • Taux d'avancement global : ${pct}%
  • Date de validation : ${new Date().toLocaleDateString('fr-FR')}
  • Responsable du projet : ${params.projectManagerName}
${deliverableBlock}${phasesBlock}${nextBlock}
Vous pouvez consulter à tout moment les procès-verbaux et le plan de réalisation mis à jour auprès de notre direction de projet.

Cordialement,
${params.projectManagerName}
${params.companyName}`;

  const shortAlertMessage = `E-mail automatique envoyé à ${params.clientName} (${params.clientEmail || 'email client'}) — Jalon atteint : ${label} (${pct}%) sur le projet ${params.projectName}.`;

  return { subject, body, plainTextBody: body, shortAlertMessage };
}

export function buildProjectBudget85AlertEmail(params: {
  companyName: string;
  projectName: string;
  clientName: string;
  projectManagerName: string;
  projectManagerEmail: string;
  budgetAllocated: number;
  actualExpenses: number;
  consumptionPct: number;
  currency: Currency;
  operatorName?: string;
}): { subject: string; body: string; plainTextBody: string; shortAlertMessage: string } {
  const pct = Math.round(params.consumptionPct * 10) / 10;
  const remainingBudget = params.budgetAllocated - params.actualExpenses;
  const isOverrun = pct >= 100;
  const severityTag = isOverrun ? 'DÉPASSEMENT CRITIQUE (>= 100%)' : 'ALERTE PROACTIVE (> 85%)';

  const formattedBudget = formatCurrency(params.budgetAllocated, params.currency);
  const formattedActual = formatCurrency(params.actualExpenses, params.currency);
  const formattedRemaining = formatCurrency(remainingBudget, params.currency);

  const subject = `[${params.companyName}] ${severityTag} — Budget projet « ${params.projectName} » à ${pct}%`;

  const actionBlock = isOverrun
    ? `MESURES IMMÉDIATES RECOMMANDÉES :
  1. Geler les engagements non critiques et sorties de stock sur le projet.
  2. Réviser les postes budgétaires en dépassement et préparer un avenant client si justifié.
  3. Soumettre un plan de redressement à la Direction Financière sous 48 heures.`
    : `ACTIONS PROACTIVES RECOMMANDÉES :
  1. Auditer les engagements de commandes et sorties de stock prévus sur les prochains postes.
  2. Vérifier la marge restante par rapport à l'avancement opérationnel du projet.
  3. Anticiper un éventuel réajustement budgétaire avant d'atteindre 100% de consommation.`;

  const signer = params.operatorName || 'Direction Financière & Contrôle de Gestion';

  const body = `Bonjour ${params.projectManagerName},

Le système de contrôle budgétaire proactif de ${params.companyName} a détecté que les dépenses réelles imputées sur le projet « ${params.projectName} » ont franchi le seuil d'alerte de 85% du budget alloué.

SYNTHÈSE BUDGÉTAIRE DU PROJET :
  • Projet concerné : ${params.projectName}
  • Client : ${params.clientName}
  • Chef de projet destinataire : ${params.projectManagerName} (${params.projectManagerEmail})
  • Budget alloué : ${formattedBudget}
  • Dépenses réelles cumulées : ${formattedActual}
  • Taux de consommation : ${pct}%
  • Solde budgétaire disponible : ${formattedRemaining}
  • Date du relevé : ${new Date().toLocaleString('fr-FR')}

${actionBlock}

Connectez-vous au tableau de bord de pilotage pour consulter l'historique détaillé des coûts réels et des rubriques de ce projet.

Cordialement,
${signer}
${params.companyName}`;

  const shortAlertMessage = `Alerte budgétaire proactive (${pct}%) envoyée par e-mail à ${params.projectManagerName} (${params.projectManagerEmail}) pour le projet « ${params.projectName} » (${formattedActual} / ${formattedBudget}).`;

  return { subject, body, plainTextBody: body, shortAlertMessage };
}

export function buildStockRuptureUnder7DaysEmail(params: {
  companyName: string;
  recipientName: string;
  recipientEmail: string;
  productName: string;
  productSku: string;
  unit: string;
  currentStock: number;
  minStockAlert: number;
  dailyBurnRate: number;
  daysUntilRupture: number;
  estimatedRuptureDate: string;
  suggestedReorderQty: number;
  estimatedOrderCostHT: number;
  currency: Currency;
  operatorName?: string;
}): { subject: string; body: string; plainTextBody: string; shortAlertMessage: string } {
  const isImmediate = params.daysUntilRupture <= 0 || params.currentStock <= 0;
  const urgencyPrefix = isImmediate
    ? 'RUPTURE DE STOCK IMMÉDIATE (0 j)'
    : `ALERTE RUPTURE < 7 JOURS (${params.daysUntilRupture} j restant${params.daysUntilRupture > 1 ? 's' : ''})`;
  const formattedCost = formatCurrency(params.estimatedOrderCostHT, params.currency);
  const subject = `[${params.companyName}] ${urgencyPrefix} — ${params.productName} (${params.productSku})`;
  const signer = params.operatorName || 'Système de Pilotage Stocks & Approvisionnement';

  const body = `Bonjour ${params.recipientName},

L'analyse prédictive des stocks de ${params.companyName} a détecté qu'un article atteindra la rupture de stock dans moins de 7 jours selon le rythme de consommation actuel (burn rate).

FICHE D'ALERTE STOCK :
  • Article concerné : ${params.productName}
  • Référence SKU : ${params.productSku}
  • Stock actuel disponible : ${params.currentStock} ${params.unit} (Seuil d'alerte : ${params.minStockAlert} ${params.unit})
  • Burn rate mesuré : ${params.dailyBurnRate.toFixed(2)} ${params.unit} / jour
  • Autonomie restante estimée : ${params.daysUntilRupture} jour(s)
  • Date de rupture projetée : ${params.estimatedRuptureDate}
  • Quantité de réapprovisionnement recommandée : +${params.suggestedReorderQty} ${params.unit}
  • Budget estimé HT : ${formattedCost}
  • Horodatage de détection : ${new Date().toLocaleString('fr-FR')}

ACTIONS RECOMMANDÉES :
  1. Valider immédiatement un bon de commande fournisseur pour +${params.suggestedReorderQty} ${params.unit}.
  2. Vérifier les chantiers prioritaires consommant cet article afin d'éviter un arrêt opérationnel.
  3. Confirmer le délai de livraison fournisseur depuis le module Magasin & Achats.

Cordialement,
${signer}
${params.companyName}`;

  const shortAlertMessage = `Alerte e-mail rupture stock (< 7j) envoyée à ${params.recipientEmail} pour « ${params.productName} » (${params.daysUntilRupture} j d'autonomie · burn rate ${params.dailyBurnRate.toFixed(2)} ${params.unit}/j).`;

  return { subject, body, plainTextBody: body, shortAlertMessage };
}

export function openClientEmailInMailApp(
  record: ClientEmailAlertRecord,
  ccEmail?: string
): void {
  const recipient = record.recipientEmail || '';
  const effectiveCc = ccEmail || record.ccEmail;
  const ccParam = effectiveCc?.trim() ? `&cc=${encodeURIComponent(effectiveCc.trim())}` : '';
  const textBody = record.bodyText || record.plainTextBody || '';
  const mailtoUrl = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(
    record.subject
  )}&body=${encodeURIComponent(textBody)}${ccParam}`;
  window.location.href = mailtoUrl;
}

export function detectCrossedMilestoneThreshold(
  previousProgress: number,
  newProgress: number,
  thresholds: number[] = [25, 50, 75, 100]
): number | null {
  if (newProgress <= previousProgress) return null;
  const sorted = [...thresholds].sort((a, b) => b - a);
  for (const t of sorted) {
    if (previousProgress < t && newProgress >= t) {
      return t;
    }
  }
  return null;
}
