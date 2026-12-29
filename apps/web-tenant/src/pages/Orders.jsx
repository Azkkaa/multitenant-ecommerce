import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  Truck,
  ShoppingBag,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Calendar,
  CreditCard,
  ExternalLink,
  CheckCircle2,
  LogIn,
  UserPlus,
  Search
} from 'lucide-react';
import { useTenant } from '../context/TenantContext.jsx';
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx';
import { apiRequest, ApiError } from '../lib/api.js';
import { formatIDR } from '../lib/format.js';
import { loadMidtransSnap } from '../lib/midtrans.js';
import { getGuestOrderCodes } from '../lib/guestOrders.js';

const ORDER_DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short'
});

const STATUS_STYLES = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  paid: 'bg-sky-50 text-sky-700 border-sky-200',
  shipped: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200'
};

const COURIER_LABELS = {
  JNE: 'JNE Regular',
  JNT: 'J&T Express',
  SICEPAT: 'SiCepat REG',
  INSTANT: 'Instant Delivery'
};

const PAYMENT_METHOD_LABELS = {
  QRIS: 'QRIS',
  EWALLET: 'E-Wallet',
  BANK_TRANSFER: 'Bank Transfer'
};

const PAYMENT_STATUS_BADGES = {
  pending: {
    label: 'Waiting Payment',
    className: 'bg-amber-50 text-amber-700 border-amber-200'
  },
  paid: {
    label: 'Paid',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  },
  expired: {
    label: 'Expired',
    className: 'bg-slate-100 text-slate-600 border-slate-200'
  },
  failed: {
    label: 'Payment Failed',
    className: 'bg-rose-50 text-rose-700 border-rose-200'
  }
};

function formatOrderDate(dateStr) {
  if (!dateStr) return '-';
  try {
    return ORDER_DATE_FORMATTER.format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}

function OrderItemThumbnail({ src, alt }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-12 h-12 rounded-lg bg-[var(--surface-tint)] border border-[var(--border-tint)] flex items-center justify-center flex-shrink-0 text-[var(--color-primary)]">
        <Package className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt || ''}
      onError={() => setFailed(true)}
      className="w-12 h-12 rounded-lg object-cover border border-[var(--border-tint)] flex-shrink-0"
    />
  );
}

