import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Store,
  Upload,
  Link as LinkIcon,
  Trash2,
  Image as ImageIcon,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  Save,
  Sparkles,
  ShoppingBag,
  ShoppingCart,
  X
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { managementApi } from '../../lib/api.js';
import { uploadStoreLogo } from '../../lib/imageUpload.js';

const MAX_STORE_NAME = 80;
const MAX_DESCRIPTION = 500;
const MAX_LOGO_URL = 500;
const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/;
const DEFAULT_THEME_COLOR = '#78350F';

const COLOR_PRESETS = [
  { name: 'Espresso', hex: '#78350F' },
  { name: 'Forest', hex: '#14532D' },
  { name: 'Ocean', hex: '#1D4ED8' },
  { name: 'Terracotta', hex: '#C2410C' },
  { name: 'Berry', hex: '#9D174D' },
  { name: 'Charcoal', hex: '#1F2937' },
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Indigo', hex: '#4338CA' }
];

function isValidHttpsUrl(value) {
  if (!value) return true;
  if (value.length > MAX_LOGO_URL) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getBaselineForm(tenant) {
  return {
    storeName: tenant?.store_name || '',
    description: tenant?.description || '',
    logoUrl: tenant?.logo_url || '',
    themeColor: (tenant?.theme_color || DEFAULT_THEME_COLOR).toUpperCase()
  };
}

export default function StoreSettings() {
  const { tenant, refreshAuth } = useAuth();
  const fileInputRef = useRef(null);
  const toastTimerRef = useRef(null);

  const [form, setForm] = useState(() => getBaselineForm(tenant));
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  // Logo upload state
  const [logoMode, setLogoMode] = useState('upload');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [logoBroken, setLogoBroken] = useState(false);

  // Toast state
  const [toast, setToast] = useState(null);

  // Sync form when tenant data loads or updates
  useEffect(() => {
    if (tenant) {
      setForm(getBaselineForm(tenant));
      setLogoBroken(false);
    }
  }, [tenant]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (message) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  };

  const baseline = useMemo(() => getBaselineForm(tenant), [tenant]);

  const hasChanges = useMemo(() => {
    if (!tenant) return false;
    return (
      form.storeName.trim() !== baseline.storeName.trim() ||
      form.description.trim() !== baseline.description.trim() ||
      form.logoUrl.trim() !== baseline.logoUrl.trim() ||
      form.themeColor.trim().toUpperCase() !== baseline.themeColor.trim().toUpperCase()
    );
  }, [tenant, form, baseline]);

  if (!tenant) {
    return (
      <DashboardLayout title="Store Settings">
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

  const updateField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (submitError) {
      setSubmitError('');
    }
    if (name === 'logoUrl') {
      setLogoBroken(false);
      if (logoError) setLogoError('');
    }
  };

  const handleHexInputChange = (e) => {
    const raw = e.target.value.toUpperCase().replace(/[^#0-9A-F]/g, '');
    const normalized = raw.startsWith('#') ? raw.slice(0, 7) : `#${raw.slice(0, 6)}`;
    updateField('themeColor', normalized);
  };

  const handleLogoUpload = async (file) => {
    if (!file || uploadingLogo) return;

    setLogoError('');
    if (fieldErrors.logoUrl) {
      setFieldErrors((prev) => ({ ...prev, logoUrl: '' }));
    }

    setUploadingLogo(true);
    try {
      const publicUrl = await uploadStoreLogo(tenant.id, file);
      updateField('logoUrl', publicUrl);
    } catch (err) {
      setLogoError(err?.message || 'Failed to upload store logo. Please try again.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      handleLogoUpload(file);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (uploadingLogo) return;
    const dropped = e.dataTransfer?.files?.[0];
    if (dropped) {
      handleLogoUpload(dropped);
    }
  };

  const handleReset = () => {
    setForm(baseline);
    setFieldErrors({});
    setSubmitError('');
    setLogoError('');
    setLogoBroken(false);
  };

  const validate = () => {
    const errors = {};
    const cleanName = form.storeName.trim();
    const cleanDesc = form.description.trim();
    const cleanLogo = form.logoUrl.trim();
    const cleanHex = form.themeColor.trim().toUpperCase();

    if (!cleanName) {
      errors.storeName = 'Store name is required.';
    } else if (cleanName.length < 3 || cleanName.length > MAX_STORE_NAME) {
      errors.storeName = `Store name must be between 3 and ${MAX_STORE_NAME} characters.`;
    }

    if (cleanDesc.length > MAX_DESCRIPTION) {
      errors.description = `Description cannot exceed ${MAX_DESCRIPTION} characters.`;
    }

    if (cleanLogo && !isValidHttpsUrl(cleanLogo)) {
      errors.logoUrl = 'Logo URL must start with https:// and be at most 500 characters.';
    }

    if (!HEX_COLOR_REGEX.test(cleanHex)) {
      errors.themeColor = 'Theme color must be a valid 6-digit hex code (e.g. #78350F).';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (uploadingLogo || !hasChanges) return;
    setSubmitError('');

    if (!validate()) return;

    const payload = {
      storeName: form.storeName.trim(),
      description: form.description.trim() ? form.description.trim() : null,
      themeColor: form.themeColor.trim().toUpperCase(),
      logoUrl: form.logoUrl.trim() ? form.logoUrl.trim() : null
    };

    setSaving(true);
    try {
      await managementApi(`/api/tenants/${tenant.id}/settings`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });

      await refreshAuth();
      showToast('Store settings saved successfully.');
    } catch (err) {
      if (Array.isArray(err?.details)) {
        const nextErrors = {};
        for (const item of err.details) {
          if (item.field) nextErrors[item.field] = item.message;
        }
        if (Object.keys(nextErrors).length > 0) {
          setFieldErrors((prev) => ({ ...prev, ...nextErrors }));
        }
      }
      setSubmitError(err?.message || 'Failed to save store settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const trimmedLogoUrl = form.logoUrl.trim();
  const canShowLogo = Boolean(trimmedLogoUrl) && isValidHttpsUrl(trimmedLogoUrl) && !logoBroken;
  const previewPrimary = HEX_COLOR_REGEX.test(form.themeColor)
    ? form.themeColor.toUpperCase()
    : baseline.themeColor;
  const previewName = form.storeName.trim() || 'Your Store Name';
  const previewDescription =
    form.description.trim() ||
    'Hand-selected quality products crafted and shipped directly from our store.';

  // Dynamic preview CSS tokens mirroring apps/web-tenant/src/index.css
  const previewSurfaceStyle = {
    '--preview-primary': previewPrimary,
    '--preview-page': `color-mix(in srgb, ${previewPrimary} 4%, #FAFAFA)`,
    '--preview-tint': `color-mix(in srgb, ${previewPrimary} 10%, #FFFFFF)`,
    '--preview-tint-strong': `color-mix(in srgb, ${previewPrimary} 16%, #FFFFFF)`,
    '--preview-border': `color-mix(in srgb, ${previewPrimary} 18%, transparent)`
  };

  const canSave = hasChanges && !uploadingLogo && !saving;

  return (
    <DashboardLayout title="Store Settings">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: SETTINGS FORM */}
        <form onSubmit={handleSubmit} noValidate className="lg:col-span-7 space-y-6">
          {submitError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm"
            >
              <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Card 1: Store Identity */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Store Profile</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Customize your public storefront title, tagline, and brand logo.
              </p>
            </div>

            {/* Store Name */}
            <div>
              <label htmlFor="store-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Store Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="store-name"
                type="text"
                value={form.storeName}
                onChange={(e) => updateField('storeName', e.target.value)}
                maxLength={MAX_STORE_NAME}
                placeholder="e.g. Kopi Senja Artisanal Roastery"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                  fieldErrors.storeName ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                }`}
              />
              {fieldErrors.storeName && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.storeName}</p>
              )}
            </div>

            {/* Store Description / Tagline */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="store-description" className="block text-xs font-semibold text-slate-700">
                  Store Description / Tagline{' '}
                  <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {form.description.length} / {MAX_DESCRIPTION}
                </span>
              </div>
              <textarea
                id="store-description"
                rows={3}
                value={form.description}
                onChange={(e) => updateField('description', e.target.value)}
                maxLength={MAX_DESCRIPTION}
                placeholder="Tell shoppers what makes your store unique..."
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                  fieldErrors.description ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                }`}
              />
              {fieldErrors.description && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.description}</p>
              )}
            </div>

            {/* Store Logo (Upload File | Image URL) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Store Logo <span className="text-slate-400 font-normal">(Optional)</span>
                </span>

                <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => {
                      setLogoMode('upload');
                      setLogoError('');
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      logoMode === 'upload'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload File</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={() => {
                      setLogoMode('url');
                      setLogoError('');
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      logoMode === 'url'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <LinkIcon className="w-3 h-3" />
                    <span>Image URL</span>
                  </button>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={handleFileInputChange}
                className="hidden"
              />

              {logoMode === 'upload' ? (
                <div className="space-y-2">
                  {uploadingLogo ? (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5 flex flex-col items-center justify-center gap-2 text-center">
                      <div className="w-6 h-6 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
                      <p className="text-xs font-semibold text-indigo-800">
                        Compressing &amp; uploading logo...
                      </p>
                    </div>
                  ) : trimmedLogoUrl ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-center gap-4">
                      <div className="w-16 h-16 rounded-2xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center flex-shrink-0">
                        {canShowLogo ? (
                          <img
                            src={trimmedLogoUrl}
                            alt="Store logo preview"
                            onError={() => setLogoBroken(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ImageIcon className="w-6 h-6 text-amber-500" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-800">
                          {logoBroken ? 'Logo preview unavailable' : 'Store logo ready'}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                          {trimmedLogoUrl}
                        </p>
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors"
                          >
                            <Upload className="w-3 h-3" />
                            <span>Change Logo</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => updateField('logoUrl', '')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/70 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove Logo</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => fileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        setIsDragging(false);
                      }}
                      onDrop={handleDrop}
                      className={`rounded-xl border-2 border-dashed p-5 text-center cursor-pointer transition-colors ${
                        isDragging
                          ? 'border-indigo-500 bg-indigo-50/70'
                          : 'border-slate-300 bg-slate-50/50 hover:border-indigo-400 hover:bg-slate-50'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-indigo-600 flex items-center justify-center mx-auto mb-2 shadow-2xs">
                        <Upload className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-semibold text-slate-800">
                        Click to upload logo or drag and drop
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Square JPG, PNG, or WebP (resized up to 512px)
                      </p>
                    </div>
                  )}

                  {(logoError || fieldErrors.logoUrl) && (
                    <p role="alert" className="text-xs text-rose-600 flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                      <span>{logoError || fieldErrors.logoUrl}</span>
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <div className="w-14 h-14 rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center flex-shrink-0">
                    {canShowLogo ? (
                      <img
                        src={trimmedLogoUrl}
                        alt="Store logo preview"
                        onError={() => setLogoBroken(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Store className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <input
                      id="store-logo-url"
                      type="url"
                      value={form.logoUrl}
                      onChange={(e) => updateField('logoUrl', e.target.value)}
                      maxLength={MAX_LOGO_URL}
                      placeholder="https://images.unsplash.com/..."
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                        fieldErrors.logoUrl ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.logoUrl ? (
                      <p className="mt-1 text-xs text-rose-600">{fieldErrors.logoUrl}</p>
                    ) : trimmedLogoUrl && logoBroken ? (
                      <p className="mt-1 text-xs text-amber-700">
                        Logo preview failed to load — verify the URL is publicly accessible.
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-slate-400">
                        Only secure <span className="font-mono">https://</span> image URLs are accepted.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Card 2: Brand Theme Color */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Brand Theme Color</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Choose your primary accent color. Your storefront automatically generates soft tinted surfaces, borders, and button accents from this color.
              </p>
            </div>

            {/* Color Picker + Hex Input */}
            <div className="flex items-start gap-3">
              <label
                htmlFor="theme-color-picker"
                className="relative w-12 h-11 rounded-xl border border-slate-300 overflow-hidden cursor-pointer shadow-2xs flex-shrink-0"
                style={{ backgroundColor: previewPrimary }}
                title="Pick brand color"
              >
                <input
                  id="theme-color-picker"
                  type="color"
                  value={previewPrimary}
                  onChange={(e) => updateField('themeColor', e.target.value.toUpperCase())}
                  className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                />
              </label>

              <div className="flex-1 max-w-xs">
                <input
                  id="theme-color-hex"
                  type="text"
                  value={form.themeColor}
                  onChange={handleHexInputChange}
                  maxLength={7}
                  placeholder="#78350F"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono font-semibold text-slate-900 uppercase focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                    fieldErrors.themeColor ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.themeColor && (
                  <p className="mt-1 text-xs text-rose-600">{fieldErrors.themeColor}</p>
                )}
              </div>
            </div>

            {/* Curated UMKM Color Presets */}
            <div>
              <span className="block text-xs font-semibold text-slate-600 mb-2.5">
                Curated Brand Presets
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {COLOR_PRESETS.map((preset) => {
                  const selected = previewPrimary === preset.hex;
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => updateField('themeColor', preset.hex)}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-all ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-md border border-black/10 flex-shrink-0"
                        style={{ backgroundColor: preset.hex }}
                      />
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        {preset.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Form Action Footer */}
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleReset}
              disabled={!hasChanges || uploadingLogo || saving}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-xs"
            >
              {saving ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Saving Changes...</span>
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

        {/* RIGHT COLUMN: STICKY LIVE STOREFRONT PREVIEW */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-3">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Live Storefront Preview
            </span>
            {hasChanges && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                Unsaved changes
              </span>
            )}
          </div>

          <div
            style={previewSurfaceStyle}
            className="rounded-2xl border border-slate-200 overflow-hidden shadow-sm bg-[var(--preview-page)] transition-colors duration-200"
          >
            {/* Preview Top Announcement Bar */}
            <div
              className="text-white text-[10px] font-medium py-1.5 px-3 text-center truncate"
              style={{ backgroundColor: 'var(--preview-primary)' }}
            >
              Selamat datang di {previewName} &mdash; Pengiriman cepat &amp; aman
            </div>

            {/* Preview Navbar */}
            <div
              className="bg-white/90 px-4 py-3 flex items-center justify-between gap-3 border-b"
              style={{ borderColor: 'var(--preview-border)' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {canShowLogo ? (
                  <img
                    src={trimmedLogoUrl}
                    alt={previewName}
                    onError={() => setLogoBroken(true)}
                    className="w-8 h-8 rounded-lg object-cover border flex-shrink-0"
                    style={{ borderColor: 'var(--preview-border)' }}
                  />
                ) : (
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-white flex-shrink-0"
                    style={{ backgroundColor: 'var(--preview-primary)' }}
                  >
                    <Store className="w-4 h-4" />
                  </div>
                )}
                <span className="text-xs font-bold text-slate-900 truncate">{previewName}</span>
              </div>

              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold text-slate-800 flex-shrink-0"
                style={{
                  backgroundColor: 'var(--preview-tint)',
                  borderColor: 'var(--preview-border)'
                }}
              >
                <ShoppingBag className="w-3.5 h-3.5" style={{ color: 'var(--preview-primary)' }} />
                <span>Cart</span>
                <span
                  className="w-4 h-4 rounded-full text-[10px] font-bold text-white inline-flex items-center justify-center"
                  style={{ backgroundColor: 'var(--preview-primary)' }}
                >
                  2
                </span>
              </div>
            </div>

            {/* Preview Framed Hero & Sample Product Card */}
            <div className="p-4 space-y-4">
              <div
                className="rounded-xl p-4 border space-y-2.5"
                style={{
                  backgroundColor: 'var(--preview-tint)',
                  borderColor: 'var(--preview-border)'
                }}
              >
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border"
                  style={{
                    backgroundColor: 'var(--preview-tint-strong)',
                    color: 'var(--preview-primary)',
                    borderColor: 'var(--preview-border)'
                  }}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Official Online Store</span>
                </span>

                <h3 className="text-base font-extrabold text-slate-900 leading-snug break-words">
                  {previewName}
                </h3>

                <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                  {previewDescription}
                </p>
              </div>

              {/* Sample Product Card demonstrating crisp white surface + themed CTA */}
              <div
                className="bg-white rounded-xl border p-3.5 flex items-center justify-between gap-3 shadow-2xs"
                style={{ borderColor: 'var(--preview-border)' }}
              >
                <div className="min-w-0">
                  <span
                    className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold mb-1"
                    style={{
                      backgroundColor: 'var(--preview-tint)',
                      color: 'var(--preview-primary)'
                    }}
                  >
                    Signature Item
                  </span>
                  <p className="text-xs font-bold text-slate-900 truncate">Featured Product</p>
                  <p className="text-xs font-extrabold text-slate-800 mt-0.5">Rp 85.000</p>
                </div>

                <span
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-[11px] font-semibold text-white flex-shrink-0 shadow-2xs"
                  style={{ backgroundColor: 'var(--preview-primary)' }}
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>Add to Cart</span>
                </span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Success Toast */}
      {toast && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border bg-slate-900 text-white border-slate-700 text-xs font-semibold max-w-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-white p-0.5"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </aside>
      )}
    </DashboardLayout>
  );
}
