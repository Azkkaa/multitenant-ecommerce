import React, { useState, useEffect, useCallback } from 'react';
import {
  History,
  RefreshCw,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ShieldCheck
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { managementApi } from '../../lib/api.js';
import { formatIDR } from '../../lib/format.js';

const PAGE_LIMIT = 20;

const ACTION_FILTERS = [
  { value: '', label: 'All Actions' },
  { value: 'STORE_SUSPENDED', label: 'Store Suspended' },
  { value: 'STORE_ACTIVATED', label: 'Store Activated' },
  { value: 'STORE_DEACTIVATED', label: 'Store Deactivated' },
  { value: 'RESERVED_SUBDOMAIN_ADDED', label: 'Reserved Subdomain Added' },
  { value: 'RESERVED_SUBDOMAIN_REMOVED', label: 'Reserved Subdomain Removed' },
  { value: 'SUBSCRIPTION_PLAN_CREATED', label: 'Plan Created' },
  { value: 'SUBSCRIPTION_PLAN_UPDATED', label: 'Plan Updated' }
];

const ACTION_BADGE_MAP = {
  STORE_SUSPENDED: {
    label: 'Store Suspended',
    className: 'bg-rose-50 text-rose-700 border-rose-200'
  },
  STORE_ACTIVATED: {
    label: 'Store Activated',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  },
  STORE_DEACTIVATED: {
    label: 'Store Deactivated',
    className: 'bg-amber-50 text-amber-700 border-amber-200'
  },
  RESERVED_SUBDOMAIN_ADDED: {
    label: 'Reserved Subdomain Added',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200'
  },
  RESERVED_SUBDOMAIN_REMOVED: {
    label: 'Reserved Subdomain Removed',
    className: 'bg-slate-100 text-slate-700 border-slate-300'
  },
  SUBSCRIPTION_PLAN_CREATED: {
    label: 'Plan Created',
    className: 'bg-teal-50 text-teal-700 border-teal-200'
  },
  SUBSCRIPTION_PLAN_UPDATED: {
    label: 'Plan Updated',
    className: 'bg-blue-50 text-blue-700 border-blue-200'
  }
};

const timestampFormatter = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short'
});

function formatTimestamp(isoString) {
  if (!isoString) return '—';
  try {
    return timestampFormatter.format(new Date(isoString));
  } catch {
    return '—';
  }
}

function getActionBadge(action) {
  return (
    ACTION_BADGE_MAP[action] || {
      label: action || 'Unknown',
      className: 'bg-slate-100 text-slate-700 border-slate-200'
    }
  );
}

