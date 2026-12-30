const express = require('express');
const { body } = require('express-validator');
const complaintController = require('../controllers/complaintController');
const { authenticateUser, requireActiveAccount } = require('../middleware/auth');
const { createUploadMiddleware } = require('../middleware/upload');
const validate = require('../middleware/validate');

const router = express.Router();
const uploadComplaintFiles = createUploadMiddleware('complaints', 4);

router.use(authenticateUser, requireActiveAccount);

router.get('/attachment/:filename', complaintController.serveComplaintAttachment);
router.get('/my', complaintController.getMyComplaints);

router.post(
  '/',
  uploadComplaintFiles.array('attachments', 4),
  [
    body('title').trim().notEmpty().withMessage('Complaint title is required').isLength({ max: 200 }),
    body('category').trim().notEmpty().withMessage('Complaint category is required'),
    body('description')
      .trim()
      .notEmpty()
      .withMessage('Detailed complaint description is required')
      .isLength({ max: 4000 }),
    validate
  ],
  complaintController.createComplaint
);

router.get('/:id', complaintController.getComplaintById);
router.post(
  '/:id/reply',
  uploadComplaintFiles.array('attachments', 4),
  complaintController.replyToComplaint
);

module.exports = router;
