require("dotenv").config();
const mongoose = require("mongoose");
const moment = require("moment");
const {
  Batch,
  RetentionSample,
  RetentionReminder,
  RetentionReinspection,
  DestructionRecord,
  InspectionReport,
} = require("../models");
const { generateDestructionNo, checkExpiryStatus } = require("../utils/helpers");

async function seedExpiryData() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("数据库连接成功");

    console.log("\n=== 开始生成留样到期管理种子数据 ===\n");

    const today = moment();
    const additionalBatches = [
      {
        batchNo: "CC20251201010",
        productName: "梦幻公主系列儿童口红-草莓红",
        registrationNo: "国妆网备字2025001234",
        productionDate: moment("2025-12-01").toDate(),
        batchSize: 5500,
        productionLine: "A线-01号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "逾期留样测试数据 - 已逾期30天",
      },
      {
        batchNo: "CC20251215011",
        productName: "梦幻公主系列儿童眼影盘-海洋蓝",
        registrationNo: "国妆网备字2025001235",
        productionDate: moment("2025-12-15").toDate(),
        batchSize: 3500,
        productionLine: "B线-03号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "逾期留样测试数据 - 已逾期15天",
      },
      {
        batchNo: "CC20260105012",
        productName: "儿童水溶性指甲油-蜜桃粉",
        registrationNo: "国妆网备字2025001236",
        productionDate: moment("2026-01-05").toDate(),
        batchSize: 6000,
        productionLine: "A线-02号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "到期留样测试数据 - 3天后到期",
      },
      {
        batchNo: "CC20260110013",
        productName: "儿童护肤霜-牛奶味",
        registrationNo: "国妆网备字2025001237",
        productionDate: moment("2026-01-10").toDate(),
        batchSize: 7500,
        productionLine: "C线-05号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "到期留样测试数据 - 5天后到期",
      },
      {
        batchNo: "CC20260125014",
        productName: "梦幻公主系列儿童唇彩-橘子味",
        registrationNo: "国妆网备字2025001238",
        productionDate: moment("2026-01-25").toDate(),
        batchSize: 4000,
        productionLine: "B线-04号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "临期留样测试数据 - 20天后到期",
      },
      {
        batchNo: "CC20260201015",
        productName: "梦幻公主系列儿童腮红-桃花粉",
        registrationNo: "国妆网备字2025001239",
        productionDate: moment("2026-02-01").toDate(),
        batchSize: 4200,
        productionLine: "A线-01号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "临期留样测试数据 - 25天后到期",
      },
      {
        batchNo: "CC20260515016",
        productName: "梦幻公主系列儿童高光-香槟金",
        registrationNo: "国妆网备字2025001240",
        productionDate: moment("2026-05-15").toDate(),
        batchSize: 3800,
        productionLine: "B线-03号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "正常留样测试数据 - 130天后到期",
      },
      {
        batchNo: "CC20251120017",
        productName: "儿童护唇膏-苹果味",
        registrationNo: "国妆网备字2025001241",
        productionDate: moment("2025-11-20").toDate(),
        batchSize: 8000,
        productionLine: "C线-05号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "历史处理数据 - 已按时销毁",
      },
      {
        batchNo: "CC20251125018",
        productName: "梦幻公主系列儿童散粉-自然色",
        registrationNo: "国妆网备字2025001242",
        productionDate: moment("2025-11-25").toDate(),
        batchSize: 3200,
        productionLine: "B线-04号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "历史处理数据 - 已复检后继续留样",
      },
      {
        batchNo: "CC20251110019",
        productName: "儿童水溶性指甲油-薄荷绿",
        registrationNo: "国妆网备字2025001236",
        productionDate: moment("2025-11-10").toDate(),
        batchSize: 5000,
        productionLine: "A线-02号机",
        status: "qualified",
        inspectionStatus: "completed",
        remarks: "历史处理数据 - 逾期5天后销毁",
      },
    ];

    const retentionConfigs = [
      { batchIdx: 0, offsetDays: -182, obsDays: 180, status: "overdue", isOverdue: true, priority: "overdue", warningDays: 30, urgencyDays: 7 },
      { batchIdx: 1, offsetDays: -197, obsDays: 180, status: "overdue", isOverdue: true, priority: "overdue", warningDays: 30, urgencyDays: 7 },
      { batchIdx: 2, offsetDays: -177, obsDays: 180, status: "pending_destruction", isExpiringSoon: true, priority: "urgent", warningDays: 30, urgencyDays: 7 },
      { batchIdx: 3, offsetDays: -175, obsDays: 180, status: "pending_destruction", isExpiringSoon: true, priority: "urgent", warningDays: 30, urgencyDays: 7 },
      { batchIdx: 4, offsetDays: -160, obsDays: 180, status: "pending_reinspection", isExpiringSoon: true, priority: "normal", warningDays: 30, urgencyDays: 7 },
      { batchIdx: 5, offsetDays: -155, obsDays: 180, status: "pending_reinspection", isExpiringSoon: true, priority: "normal", warningDays: 30, urgencyDays: 7 },
      { batchIdx: 6, offsetDays: -50, obsDays: 180, status: "in_storage", isExpiringSoon: false, priority: "normal", warningDays: 30, urgencyDays: 7 },
      { batchIdx: 7, offsetDays: -200, obsDays: 180, status: "destroyed", isExpiringSoon: false, priority: "normal", warningDays: 30, urgencyDays: 7 },
      { batchIdx: 8, offsetDays: -190, obsDays: 180, status: "in_storage", isExpiringSoon: false, priority: "normal", warningDays: 30, urgencyDays: 7 },
      { batchIdx: 9, offsetDays: -210, obsDays: 180, status: "destroyed", isExpiringSoon: false, priority: "normal", warningDays: 30, urgencyDays: 7 },
    ];

    const createdBatches = [];
    for (const batchData of additionalBatches) {
      const batch = new Batch(batchData);
      await batch.save();
      createdBatches.push(batch);
      console.log(`已创建批次: ${batch.batchNo} - ${batch.productName}`);

      const report = new InspectionReport({
        reportNo: `QC-${moment(batch.productionDate).format("YYYYMMDD")}-${String(Math.floor(Math.random() * 9000) + 1000)}`,
        batchId: batch._id,
        batchNo: batch.batchNo,
        productName: batch.productName,
        registrationNo: batch.registrationNo,
        productionDate: batch.productionDate,
        batchSize: batch.batchSize,
        productionLine: batch.productionLine,
        inspectionItems: [
          { inspectionItemCode: "PB", inspectionItemName: "铅", category: "heavy_metal", testValue: 2.1, unit: "mg/kg", maxLimit: 10, isPassed: true },
          { inspectionItemCode: "AS", inspectionItemName: "砷", category: "heavy_metal", testValue: 0.4, unit: "mg/kg", maxLimit: 2, isPassed: true },
          { inspectionItemCode: "HG", inspectionItemName: "汞", category: "heavy_metal", testValue: 0.05, unit: "mg/kg", maxLimit: 1, isPassed: true },
          { inspectionItemCode: "TOTAL_COUNT", inspectionItemName: "菌落总数", category: "microbe", testValue: 150, unit: "CFU/g", maxLimit: 500, isPassed: true },
          { inspectionItemCode: "PH", inspectionItemName: "pH值", category: "ph", testValue: 6.0, unit: "pH", minLimit: 4.0, maxLimit: 8.5, isPassed: true },
          { inspectionItemCode: "COLORANT_SCREEN", inspectionItemName: "违禁着色剂筛查", category: "colorant", testValue: 0, unit: "mg/kg", maxLimit: 0, isPassed: true },
        ],
        overallResult: "qualified",
        inspectionDate: moment(batch.productionDate).add(1, "days").toDate(),
        inspector: "张检验员",
        reviewer: "陈经理",
        issuedAt: moment(batch.productionDate).add(2, "days").toDate(),
        remarks: "种子数据 - 检测合格",
      });
      await report.save();
      console.log(`  已生成检验报告: ${report.reportNo}`);
    }

    console.log("\n=== 创建留样记录 ===\n");

    const createdSamples = [];
    for (let i = 0; i < retentionConfigs.length; i++) {
      const config = retentionConfigs[i];
      const batch = createdBatches[config.batchIdx];
      if (!batch) continue;

      const retentionStartDate = moment(batch.productionDate).add(2, "days");
      const expiryDate = retentionStartDate.clone().add(config.obsDays, "days");

      const sample = new RetentionSample({
        batchId: batch._id,
        batchNo: batch.batchNo,
        productName: batch.productName,
        sampleQuantity: 20,
        sampleUnit: "份",
        storageLocation: i < 4 ? "留样室A区" : (i < 7 ? "留样室B区" : "留样室C区"),
        shelfPosition: `货架${String.fromCharCode(65 + (i % 4))}-${String(i + 1).padStart(2, "0")}`,
        retentionStartDate: retentionStartDate.toDate(),
        observationPeriodDays: config.obsDays,
        expiryDate: expiryDate.toDate(),
        status: config.status,
        isExpiringSoon: config.isExpiringSoon || false,
        isExpired: config.status === "overdue" || (config.status === "destroyed" && config.batchIdx >= 7),
        isOverdue: config.isOverdue || false,
        expiryWarningDays: config.warningDays,
        urgencyDays: config.urgencyDays,
        processingPriority: config.priority,
        currentHandler: i < 2 ? "李质量员" : (i < 6 ? "王质量员" : "张质量员"),
        reinspectionCount: config.batchIdx === 8 ? 1 : 0,
        reminderCount: config.isOverdue || config.isExpiringSoon ? 2 : (config.batchIdx === 8 ? 1 : 0),
        statusHistory: [
          {
            status: "in_storage",
            changedAt: retentionStartDate.toDate(),
            changedBy: "system",
            remark: "留样登记",
          },
        ],
        remarks: batch.remarks,
      });

      if (config.status !== "in_storage") {
        sample.statusHistory.push({
          status: config.status,
          changedAt: today.clone().subtract(config.offsetDays > -100 ? 1 : 5, "days").toDate(),
          changedBy: "system",
          remark: config.isOverdue ? "系统自动标记逾期" : "系统自动生成待办",
        });
      }

      await sample.save();
      createdSamples.push(sample);
      console.log(`已创建留样: ${sample.batchNo}`);
      const expiryInfo = checkExpiryStatus(sample);
      console.log(`  到期日: ${moment(sample.expiryDate).format("YYYY-MM-DD")} | 距今天数: ${expiryInfo.daysUntilExpiry} | 状态: ${expiryInfo.statusLabel} (${expiryInfo.statusColor})`);
    }

    console.log("\n=== 创建到期提醒 ===\n");

    for (let i = 0; i < createdSamples.length; i++) {
      const sample = createdSamples[i];
      const expiryInfo = checkExpiryStatus(sample);

      if (expiryInfo.isExpiringSoon || expiryInfo.isOverdue) {
        let reminderType = "reinspection";
        if (expiryInfo.isOverdue || expiryInfo.daysUntilExpiry <= sample.urgencyDays) {
          reminderType = "destruction";
        }

        const reminder = new RetentionReminder({
          retentionSampleId: sample._id,
          batchId: sample.batchId,
          batchNo: sample.batchNo,
          productName: sample.productName,
          reminderType,
          priority: expiryInfo.isOverdue ? "overdue" : (expiryInfo.isUrgent ? "urgent" : "normal"),
          expiryDate: sample.expiryDate,
          daysUntilExpiry: expiryInfo.daysUntilExpiry,
          reminderDate: today.clone().subtract(Math.abs(expiryInfo.daysUntilExpiry) > 30 ? 15 : 3, "days").toDate(),
          assignedTo: sample.currentHandler,
          status: sample.status === "destroyed" ? "completed" : "pending",
          isUrgent: expiryInfo.isUrgent,
          isOverdue: expiryInfo.isOverdue,
          remarks: `系统自动生成${reminderType === "reinspection" ? "复检" : "销毁"}提醒`,
        });

        if (sample.status === "destroyed") {
          reminder.processedAt = today.clone().subtract(1, "days").toDate();
          reminder.processedBy = sample.currentHandler;
          reminder.processingResult = "destroyed";
        }

        await reminder.save();
        console.log(`已创建提醒: ${reminder.batchNo} - ${reminder.reminderType} (${reminder.priority})`);
      }
    }

    console.log("\n=== 创建历史复检记录 ===\n");

    const reinspSample = createdSamples[8];
    if (reinspSample) {
      const reinspDate = moment(reinspSample.expiryDate).subtract(25, "days");
      const reinspection = new RetentionReinspection({
        retentionSampleId: reinspSample._id,
        batchId: reinspSample.batchId,
        batchNo: reinspSample.batchNo,
        productName: reinspSample.productName,
        reinspectionDate: reinspDate.toDate(),
        reinspectedBy: "李检验员",
        items: [
          { itemName: "外观性状", standard: "色泽均匀，无异味", testResult: "normal", remark: "外观正常" },
          { itemName: "气味", standard: "符合原料气味，无异味", testResult: "normal", remark: "气味正常" },
          { itemName: "质地", standard: "均匀细腻，无结块", testResult: "normal", remark: "质地良好" },
          { itemName: "包装完整性", standard: "包装完好，无破损", testResult: "normal", remark: "包装完好" },
          { itemName: "微生物抽检", standard: "≤500CFU/g", testResult: "normal", remark: "抽检合格" },
        ],
        overallResult: "normal",
        nextAction: "continue_storage",
        conclusion: "留样复检各项指标正常，建议继续留样观察",
        reviewer: "陈经理",
        reviewedAt: reinspDate.clone().add(1, "day").toDate(),
        remarks: "首次复检，各项指标良好",
      });
      await reinspection.save();

      reinspSample.lastReinspectionAt = reinspection.reinspectionDate;
      reinspSample.reinspectionResult = "normal";
      reinspSample.expiryDate = moment(reinspSample.expiryDate).add(90, "days").toDate();
      reinspSample.observationPeriodDays += 90;
      await reinspSample.save();

      console.log(`已创建复检记录: ${reinspection.batchNo} - 结论: ${reinspection.nextAction}`);
    }

    console.log("\n=== 创建历史销毁记录 ===\n");

    const destroyConfigs = [
      { sampleIdx: 7, reason: "expired", method: "incineration", onTime: true, overdueDays: 0 },
      { sampleIdx: 9, reason: "expired", method: "chemical_treatment", onTime: false, overdueDays: 5 },
    ];

    for (const cfg of destroyConfigs) {
      const sample = createdSamples[cfg.sampleIdx];
      if (!sample) continue;

      const destroyDate = moment(sample.expiryDate).add(cfg.overdueDays, "days");

      const destruction = new DestructionRecord({
        retentionSampleId: sample._id,
        batchId: sample.batchId,
        batchNo: sample.batchNo,
        productName: sample.productName,
        destructionNo: generateDestructionNo(),
        destructionReason: cfg.reason,
        destructionDate: destroyDate.toDate(),
        destructionMethod: cfg.method,
        destructionMethodDetail: cfg.method === "incineration" ? "高温焚烧处理，温度≥850℃" : "专业机构化学降解处理",
        sampleQuantity: sample.sampleQuantity,
        sampleUnit: sample.sampleUnit,
        operator: "王操作员",
        supervisor: "陈经理",
        witness: "刘监督员",
        disposalLocation: cfg.method === "incineration" ? "危废处理中心焚烧炉" : "化工废料处理站",
        isExpired: !cfg.onTime,
        daysOverdue: cfg.overdueDays,
        processDuration: 120,
        hasAttachment: true,
        attachmentUrls: ["/uploads/destruction/photo1.jpg", "/uploads/destruction/record.pdf"],
        remarks: `${cfg.onTime ? "按时" : "逾期"}销毁处理，流程合规`,
      });
      await destruction.save();

      sample.disposalMethod = destruction.destructionMethod;
      sample.disposedAt = destruction.destructionDate;
      sample.disposedBy = destruction.operator;
      sample.processedOnTime = cfg.onTime;
      sample.processingDurationDays = cfg.overdueDays;
      await sample.save();

      console.log(`已创建销毁记录: ${destruction.destructionNo} - ${destruction.batchNo} - ${cfg.onTime ? "按时" : `逾期${cfg.overdueDays}天`}`);
    }

    console.log("\n=== 种子数据创建完成 ===\n");
    console.log(`批次: ${createdBatches.length} 个`);
    console.log(`留样: ${createdSamples.length} 份`);

    const now = moment();
    const overdueSamples = createdSamples.filter((s) => checkExpiryStatus(s).isOverdue && s.status !== "destroyed");
    const urgentSamples = createdSamples.filter((s) => checkExpiryStatus(s).isUrgent && !checkExpiryStatus(s).isOverdue);
    const expiringSamples = createdSamples.filter((s) => checkExpiryStatus(s).isExpiringSoon && !checkExpiryStatus(s).isUrgent && !checkExpiryStatus(s).isOverdue);
    const normalSamples = createdSamples.filter((s) => !checkExpiryStatus(s).isExpiringSoon && !checkExpiryStatus(s).isOverdue);

    console.log(`\n到期分布:`);
    console.log(`  已逾期未处理: ${overdueSamples.length} 份`);
    overdueSamples.forEach((s) => console.log(`    - ${s.batchNo}: 逾期${Math.abs(checkExpiryStatus(s).daysUntilExpiry)}天, ${s.productName}`));
    console.log(`  7天内到期: ${urgentSamples.length} 份`);
    urgentSamples.forEach((s) => console.log(`    - ${s.batchNo}: 还有${checkExpiryStatus(s).daysUntilExpiry}天, ${s.productName}`));
    console.log(`  30天内到期: ${expiringSamples.length} 份`);
    expiringSamples.forEach((s) => console.log(`    - ${s.batchNo}: 还有${checkExpiryStatus(s).daysUntilExpiry}天, ${s.productName}`));
    console.log(`  正常留样: ${normalSamples.length} 份`);

    const reminderCount = await RetentionReminder.countDocuments();
    const reinspCount = await RetentionReinspection.countDocuments();
    const destroyCount = await DestructionRecord.countDocuments();

    console.log(`\n处理记录:`);
    console.log(`  到期提醒: ${reminderCount} 条`);
    console.log(`  复检记录: ${reinspCount} 条`);
    console.log(`  销毁记录: ${destroyCount} 条`);

    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error("种子数据创建失败:", error);
    process.exit(1);
  }
}

seedExpiryData();
