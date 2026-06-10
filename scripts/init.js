require("dotenv").config();
const mongoose = require("mongoose");
const moment = require("moment");
const { v4: uuidv4 } = require("uuid");
const {
  InspectionItem,
  Batch,
  InspectionRecord,
  RetentionSample,
  ReinspectionRequest,
  InspectionReport,
} = require("../models");

const inspectionItems = [
  {
    code: "PB",
    name: "铅",
    category: "heavy_metal",
    unit: "mg/kg",
    maxLimit: 10,
    description: "重金属铅含量，儿童彩妆限量≤10mg/kg",
  },
  {
    code: "AS",
    name: "砷",
    category: "heavy_metal",
    unit: "mg/kg",
    maxLimit: 2,
    description: "重金属砷含量，儿童彩妆限量≤2mg/kg",
  },
  {
    code: "HG",
    name: "汞",
    category: "heavy_metal",
    unit: "mg/kg",
    maxLimit: 1,
    description: "重金属汞含量，儿童彩妆限量≤1mg/kg",
  },
  {
    code: "TOTAL_COUNT",
    name: "菌落总数",
    category: "microbe",
    unit: "CFU/g",
    maxLimit: 500,
    description: "细菌菌落总数，儿童彩妆限量≤500CFU/g",
  },
  {
    code: "PH",
    name: "pH值",
    category: "ph",
    unit: "pH",
    minLimit: 4.0,
    maxLimit: 8.5,
    description: "pH值范围4.0-8.5",
  },
  {
    code: "COLORANT_SCREEN",
    name: "违禁着色剂筛查",
    category: "colorant",
    unit: "mg/kg",
    maxLimit: 0,
    description: "违禁着色剂筛查，不得检出（限值0）",
  },
];

const batches = [
  {
    batchNo: "CC20250601001",
    productName: "梦幻公主系列儿童口红-樱花粉",
    registrationNo: "国妆网备字2025001234",
    productionDate: moment("2025-06-01").toDate(),
    batchSize: 5000,
    productionLine: "A线-01号机",
    status: "released",
    inspectionStatus: "completed",
    isMarginallyFailed: false,
    releasedAt: moment("2025-06-03").toDate(),
    remarks: "首批次生产，各项指标良好",
  },
  {
    batchNo: "CC20250602002",
    productName: "梦幻公主系列儿童眼影盘-星光紫",
    registrationNo: "国妆网备字2025001235",
    productionDate: moment("2025-06-02").toDate(),
    batchSize: 3000,
    productionLine: "B线-03号机",
    status: "qualified",
    inspectionStatus: "completed",
    isMarginallyFailed: false,
    remarks: "铅含量边缘超标，复检合格，待留样后放行",
  },
  {
    batchNo: "CC20250612006",
    productName: "梦幻公主系列儿童口红-樱桃红",
    registrationNo: "国妆网备字2025001234",
    productionDate: moment("2025-06-12").toDate(),
    batchSize: 4500,
    productionLine: "A线-01号机",
    status: "unqualified",
    inspectionStatus: "completed",
    isMarginallyFailed: false,
    remarks: "砷含量严重超标，一票否决，不予放行",
  },
  {
    batchNo: "CC20250605003",
    productName: "儿童水溶性指甲油-天空蓝",
    registrationNo: "国妆网备字2025001236",
    productionDate: moment("2025-06-05").toDate(),
    batchSize: 8000,
    productionLine: "A线-02号机",
    status: "unqualified",
    inspectionStatus: "completed",
    isMarginallyFailed: false,
    remarks: "菌落总数超标，不予放行",
  },
  {
    batchNo: "CC20250608004",
    productName: "儿童护肤霜-草莓味",
    registrationNo: "国妆网备字2025001237",
    productionDate: moment("2025-06-08").toDate(),
    batchSize: 10000,
    productionLine: "C线-05号机",
    status: "qualified",
    inspectionStatus: "completed",
    isMarginallyFailed: false,
    remarks: "待留样后放行",
  },
  {
    batchNo: "CC20250610005",
    productName: "梦幻公主系列儿童口红-玫瑰红",
    registrationNo: "国妆网备字2025001234",
    productionDate: moment("2025-06-10").toDate(),
    batchSize: 6000,
    productionLine: "A线-01号机",
    status: "pending_inspection",
    inspectionStatus: "not_started",
    remarks: "待检测",
  },
];

