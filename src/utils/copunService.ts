/**
 * Service de gestion des Consultants Opérations, Super Consultants Opérations,
 * Codes Opération Uniques (COPUN), attribution stricte des entreprises (0% commission sans COPUN),
 * promotion sur conditions préétablies, affectation d'équipes par le MOAS,
 * commissions directes & micro-commissions d'équipe (taux définis par L'AdGenSys),
 * verrouillage anti-double paiement et supervision hiérarchique MOAS -> Super Consultants -> Consultants.
 */

export interface SuperConsultantPromotionCriteria {
  minAttributedEnterprises: number;
  minPaidSubscriptionsCount: number;
  minSubscriptionVolumeFCFA: number;
  minSeniorityDays: number;
  requireActiveAccount: boolean;
}

export interface ConsultantPromotionCheckItem {
  id: string;
  label: string;
  currentValue: number | boolean;
  requiredValue: number | boolean;
  unit?: string;
  met: boolean;
}

export interface ConsultantPromotionEligibility {
  eligible: boolean;
  alreadySuperConsultant: boolean;
  progressPercent: number;
  metCount: number;
  totalCount: number;
  checks: ConsultantPromotionCheckItem[];
}

export interface ConsultantCommissionRateHistoryEntry {
  id: string;
  previousRatePercent: number;
  newRatePercent: number;
  previousSuperRatePercent?: number;
  newSuperRatePercent?: number;
  previousMicroRatePercent?: number;
  newMicroRatePercent?: number;
  changedAt: string;
  changedByName: string;
  changedByEmail: string;
  note?: string;
}

export interface ConsultantCommissionConfig {
  commissionRatePercent: number;
  superConsultantCommissionRatePercent: number;
  superConsultantMicroCommissionRatePercent: number;
  promotionCriteria: SuperConsultantPromotionCriteria;
  updatedAt: string;
  updatedByName: string;
  updatedByEmail: string;
  history: ConsultantCommissionRateHistoryEntry[];
}

export interface EnterpriseCopunAttributionRecord {
  tenantId: string;
  companyName: string;
  enterpriseIsu?: string;
  copunCode: string;
  consultantId: string;
  consultantName: string;
  superAdminAccountId?: string;
  superAdminEmail?: string;
  superAdminName?: string;
  attributedAt: string;
  inheritedFromSuperAdmin?: boolean;
}

export type CommissionPayoutType =
  | 'direct_consultant'
  | 'direct_super_consultant'
  | 'team_micro_commission';

export interface ConsultantSubscriptionPayoutRecord {
  id: string;
  copunCode: string;
  consultantId: string;
  consultantName: string;
  beneficiaryRole?: 'consultant_operation' | 'super_consultant_operation';
  commissionType?: CommissionPayoutType;
  sourceConsultantId?: string;
  sourceConsultantName?: string;
  sourceCopunCode?: string;
  tenantId: string;
  companyName: string;
  enterpriseIsu?: string;
  superAdminName?: string;
  superAdminEmail?: string;
  subscriptionId: string;
  subscriptionNumber?: string;
  planId: string;
  planName: string;
  billingCycle: 'monthly' | 'quarterly' | 'annual';
  subscriptionAmountFCFA: number;
  currency: string;
  subscribedAt: string;
  validFrom: string;
  validUntil: string;
  commissionRatePercent: number;
  payoutAmountFCFA: number;
  payoutStatus: 'pending' | 'paid';
  paidAt?: string;
  paidByRole?: 'moas' | 'adgensys';
  paidByAccountId?: string;
  paidByName?: string;
  paidByEmail?: string;
  paymentMethod?: string;
  paymentReference?: string;
  paymentNote?: string;
  payoutLockHash?: string;
  sourceEvent?: string;
}

export interface ConsultantConnectionLogEntry {
  id: string;
  tenantId: string;
  companyName: string;
  enterpriseIsu?: string;
  connectedAt: string;
  lastActivityAt?: string;
  location: string;
  terminalType: string;
  browserName?: string;
  osName?: string;
  ipAddress: string;
  networkInfo: string;
  connectionStatus?: string;
  sourceConsultantId?: string;
  sourceConsultantName?: string;
  userCoordinates: {
    userId: string;
    fullName: string;
    role: string;
    functionTitle: string;
    email: string;
    phone: string;
    matricule?: string;
    department?: string;
  };
}

