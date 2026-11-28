import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FileDown,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';

export interface ConfidentialityClauseArticle {
  number: string;
  title: string;
  summary: string;
  body: string;
}

export function buildConfidentialityArticles(
  companyName: string,
  contactEmail?: string,
  countryName?: string
): ConfidentialityClauseArticle[] {
  const entity = companyName || 'Votre Entreprise';
  const contact = contactEmail || 'dpo@entreprise.local';
  const territory = countryName || 'zone de juridiction applicable';

  return [
    {
      number: 'Article 1',
      title: 'Objet et Périmètre des Informations Confidentielles',
      summary: 'Couverture de toutes les données commerciales, financières, techniques et RH.',
      body: `Sont réputées strictement confidentielles toutes les informations, pièces comptables, devis, factures, cahiers des charges, plans d'exécution, coûts de revient, marges, mouvements de stocks, dossiers clients/fournisseurs, bulletins de paie, registres d'émargement et journaux d'audit traités au sein de l'espace de gestion de ${entity}, quel qu'en soit le support (numérique, export CSV/Excel ou document PDF).`,
    },
    {
      number: 'Article 2',
      title: 'Obligation de Secret Professionnel et Non-Divulgation (NDA)',
      summary: 'Usage exclusivement professionnel et interdiction de communication à des tiers.',
      body: `Chaque utilisateur habilité, collaborateur, sous-traitant ou partenaire disposant d'un accès aux espaces de ${entity} s'engage à préserver la confidentialité absolue des informations consultées, à ne jamais les divulguer, céder, reproduire ou exploiter à des fins étrangères à sa mission, et à limiter leur diffusion interne aux seules personnes dûment autorisées selon le principe du besoin d'en connaître.`,
    },
    {
      number: 'Article 3',
      title: 'Sécurité Technique, Chiffrement E2EE et Isolement Multi-Tenant',
      summary: 'Chiffrement AES-256-GCM, 2FA, RBAC et cloisonnement strict des données.',
      body: `${entity} met en œuvre des mesures de protection proportionnées à la sensibilité des données : cloisonnement logique strict entre entreprises (isolation multi-tenant), contrôle d'accès basé sur les rôles (RBAC), authentification renforcée (2FA), verrouillage automatique de session et chiffrement de bout en bout (AES-256-GCM) pour les notes confidentielles et pièces sensibles.`,
    },
    {
      number: 'Article 4',
      title: 'Protection des Données Personnelles, Paie et Émargement',
      summary: 'Conformité réglementaire pour les données collaborateurs et clients.',
      body: `Les données à caractère personnel des salariés, candidats, contacts clients et fournisseurs (identité, coordonnées, éléments de rémunération, relevés de présence QR/biométriques) sont collectées pour des finalités légitimes de gestion administrative, contractuelle et comptable conformément aux réglementations applicables (${territory} et standards RGPD/OHADA). Toute personne concernée dispose d'un droit d'accès, de rectification, d'opposition et d'effacement exerçable auprès de ${contact}.`,
    },
    {
      number: 'Article 5',
      title: 'Traçabilité des Audits, Conservation et Restitution',
      summary: 'Scellement SHA-256 des journaux et destruction sécurisée en fin de contrat.',
      body: `Les opérations critiques (validations financières, exports comptables, accès sécurité) font l'objet d'une journalisation horodatée et scellée cryptographiquement (SHA-256) à des fins de preuve et de contrôle interne. Les archives comptables et sociales sont conservées pendant les durées légales en vigueur, puis archivées de manière sécurisée, restituées ou détruites de façon irréversible au terme de l'obligation légale ou du contrat.`,
    },
    {
      number: 'Article 6',
      title: 'Clause Applicable aux Documents Commerciaux & Exports PDF',
      summary: 'Mention opposable sur les devis, factures, rapports exécutifs et audits.',
      body: `Tout document commercial, rapport financier ou journal d'audit généré par ${entity} est strictement destiné à son destinataire nommément désigné. Toute transmission, copie, publication ou utilisation non autorisée par un tiers est formellement interdite et susceptible d'engager la responsabilité civile et pénale de son auteur. L'obligation de confidentialité survit cinq (5) ans après la fin de la relation commerciale ou contractuelle.`,
    },
  ];
}

