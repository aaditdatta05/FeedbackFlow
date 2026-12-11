import { Router } from 'express';
import { z } from 'zod';
import { requireRole } from '../auth/session.js';
import type { createSessions } from '../auth/session.js';
import { nextStatuses } from '../feedback/lifecycle.js';
import { Feedback, findFeedback } from '../feedback/model.js';
import {
  bugSeverities,
  feedbackCategories,
  feedbackPriorities,
  feedbackStatuses,
  objectIdInput,
} from '../feedback/validation.js';
import { HttpError, parseInput } from '../http/errors.js';
import { readAnalytics } from './analytics.js';
import { assessmentInput, listPriorities, prioritizationQuery } from './prioritization.js';

const adminEditInput = z
  .strictObject({
    expectedStatus: z.enum(feedbackStatuses),
    expectedRevision: z.int().nonnegative(),
    status: z.enum(feedbackStatuses).optional(),
    category: z.enum(feedbackCategories).optional(),
    priority: z.enum(feedbackPriorities).nullable().optional(),
    severity: z.enum(bugSeverities).nullable().optional(),
  })
  .refine(({ status, category, priority, severity }) =>
    [status, category, priority, severity].some((value) => value !== undefined),
    'Provide at least one field to update.',
  );

function statusConflict() {
  return new HttpError(409, 'STALE_FEEDBACK', 'Feedback changed. Reload and try again.');
}

export function createAdminRouter(sessions: ReturnType<typeof createSessions>) {
  const router = Router();
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });
  router.use(sessions.requireSession, requireRole('admin'));

  router.get('/analytics', async (_request, response) => {
    response.json({ success: true, data: await readAnalytics() });
  });

  router.get('/prioritization', async (request, response) => {
    const query = parseInput(prioritizationQuery, request.query);
    response.json({ success: true, ...(await listPriorities(query)) });
  });

  router.patch('/feedback/:id/assessment', async (request, response) => {
    const id = parseInput(objectIdInput, request.params.id);
    const { impact, effort, expectedImpact, expectedEffort } = parseInput(assessmentInput, request.body);
    const feedback = await findFeedback(id);
    if (feedback.type !== 'feature-request') {
      throw new HttpError(422, 'ASSESSMENT_REQUIRES_FEATURE', 'Only feature requests can be scored.');
    }

    const set: Record<string, number> = {};
    const unset: Record<string, 1> = {};
    if (impact === null) unset.impact = 1;
    else set.impact = impact;
    if (effort === null) unset.effort = 1;
    else set.effort = effort;
    const saved = await Feedback.findOneAndUpdate(
      { _id: feedback._id, impact: expectedImpact, effort: expectedEffort },
      { $set: set, $unset: unset },
      { returnDocument: 'after', runValidators: true, timestamps: false },
    );
    if (!saved) {
      throw new HttpError(409, 'STALE_ASSESSMENT', 'Assessment changed. Reload and try again.');
    }
    response.json({ success: true, data: { impact: saved.impact ?? null, effort: saved.effort ?? null } });
  });

  router.patch('/feedback/:id', async (request, response) => {
    const id = parseInput(objectIdInput, request.params.id);
    const { expectedStatus, expectedRevision, status, category, priority, severity } = parseInput(
      adminEditInput,
      request.body,
    );
    const feedback = await findFeedback(id);
    if (feedback.status !== expectedStatus || feedback.managementRevision !== expectedRevision)
      throw statusConflict();
    if (status && !nextStatuses[expectedStatus].includes(status)) {
      throw new HttpError(422, 'INVALID_TRANSITION', 'This status transition is unavailable.');
    }
    if (severity !== undefined && feedback.type !== 'bug-report') {
      throw new HttpError(422, 'SEVERITY_REQUIRES_BUG', 'Only bug reports have a severity.');
    }

    const set: Record<string, string | Date> = {};
    const unset: Record<string, 1> = {};
    if (category !== undefined) set.category = category;
    if (priority === null) unset.priority = 1;
    else if (priority !== undefined) set.priority = priority;
    if (severity === null) unset.severity = 1;
    else if (severity !== undefined) set.severity = severity;
    if (status) {
      set.status = status;
      if (status === 'completed') set.completedAt = new Date();
      else if (expectedStatus === 'completed') unset.completedAt = 1;
    }

    const revisionFilter = expectedRevision === 0
      ? { $or: [{ managementRevision: 0 }, { managementRevision: { $exists: false } }] }
      : { managementRevision: expectedRevision };
    const updated = await Feedback.findOneAndUpdate(
      { _id: feedback._id, status: expectedStatus, ...revisionFilter },
      { $set: set, $unset: unset, $inc: { managementRevision: 1 } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) throw statusConflict();

    response.json({
      success: true,
      data: {
        id,
        status: updated.status,
        category: updated.category,
        priority: updated.priority,
        severity: updated.severity,
        completedAt: updated.completedAt,
        managementRevision: updated.managementRevision,
      },
    });
  });

  return router;
}
