import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Download,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface DashboardAudit24hLogEntry {
  id: string;
  timestamp: string;
  module: string;
  moduleExplicitLabel: string;
  action: string;
  reference: string;
  details: string;
  operator: string;
  severity: 'critical' | 'financial' | 'operational';
  severityLabel: string;
  ipAddress: string;
  sha256Hash: string;
}

export interface DashboardAudit24hWidgetProps {
  enrichedAuditLogs: DashboardAudit24hLogEntry[];
  onOpenSecurityAudit: () => void;
  onInspectCriticalLogs: () => void;
  onQuickExportModuleCsv?: (moduleCode: string) => void;
}

const CRITICAL_ERROR_PATTERN =
  /ERREUR|ECHEC|ÉCHEC|FAIL|CRITIQUE|INTRUSION|REFUS|BLOQU|REJET|SUPPRESSION|VIOLATION|ANOMALIE/i;

function isCriticalErrorEntry(log: DashboardAudit24hLogEntry): boolean {
  if (log.severity === 'critical') return true;
  const text = `${log.action || ''} ${log.details || ''}`;
  return CRITICAL_ERROR_PATTERN.test(text);
}

export const DashboardAudit24hWidget: React.FC<DashboardAudit24hWidgetProps> = ({
  enrichedAuditLogs,
  onOpenSecurityAudit,
  onInspectCriticalLogs,
  onQuickExportModuleCsv,
}) => {
  const analytics = useMemo(() => {
    const nowMs = Date.now();
    const last24hCutoff = nowMs - 24 * 60 * 60 * 1000;
    const prev24hCutoff = nowMs - 48 * 60 * 60 * 1000;

    const logsLast24h: DashboardAudit24hLogEntry[] = [];
    const logsPrev24h: DashboardAudit24hLogEntry[] = [];
    const criticalLast24h: DashboardAudit24hLogEntry[] = [];
    const criticalAllTime: DashboardAudit24hLogEntry[] = [];

    // 6 tranches de 4 heures sur les dernières 24 heures
    const buckets = [
      { label: '-24h/-20h', minAgeH: 20, maxAgeH: 24, total: 0, critical: 0 },
      { label: '-20h/-16h', minAgeH: 16, maxAgeH: 20, total: 0, critical: 0 },
      { label: '-16h/-12h', minAgeH: 12, maxAgeH: 16, total: 0, critical: 0 },
      { label: '-12h/-8h', minAgeH: 8, maxAgeH: 12, total: 0, critical: 0 },
      { label: '-8h/-4h', minAgeH: 4, maxAgeH: 8, total: 0, critical: 0 },
      { label: '-4h/0h', minAgeH: 0, maxAgeH: 4, total: 0, critical: 0 },
    ];

    const moduleCount24h = new Map<string, { code: string; label: string; count: number }>();

    for (const log of enrichedAuditLogs) {
      const tsMs = new Date(log.timestamp).getTime();
      const isCrit = isCriticalErrorEntry(log);
      if (isCrit) {
        criticalAllTime.push(log);
      }

      if (!Number.isNaN(tsMs) && tsMs >= last24hCutoff && tsMs <= nowMs + 60_000) {
        logsLast24h.push(log);
        if (isCrit) {
          criticalLast24h.push(log);
        }

        const ageHours = Math.max(0, (nowMs - tsMs) / (60 * 60 * 1000));
        const bucket =
          buckets.find((b) => ageHours >= b.minAgeH && ageHours < b.maxAgeH) ||
          buckets[buckets.length - 1];
        bucket.total += 1;
        if (isCrit) bucket.critical += 1;

        const existing = moduleCount24h.get(log.module);
        if (existing) {
          existing.count += 1;
        } else {
          moduleCount24h.set(log.module, {
            code: log.module,
            label: log.moduleExplicitLabel || log.module,
            count: 1,
          });
        }
      } else if (!Number.isNaN(tsMs) && tsMs >= prev24hCutoff && tsMs < last24hCutoff) {
        logsPrev24h.push(log);
      }
    }

    const topModules24h = Array.from(moduleCount24h.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);

    const deltaVsPrev24h = logsLast24h.length - logsPrev24h.length;
    const recentCriticalLogs = (
      criticalLast24h.length > 0 ? criticalLast24h : criticalAllTime
    ).slice(0, 3);

    return {
      total24h: logsLast24h.length,
      prev24h: logsPrev24h.length,
      deltaVsPrev24h,
      critical24hCount: criticalLast24h.length,
      criticalAllTimeCount: criticalAllTime.length,
      totalAllTime: enrichedAuditLogs.length,
      buckets,
      topModules24h,
      recentCriticalLogs,
    };
  }, [enrichedAuditLogs]);

  const hasCriticalAlerts = analytics.critical24hCount > 0;

  return (
    <section
      data-testid="dashboard-audit-24h-widget"
      aria-label="Activité d'audit des dernières 24 heures et erreurs critiques détectées"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-5"
    >
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Surveillance continue · Fenêtre glissante 24 h</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {analytics.totalAllTime} trace(s) archivée(s)
            </span>
          </div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-0.5">
            Activité d&apos;Audit (24 h) &amp; Erreurs Critiques Détectées
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="dashboard-audit-24h-inspect-critical-btn"
            onClick={onInspectCriticalLogs}
            className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>Filtrer les critiques</span>
          </button>
          <button
            type="button"
            data-testid="dashboard-audit-24h-open-security-btn"
            onClick={onOpenSecurityAudit}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <span>Journal complet</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* KPIs principaux (24h Logs vs Erreurs Critiques) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div
          data-testid="dashboard-audit-24h-total-kpi"
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 flex flex-col justify-between gap-2"
        >
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Logs d&apos;audit générés (24 h)
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {analytics.total24h}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {analytics.deltaVsPrev24h >= 0
                ? `+${analytics.deltaVsPrev24h}`
                : analytics.deltaVsPrev24h}{' '}
              vs 24 h préc.
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Traçabilité horodatée avec empreintes SHA-256 actives
          </div>
        </div>

        <div
          data-testid="dashboard-audit-24h-critical-kpi"
          className={`rounded-lg border p-4 flex flex-col justify-between gap-2 ${
            hasCriticalAlerts
              ? 'border-rose-300 dark:border-rose-800/80 bg-rose-50/50 dark:bg-rose-950/25'
              : 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/40 dark:bg-emerald-950/20'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>Erreurs critiques détectées (24 h)</span>
            {hasCriticalAlerts ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
          </div>
          <div className="flex items-baseline gap-2.5">
            <span
              className={`text-3xl font-extrabold font-mono tabular-nums ${
                hasCriticalAlerts
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {analytics.critical24hCount}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              / {analytics.criticalAllTimeCount} cumulé(s)
            </span>
          </div>
          <div
            className={`text-[11px] font-medium ${
              hasCriticalAlerts
                ? 'text-rose-700 dark:text-rose-300'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {hasCriticalAlerts
              ? 'Vérification recommandée dans le panneau Sécurité'
              : 'État nominal · Aucun incident critique sur les dernières 24 h'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 flex flex-col justify-between gap-2">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Modules les plus actifs (24 h)
          </div>
          {analytics.topModules24h.length === 0 ? (
            <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
              Aucune activité enregistrée au cours des 24 dernières heures.
            </div>
          ) : (
            <div className="space-y-1.5">
              {analytics.topModules24h.map((mod) => (
                <div
                  key={mod.code}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="text-slate-700 dark:text-slate-200 truncate font-medium">
                    {mod.label}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {mod.count}
                    </span>
                    {onQuickExportModuleCsv && (
                      <button
                        type="button"
                        onClick={() => onQuickExportModuleCsv(mod.code)}
                        title={`Exporter les logs du module ${mod.label} en CSV`}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer transition-colors"
                      >
                        <Download className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Graphique d'activité 24h + derniers événements critiques */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
        <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 p-3.5">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Répartition par tranche de 4 heures (24 h)
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Total vs Critiques
            </span>
          </div>
          <div className="h-36 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.buckets}
                margin={{ top: 6, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid rgba(148,163,184,0.3)',
                    fontSize: '11px',
                  }}
                />
                <Bar
                  dataKey="total"
                  name="Logs d'audit"
                  fill="#2563eb"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={26}
                />
                <Bar
                  dataKey="critical"
                  name="Erreurs critiques"
                  fill="#dc2626"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={26}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Derniers événements critiques / sécurité
            </span>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {analytics.recentCriticalLogs.length} affiché(s)
            </span>
          </div>

          {analytics.recentCriticalLogs.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Aucune erreur critique ou alerte sécurité détectée.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {analytics.recentCriticalLogs.map((entry) => {
                const ts = new Date(entry.timestamp);
                const timeLabel = !Number.isNaN(ts.getTime())
                  ? ts.toLocaleString('fr-FR', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : entry.timestamp.slice(0, 16);
                return (
                  <div key={entry.id} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-rose-700 dark:text-rose-400 truncate">
                        {entry.action}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {timeLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                      {entry.moduleExplicitLabel} · {entry.operator}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
