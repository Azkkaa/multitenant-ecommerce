import React, { useState, useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Store, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import { managementApi } from '../lib/api.js';

export default function VerifyEmail() {
  const { uniq_code } = useParams();
  const [status, setStatus] = useState('loading'); // 'loading' | 'success' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const attemptedCodeRef = useRef(null);

  useEffect(() => {
    if (!uniq_code || !/^[a-f0-9]{64}$/i.test(uniq_code)) {
      setStatus('error');
      setErrorMessage('Verification link is invalid or malformed.');
      return;
    }

    // Ensure single execution per uniq_code under React StrictMode without aborting in-flight state updates
    if (attemptedCodeRef.current === uniq_code) {
      return;
    }
    attemptedCodeRef.current = uniq_code;

    setStatus('loading');
    setErrorMessage('');

    managementApi('/api/auth/verify-email', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ code: uniq_code })
    })
      .then(() => {
        setStatus('success');
      })
      .catch((err) => {
        setStatus('error');
        setErrorMessage(err?.message || 'Verification link is invalid or has expired.');
      });
  }, [uniq_code]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="w-12 h-12 rounded-2xl bg-indigo-600 text-white flex items-center justify-center mx-auto shadow-sm">
          <Store className="w-6 h-6" />
        </div>
        <p className="mt-3 text-xs font-bold uppercase tracking-wider text-indigo-600">
          Merchant Portal
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-9 px-6 sm:px-8 rounded-2xl border border-slate-200 shadow-sm text-center">
          {status === 'loading' && (
            <div className="py-4 space-y-4">
              <div className="w-11 h-11 border-4 border-slate-200 border-t-indigo-600 rounded-full animate-spin mx-auto" />
              <div>
                <h1 className="text-lg font-extrabold text-slate-900">
                  Verifying your merchant email...
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  Please wait while we confirm your account and activate your storefront.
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
                  Email Verified &amp; Store Activated!
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
                  Your merchant email has been confirmed and your storefront is now active. Sign in
                  to start managing your products and store settings.
                </p>
              </div>

              <div className="pt-2">
                <Link
                  to="/login"
                  state={{
                    message: 'Your email has been verified. Please sign in to manage your store.'
                  }}
                  className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm inline-flex items-center justify-center gap-2"
                >
                  <span>Sign In to Merchant Portal</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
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
                <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
                  {errorMessage}
                </p>
              </div>

              <div className="pt-2">
                <Link
                  to="/login"
                  className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-all shadow-sm inline-flex items-center justify-center gap-2"
                >
                  <span>Back to Sign In</span>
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
