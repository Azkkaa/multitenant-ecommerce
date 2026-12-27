import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  CreditCard,
  Plus,
  RefreshCw,
  Pencil,
  Check,
  CheckCircle2,
  AlertCircle,
  X,
  Globe,
  Package,
  Power
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { managementApi } from '../../lib/api.js';
import { formatIDR } from '../../lib/format.js';

const CODE_REGEX = /^[a-z0-9_-]{2,40}$/;

function buildInitialForm(plan) {
  if (!plan) {
    return {
      code: '',
      name: '',
      description: '',
      priceMonthly: '0',
      priceYearly: '0',
      unlimitedProducts: true,
      maxProducts: '100',
      allowCustomDomain: false,
      sortOrder: '0',
      isActive: true,
      featuresText: ''
    };
  }

  return {
    code: plan.code || '',
    name: plan.name || '',
    description: plan.description || '',
    priceMonthly: String(plan.price_monthly ?? 0),
    priceYearly: String(plan.price_yearly ?? 0),
    unlimitedProducts: plan.max_products === null || plan.max_products === undefined,
    maxProducts: plan.max_products !== null && plan.max_products !== undefined ? String(plan.max_products) : '100',
    allowCustomDomain: Boolean(plan.allow_custom_domain),
    sortOrder: String(plan.sort_order ?? 0),
    isActive: Boolean(plan.is_active),
    featuresText: Array.isArray(plan.features) ? plan.features.join('\n') : ''
  };
}

