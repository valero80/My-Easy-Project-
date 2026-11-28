import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Mail,
  Send,
  X,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import { ExportableDocument } from '../utils/exporters';
import {
  computeOverdueInvoicesBeyondDays,
  OverdueInvoiceSummaryItem,
} from './OverdueInvoices30DaysKpiWidget';

interface ClientProfileLite {
  id?: string;
  name?: string;
  companyName?: string;
  email?: string;
  phone?: string;
}

interface DispatchInvoiceResult {
  invoiceId: string;
  docNumber: string;
  clientName: string;
  clientEmail: string;
  status: 'sent_live' | 'mailto_fallback' | 'skipped_no_email' | 'failed';
  providerMode: string;
  mailtoUrl?: string;
  error?: string;
}

interface BulkRequestReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantId: string;
  companyName: string;
  senderName: string;
  currency: Currency;
  documents: ExportableDocument[];
  clientProfiles?: ClientProfileLite[];
  onTriggerToast: (msg: string) => void;
  onRecordAuditLog?: (action: string, target: string, details: string) => void;
}

const DEFAULT_SUBJECT_TEMPLATE =
  'Demande de justificatif de règlement — Facture {docNumber} ({daysOverdue}j de retard)';

const DEFAULT_BODY_TEMPLATE =
  'Bonjour {clientName},\n\nSauf erreur ou omission de notre part, la facture {docNumber} (projet : {projectName}), échue le {dueDate} (soit {daysOverdue} jours de retard), présente un solde restant dû de {remainingFormatted}.\n\nSi votre paiement a déjà été effectué, merci de nous transmettre votre justificatif de règlement (reçu bancaire ou bordereau de virement) en réponse à ce message afin de mettre à jour votre compte immédiatement.\n\nDans le cas contraire, nous vous remercions de bien vouloir procéder au règlement sous 48 heures.\n\nCordialement,\n{senderName}\n{companyName}';

