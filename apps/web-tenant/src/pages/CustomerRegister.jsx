import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Store, User, Mail, Lock, Eye, EyeOff, AlertCircle, ArrowRight } from 'lucide-react';
import { useTenant } from '../context/TenantContext.jsx';
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx';

export default function CustomerRegister() {
  const { tenant } = useTenant();
  const { customer, authLoading, register } = useCustomerAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const redirectTo =
    typeof location.state?.from === 'string' && location.state.from.startsWith('/')
      ? location.state.from
      : '/profile';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!tenant) return null;

  if (!authLoading && customer) {
    return <Navigate to={redirectTo} replace />;
  }

  const validateForm = () => {
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      return 'Full name must be between 2 and 100 characters.';
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return 'Please enter a valid email address.';
    }

    if (password.length < 8 || password.length > 72) {
      return 'Password must be between 8 and 72 characters.';
    }

    if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
      return 'Password must contain at least 1 letter and 1 number.';
    }

    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    const normalizedEmail = email.trim().toLowerCase();
    try {
      await register(fullName.trim(), normalizedEmail, password);
      navigate('/login', {
        replace: true,
        state: {
          ...(location.state?.from ? { from: location.state.from } : {}),
          registeredEmail: normalizedEmail,
          message: 'Account created successfully. Please sign in.'
        }
      });
    } catch (err) {
      setError(err?.message || 'Unable to create your account. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 sm:px-6 py-12 sm:py-16">
      <div className="bg-white rounded-2xl border border-[var(--border-tint)] shadow-sm overflow-hidden">
        {/* Storefront Brand Header */}
        <div className="bg-[var(--surface-tint)] border-b border-[var(--border-tint)] px-6 py-7 text-center">
          {tenant.logoUrl ? (
            <img
              src={tenant.logoUrl}
              alt={tenant.storeName}
              className="w-14 h-14 rounded-2xl object-cover mx-auto mb-3.5 ring-2 ring-[var(--border-tint)] shadow-xs"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-[var(--color-primary)] text-white flex items-center justify-center mx-auto mb-3.5 shadow-xs">
              <Store className="w-7 h-7" />
            </div>
          )}
          <span className="inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--surface-tint-strong)] text-[var(--color-primary)] border border-[var(--border-tint)]">
            {tenant.storeName}
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 mt-2.5 tracking-tight">
            Create your account
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Save your checkout details and view your order history anytime.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} noValidate className="p-6 sm:p-7 space-y-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="register-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Full Name
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="register-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="e.g. Siti Rahmawati"
                disabled={isSubmitting}
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[var(--border-tint)] text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label htmlFor="register-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="register-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="you@example.com"
                disabled={isSubmitting}
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[var(--border-tint)] text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label htmlFor="register-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Create a secure password"
                disabled={isSubmitting}
                className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[var(--border-tint)] text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500">
              Minimum 8 characters, including at least 1 letter and 1 number.
            </p>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || authLoading}
            className="w-full py-3 px-4 rounded-xl text-sm font-bold text-white bg-[var(--color-primary)] hover:brightness-95 active:scale-[0.99] transition-all shadow-sm flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Creating account...</span>
              </>
            ) : (
              <>
                <span>Create Account</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <p className="text-center text-xs text-slate-600 pt-2">
            Already have an account?{' '}
            <Link
              to="/login"
              state={location.state}
              className="font-bold text-[var(--color-primary)] hover:underline"
            >
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
