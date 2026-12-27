import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Lock,
  Plus,
  Search,
  X,
  Trash2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Globe
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { managementApi } from '../../lib/api.js';

const PRIMARY_DOMAIN = import.meta.env.VITE_PRIMARY_SAAS_DOMAIN || 'etoko.my.id';
const PAGE_LIMIT = 20;
const SUBDOMAIN_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const dateFormatter = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' });

function formatCreatedDate(isoString) {
  if (!isoString) return '—';
  try {
    return dateFormatter.format(new Date(isoString));
  } catch {
    return '—';
  }
}

function RemoveSubdomainModal({ item, deleting, errorMessage, onClose, onConfirm }) {
  useEffect(() => {
    if (!item) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, deleting, onClose]);

  if (!item) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={() => {
          if (!deleting) onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="remove-subdomain-title"
        className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center flex-shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="remove-subdomain-title" className="text-base font-bold text-slate-900">
              Remove Reserved Subdomain
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Remove{' '}
              <strong className="font-mono text-slate-900">
                {item.subdomain}.{PRIMARY_DOMAIN}
              </strong>{' '}
              from the reserved blocklist? Merchants will be able to register this subdomain if it
              is not otherwise protected.
            </p>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 transition-colors shadow-xs"
          >
            {deleting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Removing...</span>
              </>
            ) : (
              <span>Remove</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function AdminReservedSubdomains() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0
  });

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add form state
  const [subdomainInput, setSubdomainInput] = useState('');
  const [reasonInput, setReasonInput] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');

  // Remove confirmation modal state
  const [removeTarget, setRemoveTarget] = useState(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');

  // Toast state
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

  // Debounce search (350ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_LIMIT)
      });

      if (debouncedSearch) {
        params.set('search', debouncedSearch);
      }

      const res = await managementApi(`/api/admin/reserved-subdomains?${params.toString()}`, {
        method: 'GET'
      });

      setItems(Array.isArray(res?.data) ? res.data : []);
      setPagination(
        res?.pagination || {
          page,
          limit: PAGE_LIMIT,
          total: 0,
          totalPages: 0
        }
      );
    } catch (err) {
      setError(err?.message || 'Unable to load reserved subdomains.');
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleAddSubdomain = async (e) => {
    e.preventDefault();
    setAddError('');

    const cleanSubdomain = subdomainInput.trim().toLowerCase();
    const cleanReason = reasonInput.trim();

    if (cleanSubdomain.length < 2 || !SUBDOMAIN_REGEX.test(cleanSubdomain)) {
      setAddError(
        'Subdomain must be 2–63 lowercase letters, numbers, or hyphens (cannot start or end with a hyphen).'
      );
      return;
    }

    setAdding(true);
    try {
      await managementApi('/api/admin/reserved-subdomains', {
        method: 'POST',
        body: JSON.stringify({
          subdomain: cleanSubdomain,
          reason: cleanReason || null
        })
      });

      setSubdomainInput('');
      setReasonInput('');
      showToast(`Subdomain "${cleanSubdomain}" added to reserved list.`);

      if (page !== 1) {
        setPage(1);
      } else {
        fetchItems();
      }
    } catch (err) {
      setAddError(err?.message || 'Unable to add reserved subdomain.');
    } finally {
      setAdding(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget || removing) return;

    setRemoving(true);
    setRemoveError('');

    try {
      await managementApi(`/api/admin/reserved-subdomains/${removeTarget.id}`, {
        method: 'DELETE'
      });

      const removedName = removeTarget.subdomain;
      setRemoveTarget(null);
      showToast(`Subdomain "${removedName}" removed from reserved list.`);
      fetchItems();
    } catch (err) {
      setRemoveError(err?.message || 'Unable to remove reserved subdomain.');
    } finally {
      setRemoving(false);
    }
  };

  const totalPages = Math.max(1, pagination.totalPages || 0);

  const headerActions = (
    <>
      <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
        {pagination.total} reserved
      </span>
      <button
        type="button"
        onClick={fetchItems}
        disabled={loading}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors disabled:opacity-50"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        <span>Refresh</span>
      </button>
    </>
  );

  return (
    <DashboardLayout title="Reserved Subdomains" headerActions={headerActions}>
      {/* Subtitle Info Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
          <Lock className="w-4 h-4" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Subdomain Blocklist</h2>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
            Subdomains listed below are blocked from merchant storefront registration to protect
            system infrastructure and reserved brand names.
          </p>
        </div>
      </div>

      {/* Add Reserved Subdomain Card */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Plus className="w-4 h-4 text-indigo-600" />
          <span>Add Reserved Subdomain</span>
        </h3>

        {addError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
            <span>{addError}</span>
          </div>
        )}

        <form onSubmit={handleAddSubdomain} noValidate className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="reserved-subdomain-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Subdomain <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="reserved-subdomain-input"
                  type="text"
                  maxLength={63}
                  value={subdomainInput}
                  onChange={(e) => {
                    const cleaned = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
                    setSubdomainInput(cleaned);
                    if (addError) setAddError('');
                  }}
                  disabled={adding}
                  placeholder="e.g. billing"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 font-mono truncate">
                Preview:{' '}
                <span className="font-semibold text-indigo-700">
                  {subdomainInput || 'example'}.{PRIMARY_DOMAIN}
                </span>
              </p>
            </div>

            <div>
              <label
                htmlFor="reserved-reason-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Reason <span className="font-normal text-slate-400">(Optional)</span>
              </label>
              <input
                id="reserved-reason-input"
                type="text"
                maxLength={200}
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                disabled={adding}
                placeholder="e.g. System infrastructure"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-60"
              />
              <p className="mt-1.5 text-[11px] text-slate-400 tabular-nums text-right">
                {reasonInput.length}/200
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={adding || subdomainInput.trim().length < 2}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs disabled:opacity-55 disabled:cursor-not-allowed"
            >
              {adding ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Adding...</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Subdomain</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Search & List Card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) =>
                setSearchInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 63))
              }
              placeholder="Filter reserved subdomains..."
              className="w-full pl-10 pr-9 py-2 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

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
            <h3 className="text-base font-bold text-slate-900">Unable to Load Subdomains</h3>
            <p className="mt-1 text-sm text-slate-500">{error}</p>
            <button
              type="button"
              onClick={fetchItems}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">No Reserved Subdomains Found</h3>
            <p className="mt-1 text-xs text-slate-500">
              {debouncedSearch
                ? 'No reserved subdomains match your current search filter.'
                : 'Add a subdomain above to prevent merchants from registering it.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-5">Subdomain</th>
                    <th className="py-3.5 px-4">Reason</th>
                    <th className="py-3.5 px-4">Added By</th>
                    <th className="py-3.5 px-4">Created At</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {items.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 font-mono font-semibold text-slate-800">
                          {row.subdomain}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 max-w-xs">
                        {row.reason ? (
                          <span>{row.reason}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-800">
                          {row.profile_admin?.full_name || 'System Seed'}
                        </p>
                        {row.profile_admin?.email && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {row.profile_admin.email}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                        {formatCreatedDate(row.created_at)}
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setRemoveError('');
                            setRemoveTarget(row);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                Total: <strong className="text-slate-900">{pagination.total}</strong> subdomains
                &bull; Page <strong className="text-slate-900">{pagination.page}</strong> of{' '}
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

      {/* Remove Confirmation Modal */}
      <RemoveSubdomainModal
        item={removeTarget}
        deleting={removing}
        errorMessage={removeError}
        onClose={() => {
          if (!removing) {
            setRemoveTarget(null);
            setRemoveError('');
          }
        }}
        onConfirm={handleConfirmRemove}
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
