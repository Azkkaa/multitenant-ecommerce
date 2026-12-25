const SESSION_STORAGE_KEY = 'saas_mgmt_session';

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

export function getStoredSession() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        accessToken: parsed.accessToken || null,
        refreshToken: parsed.refreshToken || null,
        expiresAt: parsed.expiresAt || null
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setStoredSession(session) {
  if (typeof window === 'undefined') return;
  try {
    if (!session?.accessToken) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken || null,
        expiresAt: session.expiresAt || null
      })
    );
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

export function clearStoredSession() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Reusable Management API fetch wrapper targeting VITE_API_URL.
 * Automatically attaches Bearer token from stored session when available.
 *
 * @param {string} endpoint - API path (e.g. '/api/auth/login')
 * @param {RequestInit & { skipAuth?: boolean, token?: string }} options
 * @returns {Promise<any>}
 */
export async function managementApi(endpoint, options = {}) {
  const { skipAuth = false, token: explicitToken, headers: customHeaders, ...fetchOptions } = options;
  const baseUrl = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
  const url = `${baseUrl}${endpoint}`;

  const session = skipAuth ? null : getStoredSession();
  const bearerToken = explicitToken || session?.accessToken;

  const headers = {
    ...(fetchOptions.body && !(fetchOptions.body instanceof FormData)
      ? { 'Content-Type': 'application/json' }
      : {}),
    ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
    ...(customHeaders || {})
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
        ? details.map((d) => d.message).join('. ')
        : baseMessage;

    throw new ApiError(combinedMessage, response.status, details, data);
  }

  return data;
}
