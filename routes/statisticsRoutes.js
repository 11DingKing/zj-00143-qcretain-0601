const express = require("express");
const router = express.Router();
const statisticsController = require("../controllers/statisticsController");

router.get("/overview", statisticsController.getOverallStatistics);
router.get("/pass-rate/product", statisticsController.getPassRateByProduct);
router.get("/pass-rate/trend", statisticsController.getPassRateTrend);
router.get("/failed-items", statisticsController.getFailedItemDistribution);
router.get("/expiring-samples", statisticsController.getExpiringSamplesList);
router.get(
  "/retention-expiry-list",
  statisticsController.getRetentionExpiryList,
);
router.get(
  "/retention-disposal-rate",
  statisticsController.getRetentionDisposalRate,
);
router.get("/recalled-batches", statisticsController.getRecalledBatches);
router.get("/production-line", statisticsController.getProductionLineStats);

module.exports = router;
