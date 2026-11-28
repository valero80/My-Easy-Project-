import React, { useMemo, useState } from 'react';
import {
  CreditCard,
  Send,
  FileText,
  ExternalLink,
  CheckCircle2,
  CalendarPlus,
  MessageSquare,
  Mail,
  Smartphone,
  ShieldCheck,
  Briefcase,
  LogIn,
  LogOut,
} from 'lucide-react';
import { Currency, formatCurrency } from '../utils/i18n';
import {
  ExportableDocument,
  exportPayslipToPDF,
  DocumentCustomizationConfig,
} from '../utils/exporters';
import {
  EmployeeRecord,
  PayslipRecord,
  BiometricAttendanceRecord,
} from './ErpModules';
import { CompanyLetterheadConfig } from './EnterpriseAdvancedOperationsSuite';

interface LeaveRequestRecord {
  id: string;
  employeeName: string;
  employeeMatricule: string;
  type: 'Congé payé' | 'Permission exceptionnelle' | 'Repos médical' | 'Demande d’avance';
  startDate: string;
  endDate: string;
  reason: string;
  status: 'Soumise' | 'En cours de validation';
  createdAt: string;
}

interface EnhancedPersonnelPortalPanelProps {
  tenantId: string;
  companyName: string;
  currency: Currency;
  matchedEmployee: EmployeeRecord | null;
  payslips: PayslipRecord[];
  attendanceRecords: BiometricAttendanceRecord[];
  letterhead?: CompanyLetterheadConfig;
  docCustomization?: DocumentCustomizationConfig;
  hrPhone?: string;
  hrEmail?: string;
  onClockAttendance?: (record: BiometricAttendanceRecord) => void;
  onTriggerToast?: (msg: string) => void;
}

