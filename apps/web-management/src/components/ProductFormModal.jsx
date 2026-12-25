import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  AlertCircle,
  Image as ImageIcon,
  Package,
  Upload,
  Link as LinkIcon,
  Trash2
} from 'lucide-react';
import { formatIDR } from '../lib/format.js';
import { uploadProductImage } from '../lib/imageUpload.js';

const MAX_PRICE = 1000000000;
const MAX_STOCK = 100000;
const MAX_DESCRIPTION = 2000;
const MAX_IMAGE_URL = 500;

function isValidHttpsUrl(value) {
  if (!value) return true;
  if (value.length > MAX_IMAGE_URL) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getInitialFormState(product) {
  if (product) {
    return {
      name: product.name || '',
      category: product.category || 'General',
      price: product.price !== undefined && product.price !== null ? String(product.price) : '',
      stock: product.stock !== undefined && product.stock !== null ? String(product.stock) : '0',
      imageUrl: product.image_url || '',
      description: product.description || '',
      isActive: product.is_active !== undefined ? Boolean(product.is_active) : true
    };
  }
  return {
    name: '',
    category: 'General',
    price: '',
    stock: '0',
    imageUrl: '',
    description: '',
    isActive: true
  };
}

export default function ProductFormModal({
  isOpen,
  tenantId,
  product = null,
  onClose,
  onSubmit
}) {
  const isEditMode = Boolean(product);
  const fileInputRef = useRef(null);

  const [form, setForm] = useState(() => getInitialFormState(product));
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Image upload state
  const [imageMode, setImageMode] = useState('upload');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [imgBroken, setImgBroken] = useState(false);

  const busy = submitting || uploading;

  // Sync form state whenever modal opens or target product changes
  useEffect(() => {
    if (isOpen) {
      setForm(getInitialFormState(product));
      setFieldErrors({});
      setSubmitError('');
      setImageMode('upload');
      setUploading(false);
      setUploadError('');
      setIsDragging(false);
      setImgBroken(false);
    }
  }, [isOpen, product]);

  // Escape key & scroll lock while open
  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = 'unset';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, busy, onClose]);

  if (!isOpen) return null;

  const updateField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (submitError) {
      setSubmitError('');
    }
    if (name === 'imageUrl') {
      setImgBroken(false);
      if (uploadError) setUploadError('');
    }
  };

  const handleFileUpload = async (file) => {
    if (!file || uploading) return;

    setUploadError('');
    if (fieldErrors.imageUrl) {
      setFieldErrors((prev) => ({ ...prev, imageUrl: '' }));
    }

    setUploading(true);
    try {
      const publicUrl = await uploadProductImage(tenantId, file);
      updateField('imageUrl', publicUrl);
    } catch (err) {
      setUploadError(err?.message || 'Failed to upload image. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileInputChange = (e) => {
    const selectedFile = e.target.files?.[0];
    e.target.value = '';
    if (selectedFile) {
      handleFileUpload(selectedFile);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (!uploading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (uploading) return;

    const droppedFile = e.dataTransfer?.files?.[0];
    if (droppedFile) {
      handleFileUpload(droppedFile);
    }
  };

  const handleRemoveImage = () => {
    updateField('imageUrl', '');
    setImgBroken(false);
    setUploadError('');
  };

  const validate = () => {
    const errors = {};
    const cleanName = form.name.trim();
    const cleanCategory = form.category.trim();
    const cleanImageUrl = form.imageUrl.trim();
    const cleanDescription = form.description.trim();

    if (!cleanName) {
      errors.name = 'Product name is required.';
    } else if (cleanName.length < 2 || cleanName.length > 150) {
      errors.name = 'Product name must be between 2 and 150 characters.';
    }

    if (!cleanCategory) {
      errors.category = 'Category is required.';
    } else if (cleanCategory.length < 2 || cleanCategory.length > 60) {
      errors.category = 'Category must be between 2 and 60 characters.';
    }

    if (form.price === '' || form.price === null) {
      errors.price = 'Price is required.';
    } else {
      const priceNum = Number(form.price);
      if (!Number.isInteger(priceNum) || priceNum < 0 || priceNum > MAX_PRICE) {
        errors.price = `Price must be an integer between 0 and ${MAX_PRICE.toLocaleString('id-ID')}.`;
      }
    }

    if (form.stock === '' || form.stock === null) {
      errors.stock = 'Stock is required.';
    } else {
      const stockNum = Number(form.stock);
      if (!Number.isInteger(stockNum) || stockNum < 0 || stockNum > MAX_STOCK) {
        errors.stock = `Stock must be an integer between 0 and ${MAX_STOCK.toLocaleString('id-ID')}.`;
      }
    }

    if (cleanImageUrl && !isValidHttpsUrl(cleanImageUrl)) {
      errors.imageUrl = 'Image URL must start with https:// and be at most 500 characters.';
    }

    if (cleanDescription.length > MAX_DESCRIPTION) {
      errors.description = `Description cannot exceed ${MAX_DESCRIPTION} characters.`;
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (uploading) return;
    setSubmitError('');

    if (!validate()) return;

    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      price: parseInt(form.price, 10),
      stock: parseInt(form.stock, 10),
      imageUrl: form.imageUrl.trim() ? form.imageUrl.trim() : null,
      description: form.description.trim() ? form.description.trim() : null,
      isActive: Boolean(form.isActive)
    };

    setSubmitting(true);
    try {
      await onSubmit(payload);
      onClose();
    } catch (err) {
      if (Array.isArray(err?.details)) {
        const backendFieldErrors = {};
        for (const item of err.details) {
          if (item.field) {
            backendFieldErrors[item.field] = item.message;
          }
        }
        if (Object.keys(backendFieldErrors).length > 0) {
          setFieldErrors((prev) => ({ ...prev, ...backendFieldErrors }));
        }
      }
      setSubmitError(err?.message || 'Failed to save product. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const trimmedPreviewUrl = form.imageUrl.trim();
  const canPreviewImage =
    Boolean(trimmedPreviewUrl) && isValidHttpsUrl(trimmedPreviewUrl) && !imgBroken;

  const parsedPrice =
    form.price !== '' && Number.isFinite(Number(form.price)) ? Number(form.price) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={() => {
          if (!busy) onClose();
        }}
        aria-hidden="true"
      />

      {/* Modal Panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
        className="relative z-10 w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="product-modal-title" className="text-base font-bold text-slate-900">
              {isEditMode ? 'Edit Product' : 'Add New Product'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isEditMode
                ? 'Update product pricing, inventory, or storefront visibility.'
                : 'Add a product to your storefront catalog.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 disabled:opacity-50 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 min-h-0">
          <div className="p-6 space-y-5 overflow-y-auto flex-1">
            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Product Name */}
            <div>
              <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Product Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="prod-name"
                type="text"
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                maxLength={150}
                placeholder="e.g. Kopi Gayo Arabica 250g"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                  fieldErrors.name ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                }`}
              />
              {fieldErrors.name && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.name}</p>
              )}
            </div>

            {/* Category */}
            <div>
              <label htmlFor="prod-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Category <span className="text-rose-500">*</span>
              </label>
              <input
                id="prod-category"
                type="text"
                value={form.category}
                onChange={(e) => updateField('category', e.target.value)}
                maxLength={60}
                placeholder="e.g. Whole Bean"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                  fieldErrors.category ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                }`}
              />
              {fieldErrors.category && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.category}</p>
              )}
            </div>

            {/* Price & Stock Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="prod-price" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Price (IDR) <span className="text-rose-500">*</span>
                </label>
                <input
                  id="prod-price"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_PRICE}
                  step={1}
                  value={form.price}
                  onChange={(e) => updateField('price', e.target.value)}
                  placeholder="85000"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                    fieldErrors.price ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.price ? (
                  <p className="mt-1 text-xs text-rose-600">{fieldErrors.price}</p>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">
                    Preview:{' '}
                    <span className="font-semibold text-slate-700">
                      {parsedPrice !== null && parsedPrice >= 0 ? formatIDR(parsedPrice) : 'Rp 0'}
                    </span>
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="prod-stock" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Stock <span className="text-rose-500">*</span>
                </label>
                <input
                  id="prod-stock"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_STOCK}
                  step={1}
                  value={form.stock}
                  onChange={(e) => updateField('stock', e.target.value)}
                  placeholder="25"
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                    fieldErrors.stock ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                  }`}
                />
                {fieldErrors.stock ? (
                  <p className="mt-1 text-xs text-rose-600">{fieldErrors.stock}</p>
                ) : (
                  <p className="mt-1 text-xs text-slate-400">Available inventory units</p>
                )}
              </div>
            </div>

            {/* Product Image Section (Upload File | Image URL) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Product Image <span className="text-slate-400 font-normal">(Optional)</span>
                </span>

                <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      setImageMode('upload');
                      setUploadError('');
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      imageMode === 'upload'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload File</span>
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      setImageMode('url');
                      setUploadError('');
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      imageMode === 'url'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <LinkIcon className="w-3 h-3" />
                    <span>Image URL</span>
                  </button>
                </div>
              </div>

              {/* Hidden native file picker shared by dropzone and Change Image button */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                onChange={handleFileInputChange}
                className="hidden"
              />

              {imageMode === 'upload' ? (
                <div className="space-y-2">
                  {uploading ? (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-6 flex flex-col items-center justify-center gap-2 text-center">
                      <div className="w-6 h-6 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
                      <p className="text-xs font-semibold text-indigo-800">
                        Compressing &amp; uploading image...
                      </p>
                      <p className="text-[11px] text-indigo-600">
                        Optimizing image for fast storefront loading
                      </p>
                    </div>
                  ) : trimmedPreviewUrl ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-center gap-4">
                      <div className="w-16 h-16 rounded-xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center flex-shrink-0">
                        {canPreviewImage ? (
                          <img
                            src={trimmedPreviewUrl}
                            alt="Product preview"
                            onError={() => setImgBroken(true)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ImageIcon className="w-6 h-6 text-amber-500" />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-800">
                          {imgBroken ? 'Preview unavailable' : 'Image ready'}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                          {trimmedPreviewUrl}
                        </p>
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 transition-colors"
                          >
                            <Upload className="w-3 h-3" />
                            <span>Change Image</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleRemoveImage}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200/70 transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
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
                      onDragOver={handleDragOver}
                      onDragLeave={handleDragLeave}
                      onDrop={handleDrop}
                      className={`rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
                        isDragging
                          ? 'border-indigo-500 bg-indigo-50/70'
                          : 'border-slate-300 bg-slate-50/50 hover:border-indigo-400 hover:bg-slate-50'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 text-indigo-600 flex items-center justify-center mx-auto mb-2.5 shadow-2xs">
                        <Upload className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-semibold text-slate-800">
                        Click to upload or drag and drop
                      </p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        JPG, PNG, or WebP (max 2 MB after auto-compression)
                      </p>
                    </div>
                  )}

                  {(uploadError || fieldErrors.imageUrl) && (
                    <p role="alert" className="text-xs text-rose-600 flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                      <span>{uploadError || fieldErrors.imageUrl}</span>
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <div className="w-14 h-14 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center flex-shrink-0">
                    {canPreviewImage ? (
                      <img
                        src={trimmedPreviewUrl}
                        alt="Product preview"
                        onError={() => setImgBroken(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-slate-400 flex flex-col items-center">
                        {trimmedPreviewUrl && imgBroken ? (
                          <ImageIcon className="w-5 h-5 text-amber-500" />
                        ) : (
                          <Package className="w-5 h-5" />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <input
                      id="prod-image"
                      type="url"
                      value={form.imageUrl}
                      onChange={(e) => updateField('imageUrl', e.target.value)}
                      maxLength={MAX_IMAGE_URL}
                      placeholder="https://images.unsplash.com/..."
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                        fieldErrors.imageUrl ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.imageUrl ? (
                      <p className="mt-1 text-xs text-rose-600">{fieldErrors.imageUrl}</p>
                    ) : trimmedPreviewUrl && imgBroken ? (
                      <p className="mt-1 text-xs text-amber-700">
                        Image preview failed to load — verify the URL is publicly accessible.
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

            {/* Description */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="prod-desc" className="block text-xs font-semibold text-slate-700">
                  Description <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {form.description.length} / {MAX_DESCRIPTION}
                </span>
              </div>
              <textarea
                id="prod-desc"
                rows={3}
                value={form.description}
                onChange={(e) => updateField('description', e.target.value)}
                maxLength={MAX_DESCRIPTION}
                placeholder="Describe tasting notes, specifications, materials, or sizing..."
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600 ${
                  fieldErrors.description ? 'border-rose-400 bg-rose-50/30' : 'border-slate-300'
                }`}
              />
              {fieldErrors.description && (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.description}</p>
              )}
            </div>

            {/* Visibility Toggle */}
            <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <span className="block text-xs font-semibold text-slate-900">
                  Visible on Storefront
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  Active products are published immediately for customers to purchase.
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={form.isActive}
                onClick={() => updateField('isActive', !form.isActive)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2 ${
                  form.isActive ? 'bg-indigo-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                    form.isActive ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/60 flex items-center justify-end gap-2.5 rounded-b-2xl">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors shadow-xs"
            >
              {submitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>{isEditMode ? 'Saving...' : 'Creating...'}</span>
                </>
              ) : uploading ? (
                <span>Waiting for upload...</span>
              ) : (
                <span>{isEditMode ? 'Save Changes' : 'Create Product'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
