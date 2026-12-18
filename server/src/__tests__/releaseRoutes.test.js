const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/index.js');
const Release = require('../models/releaseModel.js');

const api = request(app);
const TEST_MONGODB_URI =
  process.env.MONGODB_TEST_URI ||
  'mongodb://127.0.0.1:27017/releaseready_test';

async function createRelease() {
  const response = await api.post('/api/releases')
    .send({ name: 'v1.2.0', targetDate: '2025-12-31' });
  expect(response.status).toBe(201);
  return response.body;
}

function assertTestDatabase(uri) {
  try {
    const databaseName = new URL(uri).pathname.replace(/^\/|\/$/g, '');
    if (!/test/i.test(databaseName)) {
      throw new Error(`Refusing to use non-test database "${databaseName}"`);
    }
  } catch (error) {
    if (error.message.startsWith('Refusing')) {
      throw error;
    }
  }
}

beforeAll(async () => {
  assertTestDatabase(TEST_MONGODB_URI);
  await mongoose.connect(TEST_MONGODB_URI);
  await Release.init();
});

beforeEach(async () => {
  await Release.deleteMany({});
});

afterAll(async () => {
  await Release.deleteMany({});
  await mongoose.disconnect();
});

describe('POST /api/releases', () => {
  test('happy path: creates a draft release with empty checks', async () => {
    const response = await api.post('/api/releases')
      .send({ name: 'v1.2.0', targetDate: '2025-12-31' });

    expect(response.status).toBe(201);
    expect(response.body).toHaveProperty('id');
    expect(response.body.name).toBe('v1.2.0');
    expect(response.body.targetDate).toBe('2025-12-31T00:00:00.000Z');
    expect(response.body.status).toBe('DRAFT');
    expect(Array.isArray(response.body.checks)).toBe(true);
    expect(response.body.checks).toHaveLength(0);
  });

  test('400 when name is missing', async () => {
    const response = await api.post('/api/releases')
      .send({ targetDate: '2025-12-31' });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
  });

  test('400 when targetDate is invalid', async () => {
    const response = await api.post('/api/releases')
      .send({ name: 'v1.2.0', targetDate: 'not-a-date' });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
  });

  test('409 when a release with the same name already exists', async () => {
    await api.post('/api/releases').send({ name: 'v1.2.0', targetDate: '2025-12-31' });
    const response = await api.post('/api/releases')
      .send({ name: 'v1.2.0', targetDate: '2026-01-15' });

    expect(response.status).toBe(409);
    expect(response.body).toHaveProperty('error');
  });
});

describe('GET /api/releases/:releaseId', () => {
  let releaseId;

  test('happy path: returns a release with its checks', async () => {
    const createRes = await api.post('/api/releases')
      .send({ name: 'v1.2.0', targetDate: '2025-12-31' });
    releaseId = createRes.body.id;

    const response = await api.get(`/api/releases/${releaseId}`);
    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('id');
    expect(response.body.name).toBe('v1.2.0');
    expect(Array.isArray(response.body.checks)).toBe(true);
  });

  test('404 when release does not exist', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();
    const response = await api.get(`/api/releases/${fakeId}`);
    expect(response.status).toBe(404);
    expect(response.body).toHaveProperty('error');
  });

  test('400 when releaseId is not a valid ObjectId', async () => {
    const response = await api.get('/api/releases/not-a-valid-id');
    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
  });
});

describe('GET /api/releases', () => {
  test('lists releases', async () => {
    const release = await createRelease();
    const response = await api.get('/api/releases');

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0]).toMatchObject({
      id: release.id,
      name: 'v1.2.0',
      status: 'DRAFT',
    });
  });
});

describe('POST /api/releases/:releaseId/ready', () => {
  test('rejects a malformed release ID', async () => {
    const response = await api.post('/api/releases/not-a-valid-id/ready');

    expect(response.status).toBe(400);
    expect(response.body.error).toMatch(/valid ObjectId/);
  });

  test('returns 404 when the release does not exist', async () => {
    const releaseId = new mongoose.Types.ObjectId().toString();
    const response = await api.post(`/api/releases/${releaseId}/ready`);

    expect(response.status).toBe(404);
    expect(response.body.error).toMatch(/not found/i);
  });

  test('rejects readiness when there are no required checks without changing the release', async () => {
    const release = await createRelease();
    const response = await api.post(`/api/releases/${release.id}/ready`);
    const unchangedRelease = await Release.findById(release.id);

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/at least one required check/i);
    expect(unchangedRelease.status).toBe('DRAFT');
  });

  test.each(['PENDING', 'FAILED'])(
    'rejects readiness when a required check is %s without changing the release',
    async (status) => {
      const release = await createRelease();
      const checkResponse = await api.post(`/api/releases/${release.id}/checks`)
        .send({ title: 'Build passes', required: true });
      if (status === 'FAILED') {
        await api.patch(`/api/releases/${release.id}/checks/${checkResponse.body.id}`)
          .send({ status });
      }

      const response = await api.post(`/api/releases/${release.id}/ready`);
      const unchangedRelease = await Release.findById(release.id);

      expect(response.status).toBe(409);
      expect(response.body.error).toMatch(/all required checks must be PASSED/i);
      expect(unchangedRelease.status).toBe('DRAFT');
      expect(unchangedRelease.checks[0].status).toBe(status);
    },
  );

  test('marks READY when required checks passed despite a pending optional check', async () => {
    const release = await createRelease();
    const requiredCheck = await api.post(`/api/releases/${release.id}/checks`)
      .send({ title: 'Build passes', required: true });
    const optionalCheck = await api.post(`/api/releases/${release.id}/checks`)
      .send({ title: 'Optional review' });
    await api.patch(`/api/releases/${release.id}/checks/${requiredCheck.body.id}`)
      .send({ status: 'PASSED' });

    const response = await api.post(`/api/releases/${release.id}/ready`);

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('READY');
    expect(response.body.checks.find((check) => check._id === optionalCheck.body.id).status)
      .toBe('PENDING');
  });
});