export default function AdminAuditLogs() {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0
  });

  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_LIMIT)
      });

      if (actionFilter) {
        params.set('action', actionFilter);
      }

      const res = await managementApi(`/api/admin/audit-logs?${params.toString()}`, {
        method: 'GET'
      });

      setLogs(Array.isArray(res?.data) ? res.data : []);
      setPagination(
        res?.pagination || {
          page,
          limit: PAGE_LIMIT,
          total: 0,
          totalPages: 0
        }
      );
    } catch (err) {
      setError(err?.message || 'Unable to load platform audit logs.');
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const totalPages = Math.max(1, pagination.totalPages || 0);

  const headerActions = (
    <button
      type="button"
      onClick={fetchLogs}
      disabled={loading}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors disabled:opacity-50"
    >
      <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
      <span>Refresh</span>
    </button>
  );

  return (
    <DashboardLayout title="Audit Logs" headerActions={headerActions}>
      {/* Intro & Filter Bar */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Platform Moderation History</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Immutable trail of administrative storefront status changes and governance actions.
            </p>
          </div>
        </div>

        <div className="w-full sm:w-52 flex-shrink-0">
          <select
            aria-label="Filter audit logs by action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            {ACTION_FILTERS.map((opt) => (
              <option key={opt.value || 'all'} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Audit Logs Content */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="h-12 bg-slate-100 rounded-lg" />
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="p-10 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">Unable to Load Audit Logs</h2>
            <p className="mt-1 text-sm text-slate-500">{error}</p>
            <button
              type="button"
              onClick={fetchLogs}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        ) : logs.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <History className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">No Audit Logs Yet</h2>
            <p className="mt-1 text-xs text-slate-500">
              {actionFilter
                ? 'No moderation events match the selected action filter.'
                : 'Administrative moderation actions will appear here once recorded.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-5">Timestamp</th>
                    <th className="py-3.5 px-4">Admin</th>
                    <th className="py-3.5 px-4">Action</th>
                    <th className="py-3.5 px-4">Target</th>
                    <th className="py-3.5 px-5">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {logs.map((log) => {
                    const actionBadge = getActionBadge(log.action);
                    const adminName = log.profile_admin?.full_name || 'System';
                    const adminEmail = log.profile_admin?.email || null;
                    const meta = log.metadata || {};

                    return (
                      <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3.5 px-5 text-slate-600 whitespace-nowrap align-top">
                          {formatTimestamp(log.created_at)}
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <p className="font-semibold text-slate-900">{adminName}</p>
                          {adminEmail && (
                            <p className="text-[11px] text-slate-400 mt-0.5">{adminEmail}</p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${actionBadge.className}`}
                          >
                            {actionBadge.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          {log.target_type === 'reserved_subdomain' ? (
                            <div>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono font-semibold text-slate-900">
                                {meta.subdomain || '—'}
                              </span>
                              <p className="text-[11px] text-slate-400 mt-1">Reserved Subdomain</p>
                            </div>
                          ) : log.target_type === 'subscription_plan' ? (
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900">
                                  {meta.name || 'Subscription Plan'}
                                </span>
                                {meta.code && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] text-slate-600">
                                    {meta.code}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                {meta.fromPriceMonthly !== undefined &&
                                meta.toPriceMonthly !== undefined ? (
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <span>{formatIDR(meta.fromPriceMonthly)}</span>
                                    <ArrowRight className="w-2.5 h-2.5 text-slate-400" />
                                    <strong className="text-slate-800">
                                      {formatIDR(meta.toPriceMonthly)}/mo
                                    </strong>
                                  </span>
                                ) : meta.priceMonthly !== undefined ? (
                                  <span className="tabular-nums">
                                    {formatIDR(meta.priceMonthly)}/mo
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          ) : (
                            <>
                              <p className="font-semibold text-slate-900">
                                {meta.storeName || log.target_type}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-2">
                                {meta.subdomain && (
                                  <span className="font-mono text-[11px] text-slate-500">
                                    {meta.subdomain}
                                  </span>
                                )}
                                {meta.fromStatus && meta.toStatus && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-[10px] border border-slate-200">
                                    <span>{meta.fromStatus}</span>
                                    <ArrowRight className="w-2.5 h-2.5 text-slate-400" />
                                    <span className="font-semibold text-slate-900">
                                      {meta.toStatus}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </>
                          )}
                        </td>
                        <td className="py-3.5 px-5 align-top max-w-xs">
                          {log.reason ? (
                            <p className="text-slate-700 leading-relaxed">{log.reason}</p>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout */}
            <div className="md:hidden divide-y divide-slate-100">
              {logs.map((log) => {
                const actionBadge = getActionBadge(log.action);
                const adminName = log.profile_admin?.full_name || 'System';
                const adminEmail = log.profile_admin?.email || null;
                const meta = log.metadata || {};

                return (
                  <article key={log.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${actionBadge.className}`}
                      >
                        {actionBadge.label}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {formatTimestamp(log.created_at)}
                      </span>
                    </div>

                    <div>
                      {log.target_type === 'reserved_subdomain' ? (
                        <div>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono font-semibold text-slate-900">
                            {meta.subdomain || '—'}
                          </span>
                          <p className="text-[11px] text-slate-400 mt-1">Reserved Subdomain</p>
                        </div>
                      ) : log.target_type === 'subscription_plan' ? (
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900">
                              {meta.name || 'Subscription Plan'}
                            </span>
                            {meta.code && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] text-slate-600">
                                {meta.code}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500">
                            {meta.fromPriceMonthly !== undefined &&
                            meta.toPriceMonthly !== undefined ? (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <span>{formatIDR(meta.fromPriceMonthly)}</span>
                                <ArrowRight className="w-2.5 h-2.5 text-slate-400" />
                                <strong className="text-slate-800">
                                  {formatIDR(meta.toPriceMonthly)}/mo
                                </strong>
                              </span>
                            ) : meta.priceMonthly !== undefined ? (
                              <span className="tabular-nums">
                                {formatIDR(meta.priceMonthly)}/mo
                              </span>
                            ) : null}
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="font-bold text-slate-900">
                            {meta.storeName || log.target_type}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            {meta.subdomain && (
                              <span className="font-mono text-[11px] text-slate-500">
                                {meta.subdomain}
                              </span>
                            )}
                            {meta.fromStatus && meta.toStatus && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-[10px] border border-slate-200">
                                <span>{meta.fromStatus}</span>
                                <ArrowRight className="w-2.5 h-2.5 text-slate-400" />
                                <span className="font-semibold text-slate-900">{meta.toStatus}</span>
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500">
                        By <strong className="text-slate-800">{adminName}</strong>
                        {adminEmail ? ` (${adminEmail})` : ''}
                      </span>
                    </div>

                    {log.reason && (
                      <p className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 leading-relaxed">
                        {log.reason}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
              <span>
                Total: <strong className="text-slate-900">{pagination.total}</strong> entries &bull; Page{' '}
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
    </DashboardLayout>
  );
}
