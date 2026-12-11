import { compare, hash } from 'bcryptjs';

export function hashPassword(password: string) {
  return hash(password, 12);
}

// Match the verification cost for an email with no account.
const missingAccountHash = hashPassword('feedbackflow missing account');

export async function verifyPassword(password: string, passwordHash?: string) {
  const matches = await compare(password, passwordHash ?? (await missingAccountHash));
  return Boolean(passwordHash) && matches;
}
