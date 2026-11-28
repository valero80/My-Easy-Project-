import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  History,
  PlusCircle,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  DocumentCustomizationConfig,
  exportOfficialPaymentReceiptToPDF,
  getBilateralPaymentReceiptLegalClauses,
  getOfficialPaymentSourceLabel,
  numberToFrenchWords,
  OfficialPaymentReceiptRecord,
  OfficialPaymentSourceType,
} from '../utils/exporters';
import { Currency, formatCurrency, getOfficialCurrencyCode } from '../utils/i18n';

export interface OfficialPaymentReceiptModalProps {
  receipt: OfficialPaymentReceiptRecord | null;
  receiptHistory: OfficialPaymentReceiptRecord[];
  customization: DocumentCustomizationConfig;
  onSelectReceipt: (receipt: OfficialPaymentReceiptRecord) => void;
  onClose: () => void;
  onTriggerToast?: (msg: string) => void;
}

export const OfficialPaymentReceiptModal: React.FC<OfficialPaymentReceiptModalProps> = ({
  receipt,
  receiptHistory,
  customization,
  onSelectReceipt,
  onClose,
  onTriggerToast,
}) => {
  const [copiedHash, setCopiedHash] = useState(false);

  if (!receipt) return null;

  const legalClauses = getBilateralPaymentReceiptLegalClauses(receipt);
  const currencyCode = getOfficialCurrencyCode(receipt.currency);
  const amountWords = numberToFrenchWords(Math.round(receipt.amountPaidNow));
  const amountWordsCapitalized = amountWords.charAt(0).toUpperCase() + amountWords.slice(1);

  const handleDownloadPdf = () => {
    const filename = exportOfficialPaymentReceiptToPDF(receipt, customization);
    onTriggerToast?.(`Reçu officiel de versement téléchargé (${filename}).`);
  };

  const handleCopySeal = async () => {
    const summary = `REÇU OFFICIEL N° ${receipt.receiptNumber} | Pièce : ${receipt.documentNumber} | Client : ${receipt.clientName} | Montant : ${formatCurrency(receipt.amountPaidNow, receipt.currency)} | Mode : ${receipt.paymentMethod} | Réf : ${receipt.paymentReference || 'N/A'} | Empreinte SHA-256 : ${receipt.verificationHash}`;
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2000);
      onTriggerToast?.('Référence et empreinte cryptographique du reçu copiées.');
    } catch {
      onTriggerToast?.('Impossible de copier dans le presse-papiers.');
    }
  };

  return (
    <div
      data-testid="official-payment-receipt-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="official-payment-receipt-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden text-xs">
        {/* En-tête */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-600 text-white font-mono font-semibold text-[10px]">
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>{receipt.receiptNumber}</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-md font-semibold text-[10px] ${
                  receipt.isFullySettled
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                }`}
              >
                {receipt.isFullySettled
                  ? 'Quittance — Soldé intégralement'
                  : 'Reçu d’acompte / Règlement partiel'}
              </span>
            </div>
            <h3
              id="official-payment-receipt-title"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mt-1.5"
            >
              Reçu Officiel de Versement &amp; Quittance Juridique Bilatérale
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Émis le {receipt.issuedDateDisplay} · {receipt.sourceTypeLabel} ({receipt.documentNumber})
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="download-official-receipt-pdf-btn"
              onClick={handleDownloadPdf}
              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Télécharger le Reçu (PDF)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le reçu officiel"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Corps scrollable */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Sélecteur d'historique si plusieurs reçus */}
          {receiptHistory.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <History className="w-3.5 h-3.5 text-slate-400" />
                <span>Reçus de versement archivés ({receiptHistory.length})</span>
              </span>
              <select
                value={receipt.id}
                onChange={(e) => {
                  const found = receiptHistory.find((r) => r.id === e.target.value);
                  if (found) onSelectReceipt(found);
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-800 dark:text-slate-200 max-w-[340px]"
              >
                {receiptHistory.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.receiptNumber} · {item.clientName} ({formatCurrency(item.amountPaidNow, item.currency)})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Identification des deux parties */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Le Prestataire / Bénéficiaire (Émetteur)
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {receipt.companyName}
              </div>
              {receipt.companyAddress && (
                <div className="text-slate-600 dark:text-slate-300">{receipt.companyAddress}</div>
              )}
              {receipt.companyTaxId && (
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  ID Fiscal / RCCM : {receipt.companyTaxId}
                </div>
              )}
              <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                Opérateur habilité : <span className="font-medium text-slate-700 dark:text-slate-200">{receipt.recordedBy}</span>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Le Client / Payeur (Partie Versante)
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                {receipt.clientName}
              </div>
              <div className="text-slate-600 dark:text-slate-300">
                Projet / Affaire : <span className="font-medium">{receipt.projectName || 'Prestation générale'}</span>
              </div>
              {(receipt.clientEmail || receipt.clientPhone) && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {[receipt.clientEmail, receipt.clientPhone].filter(Boolean).join(' · ')}
                </div>
              )}
              <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                Pièce imputée : <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{receipt.documentNumber}</span>
              </div>
            </div>
          </div>

          {/* Somme versée en chiffres et en toutes lettres */}
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/25 space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                Somme effectivement versée ce jour
              </span>
              <span className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                {formatCurrency(receipt.amountPaidNow, receipt.currency)}
              </span>
            </div>
            <p className="text-xs italic text-slate-700 dark:text-slate-200 border-t border-emerald-200/80 dark:border-emerald-900/50 pt-2">
              Arrêté le présent reçu à la somme en toutes lettres de :{' '}
              <strong className="not-italic text-slate-900 dark:text-white">
                {amountWordsCapitalized} ({currencyCode})
              </strong>
              .
            </p>
          </div>

          {/* Ventilation comptable */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Pièce (TTC)</div>
              <div className="font-mono font-bold tabular-nums text-sm text-slate-900 dark:text-white mt-0.5">
                {formatCurrency(receipt.totalDocumentAmount, receipt.currency)}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Cumul Encaissé</div>
              <div className="font-mono font-bold tabular-nums text-sm text-emerald-600 dark:text-emerald-400 mt-0.5">
                {formatCurrency(receipt.cumulativePaidAmount, receipt.currency)}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Solde Restant</div>
              <div
                className={`font-mono font-bold tabular-nums text-sm mt-0.5 ${
                  receipt.isFullySettled
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {receipt.isFullySettled
                  ? '0 (Soldé)'
                  : formatCurrency(receipt.remainingBalance, receipt.currency)}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Mode &amp; Référence</div>
              <div className="font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                {receipt.paymentMethod}
              </div>
              <div className="font-mono text-[10px] text-slate-500 truncate">
                {receipt.paymentReference || 'Réf. interne'}
              </div>
            </div>
          </div>

          {receipt.paymentNote && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-white">Note d&apos;imputation : </span>
              {receipt.paymentNote}
            </div>
          )}

          {/* Clauses Juridiques Bilatérales */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-4 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold">
              <Scale className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
              <span>Clauses Juridiques Bilatérales — Protection du Client et du Prestataire</span>
            </div>
            <div className="space-y-2.5">
              {legalClauses.map((clause) => (
                <div
                  key={clause.article}
                  className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 space-y-1"
                >
                  <div className="font-bold text-slate-900 dark:text-white text-[11px]">
                    {clause.article} — {clause.title}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {clause.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Pied : Scellé SHA-256 & Actions */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
              Empreinte SHA-256 : {receipt.verificationHash}
            </span>
            <button
              type="button"
              onClick={handleCopySeal}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              {copiedHash ? (
                <>
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  <span>Copié</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copier</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exporter PDF Officiel</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MODALE : ENREGISTRER UN AUTRE PAIEMENT CLIENT & GÉNÉRER LE REÇU OFFICIEL
// ============================================================================

export interface StandaloneOtherPaymentPayload {
  sourceType: OfficialPaymentSourceType;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  projectName: string;
  documentNumber: string;
  amountPaidNow: number;
  totalDocumentAmount: number;
  paymentMethod: string;
  paymentReference: string;
  paymentNote: string;
}

export interface StandaloneOtherPaymentModalProps {
  isOpen: boolean;
  currency: Currency;
  projectNames: string[];
  clientSuggestions: Array<{ name: string; email?: string; phone?: string }>;
  onClose: () => void;
  onSubmit: (payload: StandaloneOtherPaymentPayload) => void;
}

export const StandaloneOtherPaymentModal: React.FC<StandaloneOtherPaymentModalProps> = ({
  isOpen,
  currency,
  projectNames,
  clientSuggestions,
  onClose,
  onSubmit,
}) => {
  const [sourceType, setSourceType] = useState<OfficialPaymentSourceType>('deposit');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [projectName, setProjectName] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [amountPaidNow, setAmountPaidNow] = useState('');
  const [totalDocumentAmount, setTotalDocumentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Virement bancaire');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNote, setPaymentNote] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const paid = Math.max(0, Number(amountPaidNow) || 0);
    if (!clientName.trim() || paid <= 0) return;
    const total = Math.max(paid, Number(totalDocumentAmount) || paid);

    onSubmit({
      sourceType,
      clientName: clientName.trim(),
      clientEmail: clientEmail.trim(),
      clientPhone: clientPhone.trim(),
      projectName: projectName.trim() || 'Versement hors projet spécifique',
      documentNumber:
        documentNumber.trim() || `VERS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
      amountPaidNow: paid,
      totalDocumentAmount: total,
      paymentMethod,
      paymentReference: paymentReference.trim() || `REF-${Date.now().toString().slice(-6)}`,
      paymentNote: paymentNote.trim(),
    });

    setClientName('');
    setClientEmail('');
    setClientPhone('');
    setProjectName('');
    setDocumentNumber('');
    setAmountPaidNow('');
    setTotalDocumentAmount('');
    setPaymentReference('');
    setPaymentNote('');
  };

  return (
    <div
      data-testid="standalone-other-payment-modal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 text-xs">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <PlusCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Enregistrer un Versement Client &amp; Générer le Reçu Officiel</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pour tout acompte, caution, règlement de devis/proforma ou autre paiement hors facture. Un reçu officiel avec clauses juridiques bilatérales est généré immédiatement.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nature du versement
              </label>
              <select
                value={sourceType}
                onChange={(e) => setSourceType(e.target.value as OfficialPaymentSourceType)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
              >
                {(['deposit', 'quote', 'proforma', 'invoice', 'caution', 'other'] as OfficialPaymentSourceType[]).map(
                  (t) => (
                    <option key={t} value={t}>
                      {getOfficialPaymentSourceLabel(t)}
                    </option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Référence pièce / contrat (optionnel)
              </label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="Ex: DEV-2026-042, CONTRAT-09..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nom du Client / Partie Versante *
              </label>
              <input
                type="text"
                required
                list="standalone-payment-clients-list"
                value={clientName}
                onChange={(e) => {
                  const val = e.target.value;
                  setClientName(val);
                  const matched = clientSuggestions.find(
                    (c) => c.name.toLowerCase() === val.toLowerCase()
                  );
                  if (matched) {
                    if (matched.email) setClientEmail(matched.email);
                    if (matched.phone) setClientPhone(matched.phone);
                  }
                }}
                placeholder="Raison sociale ou nom complet"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
              />
              <datalist id="standalone-payment-clients-list">
                {clientSuggestions.map((c) => (
                  <option key={c.name} value={c.name} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Projet / Affaire rattachée
              </label>
              <input
                type="text"
                list="standalone-payment-projects-list"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="Sélectionner ou saisir un projet"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
              />
              <datalist id="standalone-payment-projects-list">
                {projectNames.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Montant versé ce jour ({getOfficialCurrencyCode(currency)}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={amountPaidNow}
                onChange={(e) => setAmountPaidNow(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-sm font-bold text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Montant total convenu (si acompte partiel)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={totalDocumentAmount}
                onChange={(e) => setTotalDocumentAmount(e.target.value)}
                placeholder="Laisser vide si règlement intégral"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-white"
              />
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
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
              >
                <option value="Virement bancaire">Virement bancaire</option>
                <option value="Mobile Money">Mobile Money (Wave / Orange / MTN / Moov)</option>
                <option value="Chèque bancaire">Chèque bancaire</option>
                <option value="Espèces (Caisse)">Espèces (Caisse)</option>
                <option value="Carte bancaire / Stripe">Carte bancaire / Stripe</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Référence transaction / N° Chèque / Bordereau
              </label>
              <input
                type="text"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="Ex: VIR-2026-88412"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Objet précis / Observation figurant sur le reçu
            </label>
            <input
              type="text"
              value={paymentNote}
              onChange={(e) => setPaymentNote(e.target.value)}
              placeholder="Ex: Acompte de démarrage 40% conformément au devis signé"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>Enregistrer &amp; Générer le Reçu Officiel</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