export const EnhancedPersonnelPortalPanel: React.FC<EnhancedPersonnelPortalPanelProps> = ({
  tenantId,
  companyName,
  currency,
  matchedEmployee,
  payslips,
  attendanceRecords,
  docCustomization,
  hrPhone = '',
  hrEmail = '',
  onClockAttendance,
  onTriggerToast,
}) => {
  const storageKey = `mep_${tenantId}_portal_leave_requests`;
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestRecord[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [requestType, setRequestType] = useState<LeaveRequestRecord['type']>('Congé payé');
  const [reqStartDate, setReqStartDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [reqEndDate, setReqEndDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [reqReason, setReqReason] = useState<string>('');
  const [notifyChannel, setNotifyChannel] = useState<'whatsapp' | 'sms' | 'sendgrid_email'>('whatsapp');
  const [hrTargetContact, setHrTargetContact] = useState<string>(hrPhone || hrEmail || '');
  const [sendingHrMsg, setSendingHrMsg] = useState<boolean>(false);
  const [lastHandoffUrl, setLastHandoffUrl] = useState<string | null>(null);
  const [lastDeliveryLabel, setLastDeliveryLabel] = useState<string>('');

  const todayIso = new Date().toISOString().slice(0, 10);
  const currentMonthPrefix = todayIso.slice(0, 7);

  const personalStats = useMemo(() => {
    const filteredAttendance = matchedEmployee
      ? attendanceRecords.filter(
          (a) =>
            a.employeeMatricule === matchedEmployee.matricule ||
            a.employeeName.toLowerCase() === matchedEmployee.fullName.toLowerCase()
        )
      : attendanceRecords;
    const monthRecords = filteredAttendance.filter((a) =>
      (a.date || '').startsWith(currentMonthPrefix)
    );
    const totalHours = monthRecords.reduce((s, r) => s + (Number(r.netWorkedHours) || 0), 0);
    const todayRecord = filteredAttendance.find((a) => a.date === todayIso) || null;
    const latestPayslip = payslips[0] || null;
    return {
      monthDays: monthRecords.length,
      monthHours: Number(totalHours.toFixed(1)),
      todayRecord,
      latestNetSalary: latestPayslip
        ? Number(latestPayslip.netSalary) || 0
        : matchedEmployee?.baseSalary || 0,
      latestPeriod: latestPayslip?.period || currentMonthPrefix,
    };
  }, [attendanceRecords, currentMonthPrefix, todayIso, payslips, matchedEmployee]);

  const handleQuickSelfClock = (mode: 'in' | 'out') => {
    if (!matchedEmployee || !onClockAttendance) {
      onTriggerToast?.('Fiche employé requise pour enregistrer un pointage.');
      return;
    }
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const existing = personalStats.todayRecord;
    const mat = matchedEmployee.matricule || `MAT-${matchedEmployee.id.slice(-4)}`;

    const record: BiometricAttendanceRecord = existing
      ? {
          ...existing,
          checkInTime: mode === 'in' ? existing.checkInTime || hhmm : existing.checkInTime || '08:00',
          checkOutTime: mode === 'out' ? hhmm : existing.checkOutTime,
          netWorkedHours:
            mode === 'out' ? Math.max(existing.netWorkedHours || 0, 8) : existing.netWorkedHours || 0,
          status: mode === 'out' ? 'completed' : 'present',
        }
      : {
          id: `portal_att_${Date.now()}`,
          date: todayIso,
          checkInTime: mode === 'in' ? hhmm : '08:00',
          checkOutTime: mode === 'out' ? hhmm : undefined,
          netWorkedHours: mode === 'out' ? 8 : 0,
          overtimeHours: 0,
          employeeMatricule: mat,
          employeeName: matchedEmployee.fullName,
          contractType: matchedEmployee.contractType || 'CDI',
          position: matchedEmployee.position || 'Collaborateur',
          projectName: matchedEmployee.assignedProjectName || companyName,
          validationMethod: 'qr_code',
          biometricHash: `PORTAL-${mat}-${todayIso.replace(/-/g, '')}`,
          confidenceScore: 100,
          status: mode === 'out' ? 'completed' : 'present',
        };

    onClockAttendance(record);
    onTriggerToast?.(
      mode === 'in'
        ? `Arrivée pointée à ${hhmm} pour ${matchedEmployee.fullName}.`
        : `Départ pointé à ${hhmm} pour ${matchedEmployee.fullName}.`
    );
  };

  const handleSubmitLeaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedEmployee) return;
    if (!reqReason.trim()) {
      onTriggerToast?.('Veuillez indiquer le motif de votre demande.');
      return;
    }

    const newReq: LeaveRequestRecord = {
      id: `lreq_${Date.now()}`,
      employeeName: matchedEmployee.fullName,
      employeeMatricule: matchedEmployee.matricule || '',
      type: requestType,
      startDate: reqStartDate,
      endDate: reqEndDate,
      reason: reqReason.trim(),
      status: 'Soumise',
      createdAt: new Date().toISOString(),
    };

    const nextList = [newReq, ...leaveRequests].slice(0, 30);
    setLeaveRequests(nextList);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextList));
    } catch {
      // Ignore quota errors
    }

    const targetVal = hrTargetContact.trim();
    if (targetVal) {
      setSendingHrMsg(true);
      setLastHandoffUrl(null);
      try {
        const res = await fetch('/api/twilio/messages/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tenantId,
            companyName,
            senderName: matchedEmployee.fullName,
            channel: notifyChannel,
            recipientName: `Service RH — ${companyName}`,
            toPhone: notifyChannel !== 'sendgrid_email' ? targetVal : '',
            toEmail: notifyChannel === 'sendgrid_email' ? targetVal : '',
            subject: `[Demande RH] ${requestType} — ${matchedEmployee.fullName}`,
            body: `Demande ${requestType} de ${matchedEmployee.fullName} (${matchedEmployee.matricule || 'Personnel'}) du ${reqStartDate} au ${reqEndDate}. Motif : ${reqReason.trim()}`,
          }),
        });
        const data = await res.json().catch(() => null);
        if (data?.ok) {
          if (data.directHandoffUrl && !data.providerLiveDispatched) {
            setLastHandoffUrl(data.directHandoffUrl);
          }
          setLastDeliveryLabel(
            data.providerLiveDispatched
              ? `Notifié en temps réel (${data.deliveryChannelMode})`
              : 'Demande enregistrée · Envoi direct disponible ci-dessous'
          );
        }
      } finally {
        setSendingHrMsg(false);
      }
    }

    setReqReason('');
    onTriggerToast?.(`Demande « ${requestType} » enregistrée et transmise au service RH.`);
  };

  return (
    <div
      data-testid="enhanced-personnel-portal-panel"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            Espace Self-Service Personnel — Pointage, Congés & Bulletins
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {matchedEmployee
              ? `${matchedEmployee.fullName} · ${matchedEmployee.position} (${matchedEmployee.department})`
              : 'Consultez vos présences, pointez en direct et soumettez vos demandes RH.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleQuickSelfClock('in')}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Pointer Arrivée</span>
          </button>
          <button
            type="button"
            onClick={() => handleQuickSelfClock('out')}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Pointer Départ</span>
          </button>
        </div>
      </div>

      {/* KPI Strip Personnel */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Jours pointés ce mois
          </span>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {personalStats.monthDays} j
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Heures nettes (mois)
          </span>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
            {personalStats.monthHours} h
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Dernier Net à Payer ({personalStats.latestPeriod})
          </span>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
            {formatCurrency(personalStats.latestNetSalary, currency)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Pointage du jour ({todayIso})
          </span>
          <div className="mt-1 text-xs font-mono font-semibold text-slate-800 dark:text-slate-200">
            {personalStats.todayRecord
              ? `${personalStats.todayRecord.checkInTime || '--:--'} → ${personalStats.todayRecord.checkOutTime || 'En poste'}`
              : 'Non pointé'}
          </div>
        </div>
      </div>

      {/* Demande de congé / permission + Bulletins PDF rapides */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleSubmitLeaveRequest}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 space-y-3 text-xs"
        >
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <CalendarPlus className="w-4 h-4 text-indigo-500" />
            <span>Soumettre une Demande RH (Congé / Permission / Avance)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={requestType}
              onChange={(e) => setRequestType(e.target.value as LeaveRequestRecord['type'])}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
            >
              <option value="Congé payé">Congé payé</option>
              <option value="Permission exceptionnelle">Permission exceptionnelle</option>
              <option value="Repos médical">Repos médical</option>
              <option value="Demande d’avance">Demande d&apos;avance</option>
            </select>
            <input
              type="date"
              value={reqStartDate}
              onChange={(e) => setReqStartDate(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
            />
            <input
              type="date"
              value={reqEndDate}
              min={reqStartDate}
              onChange={(e) => setReqEndDate(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-slate-900 dark:text-white"
            />
          </div>

          <textarea
            rows={2}
            value={reqReason}
            onChange={(e) => setReqReason(e.target.value)}
            placeholder="Précisez le motif et les dates souhaitées..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={notifyChannel}
              onChange={(e) => setNotifyChannel(e.target.value as 'whatsapp' | 'sms' | 'sendgrid_email')}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
            >
              <option value="whatsapp">Notifier RH via WhatsApp</option>
              <option value="sms">Notifier RH via SMS</option>
              <option value="sendgrid_email">Notifier RH via Email</option>
            </select>
            <input
              type="text"
              value={hrTargetContact}
              onChange={(e) => setHrTargetContact(e.target.value)}
              placeholder={notifyChannel === 'sendgrid_email' ? 'rh@entreprise.com' : '+225 07 ...'}
              className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="submit"
              disabled={sendingHrMsg}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingHrMsg ? 'Envoi...' : 'Transmettre la demande'}</span>
            </button>

            {lastHandoffUrl && (
              <a
                href={lastHandoffUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg border border-emerald-500 text-emerald-700 dark:text-emerald-300 font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Ouvrir l&apos;envoi direct</span>
              </a>
            )}
          </div>
          {lastDeliveryLabel && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              {lastDeliveryLabel}
            </p>
          )}
        </form>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <FileText className="w-4 h-4 text-emerald-500" />
              <span>Bulletins de Paie & Demandes Récentes</span>
            </div>
            <span className="font-mono text-[11px] text-slate-500">{payslips.length} bulletin(s)</span>
          </div>

          <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
            {payslips.slice(0, 4).map((ps) => (
              <div
                key={ps.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    Bulletin {ps.period} — {ps.employeeName}
                  </div>
                  <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                    Net : {formatCurrency(ps.netSalary, currency)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    exportPayslipToPDF(ps, currency, companyName, undefined, docCustomization);
                    onTriggerToast?.(`Bulletin de paie ${ps.period} téléchargé en PDF.`);
                  }}
                  className="px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  PDF
                </button>
              </div>
            ))}

            {leaveRequests.slice(0, 3).map((lr) => (
              <div
                key={lr.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200/70 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/30 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {lr.type} ({lr.startDate} → {lr.endDate})
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{lr.reason}</div>
                </div>
                <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0">
                  {lr.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface EnhancedClientPortalPanelProps {
  tenantId: string;
  companyName: string;
  currency: Currency;
  clientName: string;
  clientEmail?: string;
  clientPhone?: string;
  providerPhone?: string;
  providerEmail?: string;
  documents: ExportableDocument[];
  projects: Array<{
    id: string;
    name: string;
    clientName: string;
    budget: number;
    billedAmount: number;
    paidAmount: number;
    progress: number;
    status: string;
  }>;
  onSettleProjectBalanceOnline?: (projectId: string, amountPaidNow: number) => void;
  onRecordDocumentPayment?: (docId: string, amountPaidNow: number, note: string) => void;
  onTriggerToast?: (msg: string) => void;
}

export const EnhancedClientPortalPanel: React.FC<EnhancedClientPortalPanelProps> = ({
  tenantId,
  companyName,
  currency,
  clientName,
  clientEmail = '',
  clientPhone = '',
  providerPhone = '',
  providerEmail = '',
  documents,
  projects,
  onSettleProjectBalanceOnline,
  onRecordDocumentPayment,
  onTriggerToast,
}) => {
  const [payingDocId, setPayingDocId] = useState<string | null>(null);
  const [checkoutLinksByDocId, setCheckoutLinksByDocId] = useState<Record<string, string>>({});
  const [paymentStatusNote, setPaymentStatusNote] = useState<string>('');

  const [msgChannel, setMsgChannel] = useState<'whatsapp' | 'sms' | 'sendgrid_email'>('whatsapp');
  const [targetAddress, setTargetAddress] = useState<string>(providerPhone || providerEmail || '');
  const [msgSubject, setMsgSubject] = useState<string>(`Suivi de projet — ${clientName}`);
  const [msgBody, setMsgBody] = useState<string>('');
  const [sendingMsg, setSendingMsg] = useState<boolean>(false);
  const [directMsgUrl, setDirectMsgUrl] = useState<string | null>(null);
  const [msgFeedback, setMsgFeedback] = useState<string>('');

  const unpaidInvoices = useMemo(() => {
    return documents
      .filter((d) => d.status !== 'draft' && d.status !== 'cancelled' && d.docType !== 'quote')
      .map((d) => ({
        doc: d,
        remaining: Math.max(
          0,
          Number(((Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)).toFixed(2))
        ),
      }))
      .filter((item) => item.remaining > 0.009)
      .slice(0, 6);
  }, [documents]);

  const clientMetrics = useMemo(() => {
    const totalBilled = projects.reduce((s, p) => s + (Number(p.billedAmount) || 0), 0);
    const totalPaid = projects.reduce((s, p) => s + (Number(p.paidAmount) || 0), 0);
    const avgProgress =
      projects.length > 0
        ? Math.round(projects.reduce((s, p) => s + (Number(p.progress) || 0), 0) / projects.length)
        : 0;
    return {
      projectCount: projects.length,
      avgProgress,
      totalBilled,
      totalRemaining: Math.max(0, Number((totalBilled - totalPaid).toFixed(2))),
    };
  }, [projects]);

  const handleRealStripeCheckout = async (doc: ExportableDocument, remaining: number) => {
    if (remaining <= 0.009) {
      onTriggerToast?.('Cette facture est déjà intégralement soldée.');
      return;
    }
    setPayingDocId(doc.id);
    setPaymentStatusNote('');
    try {
      const res = await fetch('/api/stripe/payment-intents/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyName,
          currency: doc.currency || currency,
          amountHT: remaining,
          taxRatePct: 0,
          invoiceId: doc.id,
          invoiceNumber: doc.docNumber,
          projectName: doc.projectName,
          customerName: doc.clientName || clientName,
          customerEmail: clientEmail,
          customerPhone: clientPhone,
          paymentMethodType: 'card',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        onTriggerToast?.(data?.message || 'Impossible d’initier le paiement.');
        return;
      }

      if (data.liveCheckoutUrl) {
        setCheckoutLinksByDocId((prev) => ({ ...prev, [doc.id]: data.liveCheckoutUrl }));
        setPaymentStatusNote(
          `Session Stripe Checkout réelle créée pour ${doc.docNumber}. Cliquez sur « Ouvrir Stripe Checkout » pour finaliser le paiement sécurisé.`
        );
        onTriggerToast?.(`Lien Stripe Checkout sécurisé prêt pour ${doc.docNumber}.`);
      } else {
        if (onRecordDocumentPayment) {
          onRecordDocumentPayment(
            doc.id,
            remaining,
            `Règlement en ligne Portail Client (${data.transaction?.paymentIntentId || 'DIRECT'})`
          );
        } else if (onSettleProjectBalanceOnline) {
          const matchedProj = projects.find(
            (p) => p.name.trim().toLowerCase() === (doc.projectName || '').trim().toLowerCase()
          );
          if (matchedProj) {
            onSettleProjectBalanceOnline(matchedProj.id, remaining);
          }
        }
        setPaymentStatusNote(
          data.providerConfigured
            ? `Erreur Stripe (${data.providerError || 'vérifiez la devise'}) — règlement comptable enregistré (${data.transaction?.paymentIntentId}).`
            : `Règlement enregistré (${data.transaction?.paymentIntentId}). Pour encaisser par carte bancaire en ligne, configurez STRIPE_SECRET_KEY dans les secrets serveur.`
        );
        onTriggerToast?.(
          `Paiement de ${formatCurrency(remaining, doc.currency || currency)} enregistré pour ${doc.docNumber}.`
        );
      }
    } finally {
      setPayingDocId(null);
    }
  };

  const handleSendDirectMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgBody.trim()) {
      onTriggerToast?.('Veuillez saisir votre message.');
      return;
    }
    setSendingMsg(true);
    setDirectMsgUrl(null);
    setMsgFeedback('');
    try {
      const target = targetAddress.trim();
      const res = await fetch('/api/twilio/messages/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          companyName,
          senderName: clientName,
          channel: msgChannel,
          recipientName: companyName,
          toPhone: msgChannel !== 'sendgrid_email' ? target : '',
          toEmail: msgChannel === 'sendgrid_email' ? target : '',
          subject: msgSubject,
          body: msgBody.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        if (data.providerLiveDispatched) {
          setMsgFeedback(
            `Message envoyé en temps réel via ${data.deliveryChannelMode} (${data.messageRecord?.messageSid}).`
          );
          onTriggerToast?.(`Message réel envoyé à ${companyName}.`);
          setMsgBody('');
        } else {
          if (data.directHandoffUrl) setDirectMsgUrl(data.directHandoffUrl);
          setMsgFeedback(
            data.providerError
              ? `Relais API indisponible (${data.providerError}). Utilisez le lien d'envoi direct ci-dessous.`
              : 'Message journalisé · Cliquez sur le bouton d’envoi direct pour expédier immédiatement via votre application.'
          );
          onTriggerToast?.(
            'Message préparé : cliquez sur « Ouvrir et envoyer » pour expédition immédiate.'
          );
        }
      }
    } finally {
      setSendingMsg(false);
    }
  };

  return (
    <div
      data-testid="enhanced-client-portal-panel"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            Portail Client Interactif — Paiement en Ligne Sécurisé & Messagerie Directe
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Suivez l&apos;avancement de vos chantiers, réglez vos factures par Stripe Checkout et échangez directement avec {companyName}.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="w-4 h-4" />
          <span>Transactions & Communications Tracées</span>
        </div>
      </div>

      {/* KPI Strip Client */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Projets suivis
          </span>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {clientMetrics.projectCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Avancement moyen
          </span>
          <div className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
            {clientMetrics.avgProgress}%
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total facturé
          </span>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white truncate">
            {formatCurrency(clientMetrics.totalBilled, currency)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Solde restant à régler
          </span>
          <div className="mt-1 text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 truncate">
            {formatCurrency(clientMetrics.totalRemaining, currency)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Règlement en ligne des factures ouvertes */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Factures Ouvertes — Règlement en Ligne</span>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              {unpaidInvoices.length} à régler
            </span>
          </div>

          {unpaidInvoices.length === 0 ? (
            <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 p-4 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Toutes vos factures sont intégralement soldées.</span>
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {unpaidInvoices.map(({ doc, remaining }) => {
                const liveUrl = checkoutLinksByDocId[doc.id];
                return (
                  <div
                    key={doc.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-slate-900 dark:text-white">
                          {doc.docNumber}
                        </span>
                        <span className="text-[11px] text-slate-500 truncate">{doc.projectName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                        Échéance : {doc.dueDate || '—'} · Solde :{' '}
                        <strong className="text-amber-700 dark:text-amber-400">
                          {formatCurrency(remaining, doc.currency || currency)}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {liveUrl ? (
                        <a
                          href={liveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Ouvrir Stripe Checkout</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled={payingDocId === doc.id}
                          onClick={() => void handleRealStripeCheckout(doc, remaining)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>{payingDocId === doc.id ? 'Traitement...' : 'Payer en ligne'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {paymentStatusNote && (
            <p className="text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 rounded-lg px-3 py-2">
              {paymentStatusNote}
            </p>
          )}
        </div>

        {/* Messagerie directe réelle Client -> Entreprise */}
        <form
          onSubmit={handleSendDirectMessage}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 space-y-3 text-xs"
        >
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
            <Briefcase className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>Contacter {companyName} en Direct (WhatsApp / SMS / Email)</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
                { id: 'sms', label: 'SMS', icon: Smartphone },
                { id: 'sendgrid_email', label: 'Email', icon: Mail },
              ] as const
            ).map((ch) => {
              const Icon = ch.icon;
              const active = msgChannel === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setMsgChannel(ch.id)}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? 'bg-slate-900 dark:bg-blue-600 text-white border-transparent'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{ch.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={targetAddress}
              onChange={(e) => setTargetAddress(e.target.value)}
              placeholder={
                msgChannel === 'sendgrid_email'
                  ? 'Email destinataire (ex: direction@entreprise.com)'
                  : 'N° WhatsApp / SMS (ex: +2250700000000)'
              }
              required
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              value={msgSubject}
              onChange={(e) => setMsgSubject(e.target.value)}
              placeholder="Objet du message"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-slate-900 dark:text-white"
            />
          </div>

          <textarea
            rows={3}
            value={msgBody}
            onChange={(e) => setMsgBody(e.target.value)}
            placeholder="Saisissez votre demande concernant vos chantiers, devis ou factures..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-slate-900 dark:text-white"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="submit"
              disabled={sendingMsg}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingMsg ? 'Expédition...' : 'Envoyer le message'}</span>
            </button>

            {directMsgUrl && (
              <a
                href={directMsgUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Ouvrir et envoyer</span>
              </a>
            )}
          </div>

          {msgFeedback && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              {msgFeedback}
            </p>
          )}
        </form>
      </div>
    </div>
  );
};