function PlanFormModal({ open, editingPlan, onClose, onSaved }) {
  const isEditing = Boolean(editingPlan);
  const [form, setForm] = useState(() => buildInitialForm(editingPlan));
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (open) {
      setForm(buildInitialForm(editingPlan));
      setErrorMessage('');
      setSubmitting(false);
    }
  }, [open, editingPlan]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const parsedFeatures = form.featuresText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const cleanCode = form.code.trim().toLowerCase();
    const cleanName = form.name.trim();
    const cleanDescription = form.description.trim();
    const priceMonthly = Number.parseInt(form.priceMonthly, 10);
    const priceYearly = Number.parseInt(form.priceYearly, 10);
    const sortOrder = Number.parseInt(form.sortOrder, 10);
    const maxProducts = form.unlimitedProducts ? null : Number.parseInt(form.maxProducts, 10);

    if (!isEditing && !CODE_REGEX.test(cleanCode)) {
      setErrorMessage('Plan code must be 2–40 lowercase letters, numbers, underscores, or hyphens.');
      return;
    }

    if (cleanName.length < 2 || cleanName.length > 80) {
      setErrorMessage('Plan name must be between 2 and 80 characters.');
      return;
    }

    if (cleanDescription.length > 400) {
      setErrorMessage('Description cannot exceed 400 characters.');
      return;
    }

    if (!Number.isInteger(priceMonthly) || priceMonthly < 0 || priceMonthly > 100000000) {
      setErrorMessage('Monthly price must be an integer between 0 and 100,000,000 IDR.');
      return;
    }

    if (!Number.isInteger(priceYearly) || priceYearly < 0 || priceYearly > 1000000000) {
      setErrorMessage('Yearly price must be an integer between 0 and 1,000,000,000 IDR.');
      return;
    }

    if (
      !form.unlimitedProducts &&
      (!Number.isInteger(maxProducts) || maxProducts < 1 || maxProducts > 100000)
    ) {
      setErrorMessage('Max products must be an integer between 1 and 100,000, or select Unlimited.');
      return;
    }

    if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 999) {
      setErrorMessage('Sort order must be an integer between 0 and 999.');
      return;
    }

    if (parsedFeatures.length > 15) {
      setErrorMessage('A plan can include at most 15 features.');
      return;
    }

    if (parsedFeatures.some((f) => f.length > 120)) {
      setErrorMessage('Each feature line cannot exceed 120 characters.');
      return;
    }

    const basePayload = {
      name: cleanName,
      description: cleanDescription || null,
      priceMonthly,
      priceYearly,
      maxProducts,
      allowCustomDomain: Boolean(form.allowCustomDomain),
      features: parsedFeatures,
      isActive: Boolean(form.isActive),
      sortOrder
    };

    setSubmitting(true);
    try {
      if (isEditing) {
        const result = await managementApi(`/api/admin/plans/${editingPlan.id}`, {
          method: 'PATCH',
          body: JSON.stringify(basePayload)
        });
        onSaved(result?.data, 'updated');
      } else {
        const result = await managementApi('/api/admin/plans', {
          method: 'POST',
          body: JSON.stringify({
            code: cleanCode,
            ...basePayload
          })
        });
        onSaved(result?.data, 'created');
      }
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to save subscription plan.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={() => {
          if (!submitting) onClose();
        }}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-modal-title"
        className="relative z-10 w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
            <div>
              <h2 id="plan-modal-title" className="text-base font-bold text-slate-900">
                {isEditing ? `Edit Plan: ${editingPlan.name}` : 'Create Subscription Plan'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {isEditing
                  ? 'Update pricing, limits, features, or availability.'
                  : 'Define a new merchant pricing tier.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="plan-code" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Plan Code <span className="text-rose-600">*</span>
              </label>
              <input
                id="plan-code"
                type="text"
                maxLength={40}
                value={form.code}
                disabled={isEditing || submitting}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    code: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '')
                  }))
                }
                placeholder="e.g. starter, pro, enterprise"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
              />
              {isEditing && (
                <p className="mt-1 text-[11px] text-slate-400">Plan code cannot be changed after creation.</p>
              )}
            </div>

            <div>
              <label htmlFor="plan-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Plan Name <span className="text-rose-600">*</span>
              </label>
              <input
                id="plan-name"
                type="text"
                maxLength={80}
                value={form.name}
                disabled={submitting}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g. Pro Merchant"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="plan-description" className="block text-xs font-semibold text-slate-700">
                Description <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {form.description.length}/400
              </span>
            </div>
            <textarea
              id="plan-description"
              rows={2}
              maxLength={400}
              value={form.description}
              disabled={submitting}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Brief summary of who this tier is built for"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="plan-price-monthly" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Monthly Price (IDR) <span className="text-rose-600">*</span>
              </label>
              <input
                id="plan-price-monthly"
                type="number"
                min={0}
                max={100000000}
                step={1000}
                value={form.priceMonthly}
                disabled={submitting}
                onChange={(e) => setForm((prev) => ({ ...prev, priceMonthly: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Preview:{' '}
                <strong className="text-slate-700">
                  {Number(form.priceMonthly) === 0
                    ? 'Gratis'
                    : `${formatIDR(form.priceMonthly || 0)} / bulan`}
                </strong>
              </p>
            </div>

            <div>
              <label htmlFor="plan-price-yearly" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Yearly Price (IDR) <span className="text-rose-600">*</span>
              </label>
              <input
                id="plan-price-yearly"
                type="number"
                min={0}
                max={1000000000}
                step={1000}
                value={form.priceYearly}
                disabled={submitting}
                onChange={(e) => setForm((prev) => ({ ...prev, priceYearly: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Preview:{' '}
                <strong className="text-slate-700">
                  {Number(form.priceYearly) === 0
                    ? 'Gratis'
                    : `${formatIDR(form.priceYearly || 0)} / tahun`}
                </strong>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="plan-max-products" className="block text-xs font-semibold text-slate-700">
                  Max Products
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.unlimitedProducts}
                    disabled={submitting}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, unlimitedProducts: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <span>Unlimited</span>
                </label>
              </div>
              <input
                id="plan-max-products"
                type="number"
                min={1}
                max={100000}
                value={form.unlimitedProducts ? '' : form.maxProducts}
                disabled={form.unlimitedProducts || submitting}
                onChange={(e) => setForm((prev) => ({ ...prev, maxProducts: e.target.value }))}
                placeholder={form.unlimitedProducts ? 'Unlimited products' : 'e.g. 50'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label htmlFor="plan-sort-order" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Sort Order
              </label>
              <input
                id="plan-sort-order"
                type="number"
                min={0}
                max={999}
                value={form.sortOrder}
                disabled={submitting}
                onChange={(e) => setForm((prev) => ({ ...prev, sortOrder: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowCustomDomain}
                disabled={submitting}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, allowCustomDomain: e.target.checked }))
                }
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
              />
              <span>Allow Custom Domain</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                disabled={submitting}
                onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
              />
              <span>Active (visible to merchants)</span>
            </label>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="plan-features" className="block text-xs font-semibold text-slate-700">
                Features <span className="font-normal text-slate-400">(one per line, max 15)</span>
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {parsedFeatures.length}/15
              </span>
            </div>
            <textarea
              id="plan-features"
              rows={4}
              value={form.featuresText}
              disabled={submitting}
              onChange={(e) => setForm((prev) => ({ ...prev, featuresText: e.target.value }))}
              placeholder={'Unlimited bandwidth\nWhatsApp checkout integration\nPriority email support'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition-colors shadow-xs"
            >
              {submitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{isEditing ? 'Save Changes' : 'Create Plan'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PlansSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 animate-pulse">
      {[0, 1, 2].map((idx) => (
        <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="h-5 w-28 bg-slate-200 rounded" />
            <div className="h-5 w-16 bg-slate-100 rounded-full" />
          </div>
          <div className="h-8 w-36 bg-slate-200 rounded" />
          <div className="h-4 w-full bg-slate-100 rounded" />
          <div className="space-y-2 pt-2">
            <div className="h-3.5 w-3/4 bg-slate-100 rounded" />
            <div className="h-3.5 w-2/3 bg-slate-100 rounded" />
            <div className="h-3.5 w-1/2 bg-slate-100 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function AdminPlans() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [togglingId, setTogglingId] = useState(null);

  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = setTimeout(() => setToast(''), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await managementApi('/api/admin/plans', { method: 'GET' });
      setPlans(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      setError(err?.message || 'Unable to load subscription plans.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const handleOpenCreate = () => {
    setEditingPlan(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (plan) => {
    setEditingPlan(plan);
    setModalOpen(true);
  };

  const handlePlanSaved = (savedPlan, mode) => {
    setModalOpen(false);
    setEditingPlan(null);
    fetchPlans();
    showToast(
      mode === 'created'
        ? `Plan "${savedPlan?.name || ''}" created successfully.`
        : `Plan "${savedPlan?.name || ''}" updated successfully.`
    );
  };

  const handleToggleActive = async (plan) => {
    if (togglingId) return;
    setTogglingId(plan.id);
    try {
      const nextActive = !plan.is_active;
      const res = await managementApi(`/api/admin/plans/${plan.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextActive })
      });
      const updated = res?.data || { ...plan, is_active: nextActive };
      setPlans((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      showToast(
        nextActive
          ? `Plan "${plan.name}" activated.`
          : `Plan "${plan.name}" deactivated.`
      );
    } catch (err) {
      setError(err?.message || 'Unable to update plan status.');
    } finally {
      setTogglingId(null);
    }
  };

  const headerActions = (
    <>
      <button
        type="button"
        onClick={fetchPlans}
        disabled={loading}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors disabled:opacity-50"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        <span className="hidden sm:inline">Refresh</span>
      </button>
      <button
        type="button"
        onClick={handleOpenCreate}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
      >
        <Plus className="w-4 h-4" />
        <span>Create Plan</span>
      </button>
    </>
  );

  return (
    <DashboardLayout title="Subscription Plans" headerActions={headerActions}>
      {/* Subtitle Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
          <CreditCard className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Merchant Pricing Tiers</h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Configure subscription tiers, monthly and yearly pricing, product catalog quotas, and
            custom domain entitlements available to merchants.
          </p>
        </div>
      </div>

      {/* Loading */}
      {loading && <PlansSkeleton />}

      {/* Error */}
      {!loading && error && (
        <div role="alert" className="bg-white rounded-2xl border border-rose-200 p-10 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Unable to Load Plans</h3>
          <p className="mt-1 text-sm text-slate-500">{error}</p>
          <button
            type="button"
            onClick={fetchPlans}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Empty */}
      {!loading && !error && plans.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4">
            <CreditCard className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">No Subscription Plans Yet</h3>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            Create your first merchant pricing tier to define product quotas and custom domain
            access.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Create Plan</span>
          </button>
        </div>
      )}

      {/* Pricing Cards Grid */}
      {!loading && !error && plans.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {plans.map((plan) => {
            const isFreeMonthly = Number(plan.price_monthly) === 0;
            const isFreeYearly = Number(plan.price_yearly) === 0;
            const features = Array.isArray(plan.features) ? plan.features : [];
            const isBusy = togglingId === plan.id;

            return (
              <article
                key={plan.id}
                className={`bg-white rounded-2xl border shadow-xs flex flex-col justify-between overflow-hidden transition-opacity ${
                  plan.is_active ? 'border-slate-200' : 'border-slate-200/80 opacity-85'
                }`}
              >
                <div className="p-6 space-y-5">
                  {/* Card Top Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-extrabold text-slate-900 truncate">
                        {plan.name}
                      </h3>
                      <span className="mt-1 inline-block px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono text-[11px] font-semibold text-slate-600">
                        {plan.code}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border flex-shrink-0 ${
                        plan.is_active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {plan.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  {/* Pricing */}
                  <div className="pb-4 border-b border-slate-100">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                        {isFreeMonthly ? 'Gratis' : formatIDR(plan.price_monthly)}
                      </span>
                      {!isFreeMonthly && (
                        <span className="text-xs font-medium text-slate-500">/ bulan</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 tabular-nums">
                      Yearly:{' '}
                      <strong className="text-slate-700">
                        {isFreeYearly ? 'Gratis' : `${formatIDR(plan.price_yearly)} / tahun`}
                      </strong>
                    </p>
                  </div>

                  {/* Key Limits Pills */}
                  <div className="flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50/70 text-indigo-800 border border-indigo-100 text-[11px] font-semibold">
                      <Package className="w-3.5 h-3.5 text-indigo-600" />
                      <span>
                        Max Products:{' '}
                        {plan.max_products === null || plan.max_products === undefined
                          ? 'Unlimited'
                          : Number(plan.max_products).toLocaleString('id-ID')}
                      </span>
                    </span>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                        plan.allow_custom_domain
                          ? 'bg-emerald-50/70 text-emerald-800 border-emerald-100'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>
                        Custom Domain: {plan.allow_custom_domain ? 'Included' : 'Not Included'}
                      </span>
                    </span>
                  </div>

                  {/* Description */}
                  {plan.description && (
                    <p className="text-xs text-slate-600 leading-relaxed">{plan.description}</p>
                  )}

                  {/* Features List */}
                  {features.length > 0 && (
                    <ul className="space-y-2 pt-1">
                      {features.map((feature, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-xs text-slate-700">
                          <Check className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0 mt-0.5" />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Card Actions Footer */}
                <div className="px-6 py-4 bg-slate-50/70 border-t border-slate-200 flex items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(plan)}
                    disabled={isBusy}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors disabled:opacity-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Plan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleActive(plan)}
                    disabled={isBusy}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 ${
                      plan.is_active
                        ? 'text-slate-700 bg-white hover:bg-slate-100 border-slate-200'
                        : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200'
                    }`}
                  >
                    {isBusy ? (
                      <div className="w-3.5 h-3.5 border-2 border-slate-300 border-t-slate-700 rounded-full animate-spin" />
                    ) : (
                      <Power className="w-3.5 h-3.5" />
                    )}
                    <span>{plan.is_active ? 'Deactivate' : 'Activate'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Create / Edit Modal */}
      <PlanFormModal
        open={modalOpen}
        editingPlan={editingPlan}
        onClose={() => {
          setModalOpen(false);
          setEditingPlan(null);
        }}
        onSaved={handlePlanSaved}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-xl border border-slate-700"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </DashboardLayout>
  );
}
