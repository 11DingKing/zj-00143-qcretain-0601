const mongoose = require("mongoose");

const retentionSampleSchema = new mongoose.Schema(
  {
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Batch",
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
      default: "份",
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
      default: "常温阴凉干燥处",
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
      enum: [
        "in_storage",
        "pending_reinspection",
        "reinspected",
        "pending_destruction",
        "destroyed",
        "used_for_recall",
        "overdue",
      ],
      default: "in_storage",
    },
    isExpiringSoon: {
      type: Boolean,
      default: false,
    },
    isExpired: {
      type: Boolean,
      default: false,
    },
    isOverdue: {
      type: Boolean,
      default: false,
    },
    expiryWarningDays: {
      type: Number,
      default: 30,
    },
    urgencyDays: {
      type: Number,
      default: 7,
    },
    lastReminderSentAt: {
      type: Date,
    },
    currentHandler: {
      type: String,
      default: "质量管理员",
    },
    processingPriority: {
      type: String,
      enum: ["normal", "urgent", "overdue"],
      default: "normal",
    },
    statusHistory: [
      {
        status: {
          type: String,
          required: true,
        },
        changedAt: {
          type: Date,
          required: true,
        },
        changedBy: {
          type: String,
        },
        remark: {
          type: String,
        },
      },
    ],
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
      enum: ["normal", "abnormal", "recheck_required"],
    },
    reinspectionCount: {
      type: Number,
      default: 0,
    },
    reminderCount: {
      type: Number,
      default: 0,
    },
    processedOnTime: {
      type: Boolean,
    },
    processingDurationDays: {
      type: Number,
    },
    remarks: {
      type: String,
    },
  },
  {
    timestamps: true,
  },
);

retentionSampleSchema.index({ expiryDate: 1 });
retentionSampleSchema.index({ status: 1 });
retentionSampleSchema.index({ isExpiringSoon: 1 });
retentionSampleSchema.index({ isOverdue: 1 });
retentionSampleSchema.index({ processingPriority: 1 });

retentionSampleSchema.pre("save", function (next) {
  if (this.statusHistory.length === 0) {
    this.statusHistory.push({
      status: this.status,
      changedAt: new Date(),
      changedBy: "system",
      remark: "留样登记",
    });
  }
  next();
});

retentionSampleSchema.methods.transitionStatus = function (
  newStatus,
  changedBy,
  remark,
) {
  const validTransitions = {
    in_storage: [
      "pending_reinspection",
      "pending_destruction",
      "overdue",
      "used_for_recall",
    ],
    pending_reinspection: [
      "reinspected",
      "pending_destruction",
      "in_storage",
      "overdue",
    ],
    reinspected: [
      "in_storage",
      "pending_destruction",
      "overdue",
      "used_for_recall",
    ],
    pending_destruction: ["destroyed", "in_storage"],
    overdue: [
      "pending_reinspection",
      "pending_destruction",
      "destroyed",
      "reinspected",
    ],
    destroyed: [],
    used_for_recall: [],
  };

  if (!validTransitions[this.status]?.includes(newStatus)) {
    throw new Error(`无法从 ${this.status} 转换到 ${newStatus}`);
  }

  this.status = newStatus;
  this.statusHistory.push({
    status: newStatus,
    changedAt: new Date(),
    changedBy: changedBy || "system",
    remark: remark || "",
  });

  return this;
};

module.exports = mongoose.model("RetentionSample", retentionSampleSchema);
