const mongoose = require('mongoose');

const inspectionRecordSchema = new mongoose.Schema({
  batchId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Batch',
    required: true,
  },
  inspectionItemId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InspectionItem',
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
  inspectionType: {
    type: String,
    enum: ['initial', 'reinspection'],
    default: 'initial',
  },
  reinspectionRound: {
    type: Number,
    default: 1,
  },
  testValue: {
    type: Number,
    required: true,
  },
  unit: {
    type: String,
    required: true,
  },
  minLimit: {
    type: Number,
  },
  maxLimit: {
    type: Number,
    required: true,
  },
  isPassed: {
    type: Boolean,
    required: true,
  },
  isMarginallyFailed: {
    type: Boolean,
    default: false,
  },
  marginThreshold: {
    type: Number,
    default: 0.1,
  },
  testedBy: {
    type: String,
  },
  testedAt: {
    type: Date,
    required: true,
  },
  remarks: {
    type: String,
  },
}, {
  timestamps: true,
});

inspectionRecordSchema.index({ batchId: 1, inspectionType: 1 });

module.exports = mongoose.model('InspectionRecord', inspectionRecordSchema);
