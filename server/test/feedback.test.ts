import type { MongoMemoryServer } from 'mongodb-memory-server-core';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { featureScore } from '../src/admin/prioritization.js';
import { createApp } from '../src/app.js';
import { provisionDemoAdmin } from '../src/auth/admin.js';
import { User } from '../src/auth/user.js';
import { Vote } from '../src/feedback/discussion.js';
import { Feedback } from '../src/feedback/model.js';
import { startTestDatabase } from './database.js';

const origin = 'http://localhost:5173';
const app = createApp({
  appOrigin: origin,
  jwtSecret: 'disposable-test-signing-key-for-feedback-tests',
  secureCookies: false,
});
const feedbackPath = '/api/v1/feedback';
const author = request.agent(app);
const otherUser = request.agent(app);
let mongo: MongoMemoryServer | undefined;

const general = {
  type: 'general-feedback',
  category: 'usability',
  title: 'Onboarding was clear',
  description: 'The checklist made the setup steps easy to follow.',
};
const feature = {
  ...general,
  type: 'feature-request',
  featureDetails: {
    problem: 'Sharing reports takes too long.',
    expectedBenefit: 'Faster handoffs.',
  },
};
const bug = {
  ...general,
  type: 'bug-report',
  bugDetails: {
    stepsToReproduce: 'Open a report on mobile.',
    expectedBehavior: 'The report is visible.',
    actualBehavior: 'The page is blank.',
    environment: 'Mobile Chrome',
  },
};

function submit(input: object) {
  return author.post(feedbackPath).set('Origin', origin).send(input);
}

