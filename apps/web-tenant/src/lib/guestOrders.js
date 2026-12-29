const MAX_GUEST_ORDERS = 20;
const GUEST_ORDERS_EVENT = 'guest-orders-updated';

function getStorageKey() {
  if (typeof window === 'undefined' || !window.location) {
    return 'guest_orders:localhost';
  }
  return `guest_orders:${window.location.host}`;
}

function notifyGuestOrdersUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(GUEST_ORDERS_EVENT));
  }
}

/**
 * Safely reads and parses the tenant-scoped guest order code list from localStorage.
 *
 * @returns {string[]}
 */
export function getGuestOrderCodes() {
  if (typeof window === 'undefined') return [];

  try {
    const raw = window.localStorage.getItem(getStorageKey());
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set();
    const cleaned = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const code = item.trim();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      cleaned.push(code);
      if (cleaned.length >= MAX_GUEST_ORDERS) break;
    }

    return cleaned;
  } catch {
    return [];
  }
}

/**
 * Prepends an order code to the tenant-scoped guest order list, deduplicating
 * and capping at 20 items.
 *
 * @param {string} orderCode
 * @returns {string[]}
 */
export function addGuestOrderCode(orderCode) {
  if (typeof window === 'undefined' || typeof orderCode !== 'string') {
    return getGuestOrderCodes();
  }

  const trimmed = orderCode.trim();
  if (!trimmed) return getGuestOrderCodes();

  const existing = getGuestOrderCodes();
  const next = [trimmed, ...existing.filter((code) => code !== trimmed)].slice(0, MAX_GUEST_ORDERS);

  try {
    window.localStorage.setItem(getStorageKey(), JSON.stringify(next));
    notifyGuestOrdersUpdated();
  } catch {
    // Ignore storage quota or private mode failures
  }

  return next;
}

/**
 * Clears all stored temporary guest order codes for the active storefront host.
 */
export function clearGuestOrderCodes() {
  if (typeof window === 'undefined') return;

  try {
    window.localStorage.removeItem(getStorageKey());
    notifyGuestOrdersUpdated();
  } catch {
    // Ignore storage errors
  }
}
