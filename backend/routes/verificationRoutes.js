const express = require('express');
const verificationController = require('../controllers/verificationController');
const {
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone
} = require('../middleware/auth');
const { createUploadMiddleware } = require('../middleware/upload');

const router = express.Router();
const uploadVerificationDoc = createUploadMiddleware('verifications', 1);

router.use(authenticateUser, requireActiveAccount);

router.get('/me', verificationController.getMyVerification);
router.get('/attachment/:filename', verificationController.serveVerificationAttachment);
router.post(
  '/request',
  requireVerifiedPhone,
  uploadVerificationDoc.single('document'),
  verificationController.requestAdminVerification
);

module.exports = router;