beforeAll(async () => {
  mongo = await startTestDatabase('feedbackflow_feedback_test');
  await mongoose.connect(mongo.getUri());
  await Promise.all([User.init(), Vote.init(), Feedback.init()]);

  const register = (browser: typeof author, name: string, email: string) =>
    browser
      .post('/api/v1/auth/register')
      .set('Origin', origin)
      .send({ name, email, password: 'test-password-123' })
      .expect(201);

  await register(author, 'Feedback Author', 'author@example.test');
  await register(otherUser, 'Other User', 'other@example.test');
}, 180_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

describe('admin feedback management', () => {
  const admin = request.agent(app);
  const email = 'management@example.test';
  const password = 'test-password-123';

  beforeAll(async () => {
    await provisionDemoAdmin({ name: 'Management Admin', email, password });
    await admin.post('/api/v1/auth/login').set('Origin', origin).send({ email, password }).expect(200);
  });

  async function createItem(payload = bug) {
    const { body } = await submit(payload).expect(201);
    return body.data.id as string;
  }

  function edit(id: string, patch: object) {
    return admin.patch(`/api/v1/admin/feedback/${id}`).set('Origin', origin).send({
      expectedRevision: 0,
      ...patch,
    });
  }

  it('admits only administrators and validates explicit editable fields', async () => {
    const id = await createItem();
    const path = `/api/v1/admin/feedback/${id}`;
    const patch = { expectedStatus: 'submitted', status: 'under-review' };
    await request(app).patch(path).set('Origin', origin).send(patch).expect(401);
    await author.patch(path).set('Origin', origin).send(patch).expect(403);
    await edit(id, { ...patch, authorId: id }).expect(400);
    await edit(id, { expectedStatus: 'submitted', priority: 'invalid' }).expect(400);
    await edit(id, { expectedStatus: 'submitted', status: 'completed' }).expect(422);
    const response = await request(app).get(`${feedbackPath}/${id}`).expect(200);
    expect(response.body.data.status).toBe('submitted');
    expect(response.body.data.management).toBeUndefined();
    const adminDetail = await admin.get(`${feedbackPath}/${id}`).expect(200);
    expect(adminDetail.body.data.management).toEqual({
      allowedNextStatuses: ['under-review', 'rejected'],
      revision: 0,
    });
  });

  it('updates category, manual priority, and bug severity independently', async () => {
    const id = await createItem();
    await edit(id, {
      expectedStatus: 'submitted',
      category: 'reporting',
      priority: 'urgent',
      severity: 'minor',
    }).expect(200);
    const stored = await Feedback.findById(id).orFail();
    expect(stored).toMatchObject({ category: 'reporting', priority: 'urgent', severity: 'minor' });
    await edit(id, { expectedStatus: 'submitted', expectedRevision: 1, severity: null }).expect(200);
    expect((await Feedback.findById(id).orFail()).severity).toBeUndefined();

    const nonBug = (await submit(general).expect(201)).body.data.id as string;
    await edit(nonBug, { expectedStatus: 'submitted', severity: 'minor' }).expect(422);
  });

  it('sets completion time and clears it when the submission is reopened', async () => {
    const id = await createItem();
    const steps = ['submitted', 'under-review', 'planned', 'in-progress', 'completed'];
    for (const [index, status] of steps.slice(1).entries()) {
      await edit(id, { expectedStatus: steps[index], expectedRevision: index, status }).expect(200);
    }
    const completed = await Feedback.findById(id).orFail();
    expect(completed.status).toBe('completed');
    expect(completed.completedAt).toBeInstanceOf(Date);
    await edit(id, { expectedStatus: 'completed', expectedRevision: 4, status: 'under-review' }).expect(200);
    const reopened = await Feedback.findById(id).orFail();
    expect(reopened.status).toBe('under-review');
    expect(reopened.completedAt).toBeUndefined();
  });

  it('keeps concurrent status updates from replacing each other', async () => {
    const id = await createItem();
    const results = await Promise.all([
      edit(id, { expectedStatus: 'submitted', status: 'under-review' }),
      edit(id, { expectedStatus: 'submitted', status: 'rejected' }),
    ]);
    expect(results.map((entry) => entry.status).sort()).toEqual([200, 409]);
    expect(results.find((entry) => entry.status === 409)?.body.error.code).toBe('STALE_FEEDBACK');
    expect((await Feedback.findById(id).orFail()).status).toBe(
      results.find((entry) => entry.status === 200)?.body.data.status,
    );
  });

  it('rejects stale status changes after a lifecycle round trip for legacy records', async () => {
    const id = await createItem();
    await Feedback.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(id) },
      { $unset: { managementRevision: 1 } },
    );
    await edit(id, { expectedStatus: 'submitted', status: 'under-review' }).expect(200);
    await edit(id, { expectedStatus: 'under-review', expectedRevision: 1, status: 'planned' }).expect(200);
    await edit(id, { expectedStatus: 'planned', expectedRevision: 2, status: 'under-review' }).expect(200);
    await edit(id, { expectedStatus: 'under-review', expectedRevision: 1, status: 'rejected' }).expect(409);
  });
});

describe('public roadmap', () => {
  it('shows the current public column and removes reopened feedback', async () => {
    const admin = request.agent(app);
    const email = 'roadmap@example.test';
    const password = 'test-password-123';
    await provisionDemoAdmin({ name: 'Roadmap Admin', email, password });
    await admin.post('/api/v1/auth/login').set('Origin', origin).send({ email, password }).expect(200);
    const title = 'Public roadmap test feature';
    const id = (await submit({ ...feature, title }).expect(201)).body.data.id as string;
    const guest = request(app);
    const roadmap = () => guest.get('/api/v1/roadmap').expect(200);
    const move = (expectedStatus: string, expectedRevision: number, status: string) =>
      admin.patch(`/api/v1/admin/feedback/${id}`).set('Origin', origin)
        .send({ expectedStatus, expectedRevision, status }).expect(200);
    const findItem = (columns: { status: string; items: { id: string }[] }[]) =>
      columns.find((column) => column.items.some((item) => item.id === id));

    const initial = (await roadmap()).body.data;
    expect(initial.map((column: { status: string }) => column.status)).toEqual([
      'planned', 'in-progress', 'completed',
    ]);
    expect(findItem(initial)).toBeUndefined();
    await move('submitted', 0, 'under-review');
    await move('under-review', 1, 'planned');
    await author.put(`${feedbackPath}/${id}/vote`).set('Origin', origin).expect(200);
    const planned = findItem((await roadmap()).body.data);
    expect(planned?.status).toBe('planned');
    expect(planned?.items.find((item) => item.id === id)).toEqual({
      id, title, type: 'feature-request', category: feature.category,
      description: feature.description, voteCount: 1, updatedAt: expect.any(String),
    });
    await guest.get(`${feedbackPath}/${id}`).expect(200);
    await move('planned', 2, 'in-progress');
    expect(findItem((await roadmap()).body.data)?.status).toBe('in-progress');
    await move('in-progress', 3, 'completed');
    const finished = findItem((await roadmap()).body.data);
    expect(finished?.status).toBe('completed');
    expect(finished?.items.find((item) => item.id === id)).toMatchObject({
      completedAt: expect.any(String),
    });
    await move('completed', 4, 'under-review');
    expect(findItem((await roadmap()).body.data)).toBeUndefined();
  });
});

