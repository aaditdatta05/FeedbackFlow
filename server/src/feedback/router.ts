import { Router } from 'express';
import type { RequestHandler } from 'express';
import { currentUser } from '../auth/session.js';
import type { createSessions } from '../auth/session.js';
import { User } from '../auth/user.js';
import { HttpError, parseInput } from '../http/errors.js';
import { boardInput, listFeedback } from './board.js';
import { addVote, feedbackEngagement, removeVote } from './discussion.js';
import { nextStatuses } from './lifecycle.js';
import { Feedback, findFeedback } from './model.js';
import {
  createFeedbackInput,
  editFeedbackInput,
  objectIdInput,
} from './validation.js';

function publicFeedback(
  feedback: InstanceType<typeof Feedback>,
  authorName: string | null,
  engagement = { voteCount: 0, commentCount: 0, viewerHasVoted: false },
) {
  const { bugDetails, featureDetails } = feedback;
  return {
    id: feedback._id.toString(),
    title: feedback.title,
    description: feedback.description,
    type: feedback.type,
    category: feedback.category,
    status: feedback.status,
    priority: feedback.priority,
    severity: feedback.severity,
    author: { id: feedback.authorId.toString(), name: authorName },
    bugDetails: bugDetails && {
      stepsToReproduce: bugDetails.stepsToReproduce,
      expectedBehavior: bugDetails.expectedBehavior,
      actualBehavior: bugDetails.actualBehavior,
      environment: bugDetails.environment,
    },
    featureDetails: featureDetails && {
      problem: featureDetails.problem,
      expectedBenefit: featureDetails.expectedBenefit,
    },
    createdAt: feedback.createdAt,
    updatedAt: feedback.updatedAt,
    ...engagement,
  };
}

function feedbackLocked() {
  return new HttpError(
    409,
    'FEEDBACK_LOCKED',
    'Feedback can only be edited while submitted.',
  );
}

export function createFeedbackRouter(
  sessions: ReturnType<typeof createSessions>,
) {
  const router = Router();
  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', sessions.optionalSession, async (request, response) => {
    const filters = parseInput(boardInput, request.query);
    const result = await listFeedback(filters, response.locals.sessionUser?.id);
    response.json({ success: true, ...result });
  });

  router.post('/', sessions.requireSession, async (request, response) => {
    const author = currentUser(response);
    const input = parseInput(createFeedbackInput, request.body);
    const feedback = await Feedback.create({ ...input, authorId: author.id });

    response
      .status(201)
      .json({ success: true, data: publicFeedback(feedback, author.name) });
  });

  router.get('/:id', sessions.optionalSession, async (request, response) => {
    const id = parseInput(objectIdInput, request.params.id);
    const feedback = await findFeedback(id);
    const [author, engagement] = await Promise.all([
      User.findById(feedback.authorId).select('name').lean(),
      feedbackEngagement(feedback._id, response.locals.sessionUser?.id),
    ]);
    response.json({
      success: true,
      data: {
        ...publicFeedback(feedback, author?.name ?? null, engagement),
        ...(response.locals.sessionUser?.role === 'admin' && {
          management: {
            allowedNextStatuses: nextStatuses[feedback.status],
            revision: feedback.managementRevision,
          },
        }),
      },
    });
  });

  router.patch('/:id', sessions.requireSession, async (request, response) => {
    const author = currentUser(response);
    const id = parseInput(objectIdInput, request.params.id);
    const feedback = await findFeedback(id);
    if (feedback.authorId.toString() !== author.id) {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'Only the author can edit this feedback.',
      );
    }
    if (feedback.status !== 'submitted') {
      throw feedbackLocked();
    }

    const input = parseInput(editFeedbackInput[feedback.type], request.body);
    const changes: Record<string, string> = {};
    for (const [field, value] of Object.entries(input)) {
      if (typeof value === 'string') {
        changes[field] = value;
      } else if (value) {
        for (const [key, detail] of Object.entries(value)) {
          if (typeof detail === 'string') {
            changes[`${field}.${key}`] = detail;
          }
        }
      }
    }

    const updated = await Feedback.findOneAndUpdate(
      { _id: id, authorId: author.id, status: 'submitted' },
      { $set: changes },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) {
      throw feedbackLocked();
    }

    response.json({
      success: true,
      data: publicFeedback(
        updated,
        author.name,
        await feedbackEngagement(updated._id, author.id),
      ),
    });
  });

  const writeVote: RequestHandler = async (request, response) => {
    const id = parseInput(objectIdInput, request.params.id);
    const feedback = await findFeedback(id);
    const user = currentUser(response);
    await (request.method === 'PUT' ? addVote : removeVote)(
      user.id,
      feedback._id,
    );
    response.json({
      success: true,
      data: await feedbackEngagement(feedback._id, user.id),
    });
  };

  router
    .route('/:id/vote')
    .put(sessions.requireSession, writeVote)
    .delete(sessions.requireSession, writeVote);

  return router;
}
