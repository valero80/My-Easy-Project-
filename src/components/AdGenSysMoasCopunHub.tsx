import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Copy,
  Check,
  RefreshCw,
  Percent,
  Wallet,
  Building2,
  Calendar,
  Clock,
  Lock,
  MapPin,
  Monitor,
  Smartphone,
  Tablet,
  Search,
  CreditCard,
  ShieldCheck,
  AlertTriangle,
  Award,
  Users,
  UserPlus,
  ClipboardCheck,
  Ban,
  Send,
} from 'lucide-react';
import { LocalAccountRecord } from './AuthPortal';
import {
  ConsultantCommissionConfig,
  ConsultantPortfolioSummary,
  ConsultantSubscriptionPayoutRecord,
  DEFAULT_PROMOTION_CRITERIA,
  GovernanceCopunGlobalMetrics,
  SubscriptionGroupingPeriod,
  SupervisionActivityLogEntry,
  UnattributedEnterpriseView,
  assignConsultantToSuperTeamOnServer,
  executeConsultantPayoutOnServer,
  fetchGovernanceCopunOverview,
  formatBillingCycleFr,
  formatCommissionTypeFr,
  formatCopunDateFr,
  formatCopunMoney,
  groupPayoutsByPeriod,
  promoteConsultantToSuperOnServer,
  recordSupervisionActivityOnServer,
  updateAdGenSysCommissionRate,
} from '../utils/copunService';

interface AdGenSysMoasCopunHubProps {
  activeAccount: LocalAccountRecord;
  isAdGenSys: boolean;
  isMoas: boolean;
  refreshSignal?: number;
  onTriggerToast: (msg: string) => void;
}

const PAYMENT_METHODS = [
  'Orange Money',
  'MTN Mobile Money',
  'Wave',
  'Virement Bancaire',
  'Espèces / Caisse',
];

