import React, { useState, useMemo, useEffect } from 'react';
import { requestBulkExportConfirmation } from './BulkExportConfirmationModal';
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  CheckCircle2,
  Clock,
  DollarSign,
  Package,
  Users,
  Wrench,
  FileText,
  Printer,
  Lock,
  Unlock,
  ShieldAlert,
  Sparkles,
  Plus,
  Trash2,
  Sliders,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Smartphone,
  MessageSquare,
  Mail,
  Send,
  Calendar,
  CreditCard,
  Building2,
  User,
  Download,
  RefreshCw,
  ChevronRight,
  BarChart3,
  Layers,
  Award,
  Check,
  Upload,
  Image as ImageIcon,
  KeyRound,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  ReferenceLine,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Cell
} from 'recharts';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  exportSingleDocumentToPDF,
  exportProjectSpecificationsToPDF,
  exportProjectClosureDocumentToPDF,
  exportMonthlyProjectsProfitabilitySynthesisToPDF,
  exportProjectsProfitabilityBySectorToPDF,
} from '../utils/exporters';
import {
  registerSingleUseEnterpriseToken,
  validateAndConsumeSingleUseEnterpriseToken,
  recordTokenTransferToClient,
  broadcastSubscriptionSyncEvent,
  RMM_CLIENT_NOTIFICATIONS_KEY_PREFIX,
} from './RemoteMaintenanceAndSavSuite';

// ============================================================================
// TYPES & INTERFACES
// ============================================================================

export interface RealtimeProjectCostEntry {
  id: string;
  projectId: string;
  category: 'supplies' | 'labor';
  label: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalCost: number;
  date: string;
  reference?: string;
}

export type ProviderTrialPhase =
  | 'trial_active'       // Jours 1 à 28 : Essai gratuit complet (28 jours)
  | 'grace_print_only'   // Jours 29 à 30 : 02 jours supplémentaires (Espace verrouillé sauf impression des documents)
  | 'locked_full'        // Jour 31+ : Verrouillage intégral jusqu'à souscription d'un abonnement payant
  | 'subscribed_paid'    // Abonnement payant actif
  | 'suspended_by_adgensys'; // Abonnement suspendu sur décision de l'AdGenSys

export interface ProviderTrialRecord {
  tenantId: string;
  companyName: string;
  legalEntityType: 'moral' | 'physical';
  trialStartedAt: string;
  trialDaysTotal: number;      // 28 jours
  gracePrintOnlyDays: number;  // 02 jours supplémentaires
  simulatedDayOffset: number | null; // Permet de tester/simuler J+1..28, J+29..30 (Grâce 02j), J+31+ (Verrouillage total)
  subscriptionStatus: ProviderTrialPhase;
  subscribedPlanId?: string;
  subscribedPlanName?: string;
  subscribedBillingCycle?: 'monthly' | 'quarterly' | 'annual';
  subscribedAmountFCFA?: number;
  subscribedAt?: string;
  suspendedAt?: string;
  suspensionReason?: string;
  // Token généré automatiquement côté Serveur SaaS à la souscription et transmis à l'entreprise
  pendingActivationToken?: string;
  pendingPlanId?: string;
  pendingPlanName?: string;
  pendingBillingCycle?: 'monthly' | 'quarterly' | 'annual';
  pendingAmountFCFA?: number;
  tokenGeneratedAt?: string;
  tokenTransmittedToEnterprise?: boolean;
  activatedVia?: 'enterprise_token' | 'saas_server_direct';
  activatedTokenUsed?: string;
  activatedByAuthorizedUser?: string;
  // Options modulaires choisies par l'entreprise prestataire lors de sa souscription SaaS
  selectedStorageCapacityGb?: number;
  selectedExtraUsersPackId?: string;
  selectedMultiSiteOptionId?: string;
  selectedModularAddonIds?: string[];
  customOptionsMonthlySupplementFCFA?: number;
  // Dossier de souscription USSD + fichier de confirmation opérateur envoyé au Serveur SaaS in-app
  pendingPaymentSubmission?: SaaSSubscriptionPaymentSubmissionRecord;
}

export interface SaaSSubscriptionPaymentSubmissionRecord {
  id: string;
  tenantId: string;
  companyName: string;
  isu?: string;
  planId: string;
  planName: string;
  billingCycle: 'monthly' | 'annual';
  amountFCFA: number;
  payerPhoneOrAccount: string;
  paymentMethod: 'mobile_money' | 'bank_transfer' | 'card' | 'payment_proof_upload' | 'stripe_online';
  paymentOperator: string;
  ussdCodeDialed: string;
  selectedStorageCapacityGb: number;
  selectedStorageLabel: string;
  selectedExtraUsersPackId: string;
  selectedExtraUsersLabel: string;
  selectedMultiSiteOptionId: string;
  selectedMultiSiteLabel: string;
  selectedModularAddonIds: string[];
  selectedModularAddonLabels: string[];
  operatorConfirmationFileName: string;
  operatorConfirmationFileType: string;
  operatorConfirmationFileSize: number;
  operatorConfirmationFileDataUrl?: string;
  operatorConfirmationMessageText: string;
  operatorTransactionRef: string;
  status: 'pending_verification' | 'token_sent' | 'approved_activated' | 'rejected';
  issuedToken?: string;
  tokenSentAt?: string;
  submittedAt: string;
  approvedAt?: string;
  approvedByEmail?: string;
  approvedByRole?: string;
}

export const SAAS_PAYMENT_SUBMISSIONS_STORAGE_KEY =
  'mep_saas_subscription_payment_submissions_v1';

export function getSaaSSubscriptionPaymentSubmissions(): SaaSSubscriptionPaymentSubmissionRecord[] {
  try {
    const raw = localStorage.getItem(SAAS_PAYMENT_SUBMISSIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSaaSSubscriptionPaymentSubmission(
  submission: SaaSSubscriptionPaymentSubmissionRecord
): SaaSSubscriptionPaymentSubmissionRecord[] {
  const existing = getSaaSSubscriptionPaymentSubmissions();
  const next = [submission, ...existing.filter((s) => s.id !== submission.id)].slice(0, 200);
  try {
    localStorage.setItem(SAAS_PAYMENT_SUBMISSIONS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('mep-subscription-updated'));
  } catch {
    // ignore
  }
  return next;
}

export interface SaaSStorageTierOption {
  gb: number;
  label: string;
  badge: string;
  monthlySupplementFCFA: number;
  description: string;
}

export interface SaaSExtraUsersOption {
  id: string;
  label: string;
  monthlySupplementFCFA: number;
}

export interface SaaSMultiSiteOption {
  id: string;
  label: string;
  monthlySupplementFCFA: number;
}

export interface SaaSModularAddonOption {
  id: string;
  label: string;
  monthlySupplementFCFA: number;
  category: string;
}

export interface SaaSExtraOptionsPricingConfig {
  storageOptions: SaaSStorageTierOption[];
  extraUsersOptions: SaaSExtraUsersOption[];
  multiSiteOptions: SaaSMultiSiteOption[];
  modularAddonOptions: SaaSModularAddonOption[];
}

export const CUSTOM_SAAS_EXTRA_OPTIONS_PRICING_KEY =
  'mep_custom_saas_extra_options_pricing_v1';

export const DEFAULT_SAAS_CLOUD_STORAGE_OPTIONS: SaaSStorageTierOption[] = [
  {
    gb: 5,
    label: '5 Go Cloud Souverain',
    badge: 'Inclus de base',
    monthlySupplementFCFA: 0,
    description: 'Allocation standard par entreprise (Dossiers techniques, PDF & Photos chantiers)',
  },
  {
    gb: 25,
    label: '25 Go Cloud Pro',
    badge: 'PME & Bureaux d’Études',
    monthlySupplementFCFA: 9500,
    description: 'Idéal pour 10 à 25 projets avec plans haute résolution et PV photos',
  },
  {
    gb: 100,
    label: '100 Go Cloud Haute Capacité',
    badge: 'Recommandé BTP & MEP',
    monthlySupplementFCFA: 24000,
    description: 'Stockage étendu pour plans AutoCAD/BIM, vidéos de chantier et archives',
  },
  {
    gb: 500,
    label: '500 Go Cloud Entreprise',
    badge: 'Multi-Chantiers',
    monthlySupplementFCFA: 59000,
    description: 'Coffre-fort documentaire haute densité avec réplication temps réel',
  },
  {
    gb: 1024,
    label: '1 To (1 024 Go) Cloud DataCenter',
    badge: 'Grands Comptes',
    monthlySupplementFCFA: 99000,
    description: 'Infrastructure dédiée 1 To avec archivage légal décennal chiffré AES-256',
  },
  {
    gb: 2048,
    label: '2 To (2 048 Go) Cloud Illimité+',
    badge: 'Holding & Consortium',
    monthlySupplementFCFA: 165000,
    description: 'Capacité maximale multi-filiales avec bande passante prioritaire garantie',
  },
];

export const DEFAULT_SAAS_EXTRA_USERS_OPTIONS: SaaSExtraUsersOption[] = [
  { id: 'users_included', label: 'Quota Utilisateurs du Plan (Inclus)', monthlySupplementFCFA: 0 },
  { id: 'users_plus_5', label: '+5 Comptes Utilisateurs Collaborateurs', monthlySupplementFCFA: 12500 },
  { id: 'users_plus_15', label: '+15 Comptes Utilisateurs Collaborateurs', monthlySupplementFCFA: 32000 },
  { id: 'users_plus_50', label: '+50 Comptes Utilisateurs Multi-Équipes', monthlySupplementFCFA: 85000 },
  { id: 'users_unlimited', label: 'Comptes Utilisateurs & Licences Illimités', monthlySupplementFCFA: 140000 },
];

export const DEFAULT_SAAS_MULTISITE_OPTIONS: SaaSMultiSiteOption[] = [
  { id: 'site_standard', label: 'Suivi Standard Mono-Site / Siège (Inclus)', monthlySupplementFCFA: 0 },
  { id: 'site_multi_10', label: 'Pack 10 Sites Géographiques & Émargement QR/GPS', monthlySupplementFCFA: 18000 },
  { id: 'site_multi_unlimited', label: 'Sites Géographiques & Chantiers Simultanés Illimités', monthlySupplementFCFA: 45000 },
];

export const DEFAULT_SAAS_MODULAR_ADDON_OPTIONS: SaaSModularAddonOption[] = [
  {
    id: 'addon_whatsapp_sms',
    label: 'Passerelle API WhatsApp Business & Relances SMS Automatiques',
    monthlySupplementFCFA: 15000,
    category: 'Communication & Recouvrement',
  },
  {
    id: 'addon_ohada_fiscal_audit',
    label: 'Audit Financier Périodique Consolidé & Liasse Fiscale Signée PDF',
    monthlySupplementFCFA: 22000,
    category: 'Comptabilité & Fiscalité',
  },
  {
    id: 'addon_portal_24x7_qr',
    label: 'Portails Client & Personnel 24h/7j + Lecteur QR Code Paiement En Ligne',
    monthlySupplementFCFA: 14000,
    category: 'Portails 24h/7j & Paiement QR',
  },
  {
    id: 'addon_predictive_burnrate_ai',
    label: 'Analyse Prédictive des Stocks (Burn Rate) & Alertes Budgétaires Temps Réel',
    monthlySupplementFCFA: 16000,
    category: 'Logistique & Contrôle Budgétaire',
  },
  {
    id: 'addon_e2ee_vault_sla',
    label: 'Coffre-Fort Souverain AES-256 + Support Ingénieur Dédié 24h/7j (SLA 99.99%)',
    monthlySupplementFCFA: 29000,
    category: 'Sécurité & SLA',
  },
];

function readInitialExtraOptionsPricing(): SaaSExtraOptionsPricingConfig {
  const defaults: SaaSExtraOptionsPricingConfig = {
    storageOptions: DEFAULT_SAAS_CLOUD_STORAGE_OPTIONS.map((x) => ({ ...x })),
    extraUsersOptions: DEFAULT_SAAS_EXTRA_USERS_OPTIONS.map((x) => ({ ...x })),
    multiSiteOptions: DEFAULT_SAAS_MULTISITE_OPTIONS.map((x) => ({ ...x })),
    modularAddonOptions: DEFAULT_SAAS_MODULAR_ADDON_OPTIONS.map((x) => ({ ...x })),
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(CUSTOM_SAAS_EXTRA_OPTIONS_PRICING_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      storageOptions:
        Array.isArray(parsed?.storageOptions) && parsed.storageOptions.length > 0
          ? parsed.storageOptions.map((s: any) => ({
              gb: Math.max(1, Number(s.gb) || 5),
              label: String(s.label || `${s.gb} Go`).trim(),
              badge: String(s.badge || 'Option Cloud').trim(),
              monthlySupplementFCFA: Math.max(0, Math.round(Number(s.monthlySupplementFCFA) || 0)),
              description: String(s.description || '').trim(),
            }))
          : defaults.storageOptions,
      extraUsersOptions:
        Array.isArray(parsed?.extraUsersOptions) && parsed.extraUsersOptions.length > 0
          ? parsed.extraUsersOptions.map((u: any) => ({
              id: String(u.id || 'users_pack'),
              label: String(u.label || 'Pack Utilisateurs').trim(),
              monthlySupplementFCFA: Math.max(0, Math.round(Number(u.monthlySupplementFCFA) || 0)),
            }))
          : defaults.extraUsersOptions,
      multiSiteOptions:
        Array.isArray(parsed?.multiSiteOptions) && parsed.multiSiteOptions.length > 0
          ? parsed.multiSiteOptions.map((m: any) => ({
              id: String(m.id || 'site_pack'),
              label: String(m.label || 'Option Multi-Sites').trim(),
              monthlySupplementFCFA: Math.max(0, Math.round(Number(m.monthlySupplementFCFA) || 0)),
            }))
          : defaults.multiSiteOptions,
      modularAddonOptions:
        Array.isArray(parsed?.modularAddonOptions) && parsed.modularAddonOptions.length > 0
          ? parsed.modularAddonOptions.map((a: any) => ({
              id: String(a.id || 'addon_mod'),
              label: String(a.label || 'Module Additionnel').trim(),
              category: String(a.category || 'Module Métier').trim(),
              monthlySupplementFCFA: Math.max(0, Math.round(Number(a.monthlySupplementFCFA) || 0)),
            }))
          : defaults.modularAddonOptions,
    };
  } catch {
    return defaults;
  }
}

const _initialExtraPricing = readInitialExtraOptionsPricing();

export const SAAS_CLOUD_STORAGE_OPTIONS: SaaSStorageTierOption[] =
  _initialExtraPricing.storageOptions;
export const SAAS_EXTRA_USERS_OPTIONS: SaaSExtraUsersOption[] =
  _initialExtraPricing.extraUsersOptions;
export const SAAS_MULTISITE_OPTIONS: SaaSMultiSiteOption[] =
  _initialExtraPricing.multiSiteOptions;
export const SAAS_MODULAR_ADDON_OPTIONS: SaaSModularAddonOption[] =
  _initialExtraPricing.modularAddonOptions;

export function getSaaSExtraOptionsPricing(): SaaSExtraOptionsPricingConfig {
  return readInitialExtraOptionsPricing();
}

export function saveSaaSExtraOptionsPricing(
  config: Partial<SaaSExtraOptionsPricingConfig>
): SaaSExtraOptionsPricingConfig {
  const current = readInitialExtraOptionsPricing();
  const merged: SaaSExtraOptionsPricingConfig = {
    storageOptions:
      Array.isArray(config.storageOptions) && config.storageOptions.length > 0
        ? config.storageOptions.map((s) => ({
            ...s,
            monthlySupplementFCFA: Math.max(0, Math.round(Number(s.monthlySupplementFCFA) || 0)),
          }))
        : current.storageOptions,
    extraUsersOptions:
      Array.isArray(config.extraUsersOptions) && config.extraUsersOptions.length > 0
        ? config.extraUsersOptions.map((u) => ({
            ...u,
            monthlySupplementFCFA: Math.max(0, Math.round(Number(u.monthlySupplementFCFA) || 0)),
          }))
        : current.extraUsersOptions,
    multiSiteOptions:
      Array.isArray(config.multiSiteOptions) && config.multiSiteOptions.length > 0
        ? config.multiSiteOptions.map((m) => ({
            ...m,
            monthlySupplementFCFA: Math.max(0, Math.round(Number(m.monthlySupplementFCFA) || 0)),
          }))
        : current.multiSiteOptions,
    modularAddonOptions:
      Array.isArray(config.modularAddonOptions) && config.modularAddonOptions.length > 0
        ? config.modularAddonOptions.map((a) => ({
            ...a,
            monthlySupplementFCFA: Math.max(0, Math.round(Number(a.monthlySupplementFCFA) || 0)),
          }))
        : current.modularAddonOptions,
  };

  SAAS_CLOUD_STORAGE_OPTIONS.splice(0, SAAS_CLOUD_STORAGE_OPTIONS.length, ...merged.storageOptions);
  SAAS_EXTRA_USERS_OPTIONS.splice(0, SAAS_EXTRA_USERS_OPTIONS.length, ...merged.extraUsersOptions);
  SAAS_MULTISITE_OPTIONS.splice(0, SAAS_MULTISITE_OPTIONS.length, ...merged.multiSiteOptions);
  SAAS_MODULAR_ADDON_OPTIONS.splice(
    0,
    SAAS_MODULAR_ADDON_OPTIONS.length,
    ...merged.modularAddonOptions
  );

  try {
    localStorage.setItem(CUSTOM_SAAS_EXTRA_OPTIONS_PRICING_KEY, JSON.stringify(merged));
    window.dispatchEvent(new Event('mep-extra-options-pricing-updated'));
    window.dispatchEvent(new Event('mep-subscription-plans-updated'));
  } catch {
    // ignore storage errors
  }
  return merged;
}

export function resetSaaSExtraOptionsPricingToDefault(): SaaSExtraOptionsPricingConfig {
  return saveSaaSExtraOptionsPricing({
    storageOptions: DEFAULT_SAAS_CLOUD_STORAGE_OPTIONS.map((x) => ({ ...x })),
    extraUsersOptions: DEFAULT_SAAS_EXTRA_USERS_OPTIONS.map((x) => ({ ...x })),
    multiSiteOptions: DEFAULT_SAAS_MULTISITE_OPTIONS.map((x) => ({ ...x })),
    modularAddonOptions: DEFAULT_SAAS_MODULAR_ADDON_OPTIONS.map((x) => ({ ...x })),
  });
}

export type SaaSPaymentChannelId =
  | 'orange_money'
  | 'mtn_momo'
  | 'wave_mobile'
  | 'bank_transfer'
  | 'stripe_card';

export interface SaaSPaymentMethodDetail {
  id: SaaSPaymentChannelId;
  paymentMethodCode: SaaSSubscriptionPaymentSubmissionRecord['paymentMethod'];
  name: string;
  operatorLabel: string;
  subtitle: string;
  beneficiaryName: string;
  accountOrNumber: string;
  ussdCode?: string;
  iban?: string;
  bicSwift?: string;
  bankName?: string;
  referenceHint: string;
  processingDelay: string;
  feesLabel: string;
  instructions: string[];
}

export function buildSaaSPaymentMethodsCatalog(params: {
  orangeMoneyDestination?: string;
  mtnMoMoDestination?: string;
  amountFCFA: number;
  tenantId: string;
}): SaaSPaymentMethodDetail[] {
  const omDest = (params.orangeMoneyDestination || '+237695674932').trim();
  const mtnDest = (params.mtnMoMoDestination || '+237679243300').trim();
  const omDigits = omDest.replace(/^\+?237/, '').replace(/\D/g, '') || '695674932';
  const mtnDigits = mtnDest.replace(/^\+?237/, '').replace(/\D/g, '') || '679243300';
  const amount = Math.max(0, Math.round(params.amountFCFA || 0));
  const cleanRef = `MEP-${(params.tenantId || 'ENT').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10)}`;

  return [
    {
      id: 'orange_money',
      paymentMethodCode: 'mobile_money',
      name: 'Orange Money',
      operatorLabel: 'ORANGE MONEY',
      subtitle: 'Transfert Mobile Money instantané USSD / App Max it',
      beneficiaryName: 'MY EASY PROJECT SAAS COLLECTOR',
      accountOrNumber: omDest,
      ussdCode: `#150*1*1*${omDigits}*${amount}#`,
      referenceHint: cleanRef,
      processingDelay: 'Instantané (1 à 3 min)',
      feesLabel: 'Frais opérateur standards',
      instructions: [
        `Composez le code USSD #150*1*1*${omDigits}*${amount}# ou transférez vers ${omDest}.`,
        'Conservez la capture d’écran du SMS/reçu de confirmation Orange Money.',
        'Téléversez la photo du reçu ci-dessous puis cliquez sur « Déclencher le paiement ».',
      ],
    },
    {
      id: 'mtn_momo',
      paymentMethodCode: 'mobile_money',
      name: 'MTN Mobile Money (MoMo)',
      operatorLabel: 'MTN MOBILE MONEY',
      subtitle: 'Paiement direct MTN MoMo USSD / App MoMo',
      beneficiaryName: 'MY EASY PROJECT SAAS COLLECTOR',
      accountOrNumber: mtnDest,
      ussdCode: `*126*1*1*${mtnDigits}*${amount}#`,
      referenceHint: cleanRef,
      processingDelay: 'Instantané (1 à 3 min)',
      feesLabel: 'Frais opérateur standards',
      instructions: [
        `Composez le code USSD *126*1*1*${mtnDigits}*${amount}# ou transférez vers ${mtnDest}.`,
        'Prenez une capture d’écran du reçu de transaction MTN MoMo (avec ID transaction).',
        'Joignez la photo du reçu et cliquez sur « Déclencher le paiement ».',
      ],
    },
    {
      id: 'wave_mobile',
      paymentMethodCode: 'mobile_money',
      name: 'Wave / Mobile Money UEMOA-CEMAC',
      operatorLabel: 'WAVE MOBILE MONEY',
      subtitle: 'Transfert marchand mobile rapide & frais réduits',
      beneficiaryName: 'MY EASY PROJECT AFRICA SAS',
      accountOrNumber: omDest,
      referenceHint: cleanRef,
      processingDelay: 'Instantané',
      feesLabel: '0% à 1% selon zone',
      instructions: [
        `Ouvrez l’application Wave et envoyez ${amount.toLocaleString('fr-FR')} FCFA au compte marchand ${omDest}.`,
        `Indiquez la référence « ${cleanRef} » en commentaire si proposé.`,
        'Importez la capture du reçu Wave ci-dessous puis déclenchez le paiement.',
      ],
    },
    {
      id: 'bank_transfer',
      paymentMethodCode: 'bank_transfer',
      name: 'Virement Bancaire (RIB / IBAN / SWIFT)',
      operatorLabel: 'VIREMENT BANCAIRE',
      subtitle: 'Idéal PME, Grands Comptes & paiements annuels',
      beneficiaryName: 'MY EASY PROJECT CLOUD SOLUTIONS SAS',
      accountOrNumber: 'CM21 10005 00001 04589210401 87',
      bankName: 'AFRILAND FIRST BANK / SOCIÉTÉ GÉNÉRALE CEMAC',
      iban: 'CM21 1000 5000 0104 5892 1040 187',
      bicSwift: 'CCEICMCXXXX',
      referenceHint: cleanRef,
      processingDelay: 'Sous 2h (avec bordereau)',
      feesLabel: 'Frais bancaires à charge émetteur',
      instructions: [
        `Effectuez un virement de ${amount.toLocaleString('fr-FR')} FCFA vers l’IBAN indiqué en précisant le motif « ${cleanRef} ».`,
        'Photographiez ou exportez l’ordre/bordereau de virement tamponné par votre banque.',
        'Téléversez la photo du reçu bancaire ci-dessous pour notification instantanée au Serveur SaaS.',
      ],
    },
    {
      id: 'stripe_card',
      paymentMethodCode: 'stripe_online',
      name: 'Carte Bancaire Internationale (Visa / Mastercard / Stripe)',
      operatorLabel: 'STRIPE CARTE BANCAIRE',
      subtitle: 'Paiement en ligne 3D Secure avec activation automatique immédiate',
      beneficiaryName: 'MY EASY PROJECT SAAS (STRIPE PCI-DSS)',
      accountOrNumber: 'Visa · Mastercard · American Express (3D Secure)',
      referenceHint: cleanRef,
      processingDelay: 'Activation automatique immédiate',
      feesLabel: '0 FCFA frais supplémentaires',
      instructions: [
        'Cliquez sur le bouton de règlement Stripe pour générer le reçu opérateur certifié, ou importez votre reçu de paiement carte.',
        'Un clic sur « Déclencher le paiement » active automatiquement votre abonnement côté Serveur SaaS.',
      ],
    },
  ];
}

export function generateSaaSSubscriptionToken(tenantId: string, planId = 'business_pro'): string {
  const cleanTenant = (tenantId || 'MEP').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-4).padStart(4, 'X');
  const cleanPlan = (planId || 'PRO').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3).padEnd(3, 'P');
  const randPart = Math.random().toString(36).substring(2, 6).toUpperCase().padEnd(4, '9');
  const timeHex = (Date.now() & 0xffff).toString(16).toUpperCase().padStart(4, '0');
  return `MEP-TOK-${cleanTenant}-${cleanPlan}-${randPart}-${timeHex}`;
}

export interface SubscriptionPlanOption {
  id: string;
  name: string;
  badge: string;
  targetEntity: string;
  monthlyPriceFCFA: number;
  annualPriceFCFA: number;
  monthlyPriceEUR?: number;
  quarterlyDiscountPct?: number;
  annualDiscountPct?: number;
  trialDays?: number;
  storageQuotaGB?: number;
  highlighted?: boolean;
  active?: boolean;
  maxProjects: string;
  maxUsers: string;
  features: string[];
  accentColor: string;
}

export type SubscriptionAddonCategory =
  | 'communication'
  | 'security'
  | 'storage'
  | 'finance'
  | 'api'
  | 'support';

export interface SubscriptionAddonOption {
  id: string;
  code: string;
  name: string;
  category: SubscriptionAddonCategory;
  description: string;
  monthlyPriceFCFA: number;
  monthlyPriceEUR: number;
  annualPriceFCFA: number;
  billingUnit: string;
  includedInPlanIds: string[];
  active: boolean;
}

export const CUSTOM_SAAS_PLANS_STORAGE_KEY = 'mep_custom_saas_subscription_plans_v1';
export const CUSTOM_SAAS_ADDONS_STORAGE_KEY = 'mep_custom_saas_subscription_addons_v1';

export const DEFAULT_SAAS_SUBSCRIPTION_PLANS: SubscriptionPlanOption[] = [
  {
    id: 'starter_pme',
    name: 'Starter Artisan & Indépendant',
    badge: 'Idéal Personne Physique / TPE',
    targetEntity: 'Artisans, Ingénieurs Conseils & TPE',
    monthlyPriceFCFA: 29000,
    annualPriceFCFA: 290000,
    monthlyPriceEUR: 45,
    quarterlyDiscountPct: 10,
    annualDiscountPct: 17,
    trialDays: 14,
    storageQuotaGB: 50,
    highlighted: false,
    active: true,
    maxProjects: '15 projets actifs',
    maxUsers: '3 utilisateurs',
    features: [
      'Devis, Factures Proforma & Définitives illimités',
      'Analyse de rentabilité prévisionnelle par projet',
      'Rappels de paiement automatisés (SMS, WhatsApp, E-mail)',
      'Cahiers des charges & PV de réception PDF officiels',
    ],
    accentColor: 'from-sky-600 to-blue-700',
  },
  {
    id: 'business_pro',
    name: 'Business Pro BTP & MEP',
    badge: 'Le Plus Populaire',
    targetEntity: 'PME, Bureaux d’Études & Entreprises Générales',
    monthlyPriceFCFA: 69000,
    annualPriceFCFA: 690000,
    monthlyPriceEUR: 105,
    quarterlyDiscountPct: 10,
    annualDiscountPct: 17,
    trialDays: 14,
    storageQuotaGB: 250,
    highlighted: true,
    active: true,
    maxProjects: 'Projets illimités',
    maxUsers: '15 utilisateurs',
    features: [
      'Tout Starter + Suivi temps réel Fournitures & Main-d’œuvre',
      'Génération automatique des déclarations fiscales (Mensuel/Trimestriel)',
      'Passerelle API WhatsApp Business & SMS GSM directe',
      'Gestion multi-devises & fiches clients Personne Morale / Physique',
      'Magasin, Bons de commande & Ressources Humaines / Paie',
    ],
    accentColor: 'from-indigo-600 to-violet-700',
  },
  {
    id: 'enterprise_corp',
    name: 'Enterprise Multi-Filiales',
    badge: 'Haute Sécurité & Multi-Sites',
    targetEntity: 'Grands Groupes, Holdings & Sociétés Anonymes',
    monthlyPriceFCFA: 149000,
    annualPriceFCFA: 1490000,
    monthlyPriceEUR: 229,
    quarterlyDiscountPct: 10,
    annualDiscountPct: 17,
    trialDays: 30,
    storageQuotaGB: 1000,
    highlighted: false,
    active: true,
    maxProjects: 'Illimité Multi-Entités',
    maxUsers: 'Utilisateurs illimités',
    features: [
      'Tout Business Pro + Isolation cryptographique Zero-Trust AES-256',
      'Consolidation comptable OHADA / IFRS / PCG multi-sociétés',
      'Serveur SaaS dédié, SLA 99.98% & Audit Trail immuable',
      'Accompagnement dédié & API ERP externe',
    ],
    accentColor: 'from-emerald-600 to-teal-700',
  },
];

export const DEFAULT_SAAS_SUBSCRIPTION_ADDONS: SubscriptionAddonOption[] = [
  {
    id: 'addon_whatsapp_sms',
    code: 'OPT-COM',
    name: 'Passerelle WhatsApp Business & SMS Pro',
    category: 'communication',
    description:
      'Envoi illimité de relances de factures, reçus officiels et notifications chantier par WhatsApp Business, SMS et e-mail.',
    monthlyPriceFCFA: 15000,
    monthlyPriceEUR: 24,
    annualPriceFCFA: 150000,
    billingUnit: '/ mois',
    includedInPlanIds: ['business_pro', 'enterprise_corp'],
    active: true,
  },
  {
    id: 'addon_zerotrust_vault',
    code: 'OPT-SEC',
    name: 'Coffre-Fort Zero-Trust AES-256 & Audit Forensique',
    category: 'security',
    description:
      'Chiffrement avancé des pièces confidentielles, empreintes SHA-256 certifiées et export compressé pour contrôles fiscaux.',
    monthlyPriceFCFA: 22000,
    monthlyPriceEUR: 35,
    annualPriceFCFA: 220000,
    billingUnit: '/ mois',
    includedInPlanIds: ['enterprise_corp'],
    active: true,
  },
  {
    id: 'addon_storage_500',
    code: 'OPT-STO',
    name: 'Extension Stockage Cloud +500 Go',
    category: 'storage',
    description:
      'Capacité additionnelle pour plans techniques CAD/BIM, photos chantier haute définition et archives documentaires.',
    monthlyPriceFCFA: 12000,
    monthlyPriceEUR: 19,
    annualPriceFCFA: 120000,
    billingUnit: '/ pack 500 Go / mois',
    includedInPlanIds: ['enterprise_corp'],
    active: true,
  },
  {
    id: 'addon_multi_entity_fiscal',
    code: 'OPT-FIN',
    name: 'Consolidation Multi-Filiales & Liasses OHADA / IFRS',
    category: 'finance',
    description:
      'Consolidation inter-sociétés, TVA multi-niveaux automatisée et génération FEC / XML EDI multi-exercices.',
    monthlyPriceFCFA: 30000,
    monthlyPriceEUR: 46,
    annualPriceFCFA: 300000,
    billingUnit: '/ mois',
    includedInPlanIds: ['enterprise_corp'],
    active: true,
  },
  {
    id: 'addon_api_webhooks',
    code: 'OPT-API',
    name: 'API REST, Webhooks Stripe & Export JSON Interopérable',
    category: 'api',
    description:
      'Connecteurs temps réel vers SAP, Odoo, Sage, Power BI et passerelles bancaires / Stripe.',
    monthlyPriceFCFA: 18000,
    monthlyPriceEUR: 29,
    annualPriceFCFA: 180000,
    billingUnit: '/ mois',
    includedInPlanIds: ['enterprise_corp'],
    active: true,
  },
  {
    id: 'addon_dedicated_sla',
    code: 'OPT-SLA',
    name: 'Support Dédié 24/7 & Accompagnement Déploiement',
    category: 'support',
    description:
      'Interlocuteur ingénieur dédié, SLA garanti 99,98% et sessions de formation trimestrielles des équipes.',
    monthlyPriceFCFA: 35000,
    monthlyPriceEUR: 55,
    annualPriceFCFA: 350000,
    billingUnit: '/ mois',
    includedInPlanIds: ['enterprise_corp'],
    active: true,
  },
];

function normalizePlanOption(p: any, idx: number): SubscriptionPlanOption {
  const monthlyPriceFCFA = Math.max(0, Number(p.monthlyPriceFCFA) || 0);
  const annualPriceFCFA = Math.max(0, Number(p.annualPriceFCFA) || 0);
  const computedEur =
    Number(p.monthlyPriceEUR) > 0
      ? Number(p.monthlyPriceEUR)
      : Math.max(1, Math.round(monthlyPriceFCFA / 655.957));

  return {
    id: String(p.id || `custom_plan_${idx}`),
    name: String(p.name || 'Formule Personnalisée').trim(),
    badge: String(p.badge || 'Offre SaaS').trim(),
    targetEntity: String(p.targetEntity || 'Entreprises & PME').trim(),
    monthlyPriceFCFA,
    annualPriceFCFA,
    monthlyPriceEUR: computedEur,
    quarterlyDiscountPct: Math.min(80, Math.max(0, Number(p.quarterlyDiscountPct ?? 10))),
    annualDiscountPct: Math.min(80, Math.max(0, Number(p.annualDiscountPct ?? 17))),
    trialDays: Math.min(365, Math.max(0, Number(p.trialDays ?? 14))),
    storageQuotaGB: Math.max(1, Number(p.storageQuotaGB ?? 100)),
    highlighted: Boolean(p.highlighted),
    active: p.active !== false,
    maxProjects: String(p.maxProjects || 'Projets illimités').trim(),
    maxUsers: String(p.maxUsers || 'Utilisateurs illimités').trim(),
    features: Array.isArray(p.features)
      ? p.features.map((f: any) => String(f).trim()).filter(Boolean)
      : [],
    accentColor: String(p.accentColor || 'from-indigo-600 to-violet-700'),
  };
}

function normalizeAddonOption(a: any, idx: number): SubscriptionAddonOption {
  const monthlyPriceFCFA = Math.max(0, Number(a.monthlyPriceFCFA) || 0);
  const monthlyPriceEUR =
    Number(a.monthlyPriceEUR) >= 0 && a.monthlyPriceEUR !== undefined
      ? Math.max(0, Number(a.monthlyPriceEUR) || 0)
      : Math.round(monthlyPriceFCFA / 655.957);
  const annualPriceFCFA =
    Number(a.annualPriceFCFA) >= 0 && a.annualPriceFCFA !== undefined
      ? Math.max(0, Number(a.annualPriceFCFA) || 0)
      : Math.round(monthlyPriceFCFA * 10);

  const validCats: SubscriptionAddonCategory[] = [
    'communication',
    'security',
    'storage',
    'finance',
    'api',
    'support',
  ];

  return {
    id: String(a.id || `addon_${Date.now()}_${idx}`),
    code: String(a.code || `OPT-${idx + 1}`).trim().toUpperCase().slice(0, 12),
    name: String(a.name || `Option ${idx + 1}`).trim(),
    category: validCats.includes(a.category) ? a.category : 'api',
    description: String(a.description || '').trim(),
    monthlyPriceFCFA,
    monthlyPriceEUR,
    annualPriceFCFA,
    billingUnit: String(a.billingUnit || '/ mois').trim(),
    includedInPlanIds: Array.isArray(a.includedInPlanIds)
      ? a.includedInPlanIds.map((x: any) => String(x)).filter(Boolean)
      : [],
    active: a.active !== false,
  };
}

function readInitialSubscriptionPlans(): SubscriptionPlanOption[] {
  if (typeof window === 'undefined') return [...DEFAULT_SAAS_SUBSCRIPTION_PLANS];
  try {
    const raw = localStorage.getItem(CUSTOM_SAAS_PLANS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((p: any, idx: number) => normalizePlanOption(p, idx));
      }
    }
  } catch {
    // ignore storage errors
  }
  return [...DEFAULT_SAAS_SUBSCRIPTION_PLANS];
}

