import React, { useState, useEffect, useCallback } from 'react';
import {
  CreditCard,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Check,
  Globe,
  Package,
  Calendar,
  ExternalLink,
  Receipt,
  Sparkles,
  ShieldAlert
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { managementApi } from '../../lib/api.js';
import { formatIDR } from '../../lib/format.js';
import { loadMidtransSnap } from '../../lib/midtrans.js';

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'long',
  timeStyle: 'short'
});

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short'
});

function formatDateTime(value, short = false) {
  if (!value) return '—';
  try {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return (short ? SHORT_DATE_FORMATTER : DATE_TIME_FORMATTER).format(date);
  } catch {
    return '—';
  }
}

function getStoreStatusBadge(status) {
  switch ((status || '').toLowerCase()) {
    case 'active':
      return {
        label: 'Active',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
      };
    case 'suspended':
      return {
        label: 'Suspended',
        className: 'bg-rose-50 text-rose-700 border-rose-200'
      };
    default:
      return {
        label: 'Inactive',
        className: 'bg-amber-50 text-amber-700 border-amber-200'
      };
  }
}

function getInvoiceStatusBadge(status) {
  switch ((status || '').toLowerCase()) {
    case 'paid':
      return {
        label: 'Paid',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
      };
    case 'pending':
      return {
        label: 'Pending',
        className: 'bg-amber-50 text-amber-700 border-amber-200'
      };
    case 'expired':
      return {
        label: 'Expired',
        className: 'bg-slate-100 text-slate-600 border-slate-200'
      };
    case 'failed':
      return {
        label: 'Failed',
        className: 'bg-rose-50 text-rose-700 border-rose-200'
      };
    default:
      return {
        label: status || 'Unknown',
        className: 'bg-slate-100 text-slate-600 border-slate-200'
      };
  }
}

function BillingSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="bg-white rounded-2xl border border-slate-200 p-6">
        <div className="h-5 w-48 bg-slate-200 rounded mb-4" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="h-16 bg-slate-100 rounded-xl" />
          <div className="h-16 bg-slate-100 rounded-xl" />
          <div className="h-16 bg-slate-100 rounded-xl" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[1, 2, 3].map((idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="h-5 w-32 bg-slate-200 rounded" />
            <div className="h-8 w-40 bg-slate-200 rounded" />
            <div className="space-y-2 pt-2">
              <div className="h-3.5 w-full bg-slate-100 rounded" />
              <div className="h-3.5 w-5/6 bg-slate-100 rounded" />
              <div className="h-3.5 w-4/6 bg-slate-100 rounded" />
            </div>
            <div className="h-10 w-full bg-slate-200 rounded-xl mt-4" />
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
        <div className="h-5 w-44 bg-slate-200 rounded mb-4" />
        <div className="h-10 w-full bg-slate-100 rounded-lg" />
        <div className="h-10 w-full bg-slate-100 rounded-lg" />
      </div>
    </div>
  );
}