describe('feature prioritization', () => {
  const admin = request.agent(app);
  const ranking = '/api/v1/admin/prioritization';
  const email = 'prioritization@example.test';
  const password = 'test-password-123';

  beforeAll(async () => {
    await provisionDemoAdmin({ name: 'Prioritization Admin', email, password });
    await admin.post('/api/v1/auth/login').set('Origin', origin).send({ email, password }).expect(200);
  });

  function assess(
    id: string,
    impact: number | null,
    effort: number | null,
    expectedImpact: number | null = null,
    expectedEffort: number | null = null,
  ) {
    return admin.patch(`/api/v1/admin/feedback/${id}/assessment`)
      .set('Origin', origin)
      .send({ impact, effort, expectedImpact, expectedEffort });
  }

  it('restricts access, rejects non-features and validates the score input bounds', async () => {
    await request(app).get(ranking).expect(401);
    await author.get(ranking).expect(403);
    const id = (await submit(feature).expect(201)).body.data.id as string;
    await author.patch(`/api/v1/admin/feedback/${id}/assessment`)
      .set('Origin', origin).send({ impact: 5, effort: 1 }).expect(403);
    await assess(id, 0, 1).expect(400);
    await assess(id, 5, 6).expect(400);
    await assess(id, 2.5, 3).expect(400);
    const bugId = (await submit(bug).expect(201)).body.data.id as string;
    await assess(bugId, 5, 1).expect(422);
    await assess(id, 5, null).expect(200);
    const unassessed = (await admin.get(ranking).expect(200)).body.data.find(
      (entry: { id: string }) => entry.id === id,
    );
    expect(unassessed).toMatchObject({ impact: 5, effort: null, score: null, voteCount: 0 });
    const publicDetail = (await request(app).get(`${feedbackPath}/${id}`).expect(200)).body.data;
    expect(publicDetail).not.toHaveProperty('impact');
    expect(publicDetail).not.toHaveProperty('effort');
    expect(publicDetail).not.toHaveProperty('score');
  });

  it('matches the score formula at zero votes and reorders as votes change', async () => {
    const first = (await submit({ ...feature, title: 'Export sorting' }).expect(201)).body.data.id as string;
    const second = (await submit({ ...feature, title: 'Bulk tagging' }).expect(201)).body.data.id as string;
    await assess(first, 3, 1).expect(200);
    await assess(second, 2, 1).expect(200);
    const initial = (await admin.get(ranking).query({ pageSize: 2 }).expect(200)).body.data;
    expect(initial.map((entry: { id: string }) => entry.id)).toEqual([first, second]);
    expect(initial[0].score).toBe(featureScore(3, 1, 0));
    await author.put(`${feedbackPath}/${second}/vote`).set('Origin', origin).expect(200);
    const reordered = (await admin.get(ranking).query({ pageSize: 2 }).expect(200)).body.data;
    expect(reordered.map((entry: { id: string }) => entry.id)).toEqual([second, first]);
    expect(reordered[0].voteCount).toBe(1);
    expect(reordered[0].score).toBeCloseTo(featureScore(2, 1, 1)!);
    await author.delete(`${feedbackPath}/${second}/vote`).set('Origin', origin).expect(200);
    const restored = (await admin.get(ranking).query({ pageSize: 1 }).expect(200)).body.data;
    expect(restored[0].id).toBe(first);
    await assess(first, null, 1, 3, 1).expect(200);
    const remaining = (await admin.get(ranking).query({ pageSize: 1 }).expect(200)).body.data;
    expect(remaining[0].id).toBe(second);
  });

  it('rejects an assessment saved from stale inputs', async () => {
    const id = (await submit(feature).expect(201)).body.data.id as string;
    await assess(id, 2, 4).expect(200);
    await assess(id, 5, 1).expect(409);
    expect(await Feedback.findById(id).orFail()).toMatchObject({ impact: 2, effort: 4 });
  });
});