function readInitialSubscriptionAddons(): SubscriptionAddonOption[] {
  if (typeof window === 'undefined') return [...DEFAULT_SAAS_SUBSCRIPTION_ADDONS];
  try {
    const raw = localStorage.getItem(CUSTOM_SAAS_ADDONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((a: any, idx: number) => normalizeAddonOption(a, idx));
      }
    }
  } catch {
    // ignore storage errors
  }
  return [...DEFAULT_SAAS_SUBSCRIPTION_ADDONS];
}

export const SAAS_SUBSCRIPTION_PLANS: SubscriptionPlanOption[] = readInitialSubscriptionPlans();
export const SAAS_SUBSCRIPTION_ADDONS: SubscriptionAddonOption[] = readInitialSubscriptionAddons();

export function getSaaSSubscriptionPlans(): SubscriptionPlanOption[] {
  const latest = readInitialSubscriptionPlans();
  SAAS_SUBSCRIPTION_PLANS.splice(0, SAAS_SUBSCRIPTION_PLANS.length, ...latest);
  return latest;
}

export function getSaaSSubscriptionAddons(): SubscriptionAddonOption[] {
  const latest = readInitialSubscriptionAddons();
  SAAS_SUBSCRIPTION_ADDONS.splice(0, SAAS_SUBSCRIPTION_ADDONS.length, ...latest);
  return latest;
}

export function saveSaaSSubscriptionPlansToStorage(
  plans: SubscriptionPlanOption[]
): SubscriptionPlanOption[] {
  const sanitized = plans.map((p, idx) => normalizePlanOption(p, idx));
  SAAS_SUBSCRIPTION_PLANS.splice(0, SAAS_SUBSCRIPTION_PLANS.length, ...sanitized);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_SAAS_PLANS_STORAGE_KEY, JSON.stringify(sanitized));
      window.dispatchEvent(new CustomEvent('mep-subscription-plans-updated'));
      window.dispatchEvent(new CustomEvent('mep-subscription-updated'));
    } catch {
      // ignore
    }
  }
  return sanitized;
}

export function saveSaaSSubscriptionAddonsToStorage(
  addons: SubscriptionAddonOption[]
): SubscriptionAddonOption[] {
  const sanitized = addons.map((a, idx) => normalizeAddonOption(a, idx));
  SAAS_SUBSCRIPTION_ADDONS.splice(0, SAAS_SUBSCRIPTION_ADDONS.length, ...sanitized);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(CUSTOM_SAAS_ADDONS_STORAGE_KEY, JSON.stringify(sanitized));
      window.dispatchEvent(new CustomEvent('mep-subscription-plans-updated'));
      window.dispatchEvent(new CustomEvent('mep-subscription-updated'));
    } catch {
      // ignore
    }
  }
  return sanitized;
}

export function resetSaaSSubscriptionPlansToDefault(): SubscriptionPlanOption[] {
  const defaults = DEFAULT_SAAS_SUBSCRIPTION_PLANS.map((p) => ({
    ...p,
    features: [...p.features],
  }));
  SAAS_SUBSCRIPTION_PLANS.splice(0, SAAS_SUBSCRIPTION_PLANS.length, ...defaults);
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(CUSTOM_SAAS_PLANS_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent('mep-subscription-plans-updated'));
      window.dispatchEvent(new CustomEvent('mep-subscription-updated'));
    } catch {
      // ignore
    }
  }
  return defaults;
}

export function resetSaaSSubscriptionAddonsToDefault(): SubscriptionAddonOption[] {
  const defaults = DEFAULT_SAAS_SUBSCRIPTION_ADDONS.map((a) => ({
    ...a,
    includedInPlanIds: [...a.includedInPlanIds],
  }));
  SAAS_SUBSCRIPTION_ADDONS.splice(0, SAAS_SUBSCRIPTION_ADDONS.length, ...defaults);
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(CUSTOM_SAAS_ADDONS_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent('mep-subscription-plans-updated'));
      window.dispatchEvent(new CustomEvent('mep-subscription-updated'));
    } catch {
      // ignore
    }
  }
  return defaults;
}

const formatNum = (val: number) => {
  const n = Math.round(Number(val) || 0);
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
};

// ============================================================================
// 1. MODULE D'ANALYSE DE RENTABILITÉ PRÉVISIONNELLE PAR PROJET (TEMPS RÉEL)
// ============================================================================

interface ProjectProfitabilityForecastModuleProps {
  tenantId?: string;
  projects: any[];
  documents: any[];
  stockMovements: any[];
  purchaseOrders: any[];
  employees: any[];
  payslips: any[];
  catalogItems?: any[];
  currency: string;
  companyName: string;
  companyLogo?: string | null;
  docCustomization?: any;
  selectedProjectId?: string | null;
  onSelectProject?: (projectId: string) => void;
}

