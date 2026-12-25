import React, { createContext, useContext, useState, useEffect } from 'react';
import { Store, AlertCircle, RefreshCw } from 'lucide-react';
import { fetchTenantConfig } from '../lib/tenant.js';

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

/**
 * Async Tenant Provider Component
 * Fetches active storefront configuration from backend API, injects dynamic CSS variables,
 * sets document title, and handles loading / Store Not Found / error states.
 */
export function TenantProvider({ children }) {
  const [tenant, setTenant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadTenant = async (signal) => {
    setLoading(true);
    setError(null);

    try {
      const resolved = await fetchTenantConfig();
      if (signal?.aborted) return;

      setTenant(resolved);

      if (resolved && !resolved.isNotFound) {
        applyThemeTokens(resolved.themeColor);
        if (resolved.storeName) {
          document.title = resolved.storeName;
        }
      } else {
        applyFallbackThemeTokens();
        document.title = 'Storefront Unavailable';
      }
    } catch (err) {
      if (signal?.aborted) return;
      applyFallbackThemeTokens();
      document.title = 'Storefront Unavailable';
      setTenant(null);
      setError(err?.message || 'Unable to load storefront configuration.');
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    loadTenant(controller.signal);

    return () => {
      controller.abort();
    };
  }, []);

  const value = {
    tenant: tenant && !tenant.isNotFound ? tenant : null,
    loading,
    error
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

    if (tenant?.isNotFound) {
      return (
        <div className="min-h-screen bg-slate-900 text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-800/90 border border-slate-700 rounded-2xl p-8 shadow-2xl backdrop-blur text-center">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 text-amber-400 flex items-center justify-center mx-auto mb-5 border border-amber-500/20">
              <Store className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-bold text-white">Store Not Found</h1>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              This store is currently unavailable or inactive. Please verify the URL or contact the merchant directly.
            </p>
          </div>
        </div>
      );
    }

    if (error) {
      return (
        <div className="min-h-screen bg-[var(--surface-page)] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 shadow-sm text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto mb-5 border border-rose-100">
              <AlertCircle className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Unable to Load Storefront</h1>
            <p className="mt-2 text-sm text-slate-500 leading-relaxed">{error}</p>
            <button
              type="button"
              onClick={() => loadTenant()}
              className="mt-6 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-slate-800 hover:bg-slate-700 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Try Again</span>
            </button>
          </div>
        </div>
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
