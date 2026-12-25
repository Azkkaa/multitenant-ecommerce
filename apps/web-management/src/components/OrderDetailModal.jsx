import React, { useState, useEffect } from 'react';
import {
  X,
  Package,
  Truck,
  MapPin,
  User,
  MessageSquare,
  ExternalLink,
  CreditCard,
  Calendar,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  XCircle
} from 'lucide-react';
import { managementApi } from '../lib/api.js';
import { formatIDR } from '../lib/format.js';

const ORDER_DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short'
});

const STATUS_BADGE_STYLES = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  paid: 'bg-blue-50 text-blue-700 border-blue-200',
  shipped: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200'
};

const PAYMENT_METHOD_LABELS = {
  QRIS: 'QRIS',
  BANK_TRANSFER: 'Bank Transfer',
  COD: 'COD'
};

const COURIER_LABELS = {
  JNE: 'JNE Regular',
  JNT: 'J&T Express',
  SICEPAT: 'SiCepat REG',
  INSTANT: 'Instant Delivery'
};

const PRIMARY_ACTIONS = {
  paid: {
    label: 'Mark as Paid',
    className: 'bg-blue-600 hover:bg-blue-700 text-white'
  },
  shipped: {
    label: 'Mark as Shipped',
    className: 'bg-indigo-600 hover:bg-indigo-700 text-white'
  },
  completed: {
    label: 'Mark as Completed',
    className: 'bg-emerald-600 hover:bg-emerald-700 text-white'
  }
};

