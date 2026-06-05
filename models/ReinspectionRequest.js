const mongoose = require('mongoose');

const reinspectionRequestSchema = new mongoose.Schema({
  batchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Batch',
    required: true,
  },
  batchNo: {
    type: String,
    required: true,
  },
  inspectionRecordId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InspectionRecord',
    required: true,
  },
  inspectionItemCode: {
    type: String,
    required: true,
  },
  inspectionItemName: {
    type: String,
    required: true,
  },
  initialTestValue: {
    type: Number,
    required: true,
  },
  maxLimit: {
    type: Number,
    required: true,
  },
  marginExceeded: {
    type: Number,
    required: true,
  },
  reason: {
    type: String,
    required: true,
  },
  requestedBy: {
    type: String,
    required: true,
  },
  requestedAt: {
    type: Date,
    required: true,
    default: Date.now,
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'completed'],
    default: 'pending',
  },
  approvedBy: {
    type: String,
  },
  approvedAt: {
    type: Date,
  },
  rejectionReason: {
    type: String,
  },
  reinspectionRecordId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InspectionRecord',
  },
  completedAt: {
    type: Date,
  },
}, {
  timestamps: true,
});

reinspectionRequestSchema.index({ batchId: 1 });
reinspectionRequestSchema.index({ status: 1 });

module.exports = mongoose.model('ReinspectionRequest', reinspectionRequestSchema);
