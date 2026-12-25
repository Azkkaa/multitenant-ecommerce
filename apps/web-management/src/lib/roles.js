/**
 * Resolves the default dashboard route for an authenticated user role.
 *
 * @param {string | undefined} role
 * @returns {string}
 */
export function getRoleHomePath(role) {
  if (role === 'admin') return '/admin';
  if (role === 'merchant') return '/merchant';
  return '/login';
}

/**
 * Returns Tailwind badge classes for subscription and domain statuses.
 *
 * @param {string | null | undefined} status
 * @returns {{ label: string, badgeClass: string }}
 */
export function getStatusBadge(status) {
  const normalized = (status || '').toLowerCase().trim();

  switch (normalized) {
    case 'active':
      return {
        label: 'Active',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200'
      };
    case 'pending':
    case 'pending_validation':
      return {
        label: 'Pending',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200'
      };
    case 'inactive':
      return {
        label: 'Inactive',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200'
      };
    case 'suspended':
      return {
        label: 'Suspended',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200'
      };
    default:
      return {
        label: status || 'Unconfigured',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200'
      };
  }
}
