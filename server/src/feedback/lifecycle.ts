import type { feedbackStatuses } from './validation.js';

export type FeedbackStatus = (typeof feedbackStatuses)[number];

export const nextStatuses: Record<FeedbackStatus, readonly FeedbackStatus[]> = {
  submitted: ['under-review', 'rejected'],
  'under-review': ['planned', 'in-progress', 'rejected'],
  planned: ['in-progress', 'under-review'],
  'in-progress': ['completed', 'planned'],
  completed: ['under-review'],
  rejected: ['under-review'],
};
