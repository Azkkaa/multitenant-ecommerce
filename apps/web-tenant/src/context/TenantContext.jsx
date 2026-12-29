import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { fetchTenantConfig } from '../lib/tenant.js';
import StoreUnavailable from '../components/StoreUnavailable.jsx';

const TenantContext = createContext(null);

/**
 * Generate a darker hex variant for hover/active states
 */
function getDarkerHex(hex, factor = 0.82) {
  try {
    const clean = hex.replace('#', '');
    const num = parseInt(clean, 16);
    const r = Math.max(0, Math.min(255, Math.floor((num >> 16) * factor)));
    const g = Math.max(0, Math.min(255, Math.floor(((num >> 8) & 0x00ff) * factor)));
    const b = Math.max(0, Math.min(255, Math.floor((num & 0x0000ff) * factor)));
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  } catch {
    return hex;
  }
}

function applyThemeTokens(themeColor) {
  const root = document.documentElement;
  const primaryHex = themeColor || '#78350F';
  const hoverHex = getDarkerHex(primaryHex, 0.85);

  root.style.setProperty('--color-primary', primaryHex);
  root.style.setProperty('--color-primary-hover', hoverHex);
  root.style.setProperty('--color-primary-light', `${primaryHex}18`);
}

function applyFallbackThemeTokens() {
  const root = document.documentElement;
  root.style.setProperty('--color-primary', '#475569');
  root.style.setProperty('--color-primary-hover', '#334155');
  root.style.setProperty('--color-primary-light', '#f1f5f9');
}

function getUnavailableDocumentTitle(code) {
  switch (code) {
    case 'TENANT_SUSPENDED':
      return 'Toko Sedang Ditangguhkan';
    case 'TENANT_INACTIVE':
      return 'Toko Belum Aktif';
    case 'TENANT_NOT_FOUND':
      return 'Toko Tidak Ditemukan';
    default:
      return 'Storefront Unavailable';
  }
}

/**
 * Async Tenant Provider Component
 * Fetches active storefront configuration from backend API, injects dynamic CSS variables,
 * sets document title, and renders dedicated full-page unavailable states when applicable.
 */
export function TenantProvider({ children }) {
  const [tenant, setTenant] = useState(null);
  const [unavailable, setUnavailable] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadTenant = useCallback(async (signal) => {
    setLoading(true);
    setError(null);
    setUnavailable(null);

    try {
      const resolved = await fetchTenantConfig();
      if (signal?.aborted) return;

      if (resolved && !resolved.isUnavailable && !resolved.isNotFound) {
        setTenant(resolved);
        applyThemeTokens(resolved.themeColor);
        if (resolved.storeName) {
          document.title = resolved.storeName;
        }
      } else {
        applyFallbackThemeTokens();
        const code = resolved?.errorCode || 'TENANT_NOT_FOUND';
        document.title = getUnavailableDocumentTitle(code);
        setTenant(null);
        setUnavailable({
          code,
          storeName: resolved?.storeName || null,
          message: resolved?.message || ''
        });
      }
    } catch (err) {
      if (signal?.aborted) return;
      applyFallbackThemeTokens();
      document.title = 'Gagal Memuat Toko';
      setTenant(null);
      setError(err?.message || 'Unable to load storefront configuration.');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadTenant(controller.signal);

    return () => {
      controller.abort();
    };
  }, [loadTenant]);

  const value = {
    tenant,
    loading,
    error,
    unavailable
  };

  const renderContent = () => {
    if (loading) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[var(--surface-page)]">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-4 border-slate-300 border-t-[var(--color-primary)] rounded-full animate-spin" />
            <p className="text-xs font-medium text-slate-500">Loading storefront...</p>
          </div>
        </div>
      );
    }

    if (unavailable) {
      return (
        <StoreUnavailable
          code={unavailable.code}
          storeName={unavailable.storeName}
          message={unavailable.message}
          onRetry={() => loadTenant()}
        />
      );
    }

    if (error) {
      return (
        <StoreUnavailable
          code="STOREFRONT_ERROR"
          message={error}
          onRetry={() => loadTenant()}
        />
      );
    }

    return children;
  };

  return (
    <TenantContext.Provider value={value}>
      {renderContent()}
    </TenantContext.Provider>
  );
}

/**
 * Custom hook for accessing tenant context
 */
export function useTenant() {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return context;
}