export default function MerchantBilling() {
  const { refreshAuth } = useAuth();

  const [billingData, setBillingData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [billingCycle, setBillingCycle] = useState('monthly');
  const [subscribingPlanId, setSubscribingPlanId] = useState(null);
  const [resumingInvoiceId, setResumingInvoiceId] = useState(null);
  const [notice, setNotice] = useState(null);

  const fetchBilling = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const result = await managementApi('/api/merchant/billing', { method: 'GET' });
      setBillingData(result?.data || null);
    } catch (err) {
      setError(err?.message || 'Gagal memuat informasi langganan dan tagihan.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchBilling();
  }, [fetchBilling]);

  const syncAfterPayment = useCallback(async () => {
    await fetchBilling({ silent: true });
    refreshAuth().catch(() => {});
  }, [fetchBilling, refreshAuth]);

  const launchSnapPayment = useCallback(
    async ({ snapToken, snapRedirectUrl, invoiceCode }) => {
      if (!snapToken) {
        if (snapRedirectUrl) {
          window.open(snapRedirectUrl, '_blank', 'noopener,noreferrer');
          setNotice({
            type: 'info',
            message: `Halaman pembayaran Midtrans dibuka di tab baru untuk invoice ${invoiceCode}.`,
            redirectUrl: snapRedirectUrl
          });
        }
        return;
      }

      try {
        const snap = await loadMidtransSnap();
        snap.pay(snapToken, {
          onSuccess: () => {
            setNotice({
              type: 'success',
              message: `Pembayaran untuk invoice ${invoiceCode} berhasil dikirim! Sistem sedang mengaktifkan langganan Anda secara otomatis.`
            });
            syncAfterPayment();
          },
          onPending: () => {
            setNotice({
              type: 'info',
              message: `Menunggu pembayaran untuk invoice ${invoiceCode}. Selesaikan transfer atau scan QRIS sebelum batas waktu berakhir.`
            });
            syncAfterPayment();
          },
          onError: () => {
            setNotice({
              type: 'error',
              message: `Pembayaran untuk invoice ${invoiceCode} gagal diproses. Silakan coba lagi melalui tombol Bayar Sekarang.`
            });
            fetchBilling({ silent: true });
          },
          onClose: () => {
            setNotice((prev) =>
              prev?.type === 'success'
                ? prev
                : {
                    type: 'info',
                    message: `Popup pembayaran ditutup. Anda dapat melanjutkan pembayaran invoice ${invoiceCode} kapan saja dari Riwayat Invoice di bawah.`
                  }
            );
            fetchBilling({ silent: true });
          }
        });
      } catch {
        if (snapRedirectUrl) {
          window.open(snapRedirectUrl, '_blank', 'noopener,noreferrer');
          setNotice({
            type: 'info',
            message: `Popup pembayaran diblokir browser. Lanjutkan pembayaran invoice ${invoiceCode} langsung di halaman Midtrans.`,
            redirectUrl: snapRedirectUrl
          });
        } else {
          setNotice({
            type: 'error',
            message:
              'Tidak dapat membuka popup pembayaran Midtrans. Pastikan adblocker dinonaktifkan lalu coba lagi.'
          });
        }
        fetchBilling({ silent: true });
      }
    },
    [fetchBilling, syncAfterPayment]
  );

  const handleSubscribe = async (plan) => {
    setNotice(null);
    setSubscribingPlanId(plan.id);

    try {
      const result = await managementApi('/api/merchant/billing/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          planId: plan.id,
          billingCycle
        })
      });

      const payload = result?.data;
      const snapToken = payload?.snapToken || payload?.invoice?.snap_token || null;
      const snapRedirectUrl =
        payload?.snapRedirectUrl || payload?.invoice?.snap_redirect_url || null;
      const invoiceCode = payload?.invoice?.invoice_code || 'SUB';

      await launchSnapPayment({ snapToken, snapRedirectUrl, invoiceCode });
    } catch (err) {
      setNotice({
        type: 'error',
        message: err?.message || 'Gagal membuat transaksi langganan. Silakan coba lagi.'
      });
    } finally {
      setSubscribingPlanId(null);
    }
  };

  const handleResumeInvoice = async (invoice) => {
    setNotice(null);
    setResumingInvoiceId(invoice.id);

    try {
      await launchSnapPayment({
        snapToken: invoice.snap_token,
        snapRedirectUrl: invoice.snap_redirect_url,
        invoiceCode: invoice.invoice_code
      });
    } finally {
      setResumingInvoiceId(null);
    }
  };

  const headerActions = (
    <button
      type="button"
      disabled={loading || refreshing}
      onClick={() => fetchBilling({ silent: true })}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-50 transition-colors"
    >
      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
      <span>Refresh</span>
    </button>
  );

  const tenant = billingData?.tenant || null;
  const plans = Array.isArray(billingData?.plans) ? billingData.plans : [];
  const invoices = Array.isArray(billingData?.invoices) ? billingData.invoices : [];

  const isStoreActive = tenant?.subscription_status === 'active';
  const isStoreSuspended = tenant?.subscription_status === 'suspended';
  const storeBadge = getStoreStatusBadge(tenant?.subscription_status);
  const currentPlanName = tenant?.subscription_plans?.name || 'Belum Berlangganan';

  return (
    <DashboardLayout title="Billing & Subscription" headerActions={headerActions}>
      {loading && <BillingSkeleton />}

      {!loading && error && (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Gagal Memuat Billing</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{error}</p>
          <button
            type="button"
            onClick={() => fetchBilling()}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {!loading && !error && tenant && (
        <>
          {/* Store Activation Banner */}
          {!isStoreActive && (
            <div
              role="alert"
              className={`rounded-2xl border p-5 flex items-start gap-4 shadow-xs ${
                isStoreSuspended
                  ? 'bg-rose-50 border-rose-200 text-rose-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                  isStoreSuspended
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-amber-100 text-amber-700'
                }`}
              >
                {isStoreSuspended ? (
                  <ShieldAlert className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold">
                  {isStoreSuspended ? 'Storefront Ditangguhkan' : 'Aktivasi Storefront Diperlukan'}
                </h2>
                <p
                  className={`mt-1 text-xs sm:text-sm leading-relaxed ${
                    isStoreSuspended ? 'text-rose-800' : 'text-amber-900'
                  }`}
                >
                  {isStoreSuspended
                    ? 'Toko Anda saat ini ditangguhkan oleh admin platform. Hubungi tim dukungan untuk informasi lebih lanjut.'
                    : 'Toko Anda belum aktif. Pilih paket langganan dan selesaikan pembayaran untuk mengaktifkan storefront Anda.'}
                </p>
              </div>
            </div>
          )}

          {/* Action / Payment Feedback Notice */}
          {notice && (
            <div
              role="status"
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm ${
                notice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : notice.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-indigo-50 border-indigo-200 text-indigo-900'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {notice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                ) : notice.type === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                ) : (
                  <CreditCard className="w-4 h-4 text-indigo-600 flex-shrink-0 mt-0.5" />
                )}
                <span className="font-medium">{notice.message}</span>
              </div>

              {notice.redirectUrl && (
                <a
                  href={notice.redirectUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors flex-shrink-0 self-start sm:self-auto"
                >
                  <span>Buka Midtrans</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {/* Current Subscription Summary Card */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">Langganan Saat Ini</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ringkasan status aktif storefront{' '}
                  <span className="font-semibold text-slate-700">{tenant.store_name}</span>
                </p>
              </div>
              <span
                className={`self-start sm:self-auto inline-flex items-center px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide border ${storeBadge.className}`}
              >
                {storeBadge.label}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                  Status Storefront
                </span>
                <p className="mt-1 text-sm font-bold text-slate-900 capitalize">
                  {tenant.subscription_status || 'inactive'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                  Paket Aktif
                </span>
                <p className="mt-1 text-sm font-bold text-slate-900">{currentPlanName}</p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>Berlaku Hingga</span>
                </span>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {formatDateTime(tenant.subscription_expires_at)}
                </p>
              </div>
            </div>
          </section>

          {/* Plan Selection Grid */}
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">Pilih Paket Langganan</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pembayaran aman melalui QRIS atau Virtual Account (Midtrans). Masa aktif
                  ditambahkan otomatis setelah pembayaran terverifikasi.
                </p>
              </div>

              {/* Billing Cycle Toggle */}
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-200/70 border border-slate-200 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    billingCycle === 'monthly'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Bulanan
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1.5 ${
                    billingCycle === 'yearly'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>Tahunan</span>
                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-700">
                    Hemat
                  </span>
                </button>
              </div>
            </div>

            {plans.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
                <p className="text-sm font-semibold text-slate-700">
                  Belum ada paket langganan yang tersedia saat ini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {plans.map((plan) => {
                  const selectedPrice =
                    billingCycle === 'yearly'
                      ? Number(plan.price_yearly)
                      : Number(plan.price_monthly);
                  const isPayable = Number.isFinite(selectedPrice) && selectedPrice > 0;
                  const isCurrentPlan = tenant.plan_id === plan.id && isStoreActive;
                  const isSubmittingThis = subscribingPlanId === plan.id;
                  const features = Array.isArray(plan.features) ? plan.features : [];

                  return (
                    <div
                      key={plan.id}
                      className={`bg-white rounded-2xl border p-6 shadow-xs flex flex-col justify-between transition-all ${
                        isCurrentPlan
                          ? 'border-indigo-400 ring-1 ring-indigo-400'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-base font-bold text-slate-900">{plan.name}</h3>
                            <span className="inline-block mt-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-slate-100 text-slate-600">
                              {plan.code}
                            </span>
                          </div>

                          {isCurrentPlan && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 flex-shrink-0">
                              <Sparkles className="w-3 h-3" />
                              <span>Aktif</span>
                            </span>
                          )}
                        </div>

                        {plan.description && (
                          <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                            {plan.description}
                          </p>
                        )}

                        <div className="mt-5 pb-5 border-b border-slate-100">
                          <div className="flex items-baseline gap-1">
                            <span className="text-2xl font-extrabold text-slate-900 tracking-tight">
                              {isPayable ? formatIDR(selectedPrice) : 'Gratis'}
                            </span>
                            {isPayable && (
                              <span className="text-xs font-medium text-slate-500">
                                / {billingCycle === 'yearly' ? 'tahun' : 'bulan'}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Plan Limits */}
                        <div className="mt-4 flex flex-wrap gap-2">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-50 text-slate-700 border border-slate-200">
                            <Package className="w-3.5 h-3.5 text-indigo-600" />
                            <span>
                              {plan.max_products === null || plan.max_products === undefined
                                ? 'Unlimited Products'
                                : `Max ${plan.max_products} Products`}
                            </span>
                          </span>
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                              plan.allow_custom_domain
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                          >
                            <Globe className="w-3.5 h-3.5" />
                            <span>
                              {plan.allow_custom_domain ? 'Custom Domain' : 'Subdomain Only'}
                            </span>
                          </span>
                        </div>

                        {/* Feature List */}
                        {features.length > 0 && (
                          <ul className="mt-4 space-y-2">
                            {features.map((feature, idx) => (
                              <li
                                key={`${plan.id}-feat-${idx}`}
                                className="flex items-start gap-2 text-xs text-slate-600"
                              >
                                <Check className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                                <span>{feature}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="mt-6 pt-4 border-t border-slate-100">
                        {!isPayable ? (
                          <button
                            type="button"
                            disabled
                            className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-500 bg-slate-100 border border-slate-200 cursor-not-allowed"
                          >
                            Hubungi Admin
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isStoreSuspended || subscribingPlanId !== null}
                            onClick={() => handleSubscribe(plan)}
                            className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2 shadow-xs"
                          >
                            {isSubmittingThis ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                <span>Memproses...</span>
                              </>
                            ) : (
                              <>
                                <CreditCard className="w-4 h-4" />
                                <span>
                                  {isStoreActive ? 'Pilih / Perpanjang' : 'Bayar & Aktifkan'}
                                </span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Invoice History Table */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Riwayat Invoice</h2>
                  <p className="text-xs text-slate-500">
                    20 transaksi langganan terakhir untuk storefront Anda
                  </p>
                </div>
              </div>
            </div>

            {invoices.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-semibold text-slate-700">Belum ada riwayat invoice</p>
                <p className="text-xs text-slate-500 mt-1">
                  Pilih paket langganan di atas untuk memulai transaksi pertama Anda.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="px-6 py-3">Invoice Code</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Cycle</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-6 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {invoices.map((invoice) => {
                      const badge = getInvoiceStatusBadge(invoice.status);
                      const canResume =
                        invoice.status === 'pending' &&
                        Boolean(invoice.snap_token || invoice.snap_redirect_url);
                      const isResumingThis = resumingInvoiceId === invoice.id;

                      return (
                        <tr key={invoice.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-6 py-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {invoice.invoice_code}
                          </td>
                          <td className="px-4 py-3.5 font-medium text-slate-800 whitespace-nowrap">
                            {invoice.subscription_plans?.name || '—'}
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                            {invoice.billing_cycle === 'yearly' ? 'Tahunan' : 'Bulanan'}
                          </td>
                          <td className="px-4 py-3.5 font-bold text-slate-900 whitespace-nowrap">
                            {formatIDR(invoice.amount)}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">
                            {formatDateTime(invoice.created_at, true)}
                          </td>
                          <td className="px-6 py-3.5 text-right whitespace-nowrap">
                            {canResume ? (
                              <button
                                type="button"
                                disabled={resumingInvoiceId !== null}
                                onClick={() => handleResumeInvoice(invoice)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                              >
                                {isResumingThis ? (
                                  <>
                                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    <span>Membuka...</span>
                                  </>
                                ) : (
                                  <>
                                    <CreditCard className="w-3.5 h-3.5" />
                                    <span>Bayar Sekarang</span>
                                  </>
                                )}
                              </button>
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
            )}
          </section>
        </>
      )}
    </DashboardLayout>
  );
}
