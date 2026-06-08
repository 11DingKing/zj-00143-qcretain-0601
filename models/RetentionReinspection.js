const mongoose = require('mongoose');

const retentionReinspectionSchema = new mongoose.Schema({
  retentionSampleId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionSample',
    required: true,
  },
  batchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Batch',
    required: true,
  },
  batchNo: {
    type: String,
    required: true,
  },
  productName: {
    type: String,
    required: true,
  },
  reminderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionReminder',
  },
  reinspectionDate: {
    type: Date,
    required: true,
  },
  reinspectedBy: {
    type: String,
    required: true,
  },
  items: [{
    itemName: {
      type: String,
      required: true,
    },
    standard: {
      type: String,
    },
    testResult: {
      type: String,
      enum: ['normal', 'abnormal', 'suspicious'],
      required: true,
    },
    remark: {
      type: String,
    },
  }],
  overallResult: {
    type: String,
    enum: ['normal', 'abnormal', 'recheck_required'],
    required: true,
  },
  nextAction: {
    type: String,
    enum: ['continue_storage', 'destroy', 'extended_retention'],
    required: true,
  },
  extendedDays: {
    type: Number,
  },
  newExpiryDate: {
    type: Date,
  },
  conclusion: {
    type: String,
    required: true,
  },
  reviewer: {
    type: String,
  },
  reviewedAt: {
    type: Date,
  },
  attachmentUrl: {
    type: String,
  },
  remarks: {
    type: String,
  },
}, {
  timestamps: true,
});

retentionReinspectionSchema.index({ retentionSampleId: 1 });
retentionReinspectionSchema.index({ batchId: 1 });
retentionReinspectionSchema.index({ overallResult: 1 });
retentionReinspectionSchema.index({ reinspectionDate: 1 });

module.exports = mongoose.model('RetentionReinspection', retentionReinspectionSchema);
