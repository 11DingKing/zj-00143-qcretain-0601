const express = require('express');
const router = express.Router();
const retentionExpiryController = require('../controllers/retentionExpiryController');

router.post('/reminders/generate', retentionExpiryController.generateExpiryReminders);
router.post('/reminders/batch-generate', retentionExpiryController.batchGenerateReminders);
router.post('/reminders/:sampleId/manual', retentionExpiryController.manualCreateReminder);
router.get('/reminders', retentionExpiryController.getExpiryReminders);
router.get('/reminders/:id', retentionExpiryController.getReminderById);
router.put('/reminders/:id/status', retentionExpiryController.updateReminderStatus);

router.post('/:sampleId/reinspect', retentionExpiryController.submitReinspection);
router.get('/:sampleId/reinspections', retentionExpiryController.getReinspectionHistory);

router.post('/:sampleId/destroy', retentionExpiryController.submitDestruction);
router.get('/:sampleId/destructions', retentionExpiryController.getDestructionHistory);

module.exports = router;
