const mongoose = require('mongoose');

const NOTIFICATION_TYPES = [
  'MATCH_INVITATION_RECEIVED',
  'MATCH_INVITATION_ACCEPTED',
  'MATCH_INVITATION_DECLINED',
  'COMPLAINT_SUBMITTED',
  'COMPLAINT_STATUS_CHANGED',
  'COMPLAINT_INFO_REQUESTED',
  'COMPLAINT_RESOLVED',
  'COMPLAINT_REJECTED',
  'PHONE_VERIFICATION_COMPLETED',
  'ADMIN_VERIFICATION_APPROVED',
  'ADMIN_VERIFICATION_REJECTED',
  'ADMIN_VERIFICATION_INFO_REQUESTED',
  'ACCOUNT_SUSPENDED',
  'ACCOUNT_REACTIVATED',
  'ACCOUNT_BLOCKED',
  'ACCOUNT_UNBLOCKED',
  'AUCTION_STARTED',
  'AUCTION_BID_UPDATE',
  'AUCTION_PLAYER_SOLD',
  'AUCTION_PLAYER_UNSOLD',
  'AUCTION_COMPLETED',
  'MATCH_CANCELED',
  'BATSMAN_MILESTONE',
  'TOURNAMENT_UPDATED',
  'SYSTEM_ANNOUNCEMENT'
];

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000
    },
    entityType: {
      type: String,
      trim: true
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId
    },
    actionUrl: {
      type: String,
      trim: true
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed
    },
    isRead: {
      type: Boolean,
      default: false
    },
    readAt: {
      type: Date
    }
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
Notification.TYPES = NOTIFICATION_TYPES;

module.exports = Notification;
