const express = require('express');
const playerController = require('../controllers/playerController');
const { authenticateUser, requireActiveAccount } = require('../middleware/auth');
const { createUploadMiddleware } = require('../middleware/upload');

const router = express.Router();
const uploadAvatar = createUploadMiddleware('avatars', 1);
const uploadStats = createUploadMiddleware('stats', 1);

router.get('/', playerController.listPlayers);
router.get('/me', authenticateUser, requireActiveAccount, playerController.getMyPlayerProfile);
router.patch('/me', authenticateUser, requireActiveAccount, playerController.updateMyPlayerProfile);
router.post(
  '/me/avatar',
  authenticateUser,
  requireActiveAccount,
  uploadAvatar.single('avatar'),
  playerController.uploadAvatar
);
router.post(
  '/me/stats-screenshot',
  authenticateUser,
  requireActiveAccount,
  uploadStats.single('screenshot'),
  playerController.uploadStatsScreenshot
);
router.delete(
  '/me/stats-screenshot/:screenshotId',
  authenticateUser,
  requireActiveAccount,
  playerController.deleteMyStatsScreenshot
);
router.get('/lookup-phone', authenticateUser, requireActiveAccount, playerController.lookupPlayerByPhone);
router.get('/:id', playerController.getPlayerById);

module.exports = router;
