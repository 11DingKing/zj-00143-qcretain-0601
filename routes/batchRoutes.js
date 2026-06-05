const express = require('express');
const router = express.Router();
const batchController = require('../controllers/batchController');

router.post('/', batchController.createBatch);
router.get('/', batchController.getBatches);
router.get('/:id', batchController.getBatchById);
router.get('/batchNo/:batchNo', batchController.getBatchByNo);
router.put('/:id', batchController.updateBatch);
router.delete('/:id', batchController.deleteBatch);
router.post('/:id/release', batchController.releaseBatch);
router.post('/:id/recall', batchController.recallBatch);

module.exports = router;