export function getStandardDocumentConfidentialityClause(companyName: string): string {
  const entity = companyName || 'Notre Entreprise';
  return `CLAUSE DE CONFIDENTIALITÉ : Le présent document et l'ensemble de ses annexes contiennent des informations strictement confidentielles appartenant à ${entity}. Toute reproduction, divulgation ou transmission à des tiers sans autorisation écrite préalable est formellement interdite.`;
}

export interface ConfidentialityClausesSectionProps {
  companyName: string;
  contactEmail?: string;
  countryName?: string;
  onExportPdf?: () => void;
  onTriggerToast?: (msg: string) => void;
}

export const ConfidentialityClausesSection: React.FC<ConfidentialityClausesSectionProps> = ({
  companyName,
  contactEmail,
  countryName,
  onExportPdf,
  onTriggerToast,
}) => {
  const [copiedClause, setCopiedClause] = useState(false);
  const articles = buildConfidentialityArticles(companyName, contactEmail, countryName);
  const standardClause = getStandardDocumentConfidentialityClause(companyName);

  const handleCopyStandardClause = async () => {
    try {
      await navigator.clipboard.writeText(standardClause);
      setCopiedClause(true);
      onTriggerToast?.('Clause standard de confidentialité copiée dans le presse-papiers.');
      setTimeout(() => setCopiedClause(false), 2200);
    } catch {
      onTriggerToast?.('Impossible de copier automatiquement — sélectionnez le texte manuellement.');
    }
  };

  return (
    <section
      data-testid="confidentiality-clauses-section"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Clauses de Confidentialité &amp; Charte de Protection des Données (NDA)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cadre contractuel et réglementaire applicable à {companyName || 'l’entreprise'}, aux documents financiers, aux données RH et aux exports d&apos;audit.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyStandardClause}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedClause ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedClause ? 'Clause copiée' : 'Copier mention PDF'}</span>
          </button>

          {onExportPdf && (
            <button
              type="button"
              data-testid="export-confidentiality-clauses-pdf-btn"
              onClick={onExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5 shrink-0" />
              <span>Télécharger Clauses (PDF)</span>
            </button>
          )}
        </div>
      </div>

      {/* Articles structurés */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {articles.map((art) => (
          <article
            key={art.number}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-1.5"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <Lock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>
                {art.number} — {art.title}
              </span>
            </div>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {art.summary}
            </p>
            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 pt-1">
              {art.body}
            </p>
          </article>
        ))}
      </div>

      {/* Mention standard prête à l'emploi */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 text-xs">
        <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
          Mention standard apposée sur les documents &amp; extractions confidentielles :
        </div>
        <p className="text-slate-600 dark:text-slate-400 italic leading-relaxed">
          « {standardClause} »
        </p>
      </div>
    </section>
  );
};

export interface ConfidentialityClausesModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyName: string;
  contactEmail?: string;
  countryName?: string;
  onExportPdf?: () => void;
  onTriggerToast?: (msg: string) => void;
}

export const ConfidentialityClausesModal: React.FC<ConfidentialityClausesModalProps> = ({
  isOpen,
  onClose,
  companyName,
  contactEmail,
  countryName,
  onExportPdf,
  onTriggerToast,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      data-testid="confidentiality-clauses-modal"
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Clauses de confidentialité"
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Clauses de Confidentialité &amp; Engagement de Non-Divulgation</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer les clauses de confidentialité"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5">
          <ConfidentialityClausesSection
            companyName={companyName}
            contactEmail={contactEmail}
            countryName={countryName}
            onExportPdf={onExportPdf}
            onTriggerToast={onTriggerToast}
          />
        </div>
      </div>
    </div>
  );
};
