const path = require('path');
const fs = require('fs');
const AccountVerification = require('../models/AccountVerification');
const User = require('../models/User');
const Player = require('../models/Player');
const { notifySuperAdmins } = require('../services/notificationService');

const OTP_COOLDOWN_MS = 30 * 1000;

exports.getMyVerification = async (req, res, next) => {
  try {
    let verification = await AccountVerification.findOne({ user: req.user._id }).populate(
      'reviewedBy',
      'fullName'
    );
    if (!verification) {
      verification = await AccountVerification.create({
        user: req.user._id,
        phoneVerified: req.user.phoneVerified,
        adminVerificationStatus: req.user.verificationStatus
      });
    }

    const now = Date.now();
    const cooldownRemainingSeconds = verification.otpLastSentAt
      ? Math.max(0, Math.ceil((OTP_COOLDOWN_MS - (now - verification.otpLastSentAt.getTime())) / 1000))
      : 0;
    const otpPending = Boolean(
      !req.user.phoneVerified &&
        verification.otpExpiresAt &&
        verification.otpExpiresAt.getTime() > now
    );

    return res.json({
      success: true,
      verification,
      otpState: {
        otpPending,
        otpExpiresAt: verification.otpExpiresAt || null,
        cooldownRemainingSeconds,
        provider: verification.verificationProvider || 'none'
      }
    });
  } catch (err) {
    return next(err);
  }
};

exports.requestAdminVerification = async (req, res, next) => {
  try {
    if (!req.user.phoneVerified) {
      return res.status(403).json({
        success: false,
        message: 'Verify your mobile number via OTP before submitting identity verification.'
      });
    }

    if (req.user.verificationStatus === 'Verified') {
      return res.status(400).json({
        success: false,
        message: 'Your account is already verified.'
      });
    }

    const { documentType, documentLast4, city, notes } = req.body;
    const attachmentUrl = req.file ? `/api/verifications/attachment/${req.file.filename}` : undefined;

    let verification = await AccountVerification.findOne({ user: req.user._id });
    if (!verification) {
      verification = new AccountVerification({ user: req.user._id, phoneVerified: true });
    }

    const prevStatus = verification.adminVerificationStatus;
    verification.adminVerificationStatus = 'Pending Admin Verification';
    verification.submittedDetails = {
      documentType: documentType ? String(documentType).trim() : 'Local ID',
      documentLast4: documentLast4 ? String(documentLast4).trim().slice(-4) : '',
      city: city ? String(city).trim() : '',
      notes: notes ? String(notes).trim() : '',
      attachmentUrl: attachmentUrl || verification.submittedDetails?.attachmentUrl || '',
      submittedAt: new Date()
    };
    verification.verificationHistory.push({
      action: 'SUBMITTED_FOR_ADMIN_VERIFICATION',
      previousStatus: prevStatus,
      newStatus: 'Pending Admin Verification',
      performedBy: req.user._id,
      reason: 'Player submitted verification request'
    });
    await verification.save();

    await User.updateOne(
      { _id: req.user._id },
      { $set: { verificationStatus: 'Pending Admin Verification' } }
    );
    await Player.updateOne(
      { user: req.user._id },
      { $set: { verificationStatus: 'Pending Admin Verification' } }
    );

    await notifySuperAdmins({
      type: 'SYSTEM_ANNOUNCEMENT',
      title: 'New Player Verification Request',
      message: `${req.user.fullName} requested administrator verification.`,
      entityType: 'AccountVerification',
      entityId: verification._id,
      actionUrl: '/admin/verification'
    });

    return res.json({
      success: true,
      message: 'Verification request submitted for administrator review.',
      verification
    });
  } catch (err) {
    return next(err);
  }
};

exports.serveVerificationAttachment = async (req, res, next) => {
  try {
    const filename = path.basename(req.params.filename);
    const record = await AccountVerification.findOne({
      'submittedDetails.attachmentUrl': `/api/verifications/attachment/${filename}`
    }).select('user');

    if (!record) {
      return res.status(404).json({ success: false, message: 'Verification attachment not found.' });
    }

    const isOwner = record.user.equals(req.user._id);
    const isAdmin = req.user.hasRole('SUPER_ADMIN');
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Access denied to identity document.' });
    }

    const fullPath = path.join(__dirname, '..', 'uploads', 'verifications', filename);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'Attachment file missing.' });
    }
    return res.sendFile(fullPath);
  } catch (err) {
    return next(err);
  }
};
