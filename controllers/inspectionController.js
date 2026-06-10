const moment = require("moment");
const {
  InspectionItem,
  Batch,
  InspectionRecord,
  RetentionSample,
  InspectionReport,
} = require("../models");
const { AppError } = require("../middleware/errorHandler");
const {
  evaluateTestValue,
  generateReportNo,
  getLatestEffectiveRecord,
  evaluateBatchOverallResult,
} = require("../utils/helpers");

exports.getInspectionItems = async (req, res, next) => {
  try {
    const { category, isActive } = req.query;

    const query = {};
    if (category) query.category = category;
    if (isActive !== undefined) query.isActive = isActive === "true";

    const items = await InspectionItem.find(query).sort({
      category: 1,
      code: 1,
    });

    res.json({
      success: true,
      data: items,
    });
  } catch (error) {
    next(error);
  }
};

exports.createInspectionItem = async (req, res, next) => {
  try {
    const { code, name, category, unit, minLimit, maxLimit, description } =
      req.body;

    if (!code || !name || !category || !unit || maxLimit === undefined) {
      return next(new AppError("请填写所有必填字段", 400));
    }

    const existingItem = await InspectionItem.findOne({ code });
    if (existingItem) {
      return next(new AppError("检测项目编码已存在", 400));
    }

    const item = new InspectionItem({
      code,
      name,
      category,
      unit,
      minLimit: minLimit !== undefined ? minLimit : null,
      maxLimit,
      description,
    });

    await item.save();

    res.status(201).json({
      success: true,
      message: "检测项目创建成功",
      data: item,
    });
  } catch (error) {
    next(error);
  }
};

exports.updateInspectionItem = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, category, unit, minLimit, maxLimit, description, isActive } =
      req.body;

    const item = await InspectionItem.findById(id);
    if (!item) {
      return next(new AppError("检测项目不存在", 404));
    }

    if (name) item.name = name;
    if (category) item.category = category;
    if (unit !== undefined) item.unit = unit;
    if (minLimit !== undefined) item.minLimit = minLimit;
    if (maxLimit !== undefined) item.maxLimit = maxLimit;
    if (description !== undefined) item.description = description;
    if (isActive !== undefined) item.isActive = isActive;

    await item.save();

    res.json({
      success: true,
      message: "检测项目更新成功",
      data: item,
    });
  } catch (error) {
    next(error);
  }
};

