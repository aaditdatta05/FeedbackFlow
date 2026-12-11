import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { HttpError, parseInput } from '../http/errors.js';
import { hashPassword, verifyPassword } from './password.js';
import { currentUser } from './session.js';
import type { createSessions } from './session.js';
import { isDuplicateEmail, User, userResponse } from './user.js';
import { loginInput, registerInput } from './validation.js';

export function createAuthRouter(sessions: ReturnType<typeof createSessions>) {
  const router = Router();
  const limitAuthAttempts = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, _response, next) => {
      next(new HttpError(429, 'AUTH_RATE_LIMITED', 'Too many attempts. Try again later.'));
    },
  });

  router.use((_request, response, next) => {
    response.set('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', limitAuthAttempts, async (request, response) => {
    const { name, email, password } = parseInput(registerInput, request.body);
    const passwordHash = await hashPassword(password);
    let user;
    try {
      user = await User.create({ name, email, passwordHash });
    } catch (error) {
      if (isDuplicateEmail(error)) {
        throw new HttpError(409, 'EMAIL_IN_USE', 'An account already uses this email.');
      }
      throw error;
    }

    const data = userResponse(user);
    await sessions.issue(response, data.id);
    response.status(201).json({ success: true, data });
  });

  router.post('/login', limitAuthAttempts, async (request, response) => {
    const { email, password } = parseInput(loginInput, request.body);
    const user = await User.findOne({ email }).select('+passwordHash');
    const matches = await verifyPassword(password, user?.passwordHash);

    if (!user || !matches) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }

    const data = userResponse(user);
    await sessions.issue(response, data.id);
    response.json({ success: true, data });
  });

  router.post('/logout', (_request, response) => {
    sessions.clear(response);
    response.json({ success: true, data: null });
  });

  router.get('/me', sessions.requireSession, (_request, response) => {
    response.json({ success: true, data: currentUser(response) });
  });

  return router;
}
