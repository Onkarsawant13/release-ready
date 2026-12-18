const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../../src/index.js');
const Release = require('../models/releaseModel.js');

const api = request(app);
const TEST_MONGODB_URI =
  process.env.MONGODB_TEST_URI ||
  'mongodb://127.0.0.1:27017/releaseready_test';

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