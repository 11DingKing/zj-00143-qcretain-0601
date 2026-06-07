const moment = require("moment");
const {
  Batch,
  InspectionRecord,
  RetentionSample,
  InspectionReport,
} = require("../models");
const { AppError } = require("../middleware/errorHandler");

exports.createBatch = async (req, res, next) => {
  try {
    const {
      batchNo,
      productName,
      registrationNo,
      productionDate,
      batchSize,
      productionLine,
      remarks,
    } = req.body;

    if (
      !batchNo ||
      !productName ||
      !registrationNo ||
      !productionDate ||
      !batchSize ||
      !productionLine
    ) {
      return next(new AppError("请填写所有必填字段", 400));
    }

    const existingBatch = await Batch.findOne({ batchNo });
    if (existingBatch) {
      return next(new AppError("批次号已存在", 400));
    }

    const batch = new Batch({
      batchNo,
      productName,
      registrationNo,
      productionDate,
      batchSize,
      productionLine,
      remarks,
      status: "pending_inspection",
      inspectionStatus: "not_started",
    });

    await batch.save();

    res.status(201).json({
      success: true,
      message: "批次创建成功",
      data: batch,
    });
  } catch (error) {
    next(error);
  }
};

exports.getBatches = async (req, res, next) => {
  try {
    const {
      status,
      productName,
      registrationNo,
      page = 1,
      limit = 10,
    } = req.query;

    const query = {};
    if (status) query.status = status;
    if (productName) query.productName = { $regex: productName, $options: "i" };
    if (registrationNo)
      query.registrationNo = { $regex: registrationNo, $options: "i" };

    const skip = (page - 1) * limit;

    const batches = await Batch.find(query)
      .sort({ productionDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    const total = await Batch.countDocuments(query);

    res.json({
      success: true,
      data: batches,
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

exports.getBatchById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const batch = await Batch.findById(id);
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    const inspectionRecords = await InspectionRecord.find({ batchId: id }).sort(
      {
        inspectionItemCode: 1,
        inspectionType: 1,
        reinspectionRound: -1,
        createdAt: -1,
      },
    );

    const retentionSample = await RetentionSample.findOne({ batchId: id });
    const inspectionReport = await InspectionReport.findOne({ batchId: id });

    res.json({
      success: true,
      data: {
        batch,
        inspectionRecords,
        retentionSample,
        inspectionReport,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getBatchByNo = async (req, res, next) => {
  try {
    const { batchNo } = req.params;

    const batch = await Batch.findOne({ batchNo });
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    const inspectionRecords = await InspectionRecord.find({
      batchId: batch._id,
    }).sort({
      inspectionItemCode: 1,
      inspectionType: 1,
      reinspectionRound: -1,
      createdAt: -1,
    });

    const retentionSample = await RetentionSample.findOne({
      batchId: batch._id,
    });
    const inspectionReport = await InspectionReport.findOne({
      batchId: batch._id,
    });

    res.json({
      success: true,
      data: {
        batch,
        inspectionRecords,
        retentionSample,
        inspectionReport,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.updateBatch = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      productName,
      registrationNo,
      productionDate,
      batchSize,
      productionLine,
      remarks,
    } = req.body;

    const batch = await Batch.findById(id);
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    if (
      batch.status !== "pending_inspection" &&
      batch.inspectionStatus !== "not_started"
    ) {
      return next(new AppError("已开始检测的批次不能修改基本信息", 400));
    }

    if (productName) batch.productName = productName;
    if (registrationNo) batch.registrationNo = registrationNo;
    if (productionDate) batch.productionDate = productionDate;
    if (batchSize) batch.batchSize = batchSize;
    if (productionLine) batch.productionLine = productionLine;
    if (remarks !== undefined) batch.remarks = remarks;

    await batch.save();

    res.json({
      success: true,
      message: "批次更新成功",
      data: batch,
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteBatch = async (req, res, next) => {
  try {
    const { id } = req.params;

    const batch = await Batch.findById(id);
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    if (batch.inspectionStatus !== "not_started") {
      return next(
        new AppError("已有检测记录的批次不能删除，如需处理请联系管理员", 400),
      );
    }

    await Batch.findByIdAndDelete(id);

    res.json({
      success: true,
      message: "批次删除成功",
    });
  } catch (error) {
    next(error);
  }
};

exports.releaseBatch = async (req, res, next) => {
  try {
    const { id } = req.params;

    const batch = await Batch.findById(id);
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    if (batch.status !== "qualified") {
      return next(new AppError("只有检测合格的批次才能放行", 400));
    }

    const retentionSample = await RetentionSample.findOne({ batchId: id });
    if (!retentionSample || retentionSample.status !== "in_storage") {
      return next(new AppError("请先完成留样登记后再放行", 400));
    }

    batch.status = "released";
    batch.releasedAt = new Date();
    await batch.save();

    res.json({
      success: true,
      message: "批次已放行",
      data: batch,
    });
  } catch (error) {
    next(error);
  }
};

exports.recallBatch = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    if (!reason) {
      return next(new AppError("请填写召回原因", 400));
    }

    const batch = await Batch.findById(id);
    if (!batch) {
      return next(new AppError("批次不存在", 404));
    }

    if (batch.status !== "released") {
      return next(new AppError("只有已放行的批次才能召回", 400));
    }

    batch.status = "recalled";
    batch.recalledAt = new Date();
    batch.recallReason = reason;
    await batch.save();

    const retentionSample = await RetentionSample.findOne({ batchId: id });
    if (retentionSample) {
      retentionSample.status = "used_for_recall";
      await retentionSample.save();
    }

    const report = await InspectionReport.findOne({ batchId: id });
    if (report) {
      report.isUsedForRecall = true;
      report.recallReference = `召回-${moment().format("YYYYMMDD")}-${Math.random().toString(36).substr(2, 6).toUpperCase()}`;
      await report.save();
    }

    res.json({
      success: true,
      message: "批次已召回",
      data: {
        batch,
        retentionSample,
        inspectionReport: report,
      },
    });
  } catch (error) {
    next(error);
  }
};
