const { ReinspectionRequest, Batch, InspectionRecord, InspectionItem } = require('../models');
const { AppError } = require('../middleware/errorHandler');
const { evaluateTestValue } = require('../utils/helpers');

exports.createReinspectionRequest = async (req, res, next) => {
  try {
    const { batchId, inspectionRecordId, reason, requestedBy } = req.body;

    if (!batchId || !inspectionRecordId || !reason || !requestedBy) {
      return next(new AppError('请填写所有必填字段', 400));
    }

    const batch = await Batch.findById(batchId);
    if (!batch) {
      return next(new AppError('批次不存在', 404));
    }

    if (!batch.isMarginallyFailed) {
      return next(new AppError('只有边缘超标的检测项目才能申请复检', 400));
    }

    const originalRecord = await InspectionRecord.findById(inspectionRecordId);
    if (!originalRecord) {
      return next(new AppError('检测记录不存在', 404));
    }

    if (!originalRecord.isMarginallyFailed) {
      return next(new AppError('该检测项目不属于边缘超标，不能申请复检', 400));
    }

    if (originalRecord.inspectionType !== 'initial') {
      return next(new AppError('只能对初检结果申请复检', 400));
    }

    const existingRequest = await ReinspectionRequest.findOne({
      inspectionRecordId,
      status: { $in: ['pending', 'approved'] },
    });
    if (existingRequest) {
      return next(new AppError('该检测项目已有待处理的复检申请', 400));
    }

    const completedRequests = await ReinspectionRequest.find({
      inspectionRecordId,
      status: 'completed',
    });
    if (completedRequests.length >= 1) {
      return next(new AppError('每个检测项目只能复检一次', 400));
    }

    const request = new ReinspectionRequest({
      batchId,
      batchNo: batch.batchNo,
      inspectionRecordId,
      inspectionItemCode: originalRecord.inspectionItemCode,
      inspectionItemName: originalRecord.inspectionItemName,
      initialTestValue: originalRecord.testValue,
      maxLimit: originalRecord.maxLimit,
      marginExceeded: originalRecord.testValue - originalRecord.maxLimit,
      reason,
      requestedBy,
      status: 'pending',
    });

    await request.save();

    batch.reinspectionApplied = true;
    batch.inspectionStatus = 'reinspecting';
    await batch.save();

    res.status(201).json({
      success: true,
      message: '复检申请已提交',
      data: request,
    });
  } catch (error) {
    next(error);
  }
};

