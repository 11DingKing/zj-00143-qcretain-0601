const moment = require("moment");

function evaluateTestValue(item, value, marginThreshold = 0.1) {
  let isPassed = true;
  let isMarginallyFailed = false;

  if (item.minLimit !== null && value < item.minLimit) {
    isPassed = false;
    const diff = item.minLimit - value;
    if (diff / item.minLimit <= marginThreshold) {
      isMarginallyFailed = true;
    }
  }

  if (value > item.maxLimit) {
    isPassed = false;
    const diff = value - item.maxLimit;
    if (item.maxLimit > 0 && diff / item.maxLimit <= marginThreshold) {
      isMarginallyFailed = true;
    } else if (item.maxLimit === 0 && value > 0) {
      isMarginallyFailed = false;
    }
  }

  return { isPassed, isMarginallyFailed };
}

function getLatestEffectiveRecord(records) {
  if (!records || records.length === 0) {
    return null;
  }

  const sortedRecords = [...records].sort((a, b) => {
    if (a.inspectionType !== b.inspectionType) {
      return a.inspectionType === "reinspection" ? -1 : 1;
    }
    if (a.reinspectionRound !== b.reinspectionRound) {
      return b.reinspectionRound - a.reinspectionRound;
    }
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  return sortedRecords[0];
}

function evaluateBatchOverallResult(inspectionRecords) {
  const groupedRecords = {};
  inspectionRecords.forEach((record) => {
    if (!groupedRecords[record.inspectionItemCode]) {
      groupedRecords[record.inspectionItemCode] = [];
    }
    groupedRecords[record.inspectionItemCode].push(record);
  });

  let allPassed = true;
  let hasMarginallyFailed = false;
  const failedItems = [];

  Object.values(groupedRecords).forEach((itemRecords) => {
    const finalRecord = getLatestEffectiveRecord(itemRecords);
    if (!finalRecord) return;

    if (!finalRecord.isPassed) {
      allPassed = false;
      failedItems.push({
        code: finalRecord.inspectionItemCode,
        name: finalRecord.inspectionItemName,
        testValue: finalRecord.testValue,
        maxLimit: finalRecord.maxLimit,
        minLimit: finalRecord.minLimit,
      });
    }
    if (finalRecord.isMarginallyFailed) {
      hasMarginallyFailed = true;
    }
  });

  return {
    allPassed,
    hasMarginallyFailed,
    failedItems,
    overallResult: allPassed ? "qualified" : "unqualified",
  };
}

function generateReportNo(batch) {
  const dateStr = moment(batch.productionDate).format("YYYYMMDD");
  const random = Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, "0");
  return `QC-${dateStr}-${random}`;
}

function generateDestructionNo() {
  const dateStr = moment().format("YYYYMMDD");
  const random = Math.floor(Math.random() * 10000)
    .toString()
    .padStart(4, "0");
  return `DS-${dateStr}-${random}`;
}

function checkExpiryStatus(sample) {
  const now = moment();
  const expiryDate = moment(sample.expiryDate);
  const daysUntilExpiry = expiryDate.diff(now, "days");
  const warningDays = sample.expiryWarningDays || 30;
  const urgencyDays = sample.urgencyDays || 7;

  const isExpired = daysUntilExpiry <= 0;
  const isExpiringSoon = daysUntilExpiry <= warningDays && daysUntilExpiry > 0;
  const isUrgent = daysUntilExpiry <= urgencyDays && daysUntilExpiry > 0;
  const isOverdue =
    isExpired &&
    sample.status !== "destroyed" &&
    sample.status !== "used_for_recall";

  let priority = "normal";
  if (isOverdue) {
    priority = "overdue";
  } else if (isUrgent) {
    priority = "urgent";
  } else if (isExpiringSoon) {
    priority = "normal";
  }

  let statusLabel = "正常";
  let statusColor = "green";
  if (isOverdue) {
    statusLabel = "已逾期";
    statusColor = "red";
  } else if (isUrgent) {
    statusLabel = "即将到期";
    statusColor = "orange";
  } else if (isExpiringSoon) {
    statusLabel = "临期提醒";
    statusColor = "yellow";
  }

  return {
    isExpiringSoon,
    isExpired,
    isUrgent,
    isOverdue,
    daysUntilExpiry,
    priority,
    statusLabel,
    statusColor,
    warningDays,
    urgencyDays,
  };
}

function determineReminderType(sample, expiryInfo) {
  if (expiryInfo.isOverdue) {
    return "destruction";
  }

  const daysUntil = expiryInfo.daysUntilExpiry;
  const warningDays = sample.expiryWarningDays || 30;
  const urgencyDays = sample.urgencyDays || 7;

  if (daysUntil <= urgencyDays) {
    return "destruction";
  }

  if (daysUntil <= warningDays && daysUntil > urgencyDays) {
    return "reinspection";
  }

  return null;
}

function calculateProcessingTimeliness(sample, processingDate) {
  const expiryDate = moment(sample.expiryDate);
  const processDate = moment(processingDate);
  const daysDiff = processDate.diff(expiryDate, "days");

  return {
    processedOnTime: daysDiff <= 0,
    processingDurationDays: Math.abs(daysDiff),
    daysOverdue: daysDiff > 0 ? daysDiff : 0,
  };
}

module.exports = {
  evaluateTestValue,
  getLatestEffectiveRecord,
  evaluateBatchOverallResult,
  generateReportNo,
  generateDestructionNo,
  checkExpiryStatus,
  determineReminderType,
  calculateProcessingTimeliness,
};
