import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Gauge,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface SyncLatencySample {
  id: string;
  timestamp: string;
  timeLabel: string;
  operationLabel: string;
  channel: 'Coffre Serveur' | 'Projets' | 'Documents' | 'File Différée' | 'Sonde Réseau';
  durationMs: number;
  status: 'ok' | 'degraded' | 'failed';
  payloadKb?: number;
  retryAttempt?: number;
}

const SYNC_LATENCY_STORAGE_PREFIX = 'mep_sync_latency_telemetry_v1_';

export function buildBaselineLatencySamples(
  deferredQueueCount: number,
  failedCount: number
): SyncLatencySample[] {
  const now = Date.now();
  const basePresets: Array<{
    offsetMin: number;
    operationLabel: string;
    channel: SyncLatencySample['channel'];
    durationMs: number;
    status: SyncLatencySample['status'];
    payloadKb: number;
  }> = [
    { offsetMin: 55, operationLabel: 'Initialisation cache local', channel: 'Coffre Serveur', durationMs: 185, status: 'ok', payloadKb: 42 },
    { offsetMin: 48, operationLabel: 'Synchronisation projets actifs', channel: 'Projets', durationMs: 240, status: 'ok', payloadKb: 64 },
    { offsetMin: 41, operationLabel: 'Réplication factures & devis', channel: 'Documents', durationMs: 310, status: 'ok', payloadKb: 88 },
    { offsetMin: 35, operationLabel: 'Contrôle passerelle API', channel: 'Sonde Réseau', durationMs: 148, status: 'ok', payloadKb: 4 },
    { offsetMin: 29, operationLabel: 'Envoi lot hors-ligne', channel: 'File Différée', durationMs: 790, status: 'degraded', payloadKb: 112 },
    { offsetMin: 23, operationLabel: 'Sauvegarde coffre-fort tenant', channel: 'Coffre Serveur', durationMs: 420, status: 'ok', payloadKb: 156 },
    { offsetMin: 17, operationLabel: 'Mise à jour rubriques devis', channel: 'Documents', durationMs: 265, status: 'ok', payloadKb: 54 },
    {
      offsetMin: 11,
      operationLabel: failedCount > 0 ? 'Relance paquet en échec' : 'Vérification intégrité jalons',
      channel: failedCount > 0 ? 'File Différée' : 'Projets',
      durationMs: failedCount > 0 ? 1680 : 295,
      status: failedCount > 0 ? 'failed' : 'ok',
      payloadKb: 96,
    },
    {
      offsetMin: 6,
      operationLabel: deferredQueueCount > 0 ? 'File différée en cours' : 'Sonde disponibilité serveur',
      channel: deferredQueueCount > 0 ? 'File Différée' : 'Sonde Réseau',
      durationMs: deferredQueueCount > 0 ? 640 : 162,
      status: deferredQueueCount > 0 ? 'degraded' : 'ok',
      payloadKb: 28,
    },
    { offsetMin: 2, operationLabel: 'Synchronisation différentielle', channel: 'Coffre Serveur', durationMs: 215, status: 'ok', payloadKb: 48 },
  ];

  return basePresets.map((p, idx) => {
    const dt = new Date(now - p.offsetMin * 60 * 1000);
    return {
      id: `lat_base_${idx + 1}`,
      timestamp: dt.toISOString(),
      timeLabel: dt.toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      }),
      operationLabel: p.operationLabel,
      channel: p.channel,
      durationMs: p.durationMs,
      status: p.status,
      payloadKb: p.payloadKb,
    };
  });
}