exports.getReinspectionRequests = async (req, res, next) => {
  try {
    const { batchId, status, inspectionItemCode, page = 1, limit = 10 } = req.query;

    const query = {};
    if (batchId) query.batchId = batchId;
    if (status) query.status = status;
    if (inspectionItemCode) query.inspectionItemCode = inspectionItemCode;

    const skip = (page - 1) * limit;

    const requests = await ReinspectionRequest.find(query)
      .sort({ requestedAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    const total = await ReinspectionRequest.countDocuments(query);

    res.json({
      success: true,
      data: requests,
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

exports.getReinspectionRequestById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const request = await ReinspectionRequest.findById(id);
    if (!request) {
      return next(new AppError('复检申请不存在', 404));
    }

    const originalRecord = await InspectionRecord.findById(request.inspectionRecordId);
    const reinspectionRecord = request.reinspectionRecordId
      ? await InspectionRecord.findById(request.reinspectionRecordId)
      : null;

    res.json({
      success: true,
      data: {
        request,
        originalRecord,
        reinspectionRecord,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.approveReinspection = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { approvedBy } = req.body;

    if (!approvedBy) {
      return next(new AppError('请提供审批人', 400));
    }

    const request = await ReinspectionRequest.findById(id);
    if (!request) {
      return next(new AppError('复检申请不存在', 404));
    }

    if (request.status !== 'pending') {
      return next(new AppError('只有待审批的申请才能审批', 400));
    }

    request.status = 'approved';
    request.approvedBy = approvedBy;
    request.approvedAt = new Date();

    await request.save();

    res.json({
      success: true,
      message: '复检申请已批准',
      data: request,
    });
  } catch (error) {
    next(error);
  }
};

exports.rejectReinspection = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { approvedBy, rejectionReason } = req.body;

    if (!approvedBy || !rejectionReason) {
      return next(new AppError('请提供审批人和驳回理由', 400));
    }

    const request = await ReinspectionRequest.findById(id);
    if (!request) {
      return next(new AppError('复检申请不存在', 404));
    }

    if (request.status !== 'pending') {
      return next(new AppError('只有待审批的申请才能审批', 400));
    }

    request.status = 'rejected';
    request.approvedBy = approvedBy;
    request.approvedAt = new Date();
    request.rejectionReason = rejectionReason;

    await request.save();

    const batch = await Batch.findById(request.batchId);
    if (batch) {
      const otherPendingRequests = await ReinspectionRequest.countDocuments({
        batchId: request.batchId,
        status: { $in: ['pending', 'approved'] },
      });
      if (otherPendingRequests === 0) {
        batch.inspectionStatus = 'completed';
        await batch.save();
      }
    }

    res.json({
      success: true,
      message: '复检申请已驳回',
      data: request,
    });
  } catch (error) {
    next(error);
  }
};

exports.submitReinspectionResult = async (req, res, next) => {
  try {
    const { requestId } = req.params;
    const { testValue, testedBy, remarks } = req.body;

    if (testValue === undefined || !testedBy) {
      return next(new AppError('请提供检测值和检测人', 400));
    }

    const request = await ReinspectionRequest.findById(requestId);
    if (!request) {
      return next(new AppError('复检申请不存在', 404));
    }

    if (request.status !== 'approved') {
      return next(new AppError('只有已批准的复检申请才能录入结果', 400));
    }

    const originalRecord = await InspectionRecord.findById(request.inspectionRecordId);
    if (!originalRecord) {
      return next(new AppError('原始检测记录不存在', 404));
    }

    const inspectionItem = await InspectionItem.findOne({ code: request.inspectionItemCode });
    if (!inspectionItem) {
      return next(new AppError('检测项目不存在', 404));
    }

    const { isPassed, isMarginallyFailed } = evaluateTestValue(inspectionItem, testValue);

    const reinspectionRecord = new InspectionRecord({
      batchId: request.batchId,
      inspectionItemId: inspectionItem._id,
      inspectionItemCode: request.inspectionItemCode,
      inspectionItemName: request.inspectionItemName,
      inspectionType: 'reinspection',
      reinspectionRound: 2,
      testValue,
      unit: inspectionItem.unit,
      minLimit: inspectionItem.minLimit,
      maxLimit: inspectionItem.maxLimit,
      isPassed,
      isMarginallyFailed,
      testedBy,
      testedAt: new Date(),
      remarks: remarks || '复检结果',
    });

    await reinspectionRecord.save();

    request.status = 'completed';
    request.reinspectionRecordId = reinspectionRecord._id;
    request.completedAt = new Date();
    await request.save();

    const batch = await Batch.findById(request.batchId);
    if (batch) {
      const allRecords = await InspectionRecord.find({ batchId: batch._id });

      const groupedRecords = {};
      allRecords.forEach(record => {
        if (!groupedRecords[record.inspectionItemCode]) {
          groupedRecords[record.inspectionItemCode] = [];
        }
        groupedRecords[record.inspectionItemCode].push(record);
      });

      let allPassed = true;
      let hasMarginallyFailed = false;

      Object.values(groupedRecords).forEach(itemRecords => {
        const finalRecord = itemRecords.find(r => r.inspectionType === 'reinspection') || itemRecords[0];
        if (!finalRecord.isPassed) allPassed = false;
        if (finalRecord.isMarginallyFailed) hasMarginallyFailed = true;
      });

      batch.isMarginallyFailed = hasMarginallyFailed;
      batch.inspectionStatus = 'completed';
      batch.status = allPassed ? 'qualified' : 'unqualified';
      await batch.save();
    }

    res.json({
      success: true,
      message: isPassed ? '复检合格' : '复检不合格',
      data: {
        request,
        reinspectionRecord,
        overallResult: isPassed ? 'qualified' : 'unqualified',
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getBatchReinspections = async (req, res, next) => {
  try {
    const { batchId } = req.params;

    const batch = await Batch.findById(batchId);
    if (!batch) {
      return next(new AppError('批次不存在', 404));
    }

    const requests = await ReinspectionRequest.find({ batchId })
      .sort({ requestedAt: -1 });

    const requestsWithRecords = [];
    for (const request of requests) {
      const originalRecord = await InspectionRecord.findById(request.inspectionRecordId);
      const reinspectionRecord = request.reinspectionRecordId
        ? await InspectionRecord.findById(request.reinspectionRecordId)
        : null;

      requestsWithRecords.push({
        request,
        originalRecord,
        reinspectionRecord,
      });
    }

    res.json({
      success: true,
      data: {
        batch,
        reinspections: requestsWithRecords,
      },
    });
  } catch (error) {
    next(error);
  }
};
