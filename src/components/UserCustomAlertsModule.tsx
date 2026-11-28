import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  FileText,
  FolderKanban,
  RotateCcw,
  Send,
} from 'lucide-react';
import { ExportableDocument, ExportableProject } from '../utils/exporters';
import { Currency, formatCurrency } from '../utils/i18n';

export type CustomAlertSeverity = 'info' | 'warning' | 'critical';

export interface UserCustomAlertConfig {
  userKey: string;
  userLabel: string;
  pushNotificationsEnabled: boolean;
  autoNotifyOnThresholdCross: boolean;
  unpaidInvoicesEnabled: boolean;
  unpaidOverdueDaysThreshold: number;
  unpaidMinAmountThreshold: number;
  unpaidSeverity: CustomAlertSeverity;
  projectMilestonesEnabled: boolean;
  milestoneLeadDaysThreshold: number;
  milestoneMinProgressPct: number;
  milestoneSeverity: CustomAlertSeverity;
  dismissedAlertIds: string[];
  updatedAt: string;
}

export interface TriggeredCustomAlert {
  id: string;
  kind: 'unpaid_invoice' | 'project_milestone';
  severity: CustomAlertSeverity;
  title: string;
  detail: string;
  metricText: string;
  targetId: string;
  dueDateIso: string;
  daysDelta: number;
}

export interface PushDispatchLogEntry {
  id: string;
  timestamp: string;
  title: string;
  body: string;
  channel: 'browser_push' | 'in_app_push';
  alertCount: number;
}

export function createDefaultUserCustomAlertConfig(
  userKey: string,
  userLabel: string
): UserCustomAlertConfig {
  return {
    userKey: userKey || 'default_user',
    userLabel: userLabel || 'Utilisateur',
    pushNotificationsEnabled: true,
    autoNotifyOnThresholdCross: true,
    unpaidInvoicesEnabled: true,
    unpaidOverdueDaysThreshold: 15,
    unpaidMinAmountThreshold: 250000,
    unpaidSeverity: 'critical',
    projectMilestonesEnabled: true,
    milestoneLeadDaysThreshold: 7,
    milestoneMinProgressPct: 75,
    milestoneSeverity: 'warning',
    dismissedAlertIds: [],
    updatedAt: new Date().toISOString(),
  };
}

function getStorageKey(tenantId: string, userKey: string): string {
  const safeTenant = (tenantId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeUser = (userKey || 'default_user').toLowerCase().replace(/[^a-zA-Z0-9_-]/g, '_');
  return `mep_${safeTenant}_user_custom_alerts_${safeUser}_v1`;
}

export function loadUserCustomAlertConfig(
  tenantId: string,
  userKey: string,
  userLabel: string
): UserCustomAlertConfig {
  const fallback = createDefaultUserCustomAlertConfig(userKey, userLabel);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(getStorageKey(tenantId, userKey));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      ...fallback,
      ...parsed,
      userKey: userKey || fallback.userKey,
      userLabel: userLabel || fallback.userLabel,
      unpaidOverdueDaysThreshold: Math.max(
        0,
        Number(parsed.unpaidOverdueDaysThreshold ?? fallback.unpaidOverdueDaysThreshold)
      ),
      unpaidMinAmountThreshold: Math.max(
        0,
        Number(parsed.unpaidMinAmountThreshold ?? fallback.unpaidMinAmountThreshold)
      ),
      milestoneLeadDaysThreshold: Math.max(
        1,
        Number(parsed.milestoneLeadDaysThreshold ?? fallback.milestoneLeadDaysThreshold)
      ),
      milestoneMinProgressPct: Math.max(
        0,
        Math.min(100, Number(parsed.milestoneMinProgressPct ?? fallback.milestoneMinProgressPct))
      ),
      dismissedAlertIds: Array.isArray(parsed.dismissedAlertIds) ? parsed.dismissedAlertIds : [],
    };
  } catch {
    return fallback;
  }
}

export function saveUserCustomAlertConfig(
  tenantId: string,
  config: UserCustomAlertConfig
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getStorageKey(tenantId, config.userKey), JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

function diffDaysFromToday(isoDate?: string): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return null;
  const target = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((target.getTime() - todayUtc) / 86_400_000);
}