export interface SupervisionActivityLogEntry {
  id: string;
  timestamp: string;
  supervisorLevel: 'moas' | 'adgensys' | 'super_consultant_operation';
  supervisorId: string;
  supervisorName: string;
  supervisorEmail?: string;
  targetRole: 'consultant_operation' | 'super_consultant_operation';
  targetId: string;
  targetName: string;
  targetCopunCode?: string;
  actionType:
    | 'team_assignment'
    | 'team_unassignment'
    | 'promotion_super_consultant'
    | 'supervision_note'
    | 'activity_audit'
    | 'objective_review';
  title: string;
  details: string;
}

export interface ConsultantAttributedEnterpriseView {
  tenantId: string;
  companyName: string;
  enterpriseIsu: string;
  countryName?: string;
  city?: string;
  providerEntityType?: string;
  legalForm?: string;
  email?: string;
  phone?: string;
  superAdminName: string;
  superAdminEmail: string;
  attributedAt: string;
  inheritedFromSuperAdmin: boolean;
  copunCode: string;
  subscriptionStatus: string;
  activePlanName?: string;
  activeBillingCycle?: string;
  activeValidUntil?: string;
  subscriptionsCount: number;
  totalSubscriptionVolumeFCFA: number;
  totalConsultantPayoutFCFA: number;
  paidConsultantPayoutFCFA: number;
  pendingConsultantPayoutFCFA: number;
  connectionsCount: number;
  lastConnectionAt?: string;
}

export interface UnattributedEnterpriseView {
  tenantId: string;
  companyName: string;
  enterpriseIsu: string;
  countryName?: string;
  superAdminName: string;
  superAdminEmail: string;
  createdAt: string;
  subscriptionStatus: string;
  activePlanName?: string;
  subscriptionsCount: number;
  totalSubscriptionVolumeFCFA: number;
  commissionPolicyNote: string;
}

export interface SuperConsultantTeamSupervisionSummary {
  members: ConsultantPortfolioSummary[];
  microCommissionPayouts: ConsultantSubscriptionPayoutRecord[];
  teamConnections: ConsultantConnectionLogEntry[];
  supervisionActivities: SupervisionActivityLogEntry[];
  metrics: {
    membersCount: number;
    teamEnterprisesCount: number;
    teamSubscriptionsCount: number;
    teamSubscriptionVolumeFCFA: number;
    totalMicroCommissionFCFA: number;
    paidMicroCommissionFCFA: number;
    pendingMicroCommissionFCFA: number;
    paidMicroCount: number;
    pendingMicroCount: number;
    teamConnectionsCount: number;
  };
}

export interface ConsultantPortfolioSummary {
  consultant: {
    id: string;
    fullName: string;
    email: string;
    phoneNumber: string;
    copunCode: string;
    role: 'consultant_operation' | 'super_consultant_operation';
    accountStatus: 'active' | 'blocked';
    createdAt: string;
    createdByRole?: string;
    supervisorSuperConsultantId?: string;
    supervisorSuperConsultantName?: string;
    supervisorSuperConsultantCopun?: string;
    assignedToTeamAt?: string;
    assignedToTeamByRole?: string;
    assignedToTeamByName?: string;
    promotedToSuperConsultantAt?: string;
    promotedByRole?: string;
    promotedByName?: string;
  };
  commissionConfig: ConsultantCommissionConfig;
  promotionEligibility: ConsultantPromotionEligibility;
  enterprises: ConsultantAttributedEnterpriseView[];
  payouts: ConsultantSubscriptionPayoutRecord[];
  connections: ConsultantConnectionLogEntry[];
  supervisionNotesReceived?: SupervisionActivityLogEntry[];
  teamSupervision?: SuperConsultantTeamSupervisionSummary;
  metrics: {
    enterprisesCount: number;
    subscriptionsCount: number;
    totalSubscriptionVolumeFCFA: number;
    totalCommissionFCFA: number;
    paidCommissionFCFA: number;
    pendingCommissionFCFA: number;
    paidCount: number;
    pendingCount: number;
    connectionsCount: number;
    totalMicroCommissionFCFA?: number;
    paidMicroCommissionFCFA?: number;
    pendingMicroCommissionFCFA?: number;
    combinedTotalPayFCFA?: number;
    combinedPaidPayFCFA?: number;
    combinedPendingPayFCFA?: number;
  };
}