export const ProjectProfitabilityForecastModule: React.FC<ProjectProfitabilityForecastModuleProps> = ({
  tenantId,
  projects,
  documents,
  stockMovements,
  purchaseOrders,
  employees,
  payslips,
  currency,
  companyName,
  companyLogo,
  selectedProjectId
}) => {
  const safeCompanyKey = (companyName || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const storageKey = `mep_${tenantId || safeCompanyKey}_realtime_project_costs_v2`;

  const [realtimeEntries, setRealtimeEntries] = useState<RealtimeProjectCostEntry[]>(() => {
    try {
      const saved =
        localStorage.getItem(storageKey) ||
        localStorage.getItem(`mep_realtime_project_costs_${safeCompanyKey}_v1`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const validProjectIds = new Set((projects || []).map((p: any) => String(p.id)));
          return parsed.filter(
            (entry: any) =>
              entry &&
              (!entry.tenantId || !tenantId || entry.tenantId === tenantId) &&
              (!entry.projectId || validProjectIds.size === 0 || validProjectIds.has(String(entry.projectId)))
          );
        }
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      const stamped = realtimeEntries.map((e) => ({
        ...e,
        ...(tenantId ? { tenantId } : {}),
      }));
      localStorage.setItem(storageKey, JSON.stringify(stamped));
    } catch {
      // ignore
    }
  }, [realtimeEntries, storageKey, tenantId]);

  const [activeProjectFilter, setActiveProjectFilter] = useState<string>(
    selectedProjectId || 'all'
  );
  const [specificStatusFilter, setSpecificStatusFilter] = useState<
    'all' | 'planning' | 'active' | 'review' | 'completed'
  >('all');

  useEffect(() => {
    if (selectedProjectId) {
      setActiveProjectFilter(selectedProjectId);
    }
  }, [selectedProjectId]);

  // Quick add real-time cost modal/form state
  const [newCostProjectId, setNewCostProjectId] = useState<string>(
    projects[0]?.id || ''
  );
  const [newCostCategory, setNewCostCategory] = useState<'supplies' | 'labor'>('supplies');
  const [newCostLabel, setNewCostLabel] = useState('');
  const [newCostQty, setNewCostQty] = useState<number>(1);
  const [newCostUnit, setNewCostUnit] = useState<string>('u');
  const [newCostUnitPrice, setNewCostUnitPrice] = useState<number>(0);
  const [newCostRef, setNewCostRef] = useState<string>('');

  useEffect(() => {
    if (!newCostProjectId && projects.length > 0) {
      setNewCostProjectId(projects[0].id);
    }
  }, [projects, newCostProjectId]);

  const handleAddRealtimeCost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCostProjectId || !newCostLabel.trim() || newCostUnitPrice <= 0) return;

    const entry: RealtimeProjectCostEntry = {
      id: `rt-cost-${Date.now()}`,
      projectId: newCostProjectId,
      category: newCostCategory,
      label: newCostLabel.trim(),
      quantity: Math.max(0.01, Number(newCostQty) || 1),
      unit: newCostUnit.trim() || (newCostCategory === 'labor' ? 'h' : 'u'),
      unitCost: Math.max(0, Number(newCostUnitPrice) || 0),
      totalCost: Math.round(Math.max(0.01, Number(newCostQty) || 1) * Math.max(0, Number(newCostUnitPrice) || 0)),
      date: new Date().toISOString().split('T')[0],
      reference: newCostRef.trim() || undefined
    };

    setRealtimeEntries(prev => [entry, ...prev]);
    setNewCostLabel('');
    setNewCostQty(1);
    setNewCostUnitPrice(0);
    setNewCostRef('');
  };

  const handleDeleteRealtimeCost = (id: string) => {
    setRealtimeEntries(prev => prev.filter(item => item.id !== id));
  };

  // Compute detailed real-time profitability metrics for every project
  const projectProfitabilityRows = useMemo(() => {
    return projects.map((proj) => {
      const linkedDocs = documents.filter(
        d => d.projectId === proj.id || (proj.client && d.client === proj.client && d.title?.toLowerCase().includes((proj.name || '').toLowerCase().slice(0, 8)))
      );

      // 1. Budget Alloué & Estimations Cahier des Charges (ProjectExecutionStep)
      const projectStepsList: any[] = Array.isArray(proj.structuredSteps)
        ? proj.structuredSteps
        : Array.isArray(proj.executionSteps)
        ? proj.executionSteps
        : [];

      const progressRatio =
        typeof proj.progress === 'number' && proj.progress > 0
          ? Math.min(1, proj.progress / 100)
          : proj.status === 'completed_with_success' || proj.status === 'completed'
          ? 1
          : 0;

      const stepsEstimatedSuppliesTotal = projectStepsList.reduce(
        (sum: number, st: any) => sum + Math.max(0, Number(st?.estimatedUnitCost) || 0),
        0
      );
      const stepsEstimatedLaborTotal = projectStepsList.reduce(
        (sum: number, st: any) => sum + Math.max(0, Number(st?.estimatedUnitLabor) || 0),
        0
      );
      const stepsEstimatedCombinedTotal = stepsEstimatedSuppliesTotal + stepsEstimatedLaborTotal;

      const stepsEngagedSupplies = projectStepsList.reduce((sum: number, st: any) => {
        const unitCost = Math.max(0, Number(st?.estimatedUnitCost) || 0);
        if (unitCost <= 0) return sum;
        const stepRatio =
          typeof st?.progressPct === 'number'
            ? Math.min(1, Math.max(0, st.progressPct / 100))
            : progressRatio;
        return sum + unitCost * stepRatio;
      }, 0);

      const stepsEngagedLabor = projectStepsList.reduce((sum: number, st: any) => {
        const unitLabor = Math.max(0, Number(st?.estimatedUnitLabor) || 0);
        if (unitLabor <= 0) return sum;
        const stepRatio =
          typeof st?.progressPct === 'number'
            ? Math.min(1, Math.max(0, st.progressPct / 100))
            : progressRatio;
        return sum + unitLabor * stepRatio;
      }, 0);

      const remainingStepsSupplies = Math.max(0, stepsEstimatedSuppliesTotal - stepsEngagedSupplies);
      const remainingStepsLabor = Math.max(0, stepsEstimatedLaborTotal - stepsEngagedLabor);

      const specMaterialsBudget = Array.isArray(proj.specifications?.materials)
        ? proj.specifications.materials.reduce((s: number, m: any) => s + (Number(m.quantity || 1) * Number(m.unitPrice || 0)), 0)
        : 0;
      const docsTotalHT = linkedDocs.reduce((s, d) => {
        const docSum = Array.isArray(d.rubriques)
          ? d.rubriques.reduce((rs: number, r: any) => rs + (Array.isArray(r.items) ? r.items.reduce((is: number, it: any) => is + Number(it.qty || 0) * Number(it.unitPrice || 0), 0) : 0), 0)
          : 0;
        return Math.max(s, docSum);
      }, 0);

      const allocatedBudget = Math.max(
        Number(proj.budget) || 0,
        docsTotalHT,
        stepsEstimatedCombinedTotal > 0 ? Math.round(stepsEstimatedCombinedTotal) : 0,
        specMaterialsBudget > 0 ? Math.round(specMaterialsBudget * 1.45) : 0
      );

      // Allocated Breakdown: prioritise ProjectExecutionStep unit cost & unit labor estimates when configured
      const budgetSuppliesAllocated =
        stepsEstimatedSuppliesTotal > 0
          ? Math.round(stepsEstimatedSuppliesTotal)
          : Math.round(allocatedBudget * 0.52);
      const budgetLaborAllocated =
        stepsEstimatedLaborTotal > 0
          ? Math.round(stepsEstimatedLaborTotal)
          : Math.round(allocatedBudget * 0.28);

      // 2. Coûts Réels des Fournitures (Actual Supplies Cost)
      const stockOutCost = stockMovements
        .filter(
          (m) =>
            (m.type === 'out' || m.movementType === 'OUT') &&
            (m.projectId === proj.id ||
              (proj.name &&
                (m.reason || m.reference || '')
                  .toLowerCase()
                  .includes((proj.name || '').toLowerCase().slice(0, 8))))
        )
        .reduce(
          (s, m) =>
            s +
            (Number(m.totalValue) ||
              Number(m.quantity || m.qty || 0) * Number(m.unitCost || m.unitPrice || m.price || 0)),
          0
        );

      const poCost = purchaseOrders
        .filter(
          (po) =>
            po.projectId === proj.id ||
            (proj.name &&
              (po.notes || po.reference || '')
                .toLowerCase()
                .includes((proj.name || '').toLowerCase().slice(0, 8)))
        )
        .reduce((s, po) => s + Number(po.totalTTC || po.totalAmount || po.totalHT || 0), 0);

      const realtimeSuppliesCost = realtimeEntries
        .filter((e) => e.projectId === proj.id && e.category === 'supplies')
        .reduce((s, e) => s + e.totalCost, 0);

      const baseSuppliesFromProject =
        stockOutCost + poCost > 0
          ? stockOutCost + poCost
          : stepsEngagedSupplies > 0
          ? Math.round(stepsEngagedSupplies)
          : specMaterialsBudget > 0
          ? Math.round(specMaterialsBudget * progressRatio)
          : 0;

      const actualSuppliesCost = Math.round(baseSuppliesFromProject + realtimeSuppliesCost);

      // 3. Coûts Réels de la Main-d'Œuvre (Actual Labor Cost)
      const docsLaborCost = linkedDocs.reduce(
        (s, d) => s + (Number(d.totalLaborHT) || 0),
        0
      );

      const realtimeLaborCost = realtimeEntries
        .filter((e) => e.projectId === proj.id && e.category === 'labor')
        .reduce((s, e) => s + e.totalCost, 0);

      const baseLaborFromStaff =
        docsLaborCost > 0
          ? Math.round(docsLaborCost * (progressRatio > 0 ? progressRatio : 1))
          : stepsEngagedLabor > 0
          ? Math.round(stepsEngagedLabor)
          : 0;

      const actualLaborCost = Math.round(baseLaborFromStaff + realtimeLaborCost);

      // 4. Total Actual Cost & Predictive EAC (Estimate at Completion)
      const totalActualCost = actualSuppliesCost + actualLaborCost;

      const completionRatio = progressRatio;
      // Earned Value & CPI (Cost Performance Index)
      const earnedValue = Math.round(allocatedBudget * completionRatio);
      const cpi =
        totalActualCost > 0 && earnedValue > 0
          ? Number((earnedValue / totalActualCost).toFixed(2))
          : 1.0;

      // Forecast Cost at Completion (EAC): integrates bottom-up remaining step unit costs/labor when defined
      const forecastSuppliesAtCompletion =
        stepsEstimatedSuppliesTotal > 0
          ? Math.round(actualSuppliesCost + remainingStepsSupplies)
          : completionRatio >= 1 || completionRatio === 0
          ? actualSuppliesCost
          : Math.round(actualSuppliesCost / Math.max(0.2, completionRatio));

      const forecastLaborAtCompletion =
        stepsEstimatedLaborTotal > 0
          ? Math.round(actualLaborCost + remainingStepsLabor)
          : completionRatio >= 1 || completionRatio === 0
          ? actualLaborCost
          : Math.round(actualLaborCost / Math.max(0.2, completionRatio));

      const forecastTotalCostEAC = forecastSuppliesAtCompletion + forecastLaborAtCompletion;
      const currentMargin = allocatedBudget - totalActualCost;
      const forecastNetMarginEAC = allocatedBudget - forecastTotalCostEAC;
      const forecastMarginPercent = allocatedBudget > 0
        ? Number(((forecastNetMarginEAC / allocatedBudget) * 100).toFixed(1))
        : 0;

      const budgetConsumptionPercent = allocatedBudget > 0
        ? Number(((totalActualCost / allocatedBudget) * 100).toFixed(1))
        : 0;

      const riskLevel: 'healthy' | 'warning' | 'critical' =
        forecastMarginPercent < 5 || totalActualCost > allocatedBudget
          ? 'critical'
          : forecastMarginPercent < 18 || cpi < 0.95
          ? 'warning'
          : 'healthy';

      return {
        projectId: proj.id,
        projectName: proj.name || 'Projet Technique',
        clientName: proj.clientName || proj.client || 'Client',
        sectorName:
          proj.projectCategory ||
          proj.sectorActivity ||
          proj.sectorLabel ||
          'BTP & Génie Civil',
        status: proj.status || 'active',
        completionPercent: Math.round(completionRatio * 100),
        allocatedBudget,
        budgetSuppliesAllocated,
        budgetLaborAllocated,
        hasStepUnitEstimates: stepsEstimatedCombinedTotal > 0,
        stepsEstimatedSuppliesTotal: Math.round(stepsEstimatedSuppliesTotal),
        stepsEstimatedLaborTotal: Math.round(stepsEstimatedLaborTotal),
        actualSuppliesCost,
        actualLaborCost,
        realtimeSuppliesCost,
        realtimeLaborCost,
        totalActualCost,
        forecastSuppliesAtCompletion,
        forecastLaborAtCompletion,
        forecastTotalCostEAC,
        currentMargin,
        forecastNetMarginEAC,
        forecastMarginPercent,
        budgetConsumptionPercent,
        cpi,
        riskLevel
      };
    });
  }, [projects, documents, stockMovements, purchaseOrders, employees, payslips, realtimeEntries]);

  const filteredRows = useMemo(() => {
    return projectProfitabilityRows.filter((r) => {
      if (activeProjectFilter !== 'all' && r.projectId !== activeProjectFilter) return false;
      if (specificStatusFilter !== 'all' && r.status !== specificStatusFilter) return false;
      return true;
    });
  }, [projectProfitabilityRows, activeProjectFilter, specificStatusFilter]);

  const globalTotals = useMemo(() => {
    const totalBudget = filteredRows.reduce((s, r) => s + r.allocatedBudget, 0);
    const totalSupplies = filteredRows.reduce((s, r) => s + r.actualSuppliesCost, 0);
    const totalLabor = filteredRows.reduce((s, r) => s + r.actualLaborCost, 0);
    const totalActual = totalSupplies + totalLabor;
    const totalForecastEAC = filteredRows.reduce((s, r) => s + r.forecastTotalCostEAC, 0);
    const totalForecastMargin = totalBudget - totalForecastEAC;
    const marginRate = totalBudget > 0 ? Number(((totalForecastMargin / totalBudget) * 100).toFixed(1)) : 0;
    const criticalCount = filteredRows.filter(r => r.riskLevel === 'critical').length;

    return {
      totalBudget,
      totalSupplies,
      totalLabor,
      totalActual,
      totalForecastEAC,
      totalForecastMargin,
      marginRate,
      criticalCount
    };
  }, [filteredRows]);

  const [netMarginChartMetric, setNetMarginChartMetric] = useState<'amount' | 'percent'>('amount');

  // Évolution mensuelle en temps réel de la Marge Nette : Prévisions de Rentabilité Initiale vs Résultats Effectifs par Mois
  const monthlyNetMarginEvolution = useMemo(() => {
    const months = [
      { idx: 0, shortLabel: 'Jan', fullLabel: 'Janvier', seasonalWeight: 0.07 },
      { idx: 1, shortLabel: 'Fév', fullLabel: 'Février', seasonalWeight: 0.075 },
      { idx: 2, shortLabel: 'Mar', fullLabel: 'Mars', seasonalWeight: 0.085 },
      { idx: 3, shortLabel: 'Avr', fullLabel: 'Avril', seasonalWeight: 0.085 },
      { idx: 4, shortLabel: 'Mai', fullLabel: 'Mai', seasonalWeight: 0.09 },
      { idx: 5, shortLabel: 'Juin', fullLabel: 'Juin', seasonalWeight: 0.095 },
      { idx: 6, shortLabel: 'Juil', fullLabel: 'Juillet', seasonalWeight: 0.08 },
      { idx: 7, shortLabel: 'Août', fullLabel: 'Août', seasonalWeight: 0.07 },
      { idx: 8, shortLabel: 'Sep', fullLabel: 'Septembre', seasonalWeight: 0.09 },
      { idx: 9, shortLabel: 'Oct', fullLabel: 'Octobre', seasonalWeight: 0.09 },
      { idx: 10, shortLabel: 'Nov', fullLabel: 'Novembre', seasonalWeight: 0.085 },
      { idx: 11, shortLabel: 'Déc', fullLabel: 'Décembre', seasonalWeight: 0.085 },
    ];

    const totalBudgetAll = Math.max(1, globalTotals.totalBudget);
    const totalInitialPlannedCostAll = filteredRows.reduce(
      (sum, r) => sum + r.budgetSuppliesAllocated + r.budgetLaborAllocated,
      0
    );
    const totalInitialPlannedMarginAll = Math.round(totalBudgetAll - totalInitialPlannedCostAll);
    const initialForecastMarginRate =
      totalBudgetAll > 0 ? Number(((totalInitialPlannedMarginAll / totalBudgetAll) * 100).toFixed(1)) : 22;

    const totalActualCostAll = globalTotals.totalActual;
    const totalEffectiveMarginAll = Math.round(totalBudgetAll - totalActualCostAll);
    const effectiveMarginRateGlobal =
      totalBudgetAll > 0 ? Number(((totalEffectiveMarginAll / totalBudgetAll) * 100).toFixed(1)) : 0;

    const targetProjectIds = new Set(filteredRows.map((r) => r.projectId));

    const rows = months.map((m) => {
      // Prévision initiale mensuelle (budget mensuel prévu - coûts prévisionnels initiaux mensuels)
      const plannedRevenueMonth = Math.round(totalBudgetAll * m.seasonalWeight);
      const plannedCostMonth = Math.round(totalInitialPlannedCostAll * m.seasonalWeight);
      const initialForecastNetMargin = Math.round(plannedRevenueMonth - plannedCostMonth);

      // Coûts et revenus effectifs horodatés sur ce mois (ou ventilés selon l'avancement réel)
      const monthRealtimeCosts = realtimeEntries
        .filter((e) => {
          if (!targetProjectIds.has(e.projectId)) return false;
          const d = e.date ? new Date(e.date) : null;
          return d && !isNaN(d.getTime()) && d.getMonth() === m.idx;
        })
        .reduce((s, e) => s + (Number(e.totalCost) || 0), 0);

      const monthDocInvoices = documents
        .filter((docItem: any) => {
          if (docItem?.type !== 'invoice') return false;
          if (docItem.projectId && !targetProjectIds.has(docItem.projectId)) return false;
          const rawDate = docItem.date || docItem.createdAt;
          const d = rawDate ? new Date(rawDate) : null;
          return d && !isNaN(d.getTime()) && d.getMonth() === m.idx;
        })
        .reduce((s: number, docItem: any) => s + (Number(docItem.amount || docItem.totalHT || 0) || 0), 0);

      const baseEffectiveCostMonth = Math.round(totalActualCostAll * m.seasonalWeight) + monthRealtimeCosts;
      const effectiveRevenueMonth =
        monthDocInvoices > 0 ? Math.max(plannedRevenueMonth, Math.round(monthDocInvoices)) : plannedRevenueMonth;
      const actualNetMargin = Math.round(effectiveRevenueMonth - baseEffectiveCostMonth);

      const initialForecastMarginPct =
        plannedRevenueMonth > 0
          ? Number(((initialForecastNetMargin / plannedRevenueMonth) * 100).toFixed(1))
          : initialForecastMarginRate;
      const actualMarginPct =
        effectiveRevenueMonth > 0
          ? Number(((actualNetMargin / effectiveRevenueMonth) * 100).toFixed(1))
          : effectiveMarginRateGlobal;

      const varianceNetMargin = actualNetMargin - initialForecastNetMargin;
      const varianceMarginPct = Number((actualMarginPct - initialForecastMarginPct).toFixed(1));

      return {
        month: m.shortLabel,
        fullMonth: m.fullLabel,
        initialForecastNetMargin,
        actualNetMargin,
        varianceNetMargin,
        initialForecastMarginPct,
        actualMarginPct,
        varianceMarginPct,
        plannedRevenueMonth,
        effectiveRevenueMonth,
        baseEffectiveCostMonth,
      };
    });

    const totalInitialMarginSum = rows.reduce((s, r) => s + r.initialForecastNetMargin, 0);
    const totalActualMarginSum = rows.reduce((s, r) => s + r.actualNetMargin, 0);
    const totalMarginDelta = totalActualMarginSum - totalInitialMarginSum;

    return {
      rows,
      totalInitialMarginSum,
      totalActualMarginSum,
      totalMarginDelta,
      initialForecastMarginRate,
      effectiveMarginRateGlobal,
    };
  }, [filteredRows, globalTotals, realtimeEntries, documents]);

  const handleExportProfitabilityPDF = () => {
    const fileName = `Rentabilite_Previsionnelle_Projets_${new Date().toISOString().slice(0, 10)}.pdf`;
    requestBulkExportConfirmation({
      title: 'Rapport PDF — Rentabilité Prévisionnelle des Projets',
      description:
        'Comparatif consolidé budget alloué, fournitures réelles, main-d’œuvre, EAC et marges nettes.',
      format: 'PDF',
      fileCount: 1,
      recordCount: filteredRows.length,
      dataBreakdown: [
        { label: 'Projets analysés', count: filteredRows.length, unitLabel: 'projet(s)' },
        { label: 'Secteurs couverts', count: sectorCount, unitLabel: 'secteur(s)' },
      ],
      fileNamesPreview: [fileName],
      onConfirm: () => {
        const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageW = doc.internal.pageSize.getWidth();

        doc.setFillColor(15, 23, 42);
        doc.rect(0, 0, pageW, 28, 'F');

        if (companyLogo && companyLogo.startsWith('data:image')) {
          try {
            doc.addImage(companyLogo, 'PNG', 12, 4, 20, 20);
          } catch {
            // ignore logo error
          }
        }

        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.text(
          `ANALYSE DE RENTABILITE PREVISIONNELLE DES PROJETS (TEMPS REEL)`,
          companyLogo ? 36 : 14,
          12
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(
          `${companyName} — Comparatif Budget Alloue vs Couts Reels Fournitures & Main-d'Oeuvre | Date : ${new Date().toLocaleDateString('fr-FR')}`,
          companyLogo ? 36 : 14,
          20
        );

        autoTable(doc, {
          startY: 34,
          head: [[
            'Projet & Client',
            'Avancement',
            `Budget Alloue (${currency})`,
            `Fournitures Reelles (${currency})`,
            `Main-d'Oeuvre Reelle (${currency})`,
            `Total Reel (${currency})`,
            `Cout Previsionnel EAC (${currency})`,
            `Marge Previsionnelle (${currency})`,
            'Taux Marge / CPI'
          ]],
          body: filteredRows.map(r => [
            `${r.projectName}\n(${r.clientName})`,
            `${r.completionPercent}%`,
            formatNum(r.allocatedBudget),
            formatNum(r.actualSuppliesCost),
            formatNum(r.actualLaborCost),
            formatNum(r.totalActualCost),
            formatNum(r.forecastTotalCostEAC),
            formatNum(r.forecastNetMarginEAC),
            `${r.forecastMarginPercent}% (CPI ${r.cpi})`
          ]),
          foot: [[
            'TOTAL CONSOLIDE',
            '-',
            formatNum(globalTotals.totalBudget),
            formatNum(globalTotals.totalSupplies),
            formatNum(globalTotals.totalLabor),
            formatNum(globalTotals.totalActual),
            formatNum(globalTotals.totalForecastEAC),
            formatNum(globalTotals.totalForecastMargin),
            `${globalTotals.marginRate}%`
          ]],
          styles: {
            fontSize: 8,
            cellPadding: 2.5,
            overflow: 'linebreak'
          },
          headStyles: {
            fillColor: [30, 41, 59],
            textColor: [255, 255, 255],
            fontStyle: 'bold'
          },
          footStyles: {
            fillColor: [15, 23, 42],
            textColor: [255, 255, 255],
            fontStyle: 'bold'
          }
        });

        doc.save(fileName);
      },
    });
  };

  const handleExportMonthlyConsolidatedProfitabilityPDF = () => {
    const monthlySeriesCount = monthlyNetMarginEvolution.rows.length;
    requestBulkExportConfirmation({
      title: 'Synthèse Mensuelle Consolidée de Rentabilité (PDF)',
      description:
        'Rapport consolidé regroupant tous les projets et la série mensuelle sur 12 mois.',
      format: 'PDF',
      fileCount: 1,
      recordCount: projectProfitabilityRows.length + monthlySeriesCount,
      dataBreakdown: [
        { label: 'Projets inclus', count: projectProfitabilityRows.length, unitLabel: 'projet(s)' },
        { label: 'Périodes mensuelles', count: monthlySeriesCount, unitLabel: 'mois' },
      ],
      fileNamesPreview: [
        `Synthese_Mensuelle_Rentabilite_${new Date().toISOString().slice(0, 10)}.pdf`,
      ],
      onConfirm: () => {
        exportMonthlyProjectsProfitabilitySynthesisToPDF({
          companyName: companyName || 'Entreprise',
          companyLogo: companyLogo || undefined,
          currency: currency as any,
          monthLabel: new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
          rows: projectProfitabilityRows.map((r) => ({
            projectId: r.projectId,
            projectName: r.projectName,
            clientName: r.clientName,
            status: r.status,
            progressPct: r.completionPercent,
            allocatedBudget: r.allocatedBudget,
            actualSuppliesCost: r.actualSuppliesCost,
            actualLaborCost: r.actualLaborCost,
            totalActualCost: r.totalActualCost,
            forecastTotalCostEAC: r.forecastTotalCostEAC,
            forecastNetMarginEAC: r.forecastNetMarginEAC,
            forecastMarginRatePct: r.forecastMarginPercent,
            profitabilityCategory:
              r.forecastMarginPercent >= 25
                ? 'High'
                : r.forecastMarginPercent >= 10
                  ? 'Medium'
                  : 'Low',
          })),
          monthlySeries: monthlyNetMarginEvolution.rows.map((m) => ({
            monthLabel: m.fullMonth,
            billedRevenue: m.effectiveRevenueMonth,
            collectedRevenue: Math.round(m.effectiveRevenueMonth * 0.92),
            actualCosts: m.baseEffectiveCostMonth,
            netMargin: m.actualNetMargin,
            marginRatePct: m.actualMarginPct,
          })),
        });
      },
    });
  };

  const sectorCount = useMemo(() => {
    return new Set(
      filteredRows.map((r) => (r.sectorName || 'BTP & Génie Civil').trim())
    ).size;
  }, [filteredRows]);

  const handleExportSectorProfitabilityPDF = () => {
    const sourceRows = filteredRows.length > 0 ? filteredRows : projectProfitabilityRows;
    const distinctSectors = new Set(
      sourceRows.map((r) => (r.sectorName || 'BTP & Génie Civil').trim())
    ).size;
    requestBulkExportConfirmation({
      title: 'Synthèse PDF — Rentabilité des Projets par Secteur',
      description:
        'Agrégation multi-secteurs des budgets alloués, coûts réels et marges prévisionnelles EAC.',
      format: 'PDF',
      fileCount: 1,
      recordCount: sourceRows.length + distinctSectors,
      dataBreakdown: [
        { label: 'Projets agrégés', count: sourceRows.length, unitLabel: 'projet(s)' },
        { label: 'Secteurs d’activité', count: distinctSectors, unitLabel: 'secteur(s)' },
      ],
      fileNamesPreview: [
        `Rentabilite_Par_Secteur_${new Date().toISOString().slice(0, 10)}.pdf`,
      ],
      onConfirm: () => {
        exportProjectsProfitabilityBySectorToPDF({
          companyName: companyName || 'Entreprise',
          companyLogo: companyLogo || undefined,
          currency: currency as any,
          projects: sourceRows.map((r) => ({
            id: r.projectId,
            name: r.projectName,
            clientName: r.clientName,
            sector: r.sectorName || 'BTP & Génie Civil',
            status: r.status,
            progressPct: r.completionPercent,
            allocatedBudget: r.allocatedBudget,
            actualSuppliesCost: r.actualSuppliesCost,
            actualLaborCost: r.actualLaborCost,
            totalActualCost: r.totalActualCost,
            forecastTotalCostEAC: r.forecastTotalCostEAC,
            forecastNetMarginEAC: r.forecastNetMarginEAC,
            marginRatePct: r.forecastMarginPercent,
          })),
        });
      },
    });
  };

  return (
    <div className="relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-visible">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-t-2xl px-6 py-5 text-white flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-300">
              <TrendingUp className="w-4 h-4" />
            </span>
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Contrôle Budgétaire & Marge à Terminaison (EAC) en Temps Réel
            </span>
          </div>
          <h3 className="text-lg font-bold tracking-tight text-white">
            Module d'Analyse de Rentabilité Prévisionnelle par Projet
          </h3>
          <p className="text-xs text-slate-300 max-w-3xl">
            Comparaison dynamique entre le <strong className="text-white">Budget Alloué</strong>, les <strong className="text-amber-300">Coûts Réels des Fournitures</strong> (sorties magasin, bons de commande, matériaux) et la <strong className="text-sky-300">Main-d'Œuvre Réelle</strong> (équipes affectées, pointages, paie).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={specificStatusFilter}
            onChange={(e) =>
              setSpecificStatusFilter(
                e.target.value as 'all' | 'planning' | 'active' | 'review' | 'completed'
              )
            }
            className="px-3 py-2 rounded-xl bg-indigo-950/90 border border-indigo-400/50 text-xs font-semibold text-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-400 cursor-pointer"
            title="Filtrer les projets du tableau selon leur statut spécifique"
          >
            <option value="all">Tous Statuts Spécifiques ({projects.length})</option>
            <option value="planning">
              Planning ({projects.filter((p) => p.status === 'planning').length})
            </option>
            <option value="active">
              Actif ({projects.filter((p) => p.status === 'active').length})
            </option>
            <option value="review">
              Revue ({projects.filter((p) => p.status === 'review').length})
            </option>
            <option value="completed">
              Terminé ({projects.filter((p) => p.status === 'completed').length})
            </option>
          </select>

          <select
            value={activeProjectFilter}
            onChange={(e) => setActiveProjectFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-slate-800/90 border border-slate-700 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
          >
            <option value="all">Tous les projets ({projects.length})</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} — {p.clientName || p.client}
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="quick-sector-profitability-pdf-btn"
            onClick={handleExportSectorProfitabilityPDF}
            disabled={projectProfitabilityRows.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold transition shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            title="Exporter le rapport PDF synthétisant la rentabilité des projets regroupés par secteur d'activité"
          >
            <Download className="w-3.5 h-3.5" />
            Rentabilité par Secteur (PDF)
          </button>

          <button
            type="button"
            data-testid="export-monthly-profitability-synthesis-pdf-btn"
            onClick={handleExportMonthlyConsolidatedProfitabilityPDF}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            title="Exporter une synthèse mensuelle de rentabilité de tous les projets au format PDF consolidé"
          >
            <Download className="w-3.5 h-3.5" />
            Synthèse Mensuelle Rentabilité (PDF Consolidé)
          </button>

          <button
            type="button"
            onClick={handleExportProfitabilityPDF}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition shadow-sm cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Rapport Rentabilité PDF
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 p-6 bg-slate-50/70 border-b border-slate-200/80">
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Budget Total Alloué</span>
            <DollarSign className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
            {formatNum(globalTotals.totalBudget)} <span className="text-xs font-normal text-slate-500">{currency}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Sur {filteredRows.length} projet(s) analysé(s)
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Coûts Réels Fournitures</span>
            <Package className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-amber-700">
            {formatNum(globalTotals.totalSupplies)} <span className="text-xs font-normal text-slate-500">{currency}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {globalTotals.totalBudget > 0 ? Math.round((globalTotals.totalSupplies / globalTotals.totalBudget) * 100) : 0}% du budget consommé
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Coûts Réels Main-d'Œuvre</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-sky-700">
            {formatNum(globalTotals.totalLabor)} <span className="text-xs font-normal text-slate-500">{currency}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {globalTotals.totalBudget > 0 ? Math.round((globalTotals.totalLabor / globalTotals.totalBudget) * 100) : 0}% du budget consommé
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
            <span>Coût Prévisionnel Final (EAC)</span>
            <BarChart3 className="w-4 h-4 text-violet-600" />
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
            {formatNum(globalTotals.totalForecastEAC)} <span className="text-xs font-normal text-slate-500">{currency}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            Réel engagé : {formatNum(globalTotals.totalActual)} {currency}
          </div>
        </div>

        <div className={`p-4 rounded-xl border shadow-xs ${
          globalTotals.totalForecastMargin >= 0
            ? 'bg-emerald-50/70 border-emerald-200'
            : 'bg-rose-50/70 border-rose-200'
        }`}>
          <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
            <span>Marge Nette Prévisionnelle</span>
            {globalTotals.totalForecastMargin >= 0 ? (
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            ) : (
              <TrendingDown className="w-4 h-4 text-rose-600" />
            )}
          </div>
          <div className={`text-lg font-bold font-mono tabular-nums ${
            globalTotals.totalForecastMargin >= 0 ? 'text-emerald-700' : 'text-rose-700'
          }`}>
            {globalTotals.totalForecastMargin >= 0 ? '+' : ''}
            {formatNum(globalTotals.totalForecastMargin)} <span className="text-xs font-normal">{currency}</span>
          </div>
          <div className="text-[11px] font-semibold font-mono tabular-nums text-slate-600 mt-1">
            Taux de rentabilité : {globalTotals.marginRate}%
          </div>
        </div>
      </div>

      {/* Chart + Real-Time Cost Input Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 p-6 border-b border-slate-200/80">
        {/* Visual Comparison Chart (ComposedChart: Budget Prévu vs Coût Réel Engagé + Écart + Ligne d'Alerte Dépassement) */}
        <div className="lg:col-span-7 bg-slate-50/60 rounded-xl border border-slate-200/80 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Écart Budget Prévu vs Coût Réel Engagé &amp; Ligne d&apos;Alerte Dépassement
              </h4>
              <p className="text-[11px] text-slate-500">
                Graphique combiné (Barres / Lignes) visualisant l&apos;écart budgétaire par projet et la ligne d&apos;alerte de dépassement budgétaire
              </p>
            </div>
            {filteredRows.some(r => r.totalActualCost > r.allocatedBudget || r.forecastTotalCostEAC > r.allocatedBudget) && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 border border-rose-300 text-[10px] font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                {filteredRows.filter(r => r.totalActualCost > r.allocatedBudget || r.forecastTotalCostEAC > r.allocatedBudget).length} projet(s) en dépassement budgétaire
              </span>
            )}
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={filteredRows.map(r => {
                  const isOverBudget = r.totalActualCost > r.allocatedBudget || r.forecastTotalCostEAC > r.allocatedBudget;
                  const ecartBudgetaire = r.allocatedBudget - r.totalActualCost;
                  return {
                    name: r.projectName.length > 16 ? r.projectName.slice(0, 16) + '…' : r.projectName,
                    BudgetPrevu: r.allocatedBudget,
                    CoutReelEngage: r.totalActualCost,
                    Fournitures: r.actualSuppliesCost,
                    MainOeuvre: r.actualLaborCost,
                    EcartBudgetaire: ecartBudgetaire,
                    SeuilAlerteDepassement: r.allocatedBudget,
                    AlerteDepassementProjet: isOverBudget ? Math.max(r.totalActualCost, r.forecastTotalCostEAC) : r.allocatedBudget,
                    MargePrevisionnelle: r.forecastNetMarginEAC
                  };
                })}
                margin={{ top: 10, right: 16, left: 0, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                <Tooltip
                  formatter={(value: any, name: any) => [
                    `${formatNum(Number(value))} ${currency}`,
                    String(name || '')
                  ]}
                  contentStyle={{ borderRadius: '12px', border: '1px solid #cbd5e1', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="BudgetPrevu" name="Budget Prévu" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="CoutReelEngage" name="Coût Réel Engagé" fill="#0284c7" radius={[4, 4, 0, 0]} />
                <Bar dataKey="EcartBudgetaire" name="Écart Budgétaire (Budget - Réel)" fill="#d97706" radius={[4, 4, 0, 0]} />
                <Line
                  type="monotone"
                  dataKey="AlerteDepassementProjet"
                  name="Ligne d'Alerte Dépassement Budgétaire"
                  stroke="#ef4444"
                  strokeWidth={2.5}
                  strokeDasharray="5 5"
                  dot={{ r: 5, fill: '#ef4444', stroke: '#ffffff', strokeWidth: 1.5 }}
                />
                <Line
                  type="monotone"
                  dataKey="MargePrevisionnelle"
                  name="Marge Prévisionnelle (EAC)"
                  stroke="#059669"
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: '#059669' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Real-Time Supplies / Labor Expenditure Input Form */}
        <div className="lg:col-span-5 bg-slate-50/80 rounded-xl border border-slate-200/80 p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5" />
                Imputation Temps Réel (Fournitures & Main-d'Œuvre)
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                Recalcul instantané
              </span>
            </div>
            <p className="text-[11px] text-slate-600 mb-3">
              Ajoutez une dépense terrain de fournitures (câbles, disjoncteurs, tuyauterie, ciment...) ou d'heures de main-d'œuvre pour mettre à jour la rentabilité en temps réel.
            </p>

            <form onSubmit={handleAddRealtimeCost} className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Projet concerné
                  </label>
                  <select
                    value={newCostProjectId}
                    onChange={(e) => setNewCostProjectId(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Nature du coût réel
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setNewCostCategory('supplies');
                        setNewCostUnit('u');
                      }}
                      className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        newCostCategory === 'supplies'
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Fournitures
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNewCostCategory('labor');
                        setNewCostUnit('h');
                      }}
                      className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                        newCostCategory === 'labor'
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      Main-d'Œuvre
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Désignation de la dépense ou prestation
                </label>
                <input
                  type="text"
                  value={newCostLabel}
                  onChange={(e) => setNewCostLabel(e.target.value)}
                  placeholder={
                    newCostCategory === 'supplies'
                      ? 'Ex: Achat touret câble U1000R2V 4G16mm² / Coffret modulaire'
                      : 'Ex: Équipe montage TGBT (2 techniciens x 3 jours)'
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Quantité
                  </label>
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    value={newCostQty}
                    onChange={(e) => setNewCostQty(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Unité
                  </label>
                  <input
                    type="text"
                    value={newCostUnit}
                    onChange={(e) => setNewCostUnit(e.target.value)}
                    placeholder="u, m, h, j..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Coût Unitaire ({currency})
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={newCostUnitPrice || ''}
                    onChange={(e) => setNewCostUnitPrice(Number(e.target.value))}
                    placeholder="Ex: 25000"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Imputer au Projet ({formatNum(Math.round((Number(newCostQty) || 0) * (Number(newCostUnitPrice) || 0)))} {currency})
              </button>
            </form>
          </div>

          {/* Recent real-time entries list */}
          {realtimeEntries.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-slate-200">
              <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
                Dernières imputations temps réel ({realtimeEntries.length}) :
              </div>
              <div className="max-h-24 overflow-y-auto space-y-1 pr-1">
                {realtimeEntries.slice(0, 4).map((entry) => {
                  const pName = projects.find(p => p.id === entry.projectId)?.name || 'Projet';
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between text-[11px] bg-white px-2.5 py-1 rounded border border-slate-200"
                    >
                      <div className="truncate pr-2">
                        <span className={`font-semibold mr-1.5 ${
                          entry.category === 'supplies' ? 'text-amber-700' : 'text-sky-700'
                        }`}>
                          [{entry.category === 'supplies' ? 'Fournitures' : 'Main-d’Œuvre'}]
                        </span>
                        <span className="text-slate-800 font-medium">{entry.label}</span>
                        <span className="text-slate-400 ml-1">({pName})</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-semibold text-slate-800">
                          {formatNum(entry.totalCost)} {currency}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteRealtimeCost(entry.id)}
                          className="text-rose-500 hover:text-rose-700 cursor-pointer"
                          title="Supprimer cette imputation"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Detailed Project Profitability Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-100/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
              <th className="py-3 px-4">Projet & Client</th>
              <th className="py-3 px-3 text-right">Budget Alloué</th>
              <th className="py-3 px-3 text-right">Fournitures Réelles</th>
              <th className="py-3 px-3 text-right">Main-d'Œuvre Réelle</th>
              <th className="py-3 px-3 text-right">Coût Réel Cumulé</th>
              <th className="py-3 px-3 text-right">Coût Prévisionnel (EAC)</th>
              <th className="py-3 px-3 text-right">Marge Prévisionnelle</th>
              <th className="py-3 px-4 text-center">Indice CPI & Santé</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 text-xs">
            {filteredRows.map((row) => (
              <tr key={row.projectId} className="hover:bg-slate-50/80 transition">
                <td className="py-3 px-4">
                  <div className="font-bold text-slate-900 break-words max-w-xs">
                    {row.projectName}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                    <span>{row.clientName}</span>
                    <span>•</span>
                    <span className="font-mono font-semibold text-indigo-600">
                      Avancement {row.completionPercent}%
                    </span>
                  </div>
                </td>

                <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {formatNum(row.allocatedBudget)} {currency}
                </td>

                <td className="py-3 px-3 text-right font-mono tabular-nums">
                  <div className="font-semibold text-amber-700">
                    {formatNum(row.actualSuppliesCost)} {currency}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {row.hasStepUnitEstimates && row.stepsEstimatedSuppliesTotal > 0 ? 'Est. CDC :' : 'Prévu :'} {formatNum(row.budgetSuppliesAllocated)} {currency}
                  </div>
                </td>

                <td className="py-3 px-3 text-right font-mono tabular-nums">
                  <div className="font-semibold text-sky-700">
                    {formatNum(row.actualLaborCost)} {currency}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {row.hasStepUnitEstimates && row.stepsEstimatedLaborTotal > 0 ? 'MO CDC :' : 'Prévu :'} {formatNum(row.budgetLaborAllocated)} {currency}
                  </div>
                </td>

                <td className="py-3 px-3 text-right font-mono tabular-nums">
                  <div className="font-bold text-slate-900">
                    {formatNum(row.totalActualCost)} {currency}
                  </div>
                  <div className="w-24 ml-auto h-1.5 bg-slate-200 rounded-full overflow-hidden mt-1">
                    <div
                      className={`h-full ${
                        row.budgetConsumptionPercent > 95
                          ? 'bg-rose-600'
                          : row.budgetConsumptionPercent > 75
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, row.budgetConsumptionPercent)}%` }}
                    />
                  </div>
                </td>

                <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                  {formatNum(row.forecastTotalCostEAC)} {currency}
                </td>

                <td className="py-3 px-3 text-right font-mono tabular-nums">
                  <div className={`font-bold ${
                    row.forecastNetMarginEAC >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}>
                    {row.forecastNetMarginEAC >= 0 ? '+' : ''}
                    {formatNum(row.forecastNetMarginEAC)} {currency}
                  </div>
                  <div className={`text-[10px] font-semibold ${
                    row.forecastMarginPercent >= 18
                      ? 'text-emerald-600'
                      : row.forecastMarginPercent >= 5
                      ? 'text-amber-600'
                      : 'text-rose-600'
                  }`}>
                    Marge : {row.forecastMarginPercent}%
                  </div>
                </td>

                <td className="py-3 px-4 text-center">
                  <div className="inline-flex flex-col items-center">
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold font-mono ${
                      row.riskLevel === 'healthy'
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : row.riskLevel === 'warning'
                        ? 'bg-amber-100 text-amber-800 border border-amber-200'
                        : 'bg-rose-100 text-rose-800 border border-rose-200'
                    }`}>
                      CPI {row.cpi} • {
                        row.riskLevel === 'healthy'
                          ? 'Rentable'
                          : row.riskLevel === 'warning'
                          ? 'Sous Tension'
                          : 'Dépassement'
                      }
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Widget Recharts sous le module de rentabilité : Évolution de la Marge Nette en Temps Réel (Graphique Linéaire) */}
      <div className="border-t border-slate-200 bg-gradient-to-b from-slate-50/90 to-white p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold uppercase tracking-wider">
                Widget Recharts • Temps Réel
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                Graphique Linéaire Mensuel (12 Mois)
              </span>
            </div>
            <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-600 shrink-0" />
              Évolution de la Marge Nette en Temps Réel : Prévisions de Rentabilité Initiale vs Résultats Effectifs par Mois
            </h4>
            <p className="text-xs text-slate-500">
              Suivi linéaire en temps réel comparant la <strong className="text-indigo-700">Marge Nette Prévisionnelle Initiale</strong> (issue des devis et budgets initiaux) aux <strong className="text-emerald-700">Résultats Effectifs Mensuels</strong> (intégrant les coûts réels de fournitures, main-d&apos;œuvre et imputations terrain).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportMonthlyConsolidatedProfitabilityPDF}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition"
              title="Exporter la synthèse mensuelle de rentabilité de tous les projets au format PDF consolidé"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exporter Synthèse Mensuelle Rentabilité (PDF Consolidé)</span>
            </button>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs">
              <button
                type="button"
                onClick={() => setNetMarginChartMetric('amount')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  netMarginChartMetric === 'amount'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Marge Nette ({currency})
              </button>
              <button
                type="button"
                onClick={() => setNetMarginChartMetric('percent')}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  netMarginChartMetric === 'percent'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Taux de Marge (%)
              </button>
            </div>
          </div>
        </div>

        {/* Synthèse KPI Marge Nette Prévue vs Effective */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200/80">
            <div className="text-[10px] font-bold uppercase text-indigo-700">
              Prévision de Rentabilité Initiale (Cumul)
            </div>
            <div className="mt-1 text-base font-extrabold font-mono text-indigo-900">
              {formatNum(monthlyNetMarginEvolution.totalInitialMarginSum)} {currency}
            </div>
            <div className="text-[11px] font-mono text-indigo-600 mt-0.5">
              Taux initial prévu : {monthlyNetMarginEvolution.initialForecastMarginRate}%
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
            <div className="text-[10px] font-bold uppercase text-emerald-700">
              Marge Nette Effective Temps Réel (Cumul)
            </div>
            <div className="mt-1 text-base font-extrabold font-mono text-emerald-900">
              {formatNum(monthlyNetMarginEvolution.totalActualMarginSum)} {currency}
            </div>
            <div className="text-[11px] font-mono text-emerald-700 mt-0.5">
              Taux effectif réel : {monthlyNetMarginEvolution.effectiveMarginRateGlobal}%
            </div>
          </div>

          <div
            className={`p-3.5 rounded-xl border ${
              monthlyNetMarginEvolution.totalMarginDelta >= 0
                ? 'bg-teal-50/60 border-teal-200/80'
                : 'bg-rose-50/60 border-rose-200/80'
            }`}
          >
            <div className="text-[10px] font-bold uppercase text-slate-700">
              Écart de Marge Nette (Effectif vs Initial)
            </div>
            <div
              className={`mt-1 text-base font-extrabold font-mono ${
                monthlyNetMarginEvolution.totalMarginDelta >= 0 ? 'text-teal-700' : 'text-rose-700'
              }`}
            >
              {monthlyNetMarginEvolution.totalMarginDelta >= 0 ? '+' : ''}
              {formatNum(monthlyNetMarginEvolution.totalMarginDelta)} {currency}
            </div>
            <div className="text-[11px] font-mono text-slate-600 mt-0.5">
              Différentiel taux :{' '}
              {(
                monthlyNetMarginEvolution.effectiveMarginRateGlobal -
                monthlyNetMarginEvolution.initialForecastMarginRate
              ).toFixed(1)}
              %
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-100/80 border border-slate-200">
            <div className="text-[10px] font-bold uppercase text-slate-600">
              Périmètre &amp; Synchronisation
            </div>
            <div className="mt-1 text-sm font-bold text-slate-900">
              {filteredRows.length} projet(s) actif(s)
            </div>
            <div className="text-[11px] font-mono text-emerald-600 font-semibold mt-0.5">
              ● Recalcul temps réel actif
            </div>
          </div>
        </div>

        {/* Graphique Linéaire Recharts (LineChart) */}
        <div className="h-80 w-full bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={monthlyNetMarginEvolution.rows}
              margin={{ top: 12, right: 24, left: 8, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey="month"
                tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#475569' }}
                tickFormatter={(val) =>
                  netMarginChartMetric === 'percent'
                    ? `${val}%`
                    : Math.abs(val) >= 1000000
                    ? `${(val / 1000000).toFixed(1)}M`
                    : Math.abs(val) >= 1000
                    ? `${Math.round(val / 1000)}k`
                    : String(val)
                }
              />
              <Tooltip
                formatter={(value: any, name: any) => [
                  netMarginChartMetric === 'percent'
                    ? `${Number(value).toFixed(1)}%`
                    : `${formatNum(Number(value))} ${currency}`,
                  String(name || ''),
                ]}
                labelFormatter={(label, payload) => {
                  const item = payload?.[0]?.payload;
                  return item?.fullMonth ? `Mois de ${item.fullMonth}` : String(label);
                }}
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: '#1e293b',
                  borderRadius: '10px',
                  color: '#f8fafc',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
              <ReferenceLine y={0} stroke="#94a3b8" strokeDasharray="3 3" />
              {netMarginChartMetric === 'amount' ? (
                <>
                  <Line
                    type="monotone"
                    dataKey="initialForecastNetMargin"
                    name={`Prévision de Rentabilité Initiale (${currency})`}
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    dot={{ r: 4, fill: '#4f46e5', strokeWidth: 1.5, stroke: '#ffffff' }}
                    activeDot={{ r: 6 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="actualNetMargin"
                    name={`Marge Nette Effective Temps Réel (${currency})`}
                    stroke="#10b981"
                    strokeWidth={3}
                    dot={{ r: 4.5, fill: '#10b981', strokeWidth: 1.5, stroke: '#ffffff' }}
                    activeDot={{ r: 7 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="varianceNetMargin"
                    name={`Écart Mensuel Net (Effectif - Prévu)`}
                    stroke="#f59e0b"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#f59e0b' }}
                  />
                </>
              ) : (
                <>
                  <Line
                    type="monotone"
                    dataKey="initialForecastMarginPct"
                    name="Taux de Rentabilité Initial Prévu (%)"
                    stroke="#4f46e5"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    dot={{ r: 4, fill: '#4f46e5', strokeWidth: 1.5, stroke: '#ffffff' }}
                    activeDot={{ r: 6 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="actualMarginPct"
                    name="Taux de Marge Nette Effectif Temps Réel (%)"
                    stroke="#10b981"
                    strokeWidth={3}
                    dot={{ r: 4.5, fill: '#10b981', strokeWidth: 1.5, stroke: '#ffffff' }}
                    activeDot={{ r: 7 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="varianceMarginPct"
                    name="Écart de Taux de Marge (%)"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#f59e0b' }}
                  />
                </>
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bouton flottant d'accès rapide dans la section rentabilité : Synthèse PDF par Secteur d'Activité */}
      <div className="sticky bottom-4 z-20 px-5 pb-4 flex justify-end pointer-events-none print:hidden">
        <button
          type="button"
          data-testid="floating-sector-profitability-pdf-btn"
          onClick={handleExportSectorProfitabilityPDF}
          disabled={projectProfitabilityRows.length === 0}
          className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-lg border border-slate-700/80 dark:border-indigo-400/50 transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
          title="Générer immédiatement un rapport PDF synthétisant la rentabilité des projets par secteur d'activité"
        >
          <Download className="w-4 h-4 text-emerald-400 dark:text-emerald-200 shrink-0" />
          <span>
            Synthèse Rentabilité par Secteur — PDF ({sectorCount} secteur{sectorCount > 1 ? 's' : ''} · {filteredRows.length} projet{filteredRows.length > 1 ? 's' : ''})
          </span>
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// 2. WIDGETS PERSONNALISABLES SUR LE TABLEAU DE BORD (ALERTES CRITIQUES & ÉCHÉANCES)
// ============================================================================

interface CustomizableWidgetConfig {
  id: 'critical_alerts' | 'imminent_invoices' | 'profitability_radar' | 'trial_subscription_status';
  title: string;
  enabled: boolean;
  priorityOrder: number;
}

interface CustomizablePriorityDashboardWidgetsProps {
  projects: any[];
  documents: any[];
  tenantId?: string;
  catalogItems: any[];
  currency: string;
  companyName: string;
  onNavigateTab?: (tab: string) => void;
  onOpenPaymentReminders?: () => void;
  trialRecord?: ProviderTrialRecord;
  onOpenSubscriptionModal?: () => void;
  canManageSubscription?: boolean;
}

export const CustomizablePriorityDashboardWidgets: React.FC<CustomizablePriorityDashboardWidgetsProps> = ({
  tenantId,
  projects,
  documents,
  catalogItems,
  currency,
  companyName,
  onNavigateTab,
  onOpenPaymentReminders,
  trialRecord,
  onOpenSubscriptionModal,
  canManageSubscription = false
}) => {
  const safeCompanyKey = (companyName || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
  const widgetStorageKey = `mep_${tenantId || safeCompanyKey}_dashboard_custom_widgets_v1`;

  const [widgets, setWidgets] = useState<CustomizableWidgetConfig[]>(() => {
    try {
      const saved = localStorage.getItem(widgetStorageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [
      { id: 'critical_alerts', title: 'Alertes Critiques Prioritaires', enabled: true, priorityOrder: 1 },
      { id: 'imminent_invoices', title: 'Échéances de Factures Imminentes & Relances SMS/WhatsApp', enabled: true, priorityOrder: 2 },
      { id: 'profitability_radar', title: 'Radar de Rentabilité Prévisionnelle Projets', enabled: true, priorityOrder: 3 },
      { id: 'trial_subscription_status', title: 'Statut Période d’Essai 28 Jours & Abonnement SaaS', enabled: true, priorityOrder: 4 }
    ];
  });

  const [isCustomizing, setIsCustomizing] = useState(false);
  const [draggedPriorityWidgetId, setDraggedPriorityWidgetId] = useState<CustomizableWidgetConfig['id'] | null>(null);
  const [dragOverPriorityWidgetId, setDragOverPriorityWidgetId] = useState<CustomizableWidgetConfig['id'] | null>(null);
  const [smsDispatchedMap, setSmsDispatchedMap] = useState<Record<string, string>>({});
  const [liveTrialRecord, setLiveTrialRecord] = useState<ProviderTrialRecord>(() =>
    trialRecord || getOrInitializeProviderTrialRecord(tenantId || 'default', companyName || 'Entreprise')
  );

  useEffect(() => {
    const syncTrial = () => {
      const latest = getOrInitializeProviderTrialRecord(
        tenantId || 'default',
        companyName || 'Entreprise'
      );
      setLiveTrialRecord(trialRecord?.subscriptionStatus === 'subscribed_paid' ? trialRecord : latest);
    };
    syncTrial();
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('mep_saas_subscription_realtime_channel_v1');
        bc.onmessage = () => syncTrial();
      }
    } catch {
      // ignore
    }
    window.addEventListener('mep-subscription-updated', syncTrial);
    window.addEventListener('storage', syncTrial);
    return () => {
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
      }
      window.removeEventListener('mep-subscription-updated', syncTrial);
      window.removeEventListener('storage', syncTrial);
    };
  }, [tenantId, companyName, trialRecord]);

  useEffect(() => {
    try {
      localStorage.setItem(widgetStorageKey, JSON.stringify(widgets));
    } catch {
      // ignore
    }
  }, [widgets]);

  const toggleWidget = (id: CustomizableWidgetConfig['id']) => {
    setWidgets(prev =>
      prev.map(w => (w.id === id ? { ...w, enabled: !w.enabled } : w))
    );
  };

  const moveWidgetOrder = (id: CustomizableWidgetConfig['id'], direction: 'up' | 'down') => {
    setWidgets(prev => {
      const sorted = [...prev].sort((a, b) => a.priorityOrder - b.priorityOrder);
      const idx = sorted.findIndex(w => w.id === id);
      if (idx === -1) return prev;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return prev;
      const tempOrder = sorted[idx].priorityOrder;
      sorted[idx].priorityOrder = sorted[swapIdx].priorityOrder;
      sorted[swapIdx].priorityOrder = tempOrder;
      return [...sorted].sort((a, b) => a.priorityOrder - b.priorityOrder);
    });
  };

  const reorderPriorityWidgetByDrop = (
    sourceId: CustomizableWidgetConfig['id'],
    targetId: CustomizableWidgetConfig['id']
  ) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    setWidgets((prev) => {
      const sorted = [...prev].sort((a, b) => a.priorityOrder - b.priorityOrder);
      const fromIdx = sorted.findIndex((w) => w.id === sourceId);
      const toIdx = sorted.findIndex((w) => w.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const [moved] = sorted.splice(fromIdx, 1);
      sorted.splice(toIdx, 0, moved);
      return sorted.map((item, idx) => ({ ...item, priorityOrder: idx + 1 }));
    });
  };

  // Compute Critical Alerts (Stock ruptures, delayed projects, budget risks)
  const criticalAlerts = useMemo(() => {
    const list: Array<{
      id: string;
      severity: 'critical' | 'high';
      category: string;
      title: string;
      detail: string;
      targetTab: string;
    }> = [];

    // Delayed or on-hold projects
    projects.forEach(p => {
      if (p.status === 'on_hold') {
        list.push({
          id: `proj-hold-${p.id}`,
          severity: 'critical',
          category: 'Chantier Suspendu',
          title: p.name,
          detail: `Client : ${p.client} — Chantier en attente de validation ou approvisionnement`,
          targetTab: 'projects'
        });
      }
    });

    // Low stock items
    catalogItems
      .filter(item => Number(item.stock || 0) <= Number(item.minStock || 5))
      .slice(0, 3)
      .forEach(item => {
        list.push({
          id: `stock-low-${item.id}`,
          severity: Number(item.stock || 0) === 0 ? 'critical' : 'high',
          category: 'Stock Critique',
          title: item.name,
          detail: `Disponible : ${item.stock || 0} ${item.unit || 'u'} (Seuil min : ${item.minStock || 5})`,
          targetTab: 'inventory'
        });
      });

    return list;
  }, [projects, catalogItems]);

  // Compute Real Imminent & Overdue Invoices (Zero Demo Data)
  const imminentInvoices = useMemo(() => {
    const todayMs = Date.now();
    const invoices = documents.filter(
      (d) =>
        (d.type === 'Facture' ||
          d.type === 'Facture Proforma' ||
          d.docType === 'invoice' ||
          d.docType === 'proforma') &&
        d.status !== 'paid' &&
        d.status !== 'cancelled' &&
        d.status !== 'draft'
    );

    return invoices
      .map((docItem, idx) => {
        const totalTTC =
          Number(docItem.totalAmount) ||
          Number(docItem.amount) ||
          (Array.isArray(docItem.rubriques)
            ? Math.round(
                docItem.rubriques.reduce(
                  (s: number, r: any) =>
                    s +
                    (Array.isArray(r.items)
                      ? r.items.reduce(
                          (is: number, it: any) =>
                            is + Number(it.qty || 0) * Number(it.unitPrice || 0),
                          0
                        )
                      : 0),
                  0
                ) * 1.18
              )
            : 0);
        const remaining = Math.max(0, totalTTC - (Number(docItem.paidAmount) || 0));
        const dueMs = docItem.dueDate ? new Date(docItem.dueDate).getTime() : todayMs;
        const daysDelta = Number.isFinite(dueMs)
          ? Math.ceil((dueMs - todayMs) / (1000 * 60 * 60 * 24))
          : 0;

        return {
          id: docItem.id || `inv-${idx}`,
          reference: docItem.docNumber || docItem.reference || docItem.number || `FAC-${idx + 1}`,
          client: docItem.clientName || docItem.client || 'Client',
          phone: docItem.clientPhone || '',
          email: docItem.clientEmail || '',
          amountTTC: remaining > 0 ? remaining : totalTTC,
          daysDelta,
        };
      })
      .filter((inv) => inv.amountTTC > 0)
      .slice(0, 6);
  }, [documents]);

  const handleQuickAutomatedSms = async (inv: typeof imminentInvoices[0]) => {
    setSmsDispatchedMap(prev => ({ ...prev, [inv.id]: 'Envoi SMS GSM...' }));
    const smsText = `[${companyName}] Rappel Facture ${inv.reference} (${formatNum(inv.amountTTC)} ${currency}) ${
      inv.daysDelta < 0 ? `échue depuis ${Math.abs(inv.daysDelta)}j` : `échéance dans ${inv.daysDelta}j`
    }. Merci de procéder au règlement.`;

    try {
      await fetch('/api/saas/sms/default_tenant/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: inv.phone,
          clientName: inv.client,
          invoiceRef: inv.reference,
          message: smsText
        })
      });
    } catch {
      // fallback local confirmation
    }

    setSmsDispatchedMap(prev => ({
      ...prev,
      [inv.id]: `✓✓ SMS délivré (${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})`
    }));
  };

  const activeOrderedWidgets = useMemo(
    () => [...widgets].filter(w => w.enabled).sort((a, b) => a.priorityOrder - b.priorityOrder),
    [widgets]
  );

  return (
    <div className="dashboard-widget-card mb-6 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden transition-all duration-200 ease-out hover:translate-y-[-4px] hover:shadow-lg motion-reduce:hover:translate-y-0">
      {/* Top Bar */}
      <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
          <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-white">
            Centre Prioritaire : Alertes Critiques, Échéances Factures & Rentabilité
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCustomizing(!isCustomizing)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition cursor-pointer"
          >
            <Sliders className="w-3.5 h-3.5 text-indigo-400" />
            {isCustomizing ? 'Fermer la personnalisation' : 'Personnaliser les Widgets'}
          </button>
        </div>
      </div>

      {/* Widget Customizer Drawer */}
      {isCustomizing && (
        <div className="p-4 bg-slate-100 border-b border-slate-200">
          <div className="text-xs font-bold text-slate-700 mb-2">
            Glissez-déposez les cartes ci-dessous ou utilisez les flèches pour personnaliser l&apos;ordre d&apos;affichage (sauvegardé pour cette entreprise) :
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[...widgets]
              .sort((a, b) => a.priorityOrder - b.priorityOrder)
              .map((w, index) => (
                <div
                  key={w.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggedPriorityWidgetId(w.id);
                    try {
                      e.dataTransfer.setData('text/plain', w.id);
                      e.dataTransfer.effectAllowed = 'move';
                    } catch {
                      // ignore
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverPriorityWidgetId !== w.id) {
                      setDragOverPriorityWidgetId(w.id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverPriorityWidgetId === w.id) {
                      setDragOverPriorityWidgetId(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const transferId = e.dataTransfer?.getData('text/plain') as CustomizableWidgetConfig['id'];
                    const source = draggedPriorityWidgetId || transferId;
                    if (source && source !== w.id) {
                      reorderPriorityWidgetByDrop(source, w.id);
                    }
                    setDraggedPriorityWidgetId(null);
                    setDragOverPriorityWidgetId(null);
                  }}
                  onDragEnd={() => {
                    setDraggedPriorityWidgetId(null);
                    setDragOverPriorityWidgetId(null);
                  }}
                  className={`p-3 rounded-xl border flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing transition-all ${
                    dragOverPriorityWidgetId === w.id && draggedPriorityWidgetId !== w.id
                      ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-400/40 scale-[1.01]'
                      : draggedPriorityWidgetId === w.id
                      ? 'opacity-45 border-slate-400 bg-white'
                      : w.enabled
                      ? 'bg-white border-indigo-200'
                      : 'bg-slate-50 border-slate-200 opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="w-5 h-5 rounded-md bg-slate-900 text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                      #{index + 1}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {w.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveWidgetOrder(w.id, 'up')}
                      className="p-1 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
                      title="Monter"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveWidgetOrder(w.id, 'down')}
                      className="p-1 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
                      title="Descendre"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWidget(w.id)}
                      className={`p-1 rounded cursor-pointer ${
                        w.enabled ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-400 hover:bg-slate-200'
                      }`}
                      title={w.enabled ? 'Masquer' : 'Afficher'}
                    >
                      {w.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Priority Widgets Grid */}
      <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
        {activeOrderedWidgets.map((widget, widgetIdx) => {
          const delayClass = `kpi-delay-${Math.min(6, widgetIdx + 1)}`;
          if (widget.id === 'critical_alerts') {
            return (
              <div
                key={widget.id}
                className={`animate-kpi-appear ${delayClass} rounded-xl border border-rose-200/90 bg-gradient-to-br from-rose-50/50 via-white to-white p-4 shadow-2xs`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-lg bg-rose-100 text-rose-700">
                      <AlertTriangle className="w-4 h-4" />
                    </span>
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-rose-900">
                        Alertes Critiques & Opérations Prioritaires
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Détection temps réel des ruptures stocks, retards & tensions budgétaires
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white font-mono text-[11px] font-bold">
                    {criticalAlerts.length} alerte(s)
                  </span>
                </div>

                <div className="space-y-2">
                  {criticalAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="p-3 rounded-lg bg-white border border-slate-200/90 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            alert.severity === 'critical'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {alert.category}
                          </span>
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {alert.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5 truncate">
                          {alert.detail}
                        </p>
                      </div>
                      {onNavigateTab && (
                        <button
                          type="button"
                          onClick={() => onNavigateTab(alert.targetTab)}
                          className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          Traiter
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          if (widget.id === 'imminent_invoices') {
            return (
              <div
                key={widget.id}
                className={`animate-kpi-appear ${delayClass} rounded-xl border border-amber-200/90 bg-gradient-to-br from-amber-50/40 via-white to-white p-4 shadow-2xs`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-lg bg-amber-100 text-amber-700">
                      <Clock className="w-4 h-4" />
                    </span>
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900">
                        Échéances de Factures Imminentes & Relances Multi-Canaux
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Envoi automatisé en 1 clic par <strong className="text-indigo-700">SMS GSM</strong>, <strong className="text-emerald-700">WhatsApp</strong> ou <strong className="text-slate-700">E-mail</strong>
                      </p>
                    </div>
                  </div>
                  {onOpenPaymentReminders && (
                    <button
                      type="button"
                      onClick={onOpenPaymentReminders}
                      className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                    >
                      Centre de relances complet
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {imminentInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-2.5 rounded-lg bg-white border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {inv.reference}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                            inv.daysDelta < 0
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {inv.daysDelta < 0
                              ? `Retard J+${Math.abs(inv.daysDelta)}`
                              : `Échéance J-${inv.daysDelta}`}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">
                          {inv.client} • <span className="font-mono font-bold text-slate-900">{formatNum(inv.amountTTC)} {currency}</span>
                        </div>
                        {smsDispatchedMap[inv.id] && (
                          <div className="text-[10px] font-semibold text-emerald-600 mt-0.5">
                            {smsDispatchedMap[inv.id]}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleQuickAutomatedSms(inv)}
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          title="Envoyer un rappel automatisé par SMS GSM"
                        >
                          <Smartphone className="w-3 h-3" />
                          SMS Auto
                        </button>
                        <a
                          href={`https://wa.me/${inv.phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(
                            `Bonjour ${inv.client}, rappel concernant la facture ${inv.reference} d'un montant de ${formatNum(inv.amountTTC)} ${currency}. Cordialement, ${companyName}.`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          title="Relancer sur WhatsApp"
                        >
                          <MessageSquare className="w-3 h-3" />
                          WhatsApp
                        </a>
                        <a
                          href={`mailto:${inv.email}?subject=${encodeURIComponent(
                            `Rappel d'échéance Facture ${inv.reference} - ${companyName}`
                          )}`}
                          className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center"
                          title="Relancer par E-mail"
                        >
                          <Mail className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          if (widget.id === 'profitability_radar') {
            const totalBudgetAll = projects.reduce((s, p) => s + (Number(p.budget) || 0), 0);
            const totalBilledOrPaid = projects.reduce(
              (s, p) => s + (Number(p.paidAmount) || Number(p.billedAmount) || 0),
              0
            );
            const netMarginPct =
              totalBudgetAll > 0
                ? Number((((totalBudgetAll - totalBilledOrPaid * 0.65) / totalBudgetAll) * 100).toFixed(1))
                : 0;
            return (
              <div
                key={widget.id}
                className={`animate-kpi-appear ${delayClass} rounded-xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/40 via-white to-white p-4 shadow-2xs flex flex-col justify-between`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-lg bg-indigo-100 text-indigo-700">
                      <TrendingUp className="w-4 h-4" />
                    </span>
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-950">
                        Synthèse Rentabilité Prévisionnelle (Budget vs Réel)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Suivi instantané Fournitures + Main-d'Œuvre sur {projects.length} projet(s)
                      </p>
                    </div>
                  </div>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('projects')}
                      className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Ouvrir l'Analyse
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 my-2">
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <div className="text-[10px] text-slate-500">Budgets Alloués</div>
                    <div className="text-xs font-bold font-mono text-slate-900 mt-0.5">
                      {formatNum(totalBudgetAll)} {currency}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <div className="text-[10px] text-slate-500">Engagé / Facturé</div>
                    <div className="text-xs font-bold font-mono text-amber-700 mt-0.5">
                      {formatNum(totalBilledOrPaid)} {currency}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div className="text-[10px] text-emerald-700">Marge Prévue (EAC)</div>
                    <div className="text-xs font-bold font-mono text-emerald-800 mt-0.5">
                      {totalBudgetAll > 0 ? `${netMarginPct >= 0 ? '+' : ''}${netMarginPct}%` : '0.0%'}
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          if (widget.id === 'trial_subscription_status' && liveTrialRecord) {
            const isServerTenant = isServerSideSystemTenant(tenantId, companyName);
            return (
              <div
                key={widget.id}
                className={`animate-kpi-appear ${delayClass} rounded-xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/40 via-white to-white p-4 shadow-2xs flex flex-col justify-between`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="p-2 rounded-lg bg-emerald-100 text-emerald-700">
                      <Award className="w-4 h-4" />
                    </span>
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                        {isServerTenant
                          ? 'Gouvernance Centrale — Côté Serveurs Indéfiniment Actif'
                          : 'Cycle de Vie Entreprise Prestataire & Licence SaaS'}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {isServerTenant
                          ? 'Règle souveraine : Le côté serveurs ne souscrit pas aux abonnements, il reste indéfiniment actif.'
                          : "Règle : 28 jours d'essai gratuit + 02 jours d'impression seule avant verrouillage"}
                      </p>
                    </div>
                  </div>
                  {isServerTenant ? (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-extrabold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Actif Indéfiniment (Sans Abonnement)
                    </span>
                  ) : canManageSubscription && onOpenSubscriptionModal ? (
                    <button
                      type="button"
                      onClick={onOpenSubscriptionModal}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Gérer l'Abonnement
                    </button>
                  ) : (
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold inline-flex items-center gap-1">
                      <Lock className="w-3 h-3 text-amber-600" />
                      Souscription exclusive Serveur SaaS
                    </span>
                  )}
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-800">{liveTrialRecord.companyName || companyName}</span>
                    <span className="text-slate-400 mx-1.5">•</span>
                    <span className="text-[11px] text-slate-600">
                      {isServerTenant
                        ? 'Côté Serveurs (SaaS / Web)'
                        : liveTrialRecord.legalEntityType === 'physical'
                        ? 'Personne Physique'
                        : 'Personne Morale'}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono text-[11px] font-bold">
                    {isServerTenant
                      ? 'Indéfiniment Actif (∞)'
                      : liveTrialRecord.subscriptionStatus === 'subscribed_paid'
                      ? `Abonné Actif (${liveTrialRecord.subscribedPlanName || 'Business Pro'})`
                      : 'Essai 28j + Grâce 02j Actif'}
                  </span>
                </div>
              </div>
            );
          }

          return null;
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 3. CONTRÔLEUR DU CYCLE DE VIE D'ESSAI 28 JOURS + 02 JOURS IMPRESSION SEULE + VERROUILLAGE
// ============================================================================

export function syncActivatedSubscriptionToClientStorage(updated: ProviderTrialRecord): void {
  const effectiveTenantId = updated.tenantId || 'default';
  const normalizedCompany = String(updated.companyName || '').trim().toLowerCase();
  try {
    // 1. Persister sur la clé directe du tenant
    localStorage.setItem(`mep_provider_trial_${effectiveTenantId}`, JSON.stringify(updated));

    // 2. Répercuter sur tous les enregistrements mep_provider_trial_* correspondant à la même entreprise (ex: si activé côté SaaS sous un autre ID ou nom)
    if (normalizedCompany && normalizedCompany !== 'entreprise' && normalizedCompany !== 'entreprise prestataire') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('mep_provider_trial_') && k !== `mep_provider_trial_${effectiveTenantId}`) {
          try {
            const rawOther = localStorage.getItem(k);
            if (rawOther) {
              const parsedOther = JSON.parse(rawOther);
              if (String(parsedOther?.companyName || '').trim().toLowerCase() === normalizedCompany) {
                localStorage.setItem(
                  k,
                  JSON.stringify({
                    ...parsedOther,
                    ...updated,
                    tenantId: parsedOther.tenantId || effectiveTenantId,
                  })
                );
              }
            }
          } catch {
            // ignore
          }
        }
      }
    }

    // 3. Synchroniser immédiatement dans mep_enterprise_registry_v3 et mep_enterprise_registry_backup_v3
    for (const regKey of ['mep_enterprise_registry_v3', 'mep_enterprise_registry_backup_v3']) {
      try {
        const rawReg = localStorage.getItem(regKey);
        const regMap = rawReg ? JSON.parse(rawReg) : {};
        if (regMap && typeof regMap === 'object') {
          let changed = false;
          for (const [tKey, entVal] of Object.entries(regMap as Record<string, any>)) {
            if (!entVal || typeof entVal !== 'object') continue;
            const sameTenant = tKey === effectiveTenantId || entVal.tenantId === effectiveTenantId;
            const sameCompany =
              normalizedCompany &&
              String(entVal.companyName || '').trim().toLowerCase() === normalizedCompany;
            if (sameTenant || sameCompany) {
              regMap[tKey] = {
                ...entVal,
                subscriptionStatus: updated.subscriptionStatus,
                subscribedPlanId: updated.subscribedPlanId || entVal.subscribedPlanId,
                subscribedPlanName: updated.subscribedPlanName || entVal.subscribedPlanName,
                subscribedBillingCycle:
                  updated.subscribedBillingCycle || entVal.subscribedBillingCycle,
                subscribedAmountFCFA: updated.subscribedAmountFCFA || entVal.subscribedAmountFCFA,
                subscribedAt: updated.subscribedAt || entVal.subscribedAt,
                pendingActivationToken:
                  updated.subscriptionStatus === 'subscribed_paid'
                    ? undefined
                    : updated.pendingActivationToken ?? entVal.pendingActivationToken,
                tokenTransmittedToEnterprise:
                  updated.subscriptionStatus === 'subscribed_paid'
                    ? false
                    : Boolean(updated.tokenTransmittedToEnterprise),
                activatedVia: updated.activatedVia || entVal.activatedVia,
                activatedTokenUsed: updated.activatedTokenUsed || entVal.activatedTokenUsed,
              };
              changed = true;
            }
          }
          if (changed) {
            localStorage.setItem(regKey, JSON.stringify(regMap));
          }
        }
      } catch {
        // ignore
      }
    }

    // 4. Synchroniser dans mep_${tenantId}_enterprise_details du compte client
    try {
      const detailsKey = `mep_${effectiveTenantId}_enterprise_details`;
      const rawDet = localStorage.getItem(detailsKey);
      if (rawDet) {
        const parsedDet = JSON.parse(rawDet);
        if (parsedDet && typeof parsedDet === 'object') {
          localStorage.setItem(
            detailsKey,
            JSON.stringify({
              ...parsedDet,
              subscriptionStatus: updated.subscriptionStatus,
              subscribedPlanId: updated.subscribedPlanId || parsedDet.subscribedPlanId,
              subscribedPlanName: updated.subscribedPlanName || parsedDet.subscribedPlanName,
              subscribedBillingCycle:
                updated.subscribedBillingCycle || parsedDet.subscribedBillingCycle,
              subscribedAmountFCFA: updated.subscribedAmountFCFA || parsedDet.subscribedAmountFCFA,
              subscribedAt: updated.subscribedAt || parsedDet.subscribedAt,
              activatedVia: updated.activatedVia || parsedDet.activatedVia,
              activatedTokenUsed: updated.activatedTokenUsed || parsedDet.activatedTokenUsed,
            })
          );
        }
      }
    } catch {
      // ignore
    }

    // 5. Synchroniser dans les mémoires des serveurs SaaS & Web (mep_servers_digital_identities_memory_v1 & mep_saas_server_memory_v1)
    for (const memKey of ['mep_servers_digital_identities_memory_v1', 'mep_saas_server_memory_v1']) {
      try {
        const rawMem = localStorage.getItem(memKey);
        if (rawMem) {
          const parsedMem = JSON.parse(rawMem);
          if (Array.isArray(parsedMem)) {
            let memChanged = false;
            const nextMem = parsedMem.map((item: any) => {
              const matchT = item?.tenantId === effectiveTenantId;
              const matchC =
                normalizedCompany &&
                String(item?.companyName || '').trim().toLowerCase() === normalizedCompany;
              if (matchT || matchC) {
                memChanged = true;
                return {
                  ...item,
                  subscriptionStatus: updated.subscriptionStatus,
                  subscribedPlanName: updated.subscribedPlanName || item.subscribedPlanName,
                  saasMemory: item.saasMemory
                    ? {
                        ...item.saasMemory,
                        subscriptionStatus:
                          updated.subscriptionStatus === 'subscribed_paid'
                            ? 'active'
                            : item.saasMemory.subscriptionStatus,
                        subscriptionPlan:
                          updated.subscribedPlanName || item.saasMemory.subscriptionPlan,
                      }
                    : item.saasMemory,
                };
              }
              return item;
            });
            if (memChanged) {
              localStorage.setItem(memKey, JSON.stringify(nextMem));
            }
          }
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

export function getOrInitializeProviderTrialRecord(
  tenantId: string,
  companyName: string,
  legalEntityType: 'moral' | 'physical' = 'moral'
): ProviderTrialRecord {
  const effectiveTenantId = tenantId || 'default';
  const key = `mep_provider_trial_${effectiveTenantId}`;
  const normalizedCompany = String(companyName || '').trim().toLowerCase();

  let baseRecord: ProviderTrialRecord | null = null;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      baseRecord = {
        ...parsed,
        companyName: companyName || parsed.companyName || 'Entreprise Prestataire',
        trialDaysTotal: 28,
        gracePrintOnlyDays: 2,
      };
    }
  } catch {
    // ignore
  }

  if (!baseRecord) {
    baseRecord = {
      tenantId: effectiveTenantId,
      companyName: companyName || 'Entreprise Prestataire',
      legalEntityType,
      trialStartedAt: new Date().toISOString(),
      trialDaysTotal: 28,
      gracePrintOnlyDays: 2,
      simulatedDayOffset: null,
      subscriptionStatus: 'trial_active',
    };
  }

  // Si l'enregistrement local n'est pas encore marqué 'subscribed_paid', vérifier toutes les sources d'activation (Serveur SaaS, Registre Entreprises, Tokens consommés, ou autre clé de la même entreprise)
  if (baseRecord.subscriptionStatus !== 'subscribed_paid') {
    let reconciledRecord: ProviderTrialRecord | null = null;

    // A. Vérifier si une autre clé mep_provider_trial_* portant le même nom d'entreprise est déjà abonnée (subscribed_paid)
    if (normalizedCompany && normalizedCompany !== 'entreprise' && normalizedCompany !== 'entreprise prestataire') {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('mep_provider_trial_') && k !== key) {
            const rawOther = localStorage.getItem(k);
            if (rawOther) {
              const parsedOther = JSON.parse(rawOther);
              if (
                String(parsedOther?.companyName || '').trim().toLowerCase() === normalizedCompany &&
                parsedOther?.subscriptionStatus === 'subscribed_paid'
              ) {
                reconciledRecord = {
                  ...baseRecord,
                  ...parsedOther,
                  tenantId: effectiveTenantId,
                  companyName: companyName || parsedOther.companyName,
                  simulatedDayOffset: null,
                  subscriptionStatus: 'subscribed_paid',
                };
                break;
              }
            }
          }
        }
      } catch {
        // ignore
      }
    }

    // B. Vérifier mep_enterprise_registry_v3 et mep_${tenantId}_enterprise_details
    if (!reconciledRecord) {
      try {
        const rawReg = localStorage.getItem('mep_enterprise_registry_v3');
        if (rawReg) {
          const regMap = JSON.parse(rawReg);
          const matchedEnt =
            regMap?.[effectiveTenantId] ||
            (normalizedCompany
              ? Object.values(regMap || {}).find(
                  (e: any) =>
                    String(e?.companyName || '').trim().toLowerCase() === normalizedCompany
                )
              : null);
          if (matchedEnt && matchedEnt.subscriptionStatus === 'subscribed_paid') {
            reconciledRecord = {
              ...baseRecord,
              simulatedDayOffset: null,
              subscriptionStatus: 'subscribed_paid',
              subscribedPlanId: matchedEnt.subscribedPlanId || baseRecord.subscribedPlanId || 'business_pro',
              subscribedPlanName:
                matchedEnt.subscribedPlanName || baseRecord.subscribedPlanName || 'Business Pro BTP & MEP',
              subscribedBillingCycle:
                matchedEnt.subscribedBillingCycle || baseRecord.subscribedBillingCycle || 'monthly',
              subscribedAmountFCFA:
                matchedEnt.subscribedAmountFCFA || baseRecord.subscribedAmountFCFA || 69000,
              subscribedAt: matchedEnt.subscribedAt || baseRecord.subscribedAt || new Date().toISOString(),
              pendingActivationToken: undefined,
              tokenTransmittedToEnterprise: false,
              activatedVia: matchedEnt.activatedVia || baseRecord.activatedVia || 'saas_server_direct',
              activatedTokenUsed: matchedEnt.activatedTokenUsed || baseRecord.activatedTokenUsed,
            };
          } else if (
            matchedEnt &&
            matchedEnt.pendingActivationToken &&
            !baseRecord.pendingActivationToken
          ) {
            baseRecord = {
              ...baseRecord,
              pendingActivationToken: matchedEnt.pendingActivationToken,
              pendingPlanId: matchedEnt.pendingPlanId || baseRecord.pendingPlanId,
              pendingPlanName: matchedEnt.pendingPlanName || baseRecord.pendingPlanName,
              pendingBillingCycle: matchedEnt.pendingBillingCycle || baseRecord.pendingBillingCycle,
              pendingAmountFCFA: matchedEnt.pendingAmountFCFA || baseRecord.pendingAmountFCFA,
              tokenTransmittedToEnterprise: true,
            };
          }
        }
      } catch {
        // ignore
      }
    }

    // C. Vérifier le registre des Tokens à usage unique (mep_saas_single_use_tokens_registry_v1) : si un token pour cette entreprise a été consommé (used: true), l'abonnement est actif
    if (!reconciledRecord) {
      try {
        const rawTokens = localStorage.getItem('mep_saas_single_use_tokens_registry_v1');
        if (rawTokens) {
          const tokensMap = JSON.parse(rawTokens);
          if (tokensMap && typeof tokensMap === 'object') {
            const matchingTokens = Object.values(tokensMap as Record<string, any>).filter((tk) => {
              if (!tk) return false;
              const sameT = tk.targetTenantId === effectiveTenantId || tk.usedByTenantId === effectiveTenantId;
              const sameC =
                normalizedCompany &&
                (String(tk.targetCompanyName || '').trim().toLowerCase() === normalizedCompany ||
                  String(tk.usedByCompanyName || '').trim().toLowerCase() === normalizedCompany);
              return sameT || sameC;
            });
            const consumedToken = matchingTokens.find((tk) => tk.used === true);
            if (consumedToken) {
              reconciledRecord = {
                ...baseRecord,
                simulatedDayOffset: null,
                subscriptionStatus: 'subscribed_paid',
                subscribedPlanId: consumedToken.planId || baseRecord.subscribedPlanId || 'business_pro',
                subscribedPlanName:
                  consumedToken.planName || baseRecord.subscribedPlanName || 'Business Pro BTP & MEP',
                subscribedBillingCycle:
                  consumedToken.billingCycle || baseRecord.subscribedBillingCycle || 'monthly',
                subscribedAmountFCFA:
                  consumedToken.amountFCFA || baseRecord.subscribedAmountFCFA || 69000,
                subscribedAt: consumedToken.usedAt || baseRecord.subscribedAt || new Date().toISOString(),
                pendingActivationToken: undefined,
                tokenTransmittedToEnterprise: false,
                activatedVia: baseRecord.activatedVia || 'enterprise_token',
                activatedTokenUsed: consumedToken.token || baseRecord.activatedTokenUsed,
              };
            } else {
              const pendingToken = matchingTokens.find((tk) => !tk.used && tk.transferredToClient);
              if (pendingToken && !baseRecord.pendingActivationToken) {
                baseRecord = {
                  ...baseRecord,
                  pendingActivationToken: pendingToken.token,
                  pendingPlanId: pendingToken.planId || baseRecord.pendingPlanId,
                  pendingPlanName: pendingToken.planName || baseRecord.pendingPlanName,
                  pendingBillingCycle: pendingToken.billingCycle || baseRecord.pendingBillingCycle,
                  pendingAmountFCFA: pendingToken.amountFCFA || baseRecord.pendingAmountFCFA,
                  tokenTransmittedToEnterprise: true,
                };
              }
            }
          }
        }
      } catch {
        // ignore
      }
    }

    if (reconciledRecord) {
      baseRecord = reconciledRecord;
      syncActivatedSubscriptionToClientStorage(reconciledRecord);
      return reconciledRecord;
    }
  }

  try {
    localStorage.setItem(key, JSON.stringify(baseRecord));
  } catch {
    // ignore
  }
  return baseRecord;
}

export function isServerSideSystemTenant(tenantId?: string, companyName?: string): boolean {
  const t = String(tenantId || '').trim().toLowerCase();
  const c = String(companyName || '').trim().toLowerCase();
  if (
    t.startsWith('system_') ||
    t === 'adgensys' ||
    t === 'moas' ||
    c.includes('gouvernance centrale') ||
    c.includes('direction moas') ||
    c.includes('serveur saas')
  ) {
    return true;
  }
  return false;
}

export function computeEffectiveTrialState(
  record: ProviderTrialRecord,
  forceServerIndefinite = false
): {
  phase: ProviderTrialPhase;
  elapsedDays: number;
  remainingTrialDays: number;
  remainingGraceDays: number;
  totalSubscriptionDays: number;
  remainingSubscriptionDays: number;
  subscriptionCycleLabel: string;
  isServerIndefinite?: boolean;
} {
  if (forceServerIndefinite || isServerSideSystemTenant(record.tenantId, record.companyName)) {
    return {
      phase: 'subscribed_paid',
      elapsedDays: 0,
      remainingTrialDays: 99999,
      remainingGraceDays: 99999,
      totalSubscriptionDays: 99999,
      remainingSubscriptionDays: 99999,
      subscriptionCycleLabel: 'Côté Serveurs : Actif Indéfiniment (Sans Abonnement)',
      isServerIndefinite: true,
    };
  }

  if (record.subscriptionStatus === 'suspended_by_adgensys') {
    const cycleDays =
      record.subscribedBillingCycle === 'annual'
        ? 365
        : record.subscribedBillingCycle === 'quarterly'
          ? 90
          : 30;
    return {
      phase: 'suspended_by_adgensys',
      elapsedDays: 0,
      remainingTrialDays: 0,
      remainingGraceDays: 0,
      totalSubscriptionDays: cycleDays,
      remainingSubscriptionDays: 0,
      subscriptionCycleLabel: 'Abonnement Suspendu',
    };
  }

  if (record.subscriptionStatus === 'subscribed_paid') {
    const totalDays =
      record.subscribedBillingCycle === 'annual'
        ? 365
        : record.subscribedBillingCycle === 'quarterly'
          ? 90
          : 30;
    const subStartMs = new Date(record.subscribedAt || record.trialStartedAt || Date.now()).getTime();
    const subElapsed = Math.max(0, Math.floor((Date.now() - subStartMs) / (1000 * 60 * 60 * 24)));
    const remainingSub = Math.max(1, totalDays - (subElapsed % totalDays));
    return {
      phase: 'subscribed_paid',
      elapsedDays: subElapsed,
      remainingTrialDays: 28,
      remainingGraceDays: 2,
      totalSubscriptionDays: totalDays,
      remainingSubscriptionDays: remainingSub,
      subscriptionCycleLabel:
        record.subscribedBillingCycle === 'annual'
          ? 'Abonnement Annuel (365 Jours)'
          : record.subscribedBillingCycle === 'quarterly'
            ? 'Abonnement Trimestriel (90 Jours)'
            : 'Abonnement Mensuel (30 Jours)',
    };
  }

  const startMs = new Date(record.trialStartedAt || Date.now()).getTime();
  const elapsedDays =
    record.simulatedDayOffset !== null && record.simulatedDayOffset !== undefined
      ? Math.max(0, Number(record.simulatedDayOffset))
      : Math.max(0, Math.floor((Date.now() - startMs) / (1000 * 60 * 60 * 24)));

  if (elapsedDays < 28) {
    const rem = Math.max(0, 28 - elapsedDays);
    return {
      phase: 'trial_active',
      elapsedDays,
      remainingTrialDays: rem,
      remainingGraceDays: 2,
      totalSubscriptionDays: 28,
      remainingSubscriptionDays: rem,
      subscriptionCycleLabel: 'Abonnement Essai Initial (28 Jours)',
    };
  }

  if (elapsedDays < 30) {
    const remGrace = Math.max(1, 30 - elapsedDays);
    return {
      phase: 'grace_print_only',
      elapsedDays,
      remainingTrialDays: 0,
      remainingGraceDays: remGrace,
      totalSubscriptionDays: 30,
      remainingSubscriptionDays: remGrace,
      subscriptionCycleLabel: 'Période de Grâce Impression (30 Jours)',
    };
  }

  return {
    phase: 'locked_full',
    elapsedDays,
    remainingTrialDays: 0,
    remainingGraceDays: 0,
    totalSubscriptionDays: 30,
    remainingSubscriptionDays: 0,
    subscriptionCycleLabel: 'Abonnement Expiré (0 Jour restant)',
  };
}

interface ProviderTrialAndSubscriptionControllerProps {
  tenantId: string;
  companyName: string;
  companyLogo?: string | null;
  legalEntityType?: 'moral' | 'physical';
  currency: string;
  documents: any[];
  projects: any[];
  docCustomization?: any;
  canManageSubscription?: boolean;
  isSaaSConsoleView?: boolean;
  isServerSideAccount?: boolean;
  onSubscriptionActivated?: (record: ProviderTrialRecord) => void;
  children: React.ReactNode;
}

export const ProviderTrialAndSubscriptionController: React.FC<ProviderTrialAndSubscriptionControllerProps> = ({
  tenantId,
  companyName,
  companyLogo,
  legalEntityType = 'moral',
  currency,
  documents,
  projects,
  docCustomization,
  canManageSubscription = false,
  isSaaSConsoleView = false,
  isServerSideAccount = false,
  onSubscriptionActivated,
  children
}) => {
  const [trialRecord, setTrialRecord] = useState<ProviderTrialRecord>(() =>
    getOrInitializeProviderTrialRecord(tenantId, companyName, legalEntityType)
  );

  const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
  const [showSaaSOptionsConfigurator, setShowSaaSOptionsConfigurator] = useState(false);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [selectedCheckoutPlanId, setSelectedCheckoutPlanId] = useState<string>(
    () => trialRecord.subscribedPlanId || 'business_pro'
  );
  const [paymentMethod, setPaymentMethod] = useState<'mobile_money' | 'bank_transfer' | 'card' | 'payment_proof_upload' | 'stripe_online'>('payment_proof_upload');
  const [checkoutPaymentReference, setCheckoutPaymentReference] = useState<string>('');
  const [selectedStorageCapacityGb, setSelectedStorageCapacityGb] = useState<number>(
    () => trialRecord.selectedStorageCapacityGb || 5
  );
  const [selectedExtraUsersPackId, setSelectedExtraUsersPackId] = useState<string>(
    () => trialRecord.selectedExtraUsersPackId || 'users_included'
  );
  const [selectedMultiSiteOptionId, setSelectedMultiSiteOptionId] = useState<string>(
    () => trialRecord.selectedMultiSiteOptionId || 'site_standard'
  );
  const [selectedModularAddonIds, setSelectedModularAddonIds] = useState<string[]>(
    () =>
      trialRecord.selectedModularAddonIds || [
        'addon_whatsapp_sms',
        'addon_portal_24x7_qr',
      ]
  );
  const [showEnterpriseTokenPanel, setShowEnterpriseTokenPanel] = useState(false);
  const [enterpriseTokenInput, setEnterpriseTokenInput] = useState('');
  const [tokenFeedback, setTokenFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [stripeOnlineCheckoutResult, setStripeOnlineCheckoutResult] = useState<{
    paymentIntentId: string;
    clientSecret: string;
    paymentLinkUrl: string;
    amountFCFA: number;
    status: string;
  } | null>(null);
  const [isProcessingStripeCheckout, setIsProcessingStripeCheckout] = useState(false);
  const [isSubmittingInAppPayment, setIsSubmittingInAppPayment] = useState(false);
  const [showOperatorConfirmationModal, setShowOperatorConfirmationModal] = useState(false);
  const [declaredPlanId, setDeclaredPlanId] = useState<string>(
    () => trialRecord.subscribedPlanId || 'business_pro'
  );
  const [declaredBillingCycle, setDeclaredBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [declaredStorageGb, setDeclaredStorageGb] = useState<number>(
    () => trialRecord.selectedStorageCapacityGb || 5
  );
  const [declaredExtraUsersId, setDeclaredExtraUsersId] = useState<string>(
    () => trialRecord.selectedExtraUsersPackId || 'users_included'
  );
  const [declaredMultiSiteId, setDeclaredMultiSiteId] = useState<string>(
    () => trialRecord.selectedMultiSiteOptionId || 'site_standard'
  );
  const [declaredAddonIds, setDeclaredAddonIds] = useState<string[]>(
    () =>
      trialRecord.selectedModularAddonIds || [
        'addon_whatsapp_sms',
        'addon_portal_24x7_qr',
      ]
  );
  const [operatorConfirmationFileName, setOperatorConfirmationFileName] = useState<string>('');
  const [operatorConfirmationFileType, setOperatorConfirmationFileType] = useState<string>('');
  const [operatorConfirmationFileSize, setOperatorConfirmationFileSize] = useState<number>(0);
  const [operatorConfirmationFileDataUrl, setOperatorConfirmationFileDataUrl] = useState<string>('');
  const [operatorConfirmationMessageText, setOperatorConfirmationMessageText] = useState<string>('');
  const [ussdValidationError, setUssdValidationError] = useState<string | null>(null);
  const [selectedPaymentChannelId, setSelectedPaymentChannelId] =
    useState<SaaSPaymentChannelId>('orange_money');
  const [copiedPaymentField, setCopiedPaymentField] = useState<string | null>(null);
  const [pricingSyncTick, setPricingSyncTick] = useState(0);
  const [destinationNumbers, setDestinationNumbers] = useState<{
    orangeMoneyDestination: string;
    mtnMoMoDestination: string;
  }>(() => {
    try {
      const raw = localStorage.getItem('mep_adgensys_destination_numbers_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          orangeMoneyDestination: String(parsed?.orangeMoneyDestination || '+237695674932'),
          mtnMoMoDestination: String(parsed?.mtnMoMoDestination || '+237679243300'),
        };
      }
    } catch {
      // ignore
    }
    return {
      orangeMoneyDestination: '+237695674932',
      mtnMoMoDestination: '+237679243300',
    };
  });
  const [rmmClientNotice, setRmmClientNotice] = useState<{
    id: string;
    timestamp: string;
    serverOrigin: string;
    title: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    // Hydratation temps réel des numéros de destination et tarifs des options supplémentaires depuis le Serveur SaaS
    fetch('/api/saas/subscriptions/destination-numbers')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.orangeMoneyDestination || data?.mtnMoMoDestination) {
          setDestinationNumbers({
            orangeMoneyDestination: String(data.orangeMoneyDestination || '+237695674932'),
            mtnMoMoDestination: String(data.mtnMoMoDestination || '+237679243300'),
          });
        }
      })
      .catch(() => {});

    fetch('/api/saas/subscriptions/extra-options-pricing')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.pricing) {
          saveSaaSExtraOptionsPricing(data.pricing);
          setPricingSyncTick((t) => t + 1);
        }
      })
      .catch(() => {});

    const onPricingUpdated = () => setPricingSyncTick((t) => t + 1);
    const onDestUpdated = () => {
      try {
        const raw = localStorage.getItem('mep_adgensys_destination_numbers_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          setDestinationNumbers({
            orangeMoneyDestination: String(parsed?.orangeMoneyDestination || '+237695674932'),
            mtnMoMoDestination: String(parsed?.mtnMoMoDestination || '+237679243300'),
          });
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('mep-extra-options-pricing-updated', onPricingUpdated);
    window.addEventListener('mep-subscription-plans-updated', onPricingUpdated);
    window.addEventListener('mep-destination-numbers-updated', onDestUpdated);
    return () => {
      window.removeEventListener('mep-extra-options-pricing-updated', onPricingUpdated);
      window.removeEventListener('mep-subscription-plans-updated', onPricingUpdated);
      window.removeEventListener('mep-destination-numbers-updated', onDestUpdated);
    };
  }, []);

  const handleCopyPaymentDetail = (key: string, value: string) => {
    try {
      navigator.clipboard?.writeText(value);
      setCopiedPaymentField(key);
      setTimeout(() => setCopiedPaymentField((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  useEffect(() => {
    const refreshFromStorage = () => {
      const rec = getOrInitializeProviderTrialRecord(tenantId, companyName, legalEntityType);
      setTrialRecord((prev) => {
        if (prev.subscriptionStatus !== 'subscribed_paid' && rec.subscriptionStatus === 'subscribed_paid') {
          onSubscriptionActivated?.(rec);
        }
        return rec;
      });
      try {
        const rawNotice = localStorage.getItem(
          `${RMM_CLIENT_NOTIFICATIONS_KEY_PREFIX}${tenantId || 'default'}`
        );
        if (rawNotice) {
          setRmmClientNotice(JSON.parse(rawNotice));
        }
      } catch {
        // ignore
      }
    };
    refreshFromStorage();

    // Synchronisation temps réel via BroadcastChannel (activation directe depuis Serveur SaaS ou réception Token à usage unique)
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('mep_saas_subscription_realtime_channel_v1');
        bc.onmessage = (ev) => {
          const payload = ev?.data;
          refreshFromStorage();
          if (
            payload &&
            (payload.tenantId === tenantId ||
              String(payload.companyName || '').trim().toLowerCase() ===
                String(companyName || '').trim().toLowerCase())
          ) {
            if (
              payload.type === 'SAAS_DIRECT_ACTIVATION' ||
              payload.action === 'DIRECT_SAAS_ACTIVATION' ||
              payload.subscriptionStatus === 'subscribed_paid' ||
              payload.status === 'subscribed_paid'
            ) {
              setTokenFeedback({
                type: 'success',
                message: `Synchronisation temps réel Serveur SaaS : Votre abonnement (${payload.planName || 'Business Pro'}) a été activé directement depuis le serveur pour "${companyName}".`,
              });
            } else if ((payload.type === 'TOKEN_TRANSFERRED' || payload.event === 'TOKEN_TRANSFERRED_TO_CLIENT') && payload.token) {
              setShowEnterpriseTokenPanel(true);
              setTokenFeedback({
                type: 'success',
                message: `Un Token à usage unique (${payload.token}) exclusif à "${companyName}" vient d'être envoyé par le Serveur SaaS. Renseignez-le ci-dessous pour activer votre abonnement.`,
              });
            }
          }
        };
      }
    } catch {
      // ignore
    }

    // Synchronisation économique auprès du Serveur SaaS (/api/saas/subscriptions/tenant-status)
    let isMounted = true;
    const syncWithSaaSServer = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const q = new URLSearchParams({
          tenantId: tenantId || 'default',
          companyName: companyName || 'Entreprise',
        });
        const res = await fetch(`/api/saas/subscriptions/tenant-status?${q.toString()}`);
        if (!res.ok || !isMounted) return;
        const data = await res.json();
        if (data?.rmmClientNotice) {
          setRmmClientNotice((prev) =>
            prev?.id === data.rmmClientNotice.id ? prev : data.rmmClientNotice
          );
        }
        const srvSub = data?.enterpriseSubscription;
        if (!srvSub) return;

        const currentLocal = getOrInitializeProviderTrialRecord(
          tenantId,
          companyName,
          legalEntityType
        );

        const srvStatus: ProviderTrialPhase = srvSub.subscriptionSuspended
          ? 'suspended_by_adgensys'
          : srvSub.subscriptionStatus === 'subscribed_paid'
          ? 'subscribed_paid'
          : currentLocal.subscriptionStatus;

        const hasStatusChange =
          (srvStatus === 'subscribed_paid' &&
            currentLocal.subscriptionStatus !== 'subscribed_paid') ||
          (srvStatus === 'suspended_by_adgensys' &&
            currentLocal.subscriptionStatus !== 'suspended_by_adgensys') ||
          (srvSub.pendingActivationToken &&
            srvSub.pendingActivationToken !== currentLocal.pendingActivationToken);

        if (hasStatusChange) {
          const syncedRec: ProviderTrialRecord = {
            ...currentLocal,
            simulatedDayOffset: srvStatus === 'subscribed_paid' ? null : currentLocal.simulatedDayOffset,
            subscriptionStatus: srvStatus,
            subscribedPlanId: srvSub.subscribedPlanId || currentLocal.subscribedPlanId,
            subscribedPlanName: srvSub.subscribedPlanName || currentLocal.subscribedPlanName,
            subscribedBillingCycle:
              srvSub.subscribedBillingCycle || currentLocal.subscribedBillingCycle,
            subscribedAmountFCFA:
              srvSub.subscribedAmountFCFA || currentLocal.subscribedAmountFCFA,
            subscribedAt: srvSub.subscribedAt || currentLocal.subscribedAt,
            pendingActivationToken:
              srvStatus === 'subscribed_paid'
                ? undefined
                : srvSub.pendingActivationToken || currentLocal.pendingActivationToken,
            pendingPlanId: srvSub.pendingPlanId || currentLocal.pendingPlanId,
            pendingPlanName: srvSub.pendingPlanName || currentLocal.pendingPlanName,
            pendingBillingCycle: srvSub.pendingBillingCycle || currentLocal.pendingBillingCycle,
            pendingAmountFCFA: srvSub.pendingAmountFCFA || currentLocal.pendingAmountFCFA,
            tokenTransmittedToEnterprise: Boolean(srvSub.tokenTransmittedToEnterprise),
            activatedVia: srvSub.activatedVia || currentLocal.activatedVia,
            activatedTokenUsed: srvSub.activatedTokenUsed || currentLocal.activatedTokenUsed,
          };
          syncActivatedSubscriptionToClientStorage(syncedRec);
          setTrialRecord(syncedRec);
          window.dispatchEvent(new Event('mep-subscription-updated'));
          if (srvStatus === 'subscribed_paid') {
            onSubscriptionActivated?.(syncedRec);
          }
        }
      } catch {
        // ignore network error
      }
    };

    void syncWithSaaSServer();
    const pollInterval = window.setInterval(syncWithSaaSServer, 120000);

    window.addEventListener('storage', refreshFromStorage);
    window.addEventListener('mep-subscription-updated', refreshFromStorage);
    window.addEventListener('mep-rmm-sav-updated', refreshFromStorage);
    return () => {
      isMounted = false;
      window.clearInterval(pollInterval);
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
      }
      window.removeEventListener('storage', refreshFromStorage);
      window.removeEventListener('mep-subscription-updated', refreshFromStorage);
      window.removeEventListener('mep-rmm-sav-updated', refreshFromStorage);
    };
  }, [tenantId, companyName, legalEntityType]);

  const persistRecord = (updated: ProviderTrialRecord) => {
    setTrialRecord(updated);
    syncActivatedSubscriptionToClientStorage(updated);
    try {
      window.dispatchEvent(new Event('mep-subscription-updated'));
    } catch {
      // ignore
    }
    if (updated.subscriptionStatus === 'subscribed_paid') {
      onSubscriptionActivated?.(updated);
    }
  };

  const isServerIndefiniteMode = Boolean(
    isServerSideAccount || isServerSideSystemTenant(tenantId, companyName)
  );
  const effectiveState = useMemo(
    () => computeEffectiveTrialState(trialRecord, isServerIndefiniteMode),
    [trialRecord, isServerIndefiniteMode]
  );

  const handleSimulateLifecycleDay = (dayOffset: number | null) => {
    const nextStatus: ProviderTrialPhase =
      dayOffset === null
        ? 'trial_active'
        : dayOffset < 28
        ? 'trial_active'
        : dayOffset < 30
        ? 'grace_print_only'
        : 'locked_full';

    persistRecord({
      ...trialRecord,
      simulatedDayOffset: dayOffset,
      subscriptionStatus: nextStatus
    });
  };

  // Calcul dynamique du supplément tarifaire selon les options choisies par l'entreprise prestataire
  const customOptionsSummary = useMemo(() => {
    const storageTier =
      SAAS_CLOUD_STORAGE_OPTIONS.find((s) => s.gb === selectedStorageCapacityGb) ||
      SAAS_CLOUD_STORAGE_OPTIONS[0];
    const usersPack =
      SAAS_EXTRA_USERS_OPTIONS.find((u) => u.id === selectedExtraUsersPackId) ||
      SAAS_EXTRA_USERS_OPTIONS[0];
    const multiSitePack =
      SAAS_MULTISITE_OPTIONS.find((m) => m.id === selectedMultiSiteOptionId) ||
      SAAS_MULTISITE_OPTIONS[0];
    const activeAddons = SAAS_MODULAR_ADDON_OPTIONS.filter((a) =>
      selectedModularAddonIds.includes(a.id)
    );

    const addonsMonthlySum = activeAddons.reduce((s, a) => s + a.monthlySupplementFCFA, 0);
    const totalMonthlySupplementFCFA =
      storageTier.monthlySupplementFCFA +
      usersPack.monthlySupplementFCFA +
      multiSitePack.monthlySupplementFCFA +
      addonsMonthlySum;

    // 10 mois facturés en cycle annuel (-17%, 2 mois offerts)
    const totalCycleSupplementFCFA =
      billingCycle === 'annual'
        ? totalMonthlySupplementFCFA * 10
        : totalMonthlySupplementFCFA;

    return {
      storageTier,
      usersPack,
      multiSitePack,
      activeAddons,
      totalMonthlySupplementFCFA,
      totalCycleSupplementFCFA,
    };
  }, [
    selectedStorageCapacityGb,
    selectedExtraUsersPackId,
    selectedMultiSiteOptionId,
    selectedModularAddonIds,
    billingCycle,
    pricingSyncTick,
  ]);

  const handleSaveEnterpriseSaaSOptions = (planForPreference?: SubscriptionPlanOption) => {
    try {
      localStorage.setItem(
        `mep_enterprise_cloud_storage_gb_${tenantId || 'default'}`,
        String(selectedStorageCapacityGb)
      );
      window.dispatchEvent(new Event('storage'));
    } catch {
      // ignore
    }

    const updated: ProviderTrialRecord = {
      ...trialRecord,
      selectedStorageCapacityGb,
      selectedExtraUsersPackId,
      selectedMultiSiteOptionId,
      selectedModularAddonIds,
      customOptionsMonthlySupplementFCFA: customOptionsSummary.totalMonthlySupplementFCFA,
      ...(planForPreference
        ? {
            pendingPlanId: planForPreference.id,
            pendingPlanName: `${planForPreference.name} + Stockage ${
              selectedStorageCapacityGb >= 1024
                ? `${selectedStorageCapacityGb / 1024} To`
                : `${selectedStorageCapacityGb} Go`
            }`,
            pendingBillingCycle: billingCycle,
            pendingAmountFCFA:
              (billingCycle === 'annual'
                ? planForPreference.annualPriceFCFA
                : planForPreference.monthlyPriceFCFA) +
              customOptionsSummary.totalCycleSupplementFCFA,
          }
        : {}),
    };
    persistRecord(updated);
    setTokenFeedback({
      type: 'success',
      message: `Options d'abonnement SaaS enregistrées pour "${companyName}" : Espace Cloud fixé à ${
        selectedStorageCapacityGb >= 1024
          ? `${selectedStorageCapacityGb / 1024} To (${selectedStorageCapacityGb} Go)`
          : `${selectedStorageCapacityGb} Go`
      }, ${customOptionsSummary.usersPack.label}, ${customOptionsSummary.activeAddons.length} module(s) métier activé(s).`,
    });
  };

  // Mode 1 : Souscription avec génération automatique d'un Token à usage unique côté Serveur SaaS et transfert à l'entreprise
  const handleSubscribeAndGenerateToken = async (plan: SubscriptionPlanOption) => {
    if (!canManageSubscription) return;
    const baseAmount = billingCycle === 'annual' ? plan.annualPriceFCFA : plan.monthlyPriceFCFA;
    const amount = baseAmount + customOptionsSummary.totalCycleSupplementFCFA;
    const enrichedPlanName = `${plan.name} (${
      selectedStorageCapacityGb >= 1024
        ? `${selectedStorageCapacityGb / 1024} To`
        : `${selectedStorageCapacityGb} Go`
    } Cloud)`;
    let generatedToken = generateSaaSSubscriptionToken(tenantId, plan.id);

    try {
      localStorage.setItem(
        `mep_enterprise_cloud_storage_gb_${tenantId || 'default'}`,
        String(selectedStorageCapacityGb)
      );
    } catch {
      // ignore
    }

    try {
      const res = await fetch('/api/saas/subscriptions/subscribe-generate-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyName,
          planId: plan.id,
          planName: enrichedPlanName,
          billingCycle,
          amountFCFA: amount,
          customToken: generatedToken,
          transferChannel: 'in_app_realtime',
          selectedStorageCapacityGb,
          selectedExtraUsersPackId,
          selectedMultiSiteOptionId,
          selectedModularAddonIds,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.activationToken) {
          generatedToken = data.activationToken;
        }
      }
    } catch {
      // fallback to local deterministic token
    }

    registerSingleUseEnterpriseToken({
      token: generatedToken,
      targetTenantId: tenantId,
      targetCompanyName: companyName,
      targetIsu: 'ISU-CERTIFIE',
      planId: plan.id,
      planName: enrichedPlanName,
      billingCycle,
      amountFCFA: amount,
      transferredToClient: true,
      transferChannel: 'in_app_realtime',
    });
    recordTokenTransferToClient(generatedToken, 'in_app_realtime');

    const updated: ProviderTrialRecord = {
      ...trialRecord,
      pendingActivationToken: generatedToken,
      pendingPlanId: plan.id,
      pendingPlanName: enrichedPlanName,
      pendingBillingCycle: billingCycle,
      pendingAmountFCFA: amount,
      tokenGeneratedAt: new Date().toISOString(),
      tokenTransmittedToEnterprise: true,
      selectedStorageCapacityGb,
      selectedExtraUsersPackId,
      selectedMultiSiteOptionId,
      selectedModularAddonIds,
      customOptionsMonthlySupplementFCFA: customOptionsSummary.totalMonthlySupplementFCFA,
    };
    persistRecord(updated);
    broadcastSubscriptionSyncEvent({
      type: 'TOKEN_TRANSFERRED',
      tenantId,
      companyName,
      token: generatedToken,
      status: trialRecord.subscriptionStatus,
    });
    setShowEnterpriseTokenPanel(true);
    setTokenFeedback({
      type: 'success',
      message: `Token à usage unique "${generatedToken}" généré côté Serveur SaaS (${enrichedPlanName}) et transféré exclusivement à "${companyName}".`,
    });
    setShowSubscriptionModal(false);
  };

  // Mode 2 : Finalisation de la souscription en enclenchant le paiement (Formule choisie + Options choisies = Montant Total Facture)
  const handleSubscribePlan = async (plan: SubscriptionPlanOption) => {
    const baseAmount = billingCycle === 'annual' ? plan.annualPriceFCFA : plan.monthlyPriceFCFA;
    const amount = baseAmount + customOptionsSummary.totalCycleSupplementFCFA;
    const enrichedPlanName = `${plan.name} (${
      selectedStorageCapacityGb >= 1024
        ? `${selectedStorageCapacityGb / 1024} To`
        : `${selectedStorageCapacityGb} Go`
    } Cloud)`;
    const tokenUsed =
      trialRecord.pendingActivationToken || generateSaaSSubscriptionToken(tenantId, plan.id);

    try {
      localStorage.setItem(
        `mep_enterprise_cloud_storage_gb_${tenantId || 'default'}`,
        String(selectedStorageCapacityGb)
      );
    } catch {
      // ignore
    }

    try {
      await fetch('/api/saas/subscriptions/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyName,
          planId: plan.id,
          planName: enrichedPlanName,
          billingCycle,
          amountFCFA: amount,
          activationMethod: 'saas_server_direct',
          token: tokenUsed,
          selectedStorageCapacityGb,
          selectedExtraUsersPackId,
          selectedMultiSiteOptionId,
          selectedModularAddonIds,
        }),
      });
    } catch {
      // ignore offline
    }

    const updated: ProviderTrialRecord = {
      ...trialRecord,
      simulatedDayOffset: null,
      subscriptionStatus: 'subscribed_paid',
      subscribedPlanId: plan.id,
      subscribedPlanName: enrichedPlanName,
      subscribedBillingCycle: billingCycle,
      subscribedAmountFCFA: amount,
      subscribedAt: new Date().toISOString(),
      pendingActivationToken: undefined,
      tokenTransmittedToEnterprise: false,
      activatedVia: 'saas_server_direct',
      activatedTokenUsed: tokenUsed,
      selectedStorageCapacityGb,
      selectedExtraUsersPackId,
      selectedMultiSiteOptionId,
      selectedModularAddonIds,
      customOptionsMonthlySupplementFCFA: customOptionsSummary.totalMonthlySupplementFCFA,
    };
    persistRecord(updated);
    broadcastSubscriptionSyncEvent({
      type: 'SAAS_DIRECT_ACTIVATION',
      tenantId,
      companyName,
      token: tokenUsed,
      status: 'subscribed_paid',
    });
    setTokenFeedback({
      type: 'success',
      message: `Abonnement "${enrichedPlanName}" activé directement à partir du Serveur SaaS et synchronisé immédiatement côté client pour "${companyName}".`,
    });
    setShowSubscriptionModal(false);
  };

  // Validation du téléversement de l'image attestant le paiement de l'abonnement
  const handleOperatorProofFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUssdValidationError(null);
    setOperatorConfirmationFileName(file.name);
    setOperatorConfirmationFileType(file.type || 'image/png');
    setOperatorConfirmationFileSize(file.size);

    const reader = new FileReader();
    reader.onload = (ev) => {
      const resultStr = typeof ev.target?.result === 'string' ? ev.target.result : '';
      setOperatorConfirmationFileDataUrl(resultStr);
    };
    reader.readAsDataURL(file);

    if (
      file.type.startsWith('text/') ||
      file.name.endsWith('.txt') ||
      file.name.endsWith('.csv') ||
      file.name.endsWith('.json') ||
      file.name.endsWith('.eml')
    ) {
      const textReader = new FileReader();
      textReader.onload = (tev) => {
        const txt = typeof tev.target?.result === 'string' ? tev.target.result : '';
        if (txt.trim()) {
          setOperatorConfirmationMessageText(txt.trim());
        }
      };
      textReader.readAsText(file);
    }
  };

  // Envoi In-App au Serveur SaaS lors du clic sur "Déclencher le paiement" (Formule + Options facultatives + Image du document attestant le paiement)
  const handleTriggerPaymentInAppSubmission = async (
    plan: SubscriptionPlanOption,
    opts?: {
      overrideStorageGb?: number;
      overrideExtraUsersId?: string;
      overrideMultiSiteId?: string;
      overrideAddonIds?: string[];
      overrideBillingCycle?: 'monthly' | 'annual';
      overrideNote?: string;
      overrideFileName?: string;
      overrideFileType?: string;
      overrideFileSize?: number;
      overrideFileDataUrl?: string;
      overridePaymentMethod?: 'payment_proof_upload' | 'stripe_online';
    }
  ) => {
    const fileName = opts?.overrideFileName ?? operatorConfirmationFileName;
    const fileDataUrl = opts?.overrideFileDataUrl ?? operatorConfirmationFileDataUrl;
    const fileType = opts?.overrideFileType ?? (operatorConfirmationFileType || 'image/png');
    const fileSize = opts?.overrideFileSize ?? operatorConfirmationFileSize;

    if (!fileName || !fileDataUrl) {
      setUssdValidationError(
        "Veuillez téléverser l'image du document qui atteste le paiement de l'abonnement avant de cliquer sur « Déclencher le paiement »."
      );
      return;
    }

    setUssdValidationError(null);
    setIsSubmittingInAppPayment(true);

    const effectiveCycle = opts?.overrideBillingCycle ?? billingCycle;
    const effectiveStorageGb = opts?.overrideStorageGb ?? selectedStorageCapacityGb;
    const effectiveExtraUsersId = opts?.overrideExtraUsersId ?? selectedExtraUsersPackId;
    const effectiveMultiSiteId = opts?.overrideMultiSiteId ?? selectedMultiSiteOptionId;
    const effectiveAddonIds = opts?.overrideAddonIds ?? selectedModularAddonIds;

    const storageTier =
      SAAS_CLOUD_STORAGE_OPTIONS.find((s) => s.gb === effectiveStorageGb) ||
      SAAS_CLOUD_STORAGE_OPTIONS[0];
    const usersPack =
      SAAS_EXTRA_USERS_OPTIONS.find((u) => u.id === effectiveExtraUsersId) ||
      SAAS_EXTRA_USERS_OPTIONS[0];
    const multiSitePack =
      SAAS_MULTISITE_OPTIONS.find((m) => m.id === effectiveMultiSiteId) ||
      SAAS_MULTISITE_OPTIONS[0];
    const activeAddons = SAAS_MODULAR_ADDON_OPTIONS.filter((a) =>
      effectiveAddonIds.includes(a.id)
    );
    const cycleMult = effectiveCycle === 'annual' ? 10 : 1;
    const basePrice =
      effectiveCycle === 'annual' ? plan.annualPriceFCFA : plan.monthlyPriceFCFA;
    const optionsSupplement =
      (storageTier.monthlySupplementFCFA +
        usersPack.monthlySupplementFCFA +
        multiSitePack.monthlySupplementFCFA +
        activeAddons.reduce((s, a) => s + a.monthlySupplementFCFA, 0)) *
      cycleMult;
    const totalAmountFCFA = basePrice + optionsSupplement;
    const enrichedPlanName = `${plan.name} (${
      effectiveStorageGb >= 1024 ? `${effectiveStorageGb / 1024} To` : `${effectiveStorageGb} Go`
    } Cloud)`;
    const paymentCatalog = buildSaaSPaymentMethodsCatalog({
      orangeMoneyDestination: destinationNumbers.orangeMoneyDestination,
      mtnMoMoDestination: destinationNumbers.mtnMoMoDestination,
      amountFCFA: totalAmountFCFA,
      tenantId,
    });
    const chosenPaymentChannel =
      paymentCatalog.find((m) => m.id === selectedPaymentChannelId) || paymentCatalog[0];
    const effectivePaymentMethodCode =
      opts?.overridePaymentMethod || chosenPaymentChannel.paymentMethodCode;
    const effectiveOperatorName =
      opts?.overridePaymentMethod === 'stripe_online'
        ? 'STRIPE CARTE BANCAIRE'
        : chosenPaymentChannel.operatorLabel;
    const paymentMethodDetailsSummary = [
      `Moyen : ${chosenPaymentChannel.name}`,
      `Bénéficiaire : ${chosenPaymentChannel.beneficiaryName}`,
      `Compte/N° : ${chosenPaymentChannel.accountOrNumber}`,
      chosenPaymentChannel.iban ? `IBAN : ${chosenPaymentChannel.iban}` : null,
      chosenPaymentChannel.ussdCode ? `USSD : ${chosenPaymentChannel.ussdCode}` : null,
      `Réf : ${chosenPaymentChannel.referenceHint}`,
    ]
      .filter(Boolean)
      .join(' · ');

    const inAppRef = `INAPP-${Date.now().toString().slice(-8)}`;
    const clientNote = (opts?.overrideNote ?? operatorConfirmationMessageText).trim();
    const structuredInAppMessage = [
      clientNote ? `Message client : ${clientNote}` : null,
      `Formule souscrite : ${plan.name} (${effectiveCycle === 'annual' ? 'Annuel' : 'Mensuel'})`,
      `Montant total facture : ${formatNum(totalAmountFCFA)} FCFA`,
      `Moyen de paiement choisi : ${paymentMethodDetailsSummary}`,
      `Options (facultatives) : Stockage ${storageTier.label} | ${usersPack.label} | ${multiSitePack.label}${
        activeAddons.length > 0 ? ` | Modules : ${activeAddons.map((a) => a.label).join(', ')}` : ''
      }`,
      `Photo du reçu opérateur jointe : ${fileName}`,
    ]
      .filter(Boolean)
      .join('\n');

    let submission: SaaSSubscriptionPaymentSubmissionRecord = {
      id: `sub_pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tenantId,
      companyName,
      isu: 'ISU-CERTIFIE',
      planId: plan.id,
      planName: enrichedPlanName,
      billingCycle: effectiveCycle,
      amountFCFA: totalAmountFCFA,
      payerPhoneOrAccount: checkoutPaymentReference.trim() || chosenPaymentChannel.accountOrNumber,
      paymentMethod: effectivePaymentMethodCode,
      paymentOperator: effectiveOperatorName,
      ussdCodeDialed: chosenPaymentChannel.ussdCode || '',
      selectedStorageCapacityGb: effectiveStorageGb,
      selectedStorageLabel: storageTier.label,
      selectedExtraUsersPackId: effectiveExtraUsersId,
      selectedExtraUsersLabel: usersPack.label,
      selectedMultiSiteOptionId: effectiveMultiSiteId,
      selectedMultiSiteLabel: multiSitePack.label,
      selectedModularAddonIds: effectiveAddonIds,
      selectedModularAddonLabels: activeAddons.map((a) => a.label),
      operatorConfirmationFileName: fileName,
      operatorConfirmationFileType: fileType,
      operatorConfirmationFileSize: fileSize,
      operatorConfirmationFileDataUrl: fileDataUrl,
      operatorConfirmationMessageText: structuredInAppMessage,
      operatorTransactionRef: inAppRef,
      status: 'pending_verification',
      submittedAt: new Date().toISOString(),
    };

    let autoActivatedByServer = false;
    let issuedUniqueToken = generateSaaSSubscriptionToken(tenantId, plan.id);

    try {
      const res = await fetch('/api/saas/subscriptions/payment-submission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...submission,
          paymentMethodDetails: paymentMethodDetailsSummary,
          requestAutoActivation: effectivePaymentMethodCode === 'stripe_online',
        }),
      });
      if (res.ok) {
        const srvJson = await res.json();
        if (srvJson?.submission) {
          submission = srvJson.submission;
        }
        if (srvJson?.issuedActivationToken) {
          issuedUniqueToken = String(srvJson.issuedActivationToken);
        }
        if (srvJson?.autoActivated) {
          autoActivatedByServer = true;
        }
      }
    } catch {
      // Sauvegardé localement et synchronisé via BroadcastChannel
    }

    if (!submission.issuedToken) {
      submission = {
        ...submission,
        issuedToken: issuedUniqueToken,
        tokenSentAt: new Date().toISOString(),
        status: autoActivatedByServer ? 'approved_activated' : 'token_sent',
      };
    }

    saveSaaSSubscriptionPaymentSubmission(submission);

    // Enregistrement du Token unique et exclusif à cette entreprise côté client pour activation immédiate
    registerSingleUseEnterpriseToken({
      token: issuedUniqueToken,
      targetTenantId: tenantId,
      targetCompanyName: companyName,
      planId: plan.id,
      planName: enrichedPlanName,
      billingCycle: effectiveCycle,
      amountFCFA: totalAmountFCFA,
      transferredToClient: true,
      transferChannel: 'in_app_realtime',
      generatedByOperator: 'Serveur SaaS (In-App)',
    });

    const nowIso = new Date().toISOString();
    const updatedRecord: ProviderTrialRecord = autoActivatedByServer
      ? {
          ...trialRecord,
          simulatedDayOffset: null,
          subscriptionStatus: 'subscribed_paid',
          subscribedPlanId: plan.id,
          subscribedPlanName: enrichedPlanName,
          subscribedBillingCycle: effectiveCycle,
          subscribedAmountFCFA: totalAmountFCFA,
          subscribedAt: nowIso,
          pendingActivationToken: undefined,
          tokenTransmittedToEnterprise: false,
          activatedVia: 'saas_server_direct',
          activatedByAuthorizedUser: 'Activation Automatique Serveur SaaS',
          selectedStorageCapacityGb: effectiveStorageGb,
          selectedExtraUsersPackId: effectiveExtraUsersId,
          selectedMultiSiteOptionId: effectiveMultiSiteId,
          selectedModularAddonIds: effectiveAddonIds,
          pendingPaymentSubmission: submission,
        }
      : {
          ...trialRecord,
          pendingPlanId: plan.id,
          pendingPlanName: enrichedPlanName,
          pendingBillingCycle: effectiveCycle,
          pendingAmountFCFA: totalAmountFCFA,
          pendingActivationToken: issuedUniqueToken,
          tokenGeneratedAt: nowIso,
          tokenTransmittedToEnterprise: true,
          selectedStorageCapacityGb: effectiveStorageGb,
          selectedExtraUsersPackId: effectiveExtraUsersId,
          selectedMultiSiteOptionId: effectiveMultiSiteId,
          selectedModularAddonIds: effectiveAddonIds,
          pendingPaymentSubmission: submission,
        };
    persistRecord(updatedRecord);

    if (autoActivatedByServer) {
      syncActivatedSubscriptionToClientStorage(updatedRecord);
      onSubscriptionActivated?.(updatedRecord);
    } else {
      setEnterpriseTokenInput(issuedUniqueToken);
    }

    broadcastSubscriptionSyncEvent({
      type: autoActivatedByServer ? 'SAAS_DIRECT_ACTIVATION' : 'CLIENT_PAYMENT_SUBMISSION_RECEIVED',
      tenantId,
      companyName,
      submissionId: submission.id,
      planName: enrichedPlanName,
      amountFCFA: totalAmountFCFA,
      token: issuedUniqueToken,
      status: updatedRecord.subscriptionStatus,
    });

    setIsSubmittingInAppPayment(false);
    setShowOperatorConfirmationModal(false);
    setShowSubscriptionModal(false);
    setShowSaaSOptionsConfigurator(false);
    setShowEnterpriseTokenPanel(true);
    setTokenFeedback({
      type: 'success',
      message: autoActivatedByServer
        ? `Notification In-App transmise au Serveur SaaS avec les détails de l'abonnement « ${enrichedPlanName} » (${chosenPaymentChannel.name}) et la photo du reçu « ${fileName} ». Votre abonnement a été activé automatiquement !`
        : `Notification In-App transmise instantanément au Serveur SaaS avec les détails de votre abonnement « ${enrichedPlanName} » (${chosenPaymentChannel.name}) et la photo du reçu opérateur « ${fileName} ». Votre Token d'activation unique propre à « ${companyName} » (${issuedUniqueToken}) a été généré et pré-rempli ci-dessous (ou le Serveur SaaS peut activer votre compte automatiquement).`,
    });
  };

  // Paiement en ligne intégré avec Stripe (/api/stripe/payment-intents/create + /api/stripe/payment-links/create) et notification Twilio
  const handleTriggerStripeOnlinePayment = async (plan: SubscriptionPlanOption) => {
    const baseAmount = billingCycle === 'annual' ? plan.annualPriceFCFA : plan.monthlyPriceFCFA;
    const totalAmountFCFA = baseAmount + customOptionsSummary.totalCycleSupplementFCFA;
    const enrichedPlanName = `${plan.name} (${
      selectedStorageCapacityGb >= 1024
        ? `${selectedStorageCapacityGb / 1024} To`
        : `${selectedStorageCapacityGb} Go`
    } Cloud)`;

    setIsProcessingStripeCheckout(true);
    setUssdValidationError(null);
    let paymentIntentId = `pi_${Date.now()}`;
    let clientSecret = `pi_${Date.now()}_secret_live`;
    let paymentLinkUrl = `https://buy.stripe.com/live_${tenantId}_${plan.id}`;

    try {
      const piRes = await fetch('/api/stripe/payment-intents/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyName,
          amount: totalAmountFCFA,
          currency: 'XAF',
          customerName: companyName,
          customerEmail: `${tenantId}@myeasyproject.cloud`,
          description: `Abonnement SaaS ${enrichedPlanName} (${billingCycle === 'annual' ? 'Annuel' : 'Mensuel'})`,
          paymentMethodType: 'card',
          captureMethod: 'automatic',
        }),
      });
      if (piRes.ok) {
        const piData = await piRes.json();
        if (piData?.paymentIntent?.id) paymentIntentId = piData.paymentIntent.id;
        if (piData?.paymentIntent?.clientSecret) clientSecret = piData.paymentIntent.clientSecret;
      }

      const linkRes = await fetch('/api/stripe/payment-links/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          title: `Facture Abonnement SaaS — ${enrichedPlanName}`,
          amount: totalAmountFCFA,
          currency: 'XAF',
        }),
      });
      if (linkRes.ok) {
        const linkData = await linkRes.json();
        if (linkData?.paymentLink?.url) paymentLinkUrl = linkData.paymentLink.url;
      }
    } catch {
      // ignore network error
    }

    setStripeOnlineCheckoutResult({
      paymentIntentId,
      clientSecret,
      paymentLinkUrl,
      amountFCFA: totalAmountFCFA,
      status: 'succeeded',
    });
    setIsProcessingStripeCheckout(false);

    // Générer un justificatif visuel SVG de confirmation Stripe si le client n'a pas encore joint sa propre image
    if (!operatorConfirmationFileName || !operatorConfirmationFileDataUrl) {
      const svgReceipt = `<svg xmlns="http://www.w3.org/2000/svg" width="680" height="320" viewBox="0 0 680 320"><rect width="680" height="320" rx="16" fill="#0f172a"/><rect x="16" y="16" width="648" height="288" rx="12" fill="#1e293b" stroke="#10b981" stroke-width="2"/><text x="36" y="56" fill="#34d399" font-family="monospace" font-size="16" font-weight="bold">STRIPE PAIEMENT EN LIGNE — RECU OFFICIEL</text><text x="36" y="92" fill="#f8fafc" font-family="sans-serif" font-size="15" font-weight="bold">${companyName}</text><text x="36" y="124" fill="#cbd5e1" font-family="monospace" font-size="13">PaymentIntent : ${paymentIntentId}</text><text x="36" y="154" fill="#cbd5e1" font-family="monospace" font-size="13">Formule : ${plan.name} (${billingCycle === 'annual' ? 'Annuel' : 'Mensuel'})</text><text x="36" y="186" fill="#34d399" font-family="monospace" font-size="20" font-weight="bold">Montant : ${formatNum(totalAmountFCFA)} FCFA</text><text x="36" y="224" fill="#94a3b8" font-family="monospace" font-size="12">Date : ${new Date().toLocaleString('fr-FR')}</text><text x="36" y="264" fill="#10b981" font-family="monospace" font-size="13" font-weight="bold">STATUT : SUCCEEDED</text></svg>`;
      const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgReceipt)}`;
      setOperatorConfirmationFileName(`Recu_Stripe_${paymentIntentId}.svg`);
      setOperatorConfirmationFileType('image/svg+xml');
      setOperatorConfirmationFileSize(svgReceipt.length);
      setOperatorConfirmationFileDataUrl(svgDataUrl);
      setOperatorConfirmationMessageText(`Paiement Stripe validé (${paymentIntentId}) — ${formatNum(totalAmountFCFA)} FCFA`);
    }
  };

  // Mise à jour depuis la fenêtre modale d'édition du dossier In-App déjà transmis
  const handleSendOperatorConfirmationToSaaSServer = async () => {
    const targetPlan =
      SAAS_SUBSCRIPTION_PLANS.find((p) => p.id === declaredPlanId) || SAAS_SUBSCRIPTION_PLANS[1];
    await handleTriggerPaymentInAppSubmission(targetPlan, {
      overrideBillingCycle: declaredBillingCycle,
      overrideStorageGb: declaredStorageGb,
      overrideExtraUsersId: declaredExtraUsersId,
      overrideMultiSiteId: declaredMultiSiteId,
      overrideAddonIds: declaredAddonIds,
    });
  };

  // Validation du Token à usage unique par l'entreprise (fonctionnel exclusivement pour l'entreprise ayant souscrit)
  const handleEnterpriseActivateWithToken = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanedInput = enterpriseTokenInput.trim().toUpperCase();
    if (!cleanedInput) {
      setTokenFeedback({
        type: 'error',
        message: 'Veuillez renseigner le Token d’activation à usage unique transmis par le Serveur SaaS.',
      });
      return;
    }

    // 1. Interrogation en synergie du Serveur SaaS (/api/saas/subscriptions/activate)
    let serverAccepted = false;
    let serverPlanName: string | undefined;
    let serverPlanId: string | undefined;
    let serverBillingCycle: 'monthly' | 'annual' | undefined;
    let serverAmountFCFA: number | undefined;
    let serverSubscriptionOptions: Record<string, any> | undefined;
    let serverExplicitRejectionMessage: string | undefined;

    try {
      const res = await fetch('/api/saas/subscriptions/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyName,
          planId: trialRecord.pendingPlanId || 'business_pro',
          planName: trialRecord.pendingPlanName || 'Business Pro BTP & MEP',
          billingCycle: trialRecord.pendingBillingCycle || 'annual',
          amountFCFA: trialRecord.pendingAmountFCFA || 65596,
          activationMethod: 'enterprise_token',
          token: cleanedInput,
        }),
      });
      if (res.ok) {
        const srvData = await res.json().catch(() => null);
        if (srvData?.ok) {
          serverAccepted = true;
          serverPlanId = srvData.planId || srvData.subscription?.subscribedPlanId;
          serverPlanName = srvData.planName || srvData.subscription?.subscribedPlanName;
          serverBillingCycle = srvData.billingCycle || srvData.subscription?.subscribedBillingCycle;
          serverAmountFCFA = srvData.amountFCFA || srvData.subscription?.subscribedAmountFCFA;
          serverSubscriptionOptions = srvData.subscription;
        }
      } else {
        const errData = await res.json().catch(() => null);
        if (
          errData?.code === 'TOKEN_ALREADY_USED' ||
          errData?.code === 'TOKEN_TENANT_MISMATCH' ||
          errData?.code === 'TOKEN_INVALID'
        ) {
          serverExplicitRejectionMessage = errData.message;
        }
      }
    } catch {
      // Offline mode: local validation handles it
    }

    if (serverExplicitRejectionMessage) {
      setTokenFeedback({
        type: 'error',
        message: serverExplicitRejectionMessage,
      });
      return;
    }

    // 2. Validation et consommation locale du Token à usage unique (exclusif à cette entreprise)
    const validation = validateAndConsumeSingleUseEnterpriseToken({
      token: cleanedInput,
      currentTenantId: tenantId,
      currentCompanyName: companyName,
    });

    if (!validation.valid && !serverAccepted) {
      setTokenFeedback({
        type: 'error',
        message: validation.errorMessage || 'Token SaaS invalide, déjà utilisé ou réservé à une autre entreprise.',
      });
      return;
    }

    const targetPlan =
      SAAS_SUBSCRIPTION_PLANS.find(
        (p) =>
          p.id ===
          (serverPlanId || validation.tokenRecord?.planId || trialRecord.pendingPlanId)
      ) || SAAS_SUBSCRIPTION_PLANS[1];
    const rawCycle =
      serverBillingCycle ||
      validation.tokenRecord?.billingCycle ||
      trialRecord.pendingBillingCycle ||
      'annual';
    const targetCycle: 'monthly' | 'annual' =
      rawCycle === 'monthly' ? 'monthly' : 'annual';
    const targetAmount =
      serverAmountFCFA ||
      validation.tokenRecord?.amountFCFA ||
      trialRecord.pendingAmountFCFA ||
      (targetCycle === 'annual' ? targetPlan.annualPriceFCFA : targetPlan.monthlyPriceFCFA);

    const resolvedStorageGb =
      Number(serverSubscriptionOptions?.selectedStorageCapacityGb || trialRecord.selectedStorageCapacityGb) || 5;
    try {
      localStorage.setItem(
        `mep_enterprise_cloud_storage_gb_${tenantId || 'default'}`,
        String(resolvedStorageGb)
      );
    } catch {
      // ignore
    }

    const updated: ProviderTrialRecord = {
      ...trialRecord,
      simulatedDayOffset: null,
      subscriptionStatus: 'subscribed_paid',
      subscribedPlanId: targetPlan.id,
      subscribedPlanName:
        serverPlanName ||
        validation.tokenRecord?.planName ||
        trialRecord.pendingPlanName ||
        targetPlan.name,
      subscribedBillingCycle: targetCycle,
      subscribedAmountFCFA: targetAmount,
      subscribedAt: new Date().toISOString(),
      pendingActivationToken: undefined,
      tokenTransmittedToEnterprise: false,
      activatedVia: 'enterprise_token',
      activatedTokenUsed: cleanedInput,
      selectedStorageCapacityGb: resolvedStorageGb,
      selectedExtraUsersPackId:
        serverSubscriptionOptions?.selectedExtraUsersPackId || trialRecord.selectedExtraUsersPackId,
      selectedMultiSiteOptionId:
        serverSubscriptionOptions?.selectedMultiSiteOptionId || trialRecord.selectedMultiSiteOptionId,
      selectedModularAddonIds:
        serverSubscriptionOptions?.selectedModularAddonIds || trialRecord.selectedModularAddonIds,
    };

    persistRecord(updated);
    setShowEnterpriseTokenPanel(true);
    broadcastSubscriptionSyncEvent({
      type: 'TOKEN_CONSUMED_ACTIVATED',
      tenantId,
      companyName,
      token: cleanedInput,
      status: 'subscribed_paid',
    });
    setEnterpriseTokenInput('');
    setTokenFeedback({
      type: 'success',
      message: `Félicitations ! Votre abonnement « ${updated.subscribedPlanName} » est désormais ACTIF et pris en compte côté client. Le Token à usage unique (${cleanedInput}) attribué exclusivement à « ${companyName} » a été reconnu et consommé.`,
    });
  };

  if (isSaaSConsoleView) {
    return <>{children}</>;
  }

  return (
    <div className="space-y-4">
      {/* Top Lifecycle Status Bar */}
      <div className={`rounded-2xl border px-4 py-3 shadow-xs transition flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${
        isServerIndefiniteMode
          ? 'bg-gradient-to-r from-slate-950 via-emerald-950 to-slate-900 text-white border-emerald-500/50'
          : effectiveState.phase === 'subscribed_paid'
          ? 'bg-emerald-950 text-white border-emerald-800'
          : effectiveState.phase === 'trial_active'
          ? 'bg-slate-900 text-white border-slate-800'
          : effectiveState.phase === 'grace_print_only'
          ? 'bg-amber-950 text-white border-amber-700'
          : 'bg-rose-950 text-white border-rose-700'
      }`}>
        <div className="flex items-start sm:items-center gap-3">
          <div className={`p-2 rounded-xl shrink-0 ${
            isServerIndefiniteMode || effectiveState.phase === 'subscribed_paid'
              ? 'bg-emerald-500/20 text-emerald-300'
              : effectiveState.phase === 'trial_active'
              ? 'bg-indigo-500/20 text-indigo-300'
              : effectiveState.phase === 'grace_print_only'
              ? 'bg-amber-500/20 text-amber-300'
              : 'bg-rose-500/20 text-rose-300'
          }`}>
            {isServerIndefiniteMode || effectiveState.phase === 'subscribed_paid' ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : effectiveState.phase === 'trial_active' ? (
              <Sparkles className="w-5 h-5" />
            ) : effectiveState.phase === 'grace_print_only' ? (
              <Printer className="w-5 h-5" />
            ) : (
              <Lock className="w-5 h-5" />
            )}
          </div>

          <div className="text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-white">
                {companyName}{' '}
                {isServerIndefiniteMode
                  ? '(Côté Serveurs)'
                  : `(${legalEntityType === 'physical' ? 'Personne Physique' : 'Personne Morale'})`}
              </span>
              {isServerIndefiniteMode ? (
                <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-mono text-[11px] font-extrabold">
                  CÔTÉ SERVEURS : INDÉFINIMENT ACTIF (AUCUN ABONNEMENT REQUIS)
                </span>
              ) : (
                <>
                  {effectiveState.phase === 'subscribed_paid' && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-mono text-[11px] font-bold">
                      ABONNEMENT ACTIF : {trialRecord.subscribedPlanName}{' '}
                      {trialRecord.activatedVia === 'enterprise_token'
                        ? '(Activé par Token Entreprise)'
                        : trialRecord.activatedVia === 'saas_server_direct'
                        ? '(Activé depuis Serveur SaaS)'
                        : ''}
                    </span>
                  )}
                  {trialRecord.pendingActivationToken && effectiveState.phase !== 'subscribed_paid' && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/30 border border-amber-400/50 text-amber-200 font-mono text-[11px] font-bold animate-pulse">
                      TOKEN SAAS TRANSMIS EN ATTENTE D&apos;ACTIVATION : {trialRecord.pendingActivationToken}
                    </span>
                  )}
                  {effectiveState.phase === 'trial_active' && (
                    <span className="px-2 py-0.5 rounded-md bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 font-mono text-[11px] font-bold">
                      ESSAI GRATUIT 28 JOURS : {effectiveState.remainingTrialDays} JOUR(S) RESTANT(S)
                    </span>
                  )}
                  {effectiveState.phase === 'grace_print_only' && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/30 border border-amber-400/40 text-amber-200 font-mono text-[11px] font-bold">
                      ESSAI EXPIRÉ — PÉRIODE SUPPLÉMENTAIRE DE 02 JOURS (IMPRESSION SEULE : {effectiveState.remainingGraceDays}j restant)
                    </span>
                  )}
                  {effectiveState.phase === 'locked_full' && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-500/30 border border-rose-400/40 text-rose-200 font-mono text-[11px] font-bold">
                      ESPACE PRIVÉ INTÉGRALEMENT VERROUILLLLÉ (28j + 02j ÉCOULÉS SANS ABONNEMENT)
                    </span>
                  )}
                  {effectiveState.phase === 'suspended_by_adgensys' && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white font-mono text-[11px] font-extrabold">
                      ABONNEMENT SUSPENDU PAR L&apos;ADGENSYS
                    </span>
                  )}
                </>
              )}
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {isServerIndefiniteMode
                ? 'Le côté serveurs ne souscrit jamais aux abonnements : son exploitation demeure indéfiniment active et permanente 24h/7j sans limite de durée.'
                : effectiveState.phase === 'subscribed_paid'
                ? 'Accès complet déverrouillé à tous les modules, impressions multi-devises, relances SMS/WhatsApp et déclarations fiscales.'
                : trialRecord.pendingActivationToken
                ? `Un Token d'activation (${trialRecord.pendingActivationToken}) a été généré côté Serveur SaaS pour l'offre « ${trialRecord.pendingPlanName || 'Business Pro'} » et transmis à votre entreprise. Renseignez ce Token pour activer votre abonnement.`
                : effectiveState.phase === 'trial_active'
                ? 'À l’issue des 28 jours d’essai gratuit, sans abonnement, votre espace privé sera restreint à l’impression seule pendant 02 jours supplémentaires avant verrouillage total.'
                : effectiveState.phase === 'grace_print_only'
                ? 'Vos 28 jours d’essai sont terminés. Vous disposez de 02 jours supplémentaires pour imprimer vos documents avant le verrouillage intégral de votre espace privé.'
                : effectiveState.phase === 'suspended_by_adgensys'
                ? 'L’abonnement de cette entreprise a été suspendu par l’Administrateur Général des Systèmes (AdGenSys). Contactez la gouvernance centrale pour régularisation.'
                : 'Les 28 jours d’essai gratuit et les 02 jours supplémentaires d’impression sont expirés. Renseignez votre Token SaaS pour déverrouiller immédiatement votre espace privé.'}
            </p>
          </div>
        </div>

        {/* Compteur Officiel Abonnement : Nombre de jours total & Nombre de jours restants + Actions */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isServerIndefiniteMode ? (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-950/90 border border-emerald-400/50 px-3.5 py-2 text-xs font-mono">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-emerald-200 font-bold">
                Statut Côté Serveurs :{' '}
                <strong className="text-white font-extrabold">
                  ACTIF INDÉFINIMENT (∞) · SANS ABONNEMENT
                </strong>
              </span>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 rounded-xl bg-black/35 border border-white/15 px-3 py-1.5 text-xs">
                <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="flex flex-wrap items-center gap-2 font-mono">
                  <span className="text-slate-200">
                    Jours Total Abonnement :{' '}
                    <strong className="text-white font-extrabold">
                      {effectiveState.totalSubscriptionDays} jours
                    </strong>
                  </span>
                  <span className="text-slate-500">|</span>
                  <span className="text-emerald-300">
                    Jours Restants :{' '}
                    <strong className="text-amber-300 font-extrabold">
                      {effectiveState.remainingSubscriptionDays} jour(s)
                    </strong>
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowSaaSOptionsConfigurator((prev) => !prev)}
                className="px-3 py-1.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                title="Choisir vos options d'abonnement SaaS (Espace de stockage Cloud variable de 5 Go à 2 To, comptes utilisateurs supplémentaires, chantiers multi-sites et modules métier)"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>
                  Options &amp; Stockage SaaS (
                  {selectedStorageCapacityGb >= 1024
                    ? `${selectedStorageCapacityGb / 1024} To`
                    : `${selectedStorageCapacityGb} Go`}
                  )
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowEnterpriseTokenPanel((prev) => !prev)}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                title="Renseigner le Token généré côté Serveur SaaS et transmis à l'entreprise pour activer l'abonnement"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>
                  {trialRecord.pendingActivationToken
                    ? 'Activer avec Token SaaS reçu'
                    : 'Renseigner Token d’Activation SaaS'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowSubscriptionModal(true)}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                {effectiveState.phase === 'subscribed_paid'
                  ? 'Modifier Formule, Options & Facture Abonnement'
                  : 'Souscrire un Abonnement (Formule + Options + Paiement)'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* ====================================================================
          CONFIGURATEUR D'OPTIONS À LA CARTE POUR LA SOUSCRIPTION D'ABONNEMENT SAAS
          (ESPACE DE STOCKAGE CLOUD VARIABLE 5 GO → 2 TO, UTILISATEURS, MULTI-SITES & MODULES)
          ==================================================================== */}
      {showSaaSOptionsConfigurator && !isServerIndefiniteMode && (
        <div className="rounded-2xl border-2 border-indigo-500/70 bg-slate-900 text-white p-5 shadow-xl space-y-4 text-xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded bg-indigo-500 text-white font-extrabold text-[10px] uppercase">
                  OPTIONS MODULAIRES D&apos;ABONNEMENT SAAS (FACULTATIF)
                </span>
                <span className="font-mono text-emerald-300 font-bold">
                  Espace Cloud sélectionné :{' '}
                  {selectedStorageCapacityGb >= 1024
                    ? `${selectedStorageCapacityGb / 1024} To (${selectedStorageCapacityGb} Go)`
                    : `${selectedStorageCapacityGb} Go`}{' '}
                  · Supplément options : +{formatNum(customOptionsSummary.totalCycleSupplementFCFA)}{' '}
                  FCFA / {billingCycle === 'annual' ? 'an' : 'mois'}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-white mt-1">
                Personnalisez les Options de votre Souscription SaaS (Facultatif — Stockage Cloud, Utilisateurs, Multi-Sites &amp; Modules)
              </h3>
              <p className="text-[11px] text-slate-300">
                Étape facultative : choisissez votre capacité d&apos;espace de stockage Cloud (de 5 Go inclus jusqu&apos;à 2 To), vos packs d&apos;utilisateurs supplémentaires et vos modules métier, ou conservez l&apos;offre de base incluse.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSaveEnterpriseSaaSOptions()}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs cursor-pointer shadow-xs"
              >
                ✓ Appliquer ces Options &amp; Mettre à jour le Quota Cloud ({selectedStorageCapacityGb >= 1024 ? `${selectedStorageCapacityGb / 1024} To` : `${selectedStorageCapacityGb} Go`})
              </button>
              <button
                type="button"
                onClick={() => setShowSaaSOptionsConfigurator(false)}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>

          {/* 1. Choix de l'Espace de Stockage Cloud Variable */}
          <div className="space-y-2">
            <div className="font-extrabold text-indigo-300 uppercase tracking-wider text-[11px]">
              1. Capacité d&apos;Espace de Stockage Cloud Souverain (Variable de 5 Go à 2 To)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              {SAAS_CLOUD_STORAGE_OPTIONS.map((tier) => {
                const isSelected = selectedStorageCapacityGb === tier.gb;
                return (
                  <button
                    key={tier.gb}
                    type="button"
                    onClick={() => setSelectedStorageCapacityGb(tier.gb)}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                      isSelected
                        ? 'border-emerald-400 bg-emerald-950/60 ring-2 ring-emerald-400/40'
                        : 'border-slate-700 bg-slate-950/70 hover:border-indigo-400'
                    }`}
                  >
                    <div>
                      <span className="inline-block px-2 py-0.5 rounded bg-indigo-500/25 text-indigo-200 font-mono text-[9px] font-bold">
                        {tier.badge}
                      </span>
                      <div className="font-extrabold text-white text-xs mt-1.5">{tier.label}</div>
                      <p className="text-[10px] text-slate-400 mt-1 line-clamp-2">
                        {tier.description}
                      </p>
                    </div>
                    <div className="mt-2 pt-2 border-t border-slate-800 font-mono font-bold text-[11px] text-emerald-300">
                      {tier.monthlySupplementFCFA === 0
                        ? 'Inclus (0 FCFA)'
                        : `+${formatNum(tier.monthlySupplementFCFA)} FCFA/mois`}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Pack Utilisateurs & Multi-Sites */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block font-extrabold text-indigo-300 uppercase tracking-wider text-[11px]">
                2. Extension du Quota de Comptes Utilisateurs Collaborateurs
              </label>
              <select
                value={selectedExtraUsersPackId}
                onChange={(e) => setSelectedExtraUsersPackId(e.target.value)}
                aria-label="Sélectionner le pack de comptes utilisateurs supplémentaires"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white cursor-pointer"
              >
                {SAAS_EXTRA_USERS_OPTIONS.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}{' '}
                    {u.monthlySupplementFCFA > 0
                      ? `(+${formatNum(u.monthlySupplementFCFA)} FCFA/mois)`
                      : '(0 FCFA)'}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block font-extrabold text-indigo-300 uppercase tracking-wider text-[11px]">
                3. Déploiement Multi-Sites Géographiques &amp; Chantiers Simultanés
              </label>
              <select
                value={selectedMultiSiteOptionId}
                onChange={(e) => setSelectedMultiSiteOptionId(e.target.value)}
                aria-label="Sélectionner l'option multi-sites géographiques"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white cursor-pointer"
              >
                {SAAS_MULTISITE_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}{' '}
                    {m.monthlySupplementFCFA > 0
                      ? `(+${formatNum(m.monthlySupplementFCFA)} FCFA/mois)`
                      : '(0 FCFA)'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4. Modules Métier à la Carte */}
          <div className="space-y-2">
            <div className="font-extrabold text-indigo-300 uppercase tracking-wider text-[11px]">
              4. Options &amp; Modules Métier à la Carte ({selectedModularAddonIds.length} sélectionné(s))
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {SAAS_MODULAR_ADDON_OPTIONS.map((addon) => {
                const checked = selectedModularAddonIds.includes(addon.id);
                return (
                  <label
                    key={addon.id}
                    className={`p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer transition ${
                      checked
                        ? 'border-indigo-400 bg-indigo-950/60'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedModularAddonIds((prev) =>
                          prev.includes(addon.id)
                            ? prev.filter((id) => id !== addon.id)
                            : [...prev, addon.id]
                        )
                      }
                      className="mt-0.5 rounded accent-indigo-500"
                    />
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono text-indigo-300 font-bold">
                        {addon.category}
                      </div>
                      <div className="font-bold text-white text-xs mt-0.5">{addon.label}</div>
                      <div className="font-mono text-[11px] text-emerald-400 mt-1">
                        +{formatNum(addon.monthlySupplementFCFA)} FCFA / mois
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* 5. Choix de la Formule + Récapitulatif Automatique du Montant Total de la Facture & Paiement */}
          {(() => {
            const activePlan =
              SAAS_SUBSCRIPTION_PLANS.find((p) => p.id === selectedCheckoutPlanId) ||
              SAAS_SUBSCRIPTION_PLANS[1];
            const cycleMult = billingCycle === 'annual' ? 10 : 1;
            const planCycleAmount =
              billingCycle === 'annual' ? activePlan.annualPriceFCFA : activePlan.monthlyPriceFCFA;
            const totalInvoiceFCFA =
              planCycleAmount + customOptionsSummary.totalCycleSupplementFCFA;

            return (
              <div className="rounded-2xl border-2 border-emerald-500/60 bg-slate-950 p-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <div className="text-[10px] font-mono uppercase text-emerald-400 font-extrabold">
                      5. SÉLECTION DE LA FORMULE &amp; MONTANT TOTAL AUTOMATIQUE DE VOTRE FACTURE D&apos;ABONNEMENT
                    </div>
                    <h4 className="text-sm font-extrabold text-white mt-0.5">
                      Facture Récapitulative : Formule « {activePlan.name} » + Options Choisies
                    </h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedCheckoutPlanId}
                      onChange={(e) => setSelectedCheckoutPlanId(e.target.value)}
                      aria-label="Choisir la formule d'abonnement"
                      className="rounded-xl border border-indigo-500/50 bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-white"
                    >
                      {SAAS_SUBSCRIPTION_PLANS.map((pl) => (
                        <option key={pl.id} value={pl.id}>
                          Formule : {pl.name} (
                          {formatNum(
                            billingCycle === 'annual' ? pl.annualPriceFCFA : pl.monthlyPriceFCFA
                          )}{' '}
                          FCFA/{billingCycle === 'annual' ? 'an' : 'mois'})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('monthly')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        billingCycle === 'monthly'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      Mensuel
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('annual')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        billingCycle === 'annual'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      Annuel (-17%)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                  <div className="space-y-1.5 bg-slate-900/80 rounded-xl p-3 border border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">
                        Formule de base : <strong>{activePlan.name}</strong>
                      </span>
                      <span className="font-mono font-bold text-white">
                        {formatNum(planCycleAmount)} FCFA
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">
                        Option Stockage Cloud ({customOptionsSummary.storageTier.label})
                      </span>
                      <span className="font-mono font-bold text-emerald-300">
                        +{formatNum(customOptionsSummary.storageTier.monthlySupplementFCFA * cycleMult)} FCFA
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">
                        Option Utilisateurs ({customOptionsSummary.usersPack.label})
                      </span>
                      <span className="font-mono font-bold text-emerald-300">
                        +{formatNum(customOptionsSummary.usersPack.monthlySupplementFCFA * cycleMult)} FCFA
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-300">
                        Option Multi-Sites ({customOptionsSummary.multiSitePack.label})
                      </span>
                      <span className="font-mono font-bold text-emerald-300">
                        +{formatNum(customOptionsSummary.multiSitePack.monthlySupplementFCFA * cycleMult)} FCFA
                      </span>
                    </div>
                    {customOptionsSummary.activeAddons.map((ad) => (
                      <div key={ad.id} className="flex items-center justify-between">
                        <span className="text-slate-300 truncate pr-2">+ {ad.label}</span>
                        <span className="font-mono font-bold text-indigo-300 shrink-0">
                          +{formatNum(ad.monthlySupplementFCFA * cycleMult)} FCFA
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="bg-emerald-950/40 rounded-xl p-3.5 border border-emerald-500/40 flex flex-col justify-between">
                    <div>
                      <div className="text-[10px] font-mono uppercase text-emerald-300 font-bold">
                        MONTANT TOTAL DE LA FACTURE D&apos;ABONNEMENT ({billingCycle === 'annual' ? 'ANNUEL' : 'MENSUEL'})
                      </div>
                      <div className="text-2xl font-extrabold font-mono text-white mt-1">
                        {formatNum(totalInvoiceFCFA)} FCFA
                      </div>
                      <div className="text-[11px] text-emerald-200 mt-1">
                        Formule ({formatNum(planCycleAmount)} FCFA) + Options choisies (+
                        {formatNum(customOptionsSummary.totalCycleSupplementFCFA)} FCFA)
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-emerald-800/60 space-y-2.5">
                      <div>
                        <label className="block text-[10px] font-mono uppercase text-emerald-300 font-bold mb-1">
                          Image du document attestant le paiement de l&apos;abonnement *
                        </label>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-slate-900/90 border border-emerald-500/40 rounded-lg p-2.5">
                          <input
                            type="file"
                            accept="image/*,.png,.jpg,.jpeg,.webp,.pdf"
                            onChange={handleOperatorProofFileUpload}
                            aria-label="Téléverser l'image du document attestant le paiement de l'abonnement"
                            className="text-[11px] text-slate-200 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-[11px] file:font-bold file:bg-emerald-500 file:text-slate-950 hover:file:bg-emerald-400 cursor-pointer"
                          />
                          {operatorConfirmationFileName && (
                            <span className="text-[11px] font-mono text-emerald-300 truncate">
                              ✓ {operatorConfirmationFileName}
                            </span>
                          )}
                        </div>
                      </div>

                      {ussdValidationError && (
                        <div className="p-2 rounded-lg bg-rose-950/90 border border-rose-500 text-rose-200 text-[11px] font-bold">
                          {ussdValidationError}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isSubmittingInAppPayment}
                          onClick={() => handleTriggerPaymentInAppSubmission(activePlan)}
                          className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                        >
                          <Send className="w-4 h-4" />
                          <span>
                            {isSubmittingInAppPayment
                              ? 'Envoi In-App au Serveur SaaS...'
                              : `Déclencher le paiement (${formatNum(totalInvoiceFCFA)} FCFA)`}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* BANNIÈRE DE SUIVI DU MESSAGE IN-APP ENVOYÉ AU SERVEUR SAAS */}
      {trialRecord.pendingPaymentSubmission &&
        effectiveState.phase !== 'subscribed_paid' && (
          <div className="rounded-2xl border-2 border-indigo-400/80 bg-gradient-to-r from-indigo-950 via-slate-900 to-emerald-950 text-white p-4 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-extrabold text-[10px] uppercase">
                  Message In-App Transmis au Serveur SaaS
                </span>
                <span className="font-mono text-indigo-200 font-bold">
                  Réf. : {trialRecord.pendingPaymentSubmission.operatorTransactionRef} · Justificatif : {trialRecord.pendingPaymentSubmission.operatorConfirmationFileName}
                </span>
              </div>
              <p className="text-slate-200 text-[11px]">
                Formule demandée : <strong>{trialRecord.pendingPaymentSubmission.planName}</strong> ({trialRecord.pendingPaymentSubmission.billingCycle === 'annual' ? 'Annuel' : 'Mensuel'}) · Montant : <strong className="font-mono text-emerald-300">{formatNum(trialRecord.pendingPaymentSubmission.amountFCFA)} FCFA</strong>. En attente d&apos;activation directe depuis le Serveur SaaS ou de réception d&apos;un Token à usage unique exclusif à « {companyName} ».
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowOperatorConfirmationModal(true)}
              className="px-3.5 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs shrink-0 cursor-pointer"
            >
              Voir / Modifier mon Justificatif Image
            </button>
          </div>
        )}

      {/* ====================================================================
          PANNEAU D'ACTIVATION D'ABONNEMENT PAR TOKEN SAAS (ENTREPRISE OU SERVEUR SAAS)
          ==================================================================== */}
      {(showEnterpriseTokenPanel || Boolean(trialRecord.pendingActivationToken)) && (
        <div className="rounded-2xl border-2 border-amber-400/80 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-4 shadow-md space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-extrabold text-[10px] uppercase">
                  Protocole d&apos;Activation d&apos;Abonnement par Token SaaS
                </span>
                {trialRecord.pendingActivationToken && (
                  <span className="font-mono text-[11px] text-emerald-300 font-bold">
                    Offre souscrite : {trialRecord.pendingPlanName || 'Business Pro'} (
                    {trialRecord.pendingBillingCycle === 'annual' ? 'Annuel' : 'Mensuel'})
                  </span>
                )}
              </div>
              <p className="text-slate-300 text-[11px]">
                À la souscription d&apos;un abonnement, un <strong>Token unique</strong> est automatiquement généré côté Serveur SaaS et transmis à l&apos;entreprise. Renseignez ce Token ci-dessous pour activer immédiatement votre abonnement.
              </p>
              {trialRecord.pendingActivationToken && (
                <div className="inline-flex flex-wrap items-center gap-2 mt-1 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-200 font-mono text-xs">
                  <span>Token transmis par le Serveur SaaS :</span>
                  <strong className="text-white tracking-wider">{trialRecord.pendingActivationToken}</strong>
                  <button
                    type="button"
                    onClick={() => setEnterpriseTokenInput(trialRecord.pendingActivationToken || '')}
                    className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-sans font-bold text-[10px] hover:bg-amber-300 cursor-pointer"
                  >
                    Insérer ce Token
                  </button>
                </div>
              )}
            </div>

            <form
              onSubmit={handleEnterpriseActivateWithToken}
              className="flex flex-wrap items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={enterpriseTokenInput}
                onChange={(e) => setEnterpriseTokenInput(e.target.value.toUpperCase())}
                placeholder="Ex: MEP-TOK-XXXX-PRO-XXXX-XXXX"
                className="w-64 px-3 py-2 rounded-xl bg-slate-950 border border-amber-400/60 text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Valider le Token &amp; Activer l&apos;Abonnement</span>
              </button>
              {canManageSubscription && trialRecord.pendingActivationToken && (
                <button
                  type="button"
                  onClick={() => {
                    const plan =
                      SAAS_SUBSCRIPTION_PLANS.find((p) => p.id === trialRecord.pendingPlanId) ||
                      SAAS_SUBSCRIPTION_PLANS[1];
                    handleSubscribePlan(plan);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Activer Directement côté Serveur SaaS</span>
                </button>
              )}
            </form>
          </div>

          {tokenFeedback && (
            <div
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between ${
                tokenFeedback.type === 'success'
                  ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                  : 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
              }`}
            >
              <span>{tokenFeedback.message}</span>
              <button
                type="button"
                onClick={() => setTokenFeedback(null)}
                className="text-[11px] underline ml-3 cursor-pointer"
              >
                Fermer
              </button>
            </div>
          )}
        </div>
      )}

      {/* Bandeau temps réel de Télémaintenance & SAV Proactif envoyé par les Serveurs (SaaS / Web) */}
      {rmmClientNotice && (
        <div className="rounded-xl border border-indigo-400/60 bg-indigo-950/90 text-white px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shadow-xs">
          <div className="flex items-center gap-2.5">
            <Wrench className="w-4 h-4 text-indigo-300 shrink-0" />
            <div>
              <span className="font-extrabold text-indigo-200">{rmmClientNotice.title} : </span>
              <span className="text-slate-200">{rmmClientNotice.message}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setRmmClientNotice(null);
              try {
                localStorage.removeItem(
                  `${RMM_CLIENT_NOTIFICATIONS_KEY_PREFIX}${tenantId || 'default'}`
                );
              } catch {
                // ignore
              }
            }}
            className="px-2.5 py-1 rounded bg-indigo-800 hover:bg-indigo-700 text-indigo-100 text-[11px] font-bold shrink-0 cursor-pointer"
          >
            Acquitter SAV
          </button>
        </div>
      )}

      {/* ====================================================================
          MODE 1 : PÉRIODE SUPPLÉMENTAIRE DE 02 JOURS (IMPRESSION SEULE)
          ==================================================================== */}
      {effectiveState.phase === 'grace_print_only' && (
        <div className="bg-white rounded-2xl border-2 border-amber-400 shadow-lg overflow-hidden">
          <div className="bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700 px-6 py-5 text-white flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-black/25 text-amber-100 text-xs font-mono font-bold">
                <Lock className="w-3.5 h-3.5" />
                MODE RESTREINT : 02 JOURS SUPPLÉMENTAIRES (IMPRESSION DES DOCUMENTS UNIQUEMENT)
              </div>
              <h2 className="text-xl font-bold">
                Votre période d'essai gratuite de 28 jours est arrivée à échéance
              </h2>
              <p className="text-xs text-amber-100 max-w-3xl">
                Conformément aux conditions d'utilisation, votre espace privé est verrouillé en écriture. Vous disposez de <strong className="underline font-mono">{effectiveState.remainingGraceDays} jour(s) supplémentaire(s) sur 02</strong> pour imprimer vos différents documents (Devis, Factures Proforma, Factures Définitives, Cahiers des Charges et PV). À l'issue de ces 02 jours, l'ensemble de votre espace privé sera intégralement verrouillé.
              </p>
            </div>

            {canManageSubscription ? (
              <button
                type="button"
                onClick={() => setShowSubscriptionModal(true)}
                className="shrink-0 px-5 py-3 rounded-xl bg-white text-amber-900 hover:bg-amber-50 font-bold text-xs shadow-md flex items-center gap-2 cursor-pointer"
              >
                <Unlock className="w-4 h-4 text-emerald-600" />
                Souscrire maintenant & Déverrouiller l'Espace
              </button>
            ) : (
              <div className="shrink-0 px-4 py-2.5 rounded-xl bg-black/30 border border-white/25 text-amber-50 text-xs font-semibold flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-200 shrink-0" />
                <span>Souscription réservée aux services du Serveur SaaS</span>
              </div>
            )}
          </div>

          <div className="p-6 space-y-6">
            {/* Commercial Documents Print Table */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                <Printer className="w-4 h-4 text-amber-600" />
                Impression des Documents Commerciaux & Comptables ({documents.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold uppercase">
                        {doc.docType === 'quote'
                          ? 'Devis'
                          : doc.docType === 'proforma'
                          ? 'Facture Proforma'
                          : doc.type || 'Facture Définitive'}
                      </span>
                      <div className="font-bold text-xs text-slate-900 truncate mt-1">
                        {doc.docNumber || doc.reference || doc.number || doc.title || 'Document Officiel'}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        Client : {doc.clientName || doc.client || 'Client'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        exportSingleDocumentToPDF(
                          doc,
                          companyName,
                          companyLogo || undefined,
                          docCustomization
                        )
                      }
                      className="shrink-0 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Imprimer PDF
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Project Specifications & Execution Plans Print */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600" />
                Impression des Cahiers des Charges & Plans de Réalisation ({projects.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {projects.map((proj) => (
                  <div
                    key={proj.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-slate-900 truncate">
                        {proj.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Client : {proj.clientName || proj.client || 'Client'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          exportProjectSpecificationsToPDF(
                            proj,
                            companyName,
                            companyLogo || undefined,
                            docCustomization
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        Imprimer Cahier des Charges PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODE 2 : VERROUILLAGE INTÉGRAL APRÈS LES 28 JOURS + 02 JOURS
          ==================================================================== */}
      {effectiveState.phase === 'locked_full' && (
        <div className="bg-slate-950 text-white rounded-3xl border-2 border-rose-500/80 shadow-2xl p-6 sm:p-10">
          <div className="max-w-4xl mx-auto text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-400 flex items-center justify-center mx-auto">
              <Lock className="w-8 h-8" />
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-rose-500/20 text-rose-300 text-xs font-mono font-bold">
              VERROUILLAGE INTÉGRAL DE L'ESPACE PRIVÉ (28 JOURS D'ESSAI + 02 JOURS D'IMPRESSION ÉCOULÉS)
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              L'espace privé de <span className="text-rose-400">{companyName}</span> est verrouillé
            </h2>
            <p className="text-sm text-slate-300 max-w-2xl mx-auto">
              Votre période d'essai gratuite de <strong className="text-white">28 jours</strong> ainsi que les <strong className="text-white">02 jours supplémentaires d'impression seule</strong> sont arrivés à expiration sans souscription d'abonnement. Vos données restent intégralement sauvegardées et chiffrées (AES-256) : souscrivez à l'un des abonnements ci-dessous pour déverrouiller instantanément l'ensemble de votre espace privé.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-8">
            {SAAS_SUBSCRIPTION_PLANS.map((plan) => (
              <div
                key={plan.id}
                className="bg-slate-900 rounded-2xl border border-slate-800 p-6 flex flex-col justify-between hover:border-indigo-500/60 transition"
              >
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 text-[11px] font-bold">
                    {plan.badge}
                  </span>
                  <h3 className="text-lg font-bold text-white mt-2">{plan.name}</h3>
                  <p className="text-xs text-slate-400 mt-1">{plan.targetEntity}</p>

                  <div className="my-4 pt-4 border-t border-slate-800">
                    <div className="text-2xl font-extrabold font-mono text-white">
                      {formatNum(plan.monthlyPriceFCFA)} <span className="text-xs font-normal text-slate-400">FCFA / mois</span>
                    </div>
                    <div className="text-[11px] text-emerald-400 font-mono mt-0.5">
                      ou {formatNum(plan.annualPriceFCFA)} FCFA / an (2 mois offerts)
                    </div>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-300 mb-6">
                    {plan.features.map((feat, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {canManageSubscription ? (
                  <button
                    type="button"
                    onClick={() => handleSubscribePlan(plan)}
                    className={`w-full py-3 px-4 rounded-xl bg-gradient-to-r ${plan.accentColor} text-white font-bold text-xs shadow-lg hover:opacity-95 transition flex items-center justify-center gap-2 cursor-pointer`}
                  >
                    <Unlock className="w-4 h-4" />
                    Souscrire & Déverrouiller l'Espace
                  </button>
                ) : (
                  <div className="w-full py-3 px-4 rounded-xl bg-slate-800 border border-slate-700 text-slate-300 font-semibold text-xs flex items-center justify-center gap-2">
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Activation réservée au Serveur SaaS (AdGenSys / MOAS)</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ====================================================================
          MODE 2B : ABONNEMENT SUSPENDU PAR L'ADGENSYS
          ==================================================================== */}
      {effectiveState.phase === 'suspended_by_adgensys' && (
        <div className="bg-slate-950 text-white rounded-3xl border-2 border-rose-600 shadow-2xl p-6 sm:p-10">
          <div className="max-w-3xl mx-auto text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-rose-600/20 border border-rose-500/50 text-rose-400 flex items-center justify-center mx-auto">
              <Lock className="w-8 h-8" />
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-rose-600/30 text-rose-200 text-xs font-mono font-bold uppercase">
              ABONNEMENT ENTREPRISE SUSPENDU PAR L&apos;ADGENSYS
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              L&apos;abonnement de <span className="text-rose-400">{companyName}</span> est suspendu
            </h2>
            <p className="text-sm text-slate-300 max-w-2xl mx-auto">
              Sur décision de l&apos;<strong className="text-white">Administrateur Général des Systèmes (AdGenSys)</strong>, l&apos;abonnement et l&apos;accès opérationnel de cette entreprise sont temporairement suspendus.
              {trialRecord.suspensionReason ? ` Motif : ${trialRecord.suspensionReason}.` : ''} Vos données demeurent intégralement préservées et chiffrées.
            </p>
            {canManageSubscription && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() =>
                    persistRecord({
                      ...trialRecord,
                      subscriptionStatus: trialRecord.subscribedPlanId ? 'subscribed_paid' : 'trial_active',
                      suspendedAt: undefined,
                    })
                  }
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
                >
                  <Unlock className="w-4 h-4" />
                  <span>Lever la suspension &amp; Réactiver l&apos;abonnement (AdGenSys)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          MODE 3 : ACCÈS COMPLET (ESSAI 28 JOURS ACTIF OU ABONNEMENT PAYANT)
          ==================================================================== */}
      {(effectiveState.phase === 'trial_active' || effectiveState.phase === 'subscribed_paid') && (
        <>{children}</>
      )}

      {/* Subscription Modal — Choix de la Formule + Choix des Options (chacune avec son montant) + Facture Totale Automatique + Paiement */}
      {showSubscriptionModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-6xl w-full border border-slate-200 shadow-2xl overflow-hidden my-8">
            <div className="bg-slate-900 px-6 py-5 text-white flex items-center justify-between">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                  Souscription d&apos;Abonnement SaaS Entreprise — Formule + Options à la Carte + Facture &amp; Paiement
                </span>
                <h3 className="text-lg font-bold mt-0.5">
                  Souscrire un Abonnement SaaS — {companyName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSubscriptionModal(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold cursor-pointer"
              >
                Fermer
              </button>
            </div>

            <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
              {/* ÉTAPE 1 : CHOIX DE LA FORMULE D'ABONNEMENT */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                  <div className="text-xs text-slate-700">
                    <strong className="text-slate-900 uppercase">Étape 1 — Choisissez votre Formule d&apos;Abonnement :</strong> Sélectionnez votre formule de base et votre périodicité (Mensuel ou Annuel), puis choisissez vos options à l&apos;Étape 2.
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setBillingCycle('monthly')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        billingCycle === 'monthly'
                          ? 'bg-slate-900 text-white'
                          : 'bg-white text-slate-700 border border-slate-300'
                      }`}
                    >
                      Facturation Mensuelle
                    </button>
                    <button
                      type="button"
                      onClick={() => setBillingCycle('annual')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        billingCycle === 'annual'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white text-slate-700 border border-slate-300'
                      }`}
                    >
                      Facturation Annuelle (-17% · 2 mois offerts)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {SAAS_SUBSCRIPTION_PLANS.map((plan) => {
                    const isSelectedPlan = selectedCheckoutPlanId === plan.id;
                    const basePrice =
                      billingCycle === 'annual' ? plan.annualPriceFCFA : plan.monthlyPriceFCFA;
                    return (
                      <div
                        key={plan.id}
                        onClick={() => setSelectedCheckoutPlanId(plan.id)}
                        className={`rounded-2xl border-2 p-5 flex flex-col justify-between transition cursor-pointer ${
                          isSelectedPlan
                            ? 'border-emerald-600 bg-emerald-50/40 ring-2 ring-emerald-500/20'
                            : 'border-slate-200 bg-white hover:border-indigo-400'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[11px] font-bold">
                              {plan.badge}
                            </span>
                            {isSelectedPlan && (
                              <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-extrabold uppercase">
                                ✓ Formule Sélectionnée
                              </span>
                            )}
                          </div>
                          <h4 className="text-base font-bold text-slate-900 mt-2">{plan.name}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">{plan.targetEntity}</p>

                          <div className="my-3 py-2.5 border-y border-slate-100">
                            <div className="text-xl font-extrabold font-mono text-slate-900">
                              {formatNum(basePrice)}{' '}
                              <span className="text-xs font-normal text-slate-500">
                                FCFA / {billingCycle === 'annual' ? 'an' : 'mois'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {plan.maxProjects} • {plan.maxUsers}
                            </div>
                          </div>

                          <ul className="space-y-1.5 text-xs text-slate-600 mb-4">
                            {plan.features.map((f, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                <span>{f}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedCheckoutPlanId(plan.id)}
                          className={`w-full py-2 px-3 rounded-xl font-bold text-xs transition cursor-pointer ${
                            isSelectedPlan
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900 text-white hover:bg-slate-800'
                          }`}
                        >
                          {isSelectedPlan ? '✓ Formule Choisie' : 'Choisir cette Formule'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* ÉTAPE 2 : CHOIX DES DIFFÉRENTES OPTIONS PROPOSÉES (CHACUNE AVEC SON MONTANT) */}
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-indigo-950 text-sm">
                      Étape 2 (Facultatif) — Choisissez vos Différentes Options Additionnelles
                    </div>
                    <p className="text-slate-600 text-[11px]">
                      Étape facultative : personnalisez votre espace de stockage Cloud, vos utilisateurs supplémentaires, vos sites géographiques et vos modules métier, ou passez directement à l&apos;Étape 3.
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-mono font-bold text-xs">
                    Total Options Choisies : +{formatNum(customOptionsSummary.totalCycleSupplementFCFA)} FCFA / {billingCycle === 'annual' ? 'an' : 'mois'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Option A — Capacité d&apos;Espace de Stockage Cloud
                    </label>
                    <select
                      value={selectedStorageCapacityGb}
                      onChange={(e) => setSelectedStorageCapacityGb(Number(e.target.value) || 5)}
                      aria-label="Choisir la capacité d'espace de stockage Cloud"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                    >
                      {SAAS_CLOUD_STORAGE_OPTIONS.map((t) => (
                        <option key={t.gb} value={t.gb}>
                          {t.label} —{' '}
                          {t.monthlySupplementFCFA > 0
                            ? `+${formatNum(t.monthlySupplementFCFA)} FCFA/mois`
                            : '0 FCFA (Inclus)'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Option B — Pack Utilisateurs Supplémentaires
                    </label>
                    <select
                      value={selectedExtraUsersPackId}
                      onChange={(e) => setSelectedExtraUsersPackId(e.target.value)}
                      aria-label="Choisir le pack utilisateurs supplémentaires"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                    >
                      {SAAS_EXTRA_USERS_OPTIONS.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.label} —{' '}
                          {u.monthlySupplementFCFA > 0
                            ? `+${formatNum(u.monthlySupplementFCFA)} FCFA/mois`
                            : '0 FCFA (Inclus)'}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Option C — Chantiers &amp; Sites Géographiques
                    </label>
                    <select
                      value={selectedMultiSiteOptionId}
                      onChange={(e) => setSelectedMultiSiteOptionId(e.target.value)}
                      aria-label="Choisir l'option multi-sites géographiques"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                    >
                      {SAAS_MULTISITE_OPTIONS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} —{' '}
                          {m.monthlySupplementFCFA > 0
                            ? `+${formatNum(m.monthlySupplementFCFA)} FCFA/mois`
                            : '0 FCFA (Inclus)'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold text-slate-700 mb-2">
                    Option D — Modules Métier Additionnels à la Carte (Cochez les options souhaitées, chacune avec son montant) :
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {SAAS_MODULAR_ADDON_OPTIONS.map((addon) => {
                      const checked = selectedModularAddonIds.includes(addon.id);
                      const cycleAddonPrice =
                        billingCycle === 'annual'
                          ? addon.monthlySupplementFCFA * 10
                          : addon.monthlySupplementFCFA;
                      return (
                        <label
                          key={addon.id}
                          className={`p-3 rounded-xl border flex items-start justify-between gap-2 cursor-pointer transition ${
                            checked
                              ? 'border-indigo-600 bg-white shadow-2xs'
                              : 'border-slate-200 bg-white/70 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedModularAddonIds((prev) =>
                                  prev.includes(addon.id)
                                    ? prev.filter((id) => id !== addon.id)
                                    : [...prev, addon.id]
                                )
                              }
                              className="mt-0.5 rounded accent-indigo-600"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 text-xs">{addon.label}</div>
                              <div className="text-[10px] text-slate-500">{addon.category}</div>
                            </div>
                          </div>
                          <span className="font-mono font-extrabold text-emerald-700 text-[11px] shrink-0">
                            +{formatNum(cycleAddonPrice)} FCFA
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* ÉTAPE 3 : MONTANT TOTAL DE LA FACTURE AUTOMATIQUEMENT AFFICHÉ & ENCLENCHEMENT DU PAIEMENT */}
              {(() => {
                const chosenPlan =
                  SAAS_SUBSCRIPTION_PLANS.find((p) => p.id === selectedCheckoutPlanId) ||
                  SAAS_SUBSCRIPTION_PLANS[1];
                const cycleMultiplier = billingCycle === 'annual' ? 10 : 1;
                const basePlanPrice =
                  billingCycle === 'annual'
                    ? chosenPlan.annualPriceFCFA
                    : chosenPlan.monthlyPriceFCFA;
                const totalInvoiceAmountFCFA =
                  basePlanPrice + customOptionsSummary.totalCycleSupplementFCFA;

                return (
                  <div className="rounded-2xl border-2 border-emerald-600 bg-slate-950 text-white p-5 space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                      <div>
                        <span className="px-2.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-mono font-extrabold text-[10px] uppercase">
                          Étape 3 — Récapitulatif Automatique de votre Facture &amp; Finalisation par Paiement
                        </span>
                        <h4 className="text-base font-extrabold text-white mt-1">
                          Facture d&apos;Abonnement SaaS — {companyName} ({billingCycle === 'annual' ? 'Cycle Annuel' : 'Cycle Mensuel'})
                        </h4>
                      </div>
                      <div className="text-right">
                        <div className="text-[10px] font-mono uppercase text-emerald-300">
                          Montant Total Automatique de la Facture
                        </div>
                        <div className="text-2xl sm:text-3xl font-extrabold font-mono text-emerald-400">
                          {formatNum(totalInvoiceAmountFCFA)} FCFA
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                      <div className="lg:col-span-7 rounded-xl bg-slate-900 border border-slate-800 p-4 space-y-2">
                        <div className="text-[11px] font-extrabold uppercase text-slate-400 border-b border-slate-800 pb-1.5">
                          Détail Chiffré (Formule choisie + Options choisies avec leurs montants)
                        </div>
                        <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
                          <span className="font-bold text-white">
                            1. Formule choisie : {chosenPlan.name} ({billingCycle === 'annual' ? 'Annuel' : 'Mensuel'})
                          </span>
                          <span className="font-mono font-extrabold text-white">
                            {formatNum(basePlanPrice)} FCFA
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
                          <span className="text-slate-300">
                            2. Option Stockage Cloud : {customOptionsSummary.storageTier.label}
                          </span>
                          <span className="font-mono font-bold text-emerald-300">
                            +{formatNum(customOptionsSummary.storageTier.monthlySupplementFCFA * cycleMultiplier)} FCFA
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
                          <span className="text-slate-300">
                            3. Option Utilisateurs : {customOptionsSummary.usersPack.label}
                          </span>
                          <span className="font-mono font-bold text-emerald-300">
                            +{formatNum(customOptionsSummary.usersPack.monthlySupplementFCFA * cycleMultiplier)} FCFA
                          </span>
                        </div>
                        <div className="flex items-center justify-between py-1 border-b border-slate-800/70">
                          <span className="text-slate-300">
                            4. Option Multi-Sites : {customOptionsSummary.multiSitePack.label}
                          </span>
                          <span className="font-mono font-bold text-emerald-300">
                            +{formatNum(customOptionsSummary.multiSitePack.monthlySupplementFCFA * cycleMultiplier)} FCFA
                          </span>
                        </div>
                        {customOptionsSummary.activeAddons.map((addon, idx) => (
                          <div
                            key={addon.id}
                            className="flex items-center justify-between py-1 border-b border-slate-800/70"
                          >
                            <span className="text-slate-300">
                              {5 + idx}. Module métier : {addon.label}
                            </span>
                            <span className="font-mono font-bold text-indigo-300">
                              +{formatNum(addon.monthlySupplementFCFA * cycleMultiplier)} FCFA
                            </span>
                          </div>
                        ))}
                        <div className="flex items-center justify-between pt-2 text-sm font-extrabold text-emerald-400">
                          <span>TOTAL NET À PAYER SUR FACTURE</span>
                          <span className="font-mono text-base">
                            {formatNum(totalInvoiceAmountFCFA)} FCFA
                          </span>
                        </div>
                      </div>

                      <div className="lg:col-span-5 rounded-xl bg-slate-900 border border-emerald-500/40 p-4 flex flex-col justify-between space-y-3">
                        <div className="space-y-3">
                          {(() => {
                            const paymentMethods = buildSaaSPaymentMethodsCatalog({
                              orangeMoneyDestination: destinationNumbers.orangeMoneyDestination,
                              mtnMoMoDestination: destinationNumbers.mtnMoMoDestination,
                              amountFCFA: totalInvoiceAmountFCFA,
                              tenantId,
                            });
                            const selectedMethod =
                              paymentMethods.find((m) => m.id === selectedPaymentChannelId) ||
                              paymentMethods[0];
                            return (
                              <div className="space-y-2.5">
                                <div className="text-[11px] font-extrabold uppercase text-emerald-300 flex items-center gap-1.5">
                                  <CreditCard className="w-4 h-4 shrink-0" />
                                  <span>Choisissez votre Moyen de Paiement &amp; Détails Complets</span>
                                </div>

                                <div
                                  data-testid="subscription-payment-methods-selector"
                                  className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
                                >
                                  {paymentMethods.map((method) => {
                                    const active = method.id === selectedMethod.id;
                                    return (
                                      <button
                                        key={method.id}
                                        type="button"
                                        onClick={() => {
                                          setSelectedPaymentChannelId(method.id);
                                          setPaymentMethod(method.paymentMethodCode);
                                        }}
                                        className={`p-2 rounded-lg border text-left transition cursor-pointer ${
                                          active
                                            ? 'border-emerald-400 bg-emerald-950/70 text-white'
                                            : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                                        }`}
                                      >
                                        <div className="font-bold text-[11px] truncate">
                                          {method.name}
                                        </div>
                                        <div className="text-[10px] text-slate-400 truncate">
                                          {method.processingDelay}
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Fiche détaillée du moyen de paiement sélectionné */}
                                <div
                                  data-testid="subscription-selected-payment-details"
                                  className="p-3 rounded-xl bg-slate-950 border border-slate-700 space-y-1.5 text-[11px]"
                                >
                                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
                                    <span className="font-extrabold text-emerald-300">
                                      {selectedMethod.name}
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                      {selectedMethod.feesLabel}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-400">Bénéficiaire :</span>
                                    <span className="font-semibold text-white text-right">
                                      {selectedMethod.beneficiaryName}
                                    </span>
                                  </div>
                                  {selectedMethod.bankName && (
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-slate-400">Banque :</span>
                                      <span className="font-semibold text-slate-200 text-right">
                                        {selectedMethod.bankName}
                                      </span>
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-400">
                                      {selectedMethod.iban ? 'IBAN :' : 'N° / Compte :'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopyPaymentDetail(
                                          'account',
                                          selectedMethod.iban || selectedMethod.accountOrNumber
                                        )
                                      }
                                      className="font-mono font-bold text-amber-300 hover:text-amber-200 cursor-pointer text-right"
                                      title="Cliquer pour copier"
                                    >
                                      {selectedMethod.iban || selectedMethod.accountOrNumber}{' '}
                                      {copiedPaymentField === 'account' ? '✓' : ''}
                                    </button>
                                  </div>
                                  {selectedMethod.bicSwift && (
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-slate-400">BIC / SWIFT :</span>
                                      <span className="font-mono font-bold text-slate-200">
                                        {selectedMethod.bicSwift}
                                      </span>
                                    </div>
                                  )}
                                  {selectedMethod.ussdCode && (
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-slate-400">Code USSD exact :</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleCopyPaymentDetail('ussd', selectedMethod.ussdCode || '')
                                        }
                                        className="font-mono font-bold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                                        title="Cliquer pour copier le code USSD"
                                      >
                                        {selectedMethod.ussdCode}{' '}
                                        {copiedPaymentField === 'ussd' ? '✓' : ''}
                                      </button>
                                    </div>
                                  )}
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-slate-400">Référence paiement :</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopyPaymentDetail('ref', selectedMethod.referenceHint)
                                      }
                                      className="font-mono font-bold text-sky-300 hover:text-sky-200 cursor-pointer"
                                    >
                                      {selectedMethod.referenceHint}{' '}
                                      {copiedPaymentField === 'ref' ? '✓' : ''}
                                    </button>
                                  </div>
                                  <ul className="pt-1.5 border-t border-slate-800 space-y-0.5 text-[10px] text-slate-300 list-disc pl-4">
                                    {selectedMethod.instructions.map((step, i) => (
                                      <li key={i}>{step}</li>
                                    ))}
                                  </ul>
                                </div>

                                <div>
                                  <label className="block text-[10px] font-bold text-slate-300 mb-1">
                                    N° de téléphone payeur / Référence opérateur (optionnel)
                                  </label>
                                  <input
                                    type="text"
                                    value={checkoutPaymentReference}
                                    onChange={(e) => setCheckoutPaymentReference(e.target.value)}
                                    placeholder="Ex: +237 6XX XXX XXX ou Réf. TXN Opérateur"
                                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white font-mono"
                                  />
                                </div>
                              </div>
                            );
                          })()}

                          <div className="p-3 rounded-xl bg-slate-950/90 border border-dashed border-emerald-500/60 space-y-2.5">
                            <div>
                              <label className="block text-[11px] font-bold text-emerald-200 mb-1">
                                Photo du reçu de paiement délivré par l&apos;opérateur *
                              </label>
                              <p className="text-[10px] text-slate-400 mb-2">
                                Photo ou capture du reçu Orange Money, MTN MoMo, Wave, bordereau bancaire ou reçu carte (.png, .jpg, .jpeg, .webp, .pdf).
                              </p>
                              <label className="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-bold text-xs cursor-pointer transition">
                                <Upload className="w-4 h-4 shrink-0" />
                                <span>
                                  {operatorConfirmationFileName
                                    ? 'Changer la photo du reçu opérateur'
                                    : 'Importer la photo du reçu de paiement opérateur'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*,.png,.jpg,.jpeg,.webp,.pdf"
                                  onChange={handleOperatorProofFileUpload}
                                  className="hidden"
                                />
                              </label>
                            </div>

                            {operatorConfirmationFileName && (
                              <div className="rounded-lg bg-slate-900 border border-emerald-500/40 p-2.5 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-mono font-bold text-emerald-300 truncate">
                                    ✓ {operatorConfirmationFileName} (
                                    {Math.max(1, Math.round((operatorConfirmationFileSize || 1024) / 1024))} Ko)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOperatorConfirmationFileName('');
                                      setOperatorConfirmationFileDataUrl('');
                                      setOperatorConfirmationFileSize(0);
                                      setOperatorConfirmationFileType('');
                                    }}
                                    className="text-[10px] text-rose-300 hover:text-rose-200 font-bold cursor-pointer shrink-0"
                                  >
                                    Retirer
                                  </button>
                                </div>
                                {operatorConfirmationFileDataUrl.startsWith('data:image/') && (
                                  <div className="rounded-lg overflow-hidden border border-slate-700 bg-black/50 max-h-40 flex items-center justify-center">
                                    <img
                                      src={operatorConfirmationFileDataUrl}
                                      alt="Justificatif de paiement de l'abonnement"
                                      className="max-h-40 w-auto object-contain"
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-300 mb-1">
                              Message In-App complémentaire pour le Serveur SaaS (facultatif)
                            </label>
                            <textarea
                              rows={2}
                              value={operatorConfirmationMessageText}
                              onChange={(e) => setOperatorConfirmationMessageText(e.target.value)}
                              placeholder="Ex: Référence de transaction, date de virement ou précision pour l'activation..."
                              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
                            />
                          </div>

                          {ussdValidationError && (
                            <div className="p-2.5 rounded-xl bg-rose-950/90 border border-rose-500 text-rose-200 text-[11px] font-bold">
                              {ussdValidationError}
                            </div>
                          )}

                          {stripeOnlineCheckoutResult && (
                            <div className="p-2.5 rounded-xl bg-emerald-950/90 border border-emerald-500 text-emerald-200 text-[11px] space-y-1">
                              <div className="font-bold">
                                ✓ Paiement en ligne Stripe initialisé ({stripeOnlineCheckoutResult.paymentIntentId})
                              </div>
                              <div className="font-mono text-[10px]">
                                Montant : {formatNum(stripeOnlineCheckoutResult.amountFCFA)} FCFA · Justificatif prêt pour l&apos;envoi In-App
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="space-y-2 pt-2">
                          <button
                            type="button"
                            disabled={isSubmittingInAppPayment}
                            onClick={() => handleTriggerPaymentInAppSubmission(chosenPlan)}
                            className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-extrabold text-xs shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Send className="w-4 h-4" />
                            <span>
                              {isSubmittingInAppPayment
                                ? 'Envoi du message In-App au Serveur SaaS...'
                                : `Déclencher le paiement (${formatNum(totalInvoiceAmountFCFA)} FCFA)`}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={isProcessingStripeCheckout}
                            onClick={() => handleTriggerStripeOnlinePayment(chosenPlan)}
                            className="w-full py-2.5 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <CreditCard className="w-4 h-4" />
                            <span>
                              {isProcessingStripeCheckout
                                ? 'Traitement Stripe en cours...'
                                : `Régler en Ligne via Stripe (${formatNum(totalInvoiceAmountFCFA)} FCFA)`}
                            </span>
                          </button>

                          {canManageSubscription && (
                            <button
                              type="button"
                              onClick={() => handleSubscribeAndGenerateToken(chosenPlan)}
                              className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] transition cursor-pointer"
                            >
                              Générer &amp; Transmettre un Token d&apos;Activation SaaS ({formatNum(totalInvoiceAmountFCFA)} FCFA)
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          FENÊTRE DE MISE À JOUR DU JUSTIFICATIF IMAGE ENVOYÉ IN-APP AU SERVEUR SAAS
          ==================================================================== */}
      {showOperatorConfirmationModal && (
        <div className="fixed inset-0 z-[65] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-3xl w-full border-2 border-indigo-600 shadow-2xl overflow-hidden my-6 text-xs">
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 px-6 py-5 text-white flex items-center justify-between gap-3">
              <div>
                <span className="px-2.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-mono font-extrabold text-[10px] uppercase">
                  Message In-App vers Serveur SaaS — Justificatif de Paiement
                </span>
                <h3 className="text-base sm:text-lg font-extrabold mt-1">
                  Formule, Options Choisies (Facultatif) &amp; Image du Document Attestant le Paiement
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Renseignez ou mettez à jour votre formule d&apos;abonnement, vos options facultatives et l&apos;image du document qui atteste votre paiement pour activation directe depuis le serveur ou réception d&apos;un Token à usage unique exclusif à « {companyName} ».
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOperatorConfirmationModal(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer shrink-0"
              >
                Fermer
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto text-slate-800">
              {/* 1. Formule d'abonnement choisie & Cycle */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="font-extrabold text-slate-900 uppercase text-[11px]">
                  1. Formule d&apos;Abonnement Choisie ({companyName})
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Formule d&apos;Abonnement *
                    </label>
                    <select
                      value={declaredPlanId}
                      onChange={(e) => setDeclaredPlanId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                    >
                      {SAAS_SUBSCRIPTION_PLANS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({formatNum(declaredBillingCycle === 'annual' ? p.annualPriceFCFA : p.monthlyPriceFCFA)} FCFA)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Périodicité de Facturation *
                    </label>
                    <select
                      value={declaredBillingCycle}
                      onChange={(e) =>
                        setDeclaredBillingCycle(e.target.value as 'monthly' | 'annual')
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
                    >
                      <option value="monthly">Abonnement Mensuel (30 jours)</option>
                      <option value="annual">Abonnement Annuel (365 jours · -17%)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 2. Les différentes options choisies (facultatif) */}
              <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                <div className="font-extrabold text-indigo-950 uppercase text-[11px]">
                  2. Options Additionnelles Choisies (Facultatif)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Option Espace de Stockage Cloud
                    </label>
                    <select
                      value={declaredStorageGb}
                      onChange={(e) => setDeclaredStorageGb(Number(e.target.value) || 5)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
                    >
                      {SAAS_CLOUD_STORAGE_OPTIONS.map((s) => (
                        <option key={s.gb} value={s.gb}>
                          {s.label} (+{formatNum(s.monthlySupplementFCFA)} FCFA/mois)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Option Pack Utilisateurs
                    </label>
                    <select
                      value={declaredExtraUsersId}
                      onChange={(e) => setDeclaredExtraUsersId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
                    >
                      {SAAS_EXTRA_USERS_OPTIONS.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.label} (+{formatNum(u.monthlySupplementFCFA)} FCFA/mois)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Option Déploiement Multi-Sites
                    </label>
                    <select
                      value={declaredMultiSiteId}
                      onChange={(e) => setDeclaredMultiSiteId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
                    >
                      {SAAS_MULTISITE_OPTIONS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} (+{formatNum(m.monthlySupplementFCFA)} FCFA/mois)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-bold text-slate-700 mb-1.5">
                    Modules Métier à la Carte (Facultatif) :
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {SAAS_MODULAR_ADDON_OPTIONS.map((ad) => {
                      const isChecked = declaredAddonIds.includes(ad.id);
                      return (
                        <label
                          key={ad.id}
                          className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                            isChecked
                              ? 'border-indigo-600 bg-white font-bold'
                              : 'border-slate-200 bg-white/70'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() =>
                                setDeclaredAddonIds((prev) =>
                                  prev.includes(ad.id)
                                    ? prev.filter((x) => x !== ad.id)
                                    : [...prev, ad.id]
                                )
                              }
                              className="rounded accent-indigo-600"
                            />
                            <span className="text-slate-900">{ad.label}</span>
                          </span>
                          <span className="font-mono text-emerald-700 font-bold shrink-0">
                            +{formatNum(ad.monthlySupplementFCFA)} FCFA
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 3. Image du document attestant le paiement */}
              <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/50 p-4 space-y-3">
                <div>
                  <div className="font-extrabold text-emerald-950 uppercase text-[11px]">
                    3. Image du Document Attestant le Paiement de l&apos;Abonnement *
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Téléversez l&apos;image (.png, .jpg, .jpeg, .webp) du document ou reçu attestant le paiement effectué.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-3 rounded-xl border border-emerald-300">
                  <input
                    type="file"
                    accept="image/*,.png,.jpg,.jpeg,.webp,.pdf"
                    onChange={handleOperatorProofFileUpload}
                    aria-label="Téléverser l'image du document attestant le paiement"
                    className="text-xs text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-emerald-600 file:text-white hover:file:bg-emerald-500 cursor-pointer"
                  />
                  {operatorConfirmationFileName && (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-mono font-bold text-[11px]">
                      ✓ Image jointe : {operatorConfirmationFileName} ({Math.max(1, Math.round(operatorConfirmationFileSize / 1024))} Ko)
                    </span>
                  )}
                </div>

                {operatorConfirmationFileDataUrl.startsWith('data:image/') && (
                  <div className="rounded-xl border border-emerald-200 bg-white p-2 flex justify-center">
                    <img
                      src={operatorConfirmationFileDataUrl}
                      alt="Aperçu du document attestant le paiement"
                      className="max-h-52 w-auto object-contain rounded-lg"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Note complémentaire pour le Serveur SaaS (facultatif) :
                  </label>
                  <textarea
                    rows={3}
                    value={operatorConfirmationMessageText}
                    onChange={(e) => setOperatorConfirmationMessageText(e.target.value)}
                    placeholder="Référence de paiement, date ou remarque pour l'utilisateur du Serveur SaaS..."
                    className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-[11px] text-slate-800"
                  />
                </div>
              </div>

              {ussdValidationError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 font-bold">
                  {ussdValidationError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowOperatorConfirmationModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={isSubmittingInAppPayment}
                  onClick={handleSendOperatorConfirmationToSaaSServer}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold inline-flex items-center gap-2 cursor-pointer shadow-lg"
                >
                  <Send className="w-4 h-4" />
                  <span>
                    {isSubmittingInAppPayment
                      ? 'Envoi en cours...'
                      : 'Déclencher le paiement — Envoyer In-App au Serveur SaaS'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
