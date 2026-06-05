const mongoose = require('mongoose');

const batchSchema = new mongoose.Schema({
  batchNo: {
    type: String,
    required: true,
    unique: true,
  },
  productName: {
    type: String,
    required: true,
  },
  registrationNo: {
    type: String,
    required: true,
  },
  productionDate: {
    type: Date,
    required: true,
  },
  batchSize: {
    type: Number,
    required: true,
  },
  productionLine: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    required: true,
    enum: ['pending_inspection', 'inspecting', 'qualified', 'unqualified', 'released', 'recalled'],
    default: 'pending_inspection',
  },
  inspectionStatus: {
    type: String,
    enum: ['not_started', 'in_progress', 'completed', 'reinspecting'],
    default: 'not_started',
  },
  isMarginallyFailed: {
    type: Boolean,
    default: false,
  },
  reinspectionApplied: {
    type: Boolean,
    default: false,
  },
  releasedAt: {
    type: Date,
  },
  recalledAt: {
    type: Date,
  },
  recallReason: {
    type: String,
  },
  remarks: {
    type: String,
  },
}, {
  timestamps: true,
});

batchSchema.index({ registrationNo: 1 });
batchSchema.index({ status: 1 });

module.exports = mongoose.model('Batch', batchSchema);
