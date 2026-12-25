import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ClipboardList,
  RefreshCw,
  Search,
  X,
  CreditCard,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import OrderDetailModal, {
  formatOrderDate,
  getOrderStatusBadgeClass,
  getPaymentMethodLabel
} from '../../components/OrderDetailModal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { managementApi } from '../../lib/api.js';
import { formatIDR } from '../../lib/format.js';

const PAGE_LIMIT = 20;

const STATUS_FILTERS = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'paid', label: 'Paid' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' }
];

const PAYMENT_FILTERS = [
  { value: '', label: 'All Methods' },
  { value: 'QRIS', label: 'QRIS' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'COD', label: 'COD' }
];

function OrdersSkeleton() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs animate-pulse">
      <div className="divide-y divide-slate-100">
        {[1, 2, 3, 4, 5].map((row) => (
          <div key={row} className="p-5 flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-4 w-36 bg-slate-200 rounded" />
              <div className="h-3 w-48 bg-slate-100 rounded" />
            </div>
            <div className="h-6 w-20 bg-slate-200 rounded-full" />
            <div className="h-4 w-24 bg-slate-200 rounded" />
            <div className="h-8 w-24 bg-slate-100 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Orders() {
  const { tenant } = useAuth();
  const tenantId = tenant?.id || null;

  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 0
  });

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [searchHint, setSearchHint] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast(message);
    toastTimerRef.current = setTimeout(() => {
      setToast('');
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Debounce search input by 400ms
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchOrders = useCallback(async () => {
    if (!tenantId) return;

    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(PAGE_LIMIT));
      if (statusFilter) params.set('status', statusFilter);
      if (paymentFilter) params.set('paymentMethod', paymentFilter);
      if (debouncedSearch) params.set('search', debouncedSearch);

      const result = await managementApi(
        `/api/tenants/${tenantId}/orders?${params.toString()}`,
        { method: 'GET' }
      );

      setOrders(Array.isArray(result?.data) ? result.data : []);
      setPagination(
        result?.pagination || {
          page,
          limit: PAGE_LIMIT,
          total: 0,
          totalPages: 0
        }
      );
    } catch (err) {
      setError(err?.message || 'Unable to load incoming orders.');
    } finally {
      setLoading(false);
    }
  }, [tenantId, page, statusFilter, paymentFilter, debouncedSearch]);

  useEffect(() => {
    if (tenantId) {
      fetchOrders();
    } else {
      setLoading(false);
    }
  }, [tenantId, fetchOrders]);

  const handleSearchChange = (e) => {
    const raw = e.target.value;
    const sanitized = raw.replace(/[^a-zA-Z0-9\s-]/g, '').slice(0, 50);
    if (sanitized !== raw) {
      setSearchHint('Only letters, numbers, spaces, and hyphens are allowed.');
    } else {
      setSearchHint('');
    }
    setSearchInput(sanitized);
  };

  const handleOrderUpdated = (updatedOrder, nextStatus) => {
    setSelectedOrder(updatedOrder);
    setOrders((prev) => {
      if (statusFilter && updatedOrder.status !== statusFilter) {
        return prev.filter((item) => item.id !== updatedOrder.id);
      }
      return prev.map((item) => (item.id === updatedOrder.id ? updatedOrder : item));
    });
    showToast(`Order ${updatedOrder.order_code} updated to ${nextStatus}.`);
  };

  const hasActiveFilters = Boolean(statusFilter || paymentFilter || debouncedSearch);

  const clearFilters = () => {
    setStatusFilter('');
    setPaymentFilter('');
    setSearchInput('');
    setDebouncedSearch('');
    setSearchHint('');
    setPage(1);
  };

  const headerActions = tenant ? (
    <>
      <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
        {pagination.total} {pagination.total === 1 ? 'order' : 'orders'}
      </span>
      <button
        type="button"
        onClick={fetchOrders}
        disabled={loading}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors disabled:opacity-50"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        <span>Refresh</span>
      </button>
    </>
  ) : null;

  if (!tenant) {
    return (
      <DashboardLayout title="Incoming Orders">
        <div
          role="alert"
          className="bg-amber-50 border border-amber-200 rounded-2xl p-6 flex items-start gap-4 shadow-xs"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Storefront Not Linked</h2>
            <p className="mt-1 text-sm text-slate-700">
              Storefront data is not linked to this account yet. Please contact support.
            </p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title="Incoming Orders" headerActions={headerActions}>
      {/* Filter Toolbar */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Input */}
          <div className="flex-1">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={handleSearchChange}
                placeholder="Search by order code or customer name..."
                className="w-full pl-10 pr-9 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearchHint('');
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {searchHint && <p className="mt-1 text-[11px] text-amber-600">{searchHint}</p>}
          </div>

          {/* Payment Method Filter */}
          <div className="w-full md:w-48">
            <select
              aria-label="Filter by payment method"
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {PAYMENT_FILTERS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {STATUS_FILTERS.map((pill) => {
            const isActive = statusFilter === pill.value;
            return (
              <button
                key={pill.value || 'all'}
                type="button"
                onClick={() => {
                  setStatusFilter(pill.value);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {pill.label}
              </button>
            );
          })}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Reset filters
            </button>
          )}
        </div>
      </section>

      {/* Loading State */}
      {loading && <OrdersSkeleton />}

      {/* Error State */}
      {!loading && error && (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Unable to load incoming orders</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{error}</p>
          <button
            type="button"
            onClick={fetchOrders}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && orders.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4">
            <ClipboardList className="w-7 h-7" />
          </div>
          <h2 className="text-base font-bold text-slate-900">
            {hasActiveFilters ? 'No matching orders found' : 'No incoming orders yet'}
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            {hasActiveFilters
              ? 'Try adjusting your search query, status pill, or payment method filter.'
              : 'Orders placed by customers on your storefront will appear here.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors"
            >
              <span>Clear Filters</span>
            </button>
          )}
        </div>
      )}

      {/* Orders Table (Desktop) & Cards (Mobile) */}
      {!loading && !error && orders.length > 0 && (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-5">Order Code</th>
                    <th className="py-3.5 px-5">Customer</th>
                    <th className="py-3.5 px-5">Payment</th>
                    <th className="py-3.5 px-5">Total</th>
                    <th className="py-3.5 px-5">Status</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {orders.map((order) => {
                    const itemCount = Array.isArray(order.order_items)
                      ? order.order_items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0)
                      : 0;

                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-4 px-5 align-middle">
                          <p className="font-mono font-bold text-slate-900">{order.order_code}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {formatOrderDate(order.created_at)}
                          </p>
                        </td>
                        <td className="py-4 px-5 align-middle">
                          <p className="font-semibold text-slate-900">{order.customer_name}</p>
                          <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                            {order.customer_whatsapp}
                          </p>
                        </td>
                        <td className="py-4 px-5 align-middle">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-50 text-slate-700 border border-slate-200">
                            <CreditCard className="w-3 h-3 text-indigo-600" />
                            <span>{getPaymentMethodLabel(order.payment_method)}</span>
                          </span>
                        </td>
                        <td className="py-4 px-5 align-middle">
                          <p className="font-bold text-slate-900 tabular-nums">
                            {formatIDR(order.total_amount)}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {itemCount} {itemCount === 1 ? 'item' : 'items'}
                          </p>
                        </td>
                        <td className="py-4 px-5 align-middle">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide border ${getOrderStatusBadgeClass(
                              order.status
                            )}`}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td className="py-4 px-5 align-middle text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View &amp; Update</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-3">
            {orders.map((order) => {
              const itemCount = Array.isArray(order.order_items)
                ? order.order_items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0)
                : 0;

              return (
                <article
                  key={order.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono font-bold text-slate-900">
                        {order.order_code}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {formatOrderDate(order.created_at)}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border ${getOrderStatusBadgeClass(
                        order.status
                      )}`}
                    >
                      {order.status}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                    <div>
                      <p className="font-semibold text-slate-900">{order.customer_name}</p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {order.customer_whatsapp}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-50 text-slate-700 border border-slate-200">
                      <CreditCard className="w-3 h-3 text-indigo-600" />
                      <span>{getPaymentMethodLabel(order.payment_method)}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div>
                      <p className="text-sm font-bold text-slate-900 tabular-nums">
                        {formatIDR(order.total_amount)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {itemCount} {itemCount === 1 ? 'item' : 'items'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(order)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View &amp; Update</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 px-5 py-3.5 shadow-xs">
              <p className="text-xs text-slate-600">
                Page <strong className="text-slate-900">{pagination.page}</strong> of{' '}
                <strong className="text-slate-900">{pagination.totalPages}</strong>{' '}
                <span className="text-slate-400">({pagination.total} total orders)</span>
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Order Detail & Status Update Drawer */}
      <OrderDetailModal
        tenantId={tenantId}
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onOrderUpdated={handleOrderUpdated}
      />

      {/* Toast Feedback */}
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
