import { z } from 'zod';

export const feedbackTypes = [
  'feature-request',
  'bug-report',
  'general-feedback',
] as const;
export const feedbackCategories = [
  'account',
  'dashboard',
  'integrations',
  'reporting',
  'usability',
  'other',
] as const;
export const feedbackStatuses = [
  'submitted',
  'under-review',
  'planned',
  'in-progress',
  'completed',
  'rejected',
] as const;
export const feedbackPriorities = ['low', 'medium', 'high', 'urgent'] as const;
export const bugSeverities = [
  'minor',
  'moderate',
  'major',
  'critical',
] as const;

const content = {
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(3000),
  category: z.enum(feedbackCategories),
};

const bugDetails = z.strictObject({
  stepsToReproduce: z.string().trim().min(1).max(2000),
  expectedBehavior: z.string().trim().min(1).max(1000),
  actualBehavior: z.string().trim().min(1).max(1000),
  environment: z.string().trim().max(300).optional(),
});

const featureDetails = z.strictObject({
  problem: z.string().trim().min(1).max(1500),
  expectedBenefit: z.string().trim().min(1).max(1500),
});

export const objectIdInput = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID.');

export const createFeedbackInput = z.discriminatedUnion('type', [
  z.strictObject({
    ...content,
    type: z.literal('feature-request'),
    featureDetails,
  }),
  z.strictObject({ ...content, type: z.literal('bug-report'), bugDetails }),
  z.strictObject({ ...content, type: z.literal('general-feedback') }),
]);

function hasFields(value: object) {
  return Object.keys(value).length > 0;
}

const editContent = z.strictObject(content).partial();
const emptyEdit = 'Provide at least one field to update.';

export const editFeedbackInput = {
  'feature-request': editContent
    .extend({
      featureDetails: featureDetails
        .partial()
        .refine(hasFields, emptyEdit)
        .optional(),
    })
    .refine(hasFields, emptyEdit),
  'bug-report': editContent
    .extend({
      bugDetails: bugDetails.partial().refine(hasFields, emptyEdit).optional(),
    })
    .refine(hasFields, emptyEdit),
  'general-feedback': editContent.refine(hasFields, emptyEdit),
};
