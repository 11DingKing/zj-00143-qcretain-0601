const mongoose = require('mongoose');

const retentionReminderSchema = new mongoose.Schema({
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
  reminderType: {
    type: String,
    enum: ['reinspection', 'destruction'],
    required: true,
  },
  priority: {
    type: String,
    enum: ['normal', 'urgent', 'overdue'],
    default: 'normal',
  },
  expiryDate: {
    type: Date,
    required: true,
  },
  daysUntilExpiry: {
    type: Number,
    required: true,
  },
  reminderDate: {
    type: Date,
    required: true,
  },
  assignedTo: {
    type: String,
    default: '质量管理员',
  },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'cancelled'],
    default: 'pending',
  },
  processedAt: {
    type: Date,
  },
  processedBy: {
    type: String,
  },
  processingResult: {
    type: String,
    enum: ['reinspected', 'destroyed', 'extended', 'cancelled'],
  },
  processingRemark: {
    type: String,
  },
  isUrgent: {
    type: Boolean,
    default: false,
  },
  isOverdue: {
    type: Boolean,
    default: false,
  },
  relatedReinspectionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'RetentionReinspection',
  },
  relatedDestructionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'DestructionRecord',
  },
  remarks: {
    type: String,
  },
}, {
  timestamps: true,
});

retentionReminderSchema.index({ retentionSampleId: 1 });
retentionReminderSchema.index({ status: 1 });
retentionReminderSchema.index({ reminderType: 1 });
retentionReminderSchema.index({ priority: 1 });
retentionReminderSchema.index({ expiryDate: 1 });
retentionReminderSchema.index({ isOverdue: 1 });

module.exports = mongoose.model('RetentionReminder', retentionReminderSchema);
