const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const { authenticateUser, optionalAuth, requireActiveAccount } = require('../middleware/auth');
const { authLimiter, otpLimiter } = require('../middleware/rateLimiter');
const validate = require('../middleware/validate');

const router = express.Router();

router.get('/csrf-token', authController.getCsrfToken);
router.get('/otp-status', authController.getOtpStatus);

router.post(
  '/register',
  authLimiter,
  [
    body('fullName').trim().notEmpty().withMessage('Full name is required').isLength({ max: 120 }),
    body('phone').trim().notEmpty().withMessage('Mobile number is required'),
    body('password')
      .isString()
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters long'),
    validate
  ],
  authController.register
);

router.post(
  '/login',
  authLimiter,
  [
    body('phone').trim().notEmpty().withMessage('Mobile number is required'),
    body('password').notEmpty().withMessage('Password is required'),
    validate
  ],
  authController.login
);

router.post(
  '/send-otp',
  otpLimiter,
  optionalAuth,
  [
    body('phone').custom((val, { req }) => {
      if ((!val || !String(val).trim()) && !req.user?.phone) {
        throw new Error('Mobile number is required');
      }
      return true;
    }),
    validate
  ],
  authController.sendOtp
);

router.post(
  '/resend-otp',
  otpLimiter,
  optionalAuth,
  [
    body('phone').custom((val, { req }) => {
      if ((!val || !String(val).trim()) && !req.user?.phone) {
        throw new Error('Mobile number is required');
      }
      return true;
    }),
    validate
  ],
  authController.resendOtp
);

router.post(
  '/verify-otp',
  otpLimiter,
  optionalAuth,
  [
    body('phone').custom((val, { req }) => {
      if ((!val || !String(val).trim()) && !req.user?.phone) {
        throw new Error('Mobile number is required');
      }
      return true;
    }),
    body('otp').trim().notEmpty().withMessage('OTP code is required'),
    validate
  ],
  authController.verifyOtp
);

router.post(
  '/verify-firebase-phone',
  otpLimiter,
  [body('idToken').trim().notEmpty().withMessage('Firebase ID token is required'), validate],
  authController.verifyFirebasePhone
);

router.post('/logout', authController.logout);
router.get('/me', authenticateUser, requireActiveAccount, authController.getMe);

router.post(
  '/change-password',
  authenticateUser,
  requireActiveAccount,
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword')
      .isLength({ min: 8 })
      .withMessage('New password must be at least 8 characters long'),
    validate
  ],
  authController.changePassword
);

router.post(
  '/forgot-password/send-otp',
  otpLimiter,
  [body('phone').trim().notEmpty().withMessage('Mobile number is required'), validate],
  authController.forgotPasswordSendOtp
);

router.post(
  '/forgot-password/reset',
  otpLimiter,
  [
    body('phone').trim().notEmpty().withMessage('Mobile number is required'),
    body('otp').trim().notEmpty().withMessage('OTP code is required'),
    body('newPassword')
      .isLength({ min: 8 })
      .withMessage('New password must be at least 8 characters long'),
    validate
  ],
  authController.resetPasswordWithOtp
);

router.post(
  '/organizer-request',
  authenticateUser,
  requireActiveAccount,
  [body('reason').trim().notEmpty().withMessage('Reason is required'), validate],
  authController.submitOrganizerRequest
);

router.get(
  '/organizer-request/my',
  authenticateUser,
  requireActiveAccount,
  authController.getMyOrganizerRequest
);

module.exports = router;
