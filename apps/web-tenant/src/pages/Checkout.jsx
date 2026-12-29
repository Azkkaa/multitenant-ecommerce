import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Truck,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Check,
  ShoppingBag,
  ExternalLink,
  MessageSquare,
  AlertCircle,
  AlertTriangle,
  Package,
  QrCode,
  Wallet,
  Landmark,
  CreditCard,
  Lock,
  LogIn,
  Clock,
  RefreshCw,
  Search
} from 'lucide-react';
import { useTenant } from '../context/TenantContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx';
import { formatIDR } from '../lib/format.js';
import { apiRequest } from '../lib/api.js';
import { loadMidtransSnap } from '../lib/midtrans.js';
import { addGuestOrderCode } from '../lib/guestOrders.js';

const PAYMENT_METHODS = [
  {
    id: 'QRIS',
    label: 'QRIS',
    description: 'Scan QR dari semua aplikasi bank & e-wallet',
    icon: QrCode
  },
  {
    id: 'EWALLET',
    label: 'E-Wallet',
    description: 'GoPay, ShopeePay',
    icon: Wallet
  },
  {
    id: 'BANK_TRANSFER',
    label: 'Transfer Bank (Virtual Account)',
    description: 'BCA, BNI, BRI, Mandiri, Permata',
    icon: Landmark
  }
];

function getPaymentMethodInfo(methodId) {
  return (
    PAYMENT_METHODS.find((m) => m.id === methodId) || {
      id: methodId || 'QRIS',
      label: methodId || 'QRIS',
      description: ''
    }
  );
}

/**
 * Validates Indonesian WhatsApp phone numbers (matches backend regex)
 */
function isValidIndonesianPhone(phone) {
  if (!phone || typeof phone !== 'string') return false;
  const cleaned = phone.replace(/[\s-]/g, '');
  return /^(\+62|62|0)8[1-9][0-9]{6,10}$/.test(cleaned);
}

/**
 * Sanitizes phone input allowing only digits, spaces, hyphens, and leading plus sign
 */
function sanitizePhoneInput(val) {
  return val.replace(/[^0-9+\s-]/g, '');
}

const GUEST_MAX_TOTAL_AMOUNT = 300000;
const GUEST_MAX_TOTAL_ITEMS = 3;
const GUEST_AUTH_ERROR_CODES = new Set([
  'GUEST_LIMIT_EXCEEDED',
  'GUEST_RATE_LIMITED'
]);

const BACKEND_FIELD_MAP = {
  customerName: 'fullName',
  customerWhatsapp: 'phone',
  shippingAddress: 'address'
};

