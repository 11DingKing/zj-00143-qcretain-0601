const moment = require('moment');
const { RetentionSample, RetentionReminder, RetentionReinspection, DestructionRecord, Batch, InspectionReport } = require('../models');
const { AppError } = require('../middleware/errorHandler');
const { checkExpiryStatus, determineReminderType, generateDestructionNo, calculateProcessingTimeliness } = require('../utils/helpers');

exports.generateExpiryReminders = async (req, res, next) => {
  try {
    const { forceRefresh = false } = req.body;

    const samples = await RetentionSample.find({
      status: { $in: ['in_storage', 'pending_reinspection', 'reinspected', 'overdue'] },
    });

    let createdCount = 0;
    let updatedCount = 0;
    let overdueCount = 0;

    for (const sample of samples) {
      const expiryInfo = checkExpiryStatus(sample);

      sample.isExpiringSoon = expiryInfo.isExpiringSoon;
      sample.isExpired = expiryInfo.isExpired;
      sample.isOverdue = expiryInfo.isOverdue;
      sample.processingPriority = expiryInfo.priority;

      if (expiryInfo.isOverdue && sample.status !== 'overdue') {
        sample.transitionStatus('overdue', 'system', '留样已逾期未处理，系统自动标记');
        overdueCount++;
      }

      const reminderType = determineReminderType(sample, expiryInfo);

      if (reminderType) {
        const existingReminder = await RetentionReminder.findOne({
          retentionSampleId: sample._id,
          status: { $in: ['pending', 'processing'] },
        });

        if (!existingReminder || forceRefresh) {
          if (existingReminder && forceRefresh) {
            existingReminder.status = 'cancelled';
            existingReminder.processingResult = 'cancelled';
            existingReminder.processedAt = new Date();
            existingReminder.processedBy = 'system';
            existingReminder.processingRemark = '系统刷新提醒，原提醒作废';
            await existingReminder.save();
          }

          const priority = expiryInfo.isOverdue ? 'overdue' : (expiryInfo.isUrgent ? 'urgent' : 'normal');

          const reminder = new RetentionReminder({
            retentionSampleId: sample._id,
            batchId: sample.batchId,
            batchNo: sample.batchNo,
            productName: sample.productName,
            reminderType,
            priority,
            expiryDate: sample.expiryDate,
            daysUntilExpiry: expiryInfo.daysUntilExpiry,
            reminderDate: new Date(),
            assignedTo: sample.currentHandler,
            status: 'pending',
            isUrgent: expiryInfo.isUrgent,
            isOverdue: expiryInfo.isOverdue,
          });

          await reminder.save();
          createdCount++;

          sample.lastReminderSentAt = new Date();
          sample.reminderCount = (sample.reminderCount || 0) + 1;

          if (reminderType === 'reinspection' && sample.status === 'in_storage') {
            sample.transitionStatus('pending_reinspection', 'system', '临期自动触发复检待办');
          } else if (reminderType === 'destruction' && sample.status === 'in_storage') {
            sample.transitionStatus('pending_destruction', 'system', '即将到期自动触发销毁待办');
          } else if (reminderType === 'destruction' && sample.status === 'pending_reinspection') {
            sample.transitionStatus('pending_destruction', 'system', '复检期已过，自动转销毁待办');
          }
        } else {
          existingReminder.priority = expiryInfo.isOverdue ? 'overdue' : (expiryInfo.isUrgent ? 'urgent' : 'normal');
          existingReminder.daysUntilExpiry = expiryInfo.daysUntilExpiry;
          existingReminder.isUrgent = expiryInfo.isUrgent;
          existingReminder.isOverdue = expiryInfo.isOverdue;
          await existingReminder.save();
          updatedCount++;
        }
      }

      await sample.save();
    }

    res.json({
      success: true,
      message: '到期提醒生成完成',
      data: {
        totalChecked: samples.length,
        createdReminders: createdCount,
        updatedReminders: updatedCount,
        markedOverdue: overdueCount,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getExpiryReminders = async (req, res, next) => {
  try {
    const {
      status,
      reminderType,
      priority,
      isOverdue,
      isUrgent,
      batchNo,
      assignedTo,
      startDate,
      endDate,
      page = 1,
      limit = 20,
    } = req.query;

    const query = {};
    if (status) query.status = status;
    if (reminderType) query.reminderType = reminderType;
    if (priority) query.priority = priority;
    if (isOverdue !== undefined) query.isOverdue = isOverdue === 'true';
    if (isUrgent !== undefined) query.isUrgent = isUrgent === 'true';
    if (batchNo) query.batchNo = { $regex: batchNo, $options: 'i' };
    if (assignedTo) query.assignedTo = { $regex: assignedTo, $options: 'i' };
    if (startDate) query.reminderDate = { $gte: moment(startDate).toDate() };
    if (endDate) {
      query.reminderDate = query.reminderDate || {};
      query.reminderDate.$lte = moment(endDate).endOf('day').toDate();
    }

    const skip = (page - 1) * limit;

    const sort = {
      isOverdue: -1,
      priority: 1,
      expiryDate: 1,
      createdAt: -1,
    };

    const reminders = await RetentionReminder.find(query)
      .sort(sort)
      .skip(skip)
      .limit(Number(limit));

    const remindersWithDetail = await Promise.all(
      reminders.map(async (reminder) => {
        const sample = await RetentionSample.findById(reminder.retentionSampleId);
        const expiryInfo = sample ? checkExpiryStatus(sample) : null;

        return {
          ...reminder.toObject(),
          expiryInfo,
          sample,
        };
      })
    );

    const total = await RetentionReminder.countDocuments(query);

    const pendingCount = await RetentionReminder.countDocuments({ ...query, status: 'pending' });
    const overdueCount = await RetentionReminder.countDocuments({ ...query, isOverdue: true, status: { $in: ['pending', 'processing'] } });
    const urgentCount = await RetentionReminder.countDocuments({ ...query, isUrgent: true, status: { $in: ['pending', 'processing'] } });

    res.json({
      success: true,
      data: remindersWithDetail,
      summary: {
        total,
        pendingCount,
        overdueCount,
        urgentCount,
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

exports.getReminderById = async (req, res, next) => {
  try {
    const { id } = req.params;

    const reminder = await RetentionReminder.findById(id);
    if (!reminder) {
      return next(new AppError('提醒记录不存在', 404));
    }

    const sample = await RetentionSample.findById(reminder.retentionSampleId);
    const batch = await Batch.findById(reminder.batchId);
    const report = await InspectionReport.findOne({ batchId: reminder.batchId });
    const expiryInfo = sample ? checkExpiryStatus(sample) : null;

    const reinspections = await RetentionReinspection.find({ retentionSampleId: reminder.retentionSampleId });
    const destructions = await DestructionRecord.find({ retentionSampleId: reminder.retentionSampleId });

    res.json({
      success: true,
      data: {
        reminder: reminder.toObject(),
        sample: sample ? sample.toObject() : null,
        batch: batch ? batch.toObject() : null,
        report: report ? report.toObject() : null,
        expiryInfo,
        reinspections,
        destructions,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.updateReminderStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, processedBy, processingRemark } = req.body;

    const validStatuses = ['pending', 'processing', 'completed', 'cancelled'];
    if (!status || !validStatuses.includes(status)) {
      return next(new AppError('请提供有效的状态', 400));
    }

    const reminder = await RetentionReminder.findById(id);
    if (!reminder) {
      return next(new AppError('提醒记录不存在', 404));
    }

    reminder.status = status;
    if (status === 'processing') {
      reminder.processedBy = processedBy || reminder.assignedTo;
    }
    if (processingRemark) {
      reminder.processingRemark = processingRemark;
    }

    await reminder.save();

    res.json({
      success: true,
      message: '提醒状态更新成功',
      data: reminder,
    });
  } catch (error) {
    next(error);
  }
};

exports.submitReinspection = async (req, res, next) => {
  try {
    const { sampleId } = req.params;
    const {
      reminderId,
      reinspectionDate,
      reinspectedBy,
      items,
      overallResult,
      nextAction,
      extendedDays,
      conclusion,
      reviewer,
      remarks,
    } = req.body;

    if (!reinspectionDate || !reinspectedBy || !items || !items.length || !overallResult || !nextAction || !conclusion) {
      return next(new AppError('请填写所有必填字段', 400));
    }

    const sample = await RetentionSample.findById(sampleId);
    if (!sample) {
      return next(new AppError('留样记录不存在', 404));
    }

    const validStatuses = ['in_storage', 'pending_reinspection', 'overdue'];
    if (!validStatuses.includes(sample.status)) {
      return next(new AppError('当前状态不允许复检', 400));
    }

    let newExpiryDate = null;
    if (nextAction === 'extended_retention' && extendedDays) {
      newExpiryDate = moment(sample.expiryDate).add(extendedDays, 'days').toDate();
      sample.expiryDate = newExpiryDate;
      sample.observationPeriodDays = sample.observationPeriodDays + extendedDays;
    }

    const reinspection = new RetentionReinspection({
      retentionSampleId: sample._id,
      batchId: sample.batchId,
      batchNo: sample.batchNo,
      productName: sample.productName,
      reminderId,
      reinspectionDate: moment(reinspectionDate).toDate(),
      reinspectedBy,
      items,
      overallResult,
      nextAction,
      extendedDays,
      newExpiryDate,
      conclusion,
      reviewer,
      reviewedAt: reviewer ? new Date() : null,
      remarks,
    });

    await reinspection.save();

    const timeliness = calculateProcessingTimeliness(sample, reinspectionDate);
    sample.processedOnTime = timeliness.processedOnTime;
    sample.processingDurationDays = timeliness.processingDurationDays;
    sample.lastReinspectionAt = moment(reinspectionDate).toDate();
    sample.reinspectionResult = overallResult;
    sample.reinspectionCount = (sample.reinspectionCount || 0) + 1;

    if (nextAction === 'destroy') {
      sample.transitionStatus('pending_destruction', reinspectedBy, `复检结论：${conclusion}，待销毁`);
    } else if (nextAction === 'continue_storage' || nextAction === 'extended_retention') {
      if (sample.status === 'overdue') {
        sample.transitionStatus('in_storage', reinspectedBy, `复检合格，${nextAction === 'extended_retention' ? `延期${extendedDays}天` : '继续留样'}`);
      } else {
        sample.transitionStatus('reinspected', reinspectedBy, `复检结论：${conclusion}，${nextAction === 'extended_retention' ? `延期${extendedDays}天` : '继续留样'}`);
        setTimeout(async () => {
          const s = await RetentionSample.findById(sample._id);
          if (s && s.status === 'reinspected') {
            s.transitionStatus('in_storage', 'system', '复检完成，恢复在库状态');
            await s.save();
          }
        }, 1000);
      }
    }

    sample.isExpiringSoon = false;
    sample.isOverdue = false;
    sample.processingPriority = 'normal';

    await sample.save();

    if (reminderId) {
      const reminder = await RetentionReminder.findById(reminderId);
      if (reminder) {
        reminder.status = 'completed';
        reminder.processedAt = new Date();
        reminder.processedBy = reinspectedBy;
        reminder.processingResult = 'reinspected';
        reminder.relatedReinspectionId = reinspection._id;
        reminder.processingRemark = `复检完成，结论：${conclusion}`;
        await reminder.save();
      }
    }

    res.status(201).json({
      success: true,
      message: '复检记录提交成功',
      data: {
        reinspection,
        sample,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.submitDestruction = async (req, res, next) => {
  try {
    const { sampleId } = req.params;
    const {
      reminderId,
      destructionReason,
      destructionDate,
      destructionMethod,
      destructionMethodDetail,
      operator,
      supervisor,
      witness,
      disposalLocation,
      attachmentUrls,
      remarks,
    } = req.body;

    if (!destructionReason || !destructionDate || !destructionMethod || !operator || !supervisor) {
      return next(new AppError('请填写所有必填字段', 400));
    }

    const sample = await RetentionSample.findById(sampleId);
    if (!sample) {
      return next(new AppError('留样记录不存在', 404));
    }

    if (sample.status === 'destroyed' || sample.status === 'used_for_recall') {
      return next(new AppError('该留样已销毁或已用于召回', 400));
    }

    const expiryInfo = checkExpiryStatus(sample);
    const timeliness = calculateProcessingTimeliness(sample, destructionDate);

    const destruction = new DestructionRecord({
      retentionSampleId: sample._id,
      batchId: sample.batchId,
      batchNo: sample.batchNo,
      productName: sample.productName,
      reminderId,
      destructionNo: generateDestructionNo(),
      destructionReason,
      destructionDate: moment(destructionDate).toDate(),
      destructionMethod,
      destructionMethodDetail,
      sampleQuantity: sample.sampleQuantity,
      sampleUnit: sample.sampleUnit,
      operator,
      supervisor,
      witness,
      disposalLocation,
      isExpired: expiryInfo.isExpired,
      daysOverdue: timeliness.daysOverdue,
      processDuration: timeliness.processingDurationDays,
      hasAttachment: attachmentUrls && attachmentUrls.length > 0,
      attachmentUrls: attachmentUrls || [],
      remarks,
    });

    await destruction.save();

    sample.processedOnTime = timeliness.processedOnTime;
    sample.processingDurationDays = timeliness.processingDurationDays;
    sample.disposalMethod = destructionMethod;
    sample.disposedAt = moment(destructionDate).toDate();
    sample.disposedBy = operator;
    sample.isExpiringSoon = false;
    sample.isOverdue = false;
    sample.processingPriority = 'normal';

    sample.transitionStatus('destroyed', operator, `销毁完成，原因：${destructionReason}，方式：${destructionMethod}`);

    await sample.save();

    if (reminderId) {
      const reminder = await RetentionReminder.findById(reminderId);
      if (reminder) {
        reminder.status = 'completed';
        reminder.processedAt = new Date();
        reminder.processedBy = operator;
        reminder.processingResult = 'destroyed';
        reminder.relatedDestructionId = destruction._id;
        reminder.processingRemark = `销毁完成，编号：${destruction.destructionNo}`;
        await reminder.save();
      }
    }

    const pendingReminders = await RetentionReminder.find({
      retentionSampleId: sample._id,
      status: { $in: ['pending', 'processing'] },
    });

    for (const r of pendingReminders) {
      if (r._id.toString() !== reminderId) {
        r.status = 'cancelled';
        r.processedAt = new Date();
        r.processedBy = operator;
        r.processingResult = 'cancelled';
        r.processingRemark = '留样已销毁，提醒自动取消';
        await r.save();
      }
    }

    res.status(201).json({
      success: true,
      message: '销毁记录提交成功',
      data: {
        destruction,
        sample,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.getReinspectionHistory = async (req, res, next) => {
  try {
    const { sampleId } = req.params;
    const { page = 1, limit = 10 } = req.query;

    const skip = (page - 1) * limit;

    const records = await RetentionReinspection.find({ retentionSampleId: sampleId })
      .sort({ reinspectionDate: -1 })
      .skip(skip)
      .limit(Number(limit));

    const total = await RetentionReinspection.countDocuments({ retentionSampleId: sampleId });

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

exports.getDestructionHistory = async (req, res, next) => {
  try {
    const { sampleId } = req.params;

    const records = await DestructionRecord.find({ retentionSampleId: sampleId })
      .sort({ destructionDate: -1 });

    res.json({
      success: true,
      data: records,
    });
  } catch (error) {
    next(error);
  }
};

exports.batchGenerateReminders = async (req, res, next) => {
  try {
    const { batchIds, forceRefresh = false } = req.body;

    const query = {
      status: { $in: ['in_storage', 'pending_reinspection', 'reinspected', 'overdue'] },
    };

    if (batchIds && batchIds.length > 0) {
      query._id = { $in: batchIds };
    }

    const samples = await RetentionSample.find(query);

    let createdCount = 0;
    let updatedCount = 0;

    for (const sample of samples) {
      const expiryInfo = checkExpiryStatus(sample);
      const reminderType = determineReminderType(sample, expiryInfo);

      if (reminderType) {
        const existingReminder = await RetentionReminder.findOne({
          retentionSampleId: sample._id,
          status: { $in: ['pending', 'processing'] },
        });

        if (!existingReminder || forceRefresh) {
          if (existingReminder && forceRefresh) {
            existingReminder.status = 'cancelled';
            existingReminder.processedAt = new Date();
            await existingReminder.save();
          }

          const reminder = new RetentionReminder({
            retentionSampleId: sample._id,
            batchId: sample.batchId,
            batchNo: sample.batchNo,
            productName: sample.productName,
            reminderType,
            priority: expiryInfo.isOverdue ? 'overdue' : (expiryInfo.isUrgent ? 'urgent' : 'normal'),
            expiryDate: sample.expiryDate,
            daysUntilExpiry: expiryInfo.daysUntilExpiry,
            reminderDate: new Date(),
            assignedTo: sample.currentHandler,
            isUrgent: expiryInfo.isUrgent,
            isOverdue: expiryInfo.isOverdue,
          });

          await reminder.save();
          createdCount++;

          sample.lastReminderSentAt = new Date();
          sample.reminderCount = (sample.reminderCount || 0) + 1;
          await sample.save();
        } else {
          existingReminder.priority = expiryInfo.isOverdue ? 'overdue' : (expiryInfo.isUrgent ? 'urgent' : 'normal');
          existingReminder.daysUntilExpiry = expiryInfo.daysUntilExpiry;
          await existingReminder.save();
          updatedCount++;
        }
      }
    }

    res.json({
      success: true,
      message: '批量生成提醒完成',
      data: {
        processed: samples.length,
        created: createdCount,
        updated: updatedCount,
      },
    });
  } catch (error) {
    next(error);
  }
};

exports.manualCreateReminder = async (req, res, next) => {
  try {
    const { sampleId } = req.params;
    const { reminderType, assignedTo, remarks } = req.body;

    if (!reminderType || !['reinspection', 'destruction'].includes(reminderType)) {
      return next(new AppError('请选择提醒类型', 400));
    }

    const sample = await RetentionSample.findById(sampleId);
    if (!sample) {
      return next(new AppError('留样记录不存在', 404));
    }

    const expiryInfo = checkExpiryStatus(sample);

    const reminder = new RetentionReminder({
      retentionSampleId: sample._id,
      batchId: sample.batchId,
      batchNo: sample.batchNo,
      productName: sample.productName,
      reminderType,
      priority: expiryInfo.isOverdue ? 'overdue' : (expiryInfo.isUrgent ? 'urgent' : 'normal'),
      expiryDate: sample.expiryDate,
      daysUntilExpiry: expiryInfo.daysUntilExpiry,
      reminderDate: new Date(),
      assignedTo: assignedTo || sample.currentHandler,
      isUrgent: expiryInfo.isUrgent,
      isOverdue: expiryInfo.isOverdue,
      remarks,
    });

    await reminder.save();

    if (reminderType === 'reinspection' && sample.status === 'in_storage') {
      sample.transitionStatus('pending_reinspection', 'manual', '人工创建复检提醒');
    } else if (reminderType === 'destruction' && sample.status === 'in_storage') {
      sample.transitionStatus('pending_destruction', 'manual', '人工创建销毁提醒');
    }

    await sample.save();

    res.status(201).json({
      success: true,
      message: '提醒创建成功',
      data: reminder,
    });
  } catch (error) {
    next(error);
  }
};