function OrdersSkeleton() {
  return (
    <div className="space-y-4">
      {[1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="bg-white rounded-2xl border border-[var(--border-tint)] p-6 shadow-xs animate-pulse"
        >
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-2">
              <div className="h-4 w-40 bg-slate-200 rounded" />
              <div className="h-3 w-28 bg-slate-100 rounded" />
            </div>
            <div className="h-6 w-20 bg-slate-200 rounded-full" />
          </div>
          <div className="py-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-lg bg-slate-200" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-48 bg-slate-200 rounded" />
                <div className="h-3 w-28 bg-slate-100 rounded" />
              </div>
              <div className="h-4 w-20 bg-slate-200 rounded" />
            </div>
          </div>
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            <div className="h-3.5 w-36 bg-slate-100 rounded" />
            <div className="h-5 w-28 bg-slate-200 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Orders() {
  const { tenant } = useTenant();
  const { customer, authLoading, logout, getAccessToken } = useCustomerAuth();

  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 0 });
  const [hasGuestCodes, setHasGuestCodes] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [payingOrderId, setPayingOrderId] = useState(null);
  const [paymentNotice, setPaymentNotice] = useState(null);

  const fetchAuthenticatedOrders = useCallback(
    async (targetPage) => {
      const token = getAccessToken();
      if (!token) return;

      setLoading(true);
      setError(null);

      try {
        const result = await apiRequest(`/api/storefront/orders?page=${targetPage}&limit=10`, {
          method: 'GET',
          accessToken: token
        });

        setOrders(Array.isArray(result?.data) ? result.data : []);
        setPagination(
          result?.pagination || {
            page: targetPage,
            limit: 10,
            total: 0,
            totalPages: 0
          }
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          logout();
          return;
        }
        setError(err?.message || 'Failed to load your order history.');
      } finally {
        setLoading(false);
      }
    },
    [getAccessToken, logout]
  );

  const fetchGuestOrders = useCallback(async () => {
    const guestOrderCodes = getGuestOrderCodes();
    setHasGuestCodes(guestOrderCodes.length > 0);

    if (guestOrderCodes.length === 0) {
      setOrders([]);
      setPagination({ page: 1, limit: 10, total: 0, totalPages: 0 });
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await apiRequest('/api/storefront/orders/guest-lookup', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ orderCodes: guestOrderCodes })
      });

      const list = Array.isArray(result?.data) ? result.data : [];
      setOrders(list);
      setPagination({ page: 1, limit: 20, total: list.length, totalPages: 1 });
    } catch (err) {
      setError(err?.message || 'Failed to load temporary guest orders.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshOrders = useCallback(() => {
    if (customer) {
      fetchAuthenticatedOrders(page);
    } else {
      fetchGuestOrders();
    }
  }, [customer, page, fetchAuthenticatedOrders, fetchGuestOrders]);

  useEffect(() => {
    if (authLoading || !tenant) return;

    if (customer) {
      setHasGuestCodes(false);
      fetchAuthenticatedOrders(page);
    } else {
      fetchGuestOrders();
    }
  }, [authLoading, tenant, customer, page, fetchAuthenticatedOrders, fetchGuestOrders]);

  const handlePayNow = async (order) => {
    setPaymentNotice(null);

    if (!order.snap_token) {
      if (order.snap_redirect_url) {
        window.open(order.snap_redirect_url, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    setPayingOrderId(order.id);
    try {
      const snap = await loadMidtransSnap();
      snap.pay(order.snap_token, {
        onSuccess: () => {
          setPaymentNotice({
            type: 'success',
            message: `Payment submitted for ${order.order_code}. We are confirming your payment automatically.`
          });
          refreshOrders();
        },
        onPending: () => {
          setPaymentNotice({
            type: 'info',
            message: `Waiting for payment on ${order.order_code}. Complete your transfer or scan QRIS before it expires.`
          });
          refreshOrders();
        },
        onError: () => {
          setPaymentNotice({
            type: 'error',
            message: `Payment attempt failed for ${order.order_code}. Please try again.`
          });
        },
        onClose: () => {}
      });
    } catch {
      if (order.snap_redirect_url) {
        window.open(order.snap_redirect_url, '_blank', 'noopener,noreferrer');
      } else {
        setPaymentNotice({
          type: 'error',
          message: 'Unable to open payment popup. Please disable adblockers and try again.'
        });
      }
    } finally {
      setPayingOrderId(null);
    }
  };

  if (!tenant) return null;

  const isGuestMode = !authLoading && !customer;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[var(--surface-tint-strong)] text-[var(--color-primary)] border border-[var(--border-tint)]">
            <Package className="w-3.5 h-3.5" />
            <span>{tenant.storeName}</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-2">
            My Orders
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Viewing your orders placed at <span className="font-semibold text-slate-700">{tenant.storeName}</span>.
          </p>
        </div>

        {!authLoading && !loading && (customer || hasGuestCodes) && (
          <button
            type="button"
            onClick={refreshOrders}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] transition-colors shadow-2xs"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[var(--color-primary)]" />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {/* Guest Temporary Storage Warning Banner */}
      {isGuestMode && hasGuestCodes && (
        <div
          role="alert"
          className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5 text-amber-950 space-y-3 shadow-2xs"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm font-medium leading-relaxed text-amber-900">
              Riwayat pesanan ini bersifat sementara (tersimpan di browser lokal) dan dapat hilang
              jika cache browser dihapus. Login atau daftar akun untuk menyimpan pesanan ini secara
              permanen.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 pl-8">
            <Link
              to="/login"
              state={{ from: '/orders' }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Login</span>
            </Link>
            <Link
              to="/register"
              state={{ from: '/orders' }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100/70 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Daftar</span>
            </Link>
          </div>
        </div>
      )}

      {/* Payment Feedback Notice */}
      {paymentNotice && (
        <div
          role="status"
          className={`mb-6 flex items-start gap-3 p-4 rounded-xl border text-xs sm:text-sm ${
            paymentNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : paymentNotice.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {paymentNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
          ) : (
            <AlertCircle
              className={`w-4 h-4 flex-shrink-0 mt-0.5 ${
                paymentNotice.type === 'error' ? 'text-rose-600' : 'text-amber-600'
              }`}
            />
          )}
          <span className="font-medium">{paymentNotice.message}</span>
        </div>
      )}

      {/* Loading State */}
      {(authLoading || loading) && <OrdersSkeleton />}

      {/* Error State */}
      {!authLoading && !loading && error && (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Unable to load orders</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{error}</p>
          <button
            type="button"
            onClick={refreshOrders}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      )}

      {/* Guest with no local orders: Sign-in Prompt */}
      {isGuestMode && !loading && !error && !hasGuestCodes && (
        <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-10 sm:p-12 text-center shadow-xs">
          <div className="w-16 h-16 rounded-2xl bg-[var(--surface-tint)] text-[var(--color-primary)] flex items-center justify-center mx-auto mb-4 border border-[var(--border-tint)]">
            <LogIn className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">Sign in to view your orders</h2>
          <p className="text-sm text-slate-500 mt-2 max-w-sm mx-auto">
            Sign in to your {tenant.storeName} account to track order statuses, resume pending
            payments, and view your full purchase history.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/login"
              state={{ from: '/orders' }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </Link>
            <Link
              to="/register"
              state={{ from: '/orders' }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-slate-700 bg-[var(--surface-tint)] hover:bg-[var(--surface-tint-strong)] border border-[var(--border-tint)] transition-colors"
            >
              <UserPlus className="w-4 h-4" />
              <span>Create Account</span>
            </Link>
          </div>
        </div>
      )}

      {/* Empty State (Authenticated or Guest Lookup Returned Empty) */}
      {!authLoading && !loading && !error && (customer || hasGuestCodes) && orders.length === 0 && (
        <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-10 sm:p-12 text-center shadow-xs">
          <div className="w-16 h-16 rounded-2xl bg-[var(--surface-tint)] text-[var(--color-primary)] flex items-center justify-center mx-auto mb-4 border border-[var(--border-tint)]">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">No orders yet</h2>
          <p className="text-sm text-slate-500 mt-2 max-w-sm mx-auto">
            You haven&apos;t placed any orders at {tenant.storeName} yet. Browse our catalog to get started.
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Start Shopping</span>
          </Link>
        </div>
      )}

      {/* Order Cards */}
      {!authLoading && !loading && !error && orders.length > 0 && (
        <>
          <div className="space-y-5">
            {orders.map((order) => {
              const statusKey = (order.status || 'pending').toLowerCase();
              const statusClass =
                STATUS_STYLES[statusKey] || 'bg-slate-100 text-slate-700 border-slate-200';
              const paymentStatusKey = (order.payment_status || '').toLowerCase();
              const paymentStatusBadge = PAYMENT_STATUS_BADGES[paymentStatusKey] || null;
              const canResumePayment =
                statusKey === 'pending' &&
                Boolean(order.snap_token || order.snap_redirect_url);
              const isOpeningThisOrder = payingOrderId === order.id;
              const orderItems = Array.isArray(order.order_items) ? order.order_items : [];

              return (
                <article
                  key={order.id}
                  className="bg-white rounded-2xl border border-[var(--border-tint)] shadow-xs overflow-hidden"
                >
                  {/* Card Header */}
                  <div className="px-5 sm:px-6 py-4 bg-[var(--surface-tint)] border-b border-[var(--border-tint)] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      {isGuestMode ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/track/${encodeURIComponent(order.order_code)}`}
                            className="text-sm font-mono font-bold text-slate-900 hover:text-[var(--color-primary)] hover:underline transition-colors"
                          >
                            {order.order_code}
                          </Link>
                          <Link
                            to={`/track/${encodeURIComponent(order.order_code)}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white text-[var(--color-primary)] border border-[var(--border-tint)] hover:bg-[var(--surface-tint-strong)] transition-colors"
                          >
                            <Search className="w-3 h-3" />
                            <span>Lacak</span>
                          </Link>
                        </div>
                      ) : (
                        <p className="text-sm font-mono font-bold text-slate-900">
                          {order.order_code}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                        <span>{formatOrderDate(order.created_at)}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {order.payment_method && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-white text-slate-700 border border-[var(--border-tint)]">
                          <CreditCard className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                          <span>
                            {PAYMENT_METHOD_LABELS[order.payment_method] || order.payment_method}
                          </span>
                        </span>
                      )}

                      {paymentStatusBadge && (
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border ${paymentStatusBadge.className}`}
                        >
                          {paymentStatusBadge.label}
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide border ${statusClass}`}
                      >
                        {order.status || 'pending'}
                      </span>
                    </div>
                  </div>

                  {/* Line Items (shown when returned for authenticated orders) */}
                  {orderItems.length > 0 && (
                    <div className="divide-y divide-[var(--border-tint)] px-5 sm:px-6">
                      {orderItems.map((item) => {
                        const productName = item.products?.name || 'Storefront Item';
                        const productImage = item.products?.image_url || '';
                        const unitPrice = Number(item.unit_price) || 0;
                        const qty = Number(item.quantity) || 0;

                        return (
                          <div
                            key={item.id}
                            className="py-4 flex items-center justify-between gap-4"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <OrderItemThumbnail src={productImage} alt={productName} />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 truncate">
                                  {productName}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                  {qty} &times; {formatIDR(unitPrice)}
                                </p>
                              </div>
                            </div>

                            <span className="text-sm font-bold text-slate-900 flex-shrink-0">
                              {formatIDR(qty * unitPrice)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Footer Summary */}
                  <div className="px-5 sm:px-6 py-4 bg-[var(--surface-page)] border-t border-[var(--border-tint)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                        <Truck className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                        <span>{COURIER_LABELS[order.courier] || order.courier}</span>
                      </span>
                      <span className="text-slate-400">&bull;</span>
                      <span>
                        Shipping:{' '}
                        <strong className="text-slate-800">
                          {formatIDR(order.shipping_cost)}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-slate-500">Total</span>
                        <span className="text-base font-extrabold text-[var(--color-primary)]">
                          {formatIDR(order.total_amount)}
                        </span>
                      </div>

                      {canResumePayment && (
                        <button
                          type="button"
                          disabled={isOpeningThisOrder}
                          onClick={() => handlePayNow(order)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 disabled:opacity-60 transition-all shadow-xs"
                        >
                          {isOpeningThisOrder ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Opening...</span>
                            </>
                          ) : (
                            <>
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>Pay Now</span>
                              {!order.snap_token && order.snap_redirect_url && (
                                <ExternalLink className="w-3 h-3 opacity-80" />
                              )}
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 bg-white rounded-xl border border-[var(--border-tint)] px-5 py-3.5 shadow-2xs">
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
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