exports.submitInspection = async (req, res, next) => {
  try {
    const { batchId } = req.params;
    const { testResults, testedBy } = req.body;

    if (
      !testResults ||
      !Array.isArray(testResults) ||
      testResults.length === 0
    ) {
      return next(new AppError("请提交检测结果", 400));
    }

    const batch = await Batch.findById(batchId);
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    if (batch.inspectionStatus === "completed") {
      return next(new AppError("该批次已完成检测，如需修改请走复检流程", 400));
    }

    const activeItems = await InspectionItem.find({ isActive: true });
    const itemMap = {};
    activeItems.forEach((item) => {
      itemMap[item.code] = item;
    });

    const submittedCodes = testResults.map((r) => r.code);
    const missingItems = activeItems.filter(
      (item) => !submittedCodes.includes(item.code),
    );
    if (missingItems.length > 0) {
      return next(
        new AppError(
          `缺少检测项目: ${missingItems.map((i) => i.name).join(", ")}`,
          400,
        ),
      );
    }

    batch.inspectionStatus = "in_progress";
    await batch.save();

    const createdRecords = [];

    for (const result of testResults) {
      const item = itemMap[result.code];
      if (!item) {
        continue;
      }

      const { isPassed, isMarginallyFailed } = evaluateTestValue(
        item,
        result.value,
      );

      const record = new InspectionRecord({
        batchId: batch._id,
        inspectionItemId: item._id,
        inspectionItemCode: item.code,
        inspectionItemName: item.name,
        inspectionType: "initial",
        reinspectionRound: 1,
        testValue: result.value,
        unit: item.unit,
        minLimit: item.minLimit,
        maxLimit: item.maxLimit,
        isPassed,
        isMarginallyFailed,
        testedBy: testedBy || "系统",
        testedAt: new Date(),
        remarks: result.remarks,
      });

      await record.save();
      createdRecords.push(record);
    }

    const overallEvaluation = evaluateBatchOverallResult(createdRecords);

    batch.isMarginallyFailed = overallEvaluation.hasMarginallyFailed;
    batch.inspectionStatus = "completed";
    batch.status = overallEvaluation.overallResult;

    await batch.save();

    const responseData = {
      batch,
      inspectionRecords: createdRecords,
      overallResult: overallEvaluation.overallResult,
      failedItems: overallEvaluation.failedItems,
    };

    const existingSample = await RetentionSample.findOne({
      batchId: batch._id,
    });
    if (!existingSample) {
      const sampleStatus = overallEvaluation.allPassed
        ? "in_storage"
        : "pending_destruction";
      const sampleRemarks = overallEvaluation.allPassed
        ? "检测合格，待完善留样信息"
        : "检测不合格，留样待后续处理";
      const defaultSample = new RetentionSample({
        batchId: batch._id,
        batchNo: batch.batchNo,
        productName: batch.productName,
        sampleQuantity: 20,
        sampleUnit: "份",
        storageLocation: "待分配",
        shelfPosition: "待分配",
        retentionStartDate: new Date(),
        observationPeriodDays: 180,
        expiryDate: moment().add(182, "days").toDate(),
        status: sampleStatus,
        isExpiringSoon: false,
        remarks: sampleRemarks,
      });
      await defaultSample.save();
      responseData.retentionSample = defaultSample;
    }

    res.json({
      success: true,
      message: overallEvaluation.allPassed
        ? "检测完成，批次合格"
        : "检测完成，批次不合格",
      data: responseData,
    });
  } catch (error) {
    next(error);
  }
};

