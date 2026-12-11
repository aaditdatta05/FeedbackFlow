import { Schema, model } from 'mongoose';
import { HttpError } from '../http/errors.js';
import {
  feedbackCategories,
  feedbackPriorities,
  feedbackStatuses,
  feedbackTypes,
  bugSeverities,
} from './validation.js';

const bugSchema = new Schema(
  {
    stepsToReproduce: { type: String, required: true },
    expectedBehavior: { type: String, required: true },
    actualBehavior: { type: String, required: true },
    environment: String,
  },
  { _id: false },
);

const featureSchema = new Schema(
  {
    problem: { type: String, required: true },
    expectedBenefit: { type: String, required: true },
  },
  { _id: false },
);

const feedbackSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String, required: true },
    type: {
      type: String,
      enum: feedbackTypes,
      required: true,
      immutable: true,
    },
    category: { type: String, enum: feedbackCategories, required: true },
    priority: { type: String, enum: feedbackPriorities },
    severity: { type: String, enum: bugSeverities },
    status: {
      type: String,
      enum: feedbackStatuses,
      required: true,
      default: 'submitted',
    },
    completedAt: Date,
    managementRevision: { type: Number, required: true, default: 0 },
    impact: { type: Number, min: 1, max: 5 },
    effort: { type: Number, min: 1, max: 5 },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    bugDetails: bugSchema,
    featureDetails: featureSchema,
  },
  { timestamps: true, collection: 'feedback' },
);

feedbackSchema.index({ authorId: 1, createdAt: -1 });
feedbackSchema.index({ createdAt: -1, _id: -1 });
feedbackSchema.index({ status: 1, createdAt: -1 });
feedbackSchema.index({ type: 1, status: 1 });
feedbackSchema.index({ title: 'text', description: 'text' });

export const Feedback = model('Feedback', feedbackSchema);

export async function findFeedback(id: string) {
  const feedback = await Feedback.findById(id);
  if (!feedback)
    throw new HttpError(404, 'FEEDBACK_NOT_FOUND', 'Feedback was not found.');
  return feedback;
}
