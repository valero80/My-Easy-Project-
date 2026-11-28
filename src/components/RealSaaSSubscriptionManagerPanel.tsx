import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  FileImage,
  KeyRound,
  Loader2,
  Package,
  RefreshCw,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  Upload,
  XCircle,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import {
  SaaSPaymentChannelId,
  SubscriptionAddonOption,
  SubscriptionPlanOption,
  buildSaaSPaymentMethodsCatalog,
  getSaaSSubscriptionAddons,
  getSaaSSubscriptionPlans,
} from './ProfitabilityAndTrialSuite';
import { AdGenSysSubscriptionCatalogEditor } from './AdGenSysSubscriptionCatalogEditor';

export interface RealSaaSSubscriptionRecord {
  id: string;
  tenantId: string;
  enterpriseName?: string;
  contactEmail?: string;
  planId: string;
  planName: string;
  billingCycle: 'monthly' | 'quarterly' | 'annual';
  amount: number;
  currency: string;
  status: string;
  realPaymentVerified?: boolean;
  subscriptionMode?: string;
  stripeCheckoutSessionId?: string;
  stripeSubscriptionId?: string;
  stripeCustomerId?: string;
  liveCheckoutUrl?: string;
  startDate?: string;
  endDate?: string;
  nextRenewalDate?: string;
}

interface RealSaaSSubscriptionManagerPanelProps {
  tenantId: string;
  enterpriseName: string;
  contactEmail?: string;
  currency: Currency;
  isAdGenSys?: boolean;
  operatorName?: string;
  onRecordAuditTrace?: (action: string, target: string, details: string) => void;
  onTriggerToast: (msg: string) => void;
  onSubscriptionActivated?: () => void;
}

