import { z } from 'zod';
import { countRelated } from '../feedback/board.js';
import { Vote } from '../feedback/discussion.js';
import { Feedback } from '../feedback/model.js';
import { paginationInput, paginationMeta } from '../http/pagination.js';

const scoreInput = z.int().min(1).max(5).nullable();
export const assessmentInput = z.strictObject({
  impact: scoreInput,
  effort: scoreInput,
  expectedImpact: scoreInput,
  expectedEffort: scoreInput,
});
export const prioritizationQuery = z.strictObject(paginationInput);

export function featureScore(impact: number | null, effort: number | null, votes: number) {
  return impact !== null && effort !== null ? (impact * (1 + Math.log1p(votes))) / effort : null;
}

export async function listPriorities({ page, pageSize }: z.output<typeof prioritizationQuery>) {
  const [result] = await Feedback.aggregate<{ data: unknown[]; total: { count: number }[] }>([
    { $match: { type: 'feature-request' } },
    {
      $facet: {
        total: [{ $count: 'count' }],
        data: [
          ...countRelated(Vote.collection.name, 'voteCount'),
          {
            $set: {
              impact: { $ifNull: ['$impact', null] },
              effort: { $ifNull: ['$effort', null] },
            },
          },
          {
            $set: {
              score: {
                $cond: [
                  { $and: [{ $ne: ['$impact', null] }, { $ne: ['$effort', null] }] },
                  { $divide: [{ $multiply: ['$impact', { $add: [1, { $ln: { $add: [1, '$voteCount'] } }] }] }, '$effort'] },
                  null,
                ],
              },
            },
          },
          { $sort: { score: -1, createdAt: -1, _id: -1 } },
          { $skip: (page - 1) * pageSize },
          { $limit: pageSize },
          {
            $project: {
              _id: 0,
              id: { $toString: '$_id' },
              title: 1,
              status: 1,
              voteCount: 1,
              impact: 1,
              effort: 1,
              score: 1,
            },
          },
        ],
      },
    },
  ]);
  return {
    data: result?.data ?? [],
    meta: paginationMeta(page, pageSize, result?.total[0]?.count ?? 0),
  };
}
