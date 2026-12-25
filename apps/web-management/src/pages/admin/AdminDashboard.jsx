import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Store,
  Globe,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  Building2
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { managementApi } from '../../lib/api.js';

function KpiCard({ label, value, subtitle, icon: Icon, tone = 'slate' }) {
  const toneStyles = {
    indigo: 'bg-indigo-50 text-indigo-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
    slate: 'bg-slate-100 text-slate-600'
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        {Icon && (
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${toneStyles[tone] || toneStyles.slate}`}>
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>
      <p className="mt-3 text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
        {value ?? 0}
      </p>
      {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 h-28" />
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 h-28" />
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 h-28" />
        ))}
      </div>
    </div>
  );
}

export default function AdminDashboard() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const fetchOverview = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const data = await managementApi('/api/admin/overview', { method: 'GET' });
      setOverview(data);
    } catch (err) {
      setError(err?.message || 'Failed to load platform metrics.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview(false);
  }, [fetchOverview]);

  const headerActions = (
    <button
      type="button"
      onClick={() => fetchOverview(true)}
      disabled={loading || refreshing}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors disabled:opacity-60"
    >
      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
      <span>Refresh</span>
    </button>
  );

  return (
    <DashboardLayout title="Platform Overview" headerActions={headerActions}>
      {/* Privacy Notice Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-indigo-50 text-indigo-600 flex-shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <span>Aggregate operational metrics only — no customer or merchant PII exposed</span>
        </div>
      </div>

      {loading ? (
        <OverviewSkeleton />
      ) : error ? (
        <div
          role="alert"
          className="bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-xs"
        >
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Unable to Load Metrics</h2>
          <p className="mt-1 text-sm text-slate-500">{error}</p>
          <button
            type="button"
            onClick={() => fetchOverview(false)}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <>
          {/* Users Section */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Platform Accounts
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <KpiCard
                label="Total Customers"
                value={overview?.users?.totalCustomers}
                subtitle="Registered shopper profiles"
                icon={Users}
                tone="indigo"
              />
              <KpiCard
                label="Total Merchants"
                value={overview?.users?.totalMerchants}
                subtitle="Verified store owner profiles"
                icon={Users}
                tone="emerald"
              />
            </div>
          </section>

          {/* Stores Section */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Storefronts
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                label="Total Stores"
                value={overview?.stores?.total}
                subtitle="All provisioned tenants"
                icon={Store}
                tone="indigo"
              />
              <KpiCard
                label="Active Stores"
                value={overview?.stores?.active}
                subtitle="Active subscription"
                icon={Store}
                tone="emerald"
              />
              <KpiCard
                label="Inactive Stores"
                value={overview?.stores?.inactive}
                subtitle="Inactive subscription"
                icon={Store}
                tone="amber"
              />
              <KpiCard
                label="Suspended Stores"
                value={overview?.stores?.suspended}
                subtitle="Suspended status"
                icon={Store}
                tone="rose"
              />
            </div>
          </section>

          {/* Domains Section */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Custom Domains (Cloudflare for SaaS)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <KpiCard
                label="Active Custom Domains"
                value={overview?.domains?.active}
                subtitle="SSL verified and serving traffic"
                icon={Globe}
                tone="emerald"
              />
              <KpiCard
                label="Pending Verification"
                value={overview?.domains?.pending}
                subtitle="Awaiting DNS / SSL validation"
                icon={Globe}
                tone="amber"
              />
            </div>
          </section>

          {/* Call to Action: Stores Directory */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Inspect Non-PII Store Directory</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Search storefronts, filter by subscription status, and monitor Cloudflare domain verification states.
                </p>
              </div>
            </div>
            <Link
              to="/admin/stores"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors flex-shrink-0"
            >
              <span>Open Stores Directory</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </section>
        </>
      )}
    </DashboardLayout>
  );
}