export function evaluateUserCustomAlerts(
  config: UserCustomAlertConfig,
  documents: ExportableDocument[],
  projects: ExportableProject[],
  currency: Currency
): TriggeredCustomAlert[] {
  const alerts: TriggeredCustomAlert[] = [];
  const dismissed = new Set(config.dismissedAlertIds || []);

  // 1) Évaluation des factures impayées selon les seuils de l'utilisateur
  if (config.unpaidInvoicesEnabled) {
    for (const doc of documents) {
      if (doc.docType !== 'invoice' && doc.docType !== 'proforma') continue;
      if (doc.status === 'paid' || doc.status === 'cancelled') continue;
      const total = Number(doc.totalAmount || 0);
      const paid = Number(doc.paidAmount || 0);
      const remaining = Math.max(0, total - paid);
      if (remaining <= 0) continue;

      const deltaDays = diffDaysFromToday(doc.dueDate);
      const overdueDays = deltaDays !== null ? -deltaDays : 0;

      const exceedsOverdue = overdueDays >= config.unpaidOverdueDaysThreshold;
      const exceedsAmount =
        config.unpaidMinAmountThreshold > 0 && remaining >= config.unpaidMinAmountThreshold;

      if (exceedsOverdue || (overdueDays > 0 && exceedsAmount)) {
        const alertId = `inv_${doc.id}_${Math.floor(overdueDays / 5)}`;
        if (dismissed.has(alertId)) continue;
        const curr = (doc.currency as Currency) || currency;
        alerts.push({
          id: alertId,
          kind: 'unpaid_invoice',
          severity:
            overdueDays >= Math.max(30, config.unpaidOverdueDaysThreshold * 2)
              ? 'critical'
              : config.unpaidSeverity,
          title: `Facture impayée ${doc.docNumber} · ${doc.clientName}`,
          detail:
            overdueDays > 0
              ? `Échéance dépassée de ${overdueDays} jour(s) (seuil : ${config.unpaidOverdueDaysThreshold} j) · Reste dû ${formatCurrency(remaining, curr)}`
              : `Solde élevé supérieur au seuil (${formatCurrency(config.unpaidMinAmountThreshold, curr)}) · Échéance ${doc.dueDate}`,
          metricText: `${formatCurrency(remaining, curr)} · ${overdueDays > 0 ? `+${overdueDays}j retard` : `J-${Math.abs(overdueDays)}`}`,
          targetId: doc.id,
          dueDateIso: doc.dueDate || '',
          daysDelta: -overdueDays,
        });
      }
    }
  }

  // 2) Évaluation des jalons et échéances projets selon les seuils de l'utilisateur
  if (config.projectMilestonesEnabled) {
    for (const proj of projects) {
      const progress = Math.max(0, Math.min(100, Number(proj.progress) || 0));
      if (proj.status === 'completed' || progress >= 100) continue;

      const projDaysLeft = diffDaysFromToday(proj.dueDate);
      if (
        projDaysLeft !== null &&
        projDaysLeft <= config.milestoneLeadDaysThreshold &&
        progress < config.milestoneMinProgressPct
      ) {
        const alertId = `prj_${proj.id}_${proj.dueDate || 'due'}`;
        if (!dismissed.has(alertId)) {
          alerts.push({
            id: alertId,
            kind: 'project_milestone',
            severity: projDaysLeft < 0 ? 'critical' : config.milestoneSeverity,
            title: `Jalon projet critique · ${proj.name}`,
            detail:
              projDaysLeft < 0
                ? `Échéance dépassée de ${Math.abs(projDaysLeft)} j avec seulement ${progress}% d'avancement (seuil min. ${config.milestoneMinProgressPct}%)`
                : `Échéance dans ${projDaysLeft} jour(s) (seuil : ${config.milestoneLeadDaysThreshold} j) · Avancement ${progress}% < ${config.milestoneMinProgressPct}%`,
            metricText: `${progress}% · ${projDaysLeft < 0 ? `Retard ${Math.abs(projDaysLeft)}j` : `J-${projDaysLeft}`}`,
            targetId: proj.id,
            dueDateIso: proj.dueDate || '',
            daysDelta: projDaysLeft,
          });
        }
      }

      // Contrôle fin sur chaque phase/jalon structuré du planning Gantt
      if (Array.isArray(proj.structuredSteps)) {
        for (const step of proj.structuredSteps) {
          const stepPct = Math.max(0, Math.min(100, Number(step.progressPct) || 0));
          if (stepPct >= 100 || !step.endDate) continue;
          const stepDaysLeft = diffDaysFromToday(step.endDate);
          if (
            stepDaysLeft !== null &&
            stepDaysLeft <= config.milestoneLeadDaysThreshold &&
            stepPct < config.milestoneMinProgressPct
          ) {
            const stepAlertId = `step_${proj.id}_${step.id || step.phaseNumber}`;
            if (dismissed.has(stepAlertId)) continue;
            alerts.push({
              id: stepAlertId,
              kind: 'project_milestone',
              severity: stepDaysLeft < 0 ? 'critical' : config.milestoneSeverity,
              title: `Jalon P${step.phaseNumber} (${step.title}) · ${proj.name}`,
              detail:
                stepDaysLeft < 0
                  ? `Fin de phase dépassée de ${Math.abs(stepDaysLeft)} j (${step.endDate}) · Avancement ${stepPct}%`
                  : `Jalon prévu dans ${stepDaysLeft} j (${step.endDate}) · Avancement ${stepPct}%`,
              metricText: `P${step.phaseNumber} · ${stepPct}% · ${stepDaysLeft < 0 ? `-${Math.abs(stepDaysLeft)}j` : `J-${stepDaysLeft}`}`,
              targetId: proj.id,
              dueDateIso: step.endDate,
              daysDelta: stepDaysLeft,
            });
          }
        }
      }
    }
  }

  return alerts.sort((a, b) => a.daysDelta - b.daysDelta);
}

