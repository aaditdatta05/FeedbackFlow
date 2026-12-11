import { Schema, model } from 'mongoose';
import type { HydratedDocument, InferSchemaType } from 'mongoose';

const roles = ['user', 'admin'] as const;
export type Role = (typeof roles)[number];

const userSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: roles, required: true, default: 'user' },
}, { timestamps: true });

export const User = model('User', userSchema);

export function userResponse(user: HydratedDocument<InferSchemaType<typeof userSchema>>) {
  return { id: user._id.toString(), name: user.name, email: user.email, role: user.role };
}

export type SessionUser = ReturnType<typeof userResponse>;

export function isDuplicateEmail(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