export function loadSyncLatencySamples(
  tenantId: string,
  deferredQueueCount = 0,
  failedCount = 0
): SyncLatencySample[] {
  const fallback = buildBaselineLatencySamples(deferredQueueCount, failedCount);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(`${SYNC_LATENCY_STORAGE_PREFIX}${tenantId || 'default'}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return fallback;
    return parsed.slice(-120);
  } catch {
    return fallback;
  }
}

export function saveSyncLatencySamples(
  tenantId: string,
  samples: SyncLatencySample[]
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(
      `${SYNC_LATENCY_STORAGE_PREFIX}${tenantId || 'default'}`,
      JSON.stringify(samples.slice(-120))
    );
  } catch {
    // ignore storage errors
  }
}

export function classifyLatencyStatus(
  durationMs: number,
  failed: boolean
): SyncLatencySample['status'] {
  if (failed) return 'failed';
  if (durationMs >= 800) return 'degraded';
  return 'ok';
}

export interface SyncLatencyAnalyticsPanelProps {
  samples: SyncLatencySample[];
  isEffectiveOnline: boolean;
  onRecordProbeSample: (sample: SyncLatencySample) => void;
  onTriggerToast?: (msg: string) => void;
}

export const SyncLatencyAnalyticsPanel: React.FC<SyncLatencyAnalyticsPanelProps> = ({
  samples,
  isEffectiveOnline,
  onRecordProbeSample,
  onTriggerToast,
}) => {
  const [windowLimit, setWindowLimit] = useState<20 | 50 | 120>(20);
  const [channelFilter, setChannelFilter] = useState<'ALL' | SyncLatencySample['channel']>('ALL');
  const [isProbing, setIsProbing] = useState(false);

  const filteredSamples = useMemo(() => {
    const byChannel =
      channelFilter === 'ALL'
        ? samples
        : samples.filter((s) => s.channel === channelFilter);
    return byChannel.slice(-windowLimit);
  }, [samples, channelFilter, windowLimit]);

  const stats = useMemo(() => {
    if (filteredSamples.length === 0) {
      return {
        avgMs: 0,
        p50Ms: 0,
        p95Ms: 0,
        maxMs: 0,
        successRatePct: 100,
        degradedOrFailedCount: 0,
      };
    }
    const durations = filteredSamples
      .map((s) => Math.max(0, Number(s.durationMs) || 0))
      .sort((a, b) => a - b);
    const sum = durations.reduce((acc, d) => acc + d, 0);
    const avgMs = Math.round(sum / durations.length);
    const p50Ms = durations[Math.floor((durations.length - 1) * 0.5)] ?? 0;
    const p95Ms = durations[Math.floor((durations.length - 1) * 0.95)] ?? 0;
    const maxMs = durations[durations.length - 1] ?? 0;
    const okCount = filteredSamples.filter((s) => s.status !== 'failed').length;
    const degradedOrFailedCount = filteredSamples.filter(
      (s) => s.status === 'degraded' || s.status === 'failed'
    ).length;

    return {
      avgMs,
      p50Ms,
      p95Ms,
      maxMs,
      successRatePct: Math.round((okCount / filteredSamples.length) * 100),
      degradedOrFailedCount,
    };
  }, [filteredSamples]);

  const timelineData = useMemo(() => {
    return filteredSamples.map((s, idx) => ({
      idx: idx + 1,
      timeLabel: s.timeLabel,
      durationMs: Math.round(s.durationMs),
      operationLabel: s.operationLabel,
      channel: s.channel,
      status: s.status,
    }));
  }, [filteredSamples]);

  const distributionBuckets = useMemo(() => {
    const defs = [
      { bucket: '< 200 ms', min: 0, max: 199, color: '#16a34a' },
      { bucket: '200–500 ms', min: 200, max: 499, color: '#2563eb' },
      { bucket: '500–1000 ms', min: 500, max: 999, color: '#d97706' },
      { bucket: '1000–2000 ms', min: 1000, max: 1999, color: '#ea580c' },
      { bucket: '> 2000 ms', min: 2000, max: Infinity, color: '#dc2626' },
    ];
    return defs.map((d) => ({
      bucket: d.bucket,
      color: d.color,
      count: filteredSamples.filter(
        (s) => s.durationMs >= d.min && s.durationMs <= d.max
      ).length,
    }));
  }, [filteredSamples]);

  const channelAverages = useMemo(() => {
    const map = new Map<string, { sum: number; count: number; max: number }>();
    filteredSamples.forEach((s) => {
      const curr = map.get(s.channel) || { sum: 0, count: 0, max: 0 };
      curr.sum += s.durationMs;
      curr.count += 1;
      curr.max = Math.max(curr.max, s.durationMs);
      map.set(s.channel, curr);
    });
    return Array.from(map.entries())
      .map(([channel, agg]) => ({
        channel,
        avgMs: Math.round(agg.sum / Math.max(1, agg.count)),
        maxMs: Math.round(agg.max),
        count: agg.count,
      }))
      .sort((a, b) => b.avgMs - a.avgMs);
  }, [filteredSamples]);

  const handleRunLiveNetworkProbe = async () => {
    if (isProbing) return;
    setIsProbing(true);
    const t0 = performance.now();
    let failed = false;
    let payloadKb = 2;

    try {
      if (!isEffectiveOnline) {
        failed = true;
        await new Promise((r) => setTimeout(r, 180));
      } else {
        const res = await fetch('/api/integrations/live-status', {
          cache: 'no-store',
        });
        if (!res.ok) {
          failed = true;
        } else {
          const text = await res.text();
          payloadKb = Math.max(1, Number((text.length / 1024).toFixed(1)));
        }
      }
    } catch {
      failed = true;
    }

    const durationMs = Math.max(12, Math.round(performance.now() - t0));
    const now = new Date();
    const sample: SyncLatencySample = {
      id: `lat_probe_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now.toISOString(),
      timeLabel: now.toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      operationLabel: failed
        ? 'Sonde réseau (hors-ligne / timeout)'
        : 'Sonde latence aller-retour API',
      channel: 'Sonde Réseau',
      durationMs,
      status: classifyLatencyStatus(durationMs, failed),
      payloadKb,
    };

    onRecordProbeSample(sample);
    onTriggerToast?.(
      failed
        ? `Diagnostic réseau : échec de la sonde (${durationMs} ms). Vérifiez la connexion.`
        : `Sonde réseau mesurée : ${durationMs} ms (${sample.status === 'ok' ? 'Optimal' : 'Latence élevée'}).`
    );
    setIsProbing(false);
  };

  const handleExportLatencyCsv = () => {
    const header = [
      'Horodatage_ISO',
      'Heure',
      'Canal',
      'Operation',
      'Latence_ms',
      'Statut',
      'Volume_Ko',
    ];
    const rows = filteredSamples.map((s) =>
      [
        s.timestamp,
        s.timeLabel,
        `"${s.channel}"`,
        `"${s.operationLabel.replace(/"/g, '""')}"`,
        Math.round(s.durationMs),
        s.status,
        s.payloadKb ?? '',
      ].join(';')
    );
    const blob = new Blob([`\uFEFF${[header.join(';'), ...rows].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Diagnostic_Latence_Sync_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onTriggerToast?.(
      `Export CSV des temps de latence (${filteredSamples.length} mesure(s)) téléchargé.`
    );
  };

  const healthVerdict =
    !isEffectiveOnline
      ? { label: 'Mode hors-ligne', tone: 'text-amber-700 dark:text-amber-400', icon: WifiOff }
      : stats.p95Ms > 1200 || stats.successRatePct < 85
        ? { label: 'Réseau dégradé', tone: 'text-rose-700 dark:text-rose-400', icon: AlertTriangle }
        : { label: 'Latence nominale', tone: 'text-emerald-700 dark:text-emerald-400', icon: CheckCircle2 };

  const VerdictIcon = healthVerdict.icon;

  return (
    <section
      data-testid="sync-latency-analytics-panel"
      aria-label="Analyse des temps de latence de synchronisation"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* En-tête */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Activity className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Diagnostic réseau &amp; télémétrie</span>
            <span aria-hidden="true">·</span>
            <span className={`inline-flex items-center gap-1 font-semibold ${healthVerdict.tone}`}>
              <VerdictIcon className="w-3.5 h-3.5" />
              <span>{healthVerdict.label}</span>
            </span>
          </div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-0.5">
            Analyse des temps de latence de synchronisation
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Suivi chronologique des temps de réponse (ms), distribution par tranche et comparaison par flux pour isoler les goulots d&apos;étranglement réseau.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={channelFilter}
            onChange={(e) =>
              setChannelFilter(e.target.value as 'ALL' | SyncLatencySample['channel'])
            }
            aria-label="Filtrer par flux de synchronisation"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
          >
            <option value="ALL">Tous les flux</option>
            <option value="Coffre Serveur">Coffre Serveur</option>
            <option value="Projets">Projets</option>
            <option value="Documents">Documents</option>
            <option value="File Différée">File Différée</option>
            <option value="Sonde Réseau">Sonde Réseau</option>
          </select>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            {([20, 50, 120] as const).map((lim) => (
              <button
                key={lim}
                type="button"
                onClick={() => setWindowLimit(lim)}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                  windowLimit === lim
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {lim === 120 ? 'Tout' : `${lim} pts`}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="run-sync-latency-probe-btn"
            disabled={isProbing}
            onClick={() => void handleRunLiveNetworkProbe()}
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isProbing ? 'animate-spin' : ''}`} />
            <span>{isProbing ? 'Mesure...' : 'Tester la latence'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportLatencyCsv}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* Bandeau KPIs latence */}
      <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 text-xs">
        <div className="px-4 py-3">
          <div className="text-slate-500 dark:text-slate-400">Latence moyenne</div>
          <div className="mt-0.5 text-lg font-mono font-extrabold tabular-nums text-slate-900 dark:text-white">
            {stats.avgMs} ms
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-500 dark:text-slate-400">Médiane (P50)</div>
          <div className="mt-0.5 text-lg font-mono font-extrabold tabular-nums text-blue-600 dark:text-blue-400">
            {stats.p50Ms} ms
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-500 dark:text-slate-400">Percentile P95</div>
          <div
            className={`mt-0.5 text-lg font-mono font-extrabold tabular-nums ${
              stats.p95Ms >= 1000
                ? 'text-rose-600 dark:text-rose-400'
                : stats.p95Ms >= 500
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {stats.p95Ms} ms
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-slate-500 dark:text-slate-400">Pic observé</div>
          <div className="mt-0.5 text-lg font-mono font-extrabold tabular-nums text-slate-900 dark:text-white">
            {stats.maxMs} ms
          </div>
        </div>
        <div className="px-4 py-3 col-span-2 sm:col-span-1">
          <div className="text-slate-500 dark:text-slate-400">Succès réseau</div>
          <div className="mt-0.5 text-lg font-mono font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.successRatePct}%
          </div>
        </div>
      </div>

      {/* Grille de graphiques Recharts */}
      <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Graphique 1 : Courbe chronologique de la latence (ms) */}
        <div className="lg:col-span-7 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <h4 className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Évolution chronologique de la latence (ms)</span>
            </h4>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              SLA cible &le; 300 ms · Alerte &ge; 1 000 ms
            </span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={timelineData}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="syncLatencyAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis
                  dataKey="timeLabel"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickLine={false}
                  unit=" ms"
                  width={56}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: 11,
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                  }}
                  formatter={(value) => [`${Number(value ?? 0)} ms`, 'Latence']}
                  labelFormatter={(label, payload) => {
                    const row = payload?.[0]?.payload;
                    return row
                      ? `${label} · ${row.channel} — ${row.operationLabel}`
                      : String(label);
                  }}
                />
                <ReferenceLine
                  y={300}
                  stroke="#16a34a"
                  strokeDasharray="4 4"
                  strokeOpacity={0.7}
                />
                <ReferenceLine
                  y={1000}
                  stroke="#dc2626"
                  strokeDasharray="4 4"
                  strokeOpacity={0.75}
                />
                <Area
                  type="monotone"
                  dataKey="durationMs"
                  stroke="#2563eb"
                  strokeWidth={2}
                  fill="url(#syncLatencyAreaFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Graphique 2 : Distribution par tranche de latence */}
        <div className="lg:col-span-5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <h4 className="font-bold text-slate-900 dark:text-white">
              Distribution des temps de réponse
            </h4>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {filteredSamples.length} mesure(s)
            </span>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={distributionBuckets}
                margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis
                  dataKey="bucket"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickLine={false}
                  width={34}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: 11,
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                  }}
                  formatter={(value) => [`${Number(value ?? 0)} opération(s)`, 'Volume']}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {distributionBuckets.map((entry) => (
                    <Cell key={entry.bucket} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Graphique 3 : Latence moyenne par flux / canal */}
        <div className="lg:col-span-12 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <h4 className="font-bold text-slate-900 dark:text-white">
              Latence moyenne et pic par canal de synchronisation
            </h4>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Permet d&apos;identifier quel module (Coffre Serveur, Documents, Projets ou File Différée) génère le plus de délai réseau.
            </span>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={channelAverages}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  unit=" ms"
                />
                <YAxis
                  type="category"
                  dataKey="channel"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  width={110}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: 11,
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                  }}
                  formatter={(value, name) => [
                    `${Number(value ?? 0)} ms`,
                    name === 'avgMs' ? 'Moyenne' : 'Pic max',
                  ]}
                />
                <Bar dataKey="avgMs" fill="#2563eb" radius={[0, 4, 4, 0]} barSize={14} />
                <Bar dataKey="maxMs" fill="#94a3b8" radius={[0, 4, 4, 0]} barSize={10} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
};
