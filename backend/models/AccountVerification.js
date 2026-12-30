const mongoose = require('mongoose');
const User = require('./User');

const accountVerificationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true
    },
    phoneVerified: {
      type: Boolean,
      default: false
    },
    phoneVerifiedAt: {
      type: Date
    },
    verificationProvider: {
      type: String,
      enum: ['twilio_verify', 'twilio_sms', 'fast2sms', 'firebase_phone', 'dev_sandbox', 'test_double', 'none'],
      default: 'none'
    },
    providerReference: {
      type: String,
      default: ''
    },
    otpCodeHash: {
      type: String,
      select: false
    },
    otpLastSentAt: {
      type: Date
    },
    otpExpiresAt: {
      type: Date
    },
    otpAttempts: {
      type: Number,
      default: 0
    },
    otpLockedUntil: {
      type: Date
    },
    adminVerificationStatus: {
      type: String,
      enum: User.VERIFICATION_STATUSES,
      default: 'Unverified'
    },
    submittedDetails: {
      documentType: { type: String, trim: true },
      documentLast4: { type: String, trim: true, maxlength: 8 },
      city: { type: String, trim: true },
      notes: { type: String, trim: true, maxlength: 1000 },
      attachmentUrl: { type: String },
      submittedAt: { type: Date }
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    reviewedAt: {
      type: Date
    },
    rejectionReason: {
      type: String,
      trim: true
    },
    verificationHistory: [
      {
        action: { type: String, required: true },
        previousStatus: String,
        newStatus: String,
        performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: String,
        timestamp: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

accountVerificationSchema.index({ adminVerificationStatus: 1, updatedAt: -1 });
accountVerificationSchema.index({ phoneVerified: 1 });

const AccountVerification =
  mongoose.models.AccountVerification ||
  mongoose.model('AccountVerification', accountVerificationSchema);

module.exports = AccountVerification;
