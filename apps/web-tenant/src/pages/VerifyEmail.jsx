import React, { useState, useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Store, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import { useTenant } from '../context/TenantContext.jsx';
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx';
import { apiRequest } from '../lib/api.js';

export default function VerifyEmail() {
  const { uniq_code } = useParams();
  const { tenant } = useTenant();
  const { customer, refreshProfile } = useCustomerAuth();

  const [status, setStatus] = useState('loading'); // 'loading' | 'success' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const attemptedCodeRef = useRef(null);

  useEffect(() => {
    if (!uniq_code || !/^[a-f0-9]{64}$/i.test(uniq_code)) {
      setStatus('error');
      setErrorMessage('Verification link is invalid or incomplete.');
      return;
    }

    // Guard against React StrictMode double-invocation consuming single-use token twice
    if (attemptedCodeRef.current === uniq_code) {
      return;
    }
    attemptedCodeRef.current = uniq_code;

    const verify = async () => {
      setStatus('loading');
      setErrorMessage('');

      try {
        await apiRequest('/api/storefront/auth/verify-email', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ code: uniq_code })
        });

        setStatus('success');
        refreshProfile().catch(() => {});
      } catch (err) {
        setStatus('error');
        setErrorMessage(err?.message || 'Verification link is invalid or has expired.');
      }
    };

    verify();
  }, [uniq_code, refreshProfile]);

  if (!tenant) return null;

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <div className="bg-white rounded-2xl border border-[var(--border-tint)] shadow-sm overflow-hidden">
        {/* Storefront Brand Header */}
        <div className="bg-[var(--surface-tint)] border-b border-[var(--border-tint)] px-6 py-6 text-center">
          {tenant.logoUrl ? (
            <img
              src={tenant.logoUrl}
              alt={tenant.storeName}
              className="w-12 h-12 rounded-2xl object-cover mx-auto mb-3 ring-2 ring-[var(--border-tint)] shadow-xs"
            />
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-[var(--color-primary)] text-white flex items-center justify-center mx-auto mb-3 shadow-xs">
              <Store className="w-6 h-6" />
            </div>
          )}
          <span className="inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--surface-tint-strong)] text-[var(--color-primary)] border border-[var(--border-tint)]">
            {tenant.storeName}
          </span>
        </div>

        {/* Verification State Body */}
        <div className="p-7 sm:p-8 text-center">
          {status === 'loading' && (
            <div className="py-4 space-y-4">
              <div className="w-12 h-12 border-4 border-slate-200 border-t-[var(--color-primary)] rounded-full animate-spin mx-auto" />
              <div>
                <h1 className="text-lg font-extrabold text-slate-900">
                  Verifying your email address...
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  Please wait while we confirm your verification link.
                </p>
              </div>
            </div>
          )}

          {status === 'success' && (
            <div className="space-y-5">
              <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-slate-900">
                  Your email has been verified!
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Thank you for confirming your email address for{' '}
                  <strong className="text-slate-900">{tenant.storeName}</strong>.
                </p>
              </div>

              <div className="pt-2">
                {customer ? (
                  <Link
                    to="/profile"
                    className="w-full py-3 px-4 rounded-xl text-sm font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-sm inline-flex items-center justify-center gap-2"
                  >
                    <span>Go to My Profile</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                ) : (
                  <Link
                    to="/login"
                    state={{ message: 'Your email has been verified. Please sign in to continue.' }}
                    className="w-full py-3 px-4 rounded-xl text-sm font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-sm inline-flex items-center justify-center gap-2"
                  >
                    <span>Sign In to Your Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                )}
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-5">
              <div className="w-16 h-16 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
                <AlertCircle className="w-9 h-9" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-slate-900">Verification Failed</h1>
                <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
                  {errorMessage}
                </p>
              </div>

              <div className="pt-2">
                <Link
                  to={customer ? '/profile' : '/login'}
                  className="w-full py-3 px-4 rounded-xl text-sm font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-sm inline-flex items-center justify-center gap-2"
                >
                  <span>{customer ? 'Back to Profile' : 'Back to Sign In'}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
