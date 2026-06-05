const express = require('express');
const router = express.Router();
const retentionController = require('../controllers/retentionController');

router.post('/', retentionController.createRetentionSample);
router.get('/', retentionController.getRetentionSamples);
router.get('/expiring', retentionController.getExpiringSamples);
router.get('/refresh-expiry', retentionController.refreshExpiryStatus);
router.get('/:id', retentionController.getRetentionSampleById);
router.get('/batchNo/:batchNo', retentionController.getRetentionSampleByBatchNo);
router.put('/:id', retentionController.updateRetentionSample);
router.post('/:id/reinspect', retentionController.markReinspected);
router.post('/:id/destroy', retentionController.destroySample);

module.exports = router;
