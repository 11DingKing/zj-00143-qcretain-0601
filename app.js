require("dotenv").config();
const express = require("express");
const cors = require("cors");
const connectDB = require("./config/database");
const { errorHandler, AppError } = require("./middleware/errorHandler");

const batchRoutes = require("./routes/batchRoutes");
const inspectionRoutes = require("./routes/inspectionRoutes");
const retentionRoutes = require("./routes/retentionRoutes");
const retentionExpiryRoutes = require("./routes/retentionExpiryRoutes");
const reinspectionRoutes = require("./routes/reinspectionRoutes");
const statisticsRoutes = require("./routes/statisticsRoutes");
const traceRoutes = require("./routes/traceRoutes");

const app = express();

connectDB();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "儿童彩妆质量控制与留样管理系统运行正常",
    timestamp: new Date().toISOString(),
    version: "1.0.0",
  });
});

app.get("/api", (req, res) => {
  res.json({
    success: true,
    message: "欢迎使用儿童彩妆质量控制与留样管理系统 API",
    endpoints: {
      batches: "/api/batches",
      inspection: "/api/inspection",
      retention: "/api/retention",
      reinspection: "/api/reinspection",
      statistics: "/api/statistics",
      trace: "/api/trace",
    },
    documentation: "请参考各模块路由使用",
  });
});

app.use("/api/batches", batchRoutes);
app.use("/api/inspection", inspectionRoutes);
app.use("/api/retention", retentionRoutes);
app.use("/api/retention/expiry", retentionExpiryRoutes);
app.use("/api/reinspection", reinspectionRoutes);
app.use("/api/statistics", statisticsRoutes);
app.use("/api/trace", traceRoutes);

app.all("*", (req, res, next) => {
  next(new AppError(`找不到 ${req.originalUrl} 路由`, 404));
});

app.use(errorHandler);

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`\n🚀 儿童彩妆质量控制与留样管理系统`);
  console.log(`📡 服务运行在: http://localhost:${PORT}`);
  console.log(`📊 API 地址: http://localhost:${PORT}/api`);
  console.log(`💚 健康检查: http://localhost:${PORT}/api/health\n`);
  console.log(`可用的 API 端点:`);
  console.log(`  GET    /api/batches              - 批次列表`);
  console.log(`  POST   /api/batches              - 创建批次`);
  console.log(`  GET    /api/batches/:id          - 批次详情`);
  console.log(`  POST   /api/inspection/batch/:batchId/submit - 提交检测结果`);
  console.log(`  GET    /api/inspection/items     - 检测项目列表`);
  console.log(`  GET    /api/inspection/reports   - 检验报告列表`);
  console.log(`  GET    /api/retention            - 留样列表`);
  console.log(`  GET    /api/retention/expiring   - 到期留样提醒`);
  console.log(
    `  POST   /api/retention/expiry/reminders/generate - 生成到期提醒`,
  );
  console.log(`  GET    /api/retention/expiry/reminders - 到期提醒列表`);
  console.log(
    `  POST   /api/retention/expiry/:sampleId/reinspect - 提交复检记录`,
  );
  console.log(
    `  POST   /api/retention/expiry/:sampleId/destroy - 提交销毁记录`,
  );
  console.log(
    `  GET    /api/retention/expiry/:sampleId/reinspections - 复检历史`,
  );
  console.log(
    `  GET    /api/retention/expiry/:sampleId/destructions - 销毁历史`,
  );
  console.log(`  GET    /api/reinspection         - 复检申请列表`);
  console.log(`  GET    /api/statistics/overview  - 总体统计`);
  console.log(`  GET    /api/statistics/pass-rate/product - 各产品合格率`);
  console.log(`  GET    /api/statistics/failed-items - 超标项目分布`);
  console.log(`  GET    /api/statistics/expiring-samples - 留样到期清单`);
  console.log(
    `  GET    /api/statistics/retention-disposal-rate - 留样按时处置率`,
  );
  console.log(`  GET    /api/statistics/recalled-batches - 召回批次列表`);
  console.log(`  GET    /api/trace/batch/:batchNo - 批次追溯`);
  console.log(`  GET    /api/trace/search?keyword=xxx - 快速搜索`);
  console.log();
});

process.on("unhandledRejection", (err) => {
  console.error("未处理的 Promise 拒绝:", err);
  server.close(() => process.exit(1));
});

module.exports = app;
