import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Globe,
  Palette,
  Package,
  ClipboardList,
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  CreditCard
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { getStatusBadge } from '../../lib/roles.js';

const PRIMARY_DOMAIN = import.meta.env.VITE_PRIMARY_SAAS_DOMAIN || 'etoko.my.id';

function getSubscriptionBadgeClass(status) {
  switch ((status || '').toLowerCase()) {
    case 'active':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'inactive':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'suspended':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export default function MerchantDashboard() {
  const { tenant } = useAuth();
  const [copiedUrl, setCopiedUrl] = useState(false);

  const liveStoreUrl = tenant?.subdomain
    ? `https://${tenant.subdomain}.${PRIMARY_DOMAIN}`
    : null;

  const handleCopyUrl = () => {
    if (!liveStoreUrl) return;
    navigator.clipboard.writeText(liveStoreUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const headerActions = liveStoreUrl ? (
    <a
      href={liveStoreUrl}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors"
    >
      <span>Visit Store</span>
      <ExternalLink className="w-3.5 h-3.5" />
    </a>
  ) : null;

  if (!tenant) {
    return (
      <DashboardLayout title="Storefront Overview">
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

  const subscriptionStatus = tenant.subscription_status || 'unknown';
  const customDomainBadge = tenant.custom_domain
    ? getStatusBadge(tenant.cf_status || 'pending')
    : getStatusBadge('unconfigured');

  return (
    <DashboardLayout title="Storefront Overview" headerActions={headerActions}>
      {/* Inactive Store Activation Banner */}
      {subscriptionStatus !== 'active' && (
        <section
          role="alert"
          className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs ${
            subscriptionStatus === 'suspended'
              ? 'bg-rose-50 border-rose-200 text-rose-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                subscriptionStatus === 'suspended'
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold">
                {subscriptionStatus === 'suspended'
                  ? 'Storefront Ditangguhkan'
                  : 'Toko Anda Belum Aktif'}
              </h2>
              <p
                className={`mt-0.5 text-xs sm:text-sm ${
                  subscriptionStatus === 'suspended' ? 'text-rose-800' : 'text-amber-900'
                }`}
              >
                {subscriptionStatus === 'suspended'
                  ? 'Storefront Anda saat ini ditangguhkan oleh admin platform.'
                  : 'Toko Anda belum aktif. Pilih paket langganan dan selesaikan pembayaran untuk mengaktifkan storefront Anda.'}
              </p>
            </div>
          </div>

          {subscriptionStatus !== 'suspended' && (
            <Link
              to="/merchant/billing"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs flex-shrink-0"
            >
              <CreditCard className="w-4 h-4" />
              <span>Aktifkan Sekarang</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </section>
      )}

      {/* Store Identity & Subscription Banner */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border mb-2 ${getSubscriptionBadgeClass(
              subscriptionStatus
            )}`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Subscription: {subscriptionStatus.toUpperCase()}</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            {tenant.store_name}
          </h2>
          {tenant.description && (
            <p className="text-xs sm:text-sm text-slate-500 mt-1">{tenant.description}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
          <Link
            to="/merchant/orders"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors"
          >
            <ClipboardList className="w-4 h-4" />
            <span>View Orders</span>
          </Link>
          <Link
            to="/merchant/products"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
          >
            <Package className="w-4 h-4" />
            <span>Manage Products</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* Core Storefront Summary Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Card 1: Live Store URL */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Live Store URL
              </span>
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Globe className="w-4 h-4" />
              </div>
            </div>

            {liveStoreUrl ? (
              <a
                href={liveStoreUrl}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-mono font-semibold text-indigo-600 hover:underline break-all"
              >
                {liveStoreUrl}
              </a>
            ) : (
              <p className="text-sm text-slate-500">No subdomain assigned</p>
            )}
          </div>

          {liveStoreUrl && (
            <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy URL</span>
                  </>
                )}
              </button>
              <a
                href={liveStoreUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-indigo-600 hover:bg-indigo-50 transition-colors"
              >
                <span>Open</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Card 2: Brand Theme Color */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Brand Theme Color
              </span>
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                <Palette className="w-4 h-4" />
              </div>
            </div>

            {tenant.theme_color ? (
              <div className="flex items-center gap-3 mt-1">
                <div
                  className="w-10 h-10 rounded-xl border border-slate-200 shadow-xs flex-shrink-0"
                  style={{ backgroundColor: tenant.theme_color }}
                  aria-label={`Primary theme color ${tenant.theme_color}`}
                />
                <div>
                  <p className="text-sm font-mono font-bold text-slate-900 uppercase">
                    {tenant.theme_color}
                  </p>
                  <p className="text-xs text-slate-500">Primary Storefront Accent</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No theme color configured</p>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="truncate">Storefront accent &amp; logo</span>
            <Link
              to="/merchant/settings"
              className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700 flex-shrink-0"
            >
              <span>Edit Store Settings</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* Card 3: Custom Domain */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Custom Domain
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${customDomainBadge.badgeClass}`}
              >
                {customDomainBadge.label}
              </span>
            </div>

            {tenant.custom_domain ? (
              <p className="text-sm font-mono font-semibold text-slate-900 break-all">
                {tenant.custom_domain}
              </p>
            ) : (
              <p className="text-sm font-medium text-slate-600">
                Using default platform subdomain
              </p>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="truncate">
              {tenant.custom_domain
                ? 'Managed via Cloudflare'
                : 'Default subdomain active'}
            </span>
            <Link
              to="/merchant/domain"
              className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-700 flex-shrink-0"
            >
              <span>{tenant.custom_domain ? 'Manage Domain' : 'Connect Domain'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </DashboardLayout>
  );
}
