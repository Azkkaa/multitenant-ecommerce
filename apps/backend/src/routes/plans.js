import { Router } from 'express';
import { supabase } from '../lib/supabase.js';

const router = Router();

/**
 * GET /api/plans
 * Read-only active subscription plans endpoint for the management portal.
 */
router.get('/', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('subscription_plans')
      .select('*')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      return next(error);
    }

    return res.status(200).json({
      data: data || []
    });
  } catch (err) {
    next(err);
  }
});

export default router;
