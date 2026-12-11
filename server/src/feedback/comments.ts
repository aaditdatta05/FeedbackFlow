import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../auth/session.js';
import type { createSessions } from '../auth/session.js';
import { HttpError, parseInput } from '../http/errors.js';
import { paginationInput, paginationMeta } from '../http/pagination.js';
import { Comment } from './discussion.js';
import { findFeedback } from './model.js';
import { objectIdInput } from './validation.js';
import type { Types } from 'mongoose';

const commentInput = z.strictObject({
  content: z.string().trim().min(1).max(2000),
});
const commentPageInput = z.strictObject(paginationInput);

function commentResponse(
  comment: {
    _id: Types.ObjectId;
    feedbackId: Types.ObjectId;
    content: string;
    createdAt: Date;
    updatedAt: Date;
  },
  author: { id: string; name: string | null } | null,
) {
  return {
    id: comment._id.toString(),
    feedbackId: comment.feedbackId.toString(),
    content: comment.content,
    author: author && { id: author.id, name: author.name },
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
}

export function createCommentsRouter(
  sessions: ReturnType<typeof createSessions>,
) {
  const router = Router();

  router.get('/feedback/:id/comments', async (request, response) => {
    const id = parseInput(objectIdInput, request.params.id);
    const { page, pageSize } = parseInput(commentPageInput, request.query);
    const feedback = await findFeedback(id);
    const filter = { feedbackId: feedback._id };
    const [comments, total] = await Promise.all([
      Comment.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .populate<{ authorId: { _id: Types.ObjectId; name: string } | null }>(
          'authorId',
          'name',
        ),
      Comment.countDocuments(filter),
    ]);

    const data = comments.map((comment) =>
      commentResponse(
        comment,
        comment.authorId && {
          id: comment.authorId._id.toString(),
          name: comment.authorId.name,
        },
      ),
    );
    response.json({
      success: true,
      data,
      meta: paginationMeta(page, pageSize, total),
    });
  });

  router.post(
    '/feedback/:id/comments',
    sessions.requireSession,
    async (request, response) => {
      const id = parseInput(objectIdInput, request.params.id);
      const { content } = parseInput(commentInput, request.body);
      const author = currentUser(response);
      const feedback = await findFeedback(id);
      const comment = await Comment.create({
        feedbackId: feedback._id,
        authorId: author.id,
        content,
      });
      response
        .status(201)
        .json({ success: true, data: commentResponse(comment, author) });
    },
  );

  async function findComment(id: string) {
    const comment = await Comment.findById(id);
    if (!comment)
      throw new HttpError(404, 'COMMENT_NOT_FOUND', 'Comment was not found.');
    await findFeedback(comment.feedbackId.toString());
    return comment;
  }

  router.patch(
    '/comments/:id',
    sessions.requireSession,
    async (request, response) => {
      const id = parseInput(objectIdInput, request.params.id);
      const { content } = parseInput(commentInput, request.body);
      const author = currentUser(response);
      const comment = await findComment(id);
      if (comment.authorId.toString() !== author.id) {
        throw new HttpError(
          403,
          'FORBIDDEN',
          'Only the author can edit this comment.',
        );
      }
      comment.content = content;
      await comment.save();
      response.json({ success: true, data: commentResponse(comment, author) });
    },
  );

  router.delete(
    '/comments/:id',
    sessions.requireSession,
    async (request, response) => {
      const id = parseInput(objectIdInput, request.params.id);
      const user = currentUser(response);
      const comment = await findComment(id);
      if (user.role !== 'admin' && comment.authorId.toString() !== user.id) {
        throw new HttpError(
          403,
          'FORBIDDEN',
          'Only the author or an administrator can delete this comment.',
        );
      }
      await comment.deleteOne();
      response.json({ success: true, data: null });
    },
  );

  return router;
}
