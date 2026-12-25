import React, { useState } from 'react';
import {
  Globe,
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  ArrowRight,
  Info
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { managementApi } from '../../lib/api.js';
import { getStatusBadge } from '../../lib/roles.js';

const PRIMARY_DOMAIN = (import.meta.env.VITE_PRIMARY_SAAS_DOMAIN || 'azkafaza.my.id').toLowerCase();
const FQDN_REGEX = /^(?!-)[a-z0-9-]{1,63}(?<!-)(\.[a-z0-9-]{1,63})+$/;

function normalizeDomainInput(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
}

function validateExternalDomain(domain) {
  if (!domain) {
    return 'Please enter your custom domain name.';
  }
  if (/\s/.test(domain)) {
    return 'Domain name cannot contain spaces.';
  }
  if (domain.includes('/')) {
    return 'Enter only the domain name without URL paths (e.g. shop.yourbrand.com).';
  }
  if (domain.includes(':')) {
    return 'Enter only the domain name without port numbers.';
  }
  if (domain === 'localhost' || domain.endsWith('.localhost')) {
    return 'Localhost cannot be used as a custom domain.';
  }
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(domain)) {
    return 'IP addresses are not allowed. Please enter a valid domain name.';
  }
  if (domain === PRIMARY_DOMAIN || domain.endsWith(`.${PRIMARY_DOMAIN}`)) {
    return `Subdomains of ${PRIMARY_DOMAIN} are already provided automatically. Enter an external domain you own (e.g. shop.yourbrand.com).`;
  }
  if (domain.length < 3 || domain.length > 253 || !FQDN_REGEX.test(domain)) {
    return 'Please enter a valid fully qualified domain name (e.g. shop.yourbrand.com).';
  }
  return '';
}

function extractTxtRecords(dnsInstructions, domain, persistedTxtValue) {
  const txt = dnsInstructions?.txt;

  if (Array.isArray(txt)) {
    return txt
      .filter((item) => item && item.value)
      .map((item) => ({
        name: item.name || `_cf-custom-hostname.${domain}`,
        value: item.value
      }));
  }

  if (txt && typeof txt === 'object' && txt.value) {
    return [
      {
        name: txt.name || `_cf-custom-hostname.${domain}`,
        value: txt.value
      }
    ];
  }

  if (persistedTxtValue && domain) {
    return [
      {
        name: `_cf-custom-hostname.${domain}`,
        value: persistedTxtValue
      }
    ];
  }

  return [];
}

function getCnameDetails(domain, dnsInstructions) {
  const fullName = dnsInstructions?.cname?.name || domain || '';
  const target = dnsInstructions?.cname?.target || `fallback.${PRIMARY_DOMAIN}`;
  const labels = fullName.split('.').filter(Boolean);
  const isApex = labels.length <= 2;

  return {
    hostLabel: isApex ? '@' : labels[0],
    fullName,
    target,
    isApex
  };
}