describe('votes and comments', () => {
  it('makes concurrent votes and repeated removals idempotent', async () => {
    const { body } = await submit(general).expect(201);
    const detail = `${feedbackPath}/${body.data.id}`;
    const vote = `${detail}/vote`;
    await request(app).put(vote).set('Origin', origin).expect(401);
    await Promise.all(
      Array.from({ length: 8 }, () =>
        author.put(vote).set('Origin', origin).expect(200),
      ),
    );
    await otherUser.put(vote).set('Origin', origin).expect(200);
    expect((await author.get(detail).expect(200)).body.data).toMatchObject({
      voteCount: 2,
      viewerHasVoted: true,
    });
    expect(
      (await request(app).get(detail).expect(200)).body.data,
    ).toMatchObject({ voteCount: 2, viewerHasVoted: false });

    for (let index = 0; index < 2; index += 1) {
      const removed = await author
        .delete(vote)
        .set('Origin', origin)
        .expect(200);
      expect(removed.body.data).toMatchObject({
        voteCount: 1,
        viewerHasVoted: false,
      });
    }
  });

  it('persists and paginates public comments with authors and counts', async () => {
    const { body } = await submit(general).expect(201);
    const detail = `${feedbackPath}/${body.data.id}`;
    const comments = `${detail}/comments`;
    await request(app)
      .post(comments)
      .set('Origin', origin)
      .send({ content: 'Anonymous' })
      .expect(401);
    await author
      .post(comments)
      .set('Origin', origin)
      .send({ content: ' ' })
      .expect(400);
    await author
      .post(comments)
      .set('Origin', origin)
      .send({ content: ' First comment ' })
      .expect(201);
    const created = await otherUser
      .post(comments)
      .set('Origin', origin)
      .send({ content: 'Second comment' })
      .expect(201);
    const list = await request(app).get(`${comments}?pageSize=1`).expect(200);
    expect(list.body.meta).toEqual({
      page: 1,
      pageSize: 1,
      total: 2,
      totalPages: 2,
    });
    expect(list.body.data).toEqual([created.body.data]);
    expect(list.body.data[0].author).toEqual({
      id: expect.any(String),
      name: 'Other User',
    });
    expect((await request(app).get(detail)).body.data.commentCount).toBe(2);
  });

  it('allows author changes and administrator deletion without granting edit access', async () => {
    const credentials = {
      name: 'Moderator',
      email: 'moderator@example.test',
      password: 'test-password-123',
    };
    await provisionDemoAdmin(credentials);
    const admin = request.agent(app);
    await admin
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ email: credentials.email, password: credentials.password })
      .expect(200);
    const { body } = await submit(general).expect(201);
    const comments = `${feedbackPath}/${body.data.id}/comments`;
    const input = { content: 'Starting comment' };
    const created = await author
      .post(comments)
      .set('Origin', origin)
      .send(input)
      .expect(201);
    const path = `/api/v1/comments/${created.body.data.id}`;

    await otherUser.patch(path).set('Origin', origin).send(input).expect(403);
    await otherUser.delete(path).set('Origin', origin).expect(403);
    await admin.patch(path).set('Origin', origin).send(input).expect(403);
    const edited = await author
      .patch(path)
      .set('Origin', origin)
      .send({ content: 'Edited comment' })
      .expect(200);
    expect(edited.body.data.content).toBe('Edited comment');
    await admin.delete(path).set('Origin', origin).expect(200);

    const second = await author
      .post(comments)
      .set('Origin', origin)
      .send(input)
      .expect(201);
    await author
      .delete(`/api/v1/comments/${second.body.data.id}`)
      .set('Origin', origin)
      .expect(200);
    expect((await request(app).get(comments).expect(200)).body.data).toEqual(
      [],
    );
  });
});

