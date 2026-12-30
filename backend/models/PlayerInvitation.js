const mongoose = require('mongoose');

const INVITATION_STATUSES = ['Pending', 'Accepted', 'Declined', 'Expired', 'Canceled'];

const playerInvitationSchema = new mongoose.Schema(
  {
    match: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Match',
      required: true
    },
    team: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      required: true
    },
    player: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    status: {
      type: String,
      enum: INVITATION_STATUSES,
      default: 'Pending'
    },
    expiresAt: {
      type: Date,
      required: true
    },
    respondedAt: {
      type: Date
    },
    message: {
      type: String,
      trim: true,
      maxlength: 500
    },
    organizerOverride: {
      approved: { type: Boolean, default: false },
      approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      reason: { type: String, trim: true }
    },
    invitationHistory: [
      {
        previousStatus: String,
        newStatus: String,
        actionBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: String,
        timestamp: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

// Prevent duplicate active invitations AND prevent the same player from accepting/holding an active invite for two conflicting teams in the same match
playerInvitationSchema.index(
  { match: 1, player: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['Pending', 'Accepted'] } }
  }
);
playerInvitationSchema.index({ player: 1, status: 1, createdAt: -1 });
playerInvitationSchema.index({ match: 1, team: 1, status: 1 });

const PlayerInvitation =
  mongoose.models.PlayerInvitation || mongoose.model('PlayerInvitation', playerInvitationSchema);
PlayerInvitation.STATUSES = INVITATION_STATUSES;

module.exports = PlayerInvitation;