function evaluateTestValue(item, value) {
  let isPassed = true;
  let isMarginallyFailed = false;
  const marginThreshold = 0.1;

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

async function initDatabase() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("数据库连接成功");

    await InspectionItem.deleteMany({});
    await Batch.deleteMany({});
    await InspectionRecord.deleteMany({});
    await RetentionSample.deleteMany({});
    await ReinspectionRequest.deleteMany({});
    await InspectionReport.deleteMany({});
    console.log("已清空原有数据");

    const createdItems = await InspectionItem.insertMany(inspectionItems);
    console.log(`已创建 ${createdItems.length} 个检测项目`);

    const itemMap = {};
    createdItems.forEach((item) => {
      itemMap[item.code] = item;
    });

    const createdBatches = [];

    for (const batchData of batches) {
      const batch = new Batch(batchData);
      await batch.save();
      createdBatches.push(batch);
      console.log(`已创建批次: ${batch.batchNo}`);

      if (batch.status !== "pending_inspection") {
        let records = [];

        if (batch.batchNo === "CC20250601001") {
          records = [
            { item: itemMap["PB"], value: 2.5 },
            { item: itemMap["AS"], value: 0.3 },
            { item: itemMap["HG"], value: 0.05 },
            { item: itemMap["TOTAL_COUNT"], value: 120 },
            { item: itemMap["PH"], value: 6.2 },
            { item: itemMap["COLORANT_SCREEN"], value: 0 },
          ];
        } else if (batch.batchNo === "CC20250602002") {
          records = [
            {
              item: itemMap["PB"],
              value: 9.5,
              isReinspection: true,
              initialValue: 10.8,
            },
            { item: itemMap["AS"], value: 0.5 },
            { item: itemMap["HG"], value: 0.08 },
            { item: itemMap["TOTAL_COUNT"], value: 80 },
            { item: itemMap["PH"], value: 5.8 },
            { item: itemMap["COLORANT_SCREEN"], value: 0 },
          ];
        } else if (batch.batchNo === "CC20250605003") {
          records = [
            { item: itemMap["PB"], value: 3.2 },
            { item: itemMap["AS"], value: 0.4 },
            { item: itemMap["HG"], value: 0.06 },
            { item: itemMap["TOTAL_COUNT"], value: 850 },
            { item: itemMap["PH"], value: 7.1 },
            { item: itemMap["COLORANT_SCREEN"], value: 0 },
          ];
        } else if (batch.batchNo === "CC20250608004") {
          records = [
            { item: itemMap["PB"], value: 1.8 },
            { item: itemMap["AS"], value: 0.2 },
            { item: itemMap["HG"], value: 0.03 },
            { item: itemMap["TOTAL_COUNT"], value: 200 },
            { item: itemMap["PH"], value: 5.5 },
            { item: itemMap["COLORANT_SCREEN"], value: 0 },
          ];
        } else if (batch.batchNo === "CC20250612006") {
          records = [
            { item: itemMap["PB"], value: 2.1 },
            { item: itemMap["AS"], value: 3.5 },
            { item: itemMap["HG"], value: 0.04 },
            { item: itemMap["TOTAL_COUNT"], value: 150 },
            { item: itemMap["PH"], value: 6.0 },
            { item: itemMap["COLORANT_SCREEN"], value: 0 },
          ];
        }

        const allRecords = [];
        const inspectionRecords = [];

        for (const rec of records) {
          if (rec.isReinspection) {
            const {
              isPassed: initialPassed,
              isMarginallyFailed: initialMarginallyFailed,
            } = evaluateTestValue(rec.item, rec.initialValue);
            const initialRecord = new InspectionRecord({
              batchId: batch._id,
              inspectionItemId: rec.item._id,
              inspectionItemCode: rec.item.code,
              inspectionItemName: rec.item.name,
              inspectionType: "initial",
              reinspectionRound: 1,
              testValue: rec.initialValue,
              unit: rec.item.unit,
              minLimit: rec.item.minLimit,
              maxLimit: rec.item.maxLimit,
              isPassed: initialPassed,
              isMarginallyFailed: initialMarginallyFailed,
              testedBy: "李检验员",
              testedAt: moment(batch.productionDate)
                .add(1, "days")
                .subtract(2, "hours")
                .toDate(),
              remarks: "初检边缘超标，已申请复检",
            });
            await initialRecord.save();
            allRecords.push(initialRecord);

            const { isPassed, isMarginallyFailed } = evaluateTestValue(
              rec.item,
              rec.value,
            );
            const reinspectionRecord = new InspectionRecord({
              batchId: batch._id,
              inspectionItemId: rec.item._id,
              inspectionItemCode: rec.item.code,
              inspectionItemName: rec.item.name,
              inspectionType: "reinspection",
              reinspectionRound: 2,
              testValue: rec.value,
              unit: rec.item.unit,
              minLimit: rec.item.minLimit,
              maxLimit: rec.item.maxLimit,
              isPassed,
              isMarginallyFailed,
              testedBy: "张检验员",
              testedAt: moment(batch.productionDate).add(1, "days").toDate(),
            });
            await reinspectionRecord.save();
            allRecords.push(reinspectionRecord);
            inspectionRecords.push(reinspectionRecord);

            const request = new ReinspectionRequest({
              batchId: batch._id,
              batchNo: batch.batchNo,
              inspectionRecordId: initialRecord._id,
              inspectionItemCode: rec.item.code,
              inspectionItemName: rec.item.name,
              initialTestValue: rec.initialValue,
              maxLimit: rec.item.maxLimit,
              marginExceeded: rec.initialValue - rec.item.maxLimit,
              reason: "检测值处于临界值，怀疑操作误差，申请复检",
              requestedBy: "王组长",
              requestedAt: moment(batch.productionDate)
                .add(1, "days")
                .subtract(1, "hours")
                .toDate(),
              status: "completed",
              approvedBy: "陈经理",
              approvedAt: moment(batch.productionDate)
                .add(1, "days")
                .subtract(30, "minutes")
                .toDate(),
              reinspectionRecordId: reinspectionRecord._id,
              completedAt: moment(batch.productionDate).add(1, "days").toDate(),
            });
            await request.save();
            console.log(`  已创建复检申请: ${rec.item.name}`);
          } else {
            const { isPassed, isMarginallyFailed } = evaluateTestValue(
              rec.item,
              rec.value,
            );
            const record = new InspectionRecord({
              batchId: batch._id,
              inspectionItemId: rec.item._id,
              inspectionItemCode: rec.item.code,
              inspectionItemName: rec.item.name,
              inspectionType: "initial",
              reinspectionRound: 1,
              testValue: rec.value,
              unit: rec.item.unit,
              minLimit: rec.item.minLimit,
              maxLimit: rec.item.maxLimit,
              isPassed,
              isMarginallyFailed,
              testedBy: "张检验员",
              testedAt: moment(batch.productionDate).add(1, "days").toDate(),
            });
            await record.save();
            allRecords.push(record);
            inspectionRecords.push(record);
          }
        }

        const groupedRecords = {};
        allRecords.forEach((record) => {
          if (!groupedRecords[record.inspectionItemCode]) {
            groupedRecords[record.inspectionItemCode] = [];
          }
          groupedRecords[record.inspectionItemCode].push(record);
        });

        let finalAllPassed = true;
        let finalHasMarginallyFailed = false;
        const failedItems = [];

        Object.values(groupedRecords).forEach((itemRecords) => {
          const sortedRecords = [...itemRecords].sort((a, b) => {
            if (a.inspectionType !== b.inspectionType) {
              return a.inspectionType === "reinspection" ? -1 : 1;
            }
            if (a.reinspectionRound !== b.reinspectionRound) {
              return b.reinspectionRound - a.reinspectionRound;
            }
            return new Date(b.createdAt) - new Date(a.createdAt);
          });
          const finalRecord = sortedRecords[0];

          if (!finalRecord.isPassed) {
            finalAllPassed = false;
            failedItems.push({
              code: finalRecord.inspectionItemCode,
              name: finalRecord.inspectionItemName,
              testValue: finalRecord.testValue,
              maxLimit: finalRecord.maxLimit,
            });
          }
          if (finalRecord.isMarginallyFailed) {
            finalHasMarginallyFailed = true;
          }
        });

        batch.isMarginallyFailed = finalHasMarginallyFailed;
        batch.status = finalAllPassed
          ? batch.status === "released"
            ? "released"
            : "qualified"
          : "unqualified";
        batch.inspectionStatus = "completed";
        await batch.save();

        if (failedItems.length > 0) {
          console.log(
            `  不合格项: ${failedItems.map((i) => `${i.name}=${i.testValue}(限值${i.maxLimit})`).join(", ")}`,
          );
        }
        console.log(
          `  已创建 ${allRecords.length} 条检测记录，最终判定: ${batch.status}`,
        );

        if (batch.status !== "pending_inspection") {
          const shelfLabels = ["A", "B", "C", "D", "E", "F", "G", "H"];
          const sampleStatus =
            batch.status === "unqualified"
              ? "pending_destruction"
              : "in_storage";
          const sampleRemarks =
            batch.status === "unqualified"
              ? "不合格批次留样，待后续处理"
              : "按规定留样";
          const retentionSample = new RetentionSample({
            batchId: batch._id,
            batchNo: batch.batchNo,
            productName: batch.productName,
            sampleQuantity: 20,
            sampleUnit: "份",
            storageLocation: "留样室A区",
            shelfPosition: `货架${shelfLabels[(createdBatches.length - 1) % shelfLabels.length]}-${String(createdBatches.length).padStart(2, "0")}`,
            retentionStartDate: moment(batch.productionDate)
              .add(2, "days")
              .toDate(),
            observationPeriodDays: 180,
            expiryDate: moment(batch.productionDate).add(182, "days").toDate(),
            status: sampleStatus,
            isExpiringSoon: false,
            remarks: sampleRemarks,
          });
          await retentionSample.save();
          console.log(`  已创建留样记录`);

          if (batch.status === "released") {
            const reportGrouped = {};
            allRecords.forEach((record) => {
              if (!reportGrouped[record.inspectionItemCode]) {
                reportGrouped[record.inspectionItemCode] = [];
              }
              reportGrouped[record.inspectionItemCode].push(record);
            });

            const reportItems = Object.values(reportGrouped).map(
              (itemRecords) => {
                const sortedRecords = [...itemRecords].sort((a, b) => {
                  if (a.inspectionType !== b.inspectionType) {
                    return a.inspectionType === "reinspection" ? -1 : 1;
                  }
                  if (a.reinspectionRound !== b.reinspectionRound) {
                    return b.reinspectionRound - a.reinspectionRound;
                  }
                  return new Date(b.createdAt) - new Date(a.createdAt);
                });
                const finalRecord = sortedRecords[0];
                const item = createdItems.find(
                  (i) => i.code === finalRecord.inspectionItemCode,
                );
                return {
                  inspectionItemCode: finalRecord.inspectionItemCode,
                  inspectionItemName: finalRecord.inspectionItemName,
                  category: item.category,
                  testValue: finalRecord.testValue,
                  unit: finalRecord.unit,
                  minLimit: finalRecord.minLimit,
                  maxLimit: finalRecord.maxLimit,
                  isPassed: finalRecord.isPassed,
                  isReinspected: itemRecords.some(
                    (r) => r.inspectionType === "reinspection",
                  ),
                };
              },
            );

            const report = new InspectionReport({
              reportNo: `QC-${moment(batch.productionDate).format("YYYYMMDD")}-${String(createdBatches.length).padStart(4, "0")}`,
              batchId: batch._id,
              batchNo: batch.batchNo,
              productName: batch.productName,
              registrationNo: batch.registrationNo,
              productionDate: batch.productionDate,
              batchSize: batch.batchSize,
              productionLine: batch.productionLine,
              inspectionItems: reportItems,
              overallResult: finalAllPassed ? "qualified" : "unqualified",
              inspectionDate: moment(batch.productionDate)
                .add(1, "days")
                .toDate(),
              inspector: "张检验员",
              reviewer: "陈经理",
              issuedAt: moment(batch.productionDate).add(2, "days").toDate(),
              remarks: batch.remarks,
            });
            await report.save();
            console.log(`  已生成出厂检验报告: ${report.reportNo}`);
          }
        }
      }
    }

    console.log("\n初始化完成！");
    console.log(`共创建 ${createdBatches.length} 个批次`);
    const itemCount = await InspectionItem.countDocuments();
    const recordCount = await InspectionRecord.countDocuments();
    const sampleCount = await RetentionSample.countDocuments();
    const reportCount = await InspectionReport.countDocuments();
    const requestCount = await ReinspectionRequest.countDocuments();
    console.log(
      `检测项目: ${itemCount}, 检测记录: ${recordCount}, 留样: ${sampleCount}, 报告: ${reportCount}, 复检申请: ${requestCount}`,
    );

    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error("初始化失败:", error);
    process.exit(1);
  }
}

initDatabase();
