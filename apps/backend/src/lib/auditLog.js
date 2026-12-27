import { supabase } from './supabase.js';
import { logger } from './logger.js';

/**
 * Persists an accountable admin action into public.audit_logs.
 * Errors are logged via Pino without exposing internal database details to callers.
 *
 * @param {{
 *   adminId: string,
 *   action: string,
 *   targetType: string,
 *   targetId?: string | null,
 *   reason?: string | null,
 *   metadata?: Record<string, any>
 * }} entry
 * @param {import('pino').Logger} [reqLog]
 */
export async function recordAuditLog(
  { adminId, action, targetType, targetId = null, reason = null, metadata = {} },
  reqLog = logger
) {
  const activeLogger = reqLog || logger;

  try {
    const { error } = await supabase.from('audit_logs').insert({
      admin_id: adminId,
      action,
      target_type: targetType,
      target_id: targetId,
      reason: reason || null,
      metadata: metadata || {}
    });

    if (error) {
      activeLogger.error(
        { err: error, adminId, action, targetType, targetId },
        'Failed to insert admin audit log'
      );
    }
  } catch (err) {
    activeLogger.error(
      { err, adminId, action, targetType, targetId },
      'Unexpected error while recording admin audit log'
    );
  }
}
