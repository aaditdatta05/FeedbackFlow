import type { CookieOptions, RequestHandler, Response } from 'express';
import { SignJWT, jwtVerify } from 'jose';
import { isObjectIdOrHexString } from 'mongoose';
import type { AppConfig } from '../config.js';
import { HttpError } from '../http/errors.js';
import { User, userResponse } from './user.js';
import type { Role, SessionUser } from './user.js';

const cookieName = 'feedbackflow_session';
const sessionSeconds = 60 * 60;
const issuer = 'feedbackflow';
const audience = 'feedbackflow-web';

type SessionLocals = { sessionUser?: SessionUser };

export function currentUser(
  response: Response<unknown, SessionLocals>,
): SessionUser {
  const user = response.locals.sessionUser;
  if (!user) {
    throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
  }
  return user;
}

export function requireRole(role: Role): RequestHandler {
  return (_request, response, next) => {
    if (currentUser(response).role !== role) {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'You do not have access to this action.',
      );
    }
    next();
  };
}

export function createSessions(config: AppConfig) {
  const secret = new TextEncoder().encode(config.jwtSecret);
  const options: CookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    path: '/api/v1',
  };

  async function issue(response: Response, id: string) {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(id)
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + sessionSeconds)
      .sign(secret);

    response.cookie(cookieName, token, {
      ...options,
      maxAge: sessionSeconds * 1000,
    });
  }

  async function readSession(token: string) {
    let id: string | undefined;
    try {
      const { payload } = await jwtVerify(token, secret, {
        algorithms: ['HS256'],
        issuer,
        audience,
        typ: 'JWT',
        requiredClaims: ['sub', 'iat', 'exp'],
        maxTokenAge: sessionSeconds,
      });
      id = payload.sub;
    } catch {
      return null;
    }

    const user =
      id && isObjectIdOrHexString(id) ? await User.findById(id) : null;
    return user ? userResponse(user) : null;
  }

  const requireSession: RequestHandler = async (request, response, next) => {
    const token: unknown = request.cookies?.[cookieName];
    if (typeof token !== 'string') {
      throw new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
    }
    const user = await readSession(token);
    if (!user) {
      throw new HttpError(401, 'INVALID_SESSION', 'Sign in again to continue.');
    }

    response.locals.sessionUser = user;
    next();
  };

  const optionalSession: RequestHandler = async (request, response, next) => {
    const token: unknown = request.cookies?.[cookieName];
    if (typeof token === 'string') {
      response.locals.sessionUser = (await readSession(token)) ?? undefined;
    }
    next();
  };

  return {
    issue,
    requireSession,
    optionalSession,
    clear(response: Response) {
      response.clearCookie(cookieName, options);
    },
  };
}
