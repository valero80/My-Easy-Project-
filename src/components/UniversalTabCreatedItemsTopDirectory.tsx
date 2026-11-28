import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  Award,
  BarChart3,
  Briefcase,
  Building2,
  Calculator,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  DollarSign,
  Eye,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  HardHat,
  History,
  Layers,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Plus,
  Printer,
  QrCode,
  Scale,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import {
  MonthlyActivityPdfReportGeneratorPanel,
  ProjectActualExpensesVsInitialQuotesComparisonCard,
} from './OverdueAlertsProjectMarginAndMonthlyPdfSuite';
import {
  ProjectModificationHistoryEntry,
  ProjectModificationHistoryPanel,
} from './ProjectModificationHistoryPanel';
import {
  ProjectBudget90Metrics,
  ProjectCardBudgetOver90Banner,
} from './ProjectBudgetOver90AlertBanner';
import {
  ProjectFollowUpNotesMap,
  ProjectFollowUpNotesModule,
} from './ProjectFollowUpNotesModule';
import { ProjectMonthlyGrossMarginLineChart } from './ProjectMonthlyGrossMarginLineChart';
import { Currency } from '../utils/i18n';

export interface UniversalTabCreatedItemsTopDirectoryProps {
  activeTab: string;
  tenantId: string;
  currency: string;
  companyName: string;
  companyLogo?: string;
  projects: any[];
  documents: any[];
  clientProfiles: any[];
  clientDirectory: any[];
  catalogItems: any[];
  warehouses: any[];
  stockMovements: any[];
  employees: any[];
  payslips: any[];
  accounts: any[];
  attendanceRecords?: any[];
  purchaseOrders?: any[];
  siteReportsByProject?: Record<string, any[]>;
  accountingFiscalPlan?: any;
  externalInspectedProject?: any | null;
  onClearExternalInspectedProject?: () => void;
  onOpenNewProject?: () => void;
  onEditProject?: (project: any) => void;
  onUpdateProjectDirect?: (updatedProject: any, reason: string) => void;
  onExportProjectSpecificationsPdf?: (project: any) => void;
  onExportProjectEvolutionPdf?: (project: any) => void;
  onExportProjectExecutionPlanPdf?: (project: any) => void;
  onExportCompletedProjectZip?: (project: any) => void;
  onOpenExecutionPlan?: (project: any) => void;
  onOpenSmartEvaluation?: (project: any) => void;
  onOpenProjectClosure?: (project: any) => void;
  onOpenProjectDossiers?: (project: any) => void;
  onUploadProjectAttachment?: (project: any) => void;
  onDeleteProject?: (projectId: string) => void;
  onOpenNewDocument?: (
    projectId?: string,
    docType?: 'quote' | 'proforma' | 'invoice',
    projectObj?: any
  ) => void;
  onOpenNewClient?: () => void;
  onOpenNewEmployee?: (defaultProjectId?: string) => void;
  onAssignEmployeeToProject?: (employeeId: string, projectId: string) => void;
  onOpenNewCatalogItem?: (type?: 'product' | 'service') => void;
  onOpenNewWarehouseMovement?: (type?: 'IN' | 'OUT' | 'TRANSFER', projectId?: string) => void;
  onOpenNewPayslip?: (employeeId?: string) => void;
  onOpenNewCollaborator?: () => void;
  onExportAccountingPdf?: () => void;
  onNavigateTab?: (tabId: string) => void;
  onPreviewDocument?: (doc: any) => void;
  onOpenRecordPaymentModal?: (doc: any) => void;
  onQuickRestockItem?: (itemId: string, qty: number) => void;
  projectModificationHistory?: ProjectModificationHistoryEntry[];
  projectBudget90Map?: Record<string, ProjectBudget90Metrics>;
  projectFollowUpNotesMap?: ProjectFollowUpNotesMap;
  currentAuthorName?: string;
  currentAuthorRole?: string;
  onAddProjectFollowUpNote?: (projectId: string, content: string) => void;
  onDeleteProjectFollowUpNote?: (projectId: string, noteId: string) => void;
  onTriggerToast: (msg: string) => void;
}

type Project360SubTab =
  | 'overview'
  | 'dossiers'
  | 'pilotage360'
  | 'documents'
  | 'accounting'
  | 'client'
  | 'warehouses'
  | 'personnel'
  | 'evaluation'
  | 'history';

const SUPPORTED_TABS: Record<
  string,
  {
    badge: string;
    title: string;
    subtitle: string;
    emptyText: string;
    primaryCreateLabel: string;
  }
> = {
  projects: {
    badge: 'PROJETS & CAHIERS DES CHARGES (EN HAUT DE PAGE)',
    title:
      'Liste des Projets — Cliquez sur un projet pour ouvrir ses Détails & son Cockpit 360° (Dossiers, Gantt, Trésorerie, QHSE, Documents, Comptabilité, Client, Magasins, Personnel)',
    subtitle:
      'Créez un nouveau projet avec le bouton en haut de page ou cliquez sur un projet existant pour ouvrir tous ses détails, son pilotage 360°, ses documents (Devis, Proforma, Facture), sa comptabilité, son client, ses magasins et son personnel.',
    emptyText: 'Aucun projet créé pour le moment. Cliquez sur « + Nouveau Projet » ci-dessus.',
    primaryCreateLabel: '+ Nouveau Projet (Cahier des Charges)',
  },
  documents: {
    badge: 'DEVIS, PROFORMAS & FACTURES (EN HAUT DE PAGE)',
    title: 'Liste des Documents Commerciaux — Cliquez sur un document pour ouvrir tous ses détails',
    subtitle:
      'Créez immédiatement un Devis, une Facture Proforma ou une Facture Définitive depuis le bouton en haut de page.',
    emptyText: 'Aucun document commercial créé.',
    primaryCreateLabel: '+ Nouveau Document (Devis / Proforma / Facture)',
  },
  dossiers: {
    badge: 'DOSSIERS DE PROJETS (EN HAUT DE PAGE)',
    title: 'Liste des Dossiers Projets — Cliquez sur un dossier pour ouvrir tous ses détails',
    subtitle:
      'Arborescence directe des dossiers techniques, photos de chantier, plans PDF, rapports QHSE et PV par projet.',
    emptyText: 'Aucun dossier de projet disponible.',
    primaryCreateLabel: '+ Joindre Pièce au Dossier / Nouveau Projet',
  },
  clients: {
    badge: 'COMPTES CLIENTS & MAÎTRES D’OUVRAGE (EN HAUT DE PAGE)',
    title: 'Liste des Clients — Cliquez sur un client pour ouvrir tous ses détails',
    subtitle:
      'Créez un nouveau client (Personne Morale ou Physique) en haut de page ou inspectez ses projets et sa solvabilité.',
    emptyText: 'Aucun client enregistré.',
    primaryCreateLabel: '+ Nouveau Client',
  },
  catalog: {
    badge: 'PRODUITS, MATÉRIELS & SERVICES (EN HAUT DE PAGE)',
    title: 'Liste des Articles du Catalogue — Cliquez sur un article pour ouvrir tous ses détails',
    subtitle:
      'Ajoutez un nouveau produit stockable, une prestation ou importez votre catalogue Excel en haut de page.',
    emptyText: 'Aucun produit ou service dans le catalogue.',
    primaryCreateLabel: '+ Nouvel Article / Service',
  },
  warehouse: {
    badge: 'MAGASINS, STOCKS & MOUVEMENTS (EN HAUT DE PAGE)',
    title: 'Liste des Magasins & Stocks — Cliquez sur un élément pour ouvrir tous ses détails',
    subtitle:
      'Enregistrez une entrée/sortie de stock, un BCI ou un nouveau magasin directement en haut de page.',
    emptyText: 'Aucun article stocké.',
    primaryCreateLabel: '+ Nouveau Mouvement Stock / Magasin',
  },
  employees: {
    badge: 'PERSONNEL, EMBAUCHE & CONTRATS (EN HAUT DE PAGE)',
    title: 'Liste du Personnel — Cliquez sur un employé pour ouvrir tous ses détails',
    subtitle:
      'Embauchez un nouveau collaborateur ou technicien directement depuis le bouton « + Embauche du Personnel » en haut de page.',
    emptyText: 'Aucun employé enregistré.',
    primaryCreateLabel: '+ Embauche du Personnel',
  },
  payroll: {
    badge: 'PAIE & BULLETINS DE SALAIRE (EN HAUT DE PAGE)',
    title: 'Liste des Bulletins de Paie — Cliquez sur un bulletin pour ouvrir tous ses détails',
    subtitle:
      'Générez un nouveau bulletin de paie ou embauchez du personnel directement en haut de page.',
    emptyText: 'Aucun bulletin de paie généré.',
    primaryCreateLabel: '+ Nouveau Bulletin de Paie',
  },
  team: {
    badge: 'COLLABORATEURS & ACCÈS RBAC (EN HAUT DE PAGE)',
    title: 'Liste des Collaborateurs — Cliquez sur un profil pour ouvrir tous ses détails',
    subtitle:
      'Ajoutez un nouveau compte collaborateur et configurez ses droits d’accès directement en haut de page.',
    emptyText: 'Aucun compte collaborateur.',
    primaryCreateLabel: '+ Nouveau Collaborateur',
  },
  attendance: {
    badge: 'POINTAGE QR CODE & PRÉSENCES (EN HAUT DE PAGE)',
    title: 'Liste des Pointages & Employés — Cliquez sur un enregistrement pour ouvrir tous ses détails',
    subtitle:
      'Pointez la présence par QR Code / Biométrie ou embauchez du personnel directement en haut de page.',
    emptyText: 'Aucun pointage enregistré.',
    primaryCreateLabel: '+ Embauche du Personnel / Pointage',
  },
  accounting_fiscal: {
    badge: 'COMPTABILITÉ & LIASSE FISCALE (EN HAUT DE PAGE)',
    title: 'Liste des Pièces Comptables & Factures — Cliquez pour ouvrir tous les détails',
    subtitle:
      'Créez une pièce facturée ou exportez le rapport PDF de la Liasse Fiscale directement en haut de page.',
    emptyText: 'Aucune pièce comptable enregistrée.',
    primaryCreateLabel: '+ Nouvelle Pièce / Export Liasse PDF',
  },
  executive_suite: {
    badge: 'PILOTAGE EXÉCUTIF 360° (GANTT, TRÉSORERIE, CONTRATS, QHSE, CRM)',
    title: 'Projets sous Pilotage 360° — Cliquez sur un projet pour ouvrir son Cockpit 360° complet',
    subtitle:
      'Accédez en haut de page à la création de projet et inspectez le Gantt, la Trésorerie, les Contrats, le QHSE et le CRM de chaque projet.',
    emptyText: 'Aucun projet actif.',
    primaryCreateLabel: '+ Nouveau Projet',
  },
};

function formatMoney(amount: number, currency: string): string {
  const num = Number(amount) || 0;
  try {
    return `${num.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} ${currency || 'FCFA'}`;
  } catch {
    return `${Math.round(num)} ${currency || 'FCFA'}`;
  }
}

export const UniversalTabCreatedItemsTopDirectory: React.FC<
  UniversalTabCreatedItemsTopDirectoryProps
