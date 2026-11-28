import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Mail,
  MessageCircle,
  RefreshCw,
  Send,
  Smartphone,
} from 'lucide-react';

export interface NotificationDeliveryPreferences {
  enableWhatsApp: boolean;
  enableSms: boolean;
  enableEmail: boolean;
  defaultRecipientPhone: string;
  defaultRecipientEmail: string;
}

export function getNotificationDeliveryPrefsStorageKey(tenantId: string): string {
  const safeTenant = (tenantId || 'default_tenant').trim() || 'default_tenant';
  return `mep_${safeTenant}_real_notification_delivery_prefs_v1`;
}

export function loadNotificationDeliveryPreferences(
  tenantId: string,
  fallbackEmail = '',
  fallbackPhone = ''
): NotificationDeliveryPreferences {
  const defaults: NotificationDeliveryPreferences = {
    enableWhatsApp: true,
    enableSms: true,
    enableEmail: true,
    defaultRecipientPhone: fallbackPhone,
    defaultRecipientEmail: fallbackEmail,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(getNotificationDeliveryPrefsStorageKey(tenantId));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      enableWhatsApp: parsed.enableWhatsApp !== false,
      enableSms: parsed.enableSms !== false,
      enableEmail: parsed.enableEmail !== false,
      defaultRecipientPhone: String(parsed.defaultRecipientPhone || fallbackPhone || ''),
      defaultRecipientEmail: String(parsed.defaultRecipientEmail || fallbackEmail || ''),
    };
  } catch {
    return defaults;
  }
}

