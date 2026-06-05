const express = require('express');
const router = express.Router();
const inspectionController = require('../controllers/inspectionController');

router.get('/items', inspectionController.getInspectionItems);
router.post('/items', inspectionController.createInspectionItem);
router.put('/items/:id', inspectionController.updateInspectionItem);

router.post('/batch/:batchId/submit', inspectionController.submitInspection);
router.get('/records', inspectionController.getInspectionRecords);
router.get('/batch/:batchId/records', inspectionController.getBatchInspectionRecords);

router.post('/batch/:batchId/report', inspectionController.generateInspectionReport);
router.get('/reports', inspectionController.getInspectionReports);
router.get('/reports/:reportNo', inspectionController.getReportByNo);

module.exports = router;
