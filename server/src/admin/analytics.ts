import { countRelated } from '../feedback/board.js';
import { Vote } from '../feedback/discussion.js';
import { Feedback } from '../feedback/model.js';

const feedbackTotals = {
  submissions: 0,
  featureRequests: 0,
  bugs: 0,
  pending: 0,
  completed: 0,
};

function countWhen(condition: object) {
  return { $sum: { $cond: [condition, 1, 0] } };
}

export async function readAnalytics() {
  const [[result], votes] = await Promise.all([
    Feedback.aggregate<{
      totals: (typeof feedbackTotals)[];
      mostVotedFeatures: { id: string; title: string; voteCount: number }[];
    }>([
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                submissions: { $sum: 1 },
                featureRequests: countWhen({ $eq: ['$type', 'feature-request'] }),
                bugs: countWhen({ $eq: ['$type', 'bug-report'] }),
                pending: countWhen({ $in: ['$status', ['submitted', 'under-review']] }),
                completed: countWhen({ $eq: ['$status', 'completed'] }),
              },
            },
            { $project: { _id: 0 } },
          ],
          mostVotedFeatures: [
            { $match: { type: 'feature-request' } },
            ...countRelated(Vote.collection.name, 'voteCount'),
            { $match: { voteCount: { $gt: 0 } } },
            { $sort: { voteCount: -1, createdAt: -1, _id: -1 } },
            { $limit: 5 },
            { $project: { _id: 0, id: { $toString: '$_id' }, title: 1, voteCount: 1 } },
          ],
        },
      },
    ]),
    Vote.countDocuments(),
  ]);

  return {
    totals: { ...(result?.totals[0] ?? feedbackTotals), votes },
    mostVotedFeatures: result?.mostVotedFeatures ?? [],
  };
}
