import { parseInput } from '../http/errors.js';
import { hashPassword } from './password.js';
import { isDuplicateEmail, User } from './user.js';
import { registerInput } from './validation.js';

export async function provisionDemoAdmin(input: unknown): Promise<'created' | 'exists'> {
  const { name, email, password } = parseInput(registerInput, input);
  const passwordHash = await hashPassword(password);

  try {
    await User.create({ name, email, passwordHash, role: 'admin' });
    return 'created';
  } catch (error) {
    if (!isDuplicateEmail(error)) {
      throw error;
    }
    if ((await User.findOne({ email }))?.role === 'admin') {
      return 'exists';
    }
    throw new Error('The email belongs to an existing regular account.');
  }
}