function CopyButton({ value, copyKey, copiedKey, onCopy, label = 'Copy' }) {
  const isCopied = copiedKey === copyKey;

  return (
    <button
      type="button"
      onClick={() => onCopy(value, copyKey)}
      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors flex-shrink-0"
    >
      {isCopied ? (
        <>
          <Check className="w-3.5 h-3.5 text-emerald-600" />
          <span className="text-emerald-700">Copied!</span>
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

export default function CustomDomain() {
  const { tenant, refreshAuth } = useAuth();

  const [domainInput, setDomainInput] = useState('');
  const [validationError, setValidationError] = useState('');
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [dnsInstructions, setDnsInstructions] = useState(null);
  const [liveStatus, setLiveStatus] = useState({ status: null, sslStatus: null });
  const [copiedKey, setCopiedKey] = useState(null);

  const handleCopy = (text, key) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  if (!tenant) {
    return (
      <DashboardLayout title="Custom Domain">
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

  const defaultStoreUrl = tenant.subdomain
    ? `https://${tenant.subdomain}.${PRIMARY_DOMAIN}`
    : null;

  const effectiveStatus = (liveStatus.status || tenant.cf_status || '').toLowerCase();
  const hasCustomDomain = Boolean(tenant.custom_domain);
  const isActive = hasCustomDomain && effectiveStatus === 'active';

  const handleDomainChange = (e) => {
    const cleaned = e.target.value
      .toLowerCase()
      .replace(/^https?:\/\//i, '')
      .replace(/\s+/g, '');
    setDomainInput(cleaned);
    if (validationError) setValidationError('');
    if (apiError) setApiError('');
  };

  const handleConnectDomain = async (e) => {
    e.preventDefault();
    setApiError('');

    const normalized = normalizeDomainInput(domainInput);
    setDomainInput(normalized);

    const errMsg = validateExternalDomain(normalized);
    if (errMsg) {
      setValidationError(errMsg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await managementApi(`/api/tenants/${tenant.id}/custom-domain`, {
        method: 'POST',
        body: JSON.stringify({ domain: normalized })
      });

      setDnsInstructions(res?.dnsInstructions || null);
      setLiveStatus({
        status: res?.status || 'pending',
        sslStatus: null
      });
      setDomainInput('');

      await refreshAuth();
    } catch (err) {
      if (err?.status === 429) {
        setApiError(
          'Rate limit reached (max 15 domain requests per 15 minutes). Please wait a few minutes before trying again.'
        );
      } else {
        setApiError(err?.message || 'Unable to register custom domain. Please verify the domain and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async () => {
    setApiError('');
    setCheckingStatus(true);

    try {
      const res = await managementApi(`/api/tenants/${tenant.id}/custom-domain/status`, {
        method: 'GET'
      });

      const nextStatus = res?.status || 'pending';
      const nextSsl = res?.sslStatus || null;

      setLiveStatus({
        status: nextStatus,
        sslStatus: nextSsl
      });

      if (nextStatus !== tenant.cf_status) {
        await refreshAuth();
      }
    } catch (err) {
      if (err?.status === 429) {
        setApiError(
          'Status checks are rate-limited (max 15 requests per 15 minutes). Please wait a few minutes before rechecking.'
        );
      } else {
        setApiError(err?.message || 'Failed to check verification status. Please try again.');
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  const hostnameBadge = getStatusBadge(effectiveStatus || 'pending');
  const sslBadge = liveStatus.sslStatus ? getStatusBadge(liveStatus.sslStatus) : null;
  const cnameDetails = getCnameDetails(tenant.custom_domain, dnsInstructions);
  const txtRecords = extractTxtRecords(
    dnsInstructions,
    tenant.custom_domain,
    tenant.cf_verification_txt
  );

  return (
    <DashboardLayout title="Custom Domain">
      {/* Top Section: Default Platform Subdomain Card */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Default Platform Subdomain
              </span>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Active
              </span>
            </div>

            {defaultStoreUrl ? (
              <div className="flex items-center gap-2 flex-wrap">
                <a
                  href={defaultStoreUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-base font-mono font-bold text-indigo-600 hover:underline break-all"
                >
                  {defaultStoreUrl}
                </a>
                <a
                  href={defaultStoreUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-slate-400 hover:text-indigo-600 transition-colors"
                  aria-label="Open default storefront"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            ) : (
              <p className="text-sm text-slate-500">No subdomain configured</p>
            )}

            <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
              Your platform subdomain works automatically with SSL enabled. Connect a Custom Domain below only if you want shoppers to access your store using your own external domain (e.g. <span className="font-mono text-slate-700">tokokopi.com</span> or <span className="font-mono text-slate-700">shop.tokokopi.id</span>).
            </p>
          </div>

          {defaultStoreUrl && (
            <CopyButton
              value={defaultStoreUrl}
              copyKey="defaultUrl"
              copiedKey={copiedKey}
              onCopy={handleCopy}
              label="Copy URL"
            />
          )}
        </div>
      </section>

      {/* Main Section: Custom Domain State Machine */}
      {apiError && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-rose-800 text-xs sm:text-sm"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
          <span>{apiError}</span>
        </div>
      )}

      {/* STATE A: NOT CONFIGURED */}
      {!hasCustomDomain && (
        <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
          <div className="flex items-start gap-3.5 mb-6">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Connect an External Domain</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Point a domain you own to your storefront. After registering, we will provide DNS records to verify ownership and issue SSL.
              </p>
            </div>
          </div>

          <form onSubmit={handleConnectDomain} noValidate className="max-w-xl space-y-4">
            <div>
              <label htmlFor="customDomain" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Custom Domain Name
              </label>
              <input
                id="customDomain"
                type="text"
                value={domainInput}
                onChange={handleDomainChange}
                placeholder="shop.yourbrand.com"
                autoComplete="off"
                spellCheck="false"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                  validationError ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                }`}
              />
              {validationError ? (
                <p className="mt-1.5 text-xs text-rose-600">{validationError}</p>
              ) : (
                <p className="mt-1.5 text-xs text-slate-400">
                  Enter a domain without <span className="font-mono">https://</span> (for example: <span className="font-mono">shop.yourbrand.com</span>).
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] transition-all shadow-xs disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Registering Domain...</span>
                </>
              ) : (
                <>
                  <span>Connect Custom Domain</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </section>
      )}

      {/* STATE B: PENDING VERIFICATION */}
      {hasCustomDomain && !isActive && (
        <section className="space-y-6">
          {/* Status Summary Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span>Custom Domain Verification</span>
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${hostnameBadge.badgeClass}`}
                >
                  Hostname: {hostnameBadge.label}
                </span>
                {sslBadge && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${sslBadge.badgeClass}`}
                  >
                    SSL: {sslBadge.label}
                  </span>
                )}
              </div>

              <p className="text-lg font-mono font-bold text-slate-900 break-all">
                {tenant.custom_domain}
              </p>
            </div>

            <button
              type="button"
              onClick={handleCheckStatus}
              disabled={checkingStatus}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs disabled:opacity-60 disabled:cursor-not-allowed flex-shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
              <span>{checkingStatus ? 'Checking Status...' : 'Check Verification Status'}</span>
            </button>
          </div>

          {/* DNS Configuration Instructions Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">DNS Configuration Instructions</h2>
              <p className="text-xs text-slate-500 mt-1">
                Add the following DNS records in your domain registrar&apos;s DNS dashboard (Cloudflare, Niagahoster, Namecheap, etc.).
              </p>
            </div>

            <div className="space-y-4">
              {/* CNAME Record */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded-md text-xs font-mono font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                    CNAME
                  </span>
                  <span className="text-[11px] text-slate-500">Traffic Routing Record</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-white rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold uppercase text-slate-400 block">
                        Host / Name
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-900 break-all">
                        {cnameDetails.hostLabel}
                      </span>
                      {!cnameDetails.isApex && (
                        <span className="block text-[11px] text-slate-400 font-mono truncate">
                          ({cnameDetails.fullName})
                        </span>
                      )}
                    </div>
                    <CopyButton
                      value={cnameDetails.hostLabel}
                      copyKey="cnameName"
                      copiedKey={copiedKey}
                      onCopy={handleCopy}
                    />
                  </div>

                  <div className="bg-white rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold uppercase text-slate-400 block">
                        Target / Value
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-900 break-all">
                        {cnameDetails.target}
                      </span>
                    </div>
                    <CopyButton
                      value={cnameDetails.target}
                      copyKey="cnameTarget"
                      copiedKey={copiedKey}
                      onCopy={handleCopy}
                    />
                  </div>
                </div>

                {cnameDetails.isApex && (
                  <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-2">
                    Apex domain detected (<span className="font-mono">{cnameDetails.fullName}</span>). If your DNS provider does not support root <span className="font-mono">@</span> CNAME records, use a CNAME flattening / ALIAS record or connect a subdomain like <span className="font-mono">shop.{cnameDetails.fullName}</span>.
                  </p>
                )}
              </div>

              {/* TXT Ownership Verification Records */}
              {txtRecords.map((record, index) => (
                <div
                  key={`${record.name}-${index}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-md text-xs font-mono font-bold bg-amber-50 text-amber-700 border border-amber-200">
                      TXT
                    </span>
                    <span className="text-[11px] text-slate-500">Ownership Verification Record</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="bg-white rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[11px] font-semibold uppercase text-slate-400 block">
                          Host / Name
                        </span>
                        <span className="text-xs font-mono font-semibold text-slate-900 break-all">
                          {record.name}
                        </span>
                      </div>
                      <CopyButton
                        value={record.name}
                        copyKey={`txtName-${index}`}
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                      />
                    </div>

                    <div className="bg-white rounded-lg border border-slate-200 p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[11px] font-semibold uppercase text-slate-400 block">
                          Value
                        </span>
                        <span className="text-xs font-mono font-semibold text-slate-900 break-all">
                          {record.value}
                        </span>
                      </div>
                      <CopyButton
                        value={record.value}
                        copyKey={`txtValue-${index}`}
                        copiedKey={copiedKey}
                        onCopy={handleCopy}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              <Info className="w-4 h-4 text-slate-400 flex-shrink-0 mt-0.5" />
              <span>
                DNS propagation typically takes a few minutes, though some providers may take up to 24 hours. Once your records are published, click <strong>Check Verification Status</strong> above.
              </span>
            </div>
          </div>
        </section>
      )}

      {/* STATE C: ACTIVE */}
      {isActive && (
        <section className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Verified &amp; Active</span>
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white text-emerald-700 border border-emerald-200">
                  SSL: {liveStatus.sslStatus || 'Active'}
                </span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <a
                  href={`https://${tenant.custom_domain}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-lg font-mono font-bold text-slate-900 hover:text-emerald-700 hover:underline break-all"
                >
                  https://{tenant.custom_domain}
                </a>
                <a
                  href={`https://${tenant.custom_domain}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-700 hover:text-emerald-900 transition-colors"
                  aria-label="Open custom domain storefront"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>

              <p className="text-xs text-emerald-800">
                Your custom domain is verified and serving HTTPS traffic to your storefront.
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-shrink-0">
              <CopyButton
                value={`https://${tenant.custom_domain}`}
                copyKey="customUrl"
                copiedKey={copiedKey}
                onCopy={handleCopy}
                label="Copy URL"
              />
              <button
                type="button"
                onClick={handleCheckStatus}
                disabled={checkingStatus}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-800 bg-white hover:bg-emerald-100 border border-emerald-200 transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
                <span>{checkingStatus ? 'Rechecking...' : 'Recheck Status'}</span>
              </button>
            </div>
          </div>
        </section>
      )}
    </DashboardLayout>
  );
}