export async function dispatchBrowserPushNotification(params: {
  title: string;
  body: string;
  tag?: string;
}): Promise<{ channel: 'browser_push' | 'in_app_push'; deliveredAt: string }> {
  const deliveredAt = new Date().toISOString();
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg && typeof reg.showNotification === 'function') {
          await reg.showNotification(params.title, {
            body: params.body,
            tag: params.tag || 'mep-custom-alert',
          });
          return { channel: 'browser_push', deliveredAt };
        }
      }
      new Notification(params.title, {
        body: params.body,
        tag: params.tag || 'mep-custom-alert',
      });
      return { channel: 'browser_push', deliveredAt };
    } catch {
      // Fallback silencieux vers la notification applicative en environnement iframe restreint
    }
  }
  return { channel: 'in_app_push', deliveredAt };
}

export interface UserCustomAlertsPanelProps {
  config: UserCustomAlertConfig;
  triggeredAlerts: TriggeredCustomAlert[];
  pushLog: PushDispatchLogEntry[];
  currency: Currency;
  onUpdateConfig: (next: UserCustomAlertConfig) => void;
  onDispatchPushNow: (alertsToSend: TriggeredCustomAlert[], isTest?: boolean) => Promise<void>;
  onDismissAlert: (alertId: string) => void;
  onResetDismissed: () => void;
  onJumpToDocument?: (docId: string) => void;
  onJumpToProject?: (projectId: string) => void;
  onTriggerToast?: (msg: string) => void;
}

