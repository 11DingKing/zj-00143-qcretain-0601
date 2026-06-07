const moment = require('moment');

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
      return a.inspectionType === 'reinspection' ? -1 : 1;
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
  inspectionRecords.forEach(record => {
    if (!groupedRecords[record.inspectionItemCode]) {
      groupedRecords[record.inspectionItemCode] = [];
    }
    groupedRecords[record.inspectionItemCode].push(record);
  });

  let allPassed = true;
  let hasMarginallyFailed = false;
  const failedItems = [];

  Object.values(groupedRecords).forEach(itemRecords => {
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
    overallResult: allPassed ? 'qualified' : 'unqualified',
  };
}

function generateReportNo(batch) {
  const dateStr = moment(batch.productionDate).format('YYYYMMDD');
  const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
  return `QC-${dateStr}-${random}`;
}

function checkExpiryStatus(sample) {
  const now = moment();
  const expiryDate = moment(sample.expiryDate);
  const daysUntilExpiry = expiryDate.diff(now, 'days');

  return {
    isExpiringSoon: daysUntilExpiry <= sample.expiryWarningDays && daysUntilExpiry > 0,
    isExpired: daysUntilExpiry <= 0,
    daysUntilExpiry,
  };
}

module.exports = {
  evaluateTestValue,
  getLatestEffectiveRecord,
  evaluateBatchOverallResult,
  generateReportNo,
  checkExpiryStatus,
};
