import React, { useEffect, useState } from 'react';
import {
  Copy,
  Layers,
  Lock,
  Package,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trash2,
} from 'lucide-react';
import {
  SaaSExtraOptionsPricingConfig,
  SubscriptionAddonCategory,
  SubscriptionAddonOption,
  SubscriptionPlanOption,
  getSaaSExtraOptionsPricing,
  getSaaSSubscriptionAddons,
  getSaaSSubscriptionPlans,
  resetSaaSExtraOptionsPricingToDefault,
  resetSaaSSubscriptionAddonsToDefault,
  resetSaaSSubscriptionPlansToDefault,
  saveSaaSExtraOptionsPricing,
  saveSaaSSubscriptionAddonsToStorage,
  saveSaaSSubscriptionPlansToStorage,
} from './ProfitabilityAndTrialSuite';

export interface AdGenSysSubscriptionCatalogEditorProps {
  isAdGenSys: boolean;
  operatorName?: string;
  onCatalogUpdated?: () => void;
  onRecordAuditTrace?: (action: string, target: string, details: string) => void;
  onTriggerToast: (msg: string) => void;
}

const ADDON_CATEGORY_LABELS: Record<SubscriptionAddonCategory, string> = {
  communication: 'Communication & Relances',
  security: 'Sécurité & Conformité',
  storage: 'Stockage Cloud',
  finance: 'Finance & Consolidation',
  api: 'API & Intégrations',
  support: 'Support & SLA',
};

export const AdGenSysSubscriptionCatalogEditor: React.FC<
  AdGenSysSubscriptionCatalogEditorProps
