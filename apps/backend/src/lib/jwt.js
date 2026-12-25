import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import '../config/env.js';
import { supabase } from './supabase.js';

const JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET?.trim();
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET?.trim();
const JWT_ACCESS_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '15m';
const JWT_REFRESH_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

if (!JWT_ACCESS_SECRET || !JWT_REFRESH_SECRET) {
  throw new Error(
    'Startup Error: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET environment variables are required.'
  );
}

/**
 * Compute SHA-256 hex digest for hashing tokens/OTPs before DB storage.
 */
export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function createAuthError(message, statusCode = 401) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Sign and persist an access/refresh JWT session pair.
 *
 * @param {{ accountId: string, role: 'admin'|'merchant'|'customer', tenantId?: string|null }} params
 * @returns {Promise<{ accessToken: string, refreshToken: string, expiresAt: number }>}
 */
export async function issueSessionTokens({ accountId, role, tenantId = null }) {
  const accessToken = jwt.sign(
    { sub: accountId, role, tenantId },
    JWT_ACCESS_SECRET,
    { expiresIn: JWT_ACCESS_EXPIRES_IN }
  );

  const refreshToken = jwt.sign(
    { sub: accountId, role, tenantId, jti: crypto.randomUUID() },
    JWT_REFRESH_SECRET,
    { expiresIn: JWT_REFRESH_EXPIRES_IN }
  );

  const accessDecoded = jwt.decode(accessToken);
  const refreshDecoded = jwt.decode(refreshToken);

  if (!accessDecoded?.exp || !refreshDecoded?.exp) {
    throw new Error('Failed to decode issued JWT expiration timestamps');
  }

  const { error } = await supabase.from('refresh_tokens').insert({
    account_id: accountId,
    account_role: role,
    tenant_id: tenantId,
    token_hash: sha256(refreshToken),
    expires_at: new Date(refreshDecoded.exp * 1000).toISOString()
  });

  if (error) {
    throw error;
  }

  return {
    accessToken,
    refreshToken,
    expiresAt: accessDecoded.exp
  };
}

/**
 * Verify access JWT signature and expiration.
 */
export function verifyAccessToken(token) {
  return jwt.verify(token, JWT_ACCESS_SECRET);
}

/**
 * Verify refresh JWT signature and expiration.
 */
export function verifyRefreshToken(token) {
  return jwt.verify(token, JWT_REFRESH_SECRET);
}

/**
 * Validate, revoke, and rotate a refresh token into a fresh session pair.
 *
 * @param {string} refreshToken
 * @param {string[]|null} expectedRoles
 * @param {string|null} expectedTenantId
 */
export async function rotateRefreshToken(
  refreshToken,
  expectedRoles = null,
  expectedTenantId = null
) {
  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch {
    throw createAuthError('Invalid or expired refresh token', 401);
  }

  if (!decoded?.sub || !decoded?.role) {
    throw createAuthError('Invalid or expired refresh token', 401);
  }

  if (Array.isArray(expectedRoles) && !expectedRoles.includes(decoded.role)) {
    throw createAuthError('Invalid or expired refresh token', 401);
  }

  if (expectedTenantId !== null && decoded.tenantId !== expectedTenantId) {
    throw createAuthError('Invalid or expired refresh token', 401);
  }

  const nowIso = new Date().toISOString();
  const tokenHash = sha256(refreshToken);

  const { data: storedToken, error: lookupError } = await supabase
    .from('refresh_tokens')
    .select('id, account_id, account_role, tenant_id')
    .eq('token_hash', tokenHash)
    .is('revoked_at', null)
    .gt('expires_at', nowIso)
    .maybeSingle();

  if (lookupError) {
    throw lookupError;
  }

  if (!storedToken) {
    throw createAuthError('Invalid or expired refresh token', 401);
  }

  if (Array.isArray(expectedRoles) && !expectedRoles.includes(storedToken.account_role)) {
    throw createAuthError('Invalid or expired refresh token', 401);
  }

  if (expectedTenantId !== null && storedToken.tenant_id !== expectedTenantId) {
    throw createAuthError('Invalid or expired refresh token', 401);
  }

  const { error: revokeError } = await supabase
    .from('refresh_tokens')
    .update({ revoked_at: nowIso })
    .eq('id', storedToken.id);

  if (revokeError) {
    throw revokeError;
  }

  return issueSessionTokens({
    accountId: storedToken.account_id,
    role: storedToken.account_role,
    tenantId: storedToken.tenant_id ?? null
  });
}

/**
 * Revoke a refresh token row if present and active.
 */
export async function revokeRefreshToken(refreshToken) {
  if (!refreshToken || typeof refreshToken !== 'string') {
    return;
  }

  const { error } = await supabase
    .from('refresh_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('token_hash', sha256(refreshToken))
    .is('revoked_at', null);

  if (error) {
    throw error;
  }
}
