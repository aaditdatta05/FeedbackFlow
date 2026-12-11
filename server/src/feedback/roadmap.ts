import { countRelated } from './board.js';
import { Vote } from './discussion.js';
import { Feedback } from './model.js';

const roadmapStatuses = ['planned', 'in-progress', 'completed'] as const;

type RoadmapItem = {
  id: string;
  title: string;
  description: string;
  type: string;
  category: string;
  voteCount: number;
  updatedAt: Date;
  completedAt?: Date;
};

export async function listRoadmap() {
  const items = await Feedback.aggregate<RoadmapItem & { status: string }>([
    { $match: { status: { $in: roadmapStatuses } } },
    { $sort: { updatedAt: -1, _id: -1 } },
    ...countRelated(Vote.collection.name, 'voteCount'),
    {
      $project: {
        _id: 0,
        id: { $toString: '$_id' },
        title: 1,
        description: { $substrCP: ['$description', 0, 220] },
        type: 1,
        category: 1,
        status: 1,
        voteCount: 1,
        updatedAt: 1,
        completedAt: 1,
      },
    },
  ]);

  const columns = new Map<string, RoadmapItem[]>(roadmapStatuses.map((status) => [status, []]));
  for (const { status, ...item } of items) columns.get(status)?.push(item);

  return roadmapStatuses.map((status) => ({
    status,
    items: columns.get(status) ?? [],
  }));
}