export const AdGenSysMoasCopunHub: React.FC<AdGenSysMoasCopunHubProps> = ({
  activeAccount,
  isAdGenSys,
  isMoas,
  refreshSignal = 0,
  onTriggerToast,
}) => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [hubView, setHubView] = useState<'consultants' | 'teams_supervision' | 'no_copun'>(
    'consultants'
  );
  const [commissionConfig, setCommissionConfig] = useState<ConsultantCommissionConfig | null>(null);
  const [consultants, setConsultants] = useState<ConsultantPortfolioSummary[]>([]);
  const [unattributedEnterprises, setUnattributedEnterprises] = useState<
    UnattributedEnterpriseView[]
  >([]);
  const [supervisionLogs, setSupervisionLogs] = useState<SupervisionActivityLogEntry[]>([]);
  const [globalMetrics, setGlobalMetrics] = useState<GovernanceCopunGlobalMetrics>({
    totalConsultants: 0,
    totalSuperConsultants: 0,
    totalStandardConsultants: 0,
    totalAttributedEnterprises: 0,
    totalUnattributedEnterprises: 0,
    totalSubscriptionsCount: 0,
    totalSubscriptionVolumeFCFA: 0,
    totalCommissionsFCFA: 0,
    totalPaidCommissionsFCFA: 0,
    totalPendingCommissionsFCFA: 0,
    totalMicroCommissionsFCFA: 0,
    totalPaidMicroCommissionsFCFA: 0,
    totalPendingMicroCommissionsFCFA: 0,
  });

  // AdGenSys Commission & Criteria Editor
  const [rateInput, setRateInput] = useState<string>('15');
  const [superRateInput, setSuperRateInput] = useState<string>('20');
  const [microRateInput, setMicroRateInput] = useState<string>('3');
  const [minEntInput, setMinEntInput] = useState<string>('3');
  const [minSubInput, setMinSubInput] = useState<string>('3');
  const [minVolInput, setMinVolInput] = useState<string>('150000');
  const [minDaysInput, setMinDaysInput] = useState<string>('0');
  const [rateNote, setRateNote] = useState<string>('');
  const [savingRate, setSavingRate] = useState<boolean>(false);

  // Selected Consultant Inspection
  const [selectedConsultantId, setSelectedConsultantId] = useState<string | null>(null);
  const [consultantSearch, setConsultantSearch] = useState('');
  const [detailTab, setDetailTab] = useState<
    'payouts' | 'enterprises' | 'subscriptions' | 'connections'
  >('payouts');
  const [periodMode, setPeriodMode] = useState<SubscriptionGroupingPeriod>('month');
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [promotingId, setPromotingId] = useState<string | null>(null);

  // Team Assignment (MOAS / AdGenSys)
  const [assignConsultantId, setAssignConsultantId] = useState<string>('');
  const [assignSuperId, setAssignSuperId] = useState<string>('');
  const [assignNote, setAssignNote] = useState<string>('');
  const [submittingAssign, setSubmittingAssign] = useState<boolean>(false);

  // MOAS / AdGenSys Supervision Form on Super Consultants
  const [moasSupTargetId, setMoasSupTargetId] = useState<string>('');
  const [moasSupType, setMoasSupType] = useState<
    'supervision_note' | 'activity_audit' | 'objective_review'
  >('activity_audit');
  const [moasSupTitle, setMoasSupTitle] = useState<string>('');
  const [moasSupDetails, setMoasSupDetails] = useState<string>('');
  const [submittingMoasSup, setSubmittingMoasSup] = useState<boolean>(false);

  // Payment Confirmation Modal (MOAS / AdGenSys)
  const [payingTarget, setPayingTarget] = useState<ConsultantSubscriptionPayoutRecord | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [paymentNote, setPaymentNote] = useState<string>('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState<boolean>(false);

  const actorRole = isAdGenSys ? 'adgensys' : isMoas ? 'moas' : activeAccount.role;

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchGovernanceCopunOverview({
        actorRole,
        actorAccountId: activeAccount.id,
        actorEmail: activeAccount.email,
      });
      if (res.ok) {
        if (res.commissionConfig) {
          setCommissionConfig(res.commissionConfig);
          setRateInput(String(res.commissionConfig.commissionRatePercent));
          setSuperRateInput(String(res.commissionConfig.superConsultantCommissionRatePercent ?? 20));
          setMicroRateInput(
            String(res.commissionConfig.superConsultantMicroCommissionRatePercent ?? 3)
          );
          const crit = res.commissionConfig.promotionCriteria || DEFAULT_PROMOTION_CRITERIA;
          setMinEntInput(String(crit.minAttributedEnterprises));
          setMinSubInput(String(crit.minPaidSubscriptionsCount));
          setMinVolInput(String(crit.minSubscriptionVolumeFCFA));
          setMinDaysInput(String(crit.minSeniorityDays));
        }
        const list = res.consultants || [];
        setConsultants(list);
        setUnattributedEnterprises(res.unattributedEnterprises || []);
        setSupervisionLogs(res.supervisionLogs || []);
        if (res.globalMetrics) {
          setGlobalMetrics(res.globalMetrics);
        }
        setSelectedConsultantId((prev) => {
          if (prev && list.some((c) => c.consultant.id === prev)) return prev;
          return list[0]?.consultant.id || null;
        });
      } else {
        setErrorMsg(res.message || 'Impossible de charger la gouvernance COPUN.');
      }
    } catch {
      setErrorMsg('Erreur réseau lors du chargement des Consultants Opérations.');
    } finally {
      setLoading(false);
    }
  }, [actorRole, activeAccount.id, activeAccount.email]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshSignal]);

  const superConsultantsList = useMemo(
    () => consultants.filter((c) => c.consultant.role === 'super_consultant_operation'),
    [consultants]
  );

  const standardConsultantsList = useMemo(
    () => consultants.filter((c) => c.consultant.role === 'consultant_operation'),
    [consultants]
  );

  useEffect(() => {
    if (!assignConsultantId && standardConsultantsList.length > 0) {
      setAssignConsultantId(standardConsultantsList[0].consultant.id);
    }
    if (!assignSuperId && superConsultantsList.length > 0) {
      setAssignSuperId(superConsultantsList[0].consultant.id);
    }
    if (!moasSupTargetId && superConsultantsList.length > 0) {
      setMoasSupTargetId(superConsultantsList[0].consultant.id);
    }
  }, [
    assignConsultantId,
    assignSuperId,
    moasSupTargetId,
    standardConsultantsList,
    superConsultantsList,
  ]);

  const handleSaveCommissionConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdGenSys) {
      onTriggerToast(
        "Accès refusé : seul L'AdGenSys peut modifier les taux de commissions et les conditions de promotion."
      );
      return;
    }
    const parsedRate = Number(rateInput);
    const parsedSuper = Number(superRateInput);
    const parsedMicro = Number(microRateInput);
    if (
      !Number.isFinite(parsedRate) ||
      parsedRate < 0 ||
      parsedRate > 100 ||
      !Number.isFinite(parsedSuper) ||
      parsedSuper < 0 ||
      parsedSuper > 100 ||
      !Number.isFinite(parsedMicro) ||
      parsedMicro < 0 ||
      parsedMicro > 100
    ) {
      onTriggerToast('Tous les pourcentages doivent être compris entre 0 et 100.');
      return;
    }

    setSavingRate(true);
    try {
      const res = await updateAdGenSysCommissionRate({
        commissionRatePercent: parsedRate,
        superConsultantCommissionRatePercent: parsedSuper,
        superConsultantMicroCommissionRatePercent: parsedMicro,
        promotionCriteria: {
          minAttributedEnterprises: Math.max(0, Math.floor(Number(minEntInput) || 0)),
          minPaidSubscriptionsCount: Math.max(0, Math.floor(Number(minSubInput) || 0)),
          minSubscriptionVolumeFCFA: Math.max(0, Math.round(Number(minVolInput) || 0)),
          minSeniorityDays: Math.max(0, Math.floor(Number(minDaysInput) || 0)),
          requireActiveAccount: true,
        },
        actorRole: 'adgensys',
        actorAccountId: activeAccount.id,
        actorName: activeAccount.fullName,
        actorEmail: activeAccount.email,
        note: rateNote.trim() || undefined,
      });
      if (res.ok && res.commissionConfig) {
        setCommissionConfig(res.commissionConfig);
        setRateNote('');
        onTriggerToast(
          res.message ||
            `Taux enregistrés par L'AdGenSys : Consultant ${parsedRate}% · Super Consultant ${parsedSuper}% · Micro-commission ${parsedMicro}%.`
        );
        void loadOverview();
      } else {
        onTriggerToast(res.message || 'Erreur lors de la mise à jour de la configuration.');
      }
    } finally {
      setSavingRate(false);
    }
  };

  const handlePromoteToSuperConsultant = async (target: ConsultantPortfolioSummary) => {
    if (!isMoas && !isAdGenSys) return;
    if (!target.promotionEligibility.eligible) {
      onTriggerToast(
        `Conditions préétablies non encore atteintes (${target.promotionEligibility.metCount}/${target.promotionEligibility.totalCount}).`
      );
      return;
    }
    setPromotingId(target.consultant.id);
    try {
      const res = await promoteConsultantToSuperOnServer(target.consultant.id, {
        actorRole,
        actorAccountId: activeAccount.id,
        actorName: activeAccount.fullName,
        actorEmail: activeAccount.email,
      });
      if (res.ok) {
        onTriggerToast(
          res.message || `${target.consultant.fullName} a été promu Super Consultant Opération.`
        );
        await loadOverview();
      } else {
        onTriggerToast(res.message || 'Promotion refusée.');
      }
    } finally {
      setPromotingId(null);
    }
  };

  const handleAssignConsultantTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMoas && !isAdGenSys) return;
    if (!assignConsultantId) {
      onTriggerToast('Sélectionnez un Consultant Opération.');
      return;
    }
    setSubmittingAssign(true);
    try {
      const res = await assignConsultantToSuperTeamOnServer({
        consultantId: assignConsultantId,
        superConsultantId: assignSuperId || null,
        actorRole,
        actorAccountId: activeAccount.id,
        actorName: activeAccount.fullName,
        actorEmail: activeAccount.email,
        note: assignNote.trim() || undefined,
      });
      if (res.ok) {
        onTriggerToast(res.message || 'Affectation d’équipe enregistrée.');
        setAssignNote('');
        await loadOverview();
      } else {
        onTriggerToast(res.message || 'Impossible de modifier l’affectation d’équipe.');
      }
    } finally {
      setSubmittingAssign(false);
    }
  };

  const handleQuickDetachMember = async (consultantId: string) => {
    if (!isMoas && !isAdGenSys) return;
    const res = await assignConsultantToSuperTeamOnServer({
      consultantId,
      superConsultantId: null,
      actorRole,
      actorAccountId: activeAccount.id,
      actorName: activeAccount.fullName,
      actorEmail: activeAccount.email,
    });
    if (res.ok) {
      onTriggerToast(res.message || 'Consultant retiré de l’équipe.');
      await loadOverview();
    } else {
      onTriggerToast(res.message || 'Impossible de détacher ce Consultant.');
    }
  };

  const handleSubmitMoasSupervision = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!isMoas && !isAdGenSys) || !moasSupTargetId || !moasSupTitle.trim() || !moasSupDetails.trim()) {
      onTriggerToast('Sélectionnez un Super Consultant Opération et complétez la supervision.');
      return;
    }
    setSubmittingMoasSup(true);
    try {
      const res = await recordSupervisionActivityOnServer({
        actorRole,
        actorAccountId: activeAccount.id,
        actorName: activeAccount.fullName,
        actorEmail: activeAccount.email,
        targetId: moasSupTargetId,
        actionType: moasSupType,
        title: moasSupTitle.trim(),
        details: moasSupDetails.trim(),
      });
      if (res.ok) {
        onTriggerToast('Contrôle de supervision enregistré.');
        setMoasSupTitle('');
        setMoasSupDetails('');
        await loadOverview();
      } else {
        onTriggerToast(res.message || 'Erreur lors de l’enregistrement.');
      }
    } finally {
      setSubmittingMoasSup(false);
    }
  };

  const handleOpenPaymentModal = (payout: ConsultantSubscriptionPayoutRecord) => {
    if (!isMoas && !isAdGenSys) return;
    if (payout.payoutStatus === 'paid' || payout.paidAt || payout.payoutLockHash) {
      onTriggerToast('Cette commission est déjà payée et verrouillée définitivement.');
      return;
    }
    setPayingTarget(payout);
    setPaymentMethod(PAYMENT_METHODS[0]);
    setPaymentReference(
      `PAY-${payout.copunCode.slice(-4)}-${Date.now().toString(36).toUpperCase().slice(-5)}`
    );
    setPaymentNote('');
  };

  const handleConfirmPayoutPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingTarget || (!isMoas && !isAdGenSys)) return;
    setIsSubmittingPayment(true);
    try {
      const res = await executeConsultantPayoutOnServer(payingTarget.id, {
        actorRole,
        actorAccountId: activeAccount.id,
        actorName: activeAccount.fullName,
        actorEmail: activeAccount.email,
        paymentMethod,
        paymentReference:
          paymentReference.trim() || `PAY-COPUN-${Date.now().toString(36).toUpperCase()}`,
        paymentNote: paymentNote.trim() || undefined,
      });
      if (res.ok) {
        onTriggerToast(
          res.message ||
            `Paiement de ${formatCopunMoney(payingTarget.payoutAmountFCFA)} versé et verrouillé définitivement.`
        );
        setPayingTarget(null);
        await loadOverview();
      } else {
        onTriggerToast(res.message || 'Le paiement n’a pas pu être effectué.');
        if (res.alreadyPaid) {
          setPayingTarget(null);
          await loadOverview();
        }
      }
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const filteredConsultants = useMemo(() => {
    const q = consultantSearch.trim().toLowerCase();
    if (!q) return consultants;
    return consultants.filter(
      (c) =>
        c.consultant.fullName.toLowerCase().includes(q) ||
        c.consultant.email.toLowerCase().includes(q) ||
        c.consultant.copunCode.toLowerCase().includes(q) ||
        c.enterprises.some((e) => e.companyName.toLowerCase().includes(q))
    );
  }, [consultants, consultantSearch]);

  const selectedConsultant = useMemo(
    () =>
      consultants.find((c) => c.consultant.id === selectedConsultantId) ||
      filteredConsultants[0] ||
      null,
    [consultants, filteredConsultants, selectedConsultantId]
  );

  // Combine direct + team micro-commissions for selected Super Consultant so MOAS/AdGenSys can pay both cleanly
  const selectedAllPayouts = useMemo(() => {
    if (!selectedConsultant) return [];
    const direct = selectedConsultant.payouts || [];
    const micro = selectedConsultant.teamSupervision?.microCommissionPayouts || [];
    return [...direct, ...micro].sort(
      (a, b) => new Date(b.subscribedAt).getTime() - new Date(a.subscribedAt).getTime()
    );
  }, [selectedConsultant]);

  const selectedGroupedPayouts = useMemo(
    () => groupPayoutsByPeriod(selectedAllPayouts, periodMode),
    [selectedAllPayouts, periodMode]
  );

  const renderTerminalIcon = (terminalType: string) => {
    const lower = terminalType.toLowerCase();
    if (lower.includes('smart') || lower.includes('mobile')) {
      return <Smartphone className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
    }
    if (lower.includes('tab')) {
      return <Tablet className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
    }
    return <Monitor className="w-3.5 h-3.5 text-slate-500 shrink-0" />;
  };

  return (
    <div data-testid="adgensys-moas-copun-hub" className="space-y-6 text-xs">
      {/* Header + AdGenSys Rates & Promotion Criteria Configuration */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Consultants Opérations, Super Consultants, Équipes MOAS &amp; Commissions COPUN
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Supervision complète L&apos;AdGenSys &amp; MOAS · Promotions sur conditions préétablies, affectation d&apos;équipes par le MOAS, commissions directes, micro-commissions et verrouillage anti-double paiement.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800"
              role="group"
              aria-label="Vues gouvernance COPUN"
            >
              <button
                type="button"
                data-testid="hub-view-consultants"
                onClick={() => setHubView('consultants')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  hubView === 'consultants'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Consultants &amp; Paies ({consultants.length})
              </button>
              <button
                type="button"
                data-testid="hub-view-teams"
                onClick={() => setHubView('teams_supervision')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  hubView === 'teams_supervision'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Équipes &amp; Supervision MOAS ({superConsultantsList.length})
              </button>
              <button
                type="button"
                data-testid="hub-view-no-copun"
                onClick={() => setHubView('no_copun')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  hubView === 'no_copun'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sans COPUN · 0% ({unattributedEnterprises.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={loading}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>

        {/* Commission Percentages & Promotion Criteria Bar (Editable EXCLUSIVELY by AdGenSys) */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Percent className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-slate-900 dark:text-white">
                  Barème L&apos;AdGenSys : Consultant{' '}
                  <span
                    data-testid="copun-global-rate-display"
                    className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400"
                  >
                    {commissionConfig?.commissionRatePercent ?? 15}%
                  </span>{' '}
                  · Super Consultant{' '}
                  <span
                    data-testid="copun-super-rate-display"
                    className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400"
                  >
                    {commissionConfig?.superConsultantCommissionRatePercent ?? 20}%
                  </span>{' '}
                  · Micro-commission équipe{' '}
                  <span
                    data-testid="copun-micro-rate-display"
                    className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400"
                  >
                    {commissionConfig?.superConsultantMicroCommissionRatePercent ?? 3}%
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                  Conditions Super Consultant : min.{' '}
                  {commissionConfig?.promotionCriteria?.minAttributedEnterprises ?? 3} entreprise(s),{' '}
                  {commissionConfig?.promotionCriteria?.minPaidSubscriptionsCount ?? 3} abonnement(s),{' '}
                  {formatCopunMoney(
                    commissionConfig?.promotionCriteria?.minSubscriptionVolumeFCFA ?? 150000
                  )}
                  , {commissionConfig?.promotionCriteria?.minSeniorityDays ?? 0} j d&apos;ancienneté
                  {commissionConfig?.updatedAt
                    ? ` · Mis à jour le ${formatCopunDateFr(commissionConfig.updatedAt, true)}`
                    : ''}
                </div>
              </div>
            </div>
            {!isAdGenSys && (
              <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <Lock className="w-3.5 h-3.5" />
                <span>Taux &amp; conditions définis exclusivement par L&apos;AdGenSys</span>
              </div>
            )}
          </div>

          {isAdGenSys && (
            <form
              onSubmit={handleSaveCommissionConfig}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-2.5 items-end"
            >
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Taux Consultant (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  data-testid="adgensys-copun-rate-input"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums font-bold text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Super Consultant (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  data-testid="adgensys-super-rate-input"
                  value={superRateInput}
                  onChange={(e) => setSuperRateInput(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums font-bold text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Micro-comm. Équipe (%)
                </label>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={100}
                  data-testid="adgensys-micro-rate-input"
                  value={microRateInput}
                  onChange={(e) => setMicroRateInput(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Min. Entreprises
                </label>
                <input
                  type="number"
                  min={0}
                  data-testid="adgensys-min-ent-input"
                  value={minEntInput}
                  onChange={(e) => setMinEntInput(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Min. Abonnements
                </label>
                <input
                  type="number"
                  min={0}
                  data-testid="adgensys-min-sub-input"
                  value={minSubInput}
                  onChange={(e) => setMinSubInput(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Min. Volume (FCFA)
                </label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  data-testid="adgensys-min-vol-input"
                  value={minVolInput}
                  onChange={(e) => setMinVolInput(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Min. Jours
                </label>
                <input
                  type="number"
                  min={0}
                  value={minDaysInput}
                  onChange={(e) => setMinDaysInput(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                data-testid="adgensys-save-copun-rate-btn"
                disabled={savingRate}
                className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {savingRate ? 'Enregistrement...' : 'Enregistrer (AdGenSys)'}
              </button>
            </form>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-4 text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Global Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-slate-500 dark:text-slate-400">Réseau Consultants Opérations</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {globalMetrics.totalSuperConsultants} Super · {globalMetrics.totalStandardConsultants} Consultants
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {globalMetrics.totalAttributedEnterprises} entreprise(s) COPUN ·{' '}
            {globalMetrics.totalUnattributedEnterprises} sans COPUN (0%)
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-slate-500 dark:text-slate-400">Abonnements apportés (COPUN)</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCopunMoney(globalMetrics.totalSubscriptionVolumeFCFA)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
            {globalMetrics.totalSubscriptionsCount} souscription(s) éligible(s)
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-slate-500 dark:text-slate-400">
            Paies &amp; Micro-commissions en attente
          </div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {formatCopunMoney(
              globalMetrics.totalPendingCommissionsFCFA +
                globalMetrics.totalPendingMicroCommissionsFCFA
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
            Directes : {formatCopunMoney(globalMetrics.totalPendingCommissionsFCFA)} · Micro :{' '}
            {formatCopunMoney(globalMetrics.totalPendingMicroCommissionsFCFA)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-slate-500 dark:text-slate-400">Paies versées &amp; verrouillées</div>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCopunMoney(
              globalMetrics.totalPaidCommissionsFCFA + globalMetrics.totalPaidMicroCommissionsFCFA
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            Protection anti-double paiement active (MOAS / AdGenSys)
          </div>
        </div>
      </div>

      {/* =====================================================================
          VIEW 1: CONSULTANTS & SUPER CONSULTANTS DIRECTORY + FULL DOSSIER
         ===================================================================== */}
      {hubView === 'consultants' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Directory */}
          <div className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="font-bold text-sm text-slate-900 dark:text-white">
                Répertoire Consultants &amp; Super Consultants ({filteredConsultants.length})
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={consultantSearch}
                  onChange={(e) => setConsultantSearch(e.target.value)}
                  placeholder="Nom, COPUN, entreprise..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {loading ? (
              <div className="p-5 space-y-2.5">
                <div className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
                <div className="h-14 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
              </div>
            ) : filteredConsultants.length === 0 ? (
              <div className="p-6 text-center text-slate-500 dark:text-slate-400 space-y-1.5">
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Aucun Consultant Opération créé
                </p>
                <p className="text-[11px]">
                  Créez une fiche Consultant Opération depuis l&apos;onglet « Téléconseillers &amp; Consultants » pour générer automatiquement son COPUN unique.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
                {filteredConsultants.map((item) => {
                  const isSelected = selectedConsultant?.consultant.id === item.consultant.id;
                  const isSuper = item.consultant.role === 'super_consultant_operation';
                  const combinedPending =
                    item.metrics.combinedPendingPayFCFA ?? item.metrics.pendingCommissionFCFA;
                  return (
                    <div
                      key={item.consultant.id}
                      onClick={() => setSelectedConsultantId(item.consultant.id)}
                      className={`p-4 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white uppercase truncate">
                            {item.consultant.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            <span
                              className={
                                isSuper
                                  ? 'font-semibold text-indigo-700 dark:text-indigo-400'
                                  : ''
                              }
                            >
                              {isSuper ? 'Super Consultant Opération' : 'Consultant Opération'}
                            </span>
                            {!isSuper && item.consultant.supervisorSuperConsultantName
                              ? ` · Équipe ${item.consultant.supervisorSuperConsultantName}`
                              : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigator.clipboard.writeText(item.consultant.copunCode);
                            setCopiedCodeId(item.consultant.id);
                            onTriggerToast(`COPUN ${item.consultant.copunCode} copié.`);
                            setTimeout(() => setCopiedCodeId(null), 1800);
                          }}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[10px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1 shrink-0 cursor-pointer"
                          title="Copier le COPUN"
                        >
                          {copiedCodeId === item.consultant.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{item.consultant.copunCode}</span>
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        <span>
                          {item.metrics.enterprisesCount} ent.
                          {isSuper
                            ? ` · ${item.teamSupervision?.metrics.membersCount ?? 0} équipier(s)`
                            : item.promotionEligibility.eligible
                              ? ' · Éligible Super'
                              : ''}
                        </span>
                        <span className="text-amber-700 dark:text-amber-400 font-semibold">
                          À payer : {formatCopunMoney(combinedPending)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Selected Consultant Dossier */}
          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {!selectedConsultant ? (
              <div className="p-10 text-center text-slate-500 dark:text-slate-400">
                Sélectionnez un Consultant ou Super Consultant Opération pour consulter ses entreprises COPUN, ses abonnements, ses paiements et son historique de connexion.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {/* Summary Banner + Promotion Action */}
                <div className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-base font-bold text-slate-900 dark:text-white uppercase">
                          {selectedConsultant.consultant.fullName}
                        </h4>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                          {selectedConsultant.consultant.role === 'super_consultant_operation'
                            ? 'Super Consultant Opération'
                            : 'Consultant Opération'}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {selectedConsultant.consultant.copunCode}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono">
                        {selectedConsultant.consultant.email} ·{' '}
                        {selectedConsultant.consultant.phoneNumber}
                        {selectedConsultant.consultant.supervisorSuperConsultantName
                          ? ` · Équipe de ${selectedConsultant.consultant.supervisorSuperConsultantName}`
                          : ''}
                        {selectedConsultant.consultant.promotedToSuperConsultantAt
                          ? ` · Promu le ${formatCopunDateFr(selectedConsultant.consultant.promotedToSuperConsultantAt)}`
                          : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 font-mono tabular-nums text-right shrink-0">
                      <div>
                        <div className="text-[11px] text-slate-500">À régler (Total)</div>
                        <div className="font-bold text-amber-700 dark:text-amber-400">
                          {formatCopunMoney(
                            selectedConsultant.metrics.combinedPendingPayFCFA ??
                              selectedConsultant.metrics.pendingCommissionFCFA
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-500">Déjà payé</div>
                        <div className="font-bold text-emerald-700 dark:text-emerald-400">
                          {formatCopunMoney(
                            selectedConsultant.metrics.combinedPaidPayFCFA ??
                              selectedConsultant.metrics.paidCommissionFCFA
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Promotion Bar for Standard Consultants */}
                  {selectedConsultant.consultant.role === 'consultant_operation' && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          Conditions passage Super Consultant Opération :
                        </span>{' '}
                        {selectedConsultant.promotionEligibility.checks
                          .map((c) =>
                            typeof c.currentValue === 'boolean'
                              ? `${c.label} (${c.met ? 'OK' : 'Non'})`
                              : `${c.label}: ${c.currentValue}/${c.requiredValue}`
                          )
                          .join(' · ')}
                      </div>
                      <button
                        type="button"
                        data-testid="promote-super-consultant-btn"
                        disabled={
                          !selectedConsultant.promotionEligibility.eligible ||
                          promotingId === selectedConsultant.consultant.id
                        }
                        onClick={() => void handlePromoteToSuperConsultant(selectedConsultant)}
                        className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>
                          {promotingId === selectedConsultant.consultant.id
                            ? 'Promotion...'
                            : selectedConsultant.promotionEligibility.eligible
                              ? 'Promouvoir en Super Consultant'
                              : `Critères (${selectedConsultant.promotionEligibility.metCount}/${selectedConsultant.promotionEligibility.totalCount})`}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Sub-navigation tabs */}
                <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['payouts', `Paiements & Paies (${selectedAllPayouts.length})`, Wallet],
                      [
                        'enterprises',
                        `Entreprises COPUN (${selectedConsultant.enterprises.length})`,
                        Building2,
                      ],
                      ['subscriptions', 'Historique Jours / Mois / Années', Calendar],
                      ['connections', `Connexions (${selectedConsultant.connections.length})`, Clock],
                    ] as const
                  ).map(([tabId, label, Icon]) => (
                    <button
                      key={tabId}
                      type="button"
                      data-testid={`gov-copun-tab-${tabId}`}
                      onClick={() => setDetailTab(tabId)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        detailTab === tabId
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {/* TAB 1: PAYOUTS (DIRECT + TEAM MICRO-COMMISSIONS) */}
                {detailTab === 'payouts' && (
                  <div className="p-5 space-y-4">
                    <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>
                        Seul le <strong>MOAS</strong> ou <strong>L&apos;AdGenSys</strong> peut régler les commissions directes et micro-commissions d&apos;équipe. Verrouillage irréversible anti-double paiement.
                      </span>
                    </div>

                    {selectedAllPayouts.length === 0 ? (
                      <div className="p-8 text-center text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                        Aucune commission ou micro-commission enregistrée pour cette fiche.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                              <th className="py-2.5 pr-3">Entreprise &amp; Type</th>
                              <th className="py-2.5 px-3">Date &amp; Validité</th>
                              <th className="py-2.5 px-3 text-right">Coût Abonnement</th>
                              <th className="py-2.5 px-3 text-right">Montant Paie</th>
                              <th className="py-2.5 pl-3 text-right">Action / Statut</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {selectedAllPayouts.map((p) => {
                              const isPaid = p.payoutStatus === 'paid' || Boolean(p.paidAt);
                              return (
                                <tr key={p.id}>
                                  <td className="py-3 pr-3">
                                    <div className="font-bold text-slate-900 dark:text-white">
                                      {p.companyName}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {formatCommissionTypeFr(p.commissionType)}
                                      {p.sourceConsultantName
                                        ? ` · Via ${p.sourceConsultantName}`
                                        : ''}{' '}
                                      · {p.planName}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                                    <div>Souscrit : {formatCopunDateFr(p.subscribedAt)}</div>
                                    <div>
                                      Valide : {formatCopunDateFr(p.validFrom)} →{' '}
                                      {formatCopunDateFr(p.validUntil)}
                                    </div>
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                                    {formatCopunMoney(p.subscriptionAmountFCFA, p.currency)}
                                  </td>
                                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                    <div className="font-bold text-indigo-700 dark:text-indigo-400">
                                      {formatCopunMoney(p.payoutAmountFCFA, p.currency)}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {p.commissionRatePercent}%
                                    </div>
                                  </td>
                                  <td className="py-3 pl-3 text-right">
                                    {isPaid ? (
                                      <div
                                        data-testid={`copun-payout-locked-${p.id}`}
                                        className="inline-flex flex-col items-end"
                                      >
                                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                                          <Lock className="w-3.5 h-3.5" />
                                          <span>Payé &amp; Verrouillé</span>
                                        </span>
                                        <span className="text-[10px] font-mono text-slate-500">
                                          {formatCopunDateFr(p.paidAt, true)} ·{' '}
                                          {p.paidByRole?.toUpperCase()} ({p.paidByName})
                                        </span>
                                        <span className="text-[10px] font-mono text-slate-500">
                                          {p.paymentMethod} · Réf. {p.paymentReference}
                                        </span>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        data-testid={`copun-pay-btn-${p.id}`}
                                        onClick={() => handleOpenPaymentModal(p)}
                                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                                      >
                                        <CreditCard className="w-3.5 h-3.5" />
                                        <span>Effectuer le paiement</span>
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: ENTERPRISES */}
                {detailTab === 'enterprises' && (
                  <div className="p-5">
                    {selectedConsultant.enterprises.length === 0 ? (
                      <div className="p-8 text-center text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                        Aucune entreprise n&apos;a encore renseigné le COPUN{' '}
                        {selectedConsultant.consultant.copunCode}.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                              <th className="py-2.5 pr-3">Entreprise &amp; ISU</th>
                              <th className="py-2.5 px-3">Super-Admin</th>
                              <th className="py-2.5 px-3">Mode d&apos;attribution</th>
                              <th className="py-2.5 px-3">Abonnement</th>
                              <th className="py-2.5 pl-3 text-right">Volume / Paie</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {selectedConsultant.enterprises.map((ent) => (
                              <tr key={ent.tenantId}>
                                <td className="py-3 pr-3">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {ent.companyName}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500">
                                    {ent.enterpriseIsu}
                                    {ent.countryName ? ` · ${ent.countryName}` : ''}
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-medium text-slate-800 dark:text-slate-200">
                                    {ent.superAdminName}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {ent.superAdminEmail}
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                    {formatCopunDateFr(ent.attributedAt)}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {ent.inheritedFromSuperAdmin
                                      ? 'Héritée (même Super-Admin)'
                                      : 'COPUN saisi à la création'}
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                                    {ent.activePlanName || 'Essai gratuit'}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {ent.subscriptionsCount} souscription(s)
                                  </div>
                                </td>
                                <td className="py-3 pl-3 text-right font-mono tabular-nums">
                                  <div className="font-semibold text-slate-900 dark:text-white">
                                    {formatCopunMoney(ent.totalSubscriptionVolumeFCFA)}
                                  </div>
                                  <div className="text-[11px] text-indigo-700 dark:text-indigo-400">
                                    Paie : {formatCopunMoney(ent.totalConsultantPayoutFCFA)}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: SUBSCRIPTION HISTORY CLASSIFIED BY DAY / MONTH / YEAR */}
                {detailTab === 'subscriptions' && (
                  <div className="p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="font-semibold text-slate-700 dark:text-slate-300">
                        Classement chronologique des souscriptions &amp; commissions
                      </div>
                      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                        {(
                          [
                            ['day', 'Jours'],
                            ['month', 'Mois'],
                            ['year', 'Années'],
                          ] as const
                        ).map(([m, lbl]) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setPeriodMode(m)}
                            className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                              periodMode === m
                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    {selectedGroupedPayouts.length === 0 ? (
                      <div className="p-8 text-center text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                        Aucune souscription enregistrée sur cette période.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {selectedGroupedPayouts.map((bucket) => (
                          <div
                            key={bucket.key}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden"
                          >
                            <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {bucket.label} ({bucket.subscriptionsCount})
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-400">
                                Volume : {formatCopunMoney(bucket.totalSubscriptionAmountFCFA)} · Paie :{' '}
                                <strong className="text-indigo-700 dark:text-indigo-400">
                                  {formatCopunMoney(bucket.totalPayoutAmountFCFA)}
                                </strong>
                              </span>
                            </div>
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                              {bucket.items.map((it) => (
                                <div
                                  key={it.id}
                                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                                >
                                  <div>
                                    <div className="font-semibold text-slate-900 dark:text-white">
                                      {it.companyName} — {it.planName}
                                    </div>
                                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                                      {formatCommissionTypeFr(it.commissionType)}
                                      {it.sourceConsultantName ? ` (${it.sourceConsultantName})` : ''} ·{' '}
                                      {formatCopunDateFr(it.subscribedAt, true)}
                                    </div>
                                  </div>
                                  <div className="text-right font-mono tabular-nums">
                                    <div className="font-bold text-slate-900 dark:text-white">
                                      {formatCopunMoney(it.payoutAmountFCFA, it.currency)} (
                                      {it.commissionRatePercent}%)
                                    </div>
                                    <div
                                      className={`text-[11px] ${
                                        it.payoutStatus === 'paid'
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : 'text-amber-700 dark:text-amber-400'
                                      }`}
                                    >
                                      {it.payoutStatus === 'paid' ? 'Payé & Verrouillé' : 'En attente'}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: CONNECTIONS */}
                {detailTab === 'connections' && (
                  <div className="p-5">
                    {selectedConsultant.connections.length === 0 ? (
                      <div className="p-8 text-center text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                        Aucun événement de connexion tracé pour les entreprises de cette fiche.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                              <th className="py-2.5 pr-3">Heure</th>
                              <th className="py-2.5 px-3">Entreprise</th>
                              <th className="py-2.5 px-3">Utilisateur connecté</th>
                              <th className="py-2.5 px-3">Lieu</th>
                              <th className="py-2.5 pl-3">Terminal &amp; IP</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {selectedConsultant.connections.map((c) => (
                              <tr key={c.id}>
                                <td className="py-2.5 pr-3 font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                                  {formatCopunDateFr(c.connectedAt, true)}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">
                                  {c.companyName}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                                    {c.userCoordinates.fullName}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {c.userCoordinates.functionTitle} · {c.userCoordinates.email}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                                  <span className="inline-flex items-center gap-1">
                                    <MapPin className="w-3 h-3 shrink-0" />
                                    {c.location}
                                  </span>
                                </td>
                                <td className="py-2.5 pl-3">
                                  <div className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-200">
                                    {renderTerminalIcon(c.terminalType)}
                                    <span>
                                      {c.terminalType}
                                      {c.browserName ? ` / ${c.browserName}` : ''}
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500">
                                    IP {c.ipAddress}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          VIEW 2: ÉQUIPES & SUPERVISION MOAS (MOAS -> SUPER CONSULTANTS -> CONSULTANTS)
         ===================================================================== */}
      {hubView === 'teams_supervision' && (
        <div className="space-y-6" data-testid="moas-teams-supervision-view">
          {/* Team Assignment Form (MOAS / AdGenSys) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleAssignConsultantTeam}
              className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Affecter un Consultant Opération dans une équipe (MOAS)
                </h4>
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                Le MOAS affecte chaque Consultant Opération sous la supervision d&apos;un Super Consultant Opération. Les abonnements des entreprises du Consultant génèrent alors automatiquement la micro-commission ({commissionConfig?.superConsultantMicroCommissionRatePercent ?? 3}%) pour son Super Consultant.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Consultant Opération à affecter
                  </label>
                  <select
                    data-testid="moas-assign-consultant-select"
                    value={assignConsultantId}
                    onChange={(e) => setAssignConsultantId(e.target.value)}
                    disabled={standardConsultantsList.length === 0}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {standardConsultantsList.length === 0 ? (
                      <option value="">Aucun Consultant Opération disponible</option>
                    ) : (
                      standardConsultantsList.map((c) => (
                        <option key={c.consultant.id} value={c.consultant.id}>
                          {c.consultant.fullName} ({c.consultant.copunCode})
                          {c.consultant.supervisorSuperConsultantName
                            ? ` — Actuel : ${c.consultant.supervisorSuperConsultantName}`
                            : ' — Non affecté'}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Super Consultant Opération chef d&apos;équipe
                  </label>
                  <select
                    data-testid="moas-assign-super-select"
                    value={assignSuperId}
                    onChange={(e) => setAssignSuperId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="">— Retirer de toute équipe (Non affecté) —</option>
                    {superConsultantsList.map((s) => (
                      <option key={s.consultant.id} value={s.consultant.id}>
                        {s.consultant.fullName} ({s.consultant.copunCode}) ·{' '}
                        {s.teamSupervision?.metrics.membersCount ?? 0} équipier(s)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Note d&apos;affectation (facultatif)
                  </label>
                  <input
                    type="text"
                    value={assignNote}
                    onChange={(e) => setAssignNote(e.target.value)}
                    placeholder="Ex: Zone commerciale Abidjan Nord"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                data-testid="moas-assign-submit-btn"
                disabled={submittingAssign || standardConsultantsList.length === 0}
                className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {submittingAssign ? 'Enregistrement...' : 'Valider l’affectation d’équipe'}
              </button>
            </form>

            {/* MOAS Supervision Log Form targeting Super Consultants */}
            <form
              onSubmit={handleSubmitMoasSupervision}
              className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Supervision MOAS / AdGenSys sur les Super Consultants Opérations
                </h4>
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                Le MOAS supervise les actions et les activités des Super Consultants Opérations et contrôle l&apos;efficacité de leurs équipes.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Super Consultant Opération contrôlé
                  </label>
                  <select
                    value={moasSupTargetId}
                    onChange={(e) => setMoasSupTargetId(e.target.value)}
                    disabled={superConsultantsList.length === 0}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {superConsultantsList.length === 0 ? (
                      <option value="">Aucun Super Consultant promu</option>
                    ) : (
                      superConsultantsList.map((s) => (
                        <option key={s.consultant.id} value={s.consultant.id}>
                          {s.consultant.fullName} ({s.consultant.copunCode})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Type de contrôle
                  </label>
                  <select
                    value={moasSupType}
                    onChange={(e) => setMoasSupType(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    <option value="activity_audit">Audit d&apos;activité Super Consultant</option>
                    <option value="objective_review">Revue performance équipe</option>
                    <option value="supervision_note">Directive MOAS / AdGenSys</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Objet du contrôle
                </label>
                <input
                  type="text"
                  required
                  value={moasSupTitle}
                  onChange={(e) => setMoasSupTitle(e.target.value)}
                  placeholder="Ex: Contrôle mensuel de supervision d'équipe"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Compte-rendu MOAS
                </label>
                <textarea
                  rows={2}
                  required
                  value={moasSupDetails}
                  onChange={(e) => setMoasSupDetails(e.target.value)}
                  placeholder="Évaluation de la supervision effectuée par le Super Consultant auprès de son équipe..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submittingMoasSup || superConsultantsList.length === 0}
                  className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {submittingMoasSup ? 'Enregistrement...' : 'Enregistrer le contrôle MOAS'}
                  </span>
                </button>
              </div>
            </form>
          </div>

          {/* Super Consultants Teams Roster */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Super Consultants Opérations &amp; Équipes supervisées ({superConsultantsList.length})
              </h4>
            </div>
            {superConsultantsList.length === 0 ? (
              <div className="p-8 text-center text-slate-500 space-y-1.5">
                <Users className="w-6 h-6 mx-auto text-slate-400" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Aucun Super Consultant Opération pour le moment
                </p>
                <p className="text-[11px]">
                  Promouvez un Consultant Opération remplissant les conditions préétablies depuis l&apos;onglet « Consultants &amp; Paies ».
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {superConsultantsList.map((sc) => {
                  const members = sc.teamSupervision?.members || [];
                  const tm = sc.teamSupervision?.metrics;
                  return (
                    <div key={sc.consultant.id} className="p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="font-bold text-sm text-slate-900 dark:text-white uppercase">
                            {sc.consultant.fullName} ·{' '}
                            <span className="font-mono text-indigo-700 dark:text-indigo-400">
                              {sc.consultant.copunCode}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {sc.consultant.email} · {members.length} Consultant(s) supervisé(s) ·{' '}
                            {tm?.teamEnterprisesCount ?? 0} entreprise(s) équipe
                          </div>
                        </div>
                        <div className="flex items-center gap-4 font-mono tabular-nums text-right">
                          <div>
                            <div className="text-[11px] text-slate-500">Volume équipe</div>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {formatCopunMoney(tm?.teamSubscriptionVolumeFCFA ?? 0)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500">Micro-commissions</div>
                            <div className="font-bold text-indigo-700 dark:text-indigo-400">
                              {formatCopunMoney(tm?.totalMicroCommissionFCFA ?? 0)}
                            </div>
                          </div>
                        </div>
                      </div>

                      {members.length === 0 ? (
                        <div className="text-[11px] text-slate-500 italic">
                          Aucun Consultant Opération encore affecté à cette équipe.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 font-semibold">
                                <th className="py-2 pr-3">Consultant d&apos;équipe</th>
                                <th className="py-2 px-3">COPUN</th>
                                <th className="py-2 px-3 text-right">Entreprises</th>
                                <th className="py-2 px-3 text-right">Volume</th>
                                <th className="py-2 pl-3 text-right">Action MOAS</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {members.map((m) => (
                                <tr key={m.consultant.id}>
                                  <td className="py-2 pr-3 font-semibold text-slate-800 dark:text-slate-200 uppercase">
                                    {m.consultant.fullName}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-indigo-700 dark:text-indigo-400">
                                    {m.consultant.copunCode}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                                    {m.metrics.enterprisesCount}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                                    {formatCopunMoney(m.metrics.totalSubscriptionVolumeFCFA)}
                                  </td>
                                  <td className="py-2 pl-3 text-right">
                                    <button
                                      type="button"
                                      onClick={() => void handleQuickDetachMember(m.consultant.id)}
                                      className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                                    >
                                      Retirer de l&apos;équipe
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Complete Hierarchical Supervision Feed */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Journal global des activités de supervision ({supervisionLogs.length})
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Toutes les actions des Super Consultants Opérations sur leurs équipes, les promotions et les contrôles MOAS / AdGenSys.
              </p>
            </div>
            {supervisionLogs.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                Aucune activité de supervision enregistrée.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
                {supervisionLogs.map((log) => (
                  <div key={log.id} className="px-5 py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">{log.title}</span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                        {formatCopunDateFr(log.timestamp, true)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Superviseur : <strong className="text-slate-800 dark:text-slate-200">{log.supervisorName}</strong> (
                      {log.supervisorLevel === 'super_consultant_operation'
                        ? 'Super Consultant'
                        : log.supervisorLevel.toUpperCase()}
                      ) · Cible : <strong className="uppercase">{log.targetName}</strong>
                      {log.targetCopunCode ? ` (${log.targetCopunCode})` : ''}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{log.details}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          VIEW 3: ENTERPRISES CREATED WITHOUT COPUN (STRICTLY 0% COMMISSION)
         ===================================================================== */}
      {hubView === 'no_copun' && (
        <section
          data-testid="unattributed-no-copun-view"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start gap-3">
            <Ban className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Entreprises créées sans COPUN — Aucune attribution &amp; 0% de commission ({unattributedEnterprises.length})
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Lorsqu&apos;un Super-Admin ne renseigne aucun COPUN à la création de son entreprise, elle n&apos;est attribuée à aucun Consultant Opération ni Super Consultant Opération et personne ne bénéficie de commission sur ses abonnements.
              </p>
            </div>
          </div>

          {unattributedEnterprises.length === 0 ? (
            <div className="p-10 text-center text-slate-500">
              Aucune entreprise non attribuée sans COPUN n&apos;est enregistrée pour le moment.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 font-semibold">
                    <th className="px-4 py-3">Entreprise &amp; ISU</th>
                    <th className="px-4 py-3">Super-Admin</th>
                    <th className="px-4 py-3">Créée le</th>
                    <th className="px-4 py-3 text-right">Abonnements</th>
                    <th className="px-4 py-3 text-right">Commission reversée</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {unattributedEnterprises.map((u) => (
                    <tr key={u.tenantId}>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {u.companyName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {u.enterpriseIsu}
                          {u.countryName ? ` · ${u.countryName}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {u.superAdminName}
                        </div>
                        <div className="text-[11px] text-slate-500">{u.superAdminEmail || '—'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {formatCopunDateFr(u.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatCopunMoney(u.totalSubscriptionVolumeFCFA)} ({u.subscriptionsCount})
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-500">
                        0 FCFA (0% · Aucun bénéficiaire)
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* PAYMENT CONFIRMATION MODAL (MOAS / AdGenSys EXCLUSIVE) */}
      {payingTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Confirmer le versement définitif ({formatCommissionTypeFr(payingTarget.commissionType)})
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Action exécutée par {isMoas ? 'le MOAS' : "L'AdGenSys"} · Une fois validé, ce montant est verrouillé et ne pourra plus jamais être payé une seconde fois.
              </p>
            </div>

            <form onSubmit={handleConfirmPayoutPayment} className="p-5 space-y-4">
              <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Bénéficiaire</span>
                  <span className="font-bold text-slate-900 dark:text-white uppercase">
                    {payingTarget.consultantName} ({payingTarget.copunCode})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Entreprise / Abonnement</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {payingTarget.companyName} · {payingTarget.planName}
                  </span>
                </div>
                {payingTarget.sourceConsultantName && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Consultant d&apos;équipe source</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 uppercase">
                      {payingTarget.sourceConsultantName} ({payingTarget.sourceCopunCode})
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Montant abonnement</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatCopunMoney(payingTarget.subscriptionAmountFCFA, payingTarget.currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-200 dark:border-slate-800">
                  <span className="font-bold text-slate-900 dark:text-white">
                    Montant à verser ({payingTarget.commissionRatePercent}%)
                  </span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400 text-sm">
                    {formatCopunMoney(payingTarget.payoutAmountFCFA, payingTarget.currency)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Mode de règlement
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Référence transaction
                  </label>
                  <input
                    type="text"
                    required
                    data-testid="copun-payment-ref-input"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Note de règlement (facultatif)
                </label>
                <input
                  type="text"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  placeholder="Ex: Règlement effectué sur numéro principal"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setPayingTarget(null)}
                  disabled={isSubmittingPayment}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  data-testid="copun-confirm-pay-btn"
                  disabled={isSubmittingPayment}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {isSubmittingPayment ? 'Verrouillage...' : 'Confirmer et verrouiller le paiement'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