describe('feedback board', () => {
  it('searches feedback text and combines type, category, status, priority, and severity', async () => {
    const created = await submit({
      ...bug,
      title: 'Quartz chart fails',
    }).expect(201);
    const id = created.body.data.id;
    await submit({ ...feature, title: 'Quartz reporting' }).expect(201);
    await Feedback.updateOne(
      { _id: id },
      { status: 'under-review', priority: 'high', severity: 'major' },
    );

    const results = await request(app)
      .get(feedbackPath)
      .query({
        q: 'Quartz',
        type: 'bug-report',
        category: 'usability',
        status: 'under-review',
        priority: 'high',
        severity: 'major',
      })
      .expect(200);
    expect(results.body.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 1,
      totalPages: 1,
    });
    expect(results.body.data[0]).toMatchObject({
      id,
      voteCount: 0,
      commentCount: 0,
      viewerHasVoted: false,
    });
    expect(
      (
        await request(app)
          .get(feedbackPath)
          .query({ q: 'nonexistentkeyword' })
          .expect(200)
      ).body.data,
    ).toEqual([]);
  });

  it('sorts by real votes and preserves stable pagination on tied dates', async () => {
    const older = (
      await submit({ ...general, title: 'Topaz first' }).expect(201)
    ).body.data.id;
    const newer = (
      await submit({ ...general, title: 'Topaz second' }).expect(201)
    ).body.data.id;
    await Feedback.updateMany(
      { _id: { $in: [older, newer] } },
      { createdAt: new Date('2026-01-01') },
      { timestamps: false, overwriteImmutable: true },
    );
    await author
      .put(`${feedbackPath}/${older}/vote`)
      .set('Origin', origin)
      .expect(200);
    await otherUser
      .post(`${feedbackPath}/${older}/comments`)
      .set('Origin', origin)
      .send({ content: 'Agreed.' })
      .expect(201);

    const top = await author
      .get(feedbackPath)
      .query({ q: 'Topaz', sort: 'popular', pageSize: 1 })
      .expect(200);
    expect(top.body.data[0]).toMatchObject({
      id: older,
      voteCount: 1,
      commentCount: 1,
      viewerHasVoted: true,
    });
    const first = await author
      .get(feedbackPath)
      .query({ q: 'Topaz', pageSize: 1 })
      .expect(200);
    const next = await author
      .get(feedbackPath)
      .query({ q: 'Topaz', pageSize: 1, page: 2 })
      .expect(200);
    expect(first.body.data[0].id).toBe(newer);
    expect(next.body.data[0].id).toBe(older);
    expect(next.body.meta).toEqual({
      page: 2,
      pageSize: 1,
      total: 2,
      totalPages: 2,
    });
  });

  it('protects author scoping and rejects malformed pagination and filter values', async () => {
    const own = (
      await submit({ ...general, title: 'Citrine mine' }).expect(201)
    ).body.data.id;
    await otherUser
      .post(feedbackPath)
      .set('Origin', origin)
      .send({ ...general, title: 'Citrine other' })
      .expect(201);

    await request(app).get(`${feedbackPath}?mine=true`).expect(401);
    const mine = await author
      .get(feedbackPath)
      .query({ q: 'Citrine', mine: 'true' })
      .expect(200);
    expect(mine.body.data.map((item: { id: string }) => item.id)).toEqual([
      own,
    ]);

    for (const query of [
      'page=0',
      'page=1.5',
      'pageSize=51',
      'sort=invalid',
      'category=invalid',
      'mine=1',
      'authorId=bad',
      'page=1&page=2',
    ]) {
      await request(app).get(`${feedbackPath}?${query}`).expect(400);
    }
  });
});

