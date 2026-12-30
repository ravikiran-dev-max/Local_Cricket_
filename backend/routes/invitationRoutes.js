const express = require('express');
const invitationController = require('../controllers/invitationController');
const {
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone
} = require('../middleware/auth');

const router = express.Router();

router.get('/my', authenticateUser, requireActiveAccount, invitationController.getMyInvitations);
router.patch(
  '/:id/accept',
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  invitationController.acceptInvitation
);
router.patch(
  '/:id/decline',
  authenticateUser,
  requireActiveAccount,
  invitationController.declineInvitation
);

module.exports = router;
