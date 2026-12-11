import { z } from 'zod';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const password = z.string().min(1).max(72).refine(
  (value) => Buffer.byteLength(value, 'utf8') <= 72,
  'Password must be at most 72 UTF-8 bytes.',
);

export const loginInput = z.strictObject({ email, password });
export const registerInput = loginInput.extend({
  name: z.string().trim().min(1).max(80),
  password: password.refine((value) => value.length >= 12, 'Use at least 12 characters.'),
});