describe('feedback', () => {
  it.each([general, feature, bug])(
    'persists and publicly returns $type',
    async (input) => {
      const { body } = await submit(input).expect(201);
      const detail = await request(app)
        .get(`${feedbackPath}/${body.data.id}`)
        .expect(200);

      expect(detail.body.data).toEqual({
        ...input,
        id: expect.any(String),
        author: { id: expect.any(String), name: 'Feedback Author' },
        status: 'submitted',
        voteCount: 0,
        commentCount: 0,
        viewerHasVoted: false,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(detail.body.data).toEqual(body.data);
      const stored = await Feedback.findById(body.data.id).orFail();
      expect(stored.type).toBe(input.type);
      expect(stored.authorId.toString()).toBe(body.data.author.id);
    },
  );

  it('rejects unauthenticated writes', async () => {
    await request(app)
      .post(feedbackPath)
      .set('Origin', origin)
      .send(general)
      .expect(401);
    const id = new mongoose.Types.ObjectId().toString();
    await request(app)
      .patch(`${feedbackPath}/${id}`)
      .set('Origin', origin)
      .send({ title: 'Edit' })
      .expect(401);
  });

  it('rejects incomplete variants, inappropriate fields, and administrative attributes', async () => {
    const invalid = [
      { ...bug, bugDetails: { actualBehavior: 'Blank' } },
      {
        ...feature,
        featureDetails: { ...feature.featureDetails, problem: ' ' },
      },
      { ...general, bugDetails: bug.bugDetails },
      { ...general, category: 'invalid' },
      {
        ...general,
        status: 'completed',
        authorId: new mongoose.Types.ObjectId().toString(),
      },
      {
        ...feature,
        featureDetails: { ...feature.featureDetails, impactScore: 5 },
      },
    ];

    for (const input of invalid) {
      const response = await submit(input).expect(400);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('returns distinct errors for invalid and missing IDs', async () => {
    const invalid = await request(app)
      .get(`${feedbackPath}/invalid`)
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    const missing = await request(app)
      .get(`${feedbackPath}/${new mongoose.Types.ObjectId().toString()}`)
      .expect(404);
    expect(missing.body.error.code).toBe('FEEDBACK_NOT_FOUND');
  });

  it('persists partial edits without removing untouched details', async () => {
    const { body } = await submit(bug).expect(201);
    const path = `${feedbackPath}/${body.data.id}`;
    const updated = await author
      .patch(path)
      .set('Origin', origin)
      .send({
        title: '  Report is blank on mobile  ',
        bugDetails: { actualBehavior: 'Spinner never ends.' },
      })
      .expect(200);

    expect(updated.body.data.title).toBe('Report is blank on mobile');
    expect(updated.body.data.bugDetails).toEqual({
      ...bug.bugDetails,
      actualBehavior: 'Spinner never ends.',
    });
    expect((await request(app).get(path).expect(200)).body.data).toEqual(
      updated.body.data,
    );
  });

  it('rejects editing another author’s feedback or changing protected fields', async () => {
    const { body } = await submit(feature).expect(201);
    const path = `${feedbackPath}/${body.data.id}`;
    await otherUser
      .patch(path)
      .set('Origin', origin)
      .send({ title: 'Another title' })
      .expect(403);

    for (const invalid of [
      {},
      { type: 'bug-report' },
      { status: 'planned', priority: 'urgent' },
      { bugDetails: bug.bugDetails },
      { featureDetails: {} },
      { featureDetails: { expectedBenefit: '' } },
    ]) {
      await author.patch(path).set('Origin', origin).send(invalid).expect(400);
    }
    expect((await request(app).get(path).expect(200)).body.data).toEqual(
      body.data,
    );
  });

  it('keeps reviewed feedback locked to owner edits', async () => {
    const { body } = await submit(general).expect(201);
    const path = `${feedbackPath}/${body.data.id}`;
    await Feedback.updateOne(
      { _id: body.data.id },
      { $set: { status: 'under-review' } },
    );

    const response = await author
      .patch(path)
      .set('Origin', origin)
      .send({ title: 'Late edit' })
      .expect(409);
    expect(response.body.error.code).toBe('FEEDBACK_LOCKED');
    const detail = await request(app).get(path).expect(200);
    expect(detail.body.data).toMatchObject({
      title: general.title,
      status: 'under-review',
    });
  });
});
