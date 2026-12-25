const idrCurrencyFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0
});

/**
 * Formats an integer amount in Indonesian Rupiah using Intl.NumberFormat.
 *
 * @param {number | string} value
 * @returns {string}
 */
export function formatIDR(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return idrCurrencyFormatter.format(0);
  return idrCurrencyFormatter.format(Math.round(num));
}
