const express = require('express');
const router = express.Router();
const reinspectionController = require('../controllers/reinspectionController');

router.post('/', reinspectionController.createReinspectionRequest);
router.get('/', reinspectionController.getReinspectionRequests);
router.get('/:id', reinspectionController.getReinspectionRequestById);
router.get('/batch/:batchId', reinspectionController.getBatchReinspections);
router.post('/:id/approve', reinspectionController.approveReinspection);
router.post('/:id/reject', reinspectionController.rejectReinspection);
router.post('/:requestId/result', reinspectionController.submitReinspectionResult);

module.exports = router;
