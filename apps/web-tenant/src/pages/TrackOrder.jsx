import React, { useState, useEffect, useCallback } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import {
  Search,
  Package,
  Truck,
  CreditCard,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Copy,
  Check,
  Calendar,
  ArrowLeft
} from 'lucide-react';
import { useTenant } from '../context/TenantContext.jsx';
import { apiRequest, ApiError } from '../lib/api.js';
import { formatIDR } from '../lib/format.js';
import { loadMidtransSnap } from '../lib/midtrans.js';

const DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short'
});

const STATUS_BADGES = {
  pending: {
    label: 'Menunggu Pembayaran',
    className: 'bg-amber-50 text-amber-700 border-amber-200'
  },
  paid: {
    label: 'Dibayar',
    className: 'bg-sky-50 text-sky-700 border-sky-200'
  },
  processing: {
    label: 'Diproses',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200'
  },
  shipped: {
    label: 'Dikirim',
    className: 'bg-indigo-50 text-indigo-700 border-indigo-200'
  },
  completed: {
    label: 'Selesai',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
  },
  cancelled: {
    label: 'Dibatalkan',
    className: 'bg-rose-50 text-rose-700 border-rose-200'
  }
};

const PAYMENT_METHOD_LABELS = {
  QRIS: 'QRIS',
  EWALLET: 'E-Wallet',
  BANK_TRANSFER: 'Transfer Bank (Virtual Account)'
};

const PAYMENT_STATUS_LABELS = {
  pending: 'Menunggu Pembayaran',
  paid: 'Lunas',
  expired: 'Kedaluwarsa',
  failed: 'Gagal'
};

const TIMELINE_STEPS = [
  { key: 'pending', label: 'Menunggu Pembayaran', icon: Clock },
  { key: 'paid', label: 'Dibayar', icon: CreditCard },
  { key: 'shipped', label: 'Diproses / Dikirim', icon: Truck },
  { key: 'completed', label: 'Selesai', icon: CheckCircle2 }
];

function getStepIndex(status) {
  switch ((status || '').toLowerCase()) {
    case 'pending':
      return 0;
    case 'paid':
      return 1;
    case 'processing':
    case 'shipped':
      return 2;
    case 'completed':
      return 3;
    default:
      return 0;
  }
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  try {
    return DATE_FORMATTER.format(new Date(dateStr));
  } catch {
    return dateStr;
  }
}

function TrackingSkeleton() {
  return (
    <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-6 sm:p-8 shadow-xs space-y-6 animate-pulse">
      <div className="flex items-center justify-between gap-4 pb-5 border-b border-slate-100">
        <div className="space-y-2">
          <div className="h-5 w-44 bg-slate-200 rounded" />
          <div className="h-3.5 w-32 bg-slate-100 rounded" />
        </div>
        <div className="h-7 w-32 bg-slate-200 rounded-full" />
      </div>
      <div className="grid grid-cols-4 gap-3 py-4">
        {[1, 2, 3, 4].map((idx) => (
          <div key={idx} className="space-y-2">
            <div className="w-9 h-9 rounded-full bg-slate-200 mx-auto" />
            <div className="h-3 w-20 bg-slate-100 rounded mx-auto" />
          </div>
        ))}
      </div>
      <div className="space-y-3 pt-2">
        <div className="h-12 w-full bg-slate-100 rounded-xl" />
        <div className="h-12 w-full bg-slate-100 rounded-xl" />
      </div>
    </div>
  );
}

