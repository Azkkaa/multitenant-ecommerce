import React, { useState, useEffect } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  User,
  Mail,
  Phone,
  ShieldCheck,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Package,
  LogOut,
  Save,
  Send,
  KeyRound,
  X
} from 'lucide-react';
import { useTenant } from '../context/TenantContext.jsx';
import { useCustomerAuth } from '../context/CustomerAuthContext.jsx';
import { apiRequest, ApiError } from '../lib/api.js';

function getInitials(name, email) {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function isValidIndonesianMobile(value) {
  if (!value || typeof value !== 'string') return false;
  const cleaned = value.replace(/[\s-]/g, '');
  return /^(\+62|62|0)8[1-9][0-9]{6,10}$/.test(cleaned);
}

function ProfileSkeleton() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-5 w-32 bg-slate-200 rounded-full" />
        <div className="h-8 w-56 bg-slate-200 rounded" />
      </div>
      <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-6 space-y-4">
        <div className="h-5 w-40 bg-slate-200 rounded" />
        <div className="h-10 w-full bg-slate-100 rounded-xl" />
        <div className="h-10 w-full bg-slate-100 rounded-xl" />
      </div>
      <div className="bg-white rounded-2xl border border-[var(--border-tint)] p-6 space-y-4">
        <div className="h-5 w-44 bg-slate-200 rounded" />
        <div className="h-14 w-full bg-slate-100 rounded-xl" />
        <div className="h-14 w-full bg-slate-100 rounded-xl" />
      </div>
    </div>
  );
}