export const BulkRequestReceiptModal: React.FC<BulkRequestReceiptModalProps> = ({
  isOpen,
  onClose,
  tenantId,
  companyName,
  senderName,
  currency,
  documents,
  clientProfiles = [],
  onTriggerToast,
  onRecordAuditLog,
}) => {
  const overdueInvoices = useMemo<OverdueInvoiceSummaryItem[]>(
    () => computeOverdueInvoicesBeyondDays(documents, 30),
    [documents]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [emailOverrides, setEmailOverrides] = useState<Record<string, string>>({});
  const [subjectTemplate, setSubjectTemplate] = useState(DEFAULT_SUBJECT_TEMPLATE);
  const [bodyTemplate, setBodyTemplate] = useState(DEFAULT_BODY_TEMPLATE);
  const [showTemplateEditor, setShowTemplateEditor] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [dispatchResults, setDispatchResults] = useState<DispatchInvoiceResult[] | null>(null);
  const [dispatchSummary, setDispatchSummary] = useState<{
    totalTargeted: number;
    liveDeliveredCount: number;
    mailtoFallbackCount: number;
    skippedCount: number;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  const resolvedEmailByInvoiceId = useMemo(() => {
    const map: Record<string, string> = {};
    overdueInvoices.forEach((item) => {
      const doc = item.doc;
      if (emailOverrides[doc.id] !== undefined) {
        map[doc.id] = emailOverrides[doc.id];
        return;
      }
      const fromDoc = (doc.clientEmail || '').trim();
      if (fromDoc) {
        map[doc.id] = fromDoc;
        return;
      }
      const clientKey = doc.clientName.trim().toLowerCase();
      const matchedProfile = clientProfiles.find(
        (cp) =>
          (cp.companyName || '').trim().toLowerCase() === clientKey ||
          (cp.name || '').trim().toLowerCase() === clientKey
      );
      map[doc.id] = (matchedProfile?.email || '').trim();
    });
    return map;
  }, [overdueInvoices, emailOverrides, clientProfiles]);

  useEffect(() => {
    if (isOpen) {
      setSelectedIds(overdueInvoices.map((item) => item.doc.id));
      setDispatchResults(null);
      setDispatchSummary(null);
      setErrorMessage('');
    }
  }, [isOpen, overdueInvoices]);

  if (!isOpen) return null;

  const selectedInvoices = overdueInvoices.filter((item) => selectedIds.includes(item.doc.id));
  const totalSelectedAmount = selectedInvoices.reduce((acc, item) => acc + item.remainingAmount, 0);
  const validEmailSelectedCount = selectedInvoices.filter((item) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((resolvedEmailByInvoiceId[item.doc.id] || '').trim())
  ).length;

  const handleToggleAll = () => {
    if (selectedIds.length === overdueInvoices.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(overdueInvoices.map((item) => item.doc.id));
    }
  };

  const handleToggleInvoice = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleDispatchBulkRequest = async () => {
    if (selectedInvoices.length === 0) {
      setErrorMessage('Sélectionnez au moins une facture en retard (> 30 jours).');
      return;
    }
    setIsSending(true);
    setErrorMessage('');
    try {
      const payload = {
        tenantId,
        companyName,
        senderName,
        subjectTemplate,
        bodyTemplate,
        invoices: selectedInvoices.map((item) => ({
          id: item.doc.id,
          docNumber: item.doc.docNumber,
          clientName: item.doc.clientName,
          clientEmail: (resolvedEmailByInvoiceId[item.doc.id] || '').trim(),
          projectName: item.doc.projectName,
          dueDate: item.doc.dueDate,
          daysOverdue: item.daysOverdue,
          remainingAmount: item.remainingAmount,
          currency: item.doc.currency || currency,
          remainingFormatted: formatCurrency(item.remainingAmount, item.doc.currency || currency),
        })),
      };

      const res = await fetch('/api/documents/bulk-request-receipt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setErrorMessage(data?.error || 'Échec lors de la relance groupée des justificatifs.');
        return;
      }

      setDispatchResults(Array.isArray(data.results) ? data.results : []);
      setDispatchSummary({
        totalTargeted: Number(data.totalTargeted) || selectedInvoices.length,
        liveDeliveredCount: Number(data.liveDeliveredCount) || 0,
        mailtoFallbackCount: Number(data.mailtoFallbackCount) || 0,
        skippedCount: Number(data.skippedCount) || 0,
      });

      const summaryMsg =
        data.liveDeliveredCount > 0
          ? `Relance groupée effectuée : ${data.liveDeliveredCount} e-mail(s) envoyé(s) en direct${
              data.mailtoFallbackCount > 0
                ? `, ${data.mailtoFallbackCount} prêt(s) en ouverture directe`
                : ''
            }.`
          : `Relance groupée préparée : ${data.mailtoFallbackCount} lien(s) e-mail direct(s) généré(s) pour envoi immédiat.`;

      onTriggerToast(summaryMsg);
      onRecordAuditLog?.(
        'RELANCE GROUPÉE JUSTIFICATIFS (> 30J)',
        `${selectedInvoices.length} facture(s)`,
        `Demande groupée de justificatifs de paiement déclenchée pour ${selectedInvoices.length} facture(s) échues > 30j (${data.liveDeliveredCount} live, ${data.mailtoFallbackCount} relais mailto, ${data.skippedCount} ignorée(s)).`
      );
    } catch {
      setErrorMessage('Impossible de joindre le serveur de messagerie pour la relance groupée.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-request-receipt-title"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
              <Mail className="w-4 h-4 shrink-0" />
              <span>Recouvrement Automatisé · Factures Impayées &gt; 30 jours</span>
            </div>
            <h2
              id="bulk-request-receipt-title"
              className="text-lg font-bold text-slate-900 dark:text-white mt-0.5"
            >
              Bulk Request Receipt — Relance Groupée de Justificatifs
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Envoyez un e-mail de demande de reçu / justificatif de paiement à tous les clients présentant des factures échues depuis plus de 30 jours.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            aria-label="Fermer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Factures impayées &gt; 30 jours
              </div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {selectedInvoices.length}{' '}
                <span className="text-xs font-normal text-slate-500">
                  / {overdueInvoices.length} sélectionnée(s)
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Solde cumulé à justifier
              </div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {formatCurrency(totalSelectedAmount, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Destinataires e-mail valides
              </div>
              <div className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {validEmailSelectedCount}{' '}
                <span className="text-xs font-normal text-slate-500">
                  client(s) joignable(s)
                </span>
              </div>
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {dispatchSummary && dispatchResults && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Exécution terminée · {dispatchSummary.liveDeliveredCount} envoyé(s) en direct ·{' '}
                    {dispatchSummary.mailtoFallbackCount} relais direct(s) ·{' '}
                    {dispatchSummary.skippedCount} ignoré(s)
                  </span>
                </div>
              </div>
              <div className="divide-y divide-emerald-200/70 dark:divide-emerald-900/60 text-xs">
                {dispatchResults.map((resItem) => (
                  <div
                    key={`${resItem.invoiceId}_${resItem.docNumber}`}
                    className="py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {resItem.docNumber}
                      </span>{' '}
                      <span className="text-slate-600 dark:text-slate-300">
                        · {resItem.clientName} ({resItem.clientEmail || 'aucun e-mail'})
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {resItem.status === 'sent_live' ? (
                        <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                          Envoyé ({resItem.providerMode})
                        </span>
                      ) : resItem.status === 'mailto_fallback' && resItem.mailtoUrl ? (
                        <a
                          href={resItem.mailtoUrl}
                          className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300 font-semibold hover:underline"
                        >
                          <span>Ouvrir dans Messagerie</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-300 font-medium">
                          {resItem.error || 'Ignoré'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {overdueInvoices.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                Aucune facture impayée en retard de plus de 30 jours
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tous vos comptes clients sont à jour ou sous le seuil critique des 30 jours.
              </p>
            </div>
          ) : (
            <>
              {/* Template Editor Toggle */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowTemplateEditor((prev) => !prev)}
                  className="w-full px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <span>Modèle d&apos;e-mail de relance automatisée</span>
                  <span className="text-blue-600 dark:text-blue-400">
                    {showTemplateEditor ? 'Masquer' : 'Personnaliser'}
                  </span>
                </button>
                {showTemplateEditor && (
                  <div className="p-4 space-y-3 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Objet de l&apos;e-mail
                      </label>
                      <input
                        type="text"
                        value={subjectTemplate}
                        onChange={(e) => setSubjectTemplate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Corps du message (variables : {'{clientName}'}, {'{docNumber}'}, {'{projectName}'}, {'{dueDate}'}, {'{daysOverdue}'}, {'{remainingFormatted}'})
                      </label>
                      <textarea
                        rows={5}
                        value={bodyTemplate}
                        onChange={(e) => setBodyTemplate(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white font-sans"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Target Invoices Table */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-3 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={
                              overdueInvoices.length > 0 &&
                              selectedIds.length === overdueInvoices.length
                            }
                            onChange={handleToggleAll}
                            className="rounded border-slate-300 text-blue-600 cursor-pointer"
                            aria-label="Tout sélectionner"
                          />
                        </th>
                        <th className="py-2.5 px-3">Facture &amp; Retard</th>
                        <th className="py-2.5 px-3">Client &amp; Projet</th>
                        <th className="py-2.5 px-3">E-mail Destinataire</th>
                        <th className="py-2.5 px-3 text-right">Reste Dû</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {overdueInvoices.map((item) => {
                        const doc = item.doc;
                        const isChecked = selectedIds.includes(doc.id);
                        const emailVal = resolvedEmailByInvoiceId[doc.id] || '';
                        const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal.trim());
                        return (
                          <tr
                            key={doc.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleInvoice(doc.id)}
                                className="rounded border-slate-300 text-blue-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="font-mono font-semibold text-slate-900 dark:text-white">
                                {doc.docNumber}
                              </div>
                              <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 font-mono tabular-nums">
                                <Clock className="w-3 h-3" />
                                <span>+{item.daysOverdue}j · Échue {doc.dueDate}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900 dark:text-white">
                                {doc.clientName}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                                {doc.projectName}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <input
                                type="email"
                                value={emailVal}
                                onChange={(e) =>
                                  setEmailOverrides((prev) => ({
                                    ...prev,
                                    [doc.id]: e.target.value,
                                  }))
                                }
                                placeholder="client@entreprise.com"
                                className={`w-full min-w-[200px] rounded-lg border px-2.5 py-1.5 text-xs bg-white dark:bg-slate-950 text-slate-900 dark:text-white ${
                                  isEmailValid
                                    ? 'border-slate-300 dark:border-slate-700'
                                    : 'border-amber-400 dark:border-amber-700'
                                }`}
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                              {formatCurrency(item.remainingAmount, doc.currency || currency)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Envoi réel via SendGrid / Resend si configuré, ou liens directs prêts à l&apos;expédition.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Fermer
            </button>
            <button
              type="button"
              disabled={isSending || selectedInvoices.length === 0}
              onClick={handleDispatchBulkRequest}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isSending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>
                {isSending
                  ? 'Envoi en cours...'
                  : `Envoyer Bulk Request Receipt (${selectedInvoices.length})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
