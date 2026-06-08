const moment = require("moment");
const { RetentionSample, Batch } = require("../models");
const { AppError } = require("../middleware/errorHandler");
const { checkExpiryStatus } = require("../utils/helpers");

exports.createRetentionSample = async (req, res, next) => {
  try {
    const {
      batchId,
      sampleQuantity,
      sampleUnit = "份",
      storageLocation,
      shelfPosition,
      storageConditions,
      retentionStartDate,
      observationPeriodDays = 180,
      expiryWarningDays = 30,
      remarks,
    } = req.body;

    if (
      !batchId ||
      !sampleQuantity ||
      !storageLocation ||
      !shelfPosition ||
      !retentionStartDate
    ) {
      return next(new AppError("请填写所有必填字段", 400));
    }

    const batch = await Batch.findById(batchId);
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    if (batch.status !== "qualified" && batch.status !== "released") {
      return next(new AppError("只有检测合格的批次才能留样", 400));
    }

    const existingSample = await RetentionSample.findOne({ batchId });
    if (existingSample) {
      return next(new AppError("该批次已存在留样记录", 400));
    }

    const startDate = moment(retentionStartDate);
    const expiryDate = startDate.clone().add(observationPeriodDays, "days");

    const sample = new RetentionSample({
      batchId,
      batchNo: batch.batchNo,
      productName: batch.productName,
      sampleQuantity,
      sampleUnit,
      storageLocation,
      shelfPosition,
      storageConditions: storageConditions || "常温阴凉干燥处",
      retentionStartDate: startDate.toDate(),
      observationPeriodDays,
      expiryDate: expiryDate.toDate(),
      status: "in_storage",
      expiryWarningDays,
      remarks,
    });

    const expiryInfo = checkExpiryStatus(sample);
    sample.isExpiringSoon = expiryInfo.isExpiringSoon;

    await sample.save();

    res.status(201).json({
      success: true,
      message: "留样登记成功",
      data: {
        sample,
        expiryInfo,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getRetentionSamples = async (req, res, next) => {
  try {
    const {
      status,
      batchNo,
      storageLocation,
      isExpiringSoon,
      page = 1,
      limit = 10,
    } = req.query;

    const query = {};
    if (status) query.status = status;
    if (batchNo) query.batchNo = { $regex: batchNo, $options: "i" };
    if (storageLocation)
      query.storageLocation = { $regex: storageLocation, $options: "i" };
    if (isExpiringSoon !== undefined)
      query.isExpiringSoon = isExpiringSoon === "true";

    const skip = (page - 1) * limit;

    const samples = await RetentionSample.find(query)
      .sort({ expiryDate: 1, createdAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    const samplesWithExpiry = samples.map((sample) => ({
      ...sample.toObject(),
      expiryInfo: checkExpiryStatus(sample),
    }));

    const total = await RetentionSample.countDocuments(query);

    res.json({
      success: true,
      data: samplesWithExpiry,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getRetentionSampleById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const sample = await RetentionSample.findById(id);
    if (!sample) {
      return next(new AppError("留样记录不存在", 404));
    }

    const expiryInfo = checkExpiryStatus(sample);

    res.json({
      success: true,
      data: {
        sample: sample.toObject(),
        expiryInfo,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getRetentionSampleByBatchNo = async (req, res, next) => {
  try {
    const { batchNo } = req.params;

    const sample = await RetentionSample.findOne({ batchNo });
    if (!sample) {
      return next(new AppError("该批次无留样记录", 404));
    }

    const expiryInfo = checkExpiryStatus(sample);

    res.json({
      success: true,
      data: {
        sample: sample.toObject(),
        expiryInfo,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.updateRetentionSample = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      sampleQuantity,
      sampleUnit,
      storageLocation,
      shelfPosition,
      storageConditions,
      observationPeriodDays,
      expiryWarningDays,
      remarks,
    } = req.body;

    const sample = await RetentionSample.findById(id);
    if (!sample) {
      return next(new AppError("留样记录不存在", 404));
    }

    if (sample.status !== "in_storage") {
      return next(new AppError("只有在库状态的留样才能修改", 400));
    }

    if (sampleQuantity !== undefined) sample.sampleQuantity = sampleQuantity;
    if (sampleUnit !== undefined) sample.sampleUnit = sampleUnit;
    if (storageLocation) sample.storageLocation = storageLocation;
    if (shelfPosition) sample.shelfPosition = shelfPosition;
    if (storageConditions !== undefined)
      sample.storageConditions = storageConditions;
    if (observationPeriodDays !== undefined) {
      sample.observationPeriodDays = observationPeriodDays;
      sample.expiryDate = moment(sample.retentionStartDate)
        .add(observationPeriodDays, "days")
        .toDate();
    }
    if (expiryWarningDays !== undefined)
      sample.expiryWarningDays = expiryWarningDays;
    if (remarks !== undefined) sample.remarks = remarks;

    const expiryInfo = checkExpiryStatus(sample);
    sample.isExpiringSoon = expiryInfo.isExpiringSoon;

    await sample.save();

    res.json({
      success: true,
      message: "留样信息更新成功",
      data: {
        sample,
        expiryInfo,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getExpiringSamples = async (req, res, next) => {
  try {
    const { warningDays, page = 1, limit = 20 } = req.query;

    const now = moment();
    const warningPeriod = warningDays ? Number(warningDays) : 30;
    const warningDate = now.clone().add(warningPeriod, "days").toDate();

    const query = {
      status: "in_storage",
      expiryDate: { $lte: warningDate },
    };

    const skip = (page - 1) * limit;

    const samples = await RetentionSample.find(query)
      .sort({ expiryDate: 1 })
      .skip(skip)
      .limit(Number(limit));

    const samplesWithExpiry = samples.map((sample) => ({
      ...sample.toObject(),
      expiryInfo: checkExpiryStatus(sample),
    }));

    const total = await RetentionSample.countDocuments(query);

    const expiredCount = samplesWithExpiry.filter(
      (s) => s.expiryInfo.isExpired,
    ).length;
    const expiringCount = samplesWithExpiry.filter(
      (s) => s.expiryInfo.isExpiringSoon && !s.expiryInfo.isExpired,
    ).length;

    res.json({
      success: true,
      data: samplesWithExpiry,
      summary: {
        total,
        expiredCount,
        expiringCount,
      },
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.markReinspected = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { result, remarks, processedBy = "system" } = req.body;

    if (
      !result ||
      !["normal", "abnormal", "recheck_required"].includes(result)
    ) {
      return next(new AppError("请提供有效的复检结果", 400));
    }

    const sample = await RetentionSample.findById(id);
    if (!sample) {
      return next(new AppError("留样记录不存在", 404));
    }

    const validStatuses = ["in_storage", "pending_reinspection", "overdue"];
    if (!validStatuses.includes(sample.status)) {
      return next(new AppError("当前状态不允许进行复检", 400));
    }

    sample.transitionStatus(
      "reinspected",
      processedBy,
      `快速复检，结果：${result}`,
    );
    sample.lastReinspectionAt = new Date();
    sample.reinspectionResult = result;
    sample.reinspectionCount = (sample.reinspectionCount || 0) + 1;
    sample.isExpiringSoon = false;
    sample.isOverdue = false;
    sample.processingPriority = "normal";
    if (remarks !== undefined) sample.remarks = remarks;

    await sample.save();

    res.json({
      success: true,
      message: "留样复检完成",
      data: sample,
    });
  } catch (error) {
    next(error);
  }
};

exports.destroySample = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { disposalMethod, disposedBy, remarks } = req.body;

    if (!disposalMethod || !disposedBy) {
      return next(new AppError("请提供销毁方式和执行人", 400));
    }

    const sample = await RetentionSample.findById(id);
    if (!sample) {
      return next(new AppError("留样记录不存在", 404));
    }

    if (sample.status === "destroyed") {
      return next(new AppError("该留样已销毁", 400));
    }

    if (sample.status === "used_for_recall") {
      return next(new AppError("该留样已用于召回追溯，不能销毁", 400));
    }

    sample.transitionStatus(
      "destroyed",
      disposedBy,
      `快速销毁，方式：${disposalMethod}`,
    );
    sample.disposalMethod = disposalMethod;
    sample.disposedAt = new Date();
    sample.disposedBy = disposedBy;
    sample.isExpiringSoon = false;
    sample.isOverdue = false;
    sample.processingPriority = "normal";
    if (remarks !== undefined) sample.remarks = remarks;

    await sample.save();

    res.json({
      success: true,
      message: "留样销毁完成",
      data: sample,
    });
  } catch (error) {
    next(error);
  }
};

exports.refreshExpiryStatus = async (req, res, next) => {
  try {
    const samples = await RetentionSample.find({
      status: {
        $in: ["in_storage", "pending_reinspection", "reinspected", "overdue"],
      },
    });

    let updatedCount = 0;
    for (const sample of samples) {
      const expiryInfo = checkExpiryStatus(sample);
      const needsUpdate =
        sample.isExpiringSoon !== expiryInfo.isExpiringSoon ||
        sample.isExpired !== expiryInfo.isExpired ||
        sample.isOverdue !== expiryInfo.isOverdue ||
        sample.processingPriority !== expiryInfo.priority;

      if (needsUpdate) {
        sample.isExpiringSoon = expiryInfo.isExpiringSoon;
        sample.isExpired = expiryInfo.isExpired;
        sample.isOverdue = expiryInfo.isOverdue;
        sample.processingPriority = expiryInfo.priority;

        if (expiryInfo.isOverdue && sample.status !== "overdue") {
          sample.transitionStatus("overdue", "system", "留样已逾期未处理");
        }

        await sample.save();
        updatedCount++;
      }
    }

    res.json({
      success: true,
      message: `已刷新 ${samples.length} 条留样记录的到期状态，更新 ${updatedCount} 条`,
      data: {
        totalChecked: samples.length,
        updatedCount,
      },
    });
  } catch (error) {
    next(error);
  }
};
