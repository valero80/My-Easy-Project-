import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Copy,
  Check,
  RefreshCw,
  Building2,
  Calendar,
  Wallet,
  ShieldCheck,
  Lock,
  Monitor,
  Smartphone,
  Tablet,
  MapPin,
  Clock,
  Search,
  LogOut,
  Users,
  CheckCircle2,
  AlertCircle,
  Award,
  ClipboardCheck,
  Send,
} from 'lucide-react';
import { LocalAccountRecord } from './AuthPortal';
import {
  ConsultantPortfolioSummary,
  SubscriptionGroupingPeriod,
  fetchConsultantMyPortfolio,
  formatBillingCycleFr,
  formatCommissionTypeFr,
  formatCopunDateFr,
  formatCopunMoney,
  groupPayoutsByPeriod,
  recordSupervisionActivityOnServer,
} from '../utils/copunService';

interface ConsultantOperationPortalProps {
  activeAccount: LocalAccountRecord;
  onLogout: () => void;
  onTriggerToast: (msg: string) => void;
}

type PortalSection = 'overview' | 'team' | 'enterprises' | 'subscriptions' | 'connections';

export const ConsultantOperationPortal: React.FC<ConsultantOperationPortalProps> = ({
  activeAccount,
  onLogout,
  onTriggerToast,
}) => {
  const [activeSection, setActiveSection] = useState<PortalSection>('overview');
  const [portfolio, setPortfolio] = useState<ConsultantPortfolioSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [copiedCopun, setCopiedCopun] = useState<boolean>(false);

  // Filters
  const [enterpriseSearch, setEnterpriseSearch] = useState('');
  const [periodMode, setPeriodMode] = useState<SubscriptionGroupingPeriod>('month');
  const [payoutScope, setPayoutScope] = useState<'direct' | 'micro'>('direct');
  const [payoutStatusFilter, setPayoutStatusFilter] = useState<'all' | 'pending' | 'paid'>('all');
  const [payoutSearch, setPayoutSearch] = useState('');
  const [connectionScope, setConnectionScope] = useState<'own' | 'team'>('own');
  const [connectionTenantFilter, setConnectionTenantFilter] = useState<string>('all');
  const [connectionSearch, setConnectionSearch] = useState('');

  // Super Consultant team supervision form
  const [supTargetConsultantId, setSupTargetConsultantId] = useState<string>('');
  const [supActionType, setSupActionType] = useState<
    'supervision_note' | 'activity_audit' | 'objective_review'
  >('supervision_note');
  const [supTitle, setSupTitle] = useState<string>('');
  const [supDetails, setSupDetails] = useState<string>('');
  const [submittingSup, setSubmittingSup] = useState<boolean>(false);

  const loadPortfolio = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetchConsultantMyPortfolio({
        consultantId: activeAccount.id,
        email: activeAccount.email,
        copunCode: activeAccount.copunCode,
      });
      if (res.ok && res.portfolio) {
        setPortfolio(res.portfolio);
        if (
          res.portfolio.teamSupervision &&
          res.portfolio.teamSupervision.members.length > 0 &&
          !supTargetConsultantId
        ) {
          setSupTargetConsultantId(res.portfolio.teamSupervision.members[0].consultant.id);
        }
      } else {
        setErrorMsg(res.message || 'Impossible de charger votre portefeuille COPUN.');
      }
    } catch {
      setErrorMsg('Erreur réseau lors du chargement de votre portefeuille COPUN.');
    } finally {
      setLoading(false);
    }
  }, [activeAccount.id, activeAccount.email, activeAccount.copunCode, supTargetConsultantId]);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio]);

  const isSuperConsultant =
    portfolio?.consultant.role === 'super_consultant_operation' ||
    activeAccount.role === 'super_consultant_operation';

  const effectiveCopun =
    portfolio?.consultant.copunCode || activeAccount.copunCode || 'COPUN-EN-COURS';
  const standardCommissionRate = portfolio?.commissionConfig.commissionRatePercent ?? 15;
  const superCommissionRate =
    portfolio?.commissionConfig.superConsultantCommissionRatePercent ?? 20;
  const microCommissionRate =
    portfolio?.commissionConfig.superConsultantMicroCommissionRatePercent ?? 3;
  const activeDirectRate = isSuperConsultant ? superCommissionRate : standardCommissionRate;

  const teamSupervision = portfolio?.teamSupervision;
  const teamMembers = teamSupervision?.members || [];
  const microPayouts = teamSupervision?.microCommissionPayouts || [];
  const teamConnections = teamSupervision?.teamConnections || [];
  const supervisionActivities = teamSupervision?.supervisionActivities || [];

  const handleCopyCopun = async () => {
    try {
      await navigator.clipboard.writeText(effectiveCopun);
      setCopiedCopun(true);
      onTriggerToast(
        `Code Opération Unique (${effectiveCopun}) copié. Communiquez-le à chaque nouveau potentiel Super-Admin.`
      );
      setTimeout(() => setCopiedCopun(false), 2200);
    } catch {
      onTriggerToast(`Votre COPUN : ${effectiveCopun}`);
    }
  };

  const handleRecordSupervision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperConsultant || !supTargetConsultantId || !supTitle.trim() || !supDetails.trim()) {
      onTriggerToast('Sélectionnez un Consultant de votre équipe et complétez la note de supervision.');
      return;
    }
    setSubmittingSup(true);
    try {
      const res = await recordSupervisionActivityOnServer({
        actorRole: 'super_consultant_operation',
        actorAccountId: activeAccount.id,
        actorName: activeAccount.fullName,
        actorEmail: activeAccount.email,
        targetId: supTargetConsultantId,
        actionType: supActionType,
        title: supTitle.trim(),
        details: supDetails.trim(),
      });
      if (res.ok) {
        onTriggerToast('Action de supervision enregistrée et transmise au suivi MOAS.');
        setSupTitle('');
        setSupDetails('');
        await loadPortfolio();
      } else {
        onTriggerToast(res.message || 'Impossible d’enregistrer cette supervision.');
      }
    } finally {
      setSubmittingSup(false);
    }
  };

  const filteredEnterprises = useMemo(() => {
    const list = portfolio?.enterprises || [];
    const q = enterpriseSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.companyName.toLowerCase().includes(q) ||
        e.enterpriseIsu.toLowerCase().includes(q) ||
        e.superAdminName.toLowerCase().includes(q) ||
        e.superAdminEmail.toLowerCase().includes(q) ||
        (e.countryName || '').toLowerCase().includes(q)
    );
  }, [portfolio, enterpriseSearch]);

  const activePayoutSourceList = useMemo(() => {
    if (isSuperConsultant && payoutScope === 'micro') {
      return microPayouts;
    }
    return portfolio?.payouts || [];
  }, [isSuperConsultant, payoutScope, microPayouts, portfolio]);

  const filteredPayouts = useMemo(() => {
    const q = payoutSearch.trim().toLowerCase();
    return activePayoutSourceList.filter((p) => {
      if (payoutStatusFilter !== 'all' && p.payoutStatus !== payoutStatusFilter) return false;
      if (!q) return true;
      return (
        p.companyName.toLowerCase().includes(q) ||
        p.planName.toLowerCase().includes(q) ||
        (p.sourceConsultantName || '').toLowerCase().includes(q) ||
        (p.subscriptionNumber || '').toLowerCase().includes(q) ||
        (p.paymentReference || '').toLowerCase().includes(q)
      );
    });
  }, [activePayoutSourceList, payoutStatusFilter, payoutSearch]);

  const groupedPayouts = useMemo(
    () => groupPayoutsByPeriod(filteredPayouts, periodMode),
    [filteredPayouts, periodMode]
  );

  const activeConnectionSourceList = useMemo(() => {
    if (isSuperConsultant && connectionScope === 'team') {
      return teamConnections;
    }
    return portfolio?.connections || [];
  }, [isSuperConsultant, connectionScope, teamConnections, portfolio]);

  const filteredConnections = useMemo(() => {
    const q = connectionSearch.trim().toLowerCase();
    return activeConnectionSourceList.filter((c) => {
      if (connectionTenantFilter !== 'all' && c.tenantId !== connectionTenantFilter) return false;
      if (!q) return true;
      return (
        c.companyName.toLowerCase().includes(q) ||
        c.userCoordinates.fullName.toLowerCase().includes(q) ||
        c.userCoordinates.email.toLowerCase().includes(q) ||
        (c.sourceConsultantName || '').toLowerCase().includes(q) ||
        c.location.toLowerCase().includes(q) ||
        c.terminalType.toLowerCase().includes(q) ||
        c.ipAddress.toLowerCase().includes(q)
      );
    });
  }, [activeConnectionSourceList, connectionTenantFilter, connectionSearch]);

  const metrics = portfolio?.metrics || {
    enterprisesCount: 0,
    subscriptionsCount: 0,
    totalSubscriptionVolumeFCFA: 0,
    totalCommissionFCFA: 0,
    paidCommissionFCFA: 0,
    pendingCommissionFCFA: 0,
    paidCount: 0,
    pendingCount: 0,
    connectionsCount: 0,
    totalMicroCommissionFCFA: 0,
    paidMicroCommissionFCFA: 0,
    pendingMicroCommissionFCFA: 0,
    combinedTotalPayFCFA: 0,
    combinedPaidPayFCFA: 0,
    combinedPendingPayFCFA: 0,
  };

  const eligibility = portfolio?.promotionEligibility;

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
    <div
      data-testid="consultant-operation-portal"
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
    >
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
          <div className="text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            {isSuperConsultant
              ? 'My Easy Project · Portail Super Consultant'
              : 'My Easy Project · Portail Consultant Opérations'}
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              data-testid="copun-nav-overview"
              onClick={() => setActiveSection('overview')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                activeSection === 'overview'
                  ? 'text-slate-900 dark:text-white border-b-2 border-slate-900 dark:border-white font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Vue d&apos;ensemble
            </button>
            {isSuperConsultant && (
              <button
                type="button"
                data-testid="copun-nav-team"
                onClick={() => setActiveSection('team')}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                  activeSection === 'team'
                    ? 'text-slate-900 dark:text-white border-b-2 border-slate-900 dark:border-white font-semibold'
                    : 'hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Mon Équipe ({teamMembers.length})
              </button>
            )}
            <button
              type="button"
              data-testid="copun-nav-enterprises"
              onClick={() => setActiveSection('enterprises')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                activeSection === 'enterprises'
                  ? 'text-slate-900 dark:text-white border-b-2 border-slate-900 dark:border-white font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Entreprises ({metrics.enterprisesCount})
            </button>
            <button
              type="button"
              data-testid="copun-nav-subscriptions"
              onClick={() => setActiveSection('subscriptions')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                activeSection === 'subscriptions'
                  ? 'text-slate-900 dark:text-white border-b-2 border-slate-900 dark:border-white font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Paies ({metrics.subscriptionsCount + microPayouts.length})
            </button>
            <button
              type="button"
              data-testid="copun-nav-connections"
              onClick={() => setActiveSection('connections')}
              className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer ${
                activeSection === 'connections'
                  ? 'text-slate-900 dark:text-white border-b-2 border-slate-900 dark:border-white font-semibold'
                  : 'hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Connexions ({metrics.connectionsCount + teamConnections.length})
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              data-testid="copun-logout-btn"
              onClick={onLogout}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Déconnexion</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Strip */}
      <div className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-2 overflow-x-auto">
        <div className="flex items-center gap-2">
          {(
            [
              ['overview', "Vue d'ensemble"],
              ...(isSuperConsultant ? ([['team', `Mon Équipe (${teamMembers.length})`]] as const) : []),
              ['enterprises', `Entreprises (${metrics.enterprisesCount})`],
              ['subscriptions', `Paies (${metrics.subscriptionsCount + microPayouts.length})`],
              ['connections', `Connexions (${metrics.connectionsCount + teamConnections.length})`],
            ] as Array<readonly [PortalSection, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSection(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                activeSection === id
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Identity + COPUN Focal Header */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-white uppercase">
                  {activeAccount.fullName}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-indigo-700 dark:text-indigo-400">
                  {isSuperConsultant ? 'Super Consultant Opération' : 'Consultant Opération'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeAccount.email}</span>
                {!isSuperConsultant && portfolio?.consultant.supervisorSuperConsultantName && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Chef d&apos;équipe (affecté par MOAS) :{' '}
                      <strong className="text-slate-800 dark:text-slate-200 uppercase">
                        {portfolio.consultant.supervisorSuperConsultantName}
                      </strong>
                    </span>
                  </>
                )}
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {isSuperConsultant
                  ? 'Supervision de votre équipe, COPUN personnel & micro-commissions'
                  : 'Votre Code Opération Unique (COPUN) et suivi des commissions'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {isSuperConsultant
                  ? "Supervisez les actions et activités des Consultants Opérations affectés à votre équipe par le MOAS, suivez vos commissions directes et vos micro-commissions d'équipe. Portail strictement isolé (aucun accès aux serveurs ni à l'application ERP)."
                  : "Transmettez votre COPUN à chaque nouveau potentiel Super-Admin. Sans COPUN renseigné, une entreprise n'est attribuée à aucun Consultant et ne génère aucune commission. Portail strictement isolé (aucun accès aux serveurs ni à l'application ERP)."}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <div className="px-4 py-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Votre COPUN personnel
                </div>
                <div
                  data-testid="consultant-copun-code"
                  className="text-lg font-mono font-bold tracking-wider text-slate-900 dark:text-white tabular-nums mt-0.5"
                >
                  {effectiveCopun}
                </div>
              </div>
              <button
                type="button"
                data-testid="copy-consultant-copun-btn"
                onClick={handleCopyCopun}
                className="px-4 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {copiedCopun ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCopun ? 'COPUN copié' : 'Copier le COPUN'}</span>
              </button>
              <button
                type="button"
                onClick={() => void loadPortfolio()}
                disabled={loading}
                className="px-3.5 py-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                title="Actualiser le portefeuille COPUN"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Actualiser</span>
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              {isSuperConsultant ? (
                <span>
                  Taux définis par L&apos;AdGenSys : Commission directe{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                    {superCommissionRate}%
                  </strong>{' '}
                  · Micro-commission équipe{' '}
                  <strong className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                    {microCommissionRate}%
                  </strong>{' '}
                  sur les abonnements des entreprises de vos Consultants.
                </span>
              ) : (
                <span>
                  Taux de paie en vigueur défini par L&apos;AdGenSys :{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                    {standardCommissionRate}%
                  </strong>{' '}
                  du coût de chaque abonnement souscrit par un prestataire rattaché.
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Versements exécutés exclusivement par le MOAS ou L&apos;AdGenSys</span>
            </div>
          </div>
        </section>

        {errorMsg && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* 4-Column Tabular KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isSuperConsultant
                ? 'Entreprises (COPUN propre / Équipe)'
                : 'Entreprises créées avec votre COPUN'}
            </div>
            <div
              data-testid="copun-kpi-enterprises"
              className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white"
            >
              {isSuperConsultant
                ? `${metrics.enterprisesCount} / ${teamSupervision?.metrics.teamEnterprisesCount ?? 0}`
                : metrics.enterprisesCount}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {isSuperConsultant
                ? `${teamMembers.length} Consultant(s) affecté(s) à votre équipe`
                : 'Inclut toutes les entreprises ultérieures des mêmes Super-Admins'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isSuperConsultant
                ? `Paie directe Super Consultant (${activeDirectRate}%)`
                : 'Volume des abonnements souscrits'}
            </div>
            <div
              data-testid="copun-kpi-volume"
              className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white"
            >
              {isSuperConsultant
                ? formatCopunMoney(metrics.totalCommissionFCFA)
                : formatCopunMoney(metrics.totalSubscriptionVolumeFCFA)}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {isSuperConsultant
                ? `${metrics.subscriptionsCount} souscription(s) directe(s) · En attente : ${formatCopunMoney(metrics.pendingCommissionFCFA)}`
                : `${metrics.subscriptionsCount} souscription(s) enregistrée(s)`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isSuperConsultant
                ? `Micro-commissions équipe (${microCommissionRate}%)`
                : `Paie totale générée (${activeDirectRate}%)`}
            </div>
            <div
              data-testid="copun-kpi-total-commission"
              className="mt-2 text-2xl font-bold font-mono tabular-nums text-indigo-700 dark:text-indigo-400"
            >
              {isSuperConsultant
                ? formatCopunMoney(metrics.totalMicroCommissionFCFA ?? 0)
                : formatCopunMoney(metrics.totalCommissionFCFA)}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {isSuperConsultant
                ? `En attente : ${formatCopunMoney(metrics.pendingMicroCommissionFCFA ?? 0)} (${teamSupervision?.metrics.pendingMicroCount ?? 0})`
                : `En attente : ${formatCopunMoney(metrics.pendingCommissionFCFA)} (${metrics.pendingCount})`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Paies déjà perçues &amp; verrouillées
            </div>
            <div
              data-testid="copun-kpi-paid-commission"
              className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400"
            >
              {formatCopunMoney(
                isSuperConsultant
                  ? (metrics.combinedPaidPayFCFA ?? metrics.paidCommissionFCFA)
                  : metrics.paidCommissionFCFA
              )}
            </div>
            <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {isSuperConsultant
                ? `Direct + micro-commissions réglées · ${metrics.connectionsCount + teamConnections.length} connexion(s)`
                : `${metrics.paidCount} versement(s) réglé(s) · ${metrics.connectionsCount} connexion(s) tracée(s)`}
            </div>
          </div>
        </section>

        {/* SECTION: OVERVIEW */}
        {activeSection === 'overview' && (
          <div className="space-y-6">
            {/* Promotion Progression Card for Standard Consultant Opération */}
            {!isSuperConsultant && eligibility && (
              <section
                data-testid="consultant-promotion-eligibility-panel"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <Award className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        Évolution vers le grade Super Consultant Opération
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Remplissez l&apos;ensemble des conditions préétablies par L&apos;AdGenSys pour être promu Super Consultant Opération (taux direct {superCommissionRate}% + micro-commission équipe {microCommissionRate}%).
                      </p>
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums shrink-0 text-right">
                    <div
                      className={`font-bold ${
                        eligibility.eligible
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {eligibility.eligible
                        ? 'Éligible à la promotion (Validation MOAS / AdGenSys)'
                        : `${eligibility.metCount} / ${eligibility.totalCount} conditions remplies (${eligibility.progressPercent}%)`}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {eligibility.checks.map((chk) => (
                    <div
                      key={chk.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1 text-xs"
                    >
                      <div className="font-medium text-slate-600 dark:text-slate-400">
                        {chk.label}
                      </div>
                      <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                        {typeof chk.currentValue === 'boolean'
                          ? chk.currentValue
                            ? 'Actif'
                            : 'Suspendu'
                          : chk.unit === 'FCFA'
                            ? `${formatCopunMoney(chk.currentValue)} / ${formatCopunMoney(Number(chk.requiredValue))}`
                            : `${chk.currentValue} / ${chk.requiredValue} ${chk.unit || ''}`}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          chk.met
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {chk.met ? 'Condition remplie' : 'En cours'}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      {isSuperConsultant
                        ? 'Dernières commissions directes & micro-commissions équipe'
                        : 'Dernières souscriptions & état de vos paies'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Montant de l&apos;abonnement, période de validité et commission prélevée.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection('subscriptions')}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Voir par Jour / Mois / Année
                  </button>
                </div>

                {loading ? (
                  <div className="p-6 space-y-3">
                    <div className="h-10 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    <div className="h-10 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                  </div>
                ) : [...(portfolio?.payouts || []), ...microPayouts].length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                    <Wallet className="w-6 h-6 mx-auto text-slate-400" />
                    <p className="font-semibold text-slate-700 dark:text-slate-300">
                      Aucune souscription d&apos;abonnement enregistrée pour le moment
                    </p>
                    <p>
                      Dès qu&apos;une entreprise créée avec votre COPUN ({effectiveCopun})
                      {isSuperConsultant ? ' ou par un Consultant de votre équipe' : ''} souscrit un abonnement, votre paie apparaît ici automatiquement.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[...(portfolio?.payouts || []), ...microPayouts]
                      .sort(
                        (a, b) =>
                          new Date(b.subscribedAt).getTime() - new Date(a.subscribedAt).getTime()
                      )
                      .slice(0, 7)
                      .map((p) => (
                        <div
                          key={p.id}
                          className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white truncate">
                              {p.companyName} — {p.planName}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                              {formatCommissionTypeFr(p.commissionType)}
                              {p.sourceConsultantName ? ` (${p.sourceConsultantName})` : ''} ·{' '}
                              {formatCopunDateFr(p.subscribedAt)}
                            </div>
                          </div>
                          <div className="text-left sm:text-right shrink-0">
                            <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                              {formatCopunMoney(p.payoutAmountFCFA, p.currency)} ({p.commissionRatePercent}%)
                            </div>
                            <div
                              className={`mt-0.5 font-medium ${
                                p.payoutStatus === 'paid'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {p.payoutStatus === 'paid'
                                ? `Payé le ${formatCopunDateFr(p.paidAt)} (${p.paidByRole?.toUpperCase()})`
                                : 'En attente de versement MOAS / AdGenSys'}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      {isSuperConsultant
                        ? 'Connexions récentes (COPUN & Équipe)'
                        : 'Connexions récentes (Entreprises COPUN)'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Heures, lieux, terminaux et utilisateurs connectés.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveSection('connections')}
                    className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Tout voir
                  </button>
                </div>

                {[...(portfolio?.connections || []), ...teamConnections].length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                    <Clock className="w-6 h-6 mx-auto text-slate-400" />
                    <p>Aucune connexion enregistrée pour le moment.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {[...(portfolio?.connections || []), ...teamConnections]
                      .sort(
                        (a, b) =>
                          new Date(b.connectedAt).getTime() - new Date(a.connectedAt).getTime()
                      )
                      .slice(0, 6)
                      .map((c) => (
                        <div key={c.id} className="px-5 py-3 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white truncate">
                              {c.userCoordinates.fullName}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                              {formatCopunDateFr(c.connectedAt, true)}
                            </span>
                          </div>
                          <div className="text-slate-600 dark:text-slate-400">
                            {c.companyName} · {c.userCoordinates.functionTitle} ({c.userCoordinates.email})
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              {c.location}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              {renderTerminalIcon(c.terminalType)}
                              {c.terminalType}
                              {c.browserName ? ` / ${c.browserName}` : ''}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">IP {c.ipAddress}</span>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SECTION: SUPER CONSULTANT TEAM SUPERVISION */}
        {activeSection === 'team' && isSuperConsultant && (
          <div className="space-y-6" data-testid="super-consultant-team-section">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Consultants Opérations affectés à votre équipe par le MOAS ({teamMembers.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Supervision en temps réel des actions, entreprises COPUN et volumes d&apos;abonnements générant votre micro-commission ({microCommissionRate}%).
                  </p>
                </div>
                <div className="text-xs font-mono tabular-nums text-indigo-700 dark:text-indigo-400 font-semibold">
                  Volume équipe : {formatCopunMoney(teamSupervision?.metrics.teamSubscriptionVolumeFCFA ?? 0)}
                </div>
              </div>

              {teamMembers.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                  <Users className="w-7 h-7 mx-auto text-slate-400" />
                  <p className="font-semibold text-slate-700 dark:text-slate-300">
                    Aucun Consultant Opération n&apos;est encore affecté à votre équipe
                  </p>
                  <p>
                    Le MOAS affecte les Consultants Opérations dans votre équipe depuis la console de gouvernance. Dès qu&apos;un Consultant est rattaché à votre équipe, ses activités et vos micro-commissions ({microCommissionRate}%) apparaissent ici.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 font-semibold">
                        <th className="px-4 py-3">Consultant Opération</th>
                        <th className="px-4 py-3">COPUN</th>
                        <th className="px-4 py-3">Affecté le</th>
                        <th className="px-4 py-3 text-right">Entreprises</th>
                        <th className="px-4 py-3 text-right">Souscriptions</th>
                        <th className="px-4 py-3 text-right">Volume Abonnements</th>
                        <th className="px-4 py-3 text-right">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {teamMembers.map((member) => (
                        <tr
                          key={member.consultant.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                        >
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900 dark:text-white uppercase">
                              {member.consultant.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {member.consultant.email} · {member.consultant.phoneNumber}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-indigo-700 dark:text-indigo-400">
                            {member.consultant.copunCode}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {formatCopunDateFr(member.consultant.assignedToTeamAt)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                            {member.metrics.enterprisesCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {member.metrics.subscriptionsCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                            {formatCopunMoney(member.metrics.totalSubscriptionVolumeFCFA)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">
                            <span
                              className={
                                member.consultant.accountStatus === 'blocked'
                                  ? 'text-rose-600'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }
                            >
                              {member.consultant.accountStatus === 'blocked' ? 'Suspendu' : 'Actif'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Supervision Action Form + Activity Log */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleRecordSupervision}
                className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
              >
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Enregistrer une action de supervision
                  </h3>
                </div>
                <p className="text-slate-500 dark:text-slate-400">
                  Tracez vos contrôles d&apos;activité, suivis commerciaux et revues d&apos;objectifs auprès de votre équipe. Ce journal est supervisé par le MOAS.
                </p>

                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Consultant Opération supervisé
                    </label>
                    <select
                      value={supTargetConsultantId}
                      onChange={(e) => setSupTargetConsultantId(e.target.value)}
                      disabled={teamMembers.length === 0}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                    >
                      {teamMembers.length === 0 ? (
                        <option value="">Aucun Consultant affecté</option>
                      ) : (
                        teamMembers.map((m) => (
                          <option key={m.consultant.id} value={m.consultant.id}>
                            {m.consultant.fullName} ({m.consultant.copunCode})
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Nature de la supervision
                    </label>
                    <select
                      value={supActionType}
                      onChange={(e) => setSupActionType(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                    >
                      <option value="supervision_note">Note de supervision &amp; accompagnement</option>
                      <option value="activity_audit">Contrôle d&apos;activité COPUN</option>
                      <option value="objective_review">Revue d&apos;objectifs abonnements</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Objet
                    </label>
                    <input
                      type="text"
                      required
                      value={supTitle}
                      onChange={(e) => setSupTitle(e.target.value)}
                      placeholder="Ex: Point hebdomadaire relances Super-Admins"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Compte-rendu &amp; directives
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={supDetails}
                      onChange={(e) => setSupDetails(e.target.value)}
                      placeholder="Observations sur les entreprises rattachées, conversions d'essais gratuits et actions recommandées..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingSup || teamMembers.length === 0}
                  data-testid="super-consultant-submit-supervision-btn"
                  className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingSup ? 'Enregistrement...' : 'Enregistrer la supervision'}</span>
                </button>
              </form>

              <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Journal des activités &amp; supervisions ({supervisionActivities.length})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Historique partagé entre votre supervision d&apos;équipe et le contrôle du MOAS.
                  </p>
                </div>

                {supervisionActivities.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    Aucune action de supervision enregistrée pour le moment.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
                    {supervisionActivities.map((act) => (
                      <div key={act.id} className="px-5 py-3.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{act.title}</span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                            {formatCopunDateFr(act.timestamp, true)}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Par <strong className="text-slate-800 dark:text-slate-200">{act.supervisorName}</strong> (
                          {act.supervisorLevel === 'super_consultant_operation'
                            ? 'Super Consultant'
                            : act.supervisorLevel.toUpperCase()}
                          ) · Cible : <strong className="uppercase">{act.targetName}</strong>
                          {act.targetCopunCode ? ` (${act.targetCopunCode})` : ''}
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                          {act.details}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SECTION: ENTERPRISES CREATED WITH THIS COPUN */}
        {activeSection === 'enterprises' && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Entreprises attribuées via votre COPUN ({filteredEnterprises.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Liste complète des entreprises créées avec le code {effectiveCopun} et toutes celles créées ensuite par les mêmes Super-Admins.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={enterpriseSearch}
                  onChange={(e) => setEnterpriseSearch(e.target.value)}
                  placeholder="Rechercher entreprise, ISU, Super-Admin..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {filteredEnterprises.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <Building2 className="w-7 h-7 mx-auto text-slate-400" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Aucune entreprise trouvée pour ce COPUN
                </p>
                <p>
                  Communiquez votre code <strong className="font-mono">{effectiveCopun}</strong> aux nouveaux Super-Admins pour qu&apos;ils le saisissent à la création de leur entreprise.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 font-semibold">
                      <th className="px-4 py-3">Entreprise &amp; ISU</th>
                      <th className="px-4 py-3">Super-Admin</th>
                      <th className="px-4 py-3">Attribution</th>
                      <th className="px-4 py-3">Abonnement actif</th>
                      <th className="px-4 py-3 text-right">Volume Abonnements</th>
                      <th className="px-4 py-3 text-right">Votre Paie Totale</th>
                      <th className="px-4 py-3 text-right">Payé / En attente</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredEnterprises.map((ent) => (
                      <tr
                        key={ent.tenantId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {ent.companyName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                            {ent.enterpriseIsu}
                            {ent.countryName ? ` · ${ent.countryName}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {ent.superAdminName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {ent.superAdminEmail || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            {formatCopunDateFr(ent.attributedAt)}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {ent.inheritedFromSuperAdmin
                              ? 'Hérité automatiquement (même Super-Admin)'
                              : 'Renseigné à la création'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {ent.activePlanName || 'Essai gratuit / Aucun abonnement payant'}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {ent.activeBillingCycle
                              ? `${formatBillingCycleFr(ent.activeBillingCycle)} · Jusqu'au ${formatCopunDateFr(ent.activeValidUntil)}`
                              : `${ent.subscriptionsCount} souscription(s)`}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatCopunMoney(ent.totalSubscriptionVolumeFCFA)}
                          <div className="text-[11px] font-normal text-slate-500">
                            {ent.subscriptionsCount} abonnement(s)
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-indigo-700 dark:text-indigo-400">
                          {formatCopunMoney(ent.totalConsultantPayoutFCFA)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            Perçu : {formatCopunMoney(ent.paidConsultantPayoutFCFA)}
                          </div>
                          <div className="text-amber-700 dark:text-amber-400 text-[11px]">
                            Reste : {formatCopunMoney(ent.pendingConsultantPayoutFCFA)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* SECTION: SUBSCRIPTIONS & PAYOUTS GROUPED BY DAY / MONTH / YEAR */}
        {activeSection === 'subscriptions' && (
          <section className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Historique des souscriptions d&apos;abonnements &amp; paies
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Classées par jours, mois et années · Chaque paie déjà perçue est définitivement verrouillée contre tout double paiement.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {isSuperConsultant && (
                  <div
                    className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800"
                    role="group"
                    aria-label="Type de commissions"
                  >
                    <button
                      type="button"
                      data-testid="super-payout-scope-direct"
                      onClick={() => setPayoutScope('direct')}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        payoutScope === 'direct'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Directes ({portfolio?.payouts.length || 0})
                    </button>
                    <button
                      type="button"
                      data-testid="super-payout-scope-micro"
                      onClick={() => setPayoutScope('micro')}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        payoutScope === 'micro'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      Micro-commissions équipe ({microPayouts.length})
                    </button>
                  </div>
                )}

                <div
                  className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800"
                  role="group"
                  aria-label="Classement chronologique"
                >
                  {(
                    [
                      ['day', 'Par Jour'],
                      ['month', 'Par Mois'],
                      ['year', 'Par Année'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`copun-group-${mode}-btn`}
                      onClick={() => setPeriodMode(mode)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        periodMode === mode
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <select
                  value={payoutStatusFilter}
                  onChange={(e) => setPayoutStatusFilter(e.target.value as any)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="all">Tous les statuts de paie</option>
                  <option value="pending">En attente de versement</option>
                  <option value="paid">Déjà payée &amp; verrouillée</option>
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={payoutSearch}
                    onChange={(e) => setPayoutSearch(e.target.value)}
                    placeholder="Entreprise, formule, Consultant..."
                    className="pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white w-52"
                  />
                </div>
              </div>
            </div>

            {groupedPayouts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <Calendar className="w-7 h-7 mx-auto text-slate-400" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Aucune souscription trouvée pour ces critères
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {groupedPayouts.map((bucket) => (
                  <div
                    key={bucket.key}
                    data-testid={`copun-period-bucket-${bucket.key}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                  >
                    <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs">
                        <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {bucket.label}
                        </span>
                        <span aria-hidden="true" className="text-slate-400">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {bucket.subscriptionsCount} souscription(s)
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums">
                        <span className="text-slate-600 dark:text-slate-400">
                          Abonnements :{' '}
                          <strong className="text-slate-900 dark:text-white">
                            {formatCopunMoney(bucket.totalSubscriptionAmountFCFA)}
                          </strong>
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          |
                        </span>
                        <span className="text-indigo-700 dark:text-indigo-400 font-semibold">
                          Paie : {formatCopunMoney(bucket.totalPayoutAmountFCFA)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          |
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Perçu : {formatCopunMoney(bucket.paidPayoutAmountFCFA)}
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                            <th className="px-4 py-2.5">Date souscription</th>
                            <th className="px-4 py-2.5">Entreprise</th>
                            {isSuperConsultant && payoutScope === 'micro' && (
                              <th className="px-4 py-2.5">Consultant d&apos;équipe</th>
                            )}
                            <th className="px-4 py-2.5">Abonnement &amp; Validité</th>
                            <th className="px-4 py-2.5 text-right">Montant Abonnement</th>
                            <th className="px-4 py-2.5 text-right">
                              {payoutScope === 'micro' ? 'Micro-commission' : 'Paie'}
                            </th>
                            <th className="px-4 py-2.5">Statut de versement</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {bucket.items.map((item) => (
                            <tr
                              key={item.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {formatCopunDateFr(item.subscribedAt, true)}
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {item.companyName}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  {item.enterpriseIsu || item.tenantId}
                                </div>
                              </td>
                              {isSuperConsultant && payoutScope === 'micro' && (
                                <td className="px-4 py-3">
                                  <div className="font-semibold text-slate-800 dark:text-slate-200 uppercase">
                                    {item.sourceConsultantName || 'Consultant'}
                                  </div>
                                  <div className="text-[11px] font-mono text-indigo-700 dark:text-indigo-400">
                                    {item.sourceCopunCode || '—'}
                                  </div>
                                </td>
                              )}
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {item.planName} · {formatBillingCycleFr(item.billingCycle)}
                                </div>
                                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  Du {formatCopunDateFr(item.validFrom)} au{' '}
                                  {formatCopunDateFr(item.validUntil)}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                                {formatCopunMoney(item.subscriptionAmountFCFA, item.currency)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                                <div className="font-bold text-indigo-700 dark:text-indigo-400">
                                  {formatCopunMoney(item.payoutAmountFCFA, item.currency)}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Taux {item.commissionRatePercent}%
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                {item.payoutStatus === 'paid' ? (
                                  <div className="space-y-0.5">
                                    <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                      <span>Payé &amp; Verrouillé</span>
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                      {formatCopunDateFr(item.paidAt, true)} · Par{' '}
                                      {item.paidByRole === 'moas' ? 'MOAS' : 'AdGenSys'} (
                                      {item.paidByName || '—'})
                                    </div>
                                    {item.paymentReference && (
                                      <div className="text-[11px] text-slate-500 font-mono">
                                        {item.paymentMethod} · Réf. {item.paymentReference}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="text-amber-700 dark:text-amber-400 font-medium">
                                    En attente de règlement MOAS / AdGenSys
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* SECTION: CONNECTION HISTORY OF ATTRIBUTED ENTERPRISES */}
        {activeSection === 'connections' && (
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Historique de connexion ({filteredConnections.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Heures de connexion, lieu, terminal, adresse IP et informations sur les utilisateurs connectés.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {isSuperConsultant && (
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setConnectionScope('own');
                        setConnectionTenantFilter('all');
                      }}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        connectionScope === 'own'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Mon COPUN ({portfolio?.connections.length || 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConnectionScope('team');
                        setConnectionTenantFilter('all');
                      }}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        connectionScope === 'team'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Mon Équipe ({teamConnections.length})
                    </button>
                  </div>
                )}

                <select
                  value={connectionTenantFilter}
                  onChange={(e) => setConnectionTenantFilter(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="all">Toutes les entreprises</option>
                  {(connectionScope === 'team'
                    ? teamMembers.flatMap((m) => m.enterprises)
                    : portfolio?.enterprises || []
                  ).map((ent) => (
                    <option key={ent.tenantId} value={ent.tenantId}>
                      {ent.companyName}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={connectionSearch}
                    onChange={(e) => setConnectionSearch(e.target.value)}
                    placeholder="Utilisateur, lieu, terminal, IP..."
                    className="pl-8 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white w-56"
                  />
                </div>
              </div>
            </div>

            {filteredConnections.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <Users className="w-7 h-7 mx-auto text-slate-400" />
                <p className="font-semibold text-slate-700 dark:text-slate-300">
                  Aucun événement de connexion trouvé
                </p>
                <p>
                  Les connexions des utilisateurs des entreprises attribuées apparaissent automatiquement ici en temps réel.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 font-semibold">
                      <th className="px-4 py-3">Date &amp; Heure</th>
                      <th className="px-4 py-3">Entreprise</th>
                      {isSuperConsultant && connectionScope === 'team' && (
                        <th className="px-4 py-3">Consultant</th>
                      )}
                      <th className="px-4 py-3">Utilisateur connecté</th>
                      <th className="px-4 py-3">Lieu</th>
                      <th className="px-4 py-3">Terminal &amp; Navigateur</th>
                      <th className="px-4 py-3">Adresse IP / Réseau</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredConnections.map((c) => (
                      <tr
                        key={c.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatCopunDateFr(c.connectedAt, true)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {c.companyName}
                          </div>
                          {c.enterpriseIsu && (
                            <div className="text-[11px] font-mono text-slate-500">
                              {c.enterpriseIsu}
                            </div>
                          )}
                        </td>
                        {isSuperConsultant && connectionScope === 'team' && (
                          <td className="px-4 py-3 font-medium text-slate-700 dark:text-slate-300 uppercase">
                            {c.sourceConsultantName || '—'}
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {c.userCoordinates.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {c.userCoordinates.functionTitle} ({c.userCoordinates.role})
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {c.userCoordinates.email}
                            {c.userCoordinates.phone ? ` · ${c.userCoordinates.phone}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{c.location}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                            {renderTerminalIcon(c.terminalType)}
                            <span>{c.terminalType}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {[c.browserName, c.osName].filter(Boolean).join(' · ') || c.networkInfo}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          <div>{c.ipAddress}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                            {c.networkInfo}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
};
