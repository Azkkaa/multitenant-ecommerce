import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Search,
  X,
  AlertCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Building2,
  Ban,
  CheckCircle2,
  ArrowRight
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { managementApi } from '../../lib/api.js';
import { getStatusBadge } from '../../lib/roles.js';

const PAGE_LIMIT = 20;
const STATUS_FILTERS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'suspended', label: 'Suspended' }
];

const dateFormatter = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' });

function formatCreatedDate(isoString) {
  if (!isoString) return '—';
  try {
    return dateFormatter.format(new Date(isoString));
  } catch {
    return '—';
  }
}

function ModerationModal({ target, submitting, errorMessage, onClose, onConfirm }) {
  const [reason, setReason] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    setReason('');
    setValidationError('');
  }, [target?.store?.id, target?.nextStatus]);

  useEffect(() => {
    if (!target) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [target, submitting, onClose]);

  if (!target) return null;

  const { store, nextStatus } = target;
  const isSuspending = nextStatus === 'suspended';
  const fromBadge = getStatusBadge(store.subscription_status);
  const toBadge = getStatusBadge(nextStatus);

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = reason.trim();

    if (isSuspending && trimmed.length < 5) {
      setValidationError('Please enter a suspension reason (at least 5 characters).');
      return;
    }

    if (trimmed.length > 300) {
      setValidationError('Reason cannot exceed 300 characters.');
      return;
    }

    setValidationError('');
    onConfirm(trimmed || null);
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
        aria-labelledby="moderation-modal-title"
        className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 ${
                isSuspending
                  ? 'bg-rose-50 text-rose-600 border-rose-200'
                  : 'bg-emerald-50 text-emerald-600 border-emerald-200'
              }`}
            >
              {isSuspending ? <Ban className="w-5 h-5" /> : <CheckCircle2 className="w-5 h-5" />}
            </div>
            <div>
              <h2 id="moderation-modal-title" className="text-base font-bold text-slate-900">
                {isSuspending ? 'Suspend Storefront' : 'Activate Storefront'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                This moderation action will be recorded in the platform audit log.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Target Store Summary & Transition */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div>
            <p className="text-sm font-bold text-slate-900">{store.store_name}</p>
            <p className="text-xs font-mono text-slate-500 mt-0.5">{store.subdomain}</p>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-slate-200/80">
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${fromBadge.badgeClass}`}
            >
              {fromBadge.label}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${toBadge.badgeClass}`}
            >
              {toBadge.label}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="moderation-reason"
                className="block text-xs font-semibold text-slate-700"
              >
                Reason{' '}
                {isSuspending ? (
                  <span className="text-rose-600">*</span>
                ) : (
                  <span className="font-normal text-slate-400">(Optional)</span>
                )}
              </label>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {reason.length}/300
              </span>
            </div>
            <textarea
              id="moderation-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (validationError) setValidationError('');
              }}
              disabled={submitting}
              placeholder={
                isSuspending
                  ? 'e.g. Violation of platform terms or fraudulent activity'
                  : 'Optional note (e.g. Issue resolved after review)'
              }
              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60 ${
                validationError ? 'border-rose-400 bg-rose-50/20' : 'border-slate-300'
              }`}
            />
            {validationError && <p className="mt-1 text-xs text-rose-600">{validationError}</p>}
          </div>

          <div className="pt-1 flex items-center justify-end gap-2.5">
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
              disabled={submitting || (isSuspending && reason.trim().length < 5)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-xs transition-colors disabled:opacity-55 disabled:cursor-not-allowed ${
                isSuspending
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {submitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>{isSuspending ? 'Suspending...' : 'Activating...'}</span>
                </>
              ) : (
                <span>{isSuspending ? 'Confirm Suspend' : 'Confirm Activate'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AdminStores() {
  const [stores, setStores] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0
  });

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [searchHint, setSearchHint] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Moderation modal state
  const [moderationTarget, setModerationTarget] = useState(null);
  const [moderating, setModerating] = useState(false);
  const [moderationError, setModerationError] = useState('');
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

  // Debounce sanitized search input (400ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      const cleaned = searchInput.trim().slice(0, 50);
      setDebouncedSearch(cleaned);
      setPage(1);
    }, 400);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleSearchChange = (e) => {
    const raw = e.target.value;
    const sanitized = raw.replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 50);

    if (raw !== sanitized) {
      setSearchHint('Only letters, numbers, spaces, and hyphens are allowed (max 50 chars).');
    } else {
      setSearchHint('');
    }

    setSearchInput(sanitized);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setSearchHint('');
    setPage(1);
  };

  const handleStatusChange = (val) => {
    setStatusFilter(val);
    setPage(1);
  };

  const fetchStores = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_LIMIT)
      });

      if (statusFilter) {
        params.set('status', statusFilter);
      }

      if (debouncedSearch && /^[a-zA-Z0-9\s-]{1,50}$/.test(debouncedSearch)) {
        params.set('search', debouncedSearch);
      }

      const res = await managementApi(`/api/admin/stores?${params.toString()}`, {
        method: 'GET'
      });

      setStores(Array.isArray(res?.data) ? res.data : []);
      setPagination(
        res?.pagination || {
          page,
          limit: PAGE_LIMIT,
          total: 0,
          totalPages: 0
        }
      );
    } catch (err) {
      setError(err?.message || 'Failed to load stores directory.');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, debouncedSearch]);

  useEffect(() => {
    fetchStores();
  }, [fetchStores]);

  const openModerationModal = (store, nextStatus) => {
    setModerationError('');
    setModerationTarget({ store, nextStatus });
  };

  const closeModerationModal = () => {
    if (moderating) return;
    setModerationTarget(null);
    setModerationError('');
  };

  const handleConfirmModeration = async (reason) => {
    if (!moderationTarget) return;

    const { store, nextStatus } = moderationTarget;
    setModerating(true);
    setModerationError('');

    try {
      const result = await managementApi(`/api/admin/stores/${store.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          ...(reason ? { reason } : {})
        })
      });

      const updated = result?.data || { ...store, subscription_status: nextStatus };

      setStores((prev) => {
        if (statusFilter && updated.subscription_status !== statusFilter) {
          return prev.filter((item) => item.id !== updated.id);
        }
        return prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item));
      });

      setModerationTarget(null);
      showToast(
        nextStatus === 'suspended'
          ? `Store "${store.store_name}" has been suspended.`
          : `Store "${store.store_name}" is now active.`
      );
    } catch (err) {
      setModerationError(err?.message || 'Unable to update store status. Please try again.');
    } finally {
      setModerating(false);
    }
  };

  const totalPages = Math.max(1, pagination.totalPages || 0);

  return (
    <DashboardLayout title="Stores Directory">
      {/* Filters & Search Bar */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Search Input */}
          <div className="flex-1 max-w-md">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={handleSearchChange}
                placeholder="Search by store name..."
                maxLength={50}
                className="w-full pl-10 pr-9 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {searchHint && <p className="mt-1.5 text-[11px] text-amber-700">{searchHint}</p>}
          </div>

          {/* Status Filter Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {STATUS_FILTERS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => handleStatusChange(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Stores Table / State Handling */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="h-10 bg-slate-100 rounded-lg" />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Unable to Load Stores</h2>
            <p className="mt-1 text-sm text-slate-500">{error}</p>
            <button
              type="button"
              onClick={fetchStores}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : stores.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Building2 className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">No Stores Found</h2>
            <p className="mt-1 text-xs text-slate-500">
              No storefronts match the current filter or search criteria.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-5">Store Name</th>
                    <th className="py-3.5 px-4">Subdomain</th>
                    <th className="py-3.5 px-4">Custom Domain</th>
                    <th className="py-3.5 px-4">Domain Status</th>
                    <th className="py-3.5 px-4">Subscription</th>
                    <th className="py-3.5 px-4">Created</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {stores.map((store) => {
                    const domainBadge = store.custom_domain
                      ? getStatusBadge(store.cf_status || 'pending')
                      : getStatusBadge('unconfigured');
                    const subBadge = getStatusBadge(store.subscription_status);
                    const status = (store.subscription_status || '').toLowerCase();

                    return (
                      <tr key={store.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3.5 px-5 font-semibold text-slate-900 whitespace-nowrap">
                          {store.store_name}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {store.subdomain}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {store.custom_domain || '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${domainBadge.badgeClass}`}
                          >
                            {domainBadge.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${subBadge.badgeClass}`}
                          >
                            {subBadge.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                          {formatCreatedDate(store.created_at)}
                        </td>
                        <td className="py-3.5 px-5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {(status === 'suspended' || status === 'inactive') && (
                              <button
                                type="button"
                                onClick={() => openModerationModal(store, 'active')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Activate</span>
                              </button>
                            )}
                            {(status === 'active' || status === 'inactive') && (
                              <button
                                type="button"
                                onClick={() => openModerationModal(store, 'suspended')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Suspend</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                Total: <strong className="text-slate-900">{pagination.total}</strong> stores &bull; Page{' '}
                <strong className="text-slate-900">{pagination.page}</strong> of{' '}
                <strong className="text-slate-900">{totalPages}</strong>
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Moderation Confirmation Modal */}
      <ModerationModal
        target={moderationTarget}
        submitting={moderating}
        errorMessage={moderationError}
        onClose={closeModerationModal}
        onConfirm={handleConfirmModeration}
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
