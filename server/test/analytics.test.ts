import type { MongoMemoryServer } from 'mongodb-memory-server-core';
import mongoose from 'mongoose';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AnalyticsContent } from '../../client/src/Analytics.js';
import { createApp } from '../src/app.js';
import { provisionDemoAdmin } from '../src/auth/admin.js';
import { User } from '../src/auth/user.js';
import { Vote } from '../src/feedback/discussion.js';
import { Feedback } from '../src/feedback/model.js';
import { startTestDatabase } from './database.js';

const origin = 'http://localhost:5173';
const app = createApp({
  appOrigin: origin,
  jwtSecret: 'disposable-test-signing-key-for-analytics-tests',
  secureCookies: false,
});
const path = '/api/v1/admin/analytics';
const admin = request.agent(app);
const member = request.agent(app);
const emptyTotals = { submissions: 0, featureRequests: 0, bugs: 0, pending: 0, completed: 0, votes: 0 };
const adminEmail = 'analytics@example.test';
const password = 'test-password-123';
let mongo: MongoMemoryServer | undefined;
let memberId: string;

beforeAll(async () => {
  mongo = await startTestDatabase('feedbackflow_analytics_test');
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Vote.init(), Feedback.init()]);
  await provisionDemoAdmin({ name: 'Analytics Admin', email: adminEmail, password });
  await admin.post('/api/v1/auth/login').set('Origin', origin).send({ email: adminEmail, password }).expect(200);
  const signup = await member.post('/api/v1/auth/register').set('Origin', origin)
    .send({ name: 'Analytics Member', email: 'member@example.test', password }).expect(201);
  memberId = signup.body.data.id;
}, 180_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

it('restricts analytics to admins and renders zero totals for an empty database', async () => {
  await request(app).get(path).expect(401);
  await member.get(path).expect(403);
  const empty = await admin.get(path).expect(200);
  expect(empty.body.data).toEqual({ totals: emptyTotals, mostVotedFeatures: [] });
  const markup = renderToStaticMarkup(
    createElement(AnalyticsContent, { data: empty.body.data, pending: false, error: null, retry() {} }),
  );
  expect(markup).toContain('Total submissions');
  expect(markup).toContain('No feedback yet.');
  expect(markup.match(/<dd>0<\/dd>/g)).toHaveLength(6);
});

it('renders the loading and retryable error states', () => {
  const loading = renderToStaticMarkup(
    createElement(AnalyticsContent, { pending: true, error: null, retry() {} }),
  );
  expect(loading).toContain('role="status"');
  expect(loading).toContain('Loading analytics');
  const failed = renderToStaticMarkup(
    createElement(AnalyticsContent, { pending: false, error: new Error('Analytics unavailable.'), retry() {} }),
  );
  expect(failed).toContain('role="alert"');
  expect(failed).toContain('Analytics unavailable.');
  expect(failed).toContain('Try again');
});

it('calculates all six totals and returns the five highest-voted features', async () => {
  const owner = await User.findOne({ email: adminEmail }).orFail();
  const common = { authorId: owner._id, category: 'other', description: 'Analytics fixture.' };
  const featureStatuses = ['completed', 'planned', 'submitted', 'under-review', 'rejected', 'in-progress', 'submitted'];
  const features = [];
  for (const [index, status] of featureStatuses.entries()) {
    features.push(await Feedback.create({
      ...common,
      type: 'feature-request',
      status,
      title: `Feature ${index + 1}`,
      featureDetails: { problem: 'Fixture problem', expectedBenefit: 'Fixture benefit' },
      createdAt: new Date(Date.UTC(2026, 0, index + 1)),
    }));
  }
  const bugDetails = { stepsToReproduce: 'Open the page.', expectedBehavior: 'Loads.', actualBehavior: 'Fails.' };
  const bug = await Feedback.create({ ...common, type: 'bug-report', title: 'Pending bug', status: 'under-review', bugDetails });
  await Feedback.create({ ...common, type: 'bug-report', title: 'Fixed bug', status: 'completed', bugDetails });
  await Feedback.create({ ...common, type: 'general-feedback', title: 'General idea', status: 'planned' });
  await Vote.insertMany([
    ...features.slice(0, 6).map((item) => ({ feedbackId: item._id, userId: memberId })),
    { feedbackId: features[0]._id, userId: owner._id },
    { feedbackId: bug._id, userId: owner._id },
  ]);

  const response = await admin.get(path).expect(200);
  expect(response.body.data.totals).toEqual({
    submissions: 10, featureRequests: 7, bugs: 2, pending: 4, completed: 2, votes: 8,
  });
  expect(response.body.data.mostVotedFeatures).toEqual(
    [0, 5, 4, 3, 2].map((index) => ({
      id: features[index]._id.toString(),
      title: features[index].title,
      voteCount: index === 0 ? 2 : 1,
    })),
  );
});
