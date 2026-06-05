const mongoose = require('mongoose');

const retentionSampleSchema = new mongoose.Schema({
  batchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Batch',
    required: true,
    unique: true,
  },
  batchNo: {
    type: String,
    required: true,
  },
  productName: {
    type: String,
    required: true,
  },
  sampleQuantity: {
    type: Number,
    required: true,
  },
  sampleUnit: {
    type: String,
    required: true,
    default: '份',
  },
  storageLocation: {
    type: String,
    required: true,
  },
  shelfPosition: {
    type: String,
    required: true,
  },
  storageConditions: {
    type: String,
    default: '常温阴凉干燥处',
  },
  retentionStartDate: {
    type: Date,
    required: true,
  },
  observationPeriodDays: {
    type: Number,
    required: true,
    default: 180,
  },
  expiryDate: {
    type: Date,
    required: true,
  },
  status: {
    type: String,
    enum: ['in_storage', 'reinspected', 'destroyed', 'used_for_recall'],
    default: 'in_storage',
  },
  isExpiringSoon: {
    type: Boolean,
    default: false,
  },
  expiryWarningDays: {
    type: Number,
    default: 30,
  },
  lastReminderSentAt: {
    type: Date,
  },
  disposalMethod: {
    type: String,
  },
  disposedAt: {
    type: Date,
  },
  disposedBy: {
    type: String,
  },
  lastReinspectionAt: {
    type: Date,
  },
  reinspectionResult: {
    type: String,
    enum: ['normal', 'abnormal', 'recheck_required'],
  },
  remarks: {
    type: String,
  },
}, {
  timestamps: true,
});

retentionSampleSchema.index({ expiryDate: 1 });
retentionSampleSchema.index({ status: 1 });

module.exports = mongoose.model('RetentionSample', retentionSampleSchema);
