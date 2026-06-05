const moment = require('moment');
const { Batch, InspectionRecord, RetentionSample, InspectionReport, ReinspectionRequest } = require('../models');
const { AppError } = require('../middleware/errorHandler');
const { checkExpiryStatus } = require('../utils/helpers');

exports.getOverallStatistics = async (req, res, next) => {
  try {
    const { startDate, endDate, productName } = req.query;

    const batchQuery = {};
    if (startDate) batchQuery.productionDate = { $gte: moment(startDate).toDate() };
    if (endDate) {
      batchQuery.productionDate = batchQuery.productionDate || {};
      batchQuery.productionDate.$lte = moment(endDate).endOf('day').toDate();
    }
    if (productName) batchQuery.productName = { $regex: productName, $options: 'i' };

    const totalBatches = await Batch.countDocuments(batchQuery);
    const qualifiedBatches = await Batch.countDocuments({ ...batchQuery, status: { $in: ['qualified', 'released'] } });
    const unqualifiedBatches = await Batch.countDocuments({ ...batchQuery, status: 'unqualified' });
    const releasedBatches = await Batch.countDocuments({ ...batchQuery, status: 'released' });
    const recalledBatches = await Batch.countDocuments({ ...batchQuery, status: 'recalled' });
    const pendingBatches = await Batch.countDocuments({ ...batchQuery, status: 'pending_inspection' });
    const inspectingBatches = await Batch.countDocuments({ ...batchQuery, inspectionStatus: { $in: ['in_progress', 'reinspecting'] } });

    const passRate = totalBatches > 0 ? ((qualifiedBatches / totalBatches) * 100).toFixed(2) : 0;

    const allBatches = await Batch.find(batchQuery);
    let totalQuantity = 0;
    let qualifiedQuantity = 0;
    allBatches.forEach(batch => {
      totalQuantity += batch.batchSize;
      if (batch.status === 'qualified' || batch.status === 'released') {
        qualifiedQuantity += batch.batchSize;
      }
    });

    const quantityPassRate = totalQuantity > 0 ? ((qualifiedQuantity / totalQuantity) * 100).toFixed(2) : 0;

    const samplesInStorage = await RetentionSample.countDocuments({ status: 'in_storage' });
    const samplesExpiringSoon = await RetentionSample.countDocuments({ status: 'in_storage', isExpiringSoon: true });
    const samplesDestroyed = await RetentionSample.countDocuments({ status: 'destroyed' });

    const reportsIssued = await InspectionReport.countDocuments();
    const reinspections = await ReinspectionRequest.countDocuments();
    const reinspectionsPassed = await ReinspectionRequest.countDocuments({ status: 'completed' });

    res.json({
      success: true,
      data: {
        overview: {
          totalBatches,
          qualifiedBatches,
          unqualifiedBatches,
          releasedBatches,
          recalledBatches,
          pendingBatches,
          inspectingBatches,
          passRate: Number(passRate),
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
    if (startDate) batchQuery.productionDate = { $gte: moment(startDate).toDate() };
    if (endDate) {
      batchQuery.productionDate = batchQuery.productionDate || {};
      batchQuery.productionDate.$lte = moment(endDate).endOf('day').toDate();
    }

    const batches = await Batch.find(batchQuery);

    const productStats = {};
    batches.forEach(batch => {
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
      if (batch.status === 'qualified' || batch.status === 'released') {
        productStats[key].qualified++;
        productStats[key].qualifiedQuantity += batch.batchSize;
      } else if (batch.status === 'unqualified') {
        productStats[key].unqualified++;
      }
    });

    const result = Object.values(productStats).map(stat => ({
      ...stat,
      passRate: stat.total > 0 ? Number(((stat.qualified / stat.total) * 100).toFixed(2)) : 0,
      quantityPassRate: stat.totalQuantity > 0 ? Number(((stat.qualifiedQuantity / stat.totalQuantity) * 100).toFixed(2)) : 0,
    })).sort((a, b) => b.passRate - a.passRate);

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
      inspectionType: { $in: ['initial', 'reinspection'] },
    };

    if (startDate || endDate) {
      const batchQuery = {};
      if (startDate) batchQuery.productionDate = { $gte: moment(startDate).toDate() };
      if (endDate) {
        batchQuery.productionDate = batchQuery.productionDate || {};
        batchQuery.productionDate.$lte = moment(endDate).endOf('day').toDate();
      }
      const batches = await Batch.find(batchQuery, '_id');
      const batchIds = batches.map(b => b._id);
      recordQuery.batchId = { $in: batchIds };
    }

    if (category) {
      const categoryMap = {
        heavy_metal: ['PB', 'AS', 'HG'],
        microbe: ['TOTAL_COUNT'],
        ph: ['PH'],
        colorant: ['COLORANT_SCREEN'],
      };
      if (categoryMap[category]) {
        recordQuery.inspectionItemCode = { $in: categoryMap[category] };
      }
    }

    const failedRecords = await InspectionRecord.find(recordQuery);

    const groupedRecords = {};
    failedRecords.forEach(record => {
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

    const totalFailedBatches = new Set(failedRecords.map(r => r.batchId.toString())).size;

    const result = Object.values(groupedRecords).map(item => {
      const avgExceed = item.values.reduce((sum, val) => sum + (val - item.maxLimit), 0) / item.values.length;
      const maxExceed = Math.max(...item.values.map(val => val - item.maxLimit));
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
        percentage: totalFailedBatches > 0 ? Number(((item.batches.size / totalFailedBatches) * 100).toFixed(2)) : 0,
      };
    }).sort((a, b) => b.affectedBatches - a.affectedBatches);

    const categoryDistribution = {};
    result.forEach(item => {
      let category;
      if (['PB', 'AS', 'HG'].includes(item.inspectionItemCode)) category = '重金属';
      else if (item.inspectionItemCode === 'TOTAL_COUNT') category = '微生物';
      else if (item.inspectionItemCode === 'PH') category = 'pH值';
      else category = '着色剂';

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
        byCategory: Object.values(categoryDistribution).sort((a, b) => b.batches - a.batches),
        summary: {
          totalFailedRecords: failedRecords.length,
          totalFailedBatches,
          totalMarginallyFailed: result.reduce((sum, item) => sum + item.marginallyFailedCount, 0),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getExpiringSamplesList = async (req, res, next) => {
  try {
    const { warningDays = 30, status = 'in_storage' } = req.query;

    const now = moment();
    const warningDate = now.clone().add(Number(warningDays), 'days').toDate();

    const query = {
      status,
      expiryDate: { $lte: warningDate },
    };

    const samples = await RetentionSample.find(query)
      .sort({ expiryDate: 1 });

    const result = samples.map(sample => {
      const expiryInfo = checkExpiryStatus(sample);
      return {
        ...sample.toObject(),
        expiryInfo,
      };
    });

    const expired = result.filter(s => s.expiryInfo.isExpired);
    const expiring = result.filter(s => s.expiryInfo.isExpiringSoon && !s.expiryInfo.isExpired);

    const byLocation = {};
    result.forEach(s => {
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

    const query = { status: 'recalled' };
    if (startDate) query.recalledAt = { $gte: moment(startDate).toDate() };
    if (endDate) {
      query.recalledAt = query.recalledAt || {};
      query.recalledAt.$lte = moment(endDate).endOf('day').toDate();
    }
    if (productName) query.productName = { $regex: productName, $options: 'i' };

    const recalledBatches = await Batch.find(query)
      .sort({ recalledAt: -1 });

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

    const totalQuantity = recalledBatches.reduce((sum, b) => sum + b.batchSize, 0);

    const reasonStats = {};
    recalledBatches.forEach(batch => {
      const reason = batch.recallReason || '未填写原因';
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
          byReason: Object.entries(reasonStats).map(([reason, stats]) => ({
            reason,
            count: stats.count,
            quantity: stats.quantity,
          })).sort((a, b) => b.count - a.count),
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
      const monthStart = moment().subtract(i, 'months').startOf('month');
      const monthEnd = monthStart.clone().endOf('month');
      const monthLabel = monthStart.format('YYYY-MM');

      const batches = await Batch.find({
        productionDate: {
          $gte: monthStart.toDate(),
          $lte: monthEnd.toDate(),
        },
      });

      const total = batches.length;
      const qualified = batches.filter(b => b.status === 'qualified' || b.status === 'released').length;
      const unqualified = batches.filter(b => b.status === 'unqualified').length;
      const passRate = total > 0 ? Number(((qualified / total) * 100).toFixed(2)) : 0;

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
      query.productionDate.$lte = moment(endDate).endOf('day').toDate();
    }

    const batches = await Batch.find(query);

    const lineStats = {};
    batches.forEach(batch => {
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
      if (batch.status === 'qualified' || batch.status === 'released') {
        lineStats[line].qualified++;
        lineStats[line].qualifiedQuantity += batch.batchSize;
      } else if (batch.status === 'unqualified') {
        lineStats[line].unqualified++;
      }
    });

    const result = Object.values(lineStats).map(stat => ({
      ...stat,
      passRate: stat.total > 0 ? Number(((stat.qualified / stat.total) * 100).toFixed(2)) : 0,
      quantityPassRate: stat.totalQuantity > 0 ? Number(((stat.qualifiedQuantity / stat.totalQuantity) * 100).toFixed(2)) : 0,
    })).sort((a, b) => b.passRate - a.passRate);

    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};