export function saveNotificationDeliveryPreferences(
  tenantId: string,
  prefs: NotificationDeliveryPreferences
): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(getNotificationDeliveryPrefsStorageKey(tenantId), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

interface ProviderStatusPayload {
  email: {
    liveConfigured: boolean;
    activeProvider: string;
    senderIdentity: string;
    requiredEnvVars: string[];
  };
  sms: {
    liveConfigured: boolean;
    activeProvider: string;
    senderIdentity: string;
    requiredEnvVars: string[];
  };
  whatsapp: {
    liveConfigured: boolean;
    activeProvider: string;
    senderIdentity: string;
    requiredEnvVars: string[];
  };
}

interface TestDeliveryResult {
  channel: 'whatsapp' | 'sms' | 'email';
  providerLiveDispatched: boolean;
  deliveryChannelMode: string;
  providerReceiptId: string;
  providerError?: string;
  directHandoffUrl?: string;
  destination: string;
  sentAt: string;
}

export interface RealtimeNotificationDeliverySettingsPanelProps {
  tenantId: string;
  companyName: string;
  prefs: NotificationDeliveryPreferences;
  onUpdatePrefs: (next: NotificationDeliveryPreferences) => void;
  onTriggerToast?: (msg: string) => void;
}

export const RealtimeNotificationDeliverySettingsPanel: React.FC<
  RealtimeNotificationDeliverySettingsPanelProps
> = ({ tenantId, companyName, prefs, onUpdatePrefs, onTriggerToast }) => {
  const [providerStatus, setProviderStatus] = useState<ProviderStatusPayload | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [testChannel, setTestChannel] = useState<'whatsapp' | 'sms' | 'email'>('email');
  const [testPhone, setTestPhone] = useState(prefs.defaultRecipientPhone || '');
  const [testEmail, setTestEmail] = useState(prefs.defaultRecipientEmail || '');
  const [testMessage, setTestMessage] = useState(
    `[${companyName}] Test de livraison réelle sur votre terminal — les notifications automatiques sont opérationnelles.`
  );
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [lastTestResult, setLastTestResult] = useState<TestDeliveryResult | null>(null);

  const fetchProviderStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/messaging/providers/status');
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && data.providers) {
          setProviderStatus(data.providers as ProviderStatusPayload);
        }
      }
    } catch {
      // Ignore network errors
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void fetchProviderStatus();
  }, []);

  const handleRunTestDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSendingTest(true);
    setLastTestResult(null);
    try {
      const res = await fetch('/api/messaging/test-delivery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyName,
          channel: testChannel,
          recipientName: 'Destinataire Test',
          recipientPhone: testPhone.trim(),
          recipientEmail: testEmail.trim(),
          subject: `[${companyName}] Vérification de livraison réelle`,
          body: testMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        onTriggerToast?.(data?.message || "Impossible d'envoyer le message de test.");
        return;
      }
      const rec = data.record;
      const result: TestDeliveryResult = {
        channel: testChannel,
        providerLiveDispatched: Boolean(rec?.providerLiveDispatched),
        deliveryChannelMode: String(rec?.deliveryChannelMode || 'direct_handoff'),
        providerReceiptId: String(rec?.providerReceiptId || ''),
        providerError: rec?.providerError,
        directHandoffUrl: rec?.directHandoffUrl,
        destination: testChannel === 'email' ? testEmail.trim() : testPhone.trim(),
        sentAt: rec?.sentAt || new Date().toISOString(),
      };
      setLastTestResult(result);
      onTriggerToast?.(
        result.providerLiveDispatched
          ? `Notification réelle livrée via ${result.deliveryChannelMode} (${result.providerReceiptId}).`
          : `Relais direct préparé pour ${result.destination}. Utilisez le bouton d'envoi direct ou configurez les variables serveur.`
      );
    } catch {
      onTriggerToast?.('Erreur réseau lors du test de livraison.');
    } finally {
      setIsSendingTest(false);
    }
  };

  const isSafeHandoffUrl = (url?: string): boolean => {
    if (!url) return false;
    return (
      url.startsWith('https://wa.me/') ||
      url.startsWith('sms:') ||
      url.startsWith('mailto:')
    );
  };

  return (
    <section
      data-testid="realtime-notification-delivery-settings"
      aria-label="Passerelles de livraison réelle WhatsApp, SMS et E-mail"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 text-xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Livraison réelle des notifications (WhatsApp, SMS &amp; E-mail)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Routage serveur vers les opérateurs réels (SMTP / Resend / SendGrid / Brevo, Twilio SMS / Vonage, Meta WhatsApp Cloud API / Twilio WhatsApp) avec relais terminal direct.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchProviderStatus()}
          disabled={loadingStatus}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
          <span>Vérifier les passerelles</span>
        </button>
      </div>

      {/* État des 3 canaux + interrupteurs d'activation */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {(
          [
            {
              key: 'whatsapp' as const,
              title: 'WhatsApp Business',
              icon: <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
              enabled: prefs.enableWhatsApp,
              toggle: () =>
                onUpdatePrefs({ ...prefs, enableWhatsApp: !prefs.enableWhatsApp }),
              status: providerStatus?.whatsapp,
            },
            {
              key: 'sms' as const,
              title: 'SMS Mobile (E.164)',
              icon: <Smartphone className="w-4 h-4 text-blue-600 dark:text-sky-400" />,
              enabled: prefs.enableSms,
              toggle: () => onUpdatePrefs({ ...prefs, enableSms: !prefs.enableSms }),
              status: providerStatus?.sms,
            },
            {
              key: 'email' as const,
              title: 'E-mail Transactionnel',
              icon: <Mail className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
              enabled: prefs.enableEmail,
              toggle: () => onUpdatePrefs({ ...prefs, enableEmail: !prefs.enableEmail }),
              status: providerStatus?.email,
            },
          ] as const
        ).map((ch) => (
          <div
            key={ch.key}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
                {ch.icon}
                <span>{ch.title}</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={ch.enabled}
                onClick={ch.toggle}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                  ch.enabled
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500'
                }`}
              >
                {ch.enabled ? 'Actif' : 'Pause'}
              </button>
            </div>

            {ch.status ? (
              <div className="space-y-1 text-[11px]">
                <div className="flex items-center gap-1.5 font-semibold">
                  {ch.status.liveConfigured ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="text-emerald-700 dark:text-emerald-300">
                        Passerelle serveur connectée ({ch.status.activeProvider})
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="text-amber-700 dark:text-amber-300">
                        Relais terminal direct (secrets serveur à définir)
                      </span>
                    </>
                  )}
                </div>
                {ch.status.senderIdentity && (
                  <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Expéditeur : {ch.status.senderIdentity}
                  </div>
                )}
                {!ch.status.liveConfigured && ch.status.requiredEnvVars.length > 0 && (
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono break-words">
                    Secrets : {ch.status.requiredEnvVars.join(' / ')}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-[11px] text-slate-400">Vérification en cours…</div>
            )}
          </div>
        ))}
      </div>

      {/* Coordonnées destinataire par défaut pour alertes internes (stock, budget, jalons) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Numéro mobile / WhatsApp destinataire par défaut (format international E.164)
          </label>
          <input
            type="tel"
            value={prefs.defaultRecipientPhone}
            onChange={(e) => {
              const val = e.target.value;
              onUpdatePrefs({ ...prefs, defaultRecipientPhone: val });
              setTestPhone(val);
            }}
            placeholder="Ex : +237699001122 ou +33612345678"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
            Adresse e-mail destinataire par défaut pour les alertes automatiques
          </label>
          <input
            type="email"
            value={prefs.defaultRecipientEmail}
            onChange={(e) => {
              const val = e.target.value;
              onUpdatePrefs({ ...prefs, defaultRecipientEmail: val });
              setTestEmail(val);
            }}
            placeholder="Ex : direction@votre-entreprise.com"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Test d'envoi réel vers un terminal */}
      <form
        onSubmit={handleRunTestDelivery}
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-slate-900 dark:text-white">
            Tester la livraison réelle vers un terminal
          </span>
          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-900">
            {(['whatsapp', 'sms', 'email'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setTestChannel(ch)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  testChannel === ch
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {ch === 'whatsapp' ? 'WhatsApp' : ch === 'sms' ? 'SMS' : 'E-mail'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-4">
            {testChannel === 'email' ? (
              <input
                type="email"
                required
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="destinataire@domaine.com"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
            ) : (
              <input
                type="tel"
                required
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="+237699001122"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
            )}
          </div>
          <div className="md:col-span-5">
            <input
              type="text"
              required
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={isSendingTest}
              className="w-full px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSendingTest ? 'Envoi…' : 'Envoyer un test'}</span>
            </button>
          </div>
        </div>

        {lastTestResult && (
          <div
            className={`p-3 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              lastTestResult.providerLiveDispatched
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="space-y-0.5">
              <div className="font-bold">
                {lastTestResult.providerLiveDispatched
                  ? `Livré réellement via ${lastTestResult.deliveryChannelMode}`
                  : 'Passerelle opérateur non configurée côté serveur — relais terminal direct prêt'}
              </div>
              <div className="font-mono text-[11px] opacity-90">
                Destinataire : {lastTestResult.destination} · Référence :{' '}
                {lastTestResult.providerReceiptId}
              </div>
              {lastTestResult.providerError && (
                <div className="text-[11px] text-rose-700 dark:text-rose-300">
                  Détail opérateur : {lastTestResult.providerError}
                </div>
              )}
            </div>

            {!lastTestResult.providerLiveDispatched &&
              isSafeHandoffUrl(lastTestResult.directHandoffUrl) && (
                <a
                  href={lastTestResult.directHandoffUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ouvrir sur le terminal</span>
                </a>
              )}
          </div>
        )}
      </form>
    </section>
  );
};