export default function TrackOrder() {
  const { tenant } = useTenant();
  const { orderCode: urlOrderCode } = useParams();
  const navigate = useNavigate();

  const normalizedParam = (urlOrderCode || '').trim().toUpperCase();

  const [searchInput, setSearchInput] = useState(normalizedParam);
  const [inputError, setInputError] = useState('');
  const [tracking, setTracking] = useState(null);
  const [loading, setLoading] = useState(Boolean(normalizedParam));
  const [refreshing, setRefreshing] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(null);
  const [isPaying, setIsPaying] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSearchInput(normalizedParam);
    setInputError('');
  }, [normalizedParam]);

  const fetchTracking = useCallback(async (code, { silent = false } = {}) => {
    if (!code) {
      setTracking(null);
      setNotFound(false);
      setError(null);
      setLoading(false);
      return;
    }

    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setNotFound(false);
    setError(null);

    try {
      const result = await apiRequest(`/api/storefront/orders/track/${encodeURIComponent(code)}`, {
        method: 'GET',
        skipAuth: true
      });
      setTracking(result?.data || null);
    } catch (err) {
      setTracking(null);
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true);
      } else {
        setError(err?.message || 'Gagal memuat status pesanan. Silakan coba lagi.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!tenant) return;
    if (normalizedParam) {
      setPaymentNotice(null);
      fetchTracking(normalizedParam);
    } else {
      setTracking(null);
      setNotFound(false);
      setError(null);
      setLoading(false);
    }
  }, [tenant, normalizedParam, fetchTracking]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setInputError('');
    setPaymentNotice(null);

    const cleaned = searchInput.trim().toUpperCase();
    if (cleaned.length < 4 || cleaned.length > 40 || !/^[A-Z0-9-]+$/.test(cleaned)) {
      setInputError('Masukkan kode pesanan yang valid (4–40 karakter, contoh: ORD-XXXX).');
      return;
    }

    if (cleaned === normalizedParam) {
      fetchTracking(cleaned, { silent: Boolean(tracking) });
    } else {
      navigate(`/track/${encodeURIComponent(cleaned)}`);
    }
  };

  const handlePayNow = async () => {
    if (!tracking) return;
    setPaymentNotice(null);

    if (!tracking.snapToken) {
      if (tracking.snapRedirectUrl) {
        window.open(tracking.snapRedirectUrl, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    setIsPaying(true);
    try {
      const snap = await loadMidtransSnap();
      snap.pay(tracking.snapToken, {
        onSuccess: () => {
          setPaymentNotice({
            type: 'success',
            message: 'Pembayaran terkirim! Sistem sedang memverifikasi status pesanan Anda secara otomatis.'
          });
          fetchTracking(tracking.orderCode, { silent: true });
        },
        onPending: () => {
          setPaymentNotice({
            type: 'info',
            message: 'Menunggu pembayaran. Selesaikan transfer atau scan QRIS sebelum batas waktu berakhir.'
          });
          fetchTracking(tracking.orderCode, { silent: true });
        },
        onError: () => {
          setPaymentNotice({
            type: 'error',
            message: 'Pembayaran tidak dapat diproses. Silakan coba lagi.'
          });
        },
        onClose: () => {}
      });
    } catch {
      if (tracking.snapRedirectUrl) {
        window.open(tracking.snapRedirectUrl, '_blank', 'noopener,noreferrer');
        setPaymentNotice({
          type: 'info',
          message: 'Halaman pembayaran Midtrans dibuka di tab baru.'
        });
      } else {
        setPaymentNotice({
          type: 'error',
          message: 'Popup pembayaran diblokir oleh browser. Nonaktifkan adblocker lalu coba lagi.'
        });
      }
    } finally {
      setIsPaying(false);
    }
  };

  const handleCopyCode = () => {
    if (!tracking?.orderCode) return;
    navigator.clipboard.writeText(tracking.orderCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!tenant) return null;

  const statusKey = (tracking?.status || '').toLowerCase();
  const statusBadge = STATUS_BADGES[statusKey] || {
    label: tracking?.status || 'Pending',
    className: 'bg-slate-100 text-slate-700 border-slate-200'
  };
  const activeStepIndex = getStepIndex(statusKey);
  const isCancelled = statusKey === 'cancelled';
  const canPayNow =
    statusKey === 'pending' && Boolean(tracking?.snapToken || tracking?.snapRedirectUrl);
  const items = Array.isArray(tracking?.items) ? tracking.items : [];
  const itemsSubtotal = items.reduce((sum, item) => sum + (Number(item.subtotal) || 0), 0);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
      {/* Header */}
      <div className="mb-8 text-center">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-[var(--surface-tint-strong)] text-[var(--color-primary)] border border-[var(--border-tint)]">
          <Truck className="w-3.5 h-3.5" />
          <span>{tenant.storeName}</span>
        </span>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-3">
          Lacak Pesanan
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
          Pantau status pembayaran dan pengiriman pesanan Anda secara real-time menggunakan kode
          pesanan.
        </p>
      </div>

      {/* Top Search Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white rounded-2xl border border-[var(--border-tint)] p-4 sm:p-5 shadow-xs mb-6"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value.toUpperCase());
                if (inputError) setInputError('');
              }}
              placeholder="Masukkan Kode Pesanan, misal ORD-XXXX"
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[var(--border-tint)] text-sm font-mono text-slate-900 placeholder-slate-400 placeholder:font-sans bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-[var(--color-primary)] hover:brightness-95 disabled:opacity-60 transition-all shadow-xs flex-shrink-0"
          >
            <Search className="w-4 h-4" />
            <span>Lacak</span>
          </button>
        </div>

        {inputError && <p className="mt-2 text-xs text-rose-600 font-medium">{inputError}</p>}

        <p className="mt-3 text-xs text-slate-500 leading-relaxed">
          Pelacakan publik hanya berlaku untuk pesanan tamu (tanpa login). Jika Anda memesan
          menggunakan akun, silakan{' '}
          <Link to="/login" className="font-semibold text-[var(--color-primary)] hover:underline">
            login
          </Link>{' '}
          untuk melihat riwayat di halaman{' '}
          <Link to="/orders" className="font-semibold text-[var(--color-primary)] hover:underline">
            Pesanan Saya
          </Link>
          .
        </p>
      </form>

      {/* Payment Feedback Notice */}
      {paymentNotice && (
        <div
          role="status"
          className={`mb-6 flex items-start gap-2.5 p-4 rounded-xl border text-xs sm:text-sm ${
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

      {/* Empty State (/track without orderCode) */}
      {!normalizedParam && !loading && (
        <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-10 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-[var(--surface-tint)] text-[var(--color-primary)] border border-[var(--border-tint)] flex items-center justify-center mx-auto mb-4">
            <Package className="w-7 h-7" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Cek Status Pesanan Anda</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
            Masukkan kode pesanan yang Anda terima setelah checkout (misalnya{' '}
            <span className="font-mono font-semibold text-slate-700">ORD-XXXX-XXXX</span>) pada
            kolom pencarian di atas.
          </p>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && <TrackingSkeleton />}

      {/* 404 Not Found State */}
      {!loading && notFound && (
        <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-10 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto mb-4">
            <Search className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">Pesanan tidak ditemukan</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
            Kode pesanan{' '}
            <span className="font-mono font-bold text-slate-800">{normalizedParam}</span> tidak
            ditemukan di <strong className="text-slate-700">{tenant.storeName}</strong>. Periksa
            kembali penulisan kode pesanan Anda.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fetchTracking(normalizedParam)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[var(--color-primary)]" />
              <span>Refresh Status</span>
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Toko</span>
            </Link>
          </div>
        </div>
      )}

      {/* Generic Error State */}
      {!loading && error && (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Gagal Memuat Pesanan</h2>
          <p className="text-xs text-slate-500 mt-1">{error}</p>
          <button
            type="button"
            onClick={() => fetchTracking(normalizedParam)}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Tracking Result Card */}
      {!loading && !notFound && !error && tracking && (
        <article className="bg-white rounded-2xl border border-[var(--border-tint)] shadow-xs overflow-hidden">
          {/* Card Header */}
          <div className="px-5 sm:px-6 py-5 bg-[var(--surface-tint)] border-b border-[var(--border-tint)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-mono font-extrabold text-slate-900">
                  {tracking.orderCode}
                </h2>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-white border border-[var(--border-tint)] text-slate-600 hover:text-[var(--color-primary)] transition-colors"
                  aria-label="Salin kode pesanan"
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600" />
                      <span>Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Salin</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                <span>Dibuat: {formatDate(tracking.createdAt)}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${statusBadge.className}`}
              >
                {statusBadge.label}
              </span>
              <button
                type="button"
                disabled={refreshing}
                onClick={() => fetchTracking(tracking.orderCode, { silent: true })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint-strong)] disabled:opacity-50 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[var(--color-primary)] ${
                    refreshing ? 'animate-spin' : ''
                  }`}
                />
                <span>Refresh Status</span>
              </button>
            </div>
          </div>

          <div className="p-5 sm:p-6 space-y-6">
            {/* Cancelled Banner OR Visual Status Stepper */}
            {isCancelled ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3 text-rose-900"
              >
                <XCircle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold">Pesanan Dibatalkan</p>
                  <p className="text-xs text-rose-800 mt-0.5 leading-relaxed">
                    Pesanan ini telah dibatalkan atau pembayaran telah kedaluwarsa. Silakan buat
                    pesanan baru di katalog toko jika masih membutuhkan produk ini.
                  </p>
                </div>
              </div>
            ) : (
              <div className="py-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-4">
                  Progres Pesanan
                </h3>
                <ol className="grid grid-cols-1 sm:grid-cols-4 gap-3 sm:gap-2">
                  {TIMELINE_STEPS.map((step, idx) => {
                    const Icon = step.icon;
                    const isCompleted = idx < activeStepIndex;
                    const isCurrent = idx === activeStepIndex;
                    const isReached = idx <= activeStepIndex;

                    return (
                      <li
                        key={step.key}
                        className="relative flex sm:flex-col items-center gap-3 sm:gap-2 sm:text-center"
                      >
                        {/* Horizontal connector line on sm+ */}
                        {idx < TIMELINE_STEPS.length - 1 && (
                          <span
                            aria-hidden="true"
                            className={`hidden sm:block absolute top-4 left-[calc(50%+1.25rem)] right-[calc(-50%+1.25rem)] h-0.5 ${
                              isCompleted ? 'bg-[var(--color-primary)]' : 'bg-slate-200'
                            }`}
                          />
                        )}

                        <div
                          className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 border transition-colors ${
                            isReached
                              ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)] shadow-xs'
                              : 'bg-slate-50 text-slate-400 border-slate-200'
                          } ${isCurrent ? 'ring-4 ring-[var(--surface-tint-strong)]' : ''}`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>

                        <div className="min-w-0">
                          <p
                            className={`text-xs font-bold leading-snug ${
                              isReached ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {step.label}
                          </p>
                          {isCurrent && (
                            <span className="inline-block text-[10px] font-semibold text-[var(--color-primary)]">
                              Status Saat Ini
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {/* Payment Action Callout (when pending & Snap available) */}
            {canPayNow && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-amber-950">Selesaikan Pembayaran</p>
                  <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                    Pesanan Anda menunggu pembayaran sebesar{' '}
                    <strong>{formatIDR(tracking.totalAmount)}</strong>. Status pesanan akan
                    diperbarui otomatis setelah pembayaran berhasil.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    disabled={isPaying}
                    onClick={handlePayNow}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 disabled:opacity-60 transition-all shadow-xs"
                  >
                    {isPaying ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Membuka...</span>
                      </>
                    ) : (
                      <>
                        <CreditCard className="w-4 h-4" />
                        <span>Bayar Sekarang</span>
                      </>
                    )}
                  </button>
                  {tracking.snapRedirectUrl && (
                    <a
                      href={tracking.snapRedirectUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] transition-colors"
                    >
                      <span>Halaman Midtrans</span>
                      <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Shipping & Payment Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[var(--surface-page)] border border-[var(--border-tint)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                  <span>Pengiriman</span>
                </span>
                <p className="text-sm font-bold text-slate-900 mt-1.5">
                  {tracking.courier || '—'}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Ongkir:{' '}
                  <strong
                    className={
                      Number(tracking.shippingCost) === 0 ? 'text-emerald-700' : 'text-slate-900'
                    }
                  >
                    {Number(tracking.shippingCost) === 0
                      ? 'Gratis'
                      : formatIDR(tracking.shippingCost)}
                  </strong>
                </p>
              </div>

              <div className="p-4 rounded-xl bg-[var(--surface-page)] border border-[var(--border-tint)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                  <span>Pembayaran</span>
                </span>
                <p className="text-sm font-bold text-slate-900 mt-1.5">
                  {PAYMENT_METHOD_LABELS[tracking.paymentMethod] || tracking.paymentMethod || '—'}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Status:{' '}
                  <strong className="text-slate-900">
                    {PAYMENT_STATUS_LABELS[(tracking.paymentStatus || '').toLowerCase()] ||
                      tracking.paymentStatus ||
                      '—'}
                  </strong>
                </p>
                {tracking.paidAt && (
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    Dibayar pada {formatDate(tracking.paidAt)}
                  </p>
                )}
              </div>
            </div>

            {/* Order Items & Price Summary */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
                Rincian Produk ({items.length})
              </h3>
              <div className="border border-[var(--border-tint)] rounded-xl overflow-hidden divide-y divide-[var(--border-tint)]">
                {items.map((item, idx) => (
                  <div
                    key={`${item.productName}-${idx}`}
                    className="p-4 flex items-center justify-between gap-4 bg-white"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {item.productName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {item.quantity} &times; {formatIDR(item.unitPrice)}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-slate-900 flex-shrink-0">
                      {formatIDR(item.subtotal)}
                    </span>
                  </div>
                ))}

                <div className="p-4 bg-[var(--surface-page)] space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal Produk</span>
                    <span className="font-semibold text-slate-800">
                      {formatIDR(itemsSubtotal)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Ongkir ({tracking.courier || 'Pengiriman'})</span>
                    <span
                      className={`font-semibold ${
                        Number(tracking.shippingCost) === 0
                          ? 'text-emerald-700'
                          : 'text-slate-800'
                      }`}
                    >
                      {Number(tracking.shippingCost) === 0
                        ? 'Gratis'
                        : formatIDR(tracking.shippingCost)}
                    </span>
                  </div>
                  <div className="flex justify-between text-base font-extrabold text-slate-900 pt-2.5 border-t border-[var(--border-tint)]">
                    <span>Total Pembayaran</span>
                    <span className="text-[var(--color-primary)]">
                      {formatIDR(tracking.totalAmount)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </article>
      )}
    </div>
  );
}
