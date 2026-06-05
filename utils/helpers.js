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
  generateReportNo,
  checkExpiryStatus,
};
