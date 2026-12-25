import React, { useState, useEffect } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Store,
  Mail,
  Lock,
  Globe,
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Send
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { managementApi } from '../lib/api.js';
import { getRoleHomePath } from '../lib/roles.js';

const PRIMARY_DOMAIN = import.meta.env.VITE_PRIMARY_SAAS_DOMAIN || 'etoko.my.id';

const RESERVED_SUBDOMAINS = new Set([
  'fallback',
  'api',
  'app',
  'www',
  'admin',
  'dashboard',
  'mail',
  'support',
  'billing',
  'status',
  'dev',
  'staging',
  'localhost'
]);

function slugifyStoreName(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export default function Register() {
  const { user, loading, register } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [storeName, setStoreName] = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [subdomainEdited, setSubdomainEdited] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Post-registration email verification state
  const [pendingEmail, setPendingEmail] = useState('');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendNotice, setResendNotice] = useState('');
  const [resendError, setResendError] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setResendCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  if (!loading && user && (user.role === 'admin' || user.role === 'merchant')) {
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }

  const handleStoreNameChange = (e) => {
    const val = e.target.value;
    setStoreName(val);
    if (fieldErrors.storeName) {
      setFieldErrors((prev) => ({ ...prev, storeName: '' }));
    }

    if (!subdomainEdited) {
      const suggested = slugifyStoreName(val);
      setSubdomain(suggested);
      if (fieldErrors.subdomain) {
        setFieldErrors((prev) => ({ ...prev, subdomain: '' }));
      }
    }
  };

  const handleSubdomainChange = (e) => {
    const cleaned = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
    setSubdomainEdited(true);
    setSubdomain(cleaned);
    if (fieldErrors.subdomain) {
      setFieldErrors((prev) => ({ ...prev, subdomain: '' }));
    }
  };

  const validate = () => {
    const errors = {};
    const cleanEmail = email.trim().toLowerCase();
    const cleanStore = storeName.trim();
    const cleanSubdomain = subdomain.trim().toLowerCase();

    if (!cleanEmail) {
      errors.email = 'Email address is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.email = 'Enter a valid email address';
    }

    if (!password) {
      errors.password = 'Password is required';
    } else if (password.length < 8 || password.length > 72) {
      errors.password = 'Password must be between 8 and 72 characters';
    } else if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      errors.password = 'Password must contain at least 1 letter and 1 number';
    }

    if (!cleanStore) {
      errors.storeName = 'Store name is required';
    } else if (cleanStore.length < 3 || cleanStore.length > 80) {
      errors.storeName = 'Store name must be between 3 and 80 characters';
    }

    if (!cleanSubdomain) {
      errors.subdomain = 'Subdomain is required';
    } else if (!/^[a-z0-9]([a-z0-9-]{1,30}[a-z0-9])?$/.test(cleanSubdomain)) {
      errors.subdomain =
        'Subdomain must be 3-32 lowercase letters, numbers, or hyphens (cannot start/end with hyphen)';
    } else if (RESERVED_SUBDOMAINS.has(cleanSubdomain)) {
      errors.subdomain = 'This subdomain is reserved and cannot be used';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!validate()) return;

    setSubmitting(true);
    const cleanEmail = email.trim().toLowerCase();
    try {
      const data = await register({
        email: cleanEmail,
        password,
        storeName: storeName.trim(),
        subdomain: subdomain.trim().toLowerCase()
      });

      if (data?.requiresVerification) {
        setPendingEmail(data.email || cleanEmail);
        setResendCooldown(60);
        setResendNotice('');
        setResendError('');
        return;
      }

      navigate('/merchant', { replace: true });
    } catch (err) {
      if (Array.isArray(err?.details)) {
        const nextErrors = {};
        for (const d of err.details) {
          if (d.field) nextErrors[d.field] = d.message;
        }
        if (Object.keys(nextErrors).length > 0) {
          setFieldErrors((prev) => ({ ...prev, ...nextErrors }));
        }
      }
      setSubmitError(err?.message || 'Unable to create your storefront. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingEmail || resendLoading || resendCooldown > 0) return;

    setResendLoading(true);
    setResendNotice('');
    setResendError('');

    try {
      const data = await managementApi('/api/auth/resend-verification', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email: pendingEmail })
      });

      setResendNotice(
        data?.message || 'A new verification link has been sent. Please check your inbox.'
      );
      setResendCooldown(60);
    } catch (err) {
      setResendError(err?.message || 'Unable to resend verification email. Please try again.');
    } finally {
      setResendLoading(false);
    }
  };

  if (pendingEmail) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-sm">
            <Mail className="w-6 h-6" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-slate-900 tracking-tight">
            Check Your Inbox
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            One last step before launching your storefront
          </p>
        </div>

        <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="bg-white py-8 px-6 sm:px-8 rounded-2xl border border-slate-200 shadow-sm space-y-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-7 h-7" />
            </div>

            <div className="space-y-2">
              <p className="text-sm text-slate-600 leading-relaxed">
                We&apos;ve sent a verification link to{' '}
                <strong className="text-slate-900 break-all">{pendingEmail}</strong>.
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Click the link in your email to verify your merchant account. Your storefront will
                activate automatically once verified.
              </p>
            </div>

            {resendNotice && (
              <div
                role="status"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs text-left"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                <span className="font-medium leading-relaxed">{resendNotice}</span>
              </div>
            )}

            {resendError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs text-left"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <span className="leading-relaxed">{resendError}</span>
              </div>
            )}

            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={resendLoading || resendCooldown > 0}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {resendLoading ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-indigo-300 border-t-indigo-600 rounded-full animate-spin" />
                    <span>Sending verification email...</span>
                  </>
                ) : resendCooldown > 0 ? (
                  <span>Resend in {resendCooldown}s</span>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Resend Verification Email</span>
                  </>
                )}
              </button>

              <Link
                to="/login"
                state={{ registeredEmail: pendingEmail }}
                className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm flex items-center justify-center gap-2"
              >
                <span>Go to Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const previewSubdomain = subdomain || 'your-store';
  const isSubdomainValid =
    Boolean(subdomain) &&
    /^[a-z0-9]([a-z0-9-]{1,30}[a-z0-9])?$/.test(subdomain) &&
    !RESERVED_SUBDOMAINS.has(subdomain);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-sm">
          <Store className="w-6 h-6" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold text-slate-900 tracking-tight">
          Launch Your Online Store
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Create your merchant account and claim your storefront URL
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-6 sm:px-8 rounded-2xl border border-slate-200 shadow-sm">
          {submitError && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div>
              <label htmlFor="storeName" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Store Name
              </label>
              <div className="relative">
                <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="storeName"
                  type="text"
                  value={storeName}
                  onChange={handleStoreNameChange}
                  placeholder="e.g. Kopi Senja Roastery"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                    fieldErrors.storeName ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                  }`}
                />
              </div>
              {fieldErrors.storeName && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.storeName}</p>
              )}
            </div>

            <div>
              <label htmlFor="subdomain" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Storefront Subdomain
              </label>
              <div className="relative">
                <Globe className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="subdomain"
                  type="text"
                  value={subdomain}
                  onChange={handleSubdomainChange}
                  placeholder="kopi-senja"
                  maxLength={32}
                  className={`w-full pl-10 pr-9 py-2.5 rounded-xl border text-sm font-mono text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                    fieldErrors.subdomain ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                  }`}
                />
                {isSubdomainValid && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 absolute right-3 top-1/2 -translate-y-1/2" />
                )}
              </div>

              {/* Live URL Preview */}
              <div className="mt-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between gap-2">
                <span className="text-slate-500 flex-shrink-0">Live URL:</span>
                <span className="font-mono font-semibold text-indigo-700 truncate">
                  https://{previewSubdomain}.{PRIMARY_DOMAIN}
                </span>
              </div>

              {fieldErrors.subdomain && (
                <p className="mt-1.5 text-xs text-rose-600">{fieldErrors.subdomain}</p>
              )}
            </div>

            <div>
              <label htmlFor="email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: '' }));
                  }}
                  placeholder="owner@store.com"
                  className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                    fieldErrors.email ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                  }`}
                />
              </div>
              {fieldErrors.email && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: '' }));
                  }}
                  placeholder="Min. 8 chars with letters & numbers"
                  className={`w-full pl-10 pr-10 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                    fieldErrors.password ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Creating storefront...</span>
                </>
              ) : (
                <>
                  <span>Create Storefront</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-500">
            Already have a merchant account?{' '}
            <Link to="/login" className="font-semibold text-indigo-600 hover:text-indigo-700">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