> = ({
  isAdGenSys,
  operatorName = 'AdGenSys',
  onCatalogUpdated,
  onRecordAuditTrace,
  onTriggerToast,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'plans' | 'addons' | 'extra_pricing'>('plans');
  const [plans, setPlans] = useState<SubscriptionPlanOption[]>(() =>
    getSaaSSubscriptionPlans()
  );
  const [addons, setAddons] = useState<SubscriptionAddonOption[]>(() =>
    getSaaSSubscriptionAddons()
  );
  const [extraOptionsPricing, setExtraOptionsPricing] = useState<SaaSExtraOptionsPricingConfig>(
    () => getSaaSExtraOptionsPricing()
  );
  const [newFeatureByPlan, setNewFeatureByPlan] = useState<Record<string, string>>({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Formulaire nouvelle formule
  const [newPlanName, setNewPlanName] = useState('');
  const [newPlanTarget, setNewPlanTarget] = useState('PME & Entreprises en croissance');
  const [newPlanMonthlyFcfa, setNewPlanMonthlyFcfa] = useState('95000');
  const [newPlanMonthlyEur, setNewPlanMonthlyEur] = useState('145');
  const [newPlanMaxUsers, setNewPlanMaxUsers] = useState('30 utilisateurs');
  const [newPlanMaxProjects, setNewPlanMaxProjects] = useState('Projets illimités');

  // Formulaire nouvelle option
  const [newAddonCode, setNewAddonCode] = useState('');
  const [newAddonName, setNewAddonName] = useState('');
  const [newAddonCategory, setNewAddonCategory] =
    useState<SubscriptionAddonCategory>('api');
  const [newAddonMonthlyFcfa, setNewAddonMonthlyFcfa] = useState('15000');
  const [newAddonMonthlyEur, setNewAddonMonthlyEur] = useState('25');
  const [newAddonBillingUnit, setNewAddonBillingUnit] = useState('/ mois');
  const [newAddonDescription, setNewAddonDescription] = useState('');

  useEffect(() => {
    const syncListener = () => {
      setPlans(getSaaSSubscriptionPlans());
      setAddons(getSaaSSubscriptionAddons());
      setExtraOptionsPricing(getSaaSExtraOptionsPricing());
    };
    window.addEventListener('mep-subscription-plans-updated', syncListener);
    window.addEventListener('mep-extra-options-pricing-updated', syncListener);
    fetch('/api/saas/subscriptions/extra-options-pricing')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.pricing) {
          const synced = saveSaaSExtraOptionsPricing(data.pricing);
          setExtraOptionsPricing(synced);
        }
      })
      .catch(() => {});
    return () => {
      window.removeEventListener('mep-subscription-plans-updated', syncListener);
      window.removeEventListener('mep-extra-options-pricing-updated', syncListener);
    };
  }, []);

  const updatePlan = (planId: string, patch: Partial<SubscriptionPlanOption>) => {
    if (!isAdGenSys) return;
    setPlans((prev) =>
      prev.map((p) => (p.id === planId ? { ...p, ...patch } : p))
    );
    setHasUnsavedChanges(true);
  };

  const updatePlanFeature = (planId: string, idx: number, text: string) => {
    if (!isAdGenSys) return;
    setPlans((prev) =>
      prev.map((p) => {
        if (p.id !== planId) return p;
        const next = [...p.features];
        next[idx] = text;
        return { ...p, features: next };
      })
    );
    setHasUnsavedChanges(true);
  };

  const removePlanFeature = (planId: string, idx: number) => {
    if (!isAdGenSys) return;
    setPlans((prev) =>
      prev.map((p) =>
        p.id === planId
          ? { ...p, features: p.features.filter((_, i) => i !== idx) }
          : p
      )
    );
    setHasUnsavedChanges(true);
  };

  const addPlanFeature = (planId: string) => {
    if (!isAdGenSys) return;
    const text = (newFeatureByPlan[planId] || '').trim();
    if (!text) return;
    setPlans((prev) =>
      prev.map((p) =>
        p.id === planId ? { ...p, features: [...p.features, text] } : p
      )
    );
    setNewFeatureByPlan((prev) => ({ ...prev, [planId]: '' }));
    setHasUnsavedChanges(true);
  };

  const duplicatePlan = (plan: SubscriptionPlanOption) => {
    if (!isAdGenSys) return;
    const copy: SubscriptionPlanOption = {
      ...plan,
      id: `plan_${Date.now().toString(36)}`,
      name: `${plan.name} (Copie)`,
      highlighted: false,
      features: [...plan.features],
    };
    setPlans((prev) => [...prev, copy]);
    setHasUnsavedChanges(true);
    onTriggerToast(`Formule « ${copy.name} » dupliquée (cliquez sur Enregistrer pour publier).`);
  };

  const deletePlan = (planId: string) => {
    if (!isAdGenSys) return;
    if (plans.length <= 1) {
      onTriggerToast("Au moins une formule d'abonnement doit rester dans le catalogue.");
      return;
    }
    const target = plans.find((p) => p.id === planId);
    setPlans((prev) => prev.filter((p) => p.id !== planId));
    setAddons((prev) =>
      prev.map((a) => ({
        ...a,
        includedInPlanIds: a.includedInPlanIds.filter((id) => id !== planId),
      }))
    );
    setHasUnsavedChanges(true);
    onTriggerToast(`Formule « ${target?.name || planId} » retirée du brouillon.`);
  };

  const handleCreatePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdGenSys) return;
    if (!newPlanName.trim()) {
      onTriggerToast("Saisissez le nom de la nouvelle formule d'abonnement.");
      return;
    }
    const monthlyFcfa = Math.max(0, Number(newPlanMonthlyFcfa) || 0);
    const monthlyEur = Math.max(0, Number(newPlanMonthlyEur) || 0);
    const created: SubscriptionPlanOption = {
      id: `plan_${Date.now().toString(36)}`,
      name: newPlanName.trim(),
      badge: 'Nouvelle formule',
      targetEntity: newPlanTarget.trim() || 'Entreprises & PME',
      monthlyPriceFCFA: monthlyFcfa,
      annualPriceFCFA: Math.round(monthlyFcfa * 10),
      monthlyPriceEUR: monthlyEur,
      quarterlyDiscountPct: 10,
      annualDiscountPct: 17,
      trialDays: 14,
      storageQuotaGB: 200,
      highlighted: false,
      active: true,
      maxProjects: newPlanMaxProjects.trim() || 'Projets illimités',
      maxUsers: newPlanMaxUsers.trim() || '25 utilisateurs',
      features: [
        'Accès complet aux modules Projets, Devis, Factures & Stock',
        'Exports PDF, Excel, FEC & JSON standardisé',
      ],
      accentColor: 'from-blue-600 to-indigo-700',
    };
    setPlans((prev) => [...prev, created]);
    setNewPlanName('');
    setHasUnsavedChanges(true);
    onTriggerToast(`Formule « ${created.name} » ajoutée au brouillon.`);
  };

  const updateAddon = (addonId: string, patch: Partial<SubscriptionAddonOption>) => {
    if (!isAdGenSys) return;
    setAddons((prev) =>
      prev.map((a) => (a.id === addonId ? { ...a, ...patch } : a))
    );
    setHasUnsavedChanges(true);
  };

  const toggleAddonIncludedInPlan = (addonId: string, planId: string) => {
    if (!isAdGenSys) return;
    setAddons((prev) =>
      prev.map((a) => {
        if (a.id !== addonId) return a;
        const exists = a.includedInPlanIds.includes(planId);
        return {
          ...a,
          includedInPlanIds: exists
            ? a.includedInPlanIds.filter((id) => id !== planId)
            : [...a.includedInPlanIds, planId],
        };
      })
    );
    setHasUnsavedChanges(true);
  };

  const deleteAddon = (addonId: string) => {
    if (!isAdGenSys) return;
    const target = addons.find((a) => a.id === addonId);
    setAddons((prev) => prev.filter((a) => a.id !== addonId));
    setHasUnsavedChanges(true);
    onTriggerToast(`Option « ${target?.name || addonId} » retirée du brouillon.`);
  };

  const handleCreateAddon = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdGenSys) return;
    if (!newAddonName.trim()) {
      onTriggerToast("Saisissez l'intitulé de la nouvelle option.");
      return;
    }
    const monthlyFcfa = Math.max(0, Number(newAddonMonthlyFcfa) || 0);
    const monthlyEur = Math.max(0, Number(newAddonMonthlyEur) || 0);
    const created: SubscriptionAddonOption = {
      id: `addon_${Date.now().toString(36)}`,
      code:
        newAddonCode.trim().toUpperCase().slice(0, 12) ||
        `OPT-${addons.length + 1}`,
      name: newAddonName.trim(),
      category: newAddonCategory,
      description:
        newAddonDescription.trim() ||
        'Option additionnelle activable à la carte sur les abonnements SaaS.',
      monthlyPriceFCFA: monthlyFcfa,
      monthlyPriceEUR: monthlyEur,
      annualPriceFCFA: Math.round(monthlyFcfa * 10),
      billingUnit: newAddonBillingUnit.trim() || '/ mois',
      includedInPlanIds: [],
      active: true,
    };
    setAddons((prev) => [...prev, created]);
    setNewAddonCode('');
    setNewAddonName('');
    setNewAddonDescription('');
    setHasUnsavedChanges(true);
    onTriggerToast(`Option « ${created.name} » ajoutée au brouillon.`);
  };

  const updateExtraOptionAmount = (
    group: keyof SaaSExtraOptionsPricingConfig,
    index: number,
    monthlySupplementFCFA: number
  ) => {
    if (!isAdGenSys) return;
    const clamped = Math.max(0, Math.round(Number(monthlySupplementFCFA) || 0));
    setExtraOptionsPricing((prev) => ({
      ...prev,
      [group]: (prev[group] as any[]).map((item, idx) =>
        idx === index ? { ...item, monthlySupplementFCFA: clamped } : item
      ),
    }));
    setHasUnsavedChanges(true);
  };

  const handleSaveCatalog = async () => {
    if (!isAdGenSys) {
      onTriggerToast(
        "Accès refusé : seul l'AdGenSys peut modifier les formules d'abonnement et les montants des options."
      );
      return;
    }
    const savedPlans = saveSaaSSubscriptionPlansToStorage(plans);
    const savedAddons = saveSaaSSubscriptionAddonsToStorage(addons);
    const savedExtra = saveSaaSExtraOptionsPricing(extraOptionsPricing);
    setPlans(savedPlans);
    setAddons(savedAddons);
    setExtraOptionsPricing(savedExtra);
    setHasUnsavedChanges(false);

    try {
      await fetch('/api/saas/subscriptions/extra-options-pricing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Operator-Role': 'adgensys',
        },
        body: JSON.stringify({
          operatorRole: 'adgensys',
          updatedBy: operatorName,
          ...savedExtra,
        }),
      });
    } catch {
      // ignore offline
    }

    onCatalogUpdated?.();
    onRecordAuditTrace?.(
      'MISE_A_JOUR_CATALOGUE_ABONNEMENTS_ADGENSYS',
      `${savedPlans.length} formules · ${savedAddons.length} options · Tarifs supplémentaires`,
      `L'AdGenSys (${operatorName}) a publié ${savedPlans.length} formule(s), ${savedAddons.length} option(s) et les montants des options supplémentaires (Stockage, Utilisateurs, Multi-Sites, Modules) sur le serveur SaaS.`
    );
    onTriggerToast(
      `Catalogue SaaS et montants des options supplémentaires publiés par l'AdGenSys (${savedPlans.length} formules, ${savedAddons.length} options).`
    );
  };

  const handleResetAll = async () => {
    if (!isAdGenSys) return;
    const defPlans = resetSaaSSubscriptionPlansToDefault();
    const defAddons = resetSaaSSubscriptionAddonsToDefault();
    const defExtra = resetSaaSExtraOptionsPricingToDefault();
    setPlans(defPlans);
    setAddons(defAddons);
    setExtraOptionsPricing(defExtra);
    setHasUnsavedChanges(false);

    try {
      await fetch('/api/saas/subscriptions/extra-options-pricing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Operator-Role': 'adgensys',
        },
        body: JSON.stringify({
          operatorRole: 'adgensys',
          updatedBy: operatorName,
          ...defExtra,
        }),
      });
    } catch {
      // ignore offline
    }

    onCatalogUpdated?.();
    onRecordAuditTrace?.(
      'REINITIALISATION_CATALOGUE_ABONNEMENTS_ADGENSYS',
      'Catalogue par défaut',
      `L'AdGenSys (${operatorName}) a restauré les formules d'abonnement et tous les montants d'options par défaut.`
    );
    onTriggerToast(
      "Formules d'abonnement et montants des options supplémentaires restaurés aux valeurs par défaut."
    );
  };

  return (
    <section
      data-testid="adgensys-subscription-catalog-editor"
      aria-label="Éditeur AdGenSys des formules d'abonnement et options"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* En-tête */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Gouvernance exclusive AdGenSys</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {plans.length} formule(s) · {addons.length} option(s)
            </span>
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            Gestion des formules d&apos;abonnement et des options SaaS
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Modifiez les tarifs (FCFA &amp; EUR), remises, quotas, durées d&apos;essai, fonctionnalités incluses et modules optionnels diffusés en temps réel sur les portails de souscription.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveSubTab('plans')}
              className={`px-3 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeSubTab === 'plans'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Formules ({plans.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('addons')}
              className={`px-3 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeSubTab === 'addons'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Options ({addons.length})</span>
            </button>
            <button
              type="button"
              data-testid="adgensys-extra-options-pricing-tab"
              onClick={() => setActiveSubTab('extra_pricing')}
              className={`px-3 py-1.5 rounded-md font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                activeSubTab === 'extra_pricing'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Tarifs Options Suppl.</span>
            </button>
          </div>

          {isAdGenSys && (
            <>
              <button
                type="button"
                onClick={handleResetAll}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Par défaut</span>
              </button>
              <button
                type="button"
                data-testid="adgensys-save-catalog-btn"
                onClick={handleSaveCatalog}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  hasUnsavedChanges
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-blue-600 hover:bg-blue-500 text-white'
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {hasUnsavedChanges
                    ? 'Publier les modifications'
                    : 'Catalogue synchronisé'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {!isAdGenSys && (
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-amber-50/60 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Mode lecture seule : seul le compte <strong>AdGenSys</strong> est habilité à modifier les données des formules d&apos;abonnement et des options.
          </span>
        </div>
      )}

      {/* ONGLET 1 : ÉDITION DES FORMULES D'ABONNEMENT */}
      {activeSubTab === 'plans' && (
        <div className="p-5 space-y-5">
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {plans.map((plan) => (
              <div
                key={plan.id}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-4 text-xs ${
                  plan.highlighted
                    ? 'border-blue-500 dark:border-blue-500 bg-blue-50/20 dark:bg-blue-950/15'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40'
                } ${plan.active === false ? 'opacity-60' : ''}`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {plan.id}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!isAdGenSys}
                        onClick={() =>
                          updatePlan(plan.id, { highlighted: !plan.highlighted })
                        }
                        title="Mettre en avant cette formule"
                        className={`p-1 rounded cursor-pointer ${
                          plan.highlighted
                            ? 'text-amber-500'
                            : 'text-slate-400 hover:text-amber-500'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            plan.highlighted ? 'fill-amber-500' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        disabled={!isAdGenSys}
                        onClick={() => duplicatePlan(plan)}
                        title="Dupliquer cette formule"
                        className="p-1 rounded text-slate-400 hover:text-blue-600 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {plans.length > 1 && (
                        <button
                          type="button"
                          disabled={!isAdGenSys}
                          onClick={() => deletePlan(plan.id)}
                          title="Supprimer cette formule"
                          className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      Nom de la formule
                    </label>
                    <input
                      type="text"
                      value={plan.name}
                      disabled={!isAdGenSys}
                      onChange={(e) => updatePlan(plan.id, { name: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-bold text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Sous-titre / Étiquette
                      </label>
                      <input
                        type="text"
                        value={plan.badge}
                        disabled={!isAdGenSys}
                        onChange={(e) => updatePlan(plan.id, { badge: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-slate-800 dark:text-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Public cible
                      </label>
                      <input
                        type="text"
                        value={plan.targetEntity}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, { targetEntity: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-slate-800 dark:text-slate-200"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Mensuel (FCFA)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={plan.monthlyPriceFCFA}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, {
                            monthlyPriceFCFA: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono tabular-nums font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Annuel (FCFA)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={plan.annualPriceFCFA}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, {
                            annualPriceFCFA: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono tabular-nums font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Mensuel (EUR)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={plan.monthlyPriceEUR ?? 0}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, {
                            monthlyPriceEUR: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono tabular-nums font-bold text-blue-700 dark:text-blue-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Remise Trim. (%)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="80"
                        value={plan.quarterlyDiscountPct ?? 10}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, {
                            quarterlyDiscountPct: Math.min(
                              80,
                              Math.max(0, Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono tabular-nums text-right"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Remise Ann. (%)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="80"
                        value={plan.annualDiscountPct ?? 17}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, {
                            annualDiscountPct: Math.min(
                              80,
                              Math.max(0, Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono tabular-nums text-right"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Essai (jours)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="365"
                        value={plan.trialDays ?? 14}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, {
                            trialDays: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono tabular-nums text-right"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Quota Projets
                      </label>
                      <input
                        type="text"
                        value={plan.maxProjects}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, { maxProjects: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Quota Utilis.
                      </label>
                      <input
                        type="text"
                        value={plan.maxUsers}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, { maxUsers: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Stockage (Go)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={plan.storageQuotaGB ?? 100}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updatePlan(plan.id, {
                            storageQuotaGB: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 font-mono tabular-nums text-right"
                      />
                    </div>
                  </div>

                  {/* Fonctionnalités incluses */}
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        Fonctionnalités incluses ({plan.features.length})
                      </span>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={plan.active !== false}
                          disabled={!isAdGenSys}
                          onChange={(e) =>
                            updatePlan(plan.id, { active: e.target.checked })
                          }
                          className="rounded text-blue-600"
                        />
                        <span>Visible</span>
                      </label>
                    </div>
                    {plan.features.map((feat, fIdx) => (
                      <div key={fIdx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={feat}
                          disabled={!isAdGenSys}
                          onChange={(e) =>
                            updatePlanFeature(plan.id, fIdx, e.target.value)
                          }
                          className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-800 dark:text-slate-200"
                        />
                        {isAdGenSys && (
                          <button
                            type="button"
                            onClick={() => removePlanFeature(plan.id, fIdx)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Supprimer cette ligne"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                    {isAdGenSys && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="text"
                          value={newFeatureByPlan[plan.id] || ''}
                          onChange={(e) =>
                            setNewFeatureByPlan((prev) => ({
                              ...prev,
                              [plan.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              addPlanFeature(plan.id);
                            }
                          }}
                          placeholder="Ajouter une fonctionnalité..."
                          className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => addPlanFeature(plan.id)}
                          className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Ajout d'une nouvelle formule */}
          {isAdGenSys && (
            <form
              onSubmit={handleCreatePlan}
              className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Nouvelle formule
                </label>
                <input
                  type="text"
                  value={newPlanName}
                  onChange={(e) => setNewPlanName(e.target.value)}
                  placeholder="Ex: Scale-Up International"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Public cible
                </label>
                <input
                  type="text"
                  value={newPlanTarget}
                  onChange={(e) => setNewPlanTarget(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Mensuel (FCFA)
                </label>
                <input
                  type="number"
                  min="0"
                  value={newPlanMonthlyFcfa}
                  onChange={(e) => setNewPlanMonthlyFcfa(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Mensuel (EUR)
                </label>
                <input
                  type="number"
                  min="0"
                  value={newPlanMonthlyEur}
                  onChange={(e) => setNewPlanMonthlyEur(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter formule</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ONGLET 2 : ÉDITION DES OPTIONS & MODULES ADDITIONNELS */}
      {activeSubTab === 'addons' && (
        <div className="p-5 space-y-5">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-2">Code</th>
                  <th className="py-2 px-2">Option &amp; Description</th>
                  <th className="py-2 px-2">Catégorie</th>
                  <th className="py-2 px-2 text-right">Mensuel FCFA</th>
                  <th className="py-2 px-2 text-right">Mensuel EUR</th>
                  <th className="py-2 px-2">Unité</th>
                  <th className="py-2 px-2">Incluse dans</th>
                  <th className="py-2 px-2 text-center">Active</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {addons.map((addon) => (
                  <tr
                    key={addon.id}
                    className={`align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30 ${
                      !addon.active ? 'opacity-55' : ''
                    }`}
                  >
                    <td className="py-2.5 pr-2">
                      <input
                        type="text"
                        value={addon.code}
                        maxLength={12}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updateAddon(addon.id, {
                            code: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-20 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono font-bold text-slate-900 dark:text-white"
                      />
                    </td>
                    <td className="py-2.5 px-2 min-w-[240px] space-y-1">
                      <input
                        type="text"
                        value={addon.name}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updateAddon(addon.id, { name: e.target.value })
                        }
                        className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-semibold text-slate-900 dark:text-white"
                      />
                      <input
                        type="text"
                        value={addon.description}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updateAddon(addon.id, { description: e.target.value })
                        }
                        placeholder="Description de l'option..."
                        className="w-full rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <select
                        value={addon.category}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updateAddon(addon.id, {
                            category: e.target.value as SubscriptionAddonCategory,
                          })
                        }
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]"
                      >
                        {(
                          Object.keys(
                            ADDON_CATEGORY_LABELS
                          ) as SubscriptionAddonCategory[]
                        ).map((cat) => (
                          <option key={cat} value={cat}>
                            {ADDON_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <input
                        type="number"
                        min="0"
                        value={addon.monthlyPriceFCFA}
                        disabled={!isAdGenSys}
                        onChange={(e) => {
                          const fcfa = Math.max(0, Number(e.target.value) || 0);
                          updateAddon(addon.id, {
                            monthlyPriceFCFA: fcfa,
                            annualPriceFCFA: Math.round(fcfa * 10),
                          });
                        }}
                        className="w-24 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono tabular-nums font-bold text-right"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <input
                        type="number"
                        min="0"
                        value={addon.monthlyPriceEUR}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updateAddon(addon.id, {
                            monthlyPriceEUR: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-20 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 font-mono tabular-nums font-bold text-right text-blue-700 dark:text-blue-400"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <input
                        type="text"
                        value={addon.billingUnit}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updateAddon(addon.id, { billingUnit: e.target.value })
                        }
                        className="w-24 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-[11px]"
                      />
                    </td>
                    <td className="py-2.5 px-2 min-w-[160px]">
                      <div className="space-y-1">
                        {plans.map((pl) => (
                          <label
                            key={pl.id}
                            className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              disabled={!isAdGenSys}
                              checked={addon.includedInPlanIds.includes(pl.id)}
                              onChange={() =>
                                toggleAddonIncludedInPlan(addon.id, pl.id)
                              }
                              className="rounded text-emerald-600"
                            />
                            <span className="truncate max-w-[130px]">{pl.name}</span>
                          </label>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-center">
                      <input
                        type="checkbox"
                        checked={addon.active}
                        disabled={!isAdGenSys}
                        onChange={(e) =>
                          updateAddon(addon.id, { active: e.target.checked })
                        }
                        className="rounded text-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      {isAdGenSys && (
                        <button
                          type="button"
                          onClick={() => deleteAddon(addon.id)}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Supprimer cette option"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Ajout d'une nouvelle option additionnelle */}
          {isAdGenSys && (
            <form
              onSubmit={handleCreateAddon}
              className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Code option
                </label>
                <input
                  type="text"
                  maxLength={12}
                  value={newAddonCode}
                  onChange={(e) => setNewAddonCode(e.target.value.toUpperCase())}
                  placeholder="OPT-BI"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Intitulé de l&apos;option
                </label>
                <input
                  type="text"
                  value={newAddonName}
                  onChange={(e) => setNewAddonName(e.target.value)}
                  placeholder="Ex: Connecteur Power BI Temps Réel"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Catégorie
                </label>
                <select
                  value={newAddonCategory}
                  onChange={(e) =>
                    setNewAddonCategory(
                      e.target.value as SubscriptionAddonCategory
                    )
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                >
                  {(
                    Object.keys(
                      ADDON_CATEGORY_LABELS
                    ) as SubscriptionAddonCategory[]
                  ).map((cat) => (
                    <option key={cat} value={cat}>
                      {ADDON_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Mensuel (FCFA)
                </label>
                <input
                  type="number"
                  min="0"
                  value={newAddonMonthlyFcfa}
                  onChange={(e) => setNewAddonMonthlyFcfa(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  EUR
                </label>
                <input
                  type="number"
                  min="0"
                  value={newAddonMonthlyEur}
                  onChange={(e) => setNewAddonMonthlyEur(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajouter option</span>
                </button>
              </div>
              <div className="sm:col-span-9">
                <input
                  type="text"
                  value={newAddonDescription}
                  onChange={(e) => setNewAddonDescription(e.target.value)}
                  placeholder="Description fonctionnelle de l'option..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-3">
                <input
                  type="text"
                  value={newAddonBillingUnit}
                  onChange={(e) => setNewAddonBillingUnit(e.target.value)}
                  placeholder="Unité (ex: / mois, / utilisateur)"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5"
                />
              </div>
            </form>
          )}
        </div>
      )}

      {/* ONGLET 3 : MONTANTS DES OPTIONS SUPPLÉMENTAIRES D'ABONNEMENT (STOCKAGE, UTILISATEURS, MULTI-SITES, MODULES) */}
      {activeSubTab === 'extra_pricing' && (
        <div
          data-testid="adgensys-extra-options-pricing-panel"
          className="p-5 space-y-6 text-xs"
        >
          <p className="text-slate-600 dark:text-slate-400">
            Ajustez ici les montants mensuels (FCFA/mois) de chaque palier d&apos;options supplémentaires proposés pendant la souscription d&apos;abonnement. Le tarif annuel appliqué automatiquement correspond à 10 mois facturés (2 mois offerts).
          </p>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Option A : Capacité Stockage Cloud */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
                Option A — Espace de Stockage Cloud ({extraOptionsPricing.storageOptions.length} paliers)
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {extraOptionsPricing.storageOptions.map((tier, idx) => (
                  <div
                    key={tier.gb}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {tier.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {tier.badge} · Annuel : {(tier.monthlySupplementFCFA * 10).toLocaleString('fr-FR')} FCFA
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min="0"
                        step="500"
                        disabled={!isAdGenSys}
                        value={tier.monthlySupplementFCFA}
                        onChange={(e) =>
                          updateExtraOptionAmount('storageOptions', idx, Number(e.target.value))
                        }
                        className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 font-mono tabular-nums font-bold text-right text-slate-900 dark:text-white"
                      />
                      <span className="text-[11px] font-mono text-slate-500">FCFA/m</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Option B : Utilisateurs Supplémentaires */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
                Option B — Packs Utilisateurs Supplémentaires ({extraOptionsPricing.extraUsersOptions.length} paliers)
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {extraOptionsPricing.extraUsersOptions.map((pack, idx) => (
                  <div
                    key={pack.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {pack.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Annuel : {(pack.monthlySupplementFCFA * 10).toLocaleString('fr-FR')} FCFA
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min="0"
                        step="500"
                        disabled={!isAdGenSys}
                        value={pack.monthlySupplementFCFA}
                        onChange={(e) =>
                          updateExtraOptionAmount('extraUsersOptions', idx, Number(e.target.value))
                        }
                        className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 font-mono tabular-nums font-bold text-right text-slate-900 dark:text-white"
                      />
                      <span className="text-[11px] font-mono text-slate-500">FCFA/m</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Option C : Multi-Sites Géographiques */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
                Option C — Déploiement Multi-Sites ({extraOptionsPricing.multiSiteOptions.length} paliers)
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {extraOptionsPricing.multiSiteOptions.map((site, idx) => (
                  <div
                    key={site.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {site.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Annuel : {(site.monthlySupplementFCFA * 10).toLocaleString('fr-FR')} FCFA
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min="0"
                        step="500"
                        disabled={!isAdGenSys}
                        value={site.monthlySupplementFCFA}
                        onChange={(e) =>
                          updateExtraOptionAmount('multiSiteOptions', idx, Number(e.target.value))
                        }
                        className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 font-mono tabular-nums font-bold text-right text-slate-900 dark:text-white"
                      />
                      <span className="text-[11px] font-mono text-slate-500">FCFA/m</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Option D : Modules Métier Additionnels */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
                Option D — Modules Métier Additionnels ({extraOptionsPricing.modularAddonOptions.length} modules)
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {extraOptionsPricing.modularAddonOptions.map((mod, idx) => (
                  <div
                    key={mod.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate">
                        {mod.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {mod.category} · Annuel : {(mod.monthlySupplementFCFA * 10).toLocaleString('fr-FR')} FCFA
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min="0"
                        step="500"
                        disabled={!isAdGenSys}
                        value={mod.monthlySupplementFCFA}
                        onChange={(e) =>
                          updateExtraOptionAmount('modularAddonOptions', idx, Number(e.target.value))
                        }
                        className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 font-mono tabular-nums font-bold text-right text-slate-900 dark:text-white"
                      />
                      <span className="text-[11px] font-mono text-slate-500">FCFA/m</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
