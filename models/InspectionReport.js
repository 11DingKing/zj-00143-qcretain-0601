const mongoose = require("mongoose");

const inspectionReportSchema = new mongoose.Schema(
  {
    reportNo: {
      type: String,
      required: true,
      unique: true,
    },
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
    inspectionItems: [
      {
        inspectionItemCode: String,
        inspectionItemName: String,
        category: String,
        testValue: Number,
        unit: String,
        minLimit: Number,
        maxLimit: Number,
        isPassed: Boolean,
        isReinspected: Boolean,
      },
    ],
    overallResult: {
      type: String,
      enum: ["qualified", "unqualified"],
      required: true,
    },
    inspectionDate: {
      type: Date,
      required: true,
    },
    inspector: {
      type: String,
    },
    reviewer: {
      type: String,
    },
    issuedAt: {
      type: Date,
      required: true,
    },
    isUsedForRecall: {
      type: Boolean,
      default: false,
    },
    recallReference: {
      type: String,
    },
    remarks: {
      type: String,
    },
  },
  {
    timestamps: true,
  },
);

inspectionReportSchema.index({ batchNo: 1 });

module.exports = mongoose.model("InspectionReport", inspectionReportSchema);
