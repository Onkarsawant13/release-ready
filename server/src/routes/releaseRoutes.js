const express = require('express');
const Release = require('../models/releaseModel.js');

const router = express.Router();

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

// --- GET /api/releases/:releaseId ---
router.get('/:releaseId', async (req, res) => {
  const { releaseId } = req.params;

  // Must be a valid ObjectId format
  if (!/^[0-9a-fA-F]{24}$/.test(releaseId)) {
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

module.exports = router;