export default function CustomerProfile() {
  const { tenant } = useTenant();
  const { customer, authLoading, logout, refreshProfile, getAccessToken } = useCustomerAuth();
  const navigate = useNavigate();

  // Account Details form state
  const [fullName, setFullName] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [saveSuccess, setSaveSuccess] = useState(null);

  // Email verification state
  const [emailSending, setEmailSending] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailNotice, setEmailNotice] = useState(null);
  const [emailError, setEmailError] = useState(null);

  // Phone OTP verification state
  const [phoneFlowOpen, setPhoneFlowOpen] = useState(false);
  const [phoneStep, setPhoneStep] = useState('phone'); // 'phone' | 'otp'
  const [phoneInput, setPhoneInput] = useState('');
  const [sentPhone, setSentPhone] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [phoneCooldown, setPhoneCooldown] = useState(0);
  const [phoneNotice, setPhoneNotice] = useState(null);
  const [phoneError, setPhoneError] = useState(null);
  const [phoneVerifiedBanner, setPhoneVerifiedBanner] = useState(null);

  useEffect(() => {
    if (customer) {
      setFullName(customer.fullName || '');
    }
  }, [customer?.fullName]);

  useEffect(() => {
    if (emailCooldown <= 0) return undefined;
    const timer = setTimeout(() => setEmailCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [emailCooldown]);

  useEffect(() => {
    if (phoneCooldown <= 0) return undefined;
    const timer = setTimeout(() => setPhoneCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [phoneCooldown]);

  if (!tenant) return null;

  if (authLoading) {
    return <ProfileSkeleton />;
  }

  if (!customer) {
    return <Navigate to="/login" state={{ from: '/profile' }} replace />;
  }

  const trimmedName = fullName.trim();
  const currentName = (customer.fullName || '').trim();
  const hasNameChanged = trimmedName !== currentName;

  const missingVerifications = [];
  if (!customer.emailVerified) missingVerifications.push('Email Address');
  if (!customer.phoneVerified) missingVerifications.push('Phone Number');
  const needsVerification = missingVerifications.length > 0;

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setSaveError('Full name must be between 2 and 100 characters.');
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/api/storefront/profile', {
        method: 'PATCH',
        accessToken: getAccessToken(),
        body: JSON.stringify({ fullName: trimmedName })
      });

      await refreshProfile();
      setSaveSuccess('Your profile has been updated.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        return;
      }
      setSaveError(err?.message || 'Unable to update your profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendEmailVerification = async () => {
    setEmailError(null);
    setEmailNotice(null);
    setEmailSending(true);

    try {
      await apiRequest('/api/storefront/auth/send-email-verification', {
        method: 'POST',
        accessToken: getAccessToken()
      });

      setEmailNotice('Verification link sent to your email. Please check your inbox.');
      setEmailCooldown(60);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        return;
      }
      setEmailError(err?.message || 'Unable to send verification email. Please try again.');
    } finally {
      setEmailSending(false);
    }
  };

  const openPhoneFlow = () => {
    setPhoneFlowOpen(true);
    setPhoneStep('phone');
    setPhoneInput(customer.phone || '');
    setOtpInput('');
    setPhoneError(null);
    setPhoneNotice(null);
    setPhoneVerifiedBanner(null);
  };

  const closePhoneFlow = () => {
    setPhoneFlowOpen(false);
    setPhoneError(null);
    setPhoneNotice(null);
    setOtpInput('');
  };

  const handleSendPhoneOtp = async (e) => {
    if (e) e.preventDefault();
    setPhoneError(null);
    setPhoneNotice(null);

    const targetInput = (phoneStep === 'otp' && sentPhone ? sentPhone : phoneInput).trim();
    if (!isValidIndonesianMobile(targetInput)) {
      setPhoneError('Enter a valid Indonesian WhatsApp number (e.g. 081234567890).');
      return;
    }

    setOtpSending(true);
    try {
      const result = await apiRequest('/api/storefront/auth/send-phone-otp', {
        method: 'POST',
        accessToken: getAccessToken(),
        body: JSON.stringify({ phone: targetInput })
      });

      const normalized = result?.phone || targetInput;
      setSentPhone(normalized);
      setPhoneStep('otp');
      setOtpInput('');
      setPhoneCooldown(60);
      setPhoneNotice(
        result?.message || 'Verification code sent to your WhatsApp. Valid for 5 minutes.'
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        return;
      }
      setPhoneError(err?.message || 'Unable to send WhatsApp OTP. Please try again.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyPhoneOtp = async (e) => {
    e.preventDefault();
    setPhoneError(null);

    const trimmedOtp = otpInput.trim();
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setPhoneError('Please enter the 6-digit numeric code sent to your WhatsApp.');
      return;
    }

    setOtpVerifying(true);
    try {
      await apiRequest('/api/storefront/auth/verify-phone-otp', {
        method: 'POST',
        accessToken: getAccessToken(),
        body: JSON.stringify({ otp: trimmedOtp })
      });

      await refreshProfile();
      setPhoneFlowOpen(false);
      setPhoneStep('phone');
      setOtpInput('');
      setPhoneNotice(null);
      setPhoneVerifiedBanner('Phone number verified successfully.');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        logout();
        return;
      }
      setPhoneError(err?.message || 'Invalid or expired OTP code. Please try again.');
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleSignOut = () => {
    logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="relative w-14 h-14 rounded-2xl bg-[var(--color-primary)] text-white flex items-center justify-center text-lg font-extrabold shadow-xs flex-shrink-0">
            {getInitials(customer.fullName, customer.email)}
            {needsVerification && (
              <span
                className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-500 ring-2 ring-white"
                title="Verification pending"
              />
            )}
          </div>
          <div className="min-w-0">
            <span className="inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[var(--surface-tint-strong)] text-[var(--color-primary)] border border-[var(--border-tint)]">
              {tenant.storeName} Account
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1 truncate">
              {customer.fullName || 'My Profile'}
            </h1>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="flex items-center gap-2.5">
          <Link
            to="/orders"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] hover:text-[var(--color-primary)] transition-colors shadow-2xs"
          >
            <Package className="w-3.5 h-3.5 text-[var(--color-primary)]" />
            <span>My Orders</span>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 transition-colors shadow-2xs"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Verification Reminder Banner */}
      {needsVerification && (
        <div
          role="status"
          className="flex items-start gap-3 p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 shadow-2xs"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-bold">Account verification incomplete</p>
            <p className="text-xs text-amber-800 leading-relaxed">
              Pending verification for:{' '}
              <strong>{missingVerifications.join(' and ')}</strong>. Please verify your account
              details below to keep your {tenant.storeName} account secure and ready for smoother
              order updates.
            </p>
          </div>
        </div>
      )}

      {/* Account Details Card */}
      <section className="bg-white rounded-2xl border border-[var(--border-tint)] shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-[var(--surface-tint)] border-b border-[var(--border-tint)] flex items-center gap-2.5">
          <User className="w-4 h-4 text-[var(--color-primary)]" />
          <h2 className="text-sm font-bold text-slate-900">Account Details</h2>
        </div>

        <form onSubmit={handleSaveProfile} noValidate className="p-6 space-y-5">
          {saveError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <span>{saveError}</span>
            </div>
          )}

          {saveSuccess && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <span className="font-medium">{saveSuccess}</span>
            </div>
          )}

          <div>
            <label htmlFor="profile-fullname" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Full Name
            </label>
            <input
              id="profile-fullname"
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (saveError) setSaveError(null);
                if (saveSuccess) setSaveSuccess(null);
              }}
              placeholder="Your full name"
              disabled={saving}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-tint)] text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] disabled:opacity-60"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Used to pre-fill recipient details when you check out.
            </p>
          </div>

          <div>
            <label htmlFor="profile-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email Address
            </label>
            <input
              id="profile-email"
              type="email"
              value={customer.email || ''}
              readOnly
              disabled
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-600 bg-slate-50 cursor-not-allowed"
            />
          </div>

          <div className="pt-1 flex items-center justify-end">
            <button
              type="submit"
              disabled={saving || !hasNameChanged}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 active:scale-[0.99] transition-all shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Account Verification Card */}
      <section className="bg-white rounded-2xl border border-[var(--border-tint)] shadow-xs overflow-hidden">
        <div className="px-6 py-4 bg-[var(--surface-tint)] border-b border-[var(--border-tint)] flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[var(--color-primary)]" />
          <h2 className="text-sm font-bold text-slate-900">Account Verification</h2>
        </div>

        <div className="divide-y divide-[var(--border-tint)]">
          {/* Email Verification Row */}
          <div className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-tint)] text-[var(--color-primary)] flex items-center justify-center flex-shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">Email Verification</p>
                    {customer.emailVerified ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Verified</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        <AlertCircle className="w-3 h-3" />
                        <span>Unverified</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">{customer.email}</p>
                </div>
              </div>

              {!customer.emailVerified && (
                <button
                  type="button"
                  onClick={handleSendEmailVerification}
                  disabled={emailSending || emailCooldown > 0}
                  className="self-start sm:self-center inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 active:scale-[0.99] transition-all shadow-xs disabled:opacity-55 disabled:cursor-not-allowed flex-shrink-0"
                >
                  {emailSending ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Sending...</span>
                    </>
                  ) : emailCooldown > 0 ? (
                    <span>Resend in {emailCooldown}s</span>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Verify Email</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {emailNotice && (
              <div
                role="status"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                <span className="font-medium leading-relaxed">{emailNotice}</span>
              </div>
            )}

            {emailError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <span className="leading-relaxed">{emailError}</span>
              </div>
            )}
          </div>

          {/* Phone Number Verification Row */}
          <div className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--surface-tint)] border border-[var(--border-tint)] text-[var(--color-primary)] flex items-center justify-center flex-shrink-0">
                  <Phone className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">Phone Number Verification</p>
                    {customer.phoneVerified ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Verified</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        <AlertCircle className="w-3 h-3" />
                        <span>Unverified</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 font-mono">
                    {customer.phone || 'Not linked yet'}
                  </p>
                </div>
              </div>

              {!customer.phoneVerified && !phoneFlowOpen && (
                <button
                  type="button"
                  onClick={openPhoneFlow}
                  className="self-start sm:self-center inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 active:scale-[0.99] transition-all shadow-xs flex-shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Verify Phone</span>
                </button>
              )}
            </div>

            {phoneVerifiedBanner && (
              <div
                role="status"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                <span className="font-medium">{phoneVerifiedBanner}</span>
              </div>
            )}

            {/* Expandable Inline WhatsApp OTP Flow */}
            {!customer.phoneVerified && phoneFlowOpen && (
              <div className="rounded-xl bg-[var(--surface-page)] border border-[var(--border-tint)] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">
                    {phoneStep === 'phone'
                      ? 'Step 1 of 2 — Enter WhatsApp Number'
                      : 'Step 2 of 2 — Enter 6-Digit WhatsApp OTP'}
                  </p>
                  <button
                    type="button"
                    onClick={closePhoneFlow}
                    disabled={otpSending || otpVerifying}
                    className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white transition-colors"
                    aria-label="Close phone verification"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {phoneNotice && (
                  <div
                    role="status"
                    className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                    <span className="font-medium">{phoneNotice}</span>
                  </div>
                )}

                {phoneError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                    <span>{phoneError}</span>
                  </div>
                )}

                {phoneStep === 'phone' ? (
                  <form onSubmit={handleSendPhoneOtp} noValidate className="space-y-3">
                    <div>
                      <label
                        htmlFor="verify-phone-input"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Indonesian WhatsApp Number
                      </label>
                      <input
                        id="verify-phone-input"
                        type="tel"
                        value={phoneInput}
                        onChange={(e) => {
                          setPhoneInput(e.target.value.replace(/[^0-9+\s-]/g, ''));
                          if (phoneError) setPhoneError(null);
                        }}
                        placeholder="08xxxxxxxxxx"
                        disabled={otpSending}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-tint)] text-sm text-slate-900 placeholder-slate-400 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] disabled:opacity-60"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="submit"
                        disabled={otpSending || phoneCooldown > 0}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs disabled:opacity-55 disabled:cursor-not-allowed"
                      >
                        {otpSending ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>Sending OTP...</span>
                          </>
                        ) : phoneCooldown > 0 ? (
                          <span>Resend in {phoneCooldown}s</span>
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            <span>Send 6-Digit OTP</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={closePhoneFlow}
                        disabled={otpSending}
                        className="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-600 bg-white border border-[var(--border-tint)] hover:bg-slate-50 transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyPhoneOtp} noValidate className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>
                        Code sent to <strong className="font-mono text-slate-900">{sentPhone}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPhoneStep('phone');
                          setPhoneError(null);
                          setPhoneNotice(null);
                        }}
                        disabled={otpVerifying || otpSending}
                        className="font-bold text-[var(--color-primary)] hover:underline"
                      >
                        Change number
                      </button>
                    </div>

                    <div>
                      <label
                        htmlFor="verify-otp-input"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        6-Digit Verification Code
                      </label>
                      <input
                        id="verify-otp-input"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={otpInput}
                        onChange={(e) => {
                          setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                          if (phoneError) setPhoneError(null);
                        }}
                        placeholder="000000"
                        disabled={otpVerifying}
                        className="w-full sm:w-48 px-4 py-2.5 rounded-xl border border-[var(--border-tint)] text-center text-lg font-mono font-bold tracking-[0.3em] text-slate-900 placeholder-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] disabled:opacity-60"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="submit"
                        disabled={otpVerifying || otpInput.length !== 6}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[var(--color-primary)] hover:brightness-95 transition-all shadow-xs disabled:opacity-55 disabled:cursor-not-allowed"
                      >
                        {otpVerifying ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>Verifying...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Verify OTP</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSendPhoneOtp()}
                        disabled={otpSending || otpVerifying || phoneCooldown > 0}
                        className="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-[var(--border-tint)] hover:bg-[var(--surface-tint)] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {otpSending
                          ? 'Sending...'
                          : phoneCooldown > 0
                          ? `Resend in ${phoneCooldown}s`
                          : 'Resend OTP'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
