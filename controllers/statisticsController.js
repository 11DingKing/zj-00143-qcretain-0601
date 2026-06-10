const moment = require("moment");
const {
  Batch,
  InspectionRecord,
  RetentionSample,
  InspectionReport,
  ReinspectionRequest,
  RetentionReminder,
  RetentionReinspection,
  DestructionRecord,
} = require("../models");
const { AppError } = require("../middleware/errorHandler");
const {
  checkExpiryStatus,
  calculateProcessingTimeliness,
} = require("../utils/helpers");

const EFFECTIVE_STATUSES = ["qualified", "unqualified", "released"];

function buildEffectiveBatchQuery(baseQuery = {}) {
  return {
    ...baseQuery,
    status: { $in: EFFECTIVE_STATUSES },
  };
}

exports.getOverallStatistics = async (req, res, next) => {
  try {
    const { startDate, endDate, productName } = req.query;

    const batchQuery = {};
    if (startDate)
      batchQuery.productionDate = { $gte: moment(startDate).toDate() };
    if (endDate) {
      batchQuery.productionDate = batchQuery.productionDate || {};
      batchQuery.productionDate.$lte = moment(endDate).endOf("day").toDate();
    }
    if (productName)
      batchQuery.productName = { $regex: productName, $options: "i" };

    const effectiveQuery = buildEffectiveBatchQuery(batchQuery);

    const totalBatches = await Batch.countDocuments(batchQuery);
    const effectiveBatches = await Batch.countDocuments(effectiveQuery);
    const qualifiedBatches = await Batch.countDocuments({
      ...batchQuery,
      status: { $in: ["qualified", "released"] },
    });
    const unqualifiedBatches = await Batch.countDocuments({
      ...batchQuery,
      status: "unqualified",
    });
    const releasedBatches = await Batch.countDocuments({
      ...batchQuery,
      status: "released",
    });
    const recalledBatches = await Batch.countDocuments({
      ...batchQuery,
      status: "recalled",
    });
    const pendingBatches = await Batch.countDocuments({
      ...batchQuery,
      status: "pending_inspection",
    });
    const inspectingBatches = await Batch.countDocuments({
      ...batchQuery,
      inspectionStatus: { $in: ["in_progress", "reinspecting"] },
    });

    const passRate =
      effectiveBatches > 0
        ? ((qualifiedBatches / effectiveBatches) * 100).toFixed(2)
        : 0;

    const effectiveBatchesList = await Batch.find(effectiveQuery);
    let totalQuantity = 0;
    let qualifiedQuantity = 0;
    effectiveBatchesList.forEach((batch) => {
      totalQuantity += batch.batchSize;
      if (batch.status === "qualified" || batch.status === "released") {
        qualifiedQuantity += batch.batchSize;
      }
    });

    const quantityPassRate =
      totalQuantity > 0
        ? ((qualifiedQuantity / totalQuantity) * 100).toFixed(2)
        : 0;

    const samplesInStorage = await RetentionSample.countDocuments({
      status: "in_storage",
    });
    const samplesExpiringSoon = await RetentionSample.countDocuments({
      status: "in_storage",
      isExpiringSoon: true,
    });
    const samplesDestroyed = await RetentionSample.countDocuments({
      status: "destroyed",
    });

    const reportsIssued = await InspectionReport.countDocuments();
    const reinspections = await ReinspectionRequest.countDocuments();
    const reinspectionsPassed = await ReinspectionRequest.countDocuments({
      status: "completed",
    });

    res.json({
      success: true,
      data: {
        overview: {
          totalBatches,
          effectiveBatches,
          qualifiedBatches,
          unqualifiedBatches,
          releasedBatches,
          recalledBatches,
          pendingBatches,
          inspectingBatches,
          passRate: Number(passRate),
          excludedBatches: totalBatches - effectiveBatches,
        },
        quantity: {
          totalQuantity,
          qualifiedQuantity,
          quantityPassRate: Number(quantityPassRate),
        },
        retention: {
          samplesInStorage,
          samplesExpiringSoon,
          samplesDestroyed,
        },
        reports: {
          reportsIssued,
        },
        reinspections: {
          total: reinspections,
          completed: reinspectionsPassed,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getPassRateByProduct = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const batchQuery = {};
    if (startDate)
      batchQuery.productionDate = { $gte: moment(startDate).toDate() };
    if (endDate) {
      batchQuery.productionDate = batchQuery.productionDate || {};
      batchQuery.productionDate.$lte = moment(endDate).endOf("day").toDate();
    }

    const effectiveQuery = buildEffectiveBatchQuery(batchQuery);
    const batches = await Batch.find(effectiveQuery);

    const productStats = {};
    batches.forEach((batch) => {
      const key = `${batch.productName}||${batch.registrationNo}`;
      if (!productStats[key]) {
        productStats[key] = {
          productName: batch.productName,
          registrationNo: batch.registrationNo,
          total: 0,
          qualified: 0,
          unqualified: 0,
          totalQuantity: 0,
          qualifiedQuantity: 0,
        };
      }
      productStats[key].total++;
      productStats[key].totalQuantity += batch.batchSize;
      if (batch.status === "qualified" || batch.status === "released") {
        productStats[key].qualified++;
        productStats[key].qualifiedQuantity += batch.batchSize;
      } else if (batch.status === "unqualified") {
        productStats[key].unqualified++;
      }
    });

    const result = Object.values(productStats)
      .map((stat) => ({
        ...stat,
        passRate:
          stat.total > 0
            ? Number(((stat.qualified / stat.total) * 100).toFixed(2))
            : 0,
        quantityPassRate:
          stat.totalQuantity > 0
            ? Number(
                ((stat.qualifiedQuantity / stat.totalQuantity) * 100).toFixed(
                  2,
                ),
              )
            : 0,
      }))
      .sort((a, b) => b.passRate - a.passRate);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

exports.getFailedItemDistribution = async (req, res, next) => {
  try {
    const { startDate, endDate, category } = req.query;

    const recordQuery = {
      isPassed: false,
      inspectionType: { $in: ["initial", "reinspection"] },
    };

    if (startDate || endDate) {
      const batchQuery = {};
      if (startDate)
        batchQuery.productionDate = { $gte: moment(startDate).toDate() };
      if (endDate) {
        batchQuery.productionDate = batchQuery.productionDate || {};
        batchQuery.productionDate.$lte = moment(endDate).endOf("day").toDate();
      }
      const batches = await Batch.find(batchQuery, "_id");
      const batchIds = batches.map((b) => b._id);
      recordQuery.batchId = { $in: batchIds };
    }

    if (category) {
      const categoryMap = {
        heavy_metal: ["PB", "AS", "HG"],
        microbe: ["TOTAL_COUNT"],
        ph: ["PH"],
        colorant: ["COLORANT_SCREEN"],
      };
      if (categoryMap[category]) {
        recordQuery.inspectionItemCode = { $in: categoryMap[category] };
      }
    }

    const failedRecords = await InspectionRecord.find(recordQuery);

    const groupedRecords = {};
    failedRecords.forEach((record) => {
      const code = record.inspectionItemCode;
      if (!groupedRecords[code]) {
        groupedRecords[code] = {
          inspectionItemCode: code,
          inspectionItemName: record.inspectionItemName,
          unit: record.unit,
          maxLimit: record.maxLimit,
          count: 0,
          batches: new Set(),
          values: [],
          marginallyFailedCount: 0,
        };
      }
      groupedRecords[code].count++;
      groupedRecords[code].batches.add(record.batchId.toString());
      groupedRecords[code].values.push(record.testValue);
      if (record.isMarginallyFailed) {
        groupedRecords[code].marginallyFailedCount++;
      }
    });

    const totalFailedBatches = new Set(
      failedRecords.map((r) => r.batchId.toString()),
    ).size;

    const result = Object.values(groupedRecords)
      .map((item) => {
        const avgExceed =
          item.values.reduce((sum, val) => sum + (val - item.maxLimit), 0) /
          item.values.length;
        const maxExceed = Math.max(
          ...item.values.map((val) => val - item.maxLimit),
        );
        return {
          inspectionItemCode: item.inspectionItemCode,
          inspectionItemName: item.inspectionItemName,
          unit: item.unit,
          maxLimit: item.maxLimit,
          failedCount: item.count,
          affectedBatches: item.batches.size,
          marginallyFailedCount: item.marginallyFailedCount,
          averageExceed: Number(avgExceed.toFixed(4)),
          maxExceed: Number(maxExceed.toFixed(4)),
          percentage:
            totalFailedBatches > 0
              ? Number(
                  ((item.batches.size / totalFailedBatches) * 100).toFixed(2),
                )
              : 0,
        };
      })
      .sort((a, b) => b.affectedBatches - a.affectedBatches);

    const categoryDistribution = {};
    result.forEach((item) => {
      let category;
      if (["PB", "AS", "HG"].includes(item.inspectionItemCode))
        category = "重金属";
      else if (item.inspectionItemCode === "TOTAL_COUNT") category = "微生物";
      else if (item.inspectionItemCode === "PH") category = "pH值";
      else category = "着色剂";

      if (!categoryDistribution[category]) {
        categoryDistribution[category] = {
          category,
          count: 0,
          batches: 0,
        };
      }
      categoryDistribution[category].count += item.failedCount;
      categoryDistribution[category].batches += item.affectedBatches;
    });

    res.json({
      success: true,
      data: {
        byItem: result,
        byCategory: Object.values(categoryDistribution).sort(
          (a, b) => b.batches - a.batches,
        ),
        summary: {
          totalFailedRecords: failedRecords.length,
          totalFailedBatches,
          totalMarginallyFailed: result.reduce(
            (sum, item) => sum + item.marginallyFailedCount,
            0,
          ),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getExpiringSamplesList = async (req, res, next) => {
  try {
    const { warningDays = 30, status = "in_storage" } = req.query;

    const now = moment();
    const warningDate = now.clone().add(Number(warningDays), "days").toDate();

    const query = {
      status,
      expiryDate: { $lte: warningDate },
    };

    const samples = await RetentionSample.find(query).sort({ expiryDate: 1 });

    const result = samples.map((sample) => {
      const expiryInfo = checkExpiryStatus(sample);
      return {
        ...sample.toObject(),
        expiryInfo,
      };
    });

    const expired = result.filter((s) => s.expiryInfo.isExpired);
    const expiring = result.filter(
      (s) => s.expiryInfo.isExpiringSoon && !s.expiryInfo.isExpired,
    );

    const byLocation = {};
    result.forEach((s) => {
      if (!byLocation[s.storageLocation]) {
        byLocation[s.storageLocation] = 0;
      }
      byLocation[s.storageLocation]++;
    });

    res.json({
      success: true,
      data: {
        samples: result,
        summary: {
          total: result.length,
          expired: expired.length,
          expiring: expiring.length,
          byLocation,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getRecalledBatches = async (req, res, next) => {
  try {
    const { startDate, endDate, productName } = req.query;

    const query = { status: "recalled" };
    if (startDate) query.recalledAt = { $gte: moment(startDate).toDate() };
    if (endDate) {
      query.recalledAt = query.recalledAt || {};
      query.recalledAt.$lte = moment(endDate).endOf("day").toDate();
    }
    if (productName) query.productName = { $regex: productName, $options: "i" };

    const recalledBatches = await Batch.find(query).sort({ recalledAt: -1 });

    const result = [];
    for (const batch of recalledBatches) {
      const report = await InspectionReport.findOne({ batchId: batch._id });
      const sample = await RetentionSample.findOne({ batchId: batch._id });
      const records = await InspectionRecord.find({ batchId: batch._id });

      result.push({
        batch,
        inspectionReport: report,
        retentionSample: sample,
        inspectionRecords: records,
      });
    }

    const totalQuantity = recalledBatches.reduce(
      (sum, b) => sum + b.batchSize,
      0,
    );

    const reasonStats = {};
    recalledBatches.forEach((batch) => {
      const reason = batch.recallReason || "未填写原因";
      if (!reasonStats[reason]) {
        reasonStats[reason] = { count: 0, quantity: 0 };
      }
      reasonStats[reason].count++;
      reasonStats[reason].quantity += batch.batchSize;
    });

    res.json({
      success: true,
      data: {
        recalledBatches: result,
        summary: {
          totalBatches: recalledBatches.length,
          totalQuantity,
          byReason: Object.entries(reasonStats)
            .map(([reason, stats]) => ({
              reason,
              count: stats.count,
              quantity: stats.quantity,
            }))
            .sort((a, b) => b.count - a.count),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getPassRateTrend = async (req, res, next) => {
  try {
    const { months = 6 } = req.query;

    const monthsNum = Number(months);
    const trendData = [];

    for (let i = monthsNum - 1; i >= 0; i--) {
      const monthStart = moment().subtract(i, "months").startOf("month");
      const monthEnd = monthStart.clone().endOf("month");
      const monthLabel = monthStart.format("YYYY-MM");

      const monthQuery = {
        productionDate: {
          $gte: monthStart.toDate(),
          $lte: monthEnd.toDate(),
        },
      };
      const effectiveQuery = buildEffectiveBatchQuery(monthQuery);
      const batches = await Batch.find(effectiveQuery);

      const total = batches.length;
      const qualified = batches.filter(
        (b) => b.status === "qualified" || b.status === "released",
      ).length;
      const unqualified = batches.filter(
        (b) => b.status === "unqualified",
      ).length;
      const passRate =
        total > 0 ? Number(((qualified / total) * 100).toFixed(2)) : 0;

      trendData.push({
        month: monthLabel,
        total,
        qualified,
        unqualified,
        passRate,
      });
    }

    res.json({
      success: true,
      data: trendData,
    });
  } catch (error) {
    next(error);
  }
};

exports.getProductionLineStats = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const query = {};
    if (startDate) query.productionDate = { $gte: moment(startDate).toDate() };
    if (endDate) {
      query.productionDate = query.productionDate || {};
      query.productionDate.$lte = moment(endDate).endOf("day").toDate();
    }

    const effectiveQuery = buildEffectiveBatchQuery(query);
    const batches = await Batch.find(effectiveQuery);

    const lineStats = {};
    batches.forEach((batch) => {
      const line = batch.productionLine;
      if (!lineStats[line]) {
        lineStats[line] = {
          productionLine: line,
          total: 0,
          qualified: 0,
          unqualified: 0,
          totalQuantity: 0,
          qualifiedQuantity: 0,
        };
      }
      lineStats[line].total++;
      lineStats[line].totalQuantity += batch.batchSize;
      if (batch.status === "qualified" || batch.status === "released") {
        lineStats[line].qualified++;
        lineStats[line].qualifiedQuantity += batch.batchSize;
      } else if (batch.status === "unqualified") {
        lineStats[line].unqualified++;
      }
    });

    const result = Object.values(lineStats)
      .map((stat) => ({
        ...stat,
        passRate:
          stat.total > 0
            ? Number(((stat.qualified / stat.total) * 100).toFixed(2))
            : 0,
        quantityPassRate:
          stat.totalQuantity > 0
            ? Number(
                ((stat.qualifiedQuantity / stat.totalQuantity) * 100).toFixed(
                  2,
                ),
              )
            : 0,
      }))
      .sort((a, b) => b.passRate - a.passRate);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

exports.getRetentionExpiryList = async (req, res, next) => {
  try {
    const {
      status,
      expiryStatus,
      priority,
      isOverdue,
      productName,
      batchNo,
      storageLocation,
      startDate,
      endDate,
      page = 1,
      limit = 20,
    } = req.query;

    const query = {};
    if (status) query.status = status;
    if (priority) query.processingPriority = priority;
    if (isOverdue !== undefined) query.isOverdue = isOverdue === "true";
    if (batchNo) query.batchNo = { $regex: batchNo, $options: "i" };
    if (productName) query.productName = { $regex: productName, $options: "i" };
    if (storageLocation)
      query.storageLocation = { $regex: storageLocation, $options: "i" };
    if (startDate) query.expiryDate = { $gte: moment(startDate).toDate() };
    if (endDate) {
      query.expiryDate = query.expiryDate || {};
      query.expiryDate.$lte = moment(endDate).endOf("day").toDate();
    }

    const skip = (page - 1) * limit;

    const sort = {
      isOverdue: -1,
      processingPriority: 1,
      expiryDate: 1,
    };

    const samples = await RetentionSample.find(query)
      .sort(sort)
      .skip(skip)
      .limit(Number(limit));

    const samplesWithDetail = await Promise.all(
      samples.map(async (sample) => {
        const expiryInfo = checkExpiryStatus(sample);
        const batch = await Batch.findById(sample.batchId);
        const report = await InspectionReport.findOne({
          batchId: sample.batchId,
        });

        const pendingReminders = await RetentionReminder.find({
          retentionSampleId: sample._id,
          status: { $in: ["pending", "processing"] },
        });

        const lastReinspection = await RetentionReinspection.findOne({
          retentionSampleId: sample._id,
        }).sort({ reinspectionDate: -1 });

        const lastDestruction = await DestructionRecord.findOne({
          retentionSampleId: sample._id,
        });

        return {
          ...sample.toObject(),
          expiryInfo,
          batch: batch
            ? {
                batchNo: batch.batchNo,
                productionDate: batch.productionDate,
                productionLine: batch.productionLine,
                status: batch.status,
              }
            : null,
          report: report
            ? {
                reportNo: report.reportNo,
                overallResult: report.overallResult,
                issuedAt: report.issuedAt,
              }
            : null,
          pendingReminders,
          lastReinspection,
          lastDestruction,
        };
      }),
    );

    if (expiryStatus) {
      const filtered = samplesWithDetail.filter((s) => {
        if (expiryStatus === "overdue") return s.expiryInfo.isOverdue;
        if (expiryStatus === "urgent")
          return s.expiryInfo.isUrgent && !s.expiryInfo.isOverdue;
        if (expiryStatus === "expiring")
          return (
            s.expiryInfo.isExpiringSoon &&
            !s.expiryInfo.isUrgent &&
            !s.expiryInfo.isOverdue
          );
        if (expiryStatus === "normal")
          return !s.expiryInfo.isExpiringSoon && !s.expiryInfo.isOverdue;
        return true;
      });

      const totalFiltered = filtered.length;
      const paginatedFiltered = filtered.slice(skip, skip + Number(limit));

      const summary = calculateExpirySummary(samplesWithDetail);

      res.json({
        success: true,
        data: paginatedFiltered,
        summary,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total: totalFiltered,
          totalPages: Math.ceil(totalFiltered / limit),
        },
      });
      return;
    }

    const total = await RetentionSample.countDocuments(query);
    const summary = calculateExpirySummary(samplesWithDetail);

    res.json({
      success: true,
      data: samplesWithDetail,
      summary,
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

function calculateExpirySummary(samples) {
  const total = samples.length;
  const overdue = samples.filter((s) => s.expiryInfo.isOverdue).length;
  const urgent = samples.filter(
    (s) => s.expiryInfo.isUrgent && !s.expiryInfo.isOverdue,
  ).length;
  const expiring = samples.filter(
    (s) =>
      s.expiryInfo.isExpiringSoon &&
      !s.expiryInfo.isUrgent &&
      !s.expiryInfo.isOverdue,
  ).length;
  const normal = samples.filter(
    (s) => !s.expiryInfo.isExpiringSoon && !s.expiryInfo.isOverdue,
  ).length;
  const destroyed = samples.filter((s) => s.status === "destroyed").length;
  const inStorage = samples.filter((s) => s.status === "in_storage").length;
  const pendingReinspection = samples.filter(
    (s) => s.status === "pending_reinspection",
  ).length;
  const pendingDestruction = samples.filter(
    (s) => s.status === "pending_destruction",
  ).length;

  const byPriority = {
    overdue: samples.filter((s) => s.processingPriority === "overdue").length,
    urgent: samples.filter((s) => s.processingPriority === "urgent").length,
    normal: samples.filter((s) => s.processingPriority === "normal").length,
  };

  const byLocation = {};
  samples.forEach((s) => {
    const loc = s.storageLocation || "未知";
    if (!byLocation[loc]) byLocation[loc] = 0;
    byLocation[loc]++;
  });

  const byProduct = {};
  samples.forEach((s) => {
    const prod = s.productName || "未知";
    if (!byProduct[prod])
      byProduct[prod] = { total: 0, overdue: 0, expiring: 0 };
    byProduct[prod].total++;
    if (s.expiryInfo.isOverdue) byProduct[prod].overdue++;
    if (s.expiryInfo.isExpiringSoon && !s.expiryInfo.isOverdue)
      byProduct[prod].expiring++;
  });

  return {
    total,
    byStatus: {
      inStorage,
      pendingReinspection,
      pendingDestruction,
      destroyed,
      overdue,
    },
    byExpiry: {
      overdue,
      urgent,
      expiring,
      normal,
    },
    byPriority,
    byLocation,
    byProduct: Object.entries(byProduct).map(([name, data]) => ({
      productName: name,
      ...data,
    })),
  };
}

exports.getRetentionDisposalRate = async (req, res, next) => {
  try {
    const { startDate, endDate, productName, groupBy = "month" } = req.query;

    const destructionQuery = {};
    if (startDate)
      destructionQuery.destructionDate = { $gte: moment(startDate).toDate() };
    if (endDate) {
      destructionQuery.destructionDate = destructionQuery.destructionDate || {};
      destructionQuery.destructionDate.$lte = moment(endDate)
        .endOf("day")
        .toDate();
    }

    const reminderQuery = {};
    if (startDate)
      reminderQuery.reminderDate = { $gte: moment(startDate).toDate() };
    if (endDate) {
      reminderQuery.reminderDate = reminderQuery.reminderDate || {};
      reminderQuery.reminderDate.$lte = moment(endDate).endOf("day").toDate();
    }

    const destructions = await DestructionRecord.find(destructionQuery).sort({
      destructionDate: 1,
    });
    const reminders = await RetentionReminder.find({
      ...reminderQuery,
      status: "completed",
    }).sort({ reminderDate: 1 });
    const reinspections = await RetentionReinspection.find({}).sort({
      reinspectionDate: 1,
    });

    let filteredDestructions = destructions;
    let filteredReminders = reminders;
    if (productName) {
      filteredDestructions = destructions.filter((d) =>
        d.productName.toLowerCase().includes(productName.toLowerCase()),
      );
      filteredReminders = reminders.filter((r) =>
        r.productName.toLowerCase().includes(productName.toLowerCase()),
      );
    }

    const totalProcessed =
      filteredDestructions.length +
      filteredReminders.filter((r) => r.processingResult === "reinspected")
        .length;
    const onTimeProcessed =
      filteredDestructions.filter((d) => !d.isExpired).length +
      filteredReminders.filter(
        (r) => r.processingResult === "reinspected" && !r.isOverdue,
      ).length;
    const overdueProcessed =
      filteredDestructions.filter((d) => d.isExpired).length +
      filteredReminders.filter(
        (r) => r.processingResult === "reinspected" && r.isOverdue,
      ).length;

    const overallRate =
      totalProcessed > 0
        ? Number(((onTimeProcessed / totalProcessed) * 100).toFixed(2))
        : 100;

    const pendingReminders = await RetentionReminder.find({
      status: { $in: ["pending", "processing"] },
    });

    const byReason = {};
    filteredDestructions.forEach((d) => {
      const reason = d.destructionReason || "unknown";
      if (!byReason[reason])
        byReason[reason] = { count: 0, onTime: 0, overdue: 0 };
      byReason[reason].count++;
      if (d.isExpired) byReason[reason].overdue++;
      else byReason[reason].onTime++;
    });

    const byMethod = {};
    filteredDestructions.forEach((d) => {
      const method = d.destructionMethod || "unknown";
      if (!byMethod[method])
        byMethod[method] = { count: 0, onTime: 0, overdue: 0 };
      byMethod[method].count++;
      if (d.isExpired) byMethod[method].overdue++;
      else byMethod[method].onTime++;
    });

    let trendData = [];
    if (groupBy === "month") {
      const monthsNum = 6;
      for (let i = monthsNum - 1; i >= 0; i--) {
        const monthStart = moment().subtract(i, "months").startOf("month");
        const monthEnd = monthStart.clone().endOf("month");
        const monthLabel = monthStart.format("YYYY-MM");

        const monthDestructions = filteredDestructions.filter((d) =>
          moment(d.destructionDate).isBetween(monthStart, monthEnd, null, "[]"),
        );
        const monthReinspections = filteredReminders.filter(
          (r) =>
            r.processingResult === "reinspected" &&
            moment(r.processedAt).isBetween(monthStart, monthEnd, null, "[]"),
        );

        const monthTotal = monthDestructions.length + monthReinspections.length;
        const monthOnTime =
          monthDestructions.filter((d) => !d.isExpired).length +
          monthReinspections.filter((r) => !r.isOverdue).length;

        trendData.push({
          month: monthLabel,
          total: monthTotal,
          onTime: monthOnTime,
          overdue: monthTotal - monthOnTime,
          rate:
            monthTotal > 0
              ? Number(((monthOnTime / monthTotal) * 100).toFixed(2))
              : 100,
          destructions: monthDestructions.length,
          reinspections: monthReinspections.length,
        });
      }
    } else if (groupBy === "product") {
      const productMap = {};

      filteredDestructions.forEach((d) => {
        const key = d.productName;
        if (!productMap[key])
          productMap[key] = {
            productName: key,
            total: 0,
            onTime: 0,
            overdue: 0,
            destructions: 0,
            reinspections: 0,
          };
        productMap[key].total++;
        productMap[key].destructions++;
        if (d.isExpired) productMap[key].overdue++;
        else productMap[key].onTime++;
      });

      filteredReminders
        .filter((r) => r.processingResult === "reinspected")
        .forEach((r) => {
          const key = r.productName;
          if (!productMap[key])
            productMap[key] = {
              productName: key,
              total: 0,
              onTime: 0,
              overdue: 0,
              destructions: 0,
              reinspections: 0,
            };
          productMap[key].total++;
          productMap[key].reinspections++;
          if (r.isOverdue) productMap[key].overdue++;
          else productMap[key].onTime++;
        });

      trendData = Object.values(productMap)
        .map((item) => ({
          ...item,
          rate:
            item.total > 0
              ? Number(((item.onTime / item.total) * 100).toFixed(2))
              : 100,
        }))
        .sort((a, b) => b.rate - a.rate);
    }

    const avgDaysOverdue =
      filteredDestructions.length > 0
        ? Number(
            (
              filteredDestructions.reduce((sum, d) => sum + d.daysOverdue, 0) /
              filteredDestructions.length
            ).toFixed(1),
          )
        : 0;

    res.json({
      success: true,
      data: {
        overview: {
          totalProcessed,
          onTimeProcessed,
          overdueProcessed,
          pendingReminders: pendingReminders.length,
          pendingOverdue: pendingReminders.filter((r) => r.isOverdue).length,
          pendingUrgent: pendingReminders.filter(
            (r) => r.isUrgent && !r.isOverdue,
          ).length,
          overallRate,
          avgDaysOverdue,
        },
        byReason: Object.entries(byReason).map(([reason, data]) => ({
          reason: getReasonLabel(reason),
          ...data,
          rate:
            data.count > 0
              ? Number(((data.onTime / data.count) * 100).toFixed(2))
              : 100,
        })),
        byMethod: Object.entries(byMethod).map(([method, data]) => ({
          method: getMethodLabel(method),
          ...data,
          rate:
            data.count > 0
              ? Number(((data.onTime / data.count) * 100).toFixed(2))
              : 100,
        })),
        trend: trendData,
        recentDestructions: filteredDestructions.slice(-10).reverse(),
        recentReinspections: reinspections.slice(-10).reverse(),
      },
    });
  } catch (error) {
    next(error);
  }
};

function getReasonLabel(reason) {
  const labels = {
    expired: "到期销毁",
    reinspection_abnormal: "复检不合格",
    manual_destruction: "人工销毁",
    recall_used: "召回使用",
    unknown: "未知原因",
  };
  return labels[reason] || reason;
}

function getMethodLabel(method) {
  const labels = {
    incineration: "焚烧",
    chemical_treatment: "化学处理",
    burial: "填埋",
    other: "其他",
    unknown: "未知方式",
  };
  return labels[method] || method;
}
