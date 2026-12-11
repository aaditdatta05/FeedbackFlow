import { Types } from 'mongoose';
import type { PipelineStage } from 'mongoose';
import { z } from 'zod';
import { HttpError } from '../http/errors.js';
import { paginationInput, paginationMeta } from '../http/pagination.js';
import { Comment, Vote } from './discussion.js';
import { Feedback } from './model.js';
import {
  bugSeverities,
  feedbackCategories,
  feedbackPriorities,
  feedbackStatuses,
  feedbackTypes,
} from './validation.js';

const sorts = {
  newest: { createdAt: -1, _id: -1 },
  oldest: { createdAt: 1, _id: 1 },
  updated: { updatedAt: -1, _id: -1 },
  popular: { voteCount: -1, createdAt: -1, _id: -1 },
} as const;

export const boardInput = z.strictObject({
  ...paginationInput,
  q: z.string().trim().max(100).optional(),
  type: z.enum(feedbackTypes).optional(),
  category: z.enum(feedbackCategories).optional(),
  status: z.enum(feedbackStatuses).optional(),
  priority: z.enum(feedbackPriorities).optional(),
  severity: z.enum(bugSeverities).optional(),
  mine: z.enum(['true', 'false']).optional(),
  sort: z.enum(['newest', 'oldest', 'updated', 'popular']).default('newest'),
});

export function countRelated(
  collection: string,
  field: 'voteCount' | 'commentCount',
): PipelineStage.FacetPipelineStage[] {
  return [
    {
      $lookup: {
        from: collection,
        localField: '_id',
        foreignField: 'feedbackId',
        pipeline: [{ $count: 'total' }],
        as: field,
      },
    },
    { $set: { [field]: { $ifNull: [{ $first: `$${field}.total` }, 0] } } },
  ];
}

type BoardItem = {
  id: string;
  title: string;
  description: string;
  type: string;
  category: string;
  status: string;
  priority?: string;
  severity?: string;
  voteCount: number;
  commentCount: number;
  viewerHasVoted: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export async function listFeedback(
  input: z.output<typeof boardInput>,
  viewerId?: string,
) {
  const { q, page, pageSize, mine, sort, ...filters } = input;
  if (mine === 'true' && !viewerId) {
    throw new HttpError(
      401,
      'AUTH_REQUIRED',
      'Sign in to view your submissions.',
    );
  }

  const viewer = viewerId ? new Types.ObjectId(viewerId) : null;
  const voteCount = countRelated(Vote.collection.name, 'voteCount');
  const [result] = await Feedback.aggregate<{
    data: BoardItem[];
    totals: { total: number }[];
  }>([
    {
      $match: {
        ...filters,
        ...(q ? { $text: { $search: q } } : {}),
        ...(mine === 'true' ? { authorId: viewer } : {}),
      },
    },
    {
      $facet: {
        totals: [{ $count: 'total' }],
        data: [
          ...(sort === 'popular' ? voteCount : []),
          { $sort: sorts[sort] },
          { $skip: (page - 1) * pageSize },
          { $limit: pageSize },
          ...(sort === 'popular' ? [] : voteCount),
          ...countRelated(Comment.collection.name, 'commentCount'),
          ...(viewer
            ? [
                {
                  $lookup: {
                    from: Vote.collection.name,
                    localField: '_id',
                    foreignField: 'feedbackId',
                    pipeline: [{ $match: { userId: viewer } }, { $limit: 1 }],
                    as: 'viewerVote',
                  },
                },
              ]
            : []),
          {
            $project: {
              _id: 0,
              id: { $toString: '$_id' },
              title: 1,
              description: { $substrCP: ['$description', 0, 220] },
              type: 1,
              category: 1,
              status: 1,
              priority: 1,
              severity: 1,
              voteCount: 1,
              commentCount: 1,
              viewerHasVoted: {
                $gt: [{ $size: { $ifNull: ['$viewerVote', []] } }, 0],
              },
              createdAt: 1,
              updatedAt: 1,
            },
          },
        ],
      },
    },
  ]);

  return {
    data: result?.data ?? [],
    meta: paginationMeta(page, pageSize, result?.totals[0]?.total ?? 0),
  };
}
