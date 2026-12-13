import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth';
import {
  getFilteredInterventionAnalytics,
  recomputeAnalyticsForUser,
} from '../services/effectivenessAnalytics';

export const analyticsRouter = Router();

analyticsRouter.get('/analytics/interventions', requireAuth, async (req, res) => {
  const schema = z.object({
    range: z.enum(['today', '7d', '30d', '90d', 'custom']).optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    appName: z.string().max(120).optional(),
    quoteCategory: z.string().max(80).optional(),
    strictnessLevel: z.coerce.number().int().min(1).max(4).optional(),
    deviceId: z.string().max(120).optional(),
  });

  const parsed = schema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const data = await getFilteredInterventionAnalytics(req.user!.id, parsed.data);
  res.json(data);
});

analyticsRouter.post('/analytics/interventions/recompute', requireAuth, async (req, res) => {
  const records = await recomputeAnalyticsForUser(req.user!.id, {
    emitSync: true,
    recordAlgorithmFeedback: true,
  });
  const analytics = await getFilteredInterventionAnalytics(req.user!.id, {});
  res.json({
    recomputedCount: records.length,
    analytics,
  });
});
