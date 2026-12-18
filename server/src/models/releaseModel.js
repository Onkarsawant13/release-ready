const mongoose = require('mongoose');

const checkSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    owner: { type: String },
    required: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['PENDING', 'PASSED', 'FAILED'],
      default: 'PENDING',
    },
  },
  { _id: true, id: false },
);

const releaseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    targetDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ['DRAFT', 'READY'],
      default: 'DRAFT',
    },
    checks: [checkSchema],
  },
  { timestamps: false },
);

// Virtual `id` so the API can return a string id instead of `_id`
releaseSchema.virtual('id').get(function () {
  return this._id.toString();
});

// Ensure virtuals are included when converting to JSON
releaseSchema.set('toJSON', { virtuals: true });
releaseSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Release', releaseSchema);