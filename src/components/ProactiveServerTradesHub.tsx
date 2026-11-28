import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';

interface RadarAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  tradeDomain: 'subscriptions' | 'web_ops' | 'security_compliance';
  tenantId: string;
  companyName: string;
  contactEmail: string;
  contactPhone: string;
  title: string;
  detail: string;
  recommendedAction: string;
  actionType:
    | 'send_renewal_reminder'
    | 'activate_stripe_checkout'
    | 'audit_tenant'
    | 'reactivate_tenant';
}

interface RadarEnterpriseSnapshot {
  tenantId: string;
  companyName: string;
  isu: string;
  countryName: string;
  contactEmail: string;
  contactPhone: string;
  subscriptionStatus: 'active' | 'trial' | 'expired';
  planName: string;
  realPaymentVerified: boolean;
  stripeSubscriptionId: string;
  stripeCustomerId: string;
  daysUntilExpiry: number | null;
  daysInactive: number;
  usersCount: number;
  lastActiveAt: string | null;
}

interface RadarResponse {
  ok: boolean;
  generatedAt: string;
  providers: {
    stripeLive: boolean;
    twilioLive: boolean;
    emailLive: boolean;
  };
  summary: {
    totalEnterprises: number;
    paidCount: number;
    trialCount: number;
    expiringSoonCount: number;
    suspendedOrExpiredCount: number;
    inactive14dCount: number;
    totalUsers: number;
    estimatedMonthlyMrrEur: number;
    estimatedAnnualArrEur: number;
    proactiveAlertsCount: number;
  };
  alerts: RadarAlertItem[];
  enterprises: RadarEnterpriseSnapshot[];
}

interface ProactiveServerTradesHubProps {
  serverContext: 'saas_server' | 'web_server';
  operatorName: string;
  operatorRole: string;
  currency: Currency;
  onTriggerToast: (msg: string) => void;
  onInspectTenant?: (tenantId: string, companyName: string) => void;
}

type TradeDomainTab = 'all' | 'subscriptions' | 'web_ops' | 'security_compliance';

