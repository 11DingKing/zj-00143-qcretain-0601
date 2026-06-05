const express = require('express');
const router = express.Router();
const traceController = require('../controllers/traceController');

router.get('/batch/:batchNo', traceController.traceByBatchNo);
router.get('/report/:reportNo', traceController.traceByReportNo);
router.get('/search', traceController.getQuickSearch);

module.exports = router;
