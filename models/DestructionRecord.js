const mongoose = require("mongoose");

const destructionRecordSchema = new mongoose.Schema(
  {
    retentionSampleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "RetentionSample",
      required: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Batch",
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
      ref: "RetentionReminder",
    },
    destructionNo: {
      type: String,
      required: true,
      unique: true,
    },
    destructionReason: {
      type: String,
      enum: [
        "expired",
        "reinspection_abnormal",
        "manual_destruction",
        "recall_used",
      ],
      required: true,
    },
    destructionDate: {
      type: Date,
      required: true,
    },
    destructionMethod: {
      type: String,
      required: true,
      enum: ["incineration", "chemical_treatment", "burial", "other"],
    },
    destructionMethodDetail: {
      type: String,
    },
    sampleQuantity: {
      type: Number,
      required: true,
    },
    sampleUnit: {
      type: String,
      default: "份",
    },
    operator: {
      type: String,
      required: true,
    },
    supervisor: {
      type: String,
      required: true,
    },
    witness: {
      type: String,
    },
    disposalLocation: {
      type: String,
    },
    isExpired: {
      type: Boolean,
      default: false,
    },
    daysOverdue: {
      type: Number,
      default: 0,
    },
    processDuration: {
      type: Number,
    },
    hasAttachment: {
      type: Boolean,
      default: false,
    },
    attachmentUrls: [
      {
        type: String,
      },
    ],
    remarks: {
      type: String,
    },
  },
  {
    timestamps: true,
  },
);

destructionRecordSchema.index({ retentionSampleId: 1 });
destructionRecordSchema.index({ batchId: 1 });
destructionRecordSchema.index({ destructionDate: 1 });
destructionRecordSchema.index({ destructionReason: 1 });
destructionRecordSchema.index({ isExpired: 1 });

module.exports = mongoose.model("DestructionRecord", destructionRecordSchema);
