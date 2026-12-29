import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Truck,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  X,
  AlertCircle,
  CheckCircle2,
  Clock
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { managementApi } from '../../lib/api.js';
import { formatIDR } from '../../lib/format.js';

function StatusToggle({ isActive, disabled, onToggle, methodName }) {
  return (
    <div className="inline-flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={isActive}
        aria-label={`Toggle ${methodName} status`}
        disabled={disabled}
        onClick={onToggle}
        className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed ${
          isActive ? 'bg-emerald-500' : 'bg-slate-300'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ${
            isActive ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
      <span
        className={`text-xs font-semibold ${isActive ? 'text-emerald-700' : 'text-slate-500'}`}
      >
        {isActive ? 'Active' : 'Inactive'}
      </span>
    </div>
  );
}

function CostDisplay({ cost }) {
  const amount = Number(cost) || 0;
  if (amount === 0) {
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        Gratis
      </span>
    );
  }

  return <span className="font-bold text-slate-900 tabular-nums">{formatIDR(amount)}</span>;
}

function ShippingSkeleton() {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden animate-pulse">
      <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <div className="h-4 w-40 bg-slate-200 rounded" />
        <div className="h-4 w-20 bg-slate-100 rounded" />
      </div>
      <div className="divide-y divide-slate-100 p-6 space-y-4">
        {[1, 2, 3].map((idx) => (
          <div key={idx} className="pt-4 first:pt-0 flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="h-4 w-44 bg-slate-200 rounded" />
              <div className="h-3 w-64 bg-slate-100 rounded" />
            </div>
            <div className="h-5 w-24 bg-slate-200 rounded" />
            <div className="h-6 w-16 bg-slate-100 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ShippingFormModal({ isOpen, initialMethod, onClose, onSaved }) {
  const isEditing = Boolean(initialMethod);

  const [name, setName] = useState('');
  const [cost, setCost] = useState('0');
  const [estimatedDays, setEstimatedDays] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setName(initialMethod?.name || '');
    setCost(
      initialMethod?.cost !== undefined && initialMethod?.cost !== null
        ? String(initialMethod.cost)
        : '0'
    );
    setEstimatedDays(initialMethod?.estimated_days || '');
    setDescription(initialMethod?.description || '');
    setIsActive(initialMethod ? Boolean(initialMethod.is_active) : true);
    setFormError('');
  }, [isOpen, initialMethod]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const parsedCost = Number(cost);
  const costPreview =
    cost !== '' && Number.isFinite(parsedCost) && parsedCost >= 0
      ? parsedCost === 0
        ? 'Gratis Ongkir'
        : formatIDR(parsedCost)
      : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setFormError('Nama metode pengiriman harus antara 2 hingga 80 karakter.');
      return;
    }

    if (cost === '' || !Number.isInteger(Number(cost)) || Number(cost) < 0) {
      setFormError('Biaya ongkir harus berupa angka bulat minimal 0.');
      return;
    }

    const trimmedEst = estimatedDays.trim();
    if (trimmedEst.length > 50) {
      setFormError('Estimasi pengiriman maksimal 50 karakter.');
      return;
    }

    const trimmedDesc = description.trim();
    if (trimmedDesc.length > 200) {
      setFormError('Deskripsi maksimal 200 karakter.');
      return;
    }

    const payload = {
      name: trimmedName,
      cost: Number(cost),
      estimatedDays: trimmedEst || null,
      description: trimmedDesc || null,
      isActive
    };

    setSubmitting(true);
    try {
      if (isEditing) {
        await managementApi(`/api/merchant/shipping-methods/${initialMethod.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload)
        });
      } else {
        await managementApi('/api/merchant/shipping-methods', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
      }

      onSaved(isEditing ? 'Metode pengiriman berhasil diperbarui.' : 'Metode pengiriman ditambahkan.');
    } catch (err) {
      setFormError(err?.message || 'Gagal menyimpan metode pengiriman.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={() => {
          if (!submitting) onClose();
        }}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shipping-modal-title"
        className="relative z-10 w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h2 id="shipping-modal-title" className="text-base font-bold text-slate-900">
                {isEditing ? 'Edit Shipping Method' : 'Add Shipping Method'}
              </h2>
              <p className="text-xs text-slate-500">
                Konfigurasi opsi pengiriman yang muncul saat pelanggan checkout.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {formError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div>
            <label htmlFor="shipping-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="shipping-name"
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. JNE Reguler, Kurir Toko"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="shipping-cost"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Cost (Rp) <span className="text-rose-500">*</span>
              </label>
              <input
                id="shipping-cost"
                type="number"
                required
                min={0}
                step={1}
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
              <div className="mt-1 flex items-center justify-between text-[11px]">
                <span className="text-slate-500">Isi 0 untuk Gratis Ongkir</span>
                {costPreview && (
                  <span
                    className={`font-semibold ${
                      parsedCost === 0 ? 'text-emerald-700' : 'text-indigo-700'
                    }`}
                  >
                    {costPreview}
                  </span>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="shipping-est"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Estimated Delivery
              </label>
              <input
                id="shipping-est"
                type="text"
                maxLength={50}
                value={estimatedDays}
                onChange={(e) => setEstimatedDays(e.target.value)}
                placeholder="e.g. 2-3 hari"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="shipping-desc" className="block text-xs font-semibold text-slate-700">
                Description
              </label>
              <span className="text-[11px] text-slate-400">{description.length}/200</span>
            </div>
            <textarea
              id="shipping-desc"
              rows={3}
              maxLength={200}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Catatan tambahan pengiriman, area jangkauan, atau jam operasional"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
            />
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <span className="block text-xs font-semibold text-slate-800">Active</span>
              <span className="block text-[11px] text-slate-500">
                Tampilkan opsi pengiriman ini di halaman checkout storefront
              </span>
            </div>
          </label>

          {/* Footer */}
          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 transition-colors shadow-xs"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <span>{isEditing ? 'Save Changes' : 'Add Method'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DeleteShippingModal({ method, deleting, errorMessage, onClose, onConfirm }) {
  useEffect(() => {
    if (!method) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !deleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [method, deleting, onClose]);

  if (!method) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={() => {
          if (!deleting) onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-shipping-title"
        className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center flex-shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="delete-shipping-title" className="text-base font-bold text-slate-900">
              Delete Shipping Method
            </h2>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Hapus metode pengiriman <strong className="text-slate-900">{method.name}</strong>?
              Pelanggan tidak akan lagi dapat memilih opsi ini saat checkout.
            </p>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60 transition-colors shadow-xs"
          >
            {deleting ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Deleting...</span>
              </>
            ) : (
              <span>Delete</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MerchantShipping() {
  const [methods, setMethods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMethod, setEditingMethod] = useState(null);

  const [togglingIds, setTogglingIds] = useState(() => new Set());
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, tone = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, tone });
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const fetchShippingMethods = useCallback(async ({ silent = false } = {}) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const result = await managementApi('/api/merchant/shipping-methods', { method: 'GET' });
      setMethods(Array.isArray(result?.data) ? result.data : []);
    } catch (err) {
      setError(err?.message || 'Gagal memuat daftar metode pengiriman.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchShippingMethods();
  }, [fetchShippingMethods]);

  const handleOpenCreate = () => {
    setEditingMethod(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (method) => {
    setEditingMethod(method);
    setModalOpen(true);
  };

  const handleSaved = (message) => {
    setModalOpen(false);
    setEditingMethod(null);
    showToast(message, 'success');
    fetchShippingMethods({ silent: true });
  };

  const handleToggleStatus = async (method) => {
    setTogglingIds((prev) => new Set(prev).add(method.id));
    try {
      const result = await managementApi(`/api/merchant/shipping-methods/${method.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !method.is_active })
      });
      const updated = result?.data;
      if (updated) {
        setMethods((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        showToast(
          updated.is_active
            ? `${updated.name} diaktifkan.`
            : `${updated.name} dinonaktifkan.`,
          'success'
        );
      } else {
        fetchShippingMethods({ silent: true });
      }
    } catch (err) {
      showToast(err?.message || 'Gagal memperbarui status metode pengiriman.', 'error');
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(method.id);
        return next;
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');

    try {
      await managementApi(`/api/merchant/shipping-methods/${deleteTarget.id}`, {
        method: 'DELETE'
      });
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      showToast(`Metode pengiriman "${deletedName}" dihapus.`, 'success');
      fetchShippingMethods({ silent: true });
    } catch (err) {
      setDeleteError(err?.message || 'Gagal menghapus metode pengiriman.');
    } finally {
      setDeleting(false);
    }
  };

  const headerActions = (
    <>
      <button
        type="button"
        disabled={loading || refreshing}
        onClick={() => fetchShippingMethods({ silent: true })}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 disabled:opacity-50 transition-colors"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        <span className="hidden sm:inline">Refresh</span>
      </button>
      <button
        type="button"
        onClick={handleOpenCreate}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
      >
        <Plus className="w-4 h-4" />
        <span>Add Shipping Method</span>
      </button>
    </>
  );

  return (
    <DashboardLayout title="Shipping Methods" headerActions={headerActions}>
      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs sm:text-sm flex items-center justify-between gap-3 ${
            toast.tone === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            )}
            <span className="font-medium">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-lg opacity-60 hover:opacity-100"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading && <ShippingSkeleton />}

      {/* Error State */}
      {!loading && error && (
        <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Gagal Memuat Metode Pengiriman</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{error}</p>
          <button
            type="button"
            onClick={() => fetchShippingMethods()}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Coba Lagi</span>
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && methods.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto mb-4">
            <Truck className="w-7 h-7" />
          </div>
          <h2 className="text-base font-bold text-slate-900">Belum Ada Metode Pengiriman</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
            Tambahkan minimal satu opsi pengiriman (seperti JNE Reguler, Kurir Toko, atau Ambil di
            Toko) agar pelanggan dapat menyelesaikan checkout di storefront Anda.
          </p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-6 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Shipping Method</span>
          </button>
        </div>
      )}

      {/* Shipping Methods Table & Mobile Cards */}
      {!loading && !error && methods.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Configured Shipping Methods</h2>
                <p className="text-xs text-slate-500">
                  {methods.length} metode pengiriman ({methods.filter((m) => m.is_active).length}{' '}
                  aktif)
                </p>
              </div>
            </div>
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-6 py-3">Name &amp; Description</th>
                  <th className="px-4 py-3">Cost</th>
                  <th className="px-4 py-3">Estimated Days</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {methods.map((method) => {
                  const isToggling = togglingIds.has(method.id);

                  return (
                    <tr key={method.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4 max-w-md">
                        <p className="text-sm font-semibold text-slate-900">{method.name}</p>
                        {method.description && (
                          <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                            {method.description}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <CostDisplay cost={method.cost} />
                      </td>
                      <td className="px-4 py-4 text-slate-600 whitespace-nowrap">
                        {method.estimated_days ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            <span>{method.estimated_days}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <StatusToggle
                          isActive={Boolean(method.is_active)}
                          disabled={isToggling}
                          onToggle={() => handleToggleStatus(method)}
                          methodName={method.name}
                        />
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(method)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(method);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200/70 hover:bg-rose-100 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-slate-100">
            {methods.map((method) => {
              const isToggling = togglingIds.has(method.id);

              return (
                <div key={method.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">{method.name}</p>
                      {method.description && (
                        <p className="text-xs text-slate-500 mt-0.5">{method.description}</p>
                      )}
                    </div>
                    <CostDisplay cost={method.cost} />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3 text-xs text-slate-600">
                      <span>Est: {method.estimated_days || '—'}</span>
                    </div>
                    <StatusToggle
                      isActive={Boolean(method.is_active)}
                      disabled={isToggling}
                      onToggle={() => handleToggleStatus(method)}
                      methodName={method.name}
                    />
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(method)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError('');
                        setDeleteTarget(method);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200/70 hover:bg-rose-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Add / Edit Modal */}
      <ShippingFormModal
        isOpen={modalOpen}
        initialMethod={editingMethod}
        onClose={() => {
          setModalOpen(false);
          setEditingMethod(null);
        }}
        onSaved={handleSaved}
      />

      {/* Delete Confirmation Modal */}
      <DeleteShippingModal
        method={deleteTarget}
        deleting={deleting}
        errorMessage={deleteError}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError('');
        }}
        onConfirm={handleConfirmDelete}
      />
    </DashboardLayout>
  );
}
