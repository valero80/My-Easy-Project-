import React, { useMemo } from 'react';
import { AlertTriangle, ArrowRight, Clock, MessageSquare, CheckCircle2, CreditCard } from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import { ExportableDocument } from '../utils/exporters';

interface OverdueInvoices30DaysKpiWidgetProps {
  documents: ExportableDocument[];
  currency: Currency;
  onOpenOverdue30Manager: () => void;
  onQuickOpenTwilioReminders?: () => void;
  onQuickSettleDocument?: (docId: string) => void;
}

export interface OverdueInvoiceSummaryItem {
  doc: ExportableDocument;
  remainingAmount: number;
  daysOverdue: number;
}

export const computeOverdueInvoicesBeyondDays = (
  documents: ExportableDocument[],
  minDaysOverdue = 30
): OverdueInvoiceSummaryItem[] => {
  const todayMid = new Date();
  todayMid.setHours(0, 0, 0, 0);

  return documents
    .map((doc) => {
      if (doc.status === 'paid' || doc.status === 'cancelled' || doc.status === 'draft') {
        return null;
      }
      if (doc.docType === 'quote') return null;
      const total = Number(doc.totalAmount) || 0;
      const paid = Number(doc.paidAmount) || 0;
      const remainingAmount = Math.max(0, Number((total - paid).toFixed(2)));
      if (remainingAmount <= 0.009) return null;

      const dueStr = (doc.dueDate || '').slice(0, 10);
      if (!dueStr) return null;
      const dueMid = new Date(`${dueStr}T00:00:00`);
      if (!Number.isFinite(dueMid.getTime())) return null;

      const daysOverdue = Math.floor((todayMid.getTime() - dueMid.getTime()) / (1000 * 60 * 60 * 24));
      if (daysOverdue <= minDaysOverdue) return null;

      return { doc, remainingAmount, daysOverdue };
    })
    .filter((item): item is OverdueInvoiceSummaryItem => item !== null)
    .sort((a, b) => b.daysOverdue - a.daysOverdue);
};

export const OverdueInvoices30DaysKpiWidget: React.FC<OverdueInvoices30DaysKpiWidgetProps> = ({
  documents,
  currency,
  onOpenOverdue30Manager,
  onQuickOpenTwilioReminders,
  onQuickSettleDocument,
}) => {
  const { overdue30List, allOverdueCount, totalOverdue30Amount, maxDelayDays } = useMemo(() => {
    const beyond30 = computeOverdueInvoicesBeyondDays(documents, 30);
    const beyond0 = computeOverdueInvoicesBeyondDays(documents, 0);
    const totalAmt = beyond30.reduce((sum, item) => sum + item.remainingAmount, 0);
    const maxDays = beyond30.length > 0 ? beyond30[0].daysOverdue : 0;
    return {
      overdue30List: beyond30,
      allOverdueCount: beyond0.length,
      totalOverdue30Amount: Number(totalAmt.toFixed(2)),
      maxDelayDays: maxDays,
    };
  }, [documents]);

  const hasOverdue30 = overdue30List.length > 0;

  return (
    <div
      data-testid="kpi-overdue-30days-widget"
      className={`dashboard-widget-card surface-card-fluid rounded-xl border p-5 shadow-2xs transition-all duration-200 ease-out hover:translate-y-[-4px] hover:shadow-lg motion-reduce:hover:translate-y-0 ${
        hasOverdue30
          ? 'border-rose-300/80 dark:border-rose-800/70 bg-white dark:bg-slate-900'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
      }`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              hasOverdue30
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60'
                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/60'
            }`}
          >
            {hasOverdue30 ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Factures en retard de plus de 30 jours
              </p>
              <span
                className={`text-[11px] font-semibold ${
                  hasOverdue30
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {hasOverdue30 ? 'Action de recouvrement recommandée' : 'Aucun retard critique'}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span
                data-testid="kpi-overdue-30days-count"
                className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
                  hasOverdue30
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {overdue30List.length}
              </span>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                facture{overdue30List.length > 1 ? 's' : ''} &gt; 30 j
              </span>
              <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
              <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatCurrency(totalOverdue30Amount, currency)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">impayés</span>
              {maxDelayDays > 0 && (
                <>
                  <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
                  <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    Retard max : {maxDelayDays} j
                  </span>
                </>
              )}
            </div>

            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {allOverdueCount > 0
                ? `${allOverdueCount} facture(s) échue(s) au total (tous délais confondus).`
                : 'Toutes les factures émises sont à jour de leurs échéances.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onQuickOpenTwilioReminders && (
            <button
              type="button"
              onClick={onQuickOpenTwilioReminders}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Relances WhatsApp</span>
            </button>
          )}
          <button
            type="button"
            data-testid="kpi-overdue-30days-manage-btn"
            onClick={onOpenOverdue30Manager}
            className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              hasOverdue30
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white'
            }`}
          >
            <span>Gérer les factures (&gt; 30 j)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {hasOverdue30 && (
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {overdue30List.slice(0, 3).map(({ doc, remainingAmount, daysOverdue }) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-2.5 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate">
                      {doc.docNumber}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-rose-600 dark:text-rose-400 shrink-0">
                      +{daysOverdue} j
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {doc.clientName}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatCurrency(remainingAmount, doc.currency || currency)}
                  </span>
                  {onQuickSettleDocument && (
                    <button
                      type="button"
                      onClick={() => onQuickSettleDocument(doc.id)}
                      title="Enregistrer un règlement"
                      className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer transition-colors"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