export const UserCustomAlertsPanel: React.FC<UserCustomAlertsPanelProps> = ({
  config,
  triggeredAlerts,
  pushLog,
  currency,
  onUpdateConfig,
  onDispatchPushNow,
  onDismissAlert,
  onResetDismissed,
  onJumpToDocument,
  onJumpToProject,
  onTriggerToast,
}) => {
  const [pushPermission, setPushPermission] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [isSendingPush, setIsSendingPush] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPushPermission(Notification.permission);
    }
  }, []);

  const unpaidCount = useMemo(
    () => triggeredAlerts.filter((a) => a.kind === 'unpaid_invoice').length,
    [triggeredAlerts]
  );
  const milestoneCount = useMemo(
    () => triggeredAlerts.filter((a) => a.kind === 'project_milestone').length,
    [triggeredAlerts]
  );

  const handleRequestPushPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onTriggerToast?.(
        'Votre navigateur ne prend pas en charge les notifications Push système ; les alertes Push applicatives restent actives.'
      );
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPushPermission(result);
      if (result === 'granted') {
        onUpdateConfig({
          ...config,
          pushNotificationsEnabled: true,
          updatedAt: new Date().toISOString(),
        });
        onTriggerToast?.(
          'Notifications Push navigateur autorisées pour vos seuils d’alertes personnalisés.'
        );
      } else {
        onTriggerToast?.(
          'Permission Push navigateur refusée : les notifications resteront diffusées dans l’interface.'
        );
      }
    } catch {
      onTriggerToast?.(
        'Activation Push système indisponible dans cet environnement ; relais Push applicatif actif.'
      );
    }
  };

  const handleRunTestPush = async () => {
    setIsSendingPush(true);
    try {
      await onDispatchPushNow(triggeredAlerts.slice(0, 3), true);
    } finally {
      setIsSendingPush(false);
    }
  };

  const handleEvaluateAndNotify = async () => {
    if (triggeredAlerts.length === 0) {
      onTriggerToast?.('Aucune alerte ne dépasse actuellement vos seuils personnalisés.');
      return;
    }
    setIsSendingPush(true);
    try {
      await onDispatchPushNow(triggeredAlerts, false);
    } finally {
      setIsSendingPush(false);
    }
  };

  const updateField = <K extends keyof UserCustomAlertConfig>(
    key: K,
    value: UserCustomAlertConfig[K]
  ) => {
    onUpdateConfig({
      ...config,
      [key]: value,
      updatedAt: new Date().toISOString(),
    });
  };

  const permissionStatusLabel =
    pushPermission === 'granted'
      ? 'Push navigateur autorisé'
      : pushPermission === 'denied'
        ? 'Push système bloqué (relais in-app actif)'
        : pushPermission === 'unsupported'
          ? 'Relais Push in-app actif'
          : 'Autorisation Push à activer';

  return (
    <section
      data-testid="user-custom-alerts-module"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      {/* En-tête du module d'alertes personnalisées par utilisateur */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Alertes Personnalisées &amp; Notifications Push
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Profil : {config.userLabel}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {triggeredAlerts.length} alerte(s) active(s) ({unpaidCount} facture(s), {milestoneCount}{' '}
              jalon(s))
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                pushPermission === 'granted'
                  ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                  : 'text-amber-700 dark:text-amber-400 font-medium'
              }
            >
              {permissionStatusLabel}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pushPermission !== 'granted' && pushPermission !== 'unsupported' && (
            <button
              type="button"
              data-testid="request-push-permission-btn"
              onClick={handleRequestPushPermission}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5 shrink-0" />
              <span>Activer Notifications Push</span>
            </button>
          )}

          <button
            type="button"
            data-testid="test-push-notification-btn"
            disabled={isSendingPush}
            onClick={handleRunTestPush}
            className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5 shrink-0" />
            <span>Tester Push</span>
          </button>

          <button
            type="button"
            data-testid="evaluate-and-push-alerts-btn"
            disabled={isSendingPush || triggeredAlerts.length === 0}
            onClick={handleEvaluateAndNotify}
            className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <BellRing className="w-3.5 h-3.5 shrink-0" />
            <span>Notifier maintenant ({triggeredAlerts.length})</span>
          </button>
        </div>
      </div>

      {/* Grille de configuration des seuils par utilisateur */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Colonne 1 : Seuils Factures Impayées */}
        <div className="space-y-3.5 pb-4 lg:pb-0 lg:pr-6 lg:border-r border-b lg:border-b-0 border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Seuils Factures Impayées
              </h3>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                data-testid="toggle-unpaid-alerts-checkbox"
                checked={config.unpaidInvoicesEnabled}
                onChange={(e) => updateField('unpaidInvoicesEnabled', e.target.checked)}
                className="rounded border-slate-300 text-blue-600 cursor-pointer"
              />
              <span>{config.unpaidInvoicesEnabled ? 'Actif' : 'Désactivé'}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block space-y-1">
              <span className="text-slate-600 dark:text-slate-400 font-medium">
                Retard d&apos;impayé (jours)
              </span>
              <input
                type="number"
                min={0}
                max={365}
                data-testid="unpaid-overdue-days-input"
                value={config.unpaidOverdueDaysThreshold}
                onChange={(e) =>
                  updateField('unpaidOverdueDaysThreshold', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-slate-600 dark:text-slate-400 font-medium">
                Montant minimum ({currency})
              </span>
              <input
                type="number"
                min={0}
                step={50000}
                data-testid="unpaid-min-amount-input"
                value={config.unpaidMinAmountThreshold}
                onChange={(e) =>
                  updateField('unpaidMinAmountThreshold', Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Alerte déclenchée dès{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {config.unpaidOverdueDaysThreshold} j
              </strong>{' '}
              de retard ou solde ≥{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {formatCurrency(config.unpaidMinAmountThreshold, currency)}
              </strong>
              .
            </span>
          </div>
        </div>

        {/* Colonne 2 : Seuils Jalons & Échéances Projets */}
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Seuils Jalons Projets
              </h3>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                data-testid="toggle-milestone-alerts-checkbox"
                checked={config.projectMilestonesEnabled}
                onChange={(e) => updateField('projectMilestonesEnabled', e.target.checked)}
                className="rounded border-slate-300 text-blue-600 cursor-pointer"
              />
              <span>{config.projectMilestonesEnabled ? 'Actif' : 'Désactivé'}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block space-y-1">
              <span className="text-slate-600 dark:text-slate-400 font-medium">
                Anticipation avant jalon (jours)
              </span>
              <input
                type="number"
                min={1}
                max={120}
                data-testid="milestone-lead-days-input"
                value={config.milestoneLeadDaysThreshold}
                onChange={(e) =>
                  updateField('milestoneLeadDaysThreshold', Math.max(1, Number(e.target.value) || 1))
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-slate-600 dark:text-slate-400 font-medium">
                Avancement min. attendu (%)
              </span>
              <input
                type="number"
                min={5}
                max={100}
                data-testid="milestone-min-progress-input"
                value={config.milestoneMinProgressPct}
                onChange={(e) =>
                  updateField(
                    'milestoneMinProgressPct',
                    Math.max(5, Math.min(100, Number(e.target.value) || 75))
                  )
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Notifie à{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                J-{config.milestoneLeadDaysThreshold}
              </strong>{' '}
              si l&apos;avancement d&apos;un projet ou d&apos;une phase est inférieur à{' '}
              <strong className="font-mono text-slate-800 dark:text-slate-200">
                {config.milestoneMinProgressPct}%
              </strong>
              .
            </span>
          </div>
        </div>
      </div>

      {/* Options Push automatiques */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
        <div className="flex flex-wrap items-center gap-5">
          <label className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.pushNotificationsEnabled}
              onChange={(e) => updateField('pushNotificationsEnabled', e.target.checked)}
              className="rounded border-slate-300 text-blue-600 cursor-pointer"
            />
            <span>Envoi automatique de notifications Push</span>
          </label>
          <label className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.autoNotifyOnThresholdCross}
              onChange={(e) => updateField('autoNotifyOnThresholdCross', e.target.checked)}
              className="rounded border-slate-300 text-blue-600 cursor-pointer"
            />
            <span>Déclenchement immédiat au franchissement d&apos;un seuil</span>
          </label>
        </div>

        {config.dismissedAlertIds.length > 0 && (
          <button
            type="button"
            onClick={onResetDismissed}
            className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Réafficher {config.dismissedAlertIds.length} alerte(s) acquittée(s)</span>
          </button>
        )}
      </div>

      {/* Flux des alertes déclenchées en temps réel */}
      <div className="space-y-2.5 pt-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-900 dark:text-white">
            Alertes Déclenchées Selon Vos Seuils ({triggeredAlerts.length})
          </span>
          <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Actualisation temps réel
          </span>
        </div>

        {triggeredAlerts.length === 0 ? (
          <div className="py-5 px-4 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Aucune facture impayée ni aucun jalon projet ne franchit vos seuils personnalisés.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
            {triggeredAlerts.slice(0, 8).map((al) => (
              <div
                key={al.id}
                data-testid={`custom-alert-row-${al.id}`}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      al.severity === 'critical'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {al.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {al.detail}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`font-mono tabular-nums text-[11px] font-semibold ${
                      al.severity === 'critical'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {al.metricText}
                  </span>

                  {al.kind === 'unpaid_invoice' && onJumpToDocument && (
                    <button
                      type="button"
                      onClick={() => onJumpToDocument(al.targetId)}
                      className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>Voir</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}

                  {al.kind === 'project_milestone' && onJumpToProject && (
                    <button
                      type="button"
                      onClick={() => onJumpToProject(al.targetId)}
                      className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <span>Ouvrir</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onDismissAlert(al.id)}
                    title="Acquitter cette alerte"
                    className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <BellOff className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Journal des derniers envois Push */}
      {pushLog.length > 0 && (
        <div className="pt-2 space-y-1.5 text-xs">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Dernières notifications Push envoyées ({pushLog.length})</span>
          </div>
          <div className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {pushLog.slice(0, 4).map((entry) => (
              <div key={entry.id} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  {new Date(entry.timestamp).toLocaleTimeString('fr-FR')} · {entry.title} —{' '}
                  {entry.body}
                </span>
                <span className="text-emerald-700 dark:text-emerald-400 shrink-0">
                  {entry.channel === 'browser_push' ? 'Push Système' : 'Push In-App'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