export const RealSaaSSubscriptionManagerPanel: React.FC<RealSaaSSubscriptionManagerPanelProps> = ({
  tenantId,
  enterpriseName,
  contactEmail = '',
  currency,
  isAdGenSys = false,
  operatorName = 'AdGenSys',
  onRecordAuditTrace,
  onTriggerToast,
  onSubscriptionActivated,
}) => {
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'quarterly' | 'annual'>('monthly');
  const [plans, setPlans] = useState<SubscriptionPlanOption[]>(() =>
    getSaaSSubscriptionPlans().filter((p) => p.active !== false)
  );
  const [addons, setAddons] = useState<SubscriptionAddonOption[]>(() =>
    getSaaSSubscriptionAddons().filter((a) => a.active !== false)
  );
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [showAdGenSysEditor, setShowAdGenSysEditor] = useState(false);
  const [subscriptions, setSubscriptions] = useState<RealSaaSSubscriptionRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [submittingPlanId, setSubmittingPlanId] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [stripeConfigured, setStripeConfigured] = useState<boolean | null>(null);
  const [latestCheckoutUrl, setLatestCheckoutUrl] = useState<string>('');
  const [latestPortalUrl, setLatestPortalUrl] = useState<string>('');
  const [customerEmailInput, setCustomerEmailInput] = useState(contactEmail);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  // Sélection du forfait & des moyens de paiement complets + notification In-App Serveur SaaS
  const [selectedPlanIdForPayment, setSelectedPlanIdForPayment] = useState<string>(
    () =>
      getSaaSSubscriptionPlans().find((p) => p.highlighted && p.active !== false)?.id ||
      getSaaSSubscriptionPlans().find((p) => p.active !== false)?.id ||
      'business_pro'
  );
  const [selectedPaymentChannel, setSelectedPaymentChannel] =
    useState<SaaSPaymentChannelId>('orange_money');
  const [liveDestinations, setLiveDestinations] = useState<{
    orangeMoney: string;
    mtnMoMo: string;
  }>({
    orangeMoney: '+237695674932',
    mtnMoMo: '+237679243300',
  });
  const [payerPhoneOrAccount, setPayerPhoneOrAccount] = useState('');
  const [operatorTransactionRef, setOperatorTransactionRef] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [receiptFileType, setReceiptFileType] = useState('');
  const [receiptFileSize, setReceiptFileSize] = useState(0);
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [requestAutoActivation, setRequestAutoActivation] = useState(true);
  const [isTriggeringPayment, setIsTriggeringPayment] = useState(false);
  const [isActivatingToken, setIsActivatingToken] = useState(false);
  const [copiedFieldKey, setCopiedFieldKey] = useState<string | null>(null);
  const [paymentNotificationResult, setPaymentNotificationResult] = useState<{
    submissionId: string;
    autoActivated: boolean;
    issuedActivationToken: string;
    planName: string;
    paymentOperator: string;
    receiptFileName: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    const refreshCatalog = () => {
      setPlans(getSaaSSubscriptionPlans().filter((p) => p.active !== false));
      setAddons(getSaaSSubscriptionAddons().filter((a) => a.active !== false));
    };
    window.addEventListener('mep-subscription-plans-updated', refreshCatalog);
    window.addEventListener('mep-extra-options-pricing-updated', refreshCatalog);
    return () => {
      window.removeEventListener('mep-subscription-plans-updated', refreshCatalog);
      window.removeEventListener('mep-extra-options-pricing-updated', refreshCatalog);
    };
  }, []);

  useEffect(() => {
    fetch('/api/saas/subscriptions/destination-numbers')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.destinationNumbers) {
          setLiveDestinations({
            orangeMoney: data.destinationNumbers.orangeMoney || '+237695674932',
            mtnMoMo: data.destinationNumbers.mtnMoMo || '+237679243300',
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (contactEmail && !customerEmailInput) {
      setCustomerEmailInput(contactEmail);
    }
  }, [contactEmail, customerEmailInput]);

  const effectiveBillingCurrency: Currency =
    currency === 'XOF' || currency === 'XAF' ? currency : 'EUR';

  const isXofFamily =
    effectiveBillingCurrency === 'XOF' || effectiveBillingCurrency === 'XAF';

  const computePlanPrice = (
    plan: SubscriptionPlanOption,
    cycle: 'monthly' | 'quarterly' | 'annual'
  ) => {
    const baseMonthly = isXofFamily
      ? Math.max(0, Number(plan.monthlyPriceFCFA) || 0)
      : Math.max(
          0,
          Number(plan.monthlyPriceEUR) || Math.round((Number(plan.monthlyPriceFCFA) || 0) / 655.957)
        );
    const qDisc = Math.min(80, Math.max(0, Number(plan.quarterlyDiscountPct ?? 10)));
    const aDisc = Math.min(80, Math.max(0, Number(plan.annualDiscountPct ?? 17)));
    if (cycle === 'quarterly') return Math.round(baseMonthly * 3 * (1 - qDisc / 100));
    if (cycle === 'annual') {
      if (isXofFamily && Number(plan.annualPriceFCFA) > 0) {
        return Math.round(Number(plan.annualPriceFCFA));
      }
      return Math.round(baseMonthly * 12 * (1 - aDisc / 100));
    }
    return baseMonthly;
  };

  const computeAddonPrice = (
    addon: SubscriptionAddonOption,
    cycle: 'monthly' | 'quarterly' | 'annual'
  ) => {
    const baseMonthly = isXofFamily
      ? Math.max(0, Number(addon.monthlyPriceFCFA) || 0)
      : Math.max(0, Number(addon.monthlyPriceEUR) || 0);
    if (cycle === 'quarterly') return Math.round(baseMonthly * 3 * 0.9);
    if (cycle === 'annual') {
      return isXofFamily && Number(addon.annualPriceFCFA) > 0
        ? Math.round(Number(addon.annualPriceFCFA))
        : Math.round(baseMonthly * 10);
    }
    return baseMonthly;
  };

  const computeSelectedAddonsExtraForPlan = (
    planId: string,
    cycle: 'monthly' | 'quarterly' | 'annual'
  ) => {
    return addons
      .filter(
        (a) =>
          selectedAddonIds.includes(a.id) && !a.includedInPlanIds.includes(planId)
      )
      .reduce((sum, a) => sum + computeAddonPrice(a, cycle), 0);
  };

  const fetchSubscriptionsAndStatus = useCallback(async () => {
    setIsLoading(true);
    try {
      const [subRes, statusRes] = await Promise.all([
        fetch(`/api/saas/subscriptions/${encodeURIComponent(tenantId)}?currency=${effectiveBillingCurrency}`),
        fetch('/api/integrations/live-status'),
      ]);
      if (subRes.ok) {
        const subData = await subRes.json();
        if (Array.isArray(subData?.subscriptions)) {
          setSubscriptions(subData.subscriptions);
        }
      }
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        setStripeConfigured(Boolean(statusData?.stripe?.configured));
      }
    } catch {
      // ignore network error
    } finally {
      setIsLoading(false);
    }
  }, [tenantId, effectiveBillingCurrency]);

  useEffect(() => {
    void fetchSubscriptionsAndStatus();
  }, [fetchSubscriptionsAndStatus]);

  // Vérification automatique au retour de Stripe Checkout (?saas_checkout_success=1&session_id=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkoutSuccess = params.get('saas_checkout_success');
    const sessionId = params.get('session_id');
    const returnedTenantId = params.get('tenant_id') || tenantId;
    if (checkoutSuccess === '1' && sessionId) {
      fetch('/api/saas/subscriptions/verify-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, tenantId: returnedTenantId }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.ok && data?.verified) {
            setFeedbackBanner({
              type: 'success',
              text: `Paiement Stripe vérifié et abonnement SaaS activé (${data.subscription?.planName || 'Actif'}).`,
            });
            onTriggerToast('Abonnement SaaS réel confirmé et activé via Stripe.');
            onSubscriptionActivated?.();
            void fetchSubscriptionsAndStatus();
          } else {
            setFeedbackBanner({
              type: 'error',
              text: data?.error || 'Impossible de vérifier automatiquement la session Stripe.',
            });
          }
          // Nettoyer les paramètres d'URL sans recharger
          const cleanUrl = window.location.pathname;
          window.history.replaceState({}, document.title, cleanUrl);
        })
        .catch(() => {});
    }
  }, [tenantId, fetchSubscriptionsAndStatus, onTriggerToast, onSubscriptionActivated]);

  const handleSubscribePlan = async (plan: SubscriptionPlanOption) => {
    setSubmittingPlanId(plan.id);
    setFeedbackBanner(null);
    setLatestCheckoutUrl('');
    try {
      const baseAmount = computePlanPrice(plan, billingCycle);
      const addonsExtra = computeSelectedAddonsExtraForPlan(plan.id, billingCycle);
      const amount = baseAmount + addonsExtra;
      const pickedAddonNames = addons
        .filter(
          (a) =>
            selectedAddonIds.includes(a.id) && !a.includedInPlanIds.includes(plan.id)
        )
        .map((a) => a.name);
      const effectivePlanName =
        pickedAddonNames.length > 0
          ? `${plan.name} + ${pickedAddonNames.length} option(s)`
          : plan.name;
      const res = await fetch('/api/saas/subscriptions/real-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          enterpriseName,
          contactEmail: customerEmailInput.trim(),
          planId: plan.id,
          planName: effectivePlanName,
          billingCycle,
          amount,
          currency: effectiveBillingCurrency,
          origin: window.location.origin,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setFeedbackBanner({
          type: 'error',
          text: data?.error || 'Impossible d’initier la souscription SaaS.',
        });
        return;
      }

      if (data.liveCheckoutUrl) {
        setLatestCheckoutUrl(data.liveCheckoutUrl);
        setFeedbackBanner({
          type: 'success',
          text: `Session Stripe Subscription créée (${data.stripeSessionId}). Cliquez sur le bouton ci-dessous pour finaliser le paiement sécurisé sur Stripe.`,
        });
        onTriggerToast('Lien de paiement récurrent Stripe généré avec succès.');
      } else {
        setFeedbackBanner({
          type: 'info',
          text: data.providerError
            ? `Abonnement enregistré en facturation directe (Stripe : ${data.providerError}).`
            : 'Abonnement SaaS activé et enregistré dans le registre serveur. Ajoutez STRIPE_SECRET_KEY côté serveur pour encaisser par carte récurrente Stripe.',
        });
        onTriggerToast(`Abonnement ${plan.name} activé pour ${enterpriseName}.`);
        onSubscriptionActivated?.();
      }
      await fetchSubscriptionsAndStatus();
    } catch {
      setFeedbackBanner({
        type: 'error',
        text: 'Erreur réseau lors de la création de la souscription SaaS.',
      });
    } finally {
      setSubmittingPlanId(null);
    }
  };

  const handleOpenBillingPortal = async (stripeCustomerId?: string) => {
    setPortalLoading(true);
    setFeedbackBanner(null);
    try {
      const res = await fetch('/api/saas/subscriptions/billing-portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          stripeCustomerId,
          returnUrl: window.location.href,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.portalUrl) {
        setFeedbackBanner({
          type: 'error',
          text: data?.error || 'Impossible d’ouvrir le Portail Facturation Stripe.',
        });
        return;
      }
      setLatestPortalUrl(data.portalUrl);
      setFeedbackBanner({
        type: 'success',
        text: 'Session Portail Facturation Stripe prête : ouvrez le lien sécurisé pour gérer cartes, factures et renouvellements.',
      });
    } catch {
      setFeedbackBanner({
        type: 'error',
        text: 'Erreur lors de la connexion au Portail Facturation Stripe.',
      });
    } finally {
      setPortalLoading(false);
    }
  };

  const handleCancelSubscription = async (sub: RealSaaSSubscriptionRecord) => {
    setCancellingId(sub.id);
    try {
      const res = await fetch('/api/saas/subscriptions/cancel-real', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          subscriptionId: sub.id,
          stripeSubscriptionId: sub.stripeSubscriptionId,
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        onTriggerToast(
          data.cancelledOnStripe
            ? 'Abonnement résilié sur Stripe et mis à jour dans le serveur SaaS.'
            : 'Abonnement résilié dans le registre SaaS.'
        );
        await fetchSubscriptionsAndStatus();
      }
    } finally {
      setCancellingId(null);
    }
  };

  const selectedPlanForPayment = useMemo(() => {
    return (
      plans.find((p) => p.id === selectedPlanIdForPayment) ||
      plans.find((p) => p.highlighted) ||
      plans[0] ||
      null
    );
  }, [plans, selectedPlanIdForPayment]);

  const selectedPlanTotalFCFA = useMemo(() => {
    if (!selectedPlanForPayment) return 69000;
    const baseMonthlyFCFA = Math.max(0, Number(selectedPlanForPayment.monthlyPriceFCFA) || 0);
    const qDisc = Math.min(80, Math.max(0, Number(selectedPlanForPayment.quarterlyDiscountPct ?? 10)));
    const aDisc = Math.min(80, Math.max(0, Number(selectedPlanForPayment.annualDiscountPct ?? 17)));
    const planFCFA =
      billingCycle === 'annual'
        ? Number(selectedPlanForPayment.annualPriceFCFA) > 0
          ? Math.round(Number(selectedPlanForPayment.annualPriceFCFA))
          : Math.round(baseMonthlyFCFA * 12 * (1 - aDisc / 100))
        : billingCycle === 'quarterly'
          ? Math.round(baseMonthlyFCFA * 3 * (1 - qDisc / 100))
          : baseMonthlyFCFA;
    const addonsFCFA = addons
      .filter(
        (a) =>
          selectedAddonIds.includes(a.id) &&
          !a.includedInPlanIds.includes(selectedPlanForPayment.id)
      )
      .reduce((sum, a) => {
        const m = Math.max(0, Number(a.monthlyPriceFCFA) || 0);
        if (billingCycle === 'annual') {
          return sum + (Number(a.annualPriceFCFA) > 0 ? Math.round(Number(a.annualPriceFCFA)) : m * 10);
        }
        if (billingCycle === 'quarterly') return sum + Math.round(m * 3 * 0.9);
        return sum + m;
      }, 0);
    return planFCFA + addonsFCFA;
  }, [selectedPlanForPayment, billingCycle, addons, selectedAddonIds]);

  const paymentMethodsCatalog = useMemo(
    () =>
      buildSaaSPaymentMethodsCatalog({
        orangeMoneyDestination: liveDestinations.orangeMoney,
        mtnMoMoDestination: liveDestinations.mtnMoMo,
        amountFCFA: selectedPlanTotalFCFA,
        tenantId,
      }),
    [liveDestinations, selectedPlanTotalFCFA, tenantId]
  );

  const activePaymentMethodDetail = useMemo(
    () =>
      paymentMethodsCatalog.find((m) => m.id === selectedPaymentChannel) ||
      paymentMethodsCatalog[0],
    [paymentMethodsCatalog, selectedPaymentChannel]
  );

  const handleCopyDetailValue = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedFieldKey(key);
    setTimeout(() => setCopiedFieldKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowedMime = [
      'image/png',
      'image/jpeg',
      'image/jpg',
      'image/webp',
      'image/gif',
      'application/pdf',
    ];
    if (!allowedMime.includes(file.type)) {
      setFeedbackBanner({
        type: 'error',
        text: 'Format de reçu non supporté. Utilisez une image (PNG, JPG, WEBP, GIF) ou un PDF.',
      });
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setFeedbackBanner({
        type: 'error',
        text: 'La photo du reçu dépasse la taille maximale autorisée (6 Mo).',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptFileName(file.name);
        setReceiptFileType(file.type);
        setReceiptFileSize(file.size);
        setReceiptDataUrl(reader.result);
        setFeedbackBanner(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleTriggerInAppPaymentNotification = async () => {
    if (!selectedPlanForPayment || !activePaymentMethodDetail) return;
    if (!receiptDataUrl) {
      setFeedbackBanner({
        type: 'error',
        text: 'Veuillez joindre la photo du reçu de paiement délivré par l’opérateur avant de déclencher le paiement.',
      });
      return;
    }
    setIsTriggeringPayment(true);
    setFeedbackBanner(null);
    setPaymentNotificationResult(null);
    try {
      const pickedAddons = addons.filter(
        (a) =>
          selectedAddonIds.includes(a.id) &&
          !a.includedInPlanIds.includes(selectedPlanForPayment.id)
      );
      const effectivePlanName =
        pickedAddons.length > 0
          ? `${selectedPlanForPayment.name} + ${pickedAddons.length} option(s)`
          : selectedPlanForPayment.name;
      const detailsSummary = [
        `Canal : ${activePaymentMethodDetail.name}`,
        `Bénéficiaire : ${activePaymentMethodDetail.beneficiaryName}`,
        `Compte/Numéro : ${activePaymentMethodDetail.accountOrNumber}`,
        activePaymentMethodDetail.iban ? `IBAN : ${activePaymentMethodDetail.iban}` : '',
        activePaymentMethodDetail.bicSwift ? `BIC : ${activePaymentMethodDetail.bicSwift}` : '',
        activePaymentMethodDetail.ussdCode ? `USSD : ${activePaymentMethodDetail.ussdCode}` : '',
        `Motif : ${activePaymentMethodDetail.referenceHint}`,
      ]
        .filter(Boolean)
        .join(' | ');

      const res = await fetch('/api/saas/subscriptions/payment-submission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyName: enterpriseName,
          planId: selectedPlanForPayment.id,
          planName: effectivePlanName,
          billingCycle: billingCycle === 'annual' ? 'annual' : 'monthly',
          amountFCFA: selectedPlanTotalFCFA,
          payerPhoneOrAccount: payerPhoneOrAccount.trim() || customerEmailInput.trim(),
          paymentMethod: activePaymentMethodDetail.paymentMethodCode,
          paymentOperator: activePaymentMethodDetail.operatorLabel,
          paymentMethodDetails: detailsSummary,
          ussdCodeDialed: activePaymentMethodDetail.ussdCode || '',
          selectedModularAddonIds: pickedAddons.map((a) => a.id),
          selectedModularAddonLabels: pickedAddons.map((a) => a.name),
          operatorConfirmationFileName: receiptFileName,
          operatorConfirmationFileType: receiptFileType,
          operatorConfirmationFileSize: receiptFileSize,
          operatorConfirmationFileDataUrl: receiptDataUrl,
          operatorTransactionRef:
            operatorTransactionRef.trim() || activePaymentMethodDetail.referenceHint,
          requestAutoActivation:
            requestAutoActivation || activePaymentMethodDetail.paymentMethodCode === 'stripe_online',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setFeedbackBanner({
          type: 'error',
          text:
            data?.error ||
            'Impossible de transmettre la notification In-App de paiement au Serveur SaaS.',
        });
        return;
      }

      setPaymentNotificationResult({
        submissionId: data.serverNotificationId || data.submission?.id || '',
        autoActivated: Boolean(data.autoActivated),
        issuedActivationToken: String(data.issuedActivationToken || ''),
        planName: effectivePlanName,
        paymentOperator: activePaymentMethodDetail.name,
        receiptFileName,
        message: String(data.message || 'Notification In-App reçue par le Serveur SaaS.'),
      });

      onRecordAuditTrace?.(
        'NOTIFICATION_PAIEMENT_ABONNEMENT_IN_APP',
        effectivePlanName,
        `Moyen : ${activePaymentMethodDetail.name} · Reçu : ${receiptFileName} · ${
          data.autoActivated
            ? 'Abonnement activé automatiquement'
            : `Token unique émis : ${data.issuedActivationToken}`
        }`
      );

      if (data.autoActivated) {
        onTriggerToast(
          `Abonnement « ${effectivePlanName} » activé automatiquement par le Serveur SaaS.`
        );
        onSubscriptionActivated?.();
        await fetchSubscriptionsAndStatus();
      } else {
        onTriggerToast(
          `Notification In-App envoyée : Token unique d'entreprise généré (${data.issuedActivationToken}).`
        );
      }
    } catch {
      setFeedbackBanner({
        type: 'error',
        text: 'Erreur réseau lors de l’envoi de la notification In-App au Serveur SaaS.',
      });
    } finally {
      setIsTriggeringPayment(false);
    }
  };

  const handleActivateWithIssuedToken = async () => {
    if (!paymentNotificationResult?.issuedActivationToken || !selectedPlanForPayment) return;
    setIsActivatingToken(true);
    try {
      const res = await fetch('/api/saas/subscriptions/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyName: enterpriseName,
          planId: selectedPlanForPayment.id,
          planName: paymentNotificationResult.planName,
          billingCycle: billingCycle === 'annual' ? 'annual' : 'monthly',
          amountFCFA: selectedPlanTotalFCFA,
          activationMethod: 'enterprise_token',
          token: paymentNotificationResult.issuedActivationToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setFeedbackBanner({
          type: 'error',
          text: data?.message || 'Échec de l’activation par Token unique.',
        });
        return;
      }
      setPaymentNotificationResult((prev) =>
        prev
          ? {
              ...prev,
              autoActivated: true,
              message: `Token unique validé : l'abonnement « ${prev.planName} » est désormais actif pour ${enterpriseName}.`,
            }
          : prev
      );
      onTriggerToast(`Abonnement activé avec le Token unique de ${enterpriseName}.`);
      onSubscriptionActivated?.();
      await fetchSubscriptionsAndStatus();
    } catch {
      setFeedbackBanner({
        type: 'error',
        text: 'Erreur réseau lors de la validation du Token d’activation.',
      });
    } finally {
      setIsActivatingToken(false);
    }
  };

  const activeSub = subscriptions.find((s) => s.status === 'active');

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>
              Facturation Récurrente Stripe ·{' '}
              {stripeConfigured === true
                ? 'Passerelle Stripe Live active'
                : stripeConfigured === false
                  ? 'Mode facturation directe (configurez STRIPE_SECRET_KEY pour CB récurrente)'
                  : 'Vérification passerelle...'}
            </span>
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            Abonnements SaaS Réels &amp; Portail Client Stripe
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Entreprise cible : <strong className="text-slate-800 dark:text-slate-200">{enterpriseName}</strong> · Devise : {effectiveBillingCurrency}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1 text-xs">
            {(
              [
                { id: 'monthly', label: 'Mensuel' },
                { id: 'quarterly', label: 'Trimestriel (-10%)' },
                { id: 'annual', label: 'Annuel (-20%)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBillingCycle(opt.id)}
                className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  billingCycle === opt.id
                    ? 'bg-slate-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {isAdGenSys && (
            <button
              type="button"
              data-testid="toggle-adgensys-inline-catalog-editor-btn"
              onClick={() => setShowAdGenSysEditor((v) => !v)}
              className={`px-3 py-2 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                showAdGenSysEditor
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'border-blue-300 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>
                {showAdGenSysEditor
                  ? 'Fermer éditeur AdGenSys'
                  : 'Modifier Formules & Options (AdGenSys)'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void fetchSubscriptionsAndStatus()}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {isAdGenSys && showAdGenSysEditor && (
        <AdGenSysSubscriptionCatalogEditor
          isAdGenSys={isAdGenSys}
          operatorName={operatorName}
          onRecordAuditTrace={onRecordAuditTrace}
          onTriggerToast={onTriggerToast}
        />
      )}

      {/* Email de facturation & Portail Stripe */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex-1 max-w-md">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            E-mail de facturation SaaS (reçu Stripe &amp; factures récurrentes)
          </label>
          <input
            type="email"
            value={customerEmailInput}
            onChange={(e) => setCustomerEmailInput(e.target.value)}
            placeholder="finance@entreprise.com"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
          />
        </div>

        {activeSub?.stripeCustomerId && (
          <button
            type="button"
            disabled={portalLoading}
            onClick={() => void handleOpenBillingPortal(activeSub.stripeCustomerId)}
            className="px-4 py-2 rounded-lg border border-blue-600 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            {portalLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" />
            )}
            <span>Portail Facturation Stripe</span>
          </button>
        )}
      </div>

      {feedbackBanner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3 ${
            feedbackBanner.type === 'success'
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
              : feedbackBanner.type === 'error'
                ? 'border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                : 'border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 text-blue-800 dark:text-blue-200'
          }`}
        >
          <span>{feedbackBanner.text}</span>
          <div className="flex items-center gap-2 shrink-0">
            {latestCheckoutUrl && (
              <a
                href={latestCheckoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Payer sur Stripe Checkout</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {latestPortalUrl && (
              <a
                href={latestPortalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Ouvrir le Portail Stripe</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Offres d'Abonnement Réelles (synchronisées avec le catalogue AdGenSys) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plans.map((plan) => {
          const basePrice = computePlanPrice(plan, billingCycle);
          const addonsExtra = computeSelectedAddonsExtraForPlan(plan.id, billingCycle);
          const totalPrice = basePrice + addonsExtra;
          const cycleSuffix =
            billingCycle === 'annual' ? '/ an' : billingCycle === 'quarterly' ? '/ trimestre' : '/ mois';
          const isCurrentActive =
            activeSub?.planId === plan.id ||
            (activeSub?.planName || '').toLowerCase() === plan.name.toLowerCase();

          return (
            <div
              key={plan.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-4 ${
                plan.highlighted
                  ? 'border-blue-600 dark:border-blue-500 bg-blue-50/30 dark:bg-blue-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {plan.name}
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {plan.targetEntity} · {plan.maxUsers} · {plan.maxProjects}
                    </p>
                  </div>
                  {isCurrentActive && (
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                      Actif
                    </span>
                  )}
                </div>

                <div className="font-mono tabular-nums">
                  <span className="text-2xl font-extrabold text-slate-900 dark:text-white">
                    {formatCurrency(totalPrice, effectiveBillingCurrency)}
                  </span>{' '}
                  <span className="text-xs text-slate-500">{cycleSuffix}</span>
                  {addonsExtra > 0 && (
                    <div className="text-[11px] text-blue-600 dark:text-blue-400 mt-0.5">
                      Inclut +{formatCurrency(addonsExtra, effectiveBillingCurrency)} d&apos;options
                    </div>
                  )}
                </div>

                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => setSelectedPlanIdForPayment(plan.id)}
                  className={`w-full py-2.5 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                    selectedPlanIdForPayment === plan.id
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {selectedPlanIdForPayment === plan.id
                      ? `Formule sélectionnée (${plan.name})`
                      : `Choisir ${plan.name}`}
                  </span>
                </button>
                {stripeConfigured && (
                  <button
                    type="button"
                    disabled={submittingPlanId !== null}
                    onClick={() => void handleSubscribePlan(plan)}
                    className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    {submittingPlanId === plan.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5" />
                    )}
                    <span>Règlement direct Stripe Checkout</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Options & Modules Additionnels configurables par l'AdGenSys */}
      {addons.length > 0 && (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Options &amp; Modules Additionnels à la carte</span>
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Sélectionnez des options complémentaires à ajouter à votre formule (gratuites lorsqu&apos;elles sont déjà incluses dans la formule choisie).
              </p>
            </div>
            {selectedAddonIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedAddonIds([])}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                Effacer la sélection ({selectedAddonIds.length})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {addons.map((addon) => {
              const isSelected = selectedAddonIds.includes(addon.id);
              const price = computeAddonPrice(addon, billingCycle);
              return (
                <label
                  key={addon.id}
                  className={`rounded-lg border p-3 flex items-start gap-2.5 text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/25'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() =>
                      setSelectedAddonIds((prev) =>
                        prev.includes(addon.id)
                          ? prev.filter((id) => id !== addon.id)
                          : [...prev, addon.id]
                      )
                    }
                    className="mt-0.5 rounded text-blue-600"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {addon.name}
                      </span>
                      <span className="font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400 shrink-0">
                        +{formatCurrency(price, effectiveBillingCurrency)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                      {addon.description}
                    </p>
                    <div className="mt-1 text-[10px] font-mono text-slate-500">
                      {addon.code} · {addon.billingUnit}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Choix du Moyen de Paiement, Détails Complets & Déclenchement Notification In-App Serveur SaaS */}
      {selectedPlanForPayment && activePaymentMethodDetail && (
        <div
          data-testid="real-saas-payment-methods-panel"
          className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Moyens de paiement &amp; Déclenchement instantané In-App</span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Choisissez le moyen de paiement qui vous convient, consultez ses coordonnées complètes, joignez la photo du reçu opérateur puis déclenchez la notification In-App vers le Serveur SaaS.
              </p>
            </div>
            <div className="text-right font-mono tabular-nums shrink-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Total {selectedPlanForPayment.name}
              </div>
              <div className="text-base font-extrabold text-slate-900 dark:text-white">
                {formatCurrency(selectedPlanTotalFCFA, 'XOF')}
              </div>
            </div>
          </div>

          {/* Cartes des moyens de paiement proposés */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {paymentMethodsCatalog.map((method) => {
              const isSelected = method.id === activePaymentMethodDetail.id;
              return (
                <button
                  key={method.id}
                  type="button"
                  data-testid={`real-saas-pay-method-${method.id}`}
                  onClick={() => setSelectedPaymentChannel(method.id)}
                  className={`text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-blue-600 dark:border-blue-500 bg-blue-50/60 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                      {method.name}
                    </span>
                    {isSelected && (
                      <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                    {method.subtitle}
                  </p>
                  <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                    {method.processingDelay}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Fiche détaillée du moyen de paiement sélectionné + Upload photo du reçu opérateur */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                  {activePaymentMethodDetail.id === 'bank_transfer' ? (
                    <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  ) : activePaymentMethodDetail.id === 'stripe_card' ? (
                    <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <Smartphone className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  )}
                  <span>Détails complets · {activePaymentMethodDetail.name}</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {activePaymentMethodDetail.feesLabel}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                    Bénéficiaire officiel
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {activePaymentMethodDetail.beneficiaryName}
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">
                      Numéro / Compte destinataire
                    </div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                      {activePaymentMethodDetail.accountOrNumber}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyDetailValue('account', activePaymentMethodDetail.accountOrNumber)
                    }
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                    title="Copier le numéro/compte"
                  >
                    {copiedFieldKey === 'account' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {activePaymentMethodDetail.ussdCode && (
                  <div className="sm:col-span-2 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-blue-700 dark:text-blue-400 font-semibold">
                        Code USSD pré-rempli avec le montant exact
                      </div>
                      <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 break-all">
                        {activePaymentMethodDetail.ussdCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyDetailValue('ussd', activePaymentMethodDetail.ussdCode || '')
                      }
                      className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedFieldKey === 'ussd' ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedFieldKey === 'ussd' ? 'Copié' : 'Copier USSD'}</span>
                    </button>
                  </div>
                )}

                {activePaymentMethodDetail.bankName && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">
                      Établissement bancaire
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                      {activePaymentMethodDetail.bankName}
                    </div>
                  </div>
                )}

                {activePaymentMethodDetail.iban && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">
                        IBAN / BIC SWIFT
                      </div>
                      <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 text-[11px] break-all">
                        {activePaymentMethodDetail.iban}
                        {activePaymentMethodDetail.bicSwift
                          ? ` · BIC ${activePaymentMethodDetail.bicSwift}`
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyDetailValue('iban', activePaymentMethodDetail.iban || '')
                      }
                      className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                      title="Copier l'IBAN"
                    >
                      {copiedFieldKey === 'iban' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}

                <div className="sm:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">
                      Référence / Motif unique de paiement
                    </div>
                    <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                      {activePaymentMethodDetail.referenceHint}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopyDetailValue('ref', activePaymentMethodDetail.referenceHint)
                    }
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                    title="Copier la référence"
                  >
                    {copiedFieldKey === 'ref' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <ol className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300 list-decimal list-inside pt-1">
                {activePaymentMethodDetail.instructions.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>

            {/* Justificatif photo du reçu + Déclencher le paiement */}
            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3">
              <div className="space-y-3">
                <div className="text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <FileImage className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Photo du reçu opérateur &amp; Notification In-App</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      N° payeur / compte émetteur
                    </label>
                    <input
                      type="text"
                      value={payerPhoneOrAccount}
                      onChange={(e) => setPayerPhoneOrAccount(e.target.value)}
                      placeholder="+237 6XX XXX XXX ou RIB"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      ID / Réf. transaction opérateur
                    </label>
                    <input
                      type="text"
                      value={operatorTransactionRef}
                      onChange={(e) => setOperatorTransactionRef(e.target.value)}
                      placeholder="Ex: MP261126.1422.A89"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Photo du reçu délivré par l&apos;opérateur (PNG, JPG, WEBP, PDF · max 6 Mo) *
                  </label>
                  <label className="flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-3 text-center cursor-pointer hover:border-blue-500 transition-colors">
                    <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {receiptFileName || 'Importer la photo du reçu de paiement'}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {receiptFileSize > 0
                        ? `${Math.max(1, Math.round(receiptFileSize / 1024))} Ko · Prêt pour envoi In-App`
                        : 'Capture SMS Mobile Money, reçu Wave, bordereau bancaire ou ticket CB'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                      onChange={handleReceiptFileChange}
                      className="sr-only"
                    />
                  </label>
                  {receiptDataUrl && receiptFileType.startsWith('image/') && (
                    <div className="mt-2 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-slate-950 max-h-28 flex items-center justify-center">
                      <img
                        src={receiptDataUrl}
                        alt="Aperçu du reçu de paiement opérateur"
                        className="max-h-28 w-auto object-contain"
                      />
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requestAutoActivation}
                    onChange={(e) => setRequestAutoActivation(e.target.checked)}
                    className="mt-0.5 rounded text-blue-600"
                  />
                  <span>
                    Demander l&apos;<strong>activation automatique immédiate</strong> par le Serveur SaaS (sinon réception du <strong>Token d&apos;activation unique</strong> propre à {enterpriseName}).
                  </span>
                </label>
              </div>

              <button
                type="button"
                data-testid="real-saas-trigger-payment-btn"
                disabled={isTriggeringPayment}
                onClick={() => void handleTriggerInAppPaymentNotification()}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {isTriggeringPayment ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>
                  {isTriggeringPayment
                    ? 'Envoi In-App au Serveur SaaS...'
                    : 'Déclencher le paiement'}
                </span>
              </button>
            </div>
          </div>

          {/* Réponse instantanée du Serveur SaaS (Activation auto ou Token unique entreprise) */}
          {paymentNotificationResult && (
            <div
              data-testid="real-saas-payment-confirmation-box"
              className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {paymentNotificationResult.autoActivated
                        ? 'Abonnement activé automatiquement par le Serveur SaaS'
                        : 'Notification In-App transmise · Token d’activation unique émis'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200">
                    {paymentNotificationResult.message}
                  </p>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    ID Notification : {paymentNotificationResult.submissionId} · Moyen :{' '}
                    {paymentNotificationResult.paymentOperator} · Reçu :{' '}
                    {paymentNotificationResult.receiptFileName}
                  </div>
                </div>
              </div>

              {paymentNotificationResult.issuedActivationToken && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-slate-500">
                        Token d&apos;activation unique exclusif à {enterpriseName}
                      </div>
                      <div className="font-mono text-sm font-extrabold text-slate-900 dark:text-white tracking-wider">
                        {paymentNotificationResult.issuedActivationToken}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyDetailValue(
                          'issuedToken',
                          paymentNotificationResult.issuedActivationToken
                        )
                      }
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedFieldKey === 'issuedToken' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedFieldKey === 'issuedToken' ? 'Copié' : 'Copier le Token'}</span>
                    </button>
                    {!paymentNotificationResult.autoActivated && (
                      <button
                        type="button"
                        disabled={isActivatingToken}
                        onClick={() => void handleActivateWithIssuedToken()}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {isActivatingToken ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>Activer avec ce Token</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Historique des Souscriptions SaaS du Tenant */}
      {subscriptions.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200">
            Souscriptions enregistrées ({subscriptions.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Forfait &amp; Cycle</th>
                  <th className="py-2.5 px-4">Statut &amp; Vérification</th>
                  <th className="py-2.5 px-4 text-right">Montant</th>
                  <th className="py-2.5 px-4">Échéance</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {subscriptions.slice(0, 6).map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {sub.planName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Cycle : {sub.billingCycle}
                        {sub.stripeSubscriptionId ? ` · ${sub.stripeSubscriptionId}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`font-semibold ${
                          sub.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : sub.status === 'pending_payment'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {sub.status === 'active'
                          ? sub.realPaymentVerified
                            ? 'Actif · Paiement Stripe vérifié'
                            : 'Actif'
                          : sub.status === 'pending_payment'
                            ? 'En attente de règlement Stripe'
                            : 'Résilié / Expiré'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {formatCurrency(Number(sub.amount) || 0, (sub.currency as Currency) || effectiveBillingCurrency)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {sub.endDate ? new Date(sub.endDate).toLocaleDateString('fr-FR') : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {sub.status === 'pending_payment' && sub.liveCheckoutUrl && (
                          <a
                            href={sub.liveCheckoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-600 dark:text-blue-400 font-semibold hover:underline inline-flex items-center gap-1"
                          >
                            <span>Finaliser</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {sub.status === 'active' && (
                          <button
                            type="button"
                            disabled={cancellingId === sub.id}
                            onClick={() => void handleCancelSubscription(sub)}
                            className="text-rose-600 dark:text-rose-400 hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>{cancellingId === sub.id ? 'Résiliation...' : 'Résilier'}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};
