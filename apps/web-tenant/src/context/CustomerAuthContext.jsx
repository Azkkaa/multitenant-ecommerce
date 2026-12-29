import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useTenant } from './TenantContext.jsx';
import {
  apiRequest,
  ApiError,
  setActiveApiTenantId,
  getStoredSession,
  saveStoredSession,
  clearStoredSession
} from '../lib/api.js';
import { getGuestOrderCodes, clearGuestOrderCodes } from '../lib/guestOrders.js';

const CustomerAuthContext = createContext(null);

/**
 * Tenant-Isolated Customer Auth Provider
 * Scopes session persistence strictly to `storefront_session_${tenant.tenantId}`.
 */
export function CustomerAuthProvider({ children }) {
  const { tenant } = useTenant();
  const tenantId = tenant?.tenantId || null;

  const [customer, setCustomer] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const claimingRef = useRef(false);

  const claimPendingGuestOrders = useCallback(async (accessToken) => {
    if (!accessToken || claimingRef.current) return;

    const guestOrderCodes = getGuestOrderCodes();
    if (guestOrderCodes.length === 0) return;

    claimingRef.current = true;
    try {
      await apiRequest('/api/storefront/orders/claim', {
        method: 'POST',
        accessToken,
        body: JSON.stringify({ orderCodes: guestOrderCodes })
      });
      clearGuestOrderCodes();
    } catch {
      // Keep localStorage intact on transient/network failure so claim can retry later
    } finally {
      claimingRef.current = false;
    }
  }, []);

  const attemptRefreshToken = useCallback(async (targetTenantId, refreshToken) => {
    if (!targetTenantId || !refreshToken) return null;
    try {
      const refreshed = await apiRequest('/api/storefront/auth/refresh', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ refreshToken })
      });
      if (refreshed?.session?.accessToken) {
        saveStoredSession(targetTenantId, refreshed.session);
        return refreshed.session.accessToken;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  const fetchCurrentProfile = useCallback(
    async (targetTenantId) => {
      if (!targetTenantId) return null;

      const stored = getStoredSession(targetTenantId);
      if (!stored?.accessToken && !stored?.refreshToken) {
        return null;
      }

      const fetchMe = (token) =>
        apiRequest('/api/storefront/auth/me', {
          method: 'GET',
          accessToken: token
        });

      try {
        if (stored.accessToken) {
          const meData = await fetchMe(stored.accessToken);
          return meData?.user || null;
        }

        const newAccessToken = await attemptRefreshToken(targetTenantId, stored.refreshToken);
        if (!newAccessToken) {
          clearStoredSession(targetTenantId);
          return null;
        }

        const meData = await fetchMe(newAccessToken);
        return meData?.user || null;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401 && stored.refreshToken) {
          const newAccessToken = await attemptRefreshToken(targetTenantId, stored.refreshToken);
          if (newAccessToken) {
            try {
              const meData = await fetchMe(newAccessToken);
              return meData?.user || null;
            } catch {
              // Fall through to clear session
            }
          }
        }

        clearStoredSession(targetTenantId);
        return null;
      }
    },
    [attemptRefreshToken]
  );

  useEffect(() => {
    setActiveApiTenantId(tenantId);

    if (!tenantId) {
      setCustomer(null);
      setAuthLoading(false);
      return;
    }

    let cancelled = false;

    const verifySession = async () => {
      setAuthLoading(true);
      const user = await fetchCurrentProfile(tenantId);
      if (!cancelled) {
        setCustomer(user);
        setAuthLoading(false);
      }
    };

    verifySession();

    return () => {
      cancelled = true;
    };
  }, [tenantId, fetchCurrentProfile]);

  // Safety-net auto-claim whenever customer becomes authenticated (e.g., session hydration or retry)
  useEffect(() => {
    if (!tenantId || !customer?.id) return;
    const token = getStoredSession(tenantId)?.accessToken;
    if (token) {
      claimPendingGuestOrders(token);
    }
  }, [tenantId, customer?.id, claimPendingGuestOrders]);

  const refreshProfile = useCallback(async () => {
    if (!tenantId) return null;
    const user = await fetchCurrentProfile(tenantId);
    setCustomer(user);
    return user;
  }, [tenantId, fetchCurrentProfile]);

  const login = useCallback(
    async (email, password) => {
      const data = await apiRequest('/api/storefront/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ email, password })
      });

      if (tenantId && data?.session) {
        saveStoredSession(tenantId, data.session);
      }

      if (data?.session?.accessToken) {
        await claimPendingGuestOrders(data.session.accessToken);
      }

      setCustomer(data?.user || null);
      return data?.user || null;
    },
    [tenantId, claimPendingGuestOrders]
  );

  const register = useCallback(async (fullName, email, password) => {
    return apiRequest('/api/storefront/auth/register', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ fullName, email, password })
    });
  }, []);

  const logout = useCallback(() => {
    if (tenantId) {
      clearStoredSession(tenantId);
    }
    setCustomer(null);
  }, [tenantId]);

  const getAccessToken = useCallback(() => {
    if (!tenantId) return null;
    return getStoredSession(tenantId)?.accessToken || null;
  }, [tenantId]);

  const value = {
    customer,
    authLoading,
    login,
    register,
    logout,
    refreshProfile,
    getAccessToken
  };

  return (
    <CustomerAuthContext.Provider value={value}>
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  const context = useContext(CustomerAuthContext);
  if (!context) {
    throw new Error('useCustomerAuth must be used within a CustomerAuthProvider');
  }
  return context;
}