export function formatOrderDate(dateStr) {
  if (!dateStr) return '—';
  try {
    return ORDER_DATE_FORMATTER.format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}

export function getOrderStatusBadgeClass(status) {
  return (
    STATUS_BADGE_STYLES[(status || '').toLowerCase()] ||
    'bg-slate-100 text-slate-700 border-slate-200'
  );
}

export function getPaymentMethodLabel(method) {
  return PAYMENT_METHOD_LABELS[method] || method || '—';
}

function toWhatsAppDigits(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

function getAllowedNextStatuses(currentStatus, paymentMethod) {
  switch (currentStatus) {
    case 'pending':
      return paymentMethod === 'COD'
        ? ['paid', 'shipped', 'cancelled']
        : ['paid', 'cancelled'];
    case 'paid':
      return ['shipped', 'cancelled'];
    case 'shipped':
      return ['completed', 'cancelled'];
    case 'completed':
    case 'cancelled':
    default:
      return [];
  }
}

function ItemThumbnail({ src, alt }) {
  const [broken, setBroken] = useState(false);

  if (!src || broken) {
    return (
      <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center flex-shrink-0">
        <Package className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt || ''}
      onError={() => setBroken(true)}
      className="w-11 h-11 rounded-lg object-cover border border-slate-200 flex-shrink-0 bg-slate-50"
      loading="lazy"
    />
  );
}

export default function OrderDetailModal({ tenantId, order, onClose, onOrderUpdated }) {
  const [updatingStatus, setUpdatingStatus] = useState(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    setUpdatingStatus(null);
    setConfirmingCancel(false);
    setErrorMessage('');
  }, [order?.id, order?.status]);

  useEffect(() => {
    if (!order) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !updatingStatus) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [order, updatingStatus, onClose]);

  if (!order) return null;

  const allowedNext = getAllowedNextStatuses(order.status, order.payment_method);
  const primaryNextStatuses = allowedNext.filter((s) => s !== 'cancelled');
  const canCancel = allowedNext.includes('cancelled');
  const isTerminal = allowedNext.length === 0;

  const waDigits = toWhatsAppDigits(order.customer_whatsapp);
  const orderItems = Array.isArray(order.order_items) ? order.order_items : [];

  const handleStatusChange = async (nextStatus) => {
    if (!tenantId || updatingStatus) return;

    setErrorMessage('');
    setUpdatingStatus(nextStatus);

    try {
      const result = await managementApi(
        `/api/tenants/${tenantId}/orders/${order.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus })
        }
      );

      setConfirmingCancel(false);
      onOrderUpdated(result?.data || { ...order, status: nextStatus }, nextStatus);
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to update order status. Please try again.');
    } finally {
      setUpdatingStatus(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={() => {
          if (!updatingStatus) onClose();
        }}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-detail-title"
        className="relative z-10 w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col"
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="order-detail-title"
                className="text-base font-mono font-bold text-slate-900"
              >
                {order.order_code}
              </h2>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide border ${getOrderStatusBadgeClass(
                  order.status
                )}`}
              >
                {order.status}
              </span>
              {order.payment_method && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white text-slate-700 border border-slate-200">
                  <CreditCard className="w-3 h-3 text-indigo-600" />
                  <span>{getPaymentMethodLabel(order.payment_method)}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{formatOrderDate(order.created_at)}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(updatingStatus)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 transition-colors disabled:opacity-50"
            aria-label="Close order details"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Customer & Shipping Section */}
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Customer &amp; Shipping
              </span>
              {waDigits && (
                <a
                  href={`https://wa.me/${waDigits}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>Chat via WhatsApp</span>
                  <ExternalLink className="w-3 h-3 opacity-70" />
                </a>
              )}
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="flex items-start gap-2.5">
                <User className="w-4 h-4 text-slate-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">{order.customer_name}</p>
                  <p className="text-slate-500 font-mono mt-0.5">{order.customer_whatsapp}</p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Truck className="w-4 h-4 text-slate-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900">
                    {COURIER_LABELS[order.courier] || order.courier}
                  </p>
                  <p className="text-slate-500">Shipping Courier</p>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-slate-400 flex-shrink-0 mt-0.5" />
                <p className="text-slate-700 leading-relaxed">{order.shipping_address}</p>
              </div>
            </div>
          </section>

          {/* Itemized Products */}
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Order Items ({orderItems.length})
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {orderItems.map((item) => {
                const name = item.products?.name || 'Storefront Product';
                const imageUrl = item.products?.image_url || '';
                const qty = Number(item.quantity) || 0;
                const unitPrice = Number(item.unit_price) || 0;
                const lineTotal =
                  item.total_price !== undefined && item.total_price !== null
                    ? Number(item.total_price)
                    : qty * unitPrice;

                return (
                  <div key={item.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ItemThumbnail src={imageUrl} alt={name} />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{name}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {qty} &times; {formatIDR(unitPrice)}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-900 flex-shrink-0 tabular-nums">
                      {formatIDR(lineTotal)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Price Summary */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {formatIDR(order.subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Shipping ({COURIER_LABELS[order.courier] || order.courier})</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {formatIDR(order.shipping_cost)}
                </span>
              </div>
              <div className="flex items-center justify-between text-sm font-extrabold text-slate-900 pt-2 border-t border-slate-200">
                <span>Total Amount</span>
                <span className="text-indigo-700 tabular-nums">
                  {formatIDR(order.total_amount)}
                </span>
              </div>
            </div>
          </section>

          {/* Status Update Controls */}
          <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Fulfillment Status
              </span>
            </div>

            <div className="p-4 space-y-4">
              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {isTerminal ? (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  {order.status === 'completed' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  )}
                  <span>
                    This order is <strong className="text-slate-900">{order.status}</strong>{' '}
                    (terminal state) and can no longer be transitioned.
                  </span>
                </div>
              ) : (
                <>
                  {primaryNextStatuses.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {primaryNextStatuses.map((nextStatus) => {
                        const action = PRIMARY_ACTIONS[nextStatus];
                        const isBusy = updatingStatus === nextStatus;
                        return (
                          <button
                            key={nextStatus}
                            type="button"
                            disabled={Boolean(updatingStatus)}
                            onClick={() => handleStatusChange(nextStatus)}
                            className={`flex-1 min-w-[140px] py-2.5 px-4 rounded-xl text-xs font-semibold shadow-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-55 disabled:cursor-not-allowed ${action.className}`}
                          >
                            {isBusy ? (
                              <>
                                <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                <span>Updating...</span>
                              </>
                            ) : (
                              <span>{action.label}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {canCancel && (
                    <div className="pt-3 border-t border-slate-100">
                      {confirmingCancel ? (
                        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-3">
                          <div className="flex items-start gap-2 text-xs text-rose-800">
                            <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                            <span>
                              Cancel order <strong className="font-mono">{order.order_code}</strong>?
                              This cannot be undone.
                            </span>
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={Boolean(updatingStatus)}
                              onClick={() => setConfirmingCancel(false)}
                              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50"
                            >
                              Keep Order
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(updatingStatus)}
                              onClick={() => handleStatusChange('cancelled')}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60"
                            >
                              {updatingStatus === 'cancelled' ? (
                                <>
                                  <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                  <span>Cancelling...</span>
                                </>
                              ) : (
                                <span>Confirm Cancel</span>
                              )}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(updatingStatus)}
                          onClick={() => setConfirmingCancel(true)}
                          className="w-full py-2 px-4 rounded-xl text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors disabled:opacity-50"
                        >
                          Cancel Order
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
