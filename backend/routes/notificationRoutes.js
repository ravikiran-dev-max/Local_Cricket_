const express = require('express');
const notificationController = require('../controllers/notificationController');
const { authenticateUser, requireActiveAccount } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser, requireActiveAccount);

router.get('/my', notificationController.getMyNotifications);
router.patch('/:id/read', notificationController.markNotificationRead);
router.patch('/read-all', notificationController.markAllRead);

module.exports = router;