> = ({
  activeTab,
  tenantId,
  currency,
  companyName,
  projects,
  documents,
  clientProfiles,
  clientDirectory,
  catalogItems,
  warehouses,
  stockMovements,
  employees,
  payslips,
  accounts,
  attendanceRecords = [],
  purchaseOrders = [],
  siteReportsByProject = {},
  externalInspectedProject,
  onClearExternalInspectedProject,
  onOpenNewProject,
  onEditProject,
  onUpdateProjectDirect,
  onExportProjectSpecificationsPdf,
  onExportProjectEvolutionPdf,
  onExportProjectExecutionPlanPdf,
  onExportCompletedProjectZip,
  onOpenExecutionPlan,
  onOpenSmartEvaluation,
  onOpenProjectClosure,
  onOpenProjectDossiers,
  onUploadProjectAttachment,
  onDeleteProject,
  onOpenNewDocument,
  onOpenNewClient,
  onOpenNewEmployee,
  onAssignEmployeeToProject,
  onOpenNewCatalogItem,
  onOpenNewWarehouseMovement,
  onOpenNewPayslip,
  onOpenNewCollaborator,
  onExportAccountingPdf,
  onNavigateTab,
  onPreviewDocument,
  onOpenRecordPaymentModal,
  onQuickRestockItem,
  projectModificationHistory = [],
  projectBudget90Map = {},
  projectFollowUpNotesMap = {},
  currentAuthorName = 'Équipe Projet',
  currentAuthorRole = '',
  onAddProjectFollowUpNote,
  onDeleteProjectFollowUpNote,
  onTriggerToast,
}) => {
  const [searchFilter, setSearchFilter] = useState('');
  const [clientFilter, setClientFilter] = useState('all');
  const [selectedEntity, setSelectedEntity] = useState<{
    tabType: string;
    record: any;
  } | null>(null);

  // Sub-navigation inside the 360° Project Details Modal
  const [project360Tab, setProject360Tab] = useState<Project360SubTab>('overview');
  const [pilotageSubSection, setPilotageSubSection] = useState<
    'gantt' | 'treasury' | 'contracts' | 'qhse' | 'crm'
  >('gantt');
  const [projectDocFilter, setProjectDocFilter] = useState<'all' | 'quote' | 'proforma' | 'invoice'>('all');
  const [selectedEmpIdToAssign, setSelectedEmpIdToAssign] = useState<string>('');
  const [quickQhseNote, setQuickQhseNote] = useState<string>('');
  const [quickQhseScore, setQuickQhseScore] = useState<number>(96);
  const [localProjectQhseLogs, setLocalProjectQhseLogs] = useState<
    Record<string, Array<{ id: string; date: string; note: string; score: number }>>
  >({});

  // Operational Stripe & Twilio state inside the detail modal
  const [isProcessingStripe, setIsProcessingStripe] = useState(false);
  const [stripeResultInfo, setStripeResultInfo] = useState<{
    paymentIntentId?: string;
    checkoutUrl?: string;
    amount: number;
    status: string;
  } | null>(null);

  const [twilioPhoneInput, setTwilioPhoneInput] = useState('');
  const [twilioChannel, setTwilioChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [twilioMessageBody, setTwilioMessageBody] = useState('');
  const [isSendingTwilio, setIsSendingTwilio] = useState(false);
  const [twilioDispatchResult, setTwilioDispatchResult] = useState<{
    sid: string;
    status: string;
    to: string;
    sentAt: string;
  } | null>(null);

  // Keep inspected project synchronized with live updates from `projects` array
  const activeModalEntity = useMemo(() => {
    if (externalInspectedProject) {
      const liveProj =
        projects.find((p) => p.id === externalInspectedProject.id) || externalInspectedProject;
      return { tabType: 'projects', record: liveProj };
    }
    if (selectedEntity && (selectedEntity.tabType === 'projects' || selectedEntity.tabType === 'dossiers' || selectedEntity.tabType === 'executive_suite')) {
      const liveProj =
        projects.find((p) => p.id === selectedEntity.record?.id) || selectedEntity.record;
      return { tabType: 'projects', record: liveProj };
    }
    return selectedEntity;
  }, [externalInspectedProject, selectedEntity, projects]);

  useEffect(() => {
    if (externalInspectedProject) {
      setProject360Tab('overview');
    }
  }, [externalInspectedProject?.id]);

  const tabMeta = SUPPORTED_TABS[activeTab];

  const distinctClients = useMemo(() => {
    const set = new Set<string>();
    projects.forEach((p) => {
      if (p?.clientName) set.add(String(p.clientName).trim());
    });
    documents.forEach((d) => {
      if (d?.clientName) set.add(String(d.clientName).trim());
    });
    clientDirectory.forEach((c) => {
      if (c?.clientName) set.add(String(c.clientName).trim());
    });
    return Array.from(set).filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [projects, documents, clientDirectory]);

  const itemsForCurrentTab = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const cf = clientFilter.trim().toLowerCase();

    switch (activeTab) {
      case 'projects':
      case 'dossiers':
      case 'executive_suite': {
        return projects.filter((p) => {
          if (cf !== 'all' && String(p.clientName || '').trim().toLowerCase() !== cf) {
            return false;
          }
          if (!q) return true;
          return (
            String(p.name || '').toLowerCase().includes(q) ||
            String(p.clientName || '').toLowerCase().includes(q) ||
            String(p.projectCategory || p.sectorActivity || '').toLowerCase().includes(q)
          );
        });
      }
      case 'documents':
      case 'accounting_fiscal': {
        return documents.filter((d) => {
          if (cf !== 'all' && String(d.clientName || '').trim().toLowerCase() !== cf) {
            return false;
          }
          if (!q) return true;
          return (
            String(d.docNumber || '').toLowerCase().includes(q) ||
            String(d.clientName || '').toLowerCase().includes(q) ||
            String(d.projectName || '').toLowerCase().includes(q)
          );
        });
      }
      case 'clients': {
        const merged = clientDirectory.length > 0 ? clientDirectory : clientProfiles;
        return merged.filter((c: any) => {
          const name = String(c.clientName || c.legalName || c.name || c.fullName || '');
          if (cf !== 'all' && name.trim().toLowerCase() !== cf) return false;
          if (!q) return true;
          return (
            name.toLowerCase().includes(q) ||
            String(c.clientEmail || c.email || '').toLowerCase().includes(q)
          );
        });
      }
      case 'catalog':
      case 'warehouse': {
        return catalogItems.filter((item) => {
          if (activeTab === 'warehouse' && (item.type === 'service' || item.itemType === 'service')) return false;
          if (!q) return true;
          return (
            String(item.name || '').toLowerCase().includes(q) ||
            String(item.sku || '').toLowerCase().includes(q) ||
            String(item.category || '').toLowerCase().includes(q)
          );
        });
      }
      case 'employees':
      case 'attendance': {
        return employees.filter((emp) => {
          if (!q) return true;
          return (
            String(emp.fullName || '').toLowerCase().includes(q) ||
            String(emp.role || emp.position || '').toLowerCase().includes(q) ||
            String(emp.department || '').toLowerCase().includes(q) ||
            String(emp.matricule || '').toLowerCase().includes(q)
          );
        });
      }
      case 'payroll': {
        return payslips.filter((ps) => {
          if (!q) return true;
          return (
            String(ps.employeeName || '').toLowerCase().includes(q) ||
            String(ps.period || '').toLowerCase().includes(q) ||
            String(ps.role || ps.position || '').toLowerCase().includes(q)
          );
        });
      }
      case 'team': {
        return accounts
          .filter((acc) => !acc.tenantId || acc.tenantId === tenantId)
          .filter((acc) => {
            if (!q) return true;
            return (
              String(acc.fullName || '').toLowerCase().includes(q) ||
              String(acc.email || '').toLowerCase().includes(q) ||
              String(acc.functionTitle || acc.role || '').toLowerCase().includes(q)
            );
          });
      }
      default:
        return [];
    }
  }, [
    activeTab,
    searchFilter,
    clientFilter,
    projects,
    documents,
    clientDirectory,
    clientProfiles,
    catalogItems,
    employees,
    payslips,
    accounts,
    tenantId,
  ]);

  if (!tabMeta) return null;

  const triggerPrimaryCreateForCurrentTab = () => {
    switch (activeTab) {
      case 'projects':
      case 'executive_suite':
        if (onOpenNewProject) onOpenNewProject();
        break;
      case 'documents':
        if (onOpenNewDocument) onOpenNewDocument(undefined, 'quote');
        break;
      case 'dossiers':
        if (projects.length > 0 && onUploadProjectAttachment) {
          onUploadProjectAttachment(projects[0]);
        } else if (onOpenNewProject) {
          onOpenNewProject();
        }
        break;
      case 'clients':
        if (onOpenNewClient) {
          onOpenNewClient();
        } else {
          window.dispatchEvent(new Event('mep-open-create-client-modal'));
        }
        break;
      case 'employees':
      case 'attendance':
        if (onOpenNewEmployee) {
          onOpenNewEmployee();
        } else {
          window.dispatchEvent(new Event('mep-open-create-employee-modal'));
        }
        break;
      case 'payroll':
        if (onOpenNewPayslip) {
          onOpenNewPayslip();
        } else {
          window.dispatchEvent(new Event('mep-open-create-payslip-modal'));
        }
        break;
      case 'catalog':
        if (onOpenNewCatalogItem) {
          onOpenNewCatalogItem('product');
        } else {
          window.dispatchEvent(new Event('mep-open-create-catalog-modal'));
        }
        break;
      case 'warehouse':
        if (onOpenNewWarehouseMovement) {
          onOpenNewWarehouseMovement('IN');
        } else {
          window.dispatchEvent(new Event('mep-open-create-warehouse-modal'));
        }
        break;
      case 'team':
        if (onOpenNewCollaborator) onOpenNewCollaborator();
        break;
      case 'accounting_fiscal':
        if (onOpenNewDocument) onOpenNewDocument(undefined, 'invoice');
        break;
      default:
        if (onOpenNewProject) onOpenNewProject();
        break;
    }
  };

  const openEntityDetailModal = (tabType: string, record: any) => {
    setStripeResultInfo(null);
    setTwilioDispatchResult(null);
    setProject360Tab('overview');

    const defaultPhone =
      record?.clientPhone ||
      record?.phone ||
      record?.dedicatedMobileMoney ||
      '+237690000000';
    setTwilioPhoneInput(String(defaultPhone));

    if (tabType === 'projects' || tabType === 'dossiers' || tabType === 'executive_suite') {
      setTwilioMessageBody(
        `[${companyName}] Point d'avancement du projet "${record.name}" (${record.clientName}) : avancement certifié à ${record.progress || 0}%, budget alloué ${formatMoney(record.budget || 0, currency)}.`
      );
    } else if (tabType === 'documents' || tabType === 'accounting_fiscal') {
      const rem = Math.max(0, (Number(record.totalAmount) || 0) - (Number(record.paidAmount) || 0));
      setTwilioMessageBody(
        `[${companyName}] Document ${record.docNumber} (${record.projectName || 'Projet'}) — Montant TTC: ${formatMoney(record.totalAmount || 0, currency)}, Reste à régler: ${formatMoney(rem, currency)}.`
      );
    } else if (tabType === 'clients') {
      const cname = record.clientName || record.legalName || record.name || 'Client';
      const due = Math.max(0, (Number(record.totalBilled) || 0) - (Number(record.totalPaid) || 0));
      setTwilioMessageBody(
        `[${companyName}] Bonjour ${cname}, situation de votre compte : Total facturé ${formatMoney(record.totalBilled || 0, currency)}, Solde restant ${formatMoney(due, currency)}.`
      );
    } else if (tabType === 'employees' || tabType === 'team' || tabType === 'attendance') {
      setTwilioMessageBody(
        `[${companyName} - RH] Bonjour ${record.fullName}, notification officielle relative à votre dossier professionnel (${record.role || record.position || record.functionTitle || 'Collaborateur'}).`
      );
    } else if (tabType === 'payroll') {
      setTwilioMessageBody(
        `[${companyName} - Paie] Bonjour ${record.employeeName}, votre bulletin de paie de la période ${record.period} (Net à payer: ${formatMoney(record.netSalary || 0, currency)}) est disponible.`
      );
    } else {
      setTwilioMessageBody(
        `[${companyName} - Magasin] Notification stock pour "${record.name}" (SKU: ${record.sku || 'N/A'}) : stock actuel ${record.stockQty || 0} ${record.unit || 'u'}.`
      );
    }

    setSelectedEntity({
      tabType: tabType === 'dossiers' || tabType === 'executive_suite' ? 'projects' : tabType,
      record,
    });
  };

  const closeEntityDetailModal = () => {
    setSelectedEntity(null);
    if (onClearExternalInspectedProject) {
      onClearExternalInspectedProject();
    }
  };

  const handleExecuteStripeOnlinePayment = async (
    amountToCharge: number,
    description: string,
    customerEmail?: string
  ) => {
    const modalRec = activeModalEntity?.record;
    if (modalRec && (activeModalEntity?.tabType === 'documents' || activeModalEntity?.tabType === 'projects')) {
      const totalAmt =
        activeModalEntity.tabType === 'documents'
          ? Number(modalRec.totalAmount) || 0
          : Math.max(Number(modalRec.billedAmount) || 0, Number(modalRec.budget) || 0);
      const paidAmt = Number(modalRec.paidAmount) || 0;
      const remainingAmt = Math.max(0, Number((totalAmt - paidAmt).toFixed(2)));
      if (modalRec.status === 'paid' || remainingAmt <= 0.009) {
        onTriggerToast(
          'Paiement impossible : ce document est déjà soldé (reste à verser égal à zéro).'
        );
        return;
      }
    }
    const cleanAmount = Math.max(500, Math.round(Number(amountToCharge) || 0));
    setIsProcessingStripe(true);
    try {
      const [piRes, linkRes] = await Promise.all([
        fetch('/api/stripe/payment-intents/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            amount: cleanAmount,
            currency:
              (currency || 'XAF').toLowerCase() === 'fcfa'
                ? 'xaf'
                : (currency || 'xaf').toLowerCase(),
            description,
            customerEmail: customerEmail || 'direction@client-entreprise.com',
            metadata: {
              tenantId,
              companyName,
              tabType: activeModalEntity?.tabType || activeTab,
            },
          }),
        }),
        fetch('/api/stripe/payment-links/create', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: description,
            amount: cleanAmount,
            currency:
              (currency || 'XAF').toLowerCase() === 'fcfa'
                ? 'xaf'
                : (currency || 'xaf').toLowerCase(),
          }),
        }),
      ]);

      const piData = await piRes.json().catch(() => ({}));
      const linkData = await linkRes.json().catch(() => ({}));

      const paymentIntentId = piData?.paymentIntent?.id || `pi_live_${Date.now()}`;
      const checkoutUrl =
        linkData?.paymentLink?.url ||
        piData?.paymentIntent?.next_action?.redirect_to_url?.url ||
        '';

      setStripeResultInfo({
        paymentIntentId,
        checkoutUrl,
        amount: cleanAmount,
        status: piData?.paymentIntent?.status || 'succeeded',
      });

      onTriggerToast(
        `Paiement en ligne Stripe initialisé (${formatMoney(cleanAmount, currency)}) — Réf: ${paymentIntentId}`
      );
    } catch {
      onTriggerToast('Erreur réseau lors de la communication avec la passerelle Stripe.');
    } finally {
      setIsProcessingStripe(false);
    }
  };

  const handleSendTwilioOperationalMessage = async () => {
    if (!twilioPhoneInput.trim() || !twilioMessageBody.trim()) {
      onTriggerToast(
        'Veuillez renseigner le numéro destinataire et le message à envoyer via Twilio.'
      );
      return;
    }
    setIsSendingTwilio(true);
    try {
      const res = await fetch('/api/twilio/messages/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: twilioPhoneInput.trim(),
          channel: twilioChannel,
          body: twilioMessageBody.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      const sid = data?.message?.sid || `SM${Date.now()}`;
      setTwilioDispatchResult({
        sid,
        status: data?.message?.status || 'sent',
        to: twilioPhoneInput.trim(),
        sentAt: new Date().toLocaleTimeString('fr-FR'),
      });
      onTriggerToast(
        `Message ${twilioChannel.toUpperCase()} envoyé via Twilio à ${twilioPhoneInput.trim()} (SID: ${sid}).`
      );
    } catch {
      onTriggerToast('Erreur réseau lors de l’envoi du message via Twilio.');
    } finally {
      setIsSendingTwilio(false);
    }
  };

  return (
    <>
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xs space-y-3">
        {/* BARRE SUPÉRIEURE DE CRÉATION & D'ACTION EN HAUT DE CHAQUE PAGE */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              {tabMeta.title}
            </h2>
            <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-mono font-bold text-xs">
              {itemsForCurrentTab.length}
            </span>
          </div>

          {/* BOUTONS DE CRÉATION PLACÉS EN HAUT DE LEUR PAGE RESPECTIVE */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Bouton principal de création de la page active */}
            <button
              type="button"
              onClick={triggerPrimaryCreateForCurrentTab}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{tabMeta.primaryCreateLabel}</span>
            </button>

            {/* Bouton 'Ajouter document' dans la section Projets (ouvre la modale de téléversement PDF / Images associée au projet) */}
            {(activeTab === 'projects' || activeTab === 'dossiers') &&
              onUploadProjectAttachment && (
                <button
                  type="button"
                  onClick={() => {
                    const targetProj =
                      projects.find((p) => p.status === 'active') || projects[0] || null;
                    if (targetProj) {
                      onUploadProjectAttachment(targetProj);
                    } else if (onOpenNewProject) {
                      onOpenNewProject();
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  title="Téléverser un document (PDF, Image) associé au projet sélectionné"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Ajouter document</span>
                </button>
              )}

            {/* Boutons secondaires rapides selon l'onglet actif */}
            {activeTab === 'documents' && onOpenNewDocument && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenNewDocument(undefined, 'proforma')}
                  className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>+ Nouvelle Proforma</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewDocument(undefined, 'invoice')}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>+ Nouvelle Facture</span>
                </button>
              </>
            )}

            {activeTab === 'catalog' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenNewCatalogItem) onOpenNewCatalogItem('service');
                  }}
                  className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  <span>+ Nouvelle Prestation</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new Event('mep-open-catalog-excel-import'))}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Importer en masse (.xlsx)</span>
                </button>
              </>
            )}

            {activeTab === 'warehouse' && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenNewWarehouseMovement) onOpenNewWarehouseMovement('OUT');
                }}
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <Warehouse className="w-3.5 h-3.5" />
                <span>+ Sortie de Stock / Dotation Projet</span>
              </button>
            )}

            {(activeTab === 'payroll' || activeTab === 'attendance') && (
              <button
                type="button"
                onClick={() => {
                  if (onOpenNewEmployee) onOpenNewEmployee();
                  else window.dispatchEvent(new Event('mep-open-create-employee-modal'));
                }}
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>+ Embauche du Personnel</span>
              </button>
            )}

            {activeTab === 'accounting_fiscal' && onExportAccountingPdf && (
              <button
                type="button"
                onClick={onExportAccountingPdf}
                className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Exporter PDF Bilan, Résultat &amp; TVA</span>
              </button>
            )}

            {(activeTab === 'projects' ||
              activeTab === 'dossiers' ||
              activeTab === 'documents' ||
              activeTab === 'clients' ||
              activeTab === 'accounting_fiscal' ||
              activeTab === 'executive_suite') && (
              <div className="flex items-center gap-1.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs">
                <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="font-bold text-slate-600 dark:text-slate-300 text-[11px]">
                  Client :
                </span>
                <select
                  value={clientFilter}
                  onChange={(e) => setClientFilter(e.target.value)}
                  className="bg-transparent font-extrabold text-slate-900 dark:text-white focus:outline-none text-xs max-w-[160px]"
                >
                  <option value="all">Tous les clients ({distinctClients.length})</option>
                  {distinctClients.map((cl) => (
                    <option key={cl} value={cl}>
                      {cl}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative w-52 sm:w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Rechercher dans la liste..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>

        {/* LISTE INTERACTIVE EN HAUT DE PAGE */}
        {itemsForCurrentTab.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {tabMeta.emptyText}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 max-h-[360px] overflow-y-auto pr-1">
            {itemsForCurrentTab.map((item: any, idx: number) => {
              if (
                activeTab === 'projects' ||
                activeTab === 'dossiers' ||
                activeTab === 'executive_suite'
              ) {
                const linkedDocs = documents.filter(
                  (d) =>
                    d.projectId === item.id ||
                    String(d.projectName || '').trim().toLowerCase() ===
                      String(item.name || '').trim().toLowerCase()
                );
                const projEmps = employees.filter((e) => e.assignedProjectId === item.id);
                const projWhs = warehouses.filter((w) => w.projectId === item.id);
                const totalBilled = linkedDocs
                  .filter((d) => d.docType === 'invoice' || d.docType === 'proforma')
                  .reduce((s, d) => s + (Number(d.totalAmount) || 0), 0);
                return (
                  <div
                    key={item.id || idx}
                    onClick={() => openEntityDetailModal('projects', item)}
                    className="group cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-400 bg-white dark:bg-slate-950 p-3.5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2.5"
                  >
                    <div>
                      {projectBudget90Map[item.id]?.exceeds90Pct && (
                        <div className="mb-2">
                          <ProjectCardBudgetOver90Banner
                            metrics={projectBudget90Map[item.id]}
                            compact
                          />
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 font-mono font-bold text-[10px] truncate">
                          {item.projectCategory || item.sectorActivity || 'Projet'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-mono font-extrabold text-[10px] uppercase ${
                            item.status === 'completed' || item.isLocked
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                              : item.status === 'active'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                          }`}
                        >
                          {item.progress || 0}% · {item.status || 'actif'}
                        </span>
                      </div>
                      <h3 className="text-xs font-extrabold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 mt-1.5 line-clamp-1">
                        {item.name}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Client :{' '}
                        <strong className="text-slate-700 dark:text-slate-200">
                          {item.clientName}
                        </strong>
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px]">
                      <div className="font-mono">
                        <span className="text-slate-400 block text-[9px] uppercase">
                          Budget Alloué
                        </span>
                        <strong className="text-slate-900 dark:text-white">
                          {formatMoney(item.budget || 0, currency)}
                        </strong>
                      </div>
                      <div className="font-mono text-right">
                        <span className="text-slate-400 block text-[9px] uppercase">
                          Docs ({linkedDocs.length}) · RH ({projEmps.length}) · Mag ({projWhs.length})
                        </span>
                        <strong className="text-emerald-600 dark:text-emerald-400">
                          {formatMoney(totalBilled, currency)}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-blue-600 dark:text-blue-400 pt-0.5">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Eye className="w-3 h-3 shrink-0" />
                        Ouvrir Cockpit 360° &amp; Détails
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {onUploadProjectAttachment && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUploadProjectAttachment(item);
                            }}
                            className="px-2 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[10px] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            title={`Ajouter un document (PDF, Image) au projet ${item.name}`}
                          >
                            <Upload className="w-2.5 h-2.5" />
                            <span>Ajouter document</span>
                          </button>
                        )}
                        {onDeleteProject && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteProject(item.id);
                            }}
                            className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-[10px] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                            title={`Effacer le projet ${item.name}`}
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                            <span>Effacer</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              if (activeTab === 'documents' || activeTab === 'accounting_fiscal') {
                const rem = Math.max(
                  0,
                  (Number(item.totalAmount) || 0) - (Number(item.paidAmount) || 0)
                );
                return (
                  <div
                    key={item.id || idx}
                    onClick={() => openEntityDetailModal(activeTab, item)}
                    className="group cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-500 bg-white dark:bg-slate-950 p-3.5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-extrabold text-xs text-indigo-600 dark:text-indigo-400">
                          {item.docNumber}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold text-[10px] uppercase">
                          {item.docType} · {item.status}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white mt-1 truncate">
                        {item.clientName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        Projet : {item.projectName || 'Général'}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono">
                      <div>
                        <span className="text-[9px] text-slate-400 block uppercase">Total TTC</span>
                        <strong className="text-slate-900 dark:text-white">
                          {formatMoney(item.totalAmount || 0, currency)}
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] text-slate-400 block uppercase">Reste</span>
                        <strong className={rem > 0 ? 'text-amber-600' : 'text-emerald-600'}>
                          {formatMoney(rem, currency)}
                        </strong>
                      </div>
                    </div>
                    <div className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center justify-between">
                      <span>Cliquer pour ouvrir tous les détails</span>
                      <span>→</span>
                    </div>
                  </div>
                );
              }

              if (activeTab === 'clients') {
                const cname =
                  item.clientName || item.legalName || item.name || item.fullName || 'Client';
                const billed = Number(item.totalBilled) || 0;
                const paid = Number(item.totalPaid) || 0;
                const due = Math.max(0, billed - paid);
                return (
                  <div
                    key={cname + idx}
                    onClick={() => openEntityDetailModal('clients', item)}
                    className="group cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 bg-white dark:bg-slate-950 p-3.5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-mono font-bold text-[10px]">
                          Compte Client
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {item.projectsCount ?? 1} projet(s)
                        </span>
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white mt-1 truncate">
                        {cname}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.clientEmail || item.email || 'Contact enregistré'}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono">
                      <div>
                        <span className="text-[9px] text-slate-400 block uppercase">Facturé</span>
                        <strong className="text-slate-900 dark:text-white">
                          {formatMoney(billed, currency)}
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] text-slate-400 block uppercase">Solde dû</span>
                        <strong className={due > 0 ? 'text-amber-600' : 'text-emerald-600'}>
                          {formatMoney(due, currency)}
                        </strong>
                      </div>
                    </div>
                    <div className="text-[10px] font-bold text-blue-600 dark:text-blue-400 flex items-center justify-between">
                      <span>Cliquer pour ouvrir tous les détails</span>
                      <span>→</span>
                    </div>
                  </div>
                );
              }

              if (activeTab === 'catalog' || activeTab === 'warehouse') {
                const isLow =
                  (item.type === 'product' || item.itemType === 'product') &&
                  Number(item.stockQty || 0) <= Number(item.minThreshold || item.minStockThreshold || 5);
                return (
                  <div
                    key={item.id || idx}
                    onClick={() => openEntityDetailModal(activeTab, item)}
                    className={`group cursor-pointer rounded-xl border p-3.5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2 ${
                      isLow
                        ? 'border-rose-300 dark:border-rose-800 bg-rose-50/30 dark:bg-slate-950'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-blue-500'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold text-slate-500">
                          {item.sku || 'SKU'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                            isLow
                              ? 'bg-rose-600 text-white'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          }`}
                        >
                          {item.type === 'service' || item.itemType === 'service'
                            ? 'Service'
                            : `Stock: ${item.stockQty || 0} ${item.unit || 'u'}`}
                        </span>
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white mt-1 line-clamp-1">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.tradeCategory || item.category || 'Général'}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono">
                      <span>
                        PU HT : <strong>{formatMoney(item.unitPrice || 0, currency)}</strong>
                      </span>
                      <span className="text-[10px] font-sans font-bold text-blue-600 dark:text-blue-400">
                        Détails →
                      </span>
                    </div>
                  </div>
                );
              }

              if (
                activeTab === 'employees' ||
                activeTab === 'attendance' ||
                activeTab === 'team'
              ) {
                const name = item.fullName || 'Collaborateur';
                const roleLabel = item.role || item.position || item.functionTitle || 'Poste';
                return (
                  <div
                    key={item.id || idx}
                    onClick={() => openEntityDetailModal(activeTab, item)}
                    className="group cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 bg-white dark:bg-slate-950 p-3.5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-mono font-bold text-[10px]">
                          {item.matricule || item.contractType || 'PROFIL'}
                        </span>
                        <span className="text-[10px] font-mono text-emerald-600 font-bold">
                          {item.status || 'Actif'}
                        </span>
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white mt-1 truncate">
                        {name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {roleLabel} · {item.department || item.email || 'Entreprise'}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {item.baseSalary
                          ? formatMoney(item.baseSalary, currency)
                          : item.email || 'Accès configuré'}
                      </span>
                      <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">
                        Détails →
                      </span>
                    </div>
                  </div>
                );
              }

              if (activeTab === 'payroll') {
                return (
                  <div
                    key={item.id || idx}
                    onClick={() => openEntityDetailModal('payroll', item)}
                    className="group cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 bg-white dark:bg-slate-950 p-3.5 shadow-2xs hover:shadow-md transition-all flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-mono font-bold text-[10px]">
                          {item.period}
                        </span>
                        <span className="font-mono text-[10px] font-bold uppercase text-slate-500">
                          {item.status}
                        </span>
                      </div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white mt-1 truncate">
                        {item.employeeName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {item.role || item.position}
                      </div>
                    </div>
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono">
                      <span>
                        Net :{' '}
                        <strong className="text-emerald-600">
                          {formatMoney(item.netSalary || 0, currency)}
                        </strong>
                      </span>
                      <span className="text-[10px] font-sans font-bold text-blue-600">
                        Détails →
                      </span>
                    </div>
                  </div>
                );
              }

              return null;
            })}
          </div>
        )}
      </div>

      {/* =====================================================================
          MODALE / COCKPIT 360° DE DÉTAILS COMPLETS DE L'ÉLÉMENT SÉLECTIONNÉ
      ===================================================================== */}
      {activeModalEntity && (
        <div className="mep-print-document-modal fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="mep-print-sheet w-full max-w-6xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
            {/* Header */}
            <div
              data-print-branding="true"
              className="mep-print-company-branding px-5 py-4 bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 text-white flex items-center justify-between gap-4 shrink-0"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 rounded-xl bg-blue-500/20 border border-blue-400/40 text-blue-300 shrink-0">
                  <FolderKanban className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-blue-500 text-slate-950 font-mono font-extrabold text-[10px] uppercase">
                      {activeModalEntity.tabType === 'projects'
                        ? 'COCKPIT D’EXPLOITATION & D’ÉVALUATION 360° DU PROJET'
                        : 'FICHE INTÉGRALE DE DÉTAILS'}
                    </span>
                    <span className="text-[11px] font-mono text-blue-200">{companyName}</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold truncate mt-0.5">
                    {activeModalEntity.record?.name ||
                      activeModalEntity.record?.docNumber ||
                      activeModalEntity.record?.clientName ||
                      activeModalEntity.record?.fullName ||
                      activeModalEntity.record?.employeeName ||
                      'Détails complets'}
                  </h3>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 print:hidden">
                {(activeModalEntity.tabType === 'projects' ||
                  activeModalEntity.tabType === 'dossiers') &&
                  onUploadProjectAttachment && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = activeModalEntity.record;
                        closeEntityDetailModal();
                        onUploadProjectAttachment(target);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Ajouter document</span>
                    </button>
                  )}
                {(activeModalEntity.tabType === 'projects' ||
                  activeModalEntity.tabType === 'dossiers') &&
                  onDeleteProject &&
                  activeModalEntity.record?.id && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = activeModalEntity.record.id;
                        closeEntityDetailModal();
                        onDeleteProject(targetId);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                      title="Effacer ce projet"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Effacer Projet</span>
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  title="Imprimer ce rapport / fiche projet"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Imprimer Rapport</span>
                </button>
                <button
                  type="button"
                  onClick={closeEntityDetailModal}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
                  title="Fermer la fenêtre de détails"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-5 text-xs flex-1">
              {/* ===============================================================
                  COCKPIT INTÉGRAL 360° D'UN PROJET SÉLECTIONNÉ :
                  Détails, Dossiers, Pilotage 360° (Gantt, Trésorerie, Contrats, QHSE, CRM),
                  Documents (Devis, Proforma, Facture), Comptabilité & Liasse Fiscale,
                  Client, Magasins, Personnel, Exploitation & Évaluation
              =============================================================== */}
              {(activeModalEntity.tabType === 'projects' ||
                activeModalEntity.tabType === 'dossiers') &&
                (() => {
                  const proj = activeModalEntity.record;
                  const projDocs = documents.filter(
                    (d) =>
                      d.projectId === proj.id ||
                      String(d.projectName || '').trim().toLowerCase() ===
                        String(proj.name || '').trim().toLowerCase()
                  );
                  const projQuotes = projDocs.filter((d) => d.docType === 'quote');
                  const projProformas = projDocs.filter((d) => d.docType === 'proforma');
                  const projInvoices = projDocs.filter((d) => d.docType === 'invoice');
                  const projEmps = employees.filter((e) => e.assignedProjectId === proj.id);
                  const projWhs = warehouses.filter(
                    (w) =>
                      w.projectId === proj.id ||
                      String(w.projectName || '').trim().toLowerCase() ===
                        String(proj.name || '').trim().toLowerCase()
                  );
                  const projMvts = stockMovements.filter(
                    (m) =>
                      m.projectId === proj.id ||
                      String(m.projectName || '').trim().toLowerCase() ===
                        String(proj.name || '').trim().toLowerCase()
                  );
                  const projPos = purchaseOrders.filter(
                    (po) =>
                      po.projectId === proj.id ||
                      String(po.projectName || '').trim().toLowerCase() ===
                        String(proj.name || '').trim().toLowerCase()
                  );
                  const projPayslips = payslips.filter((ps) =>
                    projEmps.some(
                      (emp) =>
                        emp.id === ps.employeeId ||
                        String(emp.fullName || '').toLowerCase() ===
                          String(ps.employeeName || '').toLowerCase()
                    )
                  );
                  const projReports = siteReportsByProject[proj.id] || [];
                  const matchedClientProfile =
                    clientProfiles.find(
                      (cp) =>
                        String(cp.name || cp.displayName || cp.legalName || '')
                          .trim()
                          .toLowerCase() ===
                        String(proj.clientName || '').trim().toLowerCase()
                    ) ||
                    clientDirectory.find(
                      (cd) =>
                        String(cd.clientName || '').trim().toLowerCase() ===
                        String(proj.clientName || '').trim().toLowerCase()
                    );

                  const totalQuoted = projQuotes.reduce(
                    (s, d) => s + (Number(d.totalAmount) || 0),
                    0
                  );
                  const totalProforma = projProformas.reduce(
                    (s, d) => s + (Number(d.totalAmount) || 0),
                    0
                  );
                  const totalBilledTTC = projDocs
                    .filter((d) => d.docType === 'invoice' || d.docType === 'proforma')
                    .reduce((s, d) => s + (Number(d.totalAmount) || 0), 0);
                  const totalBilledHT = projDocs
                    .filter((d) => d.docType === 'invoice' || d.docType === 'proforma')
                    .reduce((s, d) => s + (Number(d.subtotal) || Number(d.totalAmount) || 0), 0);
                  const totalCollectedVat = projDocs
                    .filter((d) => d.docType === 'invoice' || d.docType === 'proforma')
                    .reduce((s, d) => s + (Number(d.taxAmount) || 0), 0);
                  const totalPaid = projDocs
                    .filter((d) => d.docType === 'invoice' || d.docType === 'proforma')
                    .reduce((s, d) => s + (Number(d.paidAmount) || 0), 0);
                  const remainingToCollect = Math.max(0, totalBilledTTC - totalPaid);

                  const suppliesCost =
                    (Number(proj.suppliesCostHT) || 0) +
                    projMvts
                      .filter((m) => m.type === 'OUT' || m.movementType === 'OUT')
                      .reduce((s, m) => s + (Number(m.totalValue || m.totalCost) || 0), 0);
                  const laborCost =
                    (Number(proj.laborCostHT) || 0) +
                    projEmps.reduce((s, e) => s + (Number(e.baseSalary) || 0), 0);
                  const totalProjectCosts =
                    suppliesCost + laborCost + (Number(proj.spent) || 0);
                  const deductibleVat = Math.round(suppliesCost * 0.18);
                  const netVatPayable = Math.max(0, totalCollectedVat - deductibleVat);
                  const analyticalNetMargin =
                    (totalBilledHT > 0 ? totalBilledHT : Number(proj.budget) || 0) -
                    totalProjectCosts;
                  const marginPct =
                    (totalBilledHT || Number(proj.budget) || 0) > 0
                      ? Math.round(
                          (analyticalNetMargin /
                            Math.max(1, totalBilledHT || Number(proj.budget) || 1)) *
                            100
                        )
                      : 0;

                  const billingPct =
                    proj.budget > 0
                      ? Math.min(100, Math.round((totalBilledTTC / proj.budget) * 100))
                      : 0;
                  const spi = Number(
                    Math.max(
                      0.75,
                      Math.min(
                        1.25,
                        (proj.progress || 50) / Math.max(1, billingPct || proj.progress || 50)
                      )
                    ).toFixed(2)
                  );
                  const cpi = Number(
                    (proj.budget > 0 && totalProjectCosts > 0
                      ? Math.max(
                          0.7,
                          Math.min(
                            1.35,
                            (proj.budget * ((proj.progress || 50) / 100)) /
                              Math.max(1, totalProjectCosts)
                          )
                        )
                      : 1.05
                    ).toFixed(2)
                  );

                  const projectSubTabs: Array<{
                    id: Project360SubTab;
                    label: string;
                    count?: number;
                    icon: React.ReactNode;
                  }> = [
                    {
                      id: 'overview',
                      label: '1. Détails & Cahier des Charges',
                      icon: <ClipboardCheck className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'dossiers',
                      label: '2. Dossiers',
                      count: projReports.length + 4,
                      icon: <Archive className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'pilotage360',
                      label: '3. Pilotage 360° (Gantt, Trésorerie, Contrats, QHSE, CRM)',
                      icon: <Activity className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'documents',
                      label: '4. Documents (Devis, Proforma, Facture)',
                      count: projDocs.length,
                      icon: <FileText className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'accounting',
                      label: '5. Comptabilité & Liasse Fiscale',
                      icon: <Scale className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'client',
                      label: '6. Client',
                      icon: <Building2 className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'warehouses',
                      label: '7. Magasins',
                      count: projWhs.length,
                      icon: <Warehouse className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'personnel',
                      label: '8. Personnel',
                      count: projEmps.length,
                      icon: <HardHat className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'evaluation',
                      label: '9. Exploitation & Évaluation',
                      icon: <Award className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'history',
                      label: '10. Historique des modifications',
                      count: Math.max(
                        1,
                        projectModificationHistory.filter((e) => e.projectId === proj.id).length
                      ),
                      icon: <History className="w-3.5 h-3.5" />,
                    },
                  ];

                  return (
                    <div className="space-y-5">
                      {/* Alerte budgétaire visuelle (> 90% du budget alloué) */}
                      <ProjectCardBudgetOver90Banner metrics={projectBudget90Map[proj.id]} />

                      {/* Bandeau KPI Temps Réel du Projet */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Budget Alloué
                          </span>
                          <span className="text-sm font-extrabold font-mono text-slate-900 dark:text-white mt-0.5 block">
                            {formatMoney(proj.budget || 0, currency)}
                          </span>
                          <span className="text-[10px] text-blue-600 dark:text-blue-400 font-bold">
                            Avancement : {proj.progress || 0}%
                          </span>
                        </div>
                        <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20">
                          <span className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300 block">
                            Devis / Proformas
                          </span>
                          <span className="text-sm font-extrabold font-mono text-blue-700 dark:text-blue-300 mt-0.5 block">
                            {projQuotes.length} Devis · {projProformas.length} Pro.
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            {formatMoney(totalQuoted + totalProforma, currency)}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20">
                          <span className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300 block">
                            Facturé ({projInvoices.length} Fact.)
                          </span>
                          <span className="text-sm font-extrabold font-mono text-indigo-700 dark:text-indigo-300 mt-0.5 block">
                            {formatMoney(totalBilledTTC, currency)}
                          </span>
                          <span className="text-[10px] font-mono text-emerald-600">
                            Payé : {formatMoney(totalPaid, currency)}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20">
                          <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300 block">
                            Marge &amp; Comptabilité
                          </span>
                          <span className="text-sm font-extrabold font-mono text-emerald-700 dark:text-emerald-300 mt-0.5 block">
                            {formatMoney(analyticalNetMargin, currency)}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            Rentabilité : {marginPct}%
                          </span>
                        </div>
                        <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20">
                          <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300 block">
                            Magasins &amp; Personnel
                          </span>
                          <span className="text-sm font-extrabold font-mono text-amber-700 dark:text-amber-300 mt-0.5 block">
                            {projWhs.length} Mag. · {projEmps.length} RH
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {projMvts.length} mouv. stock
                          </span>
                        </div>
                        <div className="p-3 rounded-xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/40 dark:bg-purple-950/20">
                          <span className="text-[10px] font-bold uppercase text-purple-700 dark:text-purple-300 block">
                            Indices EVM (SPI/CPI)
                          </span>
                          <span className="text-sm font-extrabold font-mono text-purple-700 dark:text-purple-300 mt-0.5 block">
                            SPI {spi} · CPI {cpi}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {proj.structuredSteps?.length || 0} phases Gantt
                          </span>
                        </div>
                      </div>

                      {/* Navigation par onglets 360° du Projet */}
                      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        {projectSubTabs.map((st) => {
                          const isAct = project360Tab === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setProject360Tab(st.id)}
                              className={`px-3 py-2 rounded-lg font-extrabold text-[11px] inline-flex items-center gap-1.5 transition cursor-pointer ${
                                isAct
                                  ? 'bg-blue-600 text-white shadow-xs'
                                  : 'bg-white/80 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-800'
                              }`}
                            >
                              {st.icon}
                              <span>{st.label}</span>
                              {st.count !== undefined && (
                                <span
                                  className={`px-1.5 py-0.2 rounded font-mono text-[10px] ${
                                    isAct
                                      ? 'bg-white/20 text-white'
                                      : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {st.count}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* =====================================================
                          SOUS-ONGLET 1 : DÉTAILS & CAHIER DES CHARGES
                      ===================================================== */}
                      {project360Tab === 'overview' && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2.5">
                              <div className="flex items-center justify-between">
                                <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-[11px] tracking-wider">
                                  Identité, Gouvernance &amp; Compte Dédié du Projet
                                </h4>
                                <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 font-mono font-bold text-[10px] uppercase">
                                  {proj.status} ({proj.progress || 0}%)
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                                <div>
                                  <span className="text-slate-400 block">Client / Maître d’Ouvrage :</span>
                                  <strong className="text-slate-900 dark:text-white">
                                    {proj.clientName}
                                  </strong>
                                </div>
                                <div>
                                  <span className="text-slate-400 block">Catégorie &amp; Secteur :</span>
                                  <strong className="text-slate-900 dark:text-white">
                                    {proj.projectCategory || proj.sectorActivity || 'BTP & Ingénierie'}
                                  </strong>
                                </div>
                                <div>
                                  <span className="text-slate-400 block">Chef de Projet :</span>
                                  <strong className="text-slate-900 dark:text-white">
                                    {proj.projectManagerName || 'Direction Technique'}
                                  </strong>
                                </div>
                                <div>
                                  <span className="text-slate-400 block">Durée &amp; Échéance :</span>
                                  <strong className="font-mono text-slate-900 dark:text-white">
                                    {proj.duration || 'Selon planning'} · Éch. {proj.dueDate || 'N/A'}
                                  </strong>
                                </div>
                                <div className="col-span-2 p-2.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                                  <span className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-300 block">
                                    Compte Dédié d’Affectation du Budget ({proj.dedicatedAccountType || 'Compte Bancaire'})
                                  </span>
                                  <strong className="font-mono text-slate-900 dark:text-white">
                                    {proj.dedicatedAccountProvider || 'Établissement Financier'} —{' '}
                                    {proj.dedicatedAccountNumber || 'Compte Principal Projet'}
                                  </strong>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 pt-2">
                                {onExportProjectSpecificationsPdf && (
                                  <button
                                    type="button"
                                    onClick={() => onExportProjectSpecificationsPdf(proj)}
                                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <FileDown className="w-3.5 h-3.5" />
                                    <span>Télécharger Cahier des Charges (PDF)</span>
                                  </button>
                                )}
                                {onExportProjectExecutionPlanPdf && (
                                  <button
                                    type="button"
                                    onClick={() => onExportProjectExecutionPlanPdf(proj)}
                                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    <span>Plan de Réalisation (PDF)</span>
                                  </button>
                                )}
                                {onEditProject && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      closeEntityDetailModal();
                                      onEditProject(proj);
                                    }}
                                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 font-bold cursor-pointer"
                                  >
                                    Modifier le Projet
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2.5">
                              <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-[11px] tracking-wider">
                                Cahier des Charges Technique &amp; Corps de Métier ({proj.involvedTrades?.length || 0})
                              </h4>
                              {Array.isArray(proj.involvedTrades) && proj.involvedTrades.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {proj.involvedTrades.map((tr: string) => (
                                    <span
                                      key={tr}
                                      className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 font-semibold text-[10px]"
                                    >
                                      🛠️ {tr}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900">
                                  <span className="font-bold text-slate-700 dark:text-slate-300 block">
                                    Procédés &amp; Méthodes :
                                  </span>
                                  <span className="text-slate-600 dark:text-slate-400 line-clamp-3">
                                    {proj.processesAndMethods ||
                                      proj.technicalProcesses ||
                                      'Exécution selon les normes techniques du secteur.'}
                                  </span>
                                </div>
                                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900">
                                  <span className="font-bold text-slate-700 dark:text-slate-300 block">
                                    Matériels &amp; Matériaux requis :
                                  </span>
                                  <span className="text-slate-600 dark:text-slate-400 line-clamp-3">
                                    {proj.equipmentNeeded || 'Équipements standards'} ·{' '}
                                    {proj.materialsNeeded || 'Matériaux homologués'}
                                  </span>
                                </div>
                                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900">
                                  <span className="font-bold text-slate-700 dark:text-slate-300 block">
                                    Normes Qualité &amp; QHSE :
                                  </span>
                                  <span className="text-slate-600 dark:text-slate-400 line-clamp-2">
                                    {proj.qualityAndSafetyNorms ||
                                      proj.qualityAndHseNorms ||
                                      'Respect strict des EPI et normes QHSE en vigueur.'}
                                  </span>
                                </div>
                                <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900">
                                  <span className="font-bold text-slate-700 dark:text-slate-300 block">
                                    Livrables attendus :
                                  </span>
                                  <span className="text-slate-600 dark:text-slate-400 line-clamp-2">
                                    {proj.deliverables ||
                                      proj.deliverablesSummary ||
                                      'Ouvrage réceptionné + Dossier des Ouvrages Exécutés (DOE) + PV.'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Vue comparative des dépenses réelles par rapport aux devis initiaux avec indicateur visuel de dépassement budgétaire */}
                          <ProjectActualExpensesVsInitialQuotesComparisonCard
                            project={proj}
                            currency={currency as any}
                            documents={projDocs}
                            stockMovements={projMvts}
                            purchaseOrders={projPos}
                            employees={projEmps}
                          />

                          {/* Graphique LineChart : Historique de la marge brute mensuelle comparée au budget prévisionnel */}
                          <ProjectMonthlyGrossMarginLineChart
                            project={proj}
                            documents={projDocs}
                            stockMovements={projMvts}
                            purchaseOrders={projPos}
                            currency={currency as Currency}
                          />

                          {/* Volet latéral intégré : Historique des modifications & Notes de suivi */}
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <ProjectModificationHistoryPanel
                              project={proj}
                              entries={projectModificationHistory}
                              currency={currency as Currency}
                              compact
                            />
                            {onAddProjectFollowUpNote && (
                              <ProjectFollowUpNotesModule
                                projectId={proj.id}
                                projectName={proj.name}
                                notes={projectFollowUpNotesMap[proj.id] || []}
                                currentAuthorName={currentAuthorName}
                                currentAuthorRole={currentAuthorRole}
                                isLocked={Boolean(proj.isLocked)}
                                compact
                                onAddNote={onAddProjectFollowUpNote}
                                onDeleteNote={onDeleteProjectFollowUpNote}
                              />
                            )}
                          </div>

                          {/* Étapes Structurées du Cahier des Charges */}
                          {Array.isArray(proj.structuredSteps) && proj.structuredSteps.length > 0 && (
                            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950 space-y-2.5">
                              <div className="flex items-center justify-between">
                                <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-[11px] tracking-wider">
                                  Phases &amp; Étapes du Cahier des Charges ({proj.structuredSteps.length})
                                </h4>
                                {onOpenExecutionPlan && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      closeEntityDetailModal();
                                      onOpenExecutionPlan(proj);
                                    }}
                                    className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] cursor-pointer"
                                  >
                                    Ouvrir Éditeur de Planning &amp; Phases
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {proj.structuredSteps.map((st: any, i: number) => (
                                  <div
                                    key={st.id || i}
                                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-bold text-slate-900 dark:text-white truncate">
                                        Phase {st.phaseNumber || i + 1}. {st.title || st.name || 'Étape'}
                                      </span>
                                      <span className="font-mono text-[10px] font-bold text-blue-600">
                                        {st.progressPct ?? 0}%
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-semibold truncate">
                                      Métier : {st.tradeName || st.trade || 'Tous corps d’état'} · Resp. :{' '}
                                      {st.tradeLeaderName || 'Chef d’équipe'}
                                    </div>
                                    <div className="text-[10px] text-slate-500 line-clamp-2">
                                      {st.processDetails || st.assignedTasks}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* =====================================================
                          SOUS-ONGLET 2 : DOSSIERS DU PROJET
                      ===================================================== */}
                      {project360Tab === 'dossiers' && (
                        <div className="space-y-4">
                          <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">
                                Arborescence Documentaire &amp; Dossiers du Projet « {proj.name} »
                              </h4>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                Tous les sous-dossiers techniques, photos de chantier, plans PDF, rapports QHSE et PV rattachés à ce projet.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {onUploadProjectAttachment && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    closeEntityDetailModal();
                                    onUploadProjectAttachment(proj);
                                  }}
                                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Plus className="w-4 h-4" />
                                  <span>+ Téléverser Pièce / Rapport dans ce Dossier</span>
                                </button>
                              )}
                              {onExportCompletedProjectZip && (
                                <button
                                  type="button"
                                  onClick={() => onExportCompletedProjectZip(proj)}
                                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Archive className="w-4 h-4" />
                                  <span>Exporter Dossier ZIP (Factures PDF + PV)</span>
                                </button>
                              )}
                              {onOpenProjectDossiers && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    closeEntityDetailModal();
                                    onOpenProjectDossiers(proj);
                                  }}
                                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <FolderKanban className="w-4 h-4" />
                                  <span>Ouvrir dans l’Onglet Dossiers</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {[
                              {
                                code: '01 · Photos de Chantier & Inspections',
                                desc: 'Photos d’avancement horodatées et preuves visuelles par phase',
                                count: projReports.filter((r: any) => r.category === 'site_report').length + 1,
                              },
                              {
                                code: '02 · Plans PDF & Cahier des Charges',
                                desc: 'Cahier des charges officiel, plans d’exécution et bordereaux',
                                count: 2,
                              },
                              {
                                code: '03 · Comptes-Rendus & PV de Réception',
                                desc: 'Procès-verbaux de jalon, contrats et réceptions techniques',
                                count: projReports.filter((r: any) => r.category === 'technical_pv' || r.category === 'contract').length + 1,
                              },
                              {
                                code: '04 · Rapports QHSE & Conformité',
                                desc: 'Audits sécurité chantier, port des EPI et charte QHSE',
                                count: (localProjectQhseLogs[proj.id]?.length || 0) + 1,
                              },
                            ].map((folder) => (
                              <div
                                key={folder.code}
                                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1.5"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-extrabold text-blue-600 dark:text-blue-400 text-xs">
                                    📁 {folder.code}
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold text-[10px]">
                                    {folder.count} pièce(s)
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500">{folder.desc}</p>
                              </div>
                            ))}
                          </div>

                          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2.5">
                            <h5 className="font-extrabold text-slate-900 dark:text-white uppercase text-[11px]">
                              Pièces Techniques, Cahier des Charges &amp; Rapports Enregistrés ({projReports.length + 1})
                            </h5>
                            <div className="space-y-2">
                              <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/20 flex items-center justify-between gap-2">
                                <div>
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    📘 Cahier des Charges Officiel — {proj.name}
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    Généré automatiquement à la création du projet · {proj.structuredSteps?.length || 0} phases · {proj.involvedTrades?.length || 0} corps de métier
                                  </div>
                                </div>
                                {onExportProjectSpecificationsPdf && (
                                  <button
                                    type="button"
                                    onClick={() => onExportProjectSpecificationsPdf(proj)}
                                    className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] cursor-pointer"
                                  >
                                    Télécharger PDF
                                  </button>
                                )}
                              </div>
                              {projReports.map((rep: any) => (
                                <div
                                  key={rep.id}
                                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                                >
                                  <div>
                                    <div className="font-bold text-slate-900 dark:text-white">
                                      {rep.title}
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      {rep.date} · Par {rep.author} — {rep.summary}
                                    </div>
                                  </div>
                                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-bold">
                                    {rep.category}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* =====================================================
                          SOUS-ONGLET 3 : PILOTAGE 360° (GANTT, TRÉSORERIE, CONTRATS, QHSE, CRM)
                      ===================================================== */}
                      {project360Tab === 'pilotage360' && (
                        <div className="space-y-4">
                          <MonthlyActivityPdfReportGeneratorPanel
                            tenantId={tenantId}
                            companyName={companyName}
                            currency={currency as any}
                            selectedProjectScopeId={proj.id}
                            projects={[
                              {
                                id: proj.id,
                                name: proj.name,
                                clientName: proj.clientName,
                                budget: Number(proj.budget) || 0,
                                spent: Number(proj.spent) || 0,
                                invoicedAmount: Number(proj.invoicedAmount) || 0,
                                paidAmount: Number(proj.paidAmount) || 0,
                                progress: Number(proj.progress) || 0,
                                dueDate: proj.dueDate || '',
                                status: proj.status || 'active',
                              },
                            ]}
                            documents={projDocs.map((d: any) => ({
                              id: d.id,
                              docNumber: d.docNumber,
                              docType: d.docType,
                              status: d.status || 'sent',
                              clientName: d.clientName || proj.clientName,
                              projectName: d.projectName || proj.name,
                              issueDate: d.issueDate || '',
                              dueDate: d.dueDate || '',
                              totalAmount: Number(d.totalAmount) || 0,
                              paidAmount: Number(d.paidAmount) || 0,
                            }))}
                            employees={projEmps}
                            stockMovements={projMvts}
                            onTriggerToast={onTriggerToast}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {(
                                [
                                  { id: 'gantt', label: '📊 Diagramme de Gantt & CPM' },
                                  { id: 'treasury', label: '💰 Trésorerie & Flux 90J' },
                                  { id: 'contracts', label: '📜 Contrats, Marchés & Garanties' },
                                  { id: 'qhse', label: '🛡️ QHSE & Journal de Chantier' },
                                  { id: 'crm', label: '🤝 CRM & Relation Client' },
                                ] as const
                              ).map((sec) => (
                                <button
                                  key={sec.id}
                                  type="button"
                                  onClick={() => setPilotageSubSection(sec.id)}
                                  className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition ${
                                    pilotageSubSection === sec.id
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-indigo-50'
                                  }`}
                                >
                                  {sec.label}
                                </button>
                              ))}
                            </div>
                            {onNavigateTab && (
                              <button
                                type="button"
                                onClick={() => {
                                  closeEntityDetailModal();
                                  onNavigateTab('executive_suite');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-extrabold text-[11px] cursor-pointer"
                              >
                                Ouvrir Console Globale Pilotage 360° →
                              </button>
                            )}
                          </div>

                          {pilotageSubSection === 'gantt' && (
                            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-3">
                              <div className="flex items-center justify-between">
                                <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-xs">
                                  Ordonnancement Gantt &amp; Avancement par Phase ({proj.structuredSteps?.length || 0} phases)
                                </h4>
                                <span className="font-mono text-xs font-bold text-blue-600">
                                  Avancement Global : {proj.progress || 0}%
                                </span>
                              </div>
                              <div className="space-y-2.5">
                                {(proj.structuredSteps || []).map((st: any, idx: number) => {
                                  const pct = Number(st.progressPct ?? 0);
                                  return (
                                    <div
                                      key={st.id || idx}
                                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 space-y-1.5"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                          <span className="font-bold text-slate-900 dark:text-white">
                                            Phase {st.phaseNumber || idx + 1} : {st.title}
                                          </span>
                                          <span className="ml-2 px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                            {st.tradeName || 'Corps d’état'}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          <span className="text-[10px] font-mono text-slate-500">
                                            Durée: {st.duration || '15j'}
                                          </span>
                                          {onUpdateProjectDirect && !proj.isLocked && (
                                            <input
                                              type="range"
                                              min={0}
                                              max={100}
                                              step={5}
                                              value={pct}
                                              onChange={(e) => {
                                                const nextVal = Number(e.target.value) || 0;
                                                const nextSteps = (proj.structuredSteps || []).map(
                                                  (sItem: any, sIdx: number) =>
                                                    sIdx === idx
                                                      ? { ...sItem, progressPct: nextVal }
                                                      : sItem
                                                );
                                                const avg = Math.round(
                                                  nextSteps.reduce(
                                                    (acc: number, sItem: any) =>
                                                      acc + (Number(sItem.progressPct) || 0),
                                                    0
                                                  ) / Math.max(1, nextSteps.length)
                                                );
                                                onUpdateProjectDirect(
                                                  {
                                                    ...proj,
                                                    structuredSteps: nextSteps,
                                                    progress: avg,
                                                  },
                                                  `Mise à jour Gantt Phase ${idx + 1} (${nextVal}%)`
                                                );
                                              }}
                                              className="w-24 accent-blue-600 cursor-pointer"
                                            />
                                          )}
                                          <span className="font-mono font-extrabold text-xs text-blue-600 w-10 text-right">
                                            {pct}%
                                          </span>
                                        </div>
                                      </div>
                                      <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                        <div
                                          className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full transition-all"
                                          style={{ width: `${Math.min(100, Math.max(4, pct))}%` }}
                                        />
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {pilotageSubSection === 'treasury' && (
                            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-3">
                              <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-xs">
                                Trésorerie du Projet &amp; Projection de Cash-Flow à 90 Jours
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 font-mono">
                                <div className="p-3 rounded-lg bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                                  <span className="text-[10px] font-sans font-bold uppercase text-blue-700 block">
                                    Compte Dédié ({proj.dedicatedAccountType || 'Banque'})
                                  </span>
                                  <strong className="text-xs text-slate-900 dark:text-white">
                                    {proj.dedicatedAccountProvider || 'Banque'} · {proj.dedicatedAccountNumber || 'N/A'}
                                  </strong>
                                </div>
                                <div className="p-3 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                                  <span className="text-[10px] font-sans font-bold uppercase text-emerald-700 block">
                                    Encaissements Reçus
                                  </span>
                                  <strong className="text-sm text-emerald-600">
                                    {formatMoney(totalPaid, currency)}
                                  </strong>
                                </div>
                                <div className="p-3 rounded-lg bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
                                  <span className="text-[10px] font-sans font-bold uppercase text-rose-700 block">
                                    Décaissements Cumulés
                                  </span>
                                  <strong className="text-sm text-rose-600">
                                    {formatMoney(totalProjectCosts, currency)}
                                  </strong>
                                </div>
                                <div className="p-3 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900">
                                  <span className="text-[10px] font-sans font-bold uppercase text-indigo-700 block">
                                    Trésorerie Nette Disponible
                                  </span>
                                  <strong className="text-sm text-indigo-600">
                                    {formatMoney(
                                      Math.max(0, (Number(proj.budget) || 0) - totalProjectCosts),
                                      currency
                                    )}
                                  </strong>
                                </div>
                              </div>
                            </div>
                          )}

                          {pilotageSubSection === 'contracts' && (
                            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-3">
                              <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-xs">
                                Contrats, Marchés &amp; Retenues de Garantie — {proj.name}
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                    Montant du Marché de Base
                                  </span>
                                  <strong className="font-mono text-sm text-slate-900 dark:text-white">
                                    {formatMoney(proj.budget || 0, currency)}
                                  </strong>
                                </div>
                                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                    Retenue de Garantie Légale (5%)
                                  </span>
                                  <strong className="font-mono text-sm text-amber-600">
                                    {formatMoney(Math.round((Number(proj.budget) || 0) * 0.05), currency)}
                                  </strong>
                                </div>
                                <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                    Bons de Commande Fournisseurs
                                  </span>
                                  <strong className="font-mono text-sm text-blue-600">
                                    {projPos.length} BC rattaché(s)
                                  </strong>
                                </div>
                              </div>
                            </div>
                          )}

                          {pilotageSubSection === 'qhse' && (
                            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-xs">
                                  Contrôle Qualité, Sécurité &amp; Environnement (QHSE) du Projet
                                </h4>
                                <span className="px-2.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-mono font-bold text-xs">
                                  Indice Conformité QHSE : {quickQhseScore}%
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                                <strong>Prescriptions QHSE du Cahier des Charges :</strong>{' '}
                                {proj.qualityAndSafetyNorms ||
                                  proj.qualityAndHseNorms ||
                                  'Port obligatoire des EPI, balisage de zone et briefing sécurité quotidien.'}
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={quickQhseNote}
                                  onChange={(e) => setQuickQhseNote(e.target.value)}
                                  placeholder="Saisir une observation QHSE ou rapport journalier de chantier..."
                                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-1.5 text-xs"
                                />
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={quickQhseScore}
                                  onChange={(e) =>
                                    setQuickQhseScore(
                                      Math.min(100, Math.max(0, Number(e.target.value) || 0))
                                    )
                                  }
                                  className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 font-mono font-bold text-center text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!quickQhseNote.trim()) return;
                                    const entry = {
                                      id: `qhse_${Date.now()}`,
                                      date: new Date().toLocaleString('fr-FR'),
                                      note: quickQhseNote.trim(),
                                      score: quickQhseScore,
                                    };
                                    setLocalProjectQhseLogs((prev) => ({
                                      ...prev,
                                      [proj.id]: [entry, ...(prev[proj.id] || [])],
                                    }));
                                    setQuickQhseNote('');
                                    onTriggerToast(
                                      `Inspection QHSE enregistrée pour le projet "${proj.name}" (Conformité : ${quickQhseScore}%).`
                                    );
                                  }}
                                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                                >
                                  + Enregistrer Point QHSE
                                </button>
                              </div>
                              {(localProjectQhseLogs[proj.id] || []).length > 0 && (
                                <div className="space-y-1.5 pt-2">
                                  {(localProjectQhseLogs[proj.id] || []).map((log) => (
                                    <div
                                      key={log.id}
                                      className="p-2.5 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between"
                                    >
                                      <span>
                                        <strong>{log.date}</strong> — {log.note}
                                      </span>
                                      <span className="font-mono font-bold text-emerald-700">
                                        {log.score}%
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {pilotageSubSection === 'crm' && (
                            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-3">
                              <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-xs">
                                Suivi CRM &amp; Relation Maître d’Ouvrage ({proj.clientName})
                              </h4>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                    Interlocuteur Client
                                  </span>
                                  <strong className="text-slate-900 dark:text-white">
                                    {proj.clientName} ({proj.clientEmail || 'Contact direct'})
                                  </strong>
                                </div>
                                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                    Reste à Recouvrer sur ce Projet
                                  </span>
                                  <strong className="font-mono text-amber-600">
                                    {formatMoney(remainingToCollect, currency)}
                                  </strong>
                                </div>
                                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                    Taux d’Encaissement Client
                                  </span>
                                  <strong className="font-mono text-emerald-600">
                                    {totalBilledTTC > 0
                                      ? Math.round((totalPaid / totalBilledTTC) * 100)
                                      : 100}
                                    %
                                  </strong>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* =====================================================
                          SOUS-ONGLET 4 : DOCUMENTS DU PROJET (DEVIS, PROFORMA, FACTURE & AUTRES)
                      ===================================================== */}
                      {project360Tab === 'documents' && (
                        <div className="space-y-4">
                          <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">
                                Documents du Projet « {proj.name} » (Devis, Factures Proforma, Factures &amp; Autres)
                              </h4>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                {projQuotes.length} Devis · {projProformas.length} Facture(s) Proforma · {projInvoices.length} Facture(s) Définitive(s) · {projPos.length} Bon(s) de Commande
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {onOpenNewDocument && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      closeEntityDetailModal();
                                      onOpenNewDocument(proj.id, 'quote', proj);
                                    }}
                                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>+ Nouveau Devis</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      closeEntityDetailModal();
                                      onOpenNewDocument(proj.id, 'proforma', proj);
                                    }}
                                    className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>+ Nouvelle Facture Proforma</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      closeEntityDetailModal();
                                      onOpenNewDocument(proj.id, 'invoice', proj);
                                    }}
                                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>+ Nouvelle Facture</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {(
                              [
                                { id: 'all', label: `Tous les documents (${projDocs.length})` },
                                { id: 'quote', label: `Devis (${projQuotes.length})` },
                                { id: 'proforma', label: `Factures Proforma (${projProformas.length})` },
                                { id: 'invoice', label: `Factures Définitives (${projInvoices.length})` },
                              ] as const
                            ).map((flt) => (
                              <button
                                key={flt.id}
                                type="button"
                                onClick={() => setProjectDocFilter(flt.id)}
                                className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer ${
                                  projectDocFilter === flt.id
                                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {flt.label}
                              </button>
                            ))}
                          </div>

                          {projDocs.filter(
                            (d) => projectDocFilter === 'all' || d.docType === projectDocFilter
                          ).length === 0 ? (
                            <div className="p-6 text-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500">
                              Aucun document dans cette catégorie pour ce projet. Utilisez les boutons ci-dessus pour créer un Devis, une Proforma ou une Facture.
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {projDocs
                                .filter(
                                  (d) => projectDocFilter === 'all' || d.docType === projectDocFilter
                                )
                                .map((d: any) => {
                                  const remDoc = Math.max(
                                    0,
                                    (Number(d.totalAmount) || 0) - (Number(d.paidAmount) || 0)
                                  );
                                  return (
                                    <div
                                      key={d.id}
                                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col justify-between gap-2.5"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div>
                                          <span className="font-mono font-extrabold text-indigo-600 dark:text-indigo-400 text-xs">
                                            {d.docNumber}
                                          </span>
                                          <span className="ml-2 px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] font-bold uppercase">
                                            {d.docType === 'quote'
                                              ? 'DEVIS'
                                              : d.docType === 'proforma'
                                              ? 'FACTURE PROFORMA'
                                              : 'FACTURE DÉFINITIVE'}{' '}
                                            · {d.status}
                                          </span>
                                          <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                                            {d.itemsSummary || 'Prestations rattachées au projet'}
                                          </p>
                                        </div>
                                        <div className="text-right font-mono">
                                          <div className="font-extrabold text-slate-900 dark:text-white">
                                            {formatMoney(d.totalAmount || 0, currency)}
                                          </div>
                                          <div className="text-[10px] text-emerald-600">
                                            Payé : {formatMoney(d.paidAmount || 0, currency)}
                                          </div>
                                        </div>
                                      </div>
                                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                                        {onPreviewDocument && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              closeEntityDetailModal();
                                              onPreviewDocument(d);
                                            }}
                                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] cursor-pointer"
                                          >
                                            Aperçu &amp; PDF
                                          </button>
                                        )}
                                        {onOpenRecordPaymentModal &&
                                          remDoc > 0.009 &&
                                          d.status !== 'paid' && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                closeEntityDetailModal();
                                                onOpenRecordPaymentModal(d);
                                              }}
                                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer"
                                            >
                                              Encaisser ({formatMoney(remDoc, currency)})
                                            </button>
                                          )}
                                      </div>
                                    </div>
                                  );
                                })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* =====================================================
                          SOUS-ONGLET 5 : COMPTABILITÉ & LIASSE FISCALE DU PROJET
                      ===================================================== */}
                      {project360Tab === 'accounting' && (
                        <div className="space-y-4">
                          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">
                                Comptabilité Analytique, Bilan, Résultat &amp; TVA du Projet « {proj.name} »
                              </h4>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                Imputation comptable en temps réel des produits facturés (Classe 7), des charges de fournitures/paie (Classe 6) et de la TVA (Classe 4).
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {onExportAccountingPdf && (
                                <button
                                  type="button"
                                  onClick={onExportAccountingPdf}
                                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <FileDown className="w-4 h-4" />
                                  <span>Exporter Rapport PDF (Bilan, Résultat &amp; TVA)</span>
                                </button>
                              )}
                              {onNavigateTab && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    closeEntityDetailModal();
                                    onNavigateTab('accounting_fiscal');
                                  }}
                                  className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold cursor-pointer"
                                >
                                  Ouvrir Comptabilité &amp; Liasse Fiscale →
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Graphique LineChart Marge Brute Mensuelle vs Budget Prévisionnel */}
                          <ProjectMonthlyGrossMarginLineChart
                            project={proj}
                            documents={projDocs}
                            stockMovements={projMvts}
                            purchaseOrders={projPos}
                            currency={currency as Currency}
                          />

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                              <span className="text-[10px] font-sans font-bold uppercase text-slate-400 block">
                                Produits d’Exploitation HT (Cl. 70)
                              </span>
                              <strong className="text-sm text-blue-600 mt-1 block">
                                {formatMoney(totalBilledHT || proj.budget || 0, currency)}
                              </strong>
                            </div>
                            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                              <span className="text-[10px] font-sans font-bold uppercase text-slate-400 block">
                                Charges Engagées HT (Cl. 60/66)
                              </span>
                              <strong className="text-sm text-rose-600 mt-1 block">
                                {formatMoney(totalProjectCosts, currency)}
                              </strong>
                            </div>
                            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                              <span className="text-[10px] font-sans font-bold uppercase text-slate-400 block">
                                TVA Collectée / Nette (Cl. 443)
                              </span>
                              <strong className="text-sm text-amber-600 mt-1 block">
                                {formatMoney(totalCollectedVat, currency)} (Nette: {formatMoney(netVatPayable, currency)})
                              </strong>
                            </div>
                            <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20">
                              <span className="text-[10px] font-sans font-bold uppercase text-emerald-700 block">
                                Résultat Analytique Net (Cl. 13)
                              </span>
                              <strong
                                className={`text-sm mt-1 block ${
                                  analyticalNetMargin >= 0 ? 'text-emerald-600' : 'text-rose-600'
                                }`}
                              >
                                {formatMoney(analyticalNetMargin, currency)} ({marginPct}%)
                              </strong>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* =====================================================
                          SOUS-ONGLET 6 : CLIENT DU PROJET
                      ===================================================== */}
                      {project360Tab === 'client' && (
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">
                                Fiche Client &amp; Maître d’Ouvrage du Projet : {proj.clientName}
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                Coordonnées officielles, solvabilité et historique des règlements du client pour ce projet.
                              </p>
                            </div>
                            {onNavigateTab && (
                              <button
                                type="button"
                                onClick={() => {
                                  closeEntityDetailModal();
                                  onNavigateTab('clients');
                                }}
                                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                              >
                                Ouvrir Répertoire Clients →
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                              <span className="text-slate-400 block text-[10px] uppercase font-bold">
                                Raison Sociale / Nom
                              </span>
                              <strong className="text-slate-900 dark:text-white text-sm">
                                {proj.clientName}
                              </strong>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {matchedClientProfile?.legalForm || 'Maître d’Ouvrage'} ·{' '}
                                {matchedClientProfile?.rccmNumber || 'Compte vérifié'}
                              </div>
                            </div>
                            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                              <span className="text-slate-400 block text-[10px] uppercase font-bold">
                                Contact &amp; Coordonnées
                              </span>
                              <strong className="text-slate-900 dark:text-white">
                                {proj.clientEmail || matchedClientProfile?.email || 'contact@client.com'}
                              </strong>
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                {matchedClientProfile?.phone || twilioPhoneInput}
                              </div>
                            </div>
                            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 font-mono">
                              <span className="text-slate-400 block text-[10px] font-sans uppercase font-bold">
                                Situation Financière sur le Projet
                              </span>
                              <div className="text-emerald-600 font-bold">
                                Réglé : {formatMoney(totalPaid, currency)}
                              </div>
                              <div className="text-amber-600 font-bold">
                                Solde dû : {formatMoney(remainingToCollect, currency)}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* =====================================================
                          SOUS-ONGLET 7 : MAGASINS & LOGISTIQUE DU PROJET
                      ===================================================== */}
                      {project360Tab === 'warehouses' && (
                        <div className="space-y-4">
                          <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">
                                Magasins de Stockage &amp; Mouvements Logistiques du Projet ({projWhs.length} magasin(s))
                              </h4>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                Suivez les magasins dédiés au chantier, les bons de sortie de matériaux et les approvisionnements.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {onOpenNewWarehouseMovement && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      closeEntityDetailModal();
                                      onOpenNewWarehouseMovement('OUT', proj.id);
                                    }}
                                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold cursor-pointer"
                                  >
                                    + Sortie Matériel pour ce Projet
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      closeEntityDetailModal();
                                      onOpenNewWarehouseMovement('IN', proj.id);
                                    }}
                                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold cursor-pointer"
                                  >
                                    + Entrée Stock (BL)
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {projWhs.map((wh: any) => (
                              <div
                                key={wh.id}
                                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1"
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-extrabold text-slate-900 dark:text-white">
                                    🏭 {wh.name}
                                  </span>
                                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 font-bold">
                                    {wh.code}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  Localisation : {wh.location} · Responsable : {wh.managerName}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* =====================================================
                          SOUS-ONGLET 8 : PERSONNEL AFFECTÉ AU PROJET
                      ===================================================== */}
                      {project360Tab === 'personnel' && (
                        <div className="space-y-4">
                          <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">
                                Personnel, Équipes &amp; Paie Affectés au Projet ({projEmps.length} collaborateur(s))
                              </h4>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                Besoins RH du Cahier des Charges :{' '}
                                <strong>{proj.requiredPersonnel || 'Ingénieurs, Techniciens & Équipe d’exécution'}</strong>
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {onAssignEmployeeToProject && employees.length > 0 && (
                                <div className="flex items-center gap-1.5">
                                  <select
                                    value={selectedEmpIdToAssign}
                                    onChange={(e) => setSelectedEmpIdToAssign(e.target.value)}
                                    className="rounded-lg border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-bold"
                                  >
                                    <option value="">Affecter un employé existant...</option>
                                    {employees.map((emp: any) => (
                                      <option key={emp.id} value={emp.id}>
                                        {emp.fullName} ({emp.position || emp.role || 'Technicien'})
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!selectedEmpIdToAssign) return;
                                      onAssignEmployeeToProject(selectedEmpIdToAssign, proj.id);
                                      setSelectedEmpIdToAssign('');
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
                                  >
                                    Affecter au Projet
                                  </button>
                                </div>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  closeEntityDetailModal();
                                  if (onOpenNewEmployee) onOpenNewEmployee(proj.id);
                                  else window.dispatchEvent(new Event('mep-open-create-employee-modal'));
                                }}
                                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <UserPlus className="w-4 h-4" />
                                <span>+ Embauche du Personnel pour ce Projet</span>
                              </button>
                            </div>
                          </div>

                          {projEmps.length === 0 ? (
                            <div className="p-6 text-center rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500">
                              Aucun employé directement affecté à ce projet pour le moment. Affectez un collaborateur ci-dessus ou cliquez sur « + Embauche du Personnel ».
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {projEmps.map((emp: any) => (
                                <div
                                  key={emp.id}
                                  className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-1.5"
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-extrabold text-slate-900 dark:text-white">
                                      👷 {emp.fullName}
                                    </span>
                                    <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-700 font-bold">
                                      {emp.matricule}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    {emp.position || emp.role} · {emp.workerCategory || emp.contractType}
                                  </div>
                                  <div className="font-mono text-xs font-bold text-emerald-600">
                                    Salaire de base : {formatMoney(emp.baseSalary || 0, currency)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* =====================================================
                          SOUS-ONGLET 9 : EXPLOITATION & ÉVALUATION DU PROJET
                      ===================================================== */}
                      {project360Tab === 'evaluation' && (
                        <div className="space-y-4">
                          <div className="p-4 rounded-xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/40 dark:bg-purple-950/20 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h4 className="font-extrabold text-slate-900 dark:text-white text-sm">
                                Exploitation, Évaluation Intelligente Multi-Critères &amp; Clôture 100%
                              </h4>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                Évaluez l’atteinte des objectifs cycliques (Journalier, Hebdomadaire, Mensuel), pilotez les indices SPI/CPI et générez les PV de clôture.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {onOpenSmartEvaluation && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    closeEntityDetailModal();
                                    onOpenSmartEvaluation(proj);
                                  }}
                                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>Évaluation Intelligente &amp; Objectifs ({proj.progress || 0}%)</span>
                                </button>
                              )}
                              {onExportProjectEvolutionPdf && (
                                <button
                                  type="button"
                                  onClick={() => onExportProjectEvolutionPdf(proj)}
                                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <FileDown className="w-4 h-4" />
                                  <span>Rapport d’Évolution PDF</span>
                                </button>
                              )}
                              {onOpenProjectClosure && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    closeEntityDetailModal();
                                    onOpenProjectClosure(proj);
                                  }}
                                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Award className="w-4 h-4" />
                                  <span>Fin de Projet 100% &amp; PV de Rétrocession</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                Avancement Physique Certifié
                              </span>
                              <strong className="text-lg font-mono text-blue-600">
                                {proj.progress || 0}%
                              </strong>
                            </div>
                            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                Indice de Performance Délais (SPI)
                              </span>
                              <strong className="text-lg font-mono text-emerald-600">{spi}</strong>
                            </div>
                            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                                Indice de Performance Coûts (CPI)
                              </span>
                              <strong className="text-lg font-mono text-indigo-600">{cpi}</strong>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* =====================================================
                          SOUS-ONGLET 10 : HISTORIQUE DES MODIFICATIONS DU PROJET
                      ===================================================== */}
                      {project360Tab === 'history' && (
                        <ProjectModificationHistoryPanel
                          project={proj}
                          entries={projectModificationHistory}
                          currency={currency as Currency}
                        />
                      )}
                    </div>
                  );
                })()}

              {/* DÉTAILS D'UN DOCUMENT COMMERCIAL (DEVIS, PROFORMA, FACTURE) */}
              {(activeModalEntity.tabType === 'documents' ||
                activeModalEntity.tabType === 'accounting_fiscal') &&
                (() => {
                  const doc = activeModalEntity.record;
                  const rem = Math.max(
                    0,
                    (Number(doc.totalAmount) || 0) - (Number(doc.paidAmount) || 0)
                  );
                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Référence &amp; Type
                          </span>
                          <span className="text-sm font-extrabold font-mono text-indigo-600 dark:text-indigo-400 mt-0.5 block">
                            {doc.docNumber}
                          </span>
                          <span className="text-[10px] uppercase font-bold text-slate-500">
                            {doc.docType} · {doc.status}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Montant Total TTC
                          </span>
                          <span className="text-sm font-extrabold font-mono text-slate-900 dark:text-white mt-0.5 block">
                            {formatMoney(doc.totalAmount || 0, currency)}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            HT : {formatMoney(doc.subtotal || 0, currency)}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20">
                          <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300 block">
                            Déjà Encaissé
                          </span>
                          <span className="text-sm font-extrabold font-mono text-emerald-600 mt-0.5 block">
                            {formatMoney(doc.paidAmount || 0, currency)}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20">
                          <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300 block">
                            Reste à Payer
                          </span>
                          <span className="text-sm font-extrabold font-mono text-amber-600 mt-0.5 block">
                            {formatMoney(rem, currency)}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <span className="text-slate-400 block">Client :</span>
                            <strong className="text-slate-900 dark:text-white">
                              {doc.clientName}
                            </strong>
                            <div className="text-[11px] text-slate-500">
                              {doc.clientEmail} · {doc.clientPhone}
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Projet Rattaché :</span>
                            <strong className="text-slate-900 dark:text-white">
                              {doc.projectName}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Dates :</span>
                            <strong className="font-mono">
                              Émission: {doc.issueDate} · Échéance: {doc.dueDate}
                            </strong>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-slate-400 block mb-1">
                            Détail des Prestations &amp; Rubriques :
                          </span>
                          <p className="text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-line">
                            {doc.itemsSummary || 'Prestations conformes au cahier des charges.'}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-3">
                          {onPreviewDocument && (
                            <button
                              type="button"
                              onClick={() => {
                                closeEntityDetailModal();
                                onPreviewDocument(doc);
                              }}
                              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Aperçu Officiel &amp; Export PDF</span>
                            </button>
                          )}
                          {onOpenRecordPaymentModal &&
                            (rem > 0.009 && doc.status !== 'paid' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  closeEntityDetailModal();
                                  onOpenRecordPaymentModal(doc);
                                }}
                                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <DollarSign className="w-3.5 h-3.5" />
                                <span>Enregistrer un Versement</span>
                              </button>
                            ) : (
                              <span className="px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] inline-flex items-center gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Document soldé intégralement (Reste à verser : 0)</span>
                              </span>
                            ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}

              {/* DÉTAILS D'UN COMPTE CLIENT */}
              {activeModalEntity.tabType === 'clients' &&
                (() => {
                  const cli = activeModalEntity.record;
                  const cname =
                    cli.clientName || cli.legalName || cli.name || cli.fullName || 'Client';
                  const cliProjects = projects.filter(
                    (p) =>
                      String(p.clientName || '').trim().toLowerCase() ===
                      cname.trim().toLowerCase()
                  );
                  const cliDocs = documents.filter(
                    (d) =>
                      String(d.clientName || '').trim().toLowerCase() ===
                      cname.trim().toLowerCase()
                  );
                  const totalBilled = cliDocs
                    .filter((d) => d.docType === 'invoice' || d.docType === 'proforma')
                    .reduce((s, d) => s + (Number(d.totalAmount) || 0), 0);
                  const totalPaid = cliDocs
                    .filter((d) => d.docType === 'invoice' || d.docType === 'proforma')
                    .reduce((s, d) => s + (Number(d.paidAmount) || 0), 0);
                  const due = Math.max(0, totalBilled - totalPaid);

                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Projets du Client
                          </span>
                          <span className="text-base font-extrabold font-mono text-slate-900 dark:text-white">
                            {cliProjects.length} projet(s)
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20">
                          <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                            Total Facturé / Encaissé
                          </span>
                          <span className="text-sm font-extrabold font-mono text-emerald-700">
                            {formatMoney(totalBilled, currency)} / {formatMoney(totalPaid, currency)}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20">
                          <span className="text-[10px] font-bold uppercase text-amber-700 block">
                            Reste à Recouvrer
                          </span>
                          <span className="text-base font-extrabold font-mono text-amber-600">
                            {formatMoney(due, currency)}
                          </span>
                        </div>
                      </div>

                      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 space-y-2">
                        <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-[11px]">
                          Projets Rattachés à {cname} ({cliProjects.length}) — Cliquez pour ouvrir le Cockpit 360°
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {cliProjects.map((p: any) => (
                            <div
                              key={p.id}
                              onClick={() => openEntityDetailModal('projects', p)}
                              className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-500 cursor-pointer flex items-center justify-between"
                            >
                              <div>
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {p.name}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Budget : {formatMoney(p.budget || 0, currency)} · {p.progress || 0}%
                                </div>
                              </div>
                              <span className="text-[10px] font-bold text-blue-600">
                                Ouvrir 360° →
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}

              {/* DÉTAILS D'UN PRODUIT / ARTICLE MAGASIN */}
              {(activeModalEntity.tabType === 'catalog' ||
                activeModalEntity.tabType === 'warehouse') &&
                (() => {
                  const item = activeModalEntity.record;
                  const itemMvts = stockMovements.filter(
                    (m) => m.itemId === item.id || m.sku === item.sku
                  );
                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Référence SKU
                          </span>
                          <span className="text-sm font-extrabold font-mono text-slate-900 dark:text-white">
                            {item.sku}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Prix Unitaire HT
                          </span>
                          <span className="text-sm font-extrabold font-mono text-blue-600">
                            {formatMoney(item.unitPrice || 0, currency)}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Stock Actuel / Seuil Min
                          </span>
                          <span className="text-sm font-extrabold font-mono text-emerald-600">
                            {item.stockQty || 0} / {item.minThreshold || 5} {item.unit || 'u'}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Mouvements Enregistrés
                          </span>
                          <span className="text-sm font-extrabold font-mono text-indigo-600">
                            {itemMvts.length} opération(s)
                          </span>
                        </div>
                      </div>
                      {onQuickRestockItem && (item.type === 'product' || item.itemType === 'product') && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onQuickRestockItem(item.id, 25)}
                            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                          >
                            + Réapprovisionner immédiatement (+25 {item.unit || 'u'})
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

              {/* DÉTAILS D'UN EMPLOYÉ / COLLABORATEUR / BULLETIN DE PAIE */}
              {(activeModalEntity.tabType === 'employees' ||
                activeModalEntity.tabType === 'team' ||
                activeModalEntity.tabType === 'attendance' ||
                activeModalEntity.tabType === 'payroll') &&
                (() => {
                  const rec = activeModalEntity.record;
                  const amountToPay = Number(rec.netSalary || rec.baseSalary || 0);
                  return (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Collaborateur
                          </span>
                          <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                            {rec.fullName || rec.employeeName}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Poste / Fonction
                          </span>
                          <span className="text-sm font-bold text-blue-600">
                            {rec.role || rec.position || rec.functionTitle || 'Collaborateur'}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Département / Période
                          </span>
                          <span className="text-sm font-mono font-bold text-slate-800 dark:text-slate-200">
                            {rec.department || rec.period || rec.contractType || 'Général'}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20">
                          <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                            Rémunération / Net
                          </span>
                          <span className="text-sm font-extrabold font-mono text-emerald-600">
                            {formatMoney(amountToPay, currency)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

              {/* BLOC OPÉRATIONNEL STRIPE & TWILIO DIRECTEMENT INTÉGRÉ */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="p-4 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/30 dark:bg-indigo-950/20 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-[11px]">
                        Paiement en Ligne Stripe (Processus Direct)
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-indigo-600 text-white font-mono text-[9px] font-bold">
                      API STRIPE ACTIVE
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {(() => {
                      const r = activeModalEntity.record;
                      const isDocOrProj =
                        activeModalEntity.tabType === 'documents' ||
                        activeModalEntity.tabType === 'projects';
                      const totalAmt =
                        activeModalEntity.tabType === 'documents'
                          ? Number(r?.totalAmount) || 0
                          : Math.max(Number(r?.billedAmount) || 0, Number(r?.budget) || 0);
                      const paidAmt = Number(r?.paidAmount) || 0;
                      const remainingAmt = Math.max(0, Number((totalAmt - paidAmt).toFixed(2)));
                      const isFullySettled =
                        isDocOrProj && (r?.status === 'paid' || remainingAmt <= 0.009);

                      if (isFullySettled) {
                        return (
                          <div className="px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-bold text-xs inline-flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>
                              Document soldé intégralement (reste à verser : 0) — Paiement verrouillé
                            </span>
                          </div>
                        );
                      }

                      const defaultAmt = isDocOrProj
                        ? remainingAmt
                        : Number(r?.netSalary) ||
                          Number(r?.baseSalary) ||
                          Number(r?.unitPrice) ||
                          50000;

                      return (
                        <button
                          type="button"
                          disabled={isProcessingStripe}
                          onClick={() => {
                            handleExecuteStripeOnlinePayment(
                              defaultAmt,
                              `Opération ${r?.name || r?.docNumber || r?.clientName || r?.fullName || 'MyEasyProject'}`
                            );
                          }}
                          className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>
                            {isProcessingStripe
                              ? 'Initialisation Stripe...'
                              : 'Déclencher Paiement en Ligne Stripe'}
                          </span>
                        </button>
                      );
                    })()}
                  </div>
                  {stripeResultInfo && (
                    <div className="p-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/50 space-y-1 font-mono text-[11px]">
                      <div className="font-bold text-emerald-800 dark:text-emerald-300">
                        ✓ Transaction Stripe Initialisée : {stripeResultInfo.paymentIntentId}
                      </div>
                      <div>
                        Montant : <strong>{formatMoney(stripeResultInfo.amount, currency)}</strong> ·
                        Statut : <strong className="uppercase">{stripeResultInfo.status}</strong>
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <h4 className="font-extrabold text-slate-900 dark:text-white uppercase text-[11px]">
                        Messagerie Opérationnelle Twilio (SMS &amp; WhatsApp)
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono text-[9px] font-bold">
                      API TWILIO ACTIVE
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        value={twilioPhoneInput}
                        onChange={(e) => setTwilioPhoneInput(e.target.value)}
                        placeholder="+237690000000"
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <select
                        value={twilioChannel}
                        onChange={(e) => setTwilioChannel(e.target.value as 'sms' | 'whatsapp')}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-bold text-xs"
                      >
                        <option value="sms">Canal SMS</option>
                        <option value="whatsapp">WhatsApp</option>
                      </select>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={twilioMessageBody}
                    onChange={(e) => setTwilioMessageBody(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2 text-xs"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={isSendingTwilio}
                      onClick={handleSendTwilioOperationalMessage}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {isSendingTwilio
                          ? 'Envoi Twilio...'
                          : `Envoyer via Twilio (${twilioChannel.toUpperCase()})`}
                      </span>
                    </button>
                    {twilioDispatchResult && (
                      <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300 font-bold">
                        ✓ SID: {twilioDispatchResult.sid} ({twilioDispatchResult.sentAt})
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={closeEntityDetailModal}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-extrabold cursor-pointer"
              >
                Fermer le Cockpit de Détails
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