export const ProactiveServerTradesHub: React.FC<ProactiveServerTradesHubProps> = ({
  serverContext,
  operatorName,
  operatorRole,
  currency,
  onTriggerToast,
  onInspectTenant,
}) => {
  const [radar, setRadar] = useState<RadarResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTrade, setActiveTrade] = useState<TradeDomainTab>(
    serverContext === 'web_server' ? 'web_ops' : 'subscriptions'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'trial' | 'expired'>('all');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [generatedCheckoutLink, setGeneratedCheckoutLink] = useState<{
    companyName: string;
    url: string;
  } | null>(null);

  const loadRadar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/saas/server-trades/proactive-radar');
      if (res.ok) {
        const data = await res.json();
        if (data?.ok) {
          setRadar(data);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRadar();
  }, [loadRadar]);

  const filteredAlerts = useMemo(() => {
    if (!radar) return [];
    if (activeTrade === 'all') return radar.alerts;
    return radar.alerts.filter((a) => a.tradeDomain === activeTrade);
  }, [radar, activeTrade]);

  const filteredEnterprises = useMemo(() => {
    if (!radar) return [];
    const q = searchQuery.trim().toLowerCase();
    return radar.enterprises.filter((ent) => {
      if (statusFilter !== 'all' && ent.subscriptionStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        ent.companyName.toLowerCase().includes(q) ||
        ent.tenantId.toLowerCase().includes(q) ||
        ent.isu.toLowerCase().includes(q) ||
        ent.contactEmail.toLowerCase().includes(q)
      );
    });
  }, [radar, searchQuery, statusFilter]);

  const handleSendProactiveEmail = async (
    actionKey: string,
    tenantId: string,
    companyName: string,
    email: string,
    reasonTitle: string
  ) => {
    if (!email) {
      onTriggerToast(`Aucune adresse e-mail renseignée pour ${companyName}.`);
      return;
    }
    setBusyActionId(actionKey);
    try {
      const res = await fetch('/api/twilio/messages/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          channel: 'email',
          recipientEmail: email,
          recipientName: companyName,
          subject: `[Action Prioritaire] ${reasonTitle} — ${companyName}`,
          body: `Bonjour ${companyName},\n\nNotre équipe d’exploitation SaaS (${operatorName}) a détecté le point suivant sur votre espace : ${reasonTitle}.\n\nNous restons à votre disposition pour assurer la continuité de vos opérations et activer votre abonnement sans interruption.\n\nCordialement,\nDirection des Opérations SaaS`,
        }),
      });
      const data = await res.json();
      if (data?.ok) {
        onTriggerToast(`Relance proactive envoyée à ${companyName} (${email}).`);
      } else {
        onTriggerToast(data?.error || `Échec d’envoi vers ${companyName}.`);
      }
    } catch {
      onTriggerToast('Erreur réseau lors de la relance proactive.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleGenerateRealStripeLinkForEnterprise = async (
    actionKey: string,
    tenantId: string,
    companyName: string,
    email: string
  ) => {
    setBusyActionId(actionKey);
    setGeneratedCheckoutLink(null);
    try {
      const res = await fetch('/api/saas/subscriptions/real-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          enterpriseName: companyName,
          contactEmail: email,
          planId: 'plan_business_pro_real',
          planName: 'Business Pro',
          billingCycle: 'monthly',
          amount: currency === 'XOF' || currency === 'XAF' ? 84500 : 129,
          currency: currency === 'XOF' || currency === 'XAF' ? currency : 'EUR',
          origin: window.location.origin,
        }),
      });
      const data = await res.json();
      if (data?.ok && data.liveCheckoutUrl) {
        setGeneratedCheckoutLink({ companyName, url: data.liveCheckoutUrl });
        onTriggerToast(`Lien d’abonnement Stripe généré pour ${companyName}.`);
      } else if (data?.ok) {
        onTriggerToast(
          `Abonnement Business Pro activé pour ${companyName} (mode facturation directe).`
        );
        void loadRadar();
      } else {
        onTriggerToast(data?.error || 'Impossible de générer le lien Stripe.');
      }
    } catch {
      onTriggerToast('Erreur lors de la génération du lien d’abonnement Stripe.');
    } finally {
      setBusyActionId(null);
    }
  };

  const summary = radar?.summary;

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Server className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>
              {serverContext === 'saas_server'
                ? 'Centre de Pilotage Serveur SaaS'
                : 'Centre d’Exploitation Serveur Web'}{' '}
              · Opérateur : {operatorName} ({operatorRole})
            </span>
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
            Corps de Métier Côté Serveurs — Pilotage Proactif &amp; Temps Réel
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Détection proactive des risques d’expiration, pilotage MRR/ARR, supervision des entreprises en ligne et actions correctives en un clic.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            Stripe :{' '}
            <strong
              className={
                radar?.providers.stripeLive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }
            >
              {radar?.providers.stripeLive ? 'Live' : 'Direct'}
            </strong>{' '}
            · Messagerie :{' '}
            <strong
              className={
                radar?.providers.emailLive || radar?.providers.twilioLive
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }
            >
              {radar?.providers.emailLive || radar?.providers.twilioLive ? 'Live' : 'Relais'}
            </strong>
          </div>
          <button
            type="button"
            onClick={() => void loadRadar()}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser le Radar</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Entreprises en ligne</span>
            <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary?.totalEnterprises ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.totalUsers ?? 0} comptes actifs · {summary?.trialCount ?? 0} en essai
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Abonnés Payants</span>
            <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {summary?.paidCount ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.expiringSoonCount ?? 0} essai(s) &lt; 7j · {summary?.suspendedOrExpiredCount ?? 0} expiré(s)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>MRR Mensuel Estimé</span>
            <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatCurrency(summary?.estimatedMonthlyMrrEur ?? 0, 'EUR')}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            ARR : {formatCurrency(summary?.estimatedAnnualArrEur ?? 0, 'EUR')}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Alertes Proactives</span>
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {summary?.proactiveAlertsCount ?? 0}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {summary?.inactive14dCount ?? 0} tenant(s) inactif(s) &gt; 14j
          </div>
        </div>
      </div>

      {/* Sélecteur de Corps de Métier Serveur */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            {
              id: 'subscriptions',
              label: 'Direction Abonnements & MRR',
              icon: CreditCard,
            },
            {
              id: 'web_ops',
              label: 'Opérations Serveur Web & Terminaux',
              icon: Activity,
            },
            {
              id: 'security_compliance',
              label: 'Sécurité, Audit & Gouvernance',
              icon: ShieldAlert,
            },
            {
              id: 'all',
              label: 'Vue Consolidée Tous Métiers',
              icon: Server,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTrade === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTrade(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {generatedCheckoutLink && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-3">
          <span className="font-semibold text-emerald-800 dark:text-emerald-200">
            Lien de souscription Stripe prêt pour {generatedCheckoutLink.companyName}.
          </span>
          <a
            href={generatedCheckoutLink.url}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Ouvrir le Checkout Stripe</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* File Proactive d'Actions Prioritaires */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Actions Proactives Recommandées ({filteredAlerts.length})
          </h3>
        </div>

        {filteredAlerts.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-4 py-5 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Aucune anomalie prioritaire détectée sur ce corps de métier. Toutes les entreprises supervisées sont nominales.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {filteredAlerts.slice(0, 8).map((alert) => {
              const isBusy = busyActionId === alert.id;
              return (
                <div
                  key={alert.id}
                  className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-bold ${
                          alert.severity === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : alert.severity === 'warning'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-blue-600 dark:text-blue-400'
                        }`}
                      >
                        {alert.severity === 'critical'
                          ? 'Critique'
                          : alert.severity === 'warning'
                            ? 'Attention'
                            : 'Info'}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {alert.companyName}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {alert.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{alert.detail}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {alert.actionType === 'activate_stripe_checkout' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleGenerateRealStripeLinkForEnterprise(
                            alert.id,
                            alert.tenantId,
                            alert.companyName,
                            alert.contactEmail
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CreditCard className="w-3.5 h-3.5" />
                        )}
                        <span>Lien Stripe</span>
                      </button>
                    )}

                    {alert.contactEmail && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleSendProactiveEmail(
                            alert.id,
                            alert.tenantId,
                            alert.companyName,
                            alert.contactEmail,
                            alert.title
                          )
                        }
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Relancer</span>
                      </button>
                    )}

                    {onInspectTenant && (
                      <button
                        type="button"
                        onClick={() => onInspectTenant(alert.tenantId, alert.companyName)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Ouvrir
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Supervision Dynamique des Entreprises en Ligne */}
      <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Supervision Dynamique des Entreprises ({filteredEnterprises.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher entreprise, ISU..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'active' | 'trial' | 'expired')
              }
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
            >
              <option value="all">Tous statuts</option>
              <option value="active">Payants actifs</option>
              <option value="trial">Essai gratuit</option>
              <option value="expired">Expirés / Suspendus</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Entreprise &amp; ISU</th>
                  <th className="py-2.5 px-4">Statut Abonnement</th>
                  <th className="py-2.5 px-4">Comptes</th>
                  <th className="py-2.5 px-4">Échéance / Activité</th>
                  <th className="py-2.5 px-4 text-right">Actions Rapides</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredEnterprises.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Aucune entreprise ne correspond aux filtres sélectionnés.
                    </td>
                  </tr>
                ) : (
                  filteredEnterprises.slice(0, 12).map((ent) => (
                    <tr
                      key={ent.tenantId}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {ent.companyName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {ent.isu || ent.tenantId} · {ent.countryName}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div
                          className={`font-semibold ${
                            ent.subscriptionStatus === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : ent.subscriptionStatus === 'expired'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {ent.subscriptionStatus === 'active'
                            ? `Actif · ${ent.planName}`
                            : ent.subscriptionStatus === 'expired'
                              ? 'Expiré / À renouveler'
                              : `Essai · ${ent.planName}`}
                        </div>
                        {ent.realPaymentVerified && (
                          <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                            Paiement Stripe vérifié
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {ent.usersCount}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                        {ent.daysUntilExpiry !== null
                          ? ent.daysUntilExpiry >= 0
                            ? `J-${ent.daysUntilExpiry}`
                            : `Dépassé (+${Math.abs(ent.daysUntilExpiry)}j)`
                          : '—'}{' '}
                        · Inactif {ent.daysInactive}j
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyActionId === `stripe_${ent.tenantId}`}
                            onClick={() =>
                              void handleGenerateRealStripeLinkForEnterprise(
                                `stripe_${ent.tenantId}`,
                                ent.tenantId,
                                ent.companyName,
                                ent.contactEmail
                              )
                            }
                            className="text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                          >
                            Abonner Stripe
                          </button>
                          {ent.contactEmail && (
                            <button
                              type="button"
                              disabled={busyActionId === `mail_${ent.tenantId}`}
                              onClick={() =>
                                void handleSendProactiveEmail(
                                  `mail_${ent.tenantId}`,
                                  ent.tenantId,
                                  ent.companyName,
                                  ent.contactEmail,
                                  'Suivi proactif de votre espace entreprise'
                                )
                              }
                              className="text-slate-600 dark:text-slate-300 hover:underline font-semibold cursor-pointer"
                            >
                              Contacter
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
};