export default function Checkout() {
  const { tenant } = useTenant();
  const { items, totalItems, subtotal, clearCart } = useCart();
  const { customer, getAccessToken } = useCustomerAuth();
  const navigate = useNavigate();

  // Form State
  const [formData, setFormData] = useState({
    fullName: '',
    phone: '',
    address: '',
    paymentMethod: 'QRIS',
    notes: ''
  });
  const hasEditedNameRef = useRef(false);
  const hasEditedPhoneRef = useRef(false);

  // Merchant Shipping Methods State
  const [shippingMethods, setShippingMethods] = useState([]);
  const [selectedShippingMethodId, setSelectedShippingMethodId] = useState('');
  const [shippingLoading, setShippingLoading] = useState(true);
  const [shippingError, setShippingError] = useState(null);

  const [touched, setTouched] = useState({});
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [paymentState, setPaymentState] = useState(null);
  const [snapFallback, setSnapFallback] = useState(false);
  const [isOpeningSnap, setIsOpeningSnap] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState(false);

  const fetchShippingMethods = useCallback(async () => {
    setShippingLoading(true);
    setShippingError(null);

    try {
      const result = await apiRequest('/api/storefront/shipping-methods', {
        method: 'GET',
        skipAuth: true
      });
      const methods = Array.isArray(result?.data) ? result.data : [];
      setShippingMethods(methods);
      setSelectedShippingMethodId((prev) => {
        if (prev && methods.some((m) => m.id === prev)) {
          return prev;
        }
        return methods[0]?.id || '';
      });
    } catch (err) {
      setShippingMethods([]);
      setSelectedShippingMethodId('');
      setShippingError(err?.message || 'Gagal memuat metode pengiriman.');
    } finally {
      setShippingLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tenant?.tenantId) {
      fetchShippingMethods();
    }
  }, [tenant?.tenantId, fetchShippingMethods]);

  // Pre-fill full name from authenticated customer profile if user hasn't typed a custom value
  useEffect(() => {
    if (customer?.fullName && !hasEditedNameRef.current) {
      setFormData((prev) =>
        prev.fullName ? prev : { ...prev, fullName: customer.fullName }
      );
    }
  }, [customer?.fullName]);

  // Pre-fill verified WhatsApp phone number if user hasn't typed a custom value
  useEffect(() => {
    if (customer?.phoneVerified && customer?.phone && !hasEditedPhoneRef.current) {
      setFormData((prev) =>
        prev.phone ? prev : { ...prev, phone: customer.phone }
      );
    }
  }, [customer?.phoneVerified, customer?.phone]);

  // Selected shipping method calculation
  const selectedShippingMethod =
    shippingMethods.find((m) => m.id === selectedShippingMethodId) || null;
  const shippingCost =
    items.length > 0 && selectedShippingMethod ? Number(selectedShippingMethod.cost) || 0 : 0;
  const grandTotal = subtotal + shippingCost;

  // Field-level validation
  const validateField = (name, value) => {
    switch (name) {
      case 'fullName': {
        const trimmed = value.trim();
        if (!trimmed) return 'Full name is required';
        if (trimmed.length < 2) return 'Full name must be at least 2 characters';
        if (trimmed.length > 100) return 'Full name cannot exceed 100 characters';
        if (!/^[a-zA-Z\s.'-]+$/.test(trimmed)) return 'Name contains invalid characters';
        return null;
      }
      case 'phone': {
        const trimmed = value.trim();
        if (!trimmed) return 'WhatsApp phone number is required';
        if (!isValidIndonesianPhone(trimmed)) {
          return 'Enter a valid WhatsApp number (e.g. 081234567890 or +6281234567890)';
        }
        return null;
      }
      case 'address': {
        const trimmed = value.trim();
        if (!trimmed) return 'Delivery address is required';
        if (trimmed.length < 10) {
          return 'Please provide a full delivery address including street, district, and city';
        }
        if (trimmed.length > 500) {
          return 'Delivery address cannot exceed 500 characters';
        }
        return null;
      }
      default:
        return null;
    }
  };

  // Determine overall form validity for submit button state
  const isFormValid = useMemo(() => {
    const nameErr = validateField('fullName', formData.fullName);
    const phoneErr = validateField('phone', formData.phone);
    const addressErr = validateField('address', formData.address);
    return !nameErr && !phoneErr && !addressErr;
  }, [formData.fullName, formData.phone, formData.address]);

  if (!tenant) return null;

  // Handle Input Changes with live sanitization
  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'fullName') {
      hasEditedNameRef.current = true;
    } else if (name === 'phone') {
      hasEditedPhoneRef.current = true;
    }
    const sanitizedVal = name === 'phone' ? sanitizePhoneInput(value) : value;

    setFormData((prev) => ({ ...prev, [name]: sanitizedVal }));
    if (submitError) setSubmitError(null);

    if (touched[name]) {
      const err = validateField(name, sanitizedVal);
      setErrors((prev) => ({ ...prev, [name]: err }));
    }
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    const err = validateField(name, value);
    setErrors((prev) => ({ ...prev, [name]: err }));
  };

  const openSnapPayment = async (snapToken) => {
    if (!snapToken) return;

    setIsOpeningSnap(true);
    setSnapFallback(false);

    try {
      const snap = await loadMidtransSnap();
      snap.pay(snapToken, {
        onSuccess: () => {
          setPaymentState('submitted');
        },
        onPending: () => {
          setPaymentState('pending');
        },
        onError: () => {
          setPaymentState('error');
        },
        onClose: () => {
          setPaymentState((prev) => (prev === 'submitted' ? 'submitted' : 'pending'));
        }
      });
    } catch {
      setSnapFallback(true);
      setPaymentState('pending');
    } finally {
      setIsOpeningSnap(false);
    }
  };

  // Handle Real Backend Checkout Submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError(null);

    // Mark all required fields as touched
    setTouched({ fullName: true, phone: true, address: true });

    const nameErr = validateField('fullName', formData.fullName);
    const phoneErr = validateField('phone', formData.phone);
    const addressErr = validateField('address', formData.address);

    if (nameErr || phoneErr || addressErr || items.length === 0 || !selectedShippingMethod) {
      setErrors({ fullName: nameErr, phone: phoneErr, address: addressErr });
      return;
    }

    const sanitizedCustomer = {
      fullName: formData.fullName.trim(),
      phone: formData.phone.trim().replace(/[\s-]/g, ''),
      address: formData.address.trim(),
      notes: formData.notes.trim()
    };

    const payload = {
      customerName: sanitizedCustomer.fullName,
      customerWhatsapp: sanitizedCustomer.phone,
      shippingAddress: sanitizedCustomer.address,
      shippingMethodId: selectedShippingMethodId,
      paymentMethod: formData.paymentMethod,
      items: items.map((item) => ({
        productId: item.id,
        quantity: item.quantity
      }))
    };

    setIsSubmitting(true);

    try {
      const accessToken = getAccessToken();
      const result = await apiRequest('/api/storefront/checkout', {
        method: 'POST',
        accessToken,
        body: JSON.stringify(payload)
      });

      const authoritativeTotal = Number(result?.totalAmount ?? grandTotal);
      const resolvedPaymentMethod = result?.paymentMethod || formData.paymentMethod;
      const snapToken = result?.snapToken || null;
      const snapRedirectUrl = result?.snapRedirectUrl || null;

      const orderReceipt = {
        orderId: result.orderCode,
        orderCode: result.orderCode,
        status: result.status || 'pending',
        paymentStatus: result?.paymentStatus || 'pending',
        snapToken,
        snapRedirectUrl,
        date: new Date().toLocaleDateString('id-ID', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        }),
        customer: sanitizedCustomer,
        shippingMethod: selectedShippingMethod,
        items: [...items],
        subtotal,
        shippingCost,
        grandTotal: authoritativeTotal,
        totalAmount: authoritativeTotal,
        paymentMethod: resolvedPaymentMethod
      };

      if (!customer && result?.orderCode) {
        addGuestOrderCode(result.orderCode);
      }

      setConfirmedOrder(orderReceipt);
      clearCart();

      if (snapToken) {
        setPaymentState('pending');
        await openSnapPayment(snapToken);
      } else {
        setPaymentState(null);
      }
    } catch (err) {
      // Map field-level Zod validation errors from backend if provided
      if (Array.isArray(err?.details)) {
        const nextFieldErrors = {};
        const nextTouched = {};
        for (const detail of err.details) {
          const uiField = BACKEND_FIELD_MAP[detail.field];
          if (uiField) {
            nextFieldErrors[uiField] = detail.message;
            nextTouched[uiField] = true;
          }
        }
        if (Object.keys(nextFieldErrors).length > 0) {
          setErrors((prev) => ({ ...prev, ...nextFieldErrors }));
          setTouched((prev) => ({ ...prev, ...nextTouched }));
        }
      }

      setSubmitError({
        message:
          err?.message || 'Failed to place order. Please review your details and try again.',
        code: err?.data?.code || null
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyOrderId = () => {
    if (!confirmedOrder) return;
    navigator.clipboard.writeText(confirmedOrder.orderId);
    setCopiedOrderId(true);
    setTimeout(() => setCopiedOrderId(false), 2000);
  };

  // ==========================================
  // VIEW: ORDER CONFIRMED / PAYMENT RECEIPT VIEW
  // ==========================================
  if (confirmedOrder) {
    const isSnapOrder = Boolean(confirmedOrder.snapToken);

    const whatsappMessage = encodeURIComponent(
      `Halo ${tenant.storeName}, saya telah membuat pesanan dengan nomor ${confirmedOrder.orderId} senilai ${formatIDR(
        confirmedOrder.grandTotal
      )}. Mohon informasi status pengirimannya. Terima kasih!`
    );

    let bannerBadge = `Order Confirmed • ${confirmedOrder.status}`;
    let bannerTitle = 'Thank You for Your Order!';
    let bannerSubtitle = (
      <>
        Your order has been recorded with{' '}
        <strong className="text-slate-900">{tenant.storeName}</strong>.
      </>
    );
    let bannerIconBg = 'bg-[var(--color-primary)]';
    let BannerIcon = CheckCircle2;

    if (isSnapOrder) {
      if (paymentState === 'submitted') {
        bannerBadge = 'Payment Submitted';
        bannerTitle = 'Payment Submitted!';
        bannerSubtitle = 'Payment submitted! We are confirming your payment automatically.';
        bannerIconBg = 'bg-emerald-600';
        BannerIcon = CheckCircle2;
      } else if (paymentState === 'error') {
        bannerBadge = 'Payment Unsuccessful';
        bannerTitle = 'Payment Could Not Be Completed';
        bannerSubtitle =
          'Something went wrong with your payment attempt. Your order is saved—please try paying again below.';
        bannerIconBg = 'bg-rose-600';
        BannerIcon = AlertCircle;
      } else {
        bannerBadge = 'Waiting for Payment';
        bannerTitle = 'Complete Your Payment';
        bannerSubtitle =
          'Waiting for payment. Complete your transfer or scan QRIS before it expires.';
        bannerIconBg = 'bg-amber-500';
        BannerIcon = Clock;
      }
    }

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white rounded-2xl border border-[var(--border-tint)] shadow-sm overflow-hidden">
          {/* Header Banner with Warm Tinted Surface */}
          <div className="bg-[var(--surface-tint)] border-b border-[var(--border-tint)] p-6 sm:p-8 text-center">
            <div
              className={`w-16 h-16 rounded-full ${bannerIconBg} text-white flex items-center justify-center mx-auto mb-4 shadow-sm`}
            >
              <BannerIcon className="w-9 h-9" />
            </div>
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--color-primary)] bg-[var(--surface-tint-strong)] border border-[var(--border-tint)] px-3 py-1 rounded-full shadow-2xs">
              {bannerBadge}
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-3">
              {bannerTitle}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 max-w-lg mx-auto">
              {bannerSubtitle}
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-8">
            {/* Temporary Guest Order Storage Warning */}
            {!customer && (
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 p-4 sm:p-5 text-amber-950 space-y-3"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <p className="text-xs sm:text-sm font-medium leading-relaxed text-amber-900">
                    Pesanan ini hanya disimpan sementara di browser Anda. Login atau daftar akun
                    sekarang agar riwayat pesanan tersimpan permanen dan tidak hilang.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-8">
                  <Link
                    to="/login"
                    state={{ from: '/orders' }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Login</span>
                  </Link>
                  <Link
                    to="/register"
                    state={{ from: '/orders' }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100/70 transition-colors"
                  >
                    <span>Daftar Akun</span>
                  </Link>
                </div>
              </div>
            )}

            {/* Midtrans Snap Action Panel for Unpaid Online Orders */}
            {isSnapOrder && paymentState !== 'submitted' && (
              <div
                className={`rounded-xl border p-4 sm:p-5 ${
                  paymentState === 'error'
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-amber-50/70 border-amber-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p
                      className={`text-sm font-bold ${
                        paymentState === 'error' ? 'text-rose-900' : 'text-amber-950'
                      }`}
                    >
                      {snapFallback
                        ? 'Payment popup could not be opened'
                        : paymentState === 'error'
                        ? 'Retry your online payment'
                        : 'Finish paying via Midtrans'}
                    </p>
                    <p
                      className={`text-xs leading-relaxed ${
                        paymentState === 'error' ? 'text-rose-800' : 'text-amber-900'
                      }`}
                    >
                      {snapFallback
                        ? 'Your browser may have blocked the payment popup. Continue directly on the Midtrans payment page.'
                        : 'Use your order code above as reference. Your order status will update automatically once payment settles.'}
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-shrink-0">
                    {snapFallback && confirmedOrder.snapRedirectUrl ? (
                      <a
                        href={confirmedOrder.snapRedirectUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs"
                      >
                        <CreditCard className="w-4 h-4" />
                        <span>Complete Payment on Midtrans</span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                      </a>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isOpeningSnap}
                          onClick={() => openSnapPayment(confirmedOrder.snapToken)}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 disabled:opacity-60 transition-all shadow-xs"
                        >
                          {isOpeningSnap ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>Opening...</span>
                            </>
                          ) : (
                            <>
                              <CreditCard className="w-4 h-4" />
                              <span>
                                {paymentState === 'error' ? 'Pay Now' : 'Resume Payment'}
                              </span>
                            </>
                          )}
                        </button>

                        {confirmedOrder.snapRedirectUrl && (
                          <a
                            href={confirmedOrder.snapRedirectUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] transition-colors"
                          >
                            <span>Open Payment Page</span>
                            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                          </a>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Order Reference Box */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-[var(--surface-page)] border border-[var(--border-tint)]">
              <div>
                <span className="text-xs font-medium text-slate-400 block">Order Code</span>
                {!customer ? (
                  <Link
                    to={`/track/${encodeURIComponent(confirmedOrder.orderId)}`}
                    className="text-lg font-mono font-bold text-slate-900 hover:text-[var(--color-primary)] hover:underline transition-colors"
                  >
                    {confirmedOrder.orderId}
                  </Link>
                ) : (
                  <span className="text-lg font-mono font-bold text-slate-900">
                    {confirmedOrder.orderId}
                  </span>
                )}
                <span className="text-xs text-slate-500 block mt-0.5">{confirmedOrder.date}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!customer && (
                  <Link
                    to={`/track/${encodeURIComponent(confirmedOrder.orderId)}`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[var(--surface-tint)] border border-[var(--border-tint)] text-[var(--color-primary)] hover:bg-[var(--surface-tint-strong)] transition-colors shadow-2xs"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>Lacak Pesanan</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={handleCopyOrderId}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-white border border-[var(--border-tint)] text-slate-700 hover:bg-[var(--surface-tint)] active:scale-95 transition-all shadow-2xs"
                >
                  {copiedOrderId ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Order Code</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Customer & Shipping Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Shipping Recipient
                </h2>
                <div className="text-sm text-slate-800 space-y-1">
                  <p className="font-semibold text-slate-900">{confirmedOrder.customer.fullName}</p>
                  <p className="text-slate-600 font-mono text-xs">{confirmedOrder.customer.phone}</p>
                  <p className="text-slate-600 text-xs leading-relaxed pt-1">
                    {confirmedOrder.customer.address}
                  </p>
                  {confirmedOrder.customer.notes && (
                    <p className="text-xs italic text-slate-500 pt-1">
                      Note: "{confirmedOrder.customer.notes}"
                    </p>
                  )}
                </div>
              </div>

              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Delivery & Payment
                </h2>
                <div className="text-sm text-slate-800 space-y-2">
                  <div className="p-3 rounded-lg bg-[var(--surface-page)] border border-[var(--border-tint)] text-xs">
                    <span className="font-semibold block text-slate-900">
                      {confirmedOrder.shippingMethod?.name || 'Pengiriman'}
                    </span>
                    {confirmedOrder.shippingMethod?.estimated_days && (
                      <span className="text-slate-500 block">
                        Estimasi: {confirmedOrder.shippingMethod.estimated_days}
                      </span>
                    )}
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--surface-page)] border border-[var(--border-tint)] text-xs">
                    <span className="font-semibold block text-slate-900 mb-1.5">Payment Method</span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--surface-tint-strong)] text-[var(--color-primary)] border border-[var(--border-tint)]">
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>{getPaymentMethodInfo(confirmedOrder.paymentMethod).label}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Purchased Items List */}
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                Items Purchased ({confirmedOrder.items.length})
              </h2>
              <div className="divide-y divide-[var(--border-tint)] border border-[var(--border-tint)] rounded-xl overflow-hidden">
                {confirmedOrder.items.map((item) => (
                  <div key={item.id} className="p-4 flex items-center justify-between gap-4 bg-white">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.imageUrl}
                        alt=""
                        className="w-12 h-12 rounded-lg object-cover border border-[var(--border-tint)] flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{item.name}</p>
                        <p className="text-xs text-slate-500">
                          {item.quantity} &times; {formatIDR(item.price)}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-slate-900 flex-shrink-0">
                      {formatIDR(item.price * item.quantity)}
                    </span>
                  </div>
                ))}

                {/* Authoritative Server Total Breakdown */}
                <div className="p-4 bg-[var(--surface-page)] space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Items Subtotal</span>
                    <span>{formatIDR(confirmedOrder.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>
                      Shipping Fee ({confirmedOrder.shippingMethod?.name || 'Pengiriman'})
                    </span>
                    <span>
                      {Number(confirmedOrder.shippingCost) === 0
                        ? 'Gratis'
                        : formatIDR(confirmedOrder.shippingCost)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-extrabold text-slate-900 pt-2 border-t border-[var(--border-tint)]">
                    <span>Total Amount</span>
                    <span>{formatIDR(confirmedOrder.grandTotal)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="pt-4 flex flex-col sm:flex-row items-center gap-3">
              <a
                href={`https://wa.me/?text=${whatsappMessage}`}
                target="_blank"
                rel="noreferrer"
                className="w-full sm:flex-1 py-3 px-4 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Confirm via WhatsApp</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>

              <Link
                to="/orders"
                className="w-full sm:flex-1 py-3 px-4 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all flex items-center justify-center gap-2 shadow-sm"
              >
                <Package className="w-4 h-4" />
                <span>{customer ? 'View My Orders' : 'View Temporary Orders'}</span>
              </Link>

              <Link
                to="/"
                className="w-full sm:flex-1 py-3 px-4 rounded-xl text-xs font-bold text-slate-700 bg-[var(--surface-tint)] hover:bg-[var(--surface-tint-strong)] transition-colors text-center border border-[var(--border-tint)]"
              >
                Back to Storefront
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // VIEW: EMPTY CART GUARD
  // ==========================================
  if (items.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-12 text-center max-w-md mx-auto shadow-xs">
          <div className="w-16 h-16 rounded-2xl bg-[var(--surface-tint)] text-[var(--color-primary)] flex items-center justify-center mx-auto mb-4">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Your cart is empty</h1>
          <p className="mt-2 text-sm text-slate-500">
            Please add items to your cart before proceeding to checkout.
          </p>
          <div className="mt-6">
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Browse Products</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Guest order cap check
  const isGuest = !customer;
  const isGuestLimitExceeded =
    isGuest && (grandTotal > GUEST_MAX_TOTAL_AMOUNT || totalItems > GUEST_MAX_TOTAL_ITEMS);

  // Submit button active condition
  const canSubmit =
    !isSubmitting &&
    !shippingLoading &&
    items.length > 0 &&
    isFormValid &&
    !isGuestLimitExceeded &&
    Boolean(selectedShippingMethod);

  // ==========================================
  // VIEW: TWO-COLUMN CHECKOUT FORM & SUMMARY
  // ==========================================
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      {/* Back button */}
      <nav className="mb-6">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-[var(--color-primary)] transition-colors px-3 py-1.5 rounded-lg bg-white border border-[var(--border-tint)] shadow-2xs"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[var(--color-primary)]" />
          <span>Back</span>
        </button>
      </nav>

      <div className="mb-8">
        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">Checkout</h1>
        <p className="text-xs text-slate-500 mt-1">
          Complete your delivery details for <span className="font-semibold text-slate-700">{tenant.storeName}</span>
        </p>
      </div>

      {/* Guest Order Limit Notice Banner */}
      {isGuestLimitExceeded && (
        <div
          role="status"
          className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900"
        >
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold">Sign in required for larger orders</p>
              <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                Guest checkout is limited to <strong>{GUEST_MAX_TOTAL_ITEMS} items</strong> and{' '}
                <strong>{formatIDR(GUEST_MAX_TOTAL_AMOUNT)}</strong> (including shipping). Sign in to
                your account to complete this order, or adjust your cart.
              </p>
            </div>
          </div>
          <Link
            to="/login"
            state={{ from: '/checkout' }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs flex-shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In to Continue</span>
          </Link>
        </div>
      )}

      {/* Backend Error Alert Banner */}
      {submitError && (
        <div
          role="alert"
          className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to complete checkout</p>
              <p className="text-xs text-rose-700 mt-0.5">{submitError.message}</p>
            </div>
          </div>
          {GUEST_AUTH_ERROR_CODES.has(submitError.code) && (
            <Link
              to="/login"
              state={{ from: '/checkout' }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs flex-shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </Link>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* ==========================================
              LEFT COLUMN: BUYER & SHIPPING DETAILS
             ========================================== */}
          <div className="lg:col-span-7 space-y-6">
            {/* Recipient Details */}
            <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-6 shadow-xs">
              <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[var(--color-primary)] text-white text-xs flex items-center justify-center font-bold shadow-2xs">
                  1
                </span>
                <span>Contact Information</span>
              </h2>

              <div className="space-y-4">
                <div>
                  <label htmlFor="fullName" className="block text-xs font-semibold text-slate-700 mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="fullName"
                    name="fullName"
                    type="text"
                    value={formData.fullName}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="e.g. Raden Arya Pratama"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] ${
                      touched.fullName && errors.fullName
                        ? 'border-rose-400 bg-rose-50/20'
                        : 'border-[var(--border-tint)]'
                    }`}
                  />
                  {touched.fullName && errors.fullName && (
                    <p className="mt-1 text-xs text-rose-500">{errors.fullName}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="phone" className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    value={formData.phone}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="e.g. 081234567890"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] ${
                      touched.phone && errors.phone
                        ? 'border-rose-400 bg-rose-50/20'
                        : 'border-[var(--border-tint)]'
                    }`}
                  />
                  {touched.phone && errors.phone && (
                    <p className="mt-1 text-xs text-rose-500">{errors.phone}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Shipping Address */}
            <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-6 shadow-xs">
              <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[var(--color-primary)] text-white text-xs flex items-center justify-center font-bold shadow-2xs">
                  2
                </span>
                <span>Delivery Address</span>
              </h2>

              <div className="space-y-4">
                <div>
                  <label htmlFor="address" className="block text-xs font-semibold text-slate-700 mb-1">
                    Street Address, District, & City <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    id="address"
                    name="address"
                    rows="3"
                    value={formData.address}
                    onChange={handleChange}
                    onBlur={handleBlur}
                    placeholder="e.g. Jl. Senopati No. 45, Kebayoran Baru, Jakarta Selatan, 12190"
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] ${
                      touched.address && errors.address
                        ? 'border-rose-400 bg-rose-50/20'
                        : 'border-[var(--border-tint)]'
                    }`}
                  />
                  {touched.address && errors.address && (
                    <p className="mt-1 text-xs text-rose-500">{errors.address}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="notes" className="block text-xs font-semibold text-slate-700 mb-1">
                    Delivery Note (Optional)
                  </label>
                  <input
                    id="notes"
                    name="notes"
                    type="text"
                    value={formData.notes}
                    onChange={handleChange}
                    placeholder="e.g. Leave with security desk"
                    className="w-full px-3.5 py-2 rounded-xl border border-[var(--border-tint)] text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                  />
                </div>
              </div>
            </div>

            {/* Custom Merchant Shipping Method Selector */}
            <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-6 shadow-xs">
              <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[var(--color-primary)] text-white text-xs flex items-center justify-center font-bold shadow-2xs">
                  3
                </span>
                <span>Shipping Method</span>
              </h2>

              {shippingLoading ? (
                <div className="grid grid-cols-1 gap-3 animate-pulse">
                  {[1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-4"
                    >
                      <div className="space-y-2 flex-1">
                        <div className="h-3.5 w-36 bg-slate-200 rounded" />
                        <div className="h-3 w-52 bg-slate-100 rounded" />
                      </div>
                      <div className="h-4 w-20 bg-slate-200 rounded" />
                    </div>
                  ))}
                </div>
              ) : shippingError ? (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs">
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                    <span>{shippingError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={fetchShippingMethods}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-700 bg-white border border-rose-200 hover:bg-rose-100 transition-colors self-start sm:self-auto"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Coba Lagi</span>
                  </button>
                </div>
              ) : shippingMethods.length === 0 ? (
                <div
                  role="alert"
                  className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3"
                >
                  <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <p className="text-xs sm:text-sm font-medium leading-relaxed">
                    Toko ini belum mengatur metode pengiriman. Silakan hubungi penjual.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {shippingMethods.map((method) => {
                    const isSelected = selectedShippingMethodId === method.id;
                    const isFree = Number(method.cost) === 0;

                    return (
                      <label
                        key={method.id}
                        className={`relative flex items-start justify-between gap-4 p-3.5 rounded-xl border cursor-pointer transition-all ${
                          isSelected
                            ? 'border-[var(--color-primary)] bg-[var(--surface-tint)] ring-1 ring-[var(--color-primary)]'
                            : 'border-[var(--border-tint)] hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="radio"
                            name="shippingMethodId"
                            value={method.id}
                            checked={isSelected}
                            onChange={(e) => {
                              setSelectedShippingMethodId(e.target.value);
                              if (submitError) setSubmitError(null);
                            }}
                            className="mt-0.5 w-4 h-4 accent-[var(--color-primary)] focus:ring-[var(--color-primary)] flex-shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="block text-xs font-bold text-slate-900">
                              {method.name}
                            </span>
                            {method.estimated_days && (
                              <span className="block text-[11px] font-medium text-slate-600 mt-0.5">
                                Estimasi: {method.estimated_days}
                              </span>
                            )}
                            {method.description && (
                              <span className="block text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                                {method.description}
                              </span>
                            )}
                          </div>
                        </div>

                        <span
                          className={`text-xs font-bold flex-shrink-0 ${
                            isFree ? 'text-emerald-700' : 'text-slate-900'
                          }`}
                        >
                          {isFree ? 'Gratis' : formatIDR(method.cost)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Payment Method Selector */}
            <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-6 shadow-xs">
              <h2 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[var(--color-primary)] text-white text-xs flex items-center justify-center font-bold shadow-2xs">
                  4
                </span>
                <span>Payment Method</span>
              </h2>

              <div className="grid grid-cols-1 gap-3">
                {PAYMENT_METHODS.map((method) => {
                  const isSelected = formData.paymentMethod === method.id;
                  const Icon = method.icon;

                  return (
                    <label
                      key={method.id}
                      className={`relative flex items-center justify-between gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                        isSelected
                          ? 'border-[var(--color-primary)] bg-[var(--surface-tint)] ring-1 ring-[var(--color-primary)]'
                          : 'border-[var(--border-tint)] hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={method.id}
                          checked={isSelected}
                          onChange={handleChange}
                          className="w-4 h-4 accent-[var(--color-primary)] focus:ring-[var(--color-primary)]"
                        />
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 border transition-colors ${
                            isSelected
                              ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)]'
                              : 'bg-[var(--surface-tint)] text-[var(--color-primary)] border-[var(--border-tint)]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs font-bold text-slate-900">
                            {method.label}
                          </span>
                          <span className="block text-[11px] text-slate-500">
                            {method.description}
                          </span>
                        </div>
                      </div>

                      {isSelected && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[var(--surface-tint-strong)] text-[var(--color-primary)] border border-[var(--border-tint)] flex-shrink-0">
                          Selected
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ==========================================
              RIGHT COLUMN: ORDER SUMMARY CARD
             ========================================== */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-6 shadow-sm sticky top-28">
              <h2 className="text-base font-bold text-slate-900 pb-4 border-b border-[var(--border-tint)] flex items-center justify-between">
                <span>Order Summary</span>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--surface-tint)] text-slate-700 border border-[var(--border-tint)]">
                  {items.length} items
                </span>
              </h2>

              {/* Items List */}
              <div className="py-4 space-y-3.5 max-h-72 overflow-y-auto divide-y divide-[var(--border-tint)]">
                {items.map((item) => (
                  <div key={item.id} className="pt-3.5 first:pt-0 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.imageUrl}
                        alt=""
                        className="w-12 h-12 rounded-lg object-cover border border-[var(--border-tint)] flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{item.name}</p>
                        <p className="text-[11px] text-slate-500">
                          Qty: {item.quantity} &times; {formatIDR(item.price)}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-900 flex-shrink-0">
                      {formatIDR(item.price * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              {/* Financial Calculation */}
              <div className="pt-4 border-t border-[var(--border-tint)] space-y-2.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-semibold text-slate-800">{formatIDR(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>
                    Shipping{' '}
                    {selectedShippingMethod && (
                      <span className="text-slate-400">({selectedShippingMethod.name})</span>
                    )}
                  </span>
                  <span
                    className={`font-semibold ${
                      selectedShippingMethod && shippingCost === 0
                        ? 'text-emerald-700'
                        : 'text-slate-800'
                    }`}
                  >
                    {selectedShippingMethod
                      ? shippingCost === 0
                        ? 'Gratis'
                        : formatIDR(shippingCost)
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-slate-900 pt-3 border-t border-[var(--border-tint)]">
                  <span>Grand Total</span>
                  <span className="text-[var(--color-primary)]">{formatIDR(grandTotal)}</span>
                </div>
              </div>

              {/* Place Order CTA with Disabled State Enforced */}
              <button
                type="submit"
                disabled={!canSubmit}
                className="mt-6 w-full py-3.5 px-4 rounded-xl text-sm font-bold text-white shadow-md bg-[var(--color-primary)] hover:brightness-95 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Processing Order...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Place Order &bull; {formatIDR(grandTotal)}</span>
                  </>
                )}
              </button>

              <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-slate-400">
                <Truck className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                <span>Dispatched securely by {tenant.storeName}</span>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
