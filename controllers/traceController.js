const {
  Batch,
  InspectionRecord,
  RetentionSample,
  InspectionReport,
  ReinspectionRequest,
} = require("../models");
const { AppError } = require("../middleware/errorHandler");
const { getLatestEffectiveRecord } = require("../utils/helpers");

exports.traceByBatchNo = async (req, res, next) => {
  try {
    const { batchNo } = req.params;

    const batch = await Batch.findOne({ batchNo });
    if (!batch) {
      return next(new AppError("未找到该批次，请检查批次号是否正确", 404));
    }

    const inspectionRecords = await InspectionRecord.find({
      batchId: batch._id,
    }).sort({ inspectionItemCode: 1, inspectionType: 1, createdAt: -1 });

    const retentionSample = await RetentionSample.findOne({
      batchId: batch._id,
    });
    const inspectionReport = await InspectionReport.findOne({
      batchId: batch._id,
    });
    const reinspectionRequests = await ReinspectionRequest.find({
      batchId: batch._id,
    }).sort({ requestedAt: -1 });

    const groupedRecords = {};
    inspectionRecords.forEach((record) => {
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

    const inspectionSummary = Object.values(groupedRecords).map((group) => {
      const finalRecord = getLatestEffectiveRecord(group.records);
      return {
        ...group,
        finalResult: finalRecord,
        hasReinspection: group.records.some(
          (r) => r.inspectionType === "reinspection",
        ),
      };
    });

    const allPassed = inspectionSummary.every((r) => r.finalResult.isPassed);

    const traceChain = [];
    traceChain.push({
      step: "批次创建",
      time: batch.createdAt,
      operator: "生产系统",
      description: `批次 ${batch.batchNo} 创建完成，产品：${batch.productName}，数量：${batch.batchSize}`,
    });

    if (batch.inspectionStatus !== "not_started") {
      traceChain.push({
        step: "开始检测",
        time:
          inspectionRecords.length > 0 ? inspectionRecords[0].createdAt : null,
        operator:
          inspectionRecords.length > 0
            ? inspectionRecords[0].testedBy
            : "检验员",
        description: "开始出厂前质量检测",
      });
    }

    reinspectionRequests.forEach((request) => {
      traceChain.push({
        step: "复检申请",
        time: request.requestedAt,
        operator: request.requestedBy,
        description: `${request.inspectionItemName} 初检边缘超标（${request.initialTestValue}），申请复检，原因：${request.reason}`,
      });
      if (request.approvedAt) {
        traceChain.push({
          step: "复检审批",
          time: request.approvedAt,
          operator: request.approvedBy,
          description:
            request.status === "approved"
              ? "复检申请已批准"
              : `复检申请已驳回：${request.rejectionReason}`,
        });
      }
      if (request.completedAt) {
        traceChain.push({
          step: "复检完成",
          time: request.completedAt,
          operator: "检验员",
          description: "复检完成，结果已记录",
        });
      }
    });

    if (batch.inspectionStatus === "completed") {
      traceChain.push({
        step: "检测完成",
        time: batch.updatedAt,
        operator: "质检系统",
        description: allPassed
          ? "所有检测项目合格，批次判定为合格"
          : "存在不合格项目，批次判定为不合格",
      });
    }

    if (retentionSample) {
      traceChain.push({
        step: "留样登记",
        time: retentionSample.createdAt,
        operator: "留样管理员",
        description: `留样 ${retentionSample.sampleQuantity}${retentionSample.sampleUnit}，存放于 ${retentionSample.storageLocation} ${retentionSample.shelfPosition}`,
      });
    }

    if (batch.releasedAt) {
      traceChain.push({
        step: "批次放行",
        time: batch.releasedAt,
        operator: "质检经理",
        description: "批次已批准放行出厂",
      });
    }

    if (inspectionReport) {
      traceChain.push({
        step: "报告生成",
        time: inspectionReport.issuedAt,
        operator: inspectionReport.reviewer || "质检经理",
        description: `出厂检验报告已生成，报告编号：${inspectionReport.reportNo}`,
      });
    }

    if (batch.recalledAt) {
      traceChain.push({
        step: "批次召回",
        time: batch.recalledAt,
        operator: "质量安全部",
        description: `批次已召回，原因：${batch.recallReason}`,
      });
    }

    traceChain.sort((a, b) => new Date(a.time) - new Date(b.time));

    res.json({
      success: true,
      data: {
        batch,
        inspection: {
          items: inspectionSummary,
          overallResult: allPassed ? "qualified" : "unqualified",
          allPassed,
        },
        retentionSample,
        inspectionReport,
        reinspectionRequests,
        traceChain,
        canBeRecalled: batch.status === "released",
        recallInfo:
          batch.status === "recalled"
            ? {
                recalledAt: batch.recalledAt,
                recallReason: batch.recallReason,
                recallReference: inspectionReport?.recallReference,
              }
            : null,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.traceByReportNo = async (req, res, next) => {
  try {
    const { reportNo } = req.params;

    const report = await InspectionReport.findOne({ reportNo });
    if (!report) {
      return next(
        new AppError("未找到该检验报告，请检查报告编号是否正确", 404),
      );
    }

    const batch = await Batch.findById(report.batchId);
    if (!batch) {
      return next(new AppError("报告关联的批次不存在", 404));
    }

    return exports.traceByBatchNo(
      { params: { batchNo: batch.batchNo } },
      res,
      next,
    );
  } catch (error) {
    next(error);
  }
};

exports.getQuickSearch = async (req, res, next) => {
  try {
    const { keyword } = req.query;

    if (!keyword || keyword.length < 2) {
      return next(new AppError("请输入至少2个字符的搜索关键词", 400));
    }

    const results = {
      batches: [],
      reports: [],
      samples: [],
    };

    const [batches, reports, samples] = await Promise.all([
      Batch.find({
        $or: [
          { batchNo: { $regex: keyword, $options: "i" } },
          { productName: { $regex: keyword, $options: "i" } },
          { registrationNo: { $regex: keyword, $options: "i" } },
        ],
      }).limit(10),
      InspectionReport.find({
        $or: [
          { reportNo: { $regex: keyword, $options: "i" } },
          { batchNo: { $regex: keyword, $options: "i" } },
          { productName: { $regex: keyword, $options: "i" } },
        ],
      }).limit(10),
      RetentionSample.find({
        $or: [
          { batchNo: { $regex: keyword, $options: "i" } },
          { productName: { $regex: keyword, $options: "i" } },
          { shelfPosition: { $regex: keyword, $options: "i" } },
        ],
      }).limit(10),
    ]);

    results.batches = batches;
    results.reports = reports;
    results.samples = samples;

    res.json({
      success: true,
      data: results,
    });
  } catch (error) {
    next(error);
  }
};
