import { Schema, model, mongo } from 'mongoose';
import type { Types } from 'mongoose';

const voteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    feedbackId: {
      type: Schema.Types.ObjectId,
      ref: 'Feedback',
      required: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
voteSchema.index({ userId: 1, feedbackId: 1 }, { unique: true });
voteSchema.index({ feedbackId: 1 });

const commentSchema = new Schema(
  {
    feedbackId: {
      type: Schema.Types.ObjectId,
      ref: 'Feedback',
      required: true,
      immutable: true,
    },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    content: { type: String, required: true, maxlength: 2000 },
  },
  { timestamps: true },
);
commentSchema.index({ feedbackId: 1, createdAt: -1, _id: -1 });

export const Vote = model('Vote', voteSchema);
export const Comment = model('Comment', commentSchema);

export async function addVote(userId: string, feedbackId: Types.ObjectId) {
  try {
    await Vote.updateOne(
      { userId, feedbackId },
      { $setOnInsert: { userId, feedbackId } },
      { upsert: true },
    );
  } catch (error) {
    if (!(error instanceof mongo.MongoServerError) || error.code !== 11000) {
      throw error;
    }
  }
}

export function removeVote(userId: string, feedbackId: Types.ObjectId) {
  return Vote.deleteOne({ userId, feedbackId });
}

export async function feedbackEngagement(
  feedbackId: Types.ObjectId,
  viewerId?: string,
) {
  const [voteCount, commentCount, vote] = await Promise.all([
    Vote.countDocuments({ feedbackId }),
    Comment.countDocuments({ feedbackId }),
    viewerId ? Vote.exists({ feedbackId, userId: viewerId }) : null,
  ]);
  return { voteCount, commentCount, viewerHasVoted: Boolean(vote) };
}