describe('POST /api/releases/:releaseId/checks', () => {
  test('creates a PENDING check', async () => {
    const release = await createRelease();
    const response = await api.post(`/api/releases/${release.id}/checks`)
      .send({ title: 'Build passes', owner: 'Team A', required: true });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      id: expect.any(String),
      title: 'Build passes',
      owner: 'Team A',
      required: true,
      status: 'PENDING',
    });
  });

  test('rejects invalid check input', async () => {
    const release = await createRelease();
    const missingTitle = await api.post(`/api/releases/${release.id}/checks`)
      .send({ owner: 'Team A' });
    const suppliedStatus = await api.post(`/api/releases/${release.id}/checks`)
      .send({ title: 'Build passes', status: 'PASSED' });

    expect(missingTitle.status).toBe(400);
    expect(missingTitle.body).toHaveProperty('error');
    expect(suppliedStatus.status).toBe(400);
    expect(suppliedStatus.body).toHaveProperty('error');
  });

  test('returns 404 when the release does not exist', async () => {
    const releaseId = new mongoose.Types.ObjectId().toString();
    const response = await api.post(`/api/releases/${releaseId}/checks`)
      .send({ title: 'Build passes' });

    expect(response.status).toBe(404);
    expect(response.body).toHaveProperty('error');
  });
});

describe('PATCH /api/releases/:releaseId/checks/:checkId', () => {
  test('updates a check status', async () => {
    const release = await createRelease();
    const check = await api.post(`/api/releases/${release.id}/checks`)
      .send({ title: 'Build passes' });
    const response = await api.patch(`/api/releases/${release.id}/checks/${check.body.id}`)
      .send({ status: 'PASSED' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: check.body.id,
      title: 'Build passes',
      status: 'PASSED',
    });
  });

  test('rejects an invalid status', async () => {
    const release = await createRelease();
    const check = await api.post(`/api/releases/${release.id}/checks`)
      .send({ title: 'Build passes' });
    const response = await api.patch(`/api/releases/${release.id}/checks/${check.body.id}`)
      .send({ status: 'DONE' });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error');
  });

  test('returns 404 when the release or check does not exist', async () => {
    const release = await createRelease();
    const check = await api.post(`/api/releases/${release.id}/checks`)
      .send({ title: 'Build passes' });
    const missingReleaseId = new mongoose.Types.ObjectId().toString();
    const missingCheckId = new mongoose.Types.ObjectId().toString();

    const missingRelease = await api.patch(
      `/api/releases/${missingReleaseId}/checks/${check.body.id}`,
    ).send({ status: 'PASSED' });
    const missingCheck = await api.patch(
      `/api/releases/${release.id}/checks/${missingCheckId}`,
    ).send({ status: 'PASSED' });

    expect(missingRelease.status).toBe(404);
    expect(missingRelease.body).toHaveProperty('error');
    expect(missingCheck.status).toBe(404);
    expect(missingCheck.body).toHaveProperty('error');
  });

  test('blocks creating or updating checks on a READY release', async () => {
    const release = await createRelease();
    const check = await api.post(`/api/releases/${release.id}/checks`)
      .send({ title: 'Build passes' });
    await Release.findByIdAndUpdate(release.id, { status: 'READY' });

    const createResponse = await api.post(`/api/releases/${release.id}/checks`)
      .send({ title: 'Deploy succeeds' });
    const updateResponse = await api.patch(
      `/api/releases/${release.id}/checks/${check.body.id}`,
    ).send({ status: 'PASSED' });
    const unchangedRelease = await Release.findById(release.id);

    expect(createResponse.status).toBe(409);
    expect(updateResponse.status).toBe(409);
    expect(unchangedRelease.checks).toHaveLength(1);
    expect(unchangedRelease.checks[0].status).toBe('PENDING');
  });
});