const express = require('express');
const Release = require('../models/releaseModel.js');

const router = express.Router();
const CHECK_STATUSES = ['PENDING', 'PASSED', 'FAILED'];

function isObjectId(value) {
  return /^[0-9a-fA-F]{24}$/.test(value);
}

function serializeCheck(check) {
  return {
    id: check._id.toString(),
    title: check.title,
    owner: check.owner,
    required: check.required,
    status: check.status,
  };
}

// --- GET /api/releases ---
router.get('/', async (req, res) => {
  const releases = await Release.find().sort({ _id: 1 });
  res.json(releases);
});

// --- POST /api/releases ---
router.post('/', async (req, res) => {
  const { name, targetDate } = req.body;

  // Validate name
  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return res.status(400).json({ error: 'name is required and must be a non-empty string' });
  }

  // Validate targetDate
  const parsedDate = new Date(targetDate);
  if (!targetDate || isNaN(parsedDate)) {
    return res.status(400).json({ error: 'targetDate is required and must be a valid date' });
  }

  // Uniqueness enforced by the database unique index on `name`
  const existing = await Release.findOne({ name });
  if (existing) {
    return res.status(409).json({ error: `A release with name "${name}" already exists` });
  }

  const release = new Release({
    name,
    targetDate: parsedDate,
    status: 'DRAFT',
    checks: [],
  });

  await release.save();
  res.status(201).json({
    id: release.id,
    name: release.name,
    targetDate: release.targetDate,
    status: release.status,
    checks: release.checks,
  });
});

// --- POST /api/releases/:releaseId/ready ---
router.post('/:releaseId/ready', async (req, res) => {
  const { releaseId } = req.params;

  if (!isObjectId(releaseId)) {
    return res.status(400).json({ error: 'releaseId must be a valid ObjectId' });
  }

  const release = await Release.findOneAndUpdate(
    {
      _id: releaseId,
      status: 'DRAFT',
      $and: [
        { checks: { $elemMatch: { required: true } } },
        {
          checks: {
            $not: { $elemMatch: { required: true, status: { $ne: 'PASSED' } } },
          },
        },
      ],
    },
    { $set: { status: 'READY' } },
    { new: true, runValidators: true },
  );

  if (release) {
    return res.json(release);
  }

  const existingRelease = await Release.findById(releaseId);
  if (!existingRelease) {
    return res.status(404).json({ error: `Release not found for id "${releaseId}"` });
  }
  if (existingRelease.status !== 'DRAFT') {
    return res.status(409).json({ error: 'Only DRAFT releases can be marked READY' });
  }
  if (!existingRelease.checks.some((check) => check.required)) {
    return res.status(409).json({ error: 'At least one required check is needed to mark a release READY' });
  }

  return res.status(409).json({
    error: 'All required checks must be PASSED to mark a release READY',
  });
});

// --- GET /api/releases/:releaseId ---
router.get('/:releaseId', async (req, res) => {
  const { releaseId } = req.params;

  // Must be a valid ObjectId format
  if (!isObjectId(releaseId)) {
    return res.status(400).json({ error: 'releaseId must be a valid ObjectId' });
  }

  const release = await Release.findById(releaseId);
  if (!release) {
    return res.status(404).json({ error: `Release not found for id "${releaseId}"` });
  }

  res.json({
    id: release.id,
    name: release.name,
    targetDate: release.targetDate,
    status: release.status,
    checks: release.checks,
  });
});

// --- POST /api/releases/:releaseId/checks ---
router.post('/:releaseId/checks', async (req, res) => {
  const { releaseId } = req.params;
  const body = req.body;

  if (!isObjectId(releaseId)) {
    return res.status(400).json({ error: 'releaseId must be a valid ObjectId' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'check details are required' });
  }
  if (typeof body.title !== 'string' || body.title.trim().length === 0) {
    return res.status(400).json({ error: 'title is required and must be a non-empty string' });
  }
  if (body.owner !== undefined && typeof body.owner !== 'string') {
    return res.status(400).json({ error: 'owner must be a string' });
  }
  if (body.required !== undefined && typeof body.required !== 'boolean') {
    return res.status(400).json({ error: 'required must be a boolean' });
  }
  if (body.status !== undefined) {
    return res.status(400).json({ error: 'status cannot be set when creating a check' });
  }

  const release = await Release.findById(releaseId);
  if (!release) {
    return res.status(404).json({ error: `Release not found for id "${releaseId}"` });
  }
  if (release.status === 'READY') {
    return res.status(409).json({ error: 'Checks cannot be edited on a READY release' });
  }

  const check = release.checks.create({
    title: body.title.trim(),
    owner: body.owner,
    required: body.required,
  });
  release.checks.push(check);
  await release.save();

  res.status(201).json(serializeCheck(check));
});

// --- PATCH /api/releases/:releaseId/checks/:checkId ---
router.patch('/:releaseId/checks/:checkId', async (req, res) => {
  const { releaseId, checkId } = req.params;

  if (!isObjectId(releaseId)) {
    return res.status(400).json({ error: 'releaseId must be a valid ObjectId' });
  }
  if (!isObjectId(checkId)) {
    return res.status(400).json({ error: 'checkId must be a valid ObjectId' });
  }
  if (
    !req.body ||
    typeof req.body !== 'object' ||
    Array.isArray(req.body) ||
    !CHECK_STATUSES.includes(req.body.status)
  ) {
    return res.status(400).json({ error: 'status must be PENDING, PASSED, or FAILED' });
  }

  const release = await Release.findById(releaseId);
  if (!release) {
    return res.status(404).json({ error: `Release not found for id "${releaseId}"` });
  }
  if (release.status === 'READY') {
    return res.status(409).json({ error: 'Checks cannot be edited on a READY release' });
  }

  const check = release.checks.id(checkId);
  if (!check) {
    return res.status(404).json({ error: `Check not found for id "${checkId}"` });
  }

  check.status = req.body.status;
  await release.save();

  res.json(serializeCheck(check));
});

module.exports = router;