export type SubscriptionGroupingPeriod = 'day' | 'month' | 'year';

export interface GroupedSubscriptionPeriodBucket {
  key: string;
  label: string;
  sortKey: string;
  subscriptionsCount: number;
  totalSubscriptionAmountFCFA: number;
  totalPayoutAmountFCFA: number;
  paidPayoutAmountFCFA: number;
  pendingPayoutAmountFCFA: number;
  items: ConsultantSubscriptionPayoutRecord[];
}

export const DEFAULT_PROMOTION_CRITERIA: SuperConsultantPromotionCriteria = {
  minAttributedEnterprises: 3,
  minPaidSubscriptionsCount: 3,
  minSubscriptionVolumeFCFA: 150000,
  minSeniorityDays: 0,
  requireActiveAccount: true,
};

const COPUN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Normalise un code COPUN saisi par l'utilisateur.
 */
export function normalizeCopunCode(raw: string | null | undefined): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

/**
 * Génère un Code Opération Unique (COPUN) au format COPUN-XXXX-XXXX,
 * garanti unique vis-à-vis de la liste des codes existants.
 */
export function generateUniqueCopunCode(existingCodes?: Iterable<string>): string {
  const used = new Set<string>();
  if (existingCodes) {
    for (const c of existingCodes) {
      if (c) used.add(normalizeCopunCode(c));
    }
  }

  const pickChars = (count: number): string => {
    const out: string[] = [];
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(count);
      crypto.getRandomValues(bytes);
      for (let i = 0; i < count; i++) {
        out.push(COPUN_ALPHABET[bytes[i] % COPUN_ALPHABET.length]);
      }
    } else {
      for (let i = 0; i < count; i++) {
        out.push(COPUN_ALPHABET[Math.floor(Math.random() * COPUN_ALPHABET.length)]);
      }
    }
    return out.join('');
  };

  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = `COPUN-${pickChars(4)}-${pickChars(4)}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }

  const fallbackTail = Date.now().toString(36).toUpperCase().slice(-4).padStart(4, 'X');
  return `COPUN-${pickChars(4)}-${fallbackTail}`;
}

export function formatCopunMoney(amount: number, currency = 'FCFA'): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  const formatted = new Intl.NumberFormat('fr-FR').format(num);
  return `${formatted} ${currency === 'XOF' ? 'FCFA' : currency}`;
}

export function formatCopunDateFr(iso?: string, withTime = false): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (withTime) {
    return d.toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return d.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatBillingCycleFr(cycle?: string): string {
  if (cycle === 'annual') return 'Annuel (12 mois)';
  if (cycle === 'quarterly') return 'Trimestriel (3 mois)';
  return 'Mensuel (1 mois)';
}

export function formatCommissionTypeFr(type?: CommissionPayoutType): string {
  if (type === 'team_micro_commission') return 'Micro-commission équipe';
  if (type === 'direct_super_consultant') return 'Commission Super Consultant';
  return 'Commission Consultant';
}

/**
 * Classe l'historique des souscriptions d'abonnements par Jours, Mois ou Années.
 */
export function groupPayoutsByPeriod(
  payouts: ConsultantSubscriptionPayoutRecord[],
  mode: SubscriptionGroupingPeriod
): GroupedSubscriptionPeriodBucket[] {
  const bucketMap = new Map<string, GroupedSubscriptionPeriodBucket>();

  const monthFormatter = new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    year: 'numeric',
  });
  const dayFormatter = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const sorted = [...payouts].sort(
    (a, b) => new Date(b.subscribedAt).getTime() - new Date(a.subscribedAt).getTime()
  );

  for (const item of sorted) {
    const dt = new Date(item.subscribedAt);
    const validDate = Number.isNaN(dt.getTime()) ? new Date() : dt;
    const yyyy = validDate.getFullYear();
    const mm = String(validDate.getMonth() + 1).padStart(2, '0');
    const dd = String(validDate.getDate()).padStart(2, '0');

    let key = '';
    let label = '';
    if (mode === 'day') {
      key = `${yyyy}-${mm}-${dd}`;
      const rawLabel = dayFormatter.format(validDate);
      label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    } else if (mode === 'month') {
      key = `${yyyy}-${mm}`;
      const rawLabel = monthFormatter.format(validDate);
      label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    } else {
      key = `${yyyy}`;
      label = `Année ${yyyy}`;
    }

    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = {
        key,
        label,
        sortKey: key,
        subscriptionsCount: 0,
        totalSubscriptionAmountFCFA: 0,
        totalPayoutAmountFCFA: 0,
        paidPayoutAmountFCFA: 0,
        pendingPayoutAmountFCFA: 0,
        items: [],
      };
      bucketMap.set(key, bucket);
    }

    bucket.subscriptionsCount += 1;
    bucket.totalSubscriptionAmountFCFA += Number(item.subscriptionAmountFCFA) || 0;
    bucket.totalPayoutAmountFCFA += Number(item.payoutAmountFCFA) || 0;
    if (item.payoutStatus === 'paid') {
      bucket.paidPayoutAmountFCFA += Number(item.payoutAmountFCFA) || 0;
    } else {
      bucket.pendingPayoutAmountFCFA += Number(item.payoutAmountFCFA) || 0;
    }
    bucket.items.push(item);
  }

  return Array.from(bucketMap.values()).sort((a, b) => b.sortKey.localeCompare(a.sortKey));
}

export async function validateCopunOnServer(copunCode: string): Promise<{
  ok: boolean;
  valid: boolean;
  copunCode?: string;
  consultantId?: string;
  consultantName?: string;
  consultantRole?: 'consultant_operation' | 'super_consultant_operation';
  message?: string;
}> {
  const clean = normalizeCopunCode(copunCode);
  if (!clean) {
    return { ok: true, valid: false, message: 'Code COPUN vide.' };
  }
  try {
    const res = await fetch(`/api/saas/copun/validate?copunCode=${encodeURIComponent(clean)}`);
    const data = await res.json();
    return data;
  } catch {
    return {
      ok: false,
      valid: false,
      message: 'Serveur temporairement indisponible pour la vérification du COPUN.',
    };
  }
}

export async function attributeEnterpriseToCopunOnServer(payload: {
  copunCode: string;
  tenantId: string;
  companyName: string;
  enterpriseIsu?: string;
  superAdminAccountId?: string;
  superAdminEmail?: string;
  superAdminName?: string;
  inheritedFromSuperAdmin?: boolean;
}): Promise<{
  ok: boolean;
  attribution?: EnterpriseCopunAttributionRecord;
  message?: string;
}> {
  try {
    const res = await fetch('/api/saas/copun/attribute-enterprise', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false, message: 'Impossible de synchroniser l’attribution COPUN.' };
  }
}

export async function fetchConsultantMyPortfolio(params: {
  consultantId: string;
  email?: string;
  copunCode?: string;
}): Promise<{
  ok: boolean;
  portfolio?: ConsultantPortfolioSummary;
  message?: string;
}> {
  const qs = new URLSearchParams();
  if (params.consultantId) qs.set('consultantId', params.consultantId);
  if (params.email) qs.set('email', params.email);
  if (params.copunCode) qs.set('copunCode', params.copunCode);
  const res = await fetch(`/api/saas/copun/my-portfolio?${qs.toString()}`);
  return await res.json();
}

export interface GovernanceCopunGlobalMetrics {
  totalConsultants: number;
  totalSuperConsultants: number;
  totalStandardConsultants: number;
  totalAttributedEnterprises: number;
  totalUnattributedEnterprises: number;
  totalSubscriptionsCount: number;
  totalSubscriptionVolumeFCFA: number;
  totalCommissionsFCFA: number;
  totalPaidCommissionsFCFA: number;
  totalPendingCommissionsFCFA: number;
  totalMicroCommissionsFCFA: number;
  totalPaidMicroCommissionsFCFA: number;
  totalPendingMicroCommissionsFCFA: number;
}

export async function fetchGovernanceCopunOverview(params: {
  actorRole: string;
  actorAccountId: string;
  actorEmail: string;
}): Promise<{
  ok: boolean;
  commissionConfig?: ConsultantCommissionConfig;
  consultants?: ConsultantPortfolioSummary[];
  unattributedEnterprises?: UnattributedEnterpriseView[];
  supervisionLogs?: SupervisionActivityLogEntry[];
  globalMetrics?: GovernanceCopunGlobalMetrics;
  message?: string;
}> {
  const qs = new URLSearchParams({
    actorRole: params.actorRole,
    actorAccountId: params.actorAccountId,
    actorEmail: params.actorEmail,
  });
  const res = await fetch(`/api/saas/copun/overview?${qs.toString()}`);
  return await res.json();
}

export async function updateAdGenSysCommissionRate(payload: {
  commissionRatePercent: number;
  superConsultantCommissionRatePercent?: number;
  superConsultantMicroCommissionRatePercent?: number;
  promotionCriteria?: Partial<SuperConsultantPromotionCriteria>;
  actorRole: string;
  actorAccountId: string;
  actorName: string;
  actorEmail: string;
  note?: string;
}): Promise<{
  ok: boolean;
  commissionConfig?: ConsultantCommissionConfig;
  message?: string;
}> {
  const res = await fetch('/api/saas/copun/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await res.json();
}

export async function promoteConsultantToSuperOnServer(
  consultantId: string,
  payload: {
    actorRole: string;
    actorAccountId: string;
    actorName: string;
    actorEmail: string;
    note?: string;
  }
): Promise<{
  ok: boolean;
  consultant?: ConsultantPortfolioSummary['consultant'];
  eligibility?: ConsultantPromotionEligibility;
  message?: string;
}> {
  const res = await fetch(
    `/api/saas/copun/consultants/${encodeURIComponent(consultantId)}/promote`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  return await res.json();
}

export async function assignConsultantToSuperTeamOnServer(payload: {
  consultantId: string;
  superConsultantId: string | null;
  actorRole: string;
  actorAccountId: string;
  actorName: string;
  actorEmail: string;
  note?: string;
}): Promise<{
  ok: boolean;
  message?: string;
}> {
  const res = await fetch('/api/saas/copun/teams/assign', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await res.json();
}

export async function recordSupervisionActivityOnServer(payload: {
  actorRole: string;
  actorAccountId: string;
  actorName: string;
  actorEmail: string;
  targetId: string;
  actionType: 'supervision_note' | 'activity_audit' | 'objective_review';
  title: string;
  details: string;
}): Promise<{
  ok: boolean;
  entry?: SupervisionActivityLogEntry;
  message?: string;
}> {
  const res = await fetch('/api/saas/copun/supervision/activity', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await res.json();
}

export async function executeConsultantPayoutOnServer(
  payoutId: string,
  payload: {
    actorRole: string;
    actorAccountId: string;
    actorName: string;
    actorEmail: string;
    paymentMethod: string;
    paymentReference: string;
    paymentNote?: string;
  }
): Promise<{
  ok: boolean;
  alreadyPaid?: boolean;
  payout?: ConsultantSubscriptionPayoutRecord;
  message?: string;
}> {
  const res = await fetch(`/api/saas/copun/payouts/${encodeURIComponent(payoutId)}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return await res.json();
}

export async function syncSubscriptionPayoutOnServer(payload: {
  tenantId: string;
  companyName: string;
  enterpriseIsu?: string;
  subscriptionId: string;
  subscriptionNumber?: string;
  planId: string;
  planName: string;
  billingCycle: string;
  amountFCFA: number;
  currency?: string;
  subscribedAt?: string;
  validFrom?: string;
  validUntil?: string;
  sourceEvent?: string;
}): Promise<{
  ok: boolean;
  payout?: ConsultantSubscriptionPayoutRecord | null;
  microPayout?: ConsultantSubscriptionPayoutRecord | null;
}> {
  try {
    const res = await fetch('/api/saas/copun/payouts/sync-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch {
    return { ok: false };
  }
}
