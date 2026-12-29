import React, { useState, useEffect, useCallback } from 'react';
import {
  User,
  Mail,
  MapPin,
  MessageCircle,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Save,
  Send,
  KeyRound
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { managementApi } from '../../lib/api.js';

const MAX_FULL_NAME = 100;
const MAX_STORE_ADDRESS = 500;
const OTP_COOLDOWN_SECONDS = 60;

function ProfileSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div className="h-5 w-56 bg-slate-200 rounded" />
        <div className="h-10 w-full bg-slate-100 rounded-xl" />
        <div className="h-10 w-full bg-slate-100 rounded-xl" />
        <div className="h-24 w-full bg-slate-100 rounded-xl" />
        <div className="h-10 w-40 bg-slate-200 rounded-xl" />
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div className="h-5 w-52 bg-slate-200 rounded" />
        <div className="h-10 w-full bg-slate-100 rounded-xl" />
        <div className="h-10 w-40 bg-slate-200 rounded-xl" />
      </div>
    </div>
  );
}

export default function MerchantProfile() {
  const { refreshAuth } = useAuth();

  const [merchant, setMerchant] = useState(null);
  const [tenantInfo, setTenantInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Section 1: Profile & Store Address form state
  const [fullName, setFullName] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState(null);

  // Section 2: WhatsApp OTP verification state
  const [phoneInput, setPhoneInput] = useState('');
  const [otpTargetPhone, setOtpTargetPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [phoneNotice, setPhoneNotice] = useState(null);

  const fetchProfile = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setLoadError('');

    try {
      const result = await managementApi('/api/merchant/profile', { method: 'GET' });
      const fetchedMerchant = result?.data?.merchant || null;
      const fetchedTenant = result?.data?.tenant || null;

      setMerchant(fetchedMerchant);
      setTenantInfo(fetchedTenant);
      setFullName(fetchedMerchant?.full_name || '');
      setStoreAddress(fetchedTenant?.store_address || '');
      setPhoneInput((prev) => prev || fetchedMerchant?.phone || '');
    } catch (err) {
      setLoadError(err?.message || 'Gagal memuat informasi profil merchant.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileNotice(null);

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > MAX_FULL_NAME) {
      setProfileNotice({
        type: 'error',
        message: 'Nama lengkap harus antara 2 hingga 100 karakter.'
      });
      return;
    }

    const trimmedAddress = storeAddress.trim();
    if (trimmedAddress.length > MAX_STORE_ADDRESS) {
      setProfileNotice({
        type: 'error',
        message: `Alamat toko maksimal ${MAX_STORE_ADDRESS} karakter.`
      });
      return;
    }

    setSavingProfile(true);
    try {
      const result = await managementApi('/api/merchant/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: trimmedName,
          storeAddress: trimmedAddress || null
        })
      });

      const updatedMerchant = result?.data?.merchant || null;
      const updatedTenant = result?.data?.tenant || null;
      if (updatedMerchant) {
        setMerchant(updatedMerchant);
        setFullName(updatedMerchant.full_name || '');
      }
      if (updatedTenant) {
        setTenantInfo(updatedTenant);
        setStoreAddress(updatedTenant.store_address || '');
      }

      setProfileNotice({
        type: 'success',
        message: 'Informasi akun dan alamat toko berhasil disimpan.'
      });
      refreshAuth().catch(() => {});
    } catch (err) {
      setProfileNotice({
        type: 'error',
        message: err?.message || 'Gagal menyimpan perubahan profil.'
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setPhoneNotice(null);

    const cleanedPhone = phoneInput.trim().replace(/[\s-]/g, '');
    if (!/^(\+62|62|0)8[1-9][0-9]{6,10}$/.test(cleanedPhone)) {
      setPhoneNotice({
        type: 'error',
        message: 'Masukkan nomor WhatsApp Indonesia yang valid (contoh: 081234567890).'
      });
      return;
    }

    setSendingOtp(true);
    try {
      const result = await managementApi('/api/merchant/profile/phone/send-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: cleanedPhone })
      });

      setOtpTargetPhone(result?.phone || cleanedPhone);
      setOtpSent(true);
      setOtpCode('');
      setCooldown(OTP_COOLDOWN_SECONDS);
      setPhoneNotice({
        type: 'info',
        message: result?.message || 'Kode OTP telah dikirim ke WhatsApp Anda.'
      });
    } catch (err) {
      setPhoneNotice({
        type: 'error',
        message: err?.message || 'Gagal mengirim kode OTP. Silakan coba lagi.'
      });
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setPhoneNotice(null);

    const cleanedOtp = otpCode.trim();
    if (!/^\d{6}$/.test(cleanedOtp)) {
      setPhoneNotice({
        type: 'error',
        message: 'Kode OTP harus terdiri dari 6 digit angka.'
      });
      return;
    }

    setVerifyingOtp(true);
    try {
      const targetPhone = otpTargetPhone || phoneInput.trim();
      const result = await managementApi('/api/merchant/profile/phone/verify-otp', {
        method: 'POST',
        body: JSON.stringify({
          phone: targetPhone,
          otp: cleanedOtp
        })
      });

      setOtpSent(false);
      setOtpCode('');
      setCooldown(0);
      if (result?.phone) {
        setPhoneInput(result.phone);
      }

      setPhoneNotice({
        type: 'success',
        message: 'Nomor WhatsApp berhasil diverifikasi dan kini aktif sebagai kontak resmi toko Anda.'
      });

      await fetchProfile({ silent: true });
      refreshAuth().catch(() => {});
    } catch (err) {
      setPhoneNotice({
        type: 'error',
        message: err?.message || 'Verifikasi OTP gagal. Periksa kembali kode Anda.'
      });
    } finally {
      setVerifyingOtp(false);
    }
  };

  const headerActions = (
    <button
      type="button"
      disabled={loading || refreshing}
      onClick={() => fetchProfile({ silent: true })}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-50 transition-colors"
    >
      <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
      <span>Refresh</span>
    </button>
  );

  return (
    <DashboardLayout title="Merchant Profile" headerActions={headerActions}>
      {loading && <ProfileSkeleton />}

      {!loading && loadError && (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Gagal Memuat Profil</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{loadError}</p>
          <button
            type="button"
            onClick={() => fetchProfile()}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {!loading && !loadError && merchant && (
        <div className="max-w-3xl space-y-6">
          {/* Section 1: Informasi Akun & Alamat Toko */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Informasi Akun &amp; Alamat Toko</h2>
                <p className="text-xs text-slate-500">
                  Kelola detail pemilik akun dan lokasi toko {tenantInfo?.store_name || 'Anda'}.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="p-6 space-y-5">
              {profileNotice && (
                <div
                  role="status"
                  className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                    profileNotice.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {profileNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  )}
                  <span className="font-medium">{profileNotice.message}</span>
                </div>
              )}

              {/* Read-only Email with Verification Badge */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="merchant-email" className="text-xs font-semibold text-slate-700">
                    Email
                  </label>
                  {merchant.email_verified ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Terverifikasi</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Belum Terverifikasi</span>
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="merchant-email"
                    type="email"
                    readOnly
                    value={merchant.email || ''}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600 cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Editable Nama Lengkap */}
              <div>
                <label
                  htmlFor="merchant-fullname"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Nama Lengkap <span className="text-rose-500">*</span>
                </label>
                <input
                  id="merchant-fullname"
                  type="text"
                  required
                  maxLength={MAX_FULL_NAME}
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (profileNotice) setProfileNotice(null);
                  }}
                  placeholder="Nama lengkap pemilik toko"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
              </div>

              {/* Editable Alamat Toko */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="store-address"
                    className="text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    <span>Alamat Toko</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {storeAddress.length}/{MAX_STORE_ADDRESS}
                  </span>
                </div>
                <textarea
                  id="store-address"
                  rows={3}
                  maxLength={MAX_STORE_ADDRESS}
                  value={storeAddress}
                  onChange={(e) => {
                    setStoreAddress(e.target.value);
                    if (profileNotice) setProfileNotice(null);
                  }}
                  placeholder="Jl. Contoh No. 123, Kota, Provinsi, Kode Pos"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Alamat ini dapat ditampilkan sebagai informasi lokasi toko Anda.
                </p>
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition-colors shadow-xs"
                >
                  {savingProfile ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Simpan Perubahan</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </section>

          {/* Section 2: Verifikasi Nomor WhatsApp */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center flex-shrink-0">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Verifikasi Nomor WhatsApp</h2>
                  <p className="text-xs text-slate-500">
                    Nomor WhatsApp yang terverifikasi akan ditampilkan sebagai tombol kontak resmi di
                    storefront Anda.
                  </p>
                </div>
              </div>

              {merchant.phone_verified ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Terverifikasi</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Belum Terverifikasi</span>
                </span>
              )}
            </div>

            <div className="p-6 space-y-5">
              {/* Current Saved Phone Summary */}
              {merchant.phone && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Nomor WhatsApp Saat Ini</span>
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      {merchant.phone}
                    </span>
                  </div>
                  {merchant.phone_verified && (
                    <span className="text-emerald-700 font-semibold">Aktif di Storefront</span>
                  )}
                </div>
              )}

              {/* OTP Feedback Banner */}
              {phoneNotice && (
                <div
                  role="status"
                  className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                    phoneNotice.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : phoneNotice.type === 'error'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-indigo-50 border-indigo-200 text-indigo-800'
                  }`}
                >
                  {phoneNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
                  ) : phoneNotice.type === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                  ) : (
                    <MessageCircle className="w-4 h-4 text-indigo-600 flex-shrink-0 mt-0.5" />
                  )}
                  <span className="font-medium leading-relaxed">{phoneNotice.message}</span>
                </div>
              )}

              {/* Step 1: Enter WhatsApp Number & Send OTP */}
              <form onSubmit={handleSendOtp} className="space-y-3">
                <label
                  htmlFor="merchant-whatsapp"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {merchant.phone_verified ? 'Ubah / Verifikasi Ulang Nomor WhatsApp' : 'Nomor WhatsApp'}
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    id="merchant-whatsapp"
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value.replace(/[^0-9+\s-]/g, ''));
                      if (phoneNotice?.type === 'error') setPhoneNotice(null);
                    }}
                    placeholder="e.g. 081234567890"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono text-slate-900 placeholder-slate-400 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingOtp || cooldown > 0}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-xs flex-shrink-0"
                  >
                    {sendingOtp ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Mengirim...</span>
                      </>
                    ) : cooldown > 0 ? (
                      <span>Kirim Ulang ({cooldown}d)</span>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Kirim Kode OTP</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Step 2: Enter 6-Digit OTP & Verify */}
              {otpSent && (
                <form
                  onSubmit={handleVerifyOtp}
                  className="pt-4 border-t border-slate-200 space-y-3"
                >
                  <label
                    htmlFor="merchant-otp"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Kode OTP (6 Digit) — dikirim ke{' '}
                    <span className="font-mono text-slate-900">{otpTargetPhone}</span>
                  </label>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="merchant-otp"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Masukkan 6 digit kode OTP"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono tracking-widest text-slate-900 placeholder-slate-400 placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={verifyingOtp || otpCode.length !== 6}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-xs flex-shrink-0"
                    >
                      {verifyingOtp ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Memverifikasi...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>Verifikasi OTP</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </section>
        </div>
      )}
    </DashboardLayout>
  );
}
