import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  managementApi,
  getStoredSession,
  setStoredSession,
  clearStoredSession
} from '../lib/api.js';

const AuthContext = createContext(null);

async function fetchAuthMeWithRefresh(stored) {
  if (!stored?.accessToken && !stored?.refreshToken) {
    return null;
  }

  if (stored.accessToken) {
    try {
      return await managementApi('/api/auth/me', {
        method: 'GET',
        token: stored.accessToken
      });
    } catch (err) {
      if (err?.status === 401 && stored.refreshToken) {
        const refreshed = await managementApi('/api/auth/refresh', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ refreshToken: stored.refreshToken })
        });

        if (refreshed?.session?.accessToken) {
          setStoredSession(refreshed.session);
          return await managementApi('/api/auth/me', {
            method: 'GET',
            token: refreshed.session.accessToken
          });
        }
      }
      throw err;
    }
  }

  const refreshed = await managementApi('/api/auth/refresh', {
    method: 'POST',
    skipAuth: true,
    body: JSON.stringify({ refreshToken: stored.refreshToken })
  });

  if (refreshed?.session?.accessToken) {
    setStoredSession(refreshed.session);
    return await managementApi('/api/auth/me', {
      method: 'GET',
      token: refreshed.session.accessToken
    });
  }

  return null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [tenant, setTenant] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    async function hydrateSession() {
      const stored = getStoredSession();
      if (!stored?.accessToken && !stored?.refreshToken) {
        if (isMounted) setLoading(false);
        return;
      }

      try {
        const data = await fetchAuthMeWithRefresh(stored);

        if (isMounted && data?.user) {
          setUser(data.user);
          setTenant(data.tenant || null);
        } else if (isMounted) {
          clearStoredSession();
          setUser(null);
          setTenant(null);
        }
      } catch {
        if (isMounted) {
          clearStoredSession();
          setUser(null);
          setTenant(null);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    hydrateSession();

    return () => {
      isMounted = false;
    };
  }, []);

  const refreshAuth = useCallback(async () => {
    const stored = getStoredSession();
    if (!stored?.accessToken && !stored?.refreshToken) {
      return null;
    }

    const data = await fetchAuthMeWithRefresh(stored);
    if (data?.user) {
      setUser(data.user);
      setTenant(data.tenant || null);
    }
    return data;
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const data = await managementApi('/api/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email, password })
    });

    if (data?.session) {
      setStoredSession(data.session);
    }

    setUser(data.user);
    setTenant(data.tenant || null);

    return data;
  }, []);

  const register = useCallback(async ({ email, password, storeName, subdomain }) => {
    const data = await managementApi('/api/auth/register', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email, password, storeName, subdomain })
    });

    if (data?.requiresVerification) {
      return data;
    }

    if (data?.session) {
      setStoredSession(data.session);
    }

    if (data?.user) {
      setUser(data.user);
      setTenant(data.tenant || null);
    }

    return data;
  }, []);

  const logout = useCallback(() => {
    clearStoredSession();
    setUser(null);
    setTenant(null);
  }, []);

  const value = {
    user,
    tenant,
    loading,
    login,
    register,
    logout,
    refreshAuth
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
