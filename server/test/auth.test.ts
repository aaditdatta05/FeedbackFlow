import cookieParser from 'cookie-parser';
import express from 'express';
import { SignJWT } from 'jose';
import type { MongoMemoryServer } from 'mongodb-memory-server-core';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { provisionDemoAdmin } from '../src/auth/admin.js';
import { createSessions, requireRole } from '../src/auth/session.js';
import { User } from '../src/auth/user.js';
import { readConfig } from '../src/config.js';
import { handleError } from '../src/http/errors.js';
import { startTestDatabase } from './database.js';

const config = {
  appOrigin: 'http://localhost:5173',
  jwtSecret: 'disposable-test-signing-key-for-auth-tests',
  secureCookies: false,
};
const credentials = { name: 'Sam', email: 'sam@example.test', password: 'test-password-123' };
const app = createApp(config);
let mongo: MongoMemoryServer | undefined;

function signUp(input: Record<string, unknown>) {
  return request(app).post('/api/v1/auth/register').set('Origin', config.appOrigin).send(input);
}

beforeAll(async () => {
  mongo = await startTestDatabase('feedbackflow_auth_test');
  await mongoose.connect(mongo.getUri());
  await User.init();
}, 180_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

describe('authentication', () => {
  it('rejects invalid runtime modes and requires secure production configuration', () => {
    const env = { MONGODB_URI: 'mongodb://127.0.0.1/feedbackflow_test' };
    expect(() => readConfig({ ...env, NODE_ENV: 'prodution' })).toThrow('NODE_ENV');
    expect(() => readConfig({ ...env, NODE_ENV: 'production' })).toThrow('JWT_SECRET');
    expect(
      readConfig({
        ...env,
        NODE_ENV: 'production',
        JWT_SECRET: config.jwtSecret,
        APP_ORIGIN: 'https://feedbackflow.example.test',
      }).secureCookies,
    ).toBe(true);
  });

  it('registers, reads the session, logs out, and logs in again', async () => {
    const browser = request.agent(app);
    const registered = await browser
      .post('/api/v1/auth/register')
      .set('Origin', config.appOrigin)
      .send({ ...credentials, email: ' SAM@EXAMPLE.TEST ' })
      .expect(201);
    const cookie = registered.get('Set-Cookie')?.[0];
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Max-Age=3600');
    expect(cookie).not.toContain('Domain=');
    expect(registered.body.data).toEqual({
      id: expect.any(String),
      name: credentials.name,
      email: credentials.email,
      role: 'user',
    });

    const stored = await User.findOne({ email: credentials.email }).select('+passwordHash');
    expect(stored?.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(stored?.passwordHash).not.toBe(credentials.password);
    expect((await browser.get('/api/v1/auth/me').expect(200)).body.data).toEqual(registered.body.data);

    const loggedOut = await browser
      .post('/api/v1/auth/logout')
      .set('Origin', config.appOrigin)
      .expect(200);
    expect(loggedOut.get('Set-Cookie')?.[0]).toContain('Path=/api/v1');
    await browser.get('/api/v1/auth/me').expect(401);

    const loggedIn = await browser
      .post('/api/v1/auth/login')
      .set('Origin', config.appOrigin)
      .send({ email: 'SAM@example.test', password: credentials.password })
      .expect(200);
    expect(loggedIn.body.data).toEqual(registered.body.data);
    await browser.get('/api/v1/auth/me').expect(200);
  });

  it('enforces the email index when registrations run concurrently', async () => {
    const email = 'duplicate@example.test';
    const registrations = await Promise.all([
      signUp({ ...credentials, email }),
      signUp({ ...credentials, email: email.toUpperCase() }),
    ]);
    expect(registrations.map((entry) => entry.status).sort()).toEqual([201, 409]);
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('rejects role assignments and passwords exceeding bcrypt’s byte limit', async () => {
    await signUp({ ...credentials, role: 'admin' }).expect(400);
    await signUp({ ...credentials, password: '😀'.repeat(19) }).expect(400);
  });

  it('returns the same error for a wrong password and an unknown account', async () => {
    const reject = (email: string) =>
      request(app)
        .post('/api/v1/auth/login')
        .set('Origin', config.appOrigin)
        .send({ email, password: 'different-password' })
        .expect(401);

    const [known, unknown] = await Promise.all([
      reject(credentials.email),
      reject('missing@example.test'),
    ]);
    expect(known.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(known.body).toEqual(unknown.body);
  });

  it('rejects expired sessions', async () => {
    const user = await User.findOne({ email: credentials.email }).orFail();
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setIssuer('feedbackflow')
      .setAudience('feedbackflow-web')
      .setSubject(user.id)
      .setIssuedAt(now - 3601)
      .setExpirationTime(now - 1)
      .sign(new TextEncoder().encode(config.jwtSecret));
    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `feedbackflow_session=${token}`)
      .expect(401);
    expect(response.body.error.code).toBe('INVALID_SESSION');
  });

  it('checks request origins, body sizes, and credentialed CORS', async () => {
    await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', 'https://other.example.test')
      .send(credentials)
      .expect(403);
    await request(app).post('/api/v1/auth/logout').expect(403);
    await signUp({ ...credentials, name: 'x'.repeat(17_000) }).expect(413);

    const preflight = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', config.appOrigin)
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);
    expect(preflight.get('Access-Control-Allow-Origin')).toBe(config.appOrigin);
    expect(preflight.get('Access-Control-Allow-Credentials')).toBe('true');
  });

  it('rate limits credential attempts', async () => {
    const limitedApp = createApp(config);
    const invalidLogin = () =>
      request(limitedApp).post('/api/v1/auth/login').set('Origin', config.appOrigin).send({});
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await invalidLogin().expect(400);
    }
    await invalidLogin().expect(429);
  });

  it('provisions the demo admin and checks the current database role', async () => {
    const admin = { ...credentials, email: 'admin@example.test' };
    expect(await provisionDemoAdmin(admin)).toBe('created');
    expect(await provisionDemoAdmin({ ...admin, password: 'different-password' })).toBe('exists');
    await expect(provisionDemoAdmin(credentials)).rejects.toThrow('existing regular account');

    const secureApp = createApp({ ...config, secureCookies: true });
    const login = async (email: string) => {
      const response = await request(secureApp)
        .post('/api/v1/auth/login')
        .set('Origin', config.appOrigin)
        .send({ email, password: credentials.password })
        .expect(200);
      const cookie = response.get('Set-Cookie')?.[0];
      expect(cookie).toContain('Secure');
      return cookie!.split(';')[0];
    };

    const guards = express();
    guards.use(cookieParser());
    guards.get('/admin', createSessions(config).requireSession, requireRole('admin'), (_req, res) =>
      res.sendStatus(204),
    );
    guards.use(handleError);

    const adminCookie = await login(admin.email);
    await request(guards).get('/admin').expect(401);
    await request(guards).get('/admin').set('Cookie', await login(credentials.email)).expect(403);
    await request(guards).get('/admin').set('Cookie', adminCookie).expect(204);

    await User.updateOne({ email: admin.email }, { role: 'user' });
    await request(guards).get('/admin').set('Cookie', adminCookie).expect(403);
  });
});
