/**
 * Structured API Error preserving HTTP status and backend validation details.
 */
export class ApiError extends Error {
  constructor(message, status, details = null, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.data = data;
  }
}

let activeTenantId = null;

/**
 * Register the active tenant ID so apiRequest can automatically attach
 * the tenant-scoped customer access token when available.
 *
 * @param {string|null} tenantId
 */
export function setActiveApiTenantId(tenantId) {
  activeTenantId = tenantId || null;
}

export function getSessionStorageKey(tenantId) {
  return tenantId ? `storefront_session_${tenantId}` : null;
}

export function getStoredSession(tenantId = activeTenantId) {
  const key = getSessionStorageKey(tenantId);
  if (!key || typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      accessToken: typeof parsed.accessToken === 'string' ? parsed.accessToken : null,
      refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : null,
      expiresAt: parsed.expiresAt ?? null
    };
  } catch {
    return null;
  }
}

export function saveStoredSession(tenantId, session) {
  const key = getSessionStorageKey(tenantId);
  if (!key || typeof window === 'undefined' || !session?.accessToken) return;

  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken || null,
        expiresAt: session.expiresAt ?? null
      })
    );
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function clearStoredSession(tenantId = activeTenantId) {
  const key = getSessionStorageKey(tenantId);
  if (!key || typeof window === 'undefined') return;

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Resolve active tenant domain.
 * Allows ?tenant= query override strictly in development mode (import.meta.env.DEV).
 * In production builds, completely ignores query params and relies solely on window.location.host.
 *
 * @returns {string} Sanitized hostname
 */
export function getActiveTenantDomain() {
  if (typeof window === 'undefined' || !window.location) {
    return 'localhost';
  }

  if (import.meta.env.DEV) {
    if (window.location.search) {
      try {
        const params = new URLSearchParams(window.location.search);
        const override = params.get('tenant');
        if (override && override.trim()) {
          return override.split(':')[0].trim().toLowerCase();
        }
      } catch {
        // Fallback to window.location.host
      }
    }
  }

  return (window.location.host || window.location.hostname || '').split(':')[0].trim().toLowerCase();
}

/**
 * Reusable fetch wrapper targeting VITE_API_URL.
 * Injects X-Tenant-Domain strictly in development mode and optional Authorization Bearer header,
 * and parses structured backend errors.
 *
 * @param {string} endpoint - API path starting with '/' (e.g. '/api/storefront/config')
 * @param {RequestInit & { accessToken?: string | null, skipAuth?: boolean }} options
 * @returns {Promise<any>} Parsed JSON payload
 */
export async function apiRequest(endpoint, options = {}) {
  const { accessToken, skipAuth = false, ...fetchOptions } = options;
  const baseUrl = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
  const url = `${baseUrl}${endpoint}`;

  const customHeaders = fetchOptions.headers || {};
  const hasExplicitAuth = Object.keys(customHeaders).some(
    (key) => key.toLowerCase() === 'authorization'
  );

  let authHeader = {};
  if (!skipAuth && !hasExplicitAuth) {
    const resolvedToken = accessToken || getStoredSession(activeTenantId)?.accessToken || null;
    if (resolvedToken) {
      authHeader = { Authorization: `Bearer ${resolvedToken}` };
    }
  }

  const devTenantHeader = import.meta.env.DEV
    ? { 'X-Tenant-Domain': getActiveTenantDomain() }
    : {};

  const headers = {
    ...devTenantHeader,
    ...authHeader,
    ...(fetchOptions.body && !(fetchOptions.body instanceof FormData)
      ? { 'Content-Type': 'application/json' }
      : {}),
    ...customHeaders
  };

  const response = await fetch(url, {
    ...fetchOptions,
    headers
  });

  let data = null;
  const contentType = response.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const baseMessage =
      data?.error || data?.message || `Request failed with status ${response.status}`;
    const details = Array.isArray(data?.details) ? data.details : null;

    const combinedMessage =
      details && details.length > 0
        ? details.map((d) => (d.field ? `${d.field}: ${d.message}` : d.message)).join('; ')
        : baseMessage;

    throw new ApiError(combinedMessage, response.status, details, data);
  }

  return data;
}
