import React from 'react';
import { ShieldAlert, Store, SearchX, AlertCircle, RefreshCw } from 'lucide-react';

function getStatusConfig(code, storeName, fallbackMessage) {
  const safeName = storeName ? storeName : 'ini';

  switch (code) {
    case 'TENANT_SUSPENDED':
      return {
        icon: ShieldAlert,
        iconBg: 'bg-rose-50 text-rose-600 border-rose-200',
        badgeText: 'Ditangguhkan',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        title: 'Toko Sedang Ditangguhkan',
        subtitle: `Toko ${safeName} sedang dalam peninjauan atau ditangguhkan sementara. Silakan hubungi pemilik toko untuk informasi lebih lanjut.`
      };
    case 'TENANT_INACTIVE':
      return {
        icon: Store,
        iconBg: 'bg-amber-50 text-amber-600 border-amber-200',
        badgeText: 'Belum Aktif',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
        title: 'Toko Belum Aktif',
        subtitle: `Toko ${safeName} belum aktif atau sedang dalam pemeliharaan. Kembali lagi nanti.`
      };
    case 'TENANT_NOT_FOUND':
      return {
        icon: SearchX,
        iconBg: 'bg-slate-100 text-slate-600 border-slate-200',
        badgeText: '404',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        title: 'Toko Tidak Ditemukan',
        subtitle: 'Alamat toko yang Anda tuju tidak terdaftar.'
      };
    default:
      return {
        icon: AlertCircle,
        iconBg: 'bg-rose-50 text-rose-600 border-rose-200',
        badgeText: 'Gangguan Koneksi',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        title: 'Gagal Memuat Toko',
        subtitle:
          fallbackMessage ||
          'Terjadi kendala saat menghubungkan ke server toko. Silakan coba beberapa saat lagi.'
      };
  }
}

export default function StoreUnavailable({ code, storeName = null, message = '', onRetry }) {
  const config = getStatusConfig(code, storeName, message);
  const Icon = config.icon;

  const handleRetry = () => {
    if (typeof onRetry === 'function') {
      onRetry();
    } else if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 shadow-sm text-center">
        <div
          className={`w-16 h-16 rounded-2xl border flex items-center justify-center mx-auto mb-5 ${config.iconBg}`}
        >
          <Icon className="w-8 h-8" />
        </div>

        <span
          className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${config.badgeClass}`}
        >
          {config.badgeText}
        </span>

        <h1 className="mt-4 text-2xl font-extrabold text-slate-900 tracking-tight">
          {config.title}
        </h1>

        <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">{config.subtitle}</p>

        <button
          type="button"
          onClick={handleRetry}
          className="mt-7 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 active:scale-[0.99] transition-all shadow-xs"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Coba Muat Ulang</span>
        </button>
      </div>
    </div>
  );
}