exports.getInspectionRecords = async (req, res, next) => {
  try {
    const {
      batchId,
      inspectionItemCode,
      inspectionType,
      isPassed,
      page = 1,
      limit = 20,
    } = req.query;

    const query = {};
    if (batchId) query.batchId = batchId;
    if (inspectionItemCode) query.inspectionItemCode = inspectionItemCode;
    if (inspectionType) query.inspectionType = inspectionType;
    if (isPassed !== undefined) query.isPassed = isPassed === "true";

    const skip = (page - 1) * limit;

    const records = await InspectionRecord.find(query)
      .populate("batchId", "batchNo productName")
      .sort({ testedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    const total = await InspectionRecord.countDocuments(query);

    res.json({
      success: true,
      data: records,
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

exports.getBatchInspectionRecords = async (req, res, next) => {
  try {
    const { batchId } = req.params;

    const batch = await Batch.findById(batchId);
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    const records = await InspectionRecord.find({ batchId }).sort({
      inspectionItemCode: 1,
      inspectionType: 1,
      reinspectionRound: -1,
      createdAt: -1,
    });

    const groupedRecords = {};
    records.forEach((record) => {
      if (!groupedRecords[record.inspectionItemCode]) {
        groupedRecords[record.inspectionItemCode] = {
          inspectionItemCode: record.inspectionItemCode,
          inspectionItemName: record.inspectionItemName,
          unit: record.unit,
          minLimit: record.minLimit,
          maxLimit: record.maxLimit,
          records: [],
        };
      }
      groupedRecords[record.inspectionItemCode].records.push(record);
    });

    const finalResults = Object.values(groupedRecords).map((group) => {
      const latestRecord = getLatestEffectiveRecord(group.records);
      return {
        ...group,
        finalResult: latestRecord,
        hasReinspection: group.records.some(
          (r) => r.inspectionType === "reinspection",
        ),
      };
    });

    const overallEvaluation = evaluateBatchOverallResult(records);

    res.json({
      success: true,
      data: {
        batch,
        inspectionItems: finalResults,
        overallResult: overallEvaluation.overallResult,
        allPassed: overallEvaluation.allPassed,
        failedItems: overallEvaluation.failedItems,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.generateInspectionReport = async (req, res, next) => {
  try {
    const { batchId } = req.params;
    const { inspector, reviewer } = req.body;

    const batch = await Batch.findById(batchId);
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    if (batch.status !== "released" && batch.status !== "qualified") {
      return next(new AppError("只有合格或已放行的批次才能生成检验报告", 400));
    }

    const existingReport = await InspectionReport.findOne({ batchId });
    if (existingReport) {
      return next(new AppError("该批次已生成检验报告", 400));
    }

    const records = await InspectionRecord.find({ batchId }).sort({
      inspectionType: 1,
      reinspectionRound: -1,
      createdAt: -1,
    });

    const groupedRecords = {};
    records.forEach((record) => {
      if (!groupedRecords[record.inspectionItemCode]) {
        groupedRecords[record.inspectionItemCode] = [];
      }
      groupedRecords[record.inspectionItemCode].push(record);
    });

    const reportItems = Object.values(groupedRecords).map((itemRecords) => {
      const item = getLatestEffectiveRecord(itemRecords);
      return {
        inspectionItemCode: item.inspectionItemCode,
        inspectionItemName: item.inspectionItemName,
        category:
          item.inspectionItemCode === "PH"
            ? "ph"
            : ["PB", "AS", "HG"].includes(item.inspectionItemCode)
              ? "heavy_metal"
              : item.inspectionItemCode === "TOTAL_COUNT"
                ? "microbe"
                : "colorant",
        testValue: item.testValue,
        unit: item.unit,
        minLimit: item.minLimit,
        maxLimit: item.maxLimit,
        isPassed: item.isPassed,
        isReinspected: itemRecords.some(
          (r) => r.inspectionType === "reinspection",
        ),
      };
    });

    const overallEvaluation = evaluateBatchOverallResult(records);

    const report = new InspectionReport({
      reportNo: generateReportNo(batch),
      batchId: batch._id,
      batchNo: batch.batchNo,
      productName: batch.productName,
      registrationNo: batch.registrationNo,
      productionDate: batch.productionDate,
      batchSize: batch.batchSize,
      productionLine: batch.productionLine,
      inspectionItems: reportItems,
      overallResult: overallEvaluation.overallResult,
      inspectionDate: records.length > 0 ? records[0].testedAt : new Date(),
      inspector,
      reviewer,
      issuedAt: new Date(),
      remarks: batch.remarks,
    });

    await report.save();

    res.status(201).json({
      success: true,
      message: "出厂检验报告生成成功",
      data: report,
    });
  } catch (error) {
    next(error);
  }
};

exports.getInspectionReports = async (req, res, next) => {
  try {
    const {
      batchNo,
      reportNo,
      overallResult,
      page = 1,
      limit = 10,
    } = req.query;

    const query = {};
    if (batchNo) query.batchNo = { $regex: batchNo, $options: "i" };
    if (reportNo) query.reportNo = { $regex: reportNo, $options: "i" };
    if (overallResult) query.overallResult = overallResult;

    const skip = (page - 1) * limit;

    const reports = await InspectionReport.find(query)
      .sort({ issuedAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    const total = await InspectionReport.countDocuments(query);

    res.json({
      success: true,
      data: reports,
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

exports.getReportByNo = async (req, res, next) => {
  try {
    const { reportNo } = req.params;

    const report = await InspectionReport.findOne({ reportNo });
    if (!report) {
      return next(new AppError("检验报告不存在", 404));
    }

    const batch = await Batch.findById(report.batchId);
    const retentionSample = await RetentionSample.findOne({
      batchId: report.batchId,
    });

    res.json({
      success: true,
      data: {
        report,
        batch,
        retentionSample,
      },
    });
  } catch (error) {
    next(error);
  }
};
