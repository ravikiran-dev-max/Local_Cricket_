const mongoose = require('mongoose');
const User = require('./User');

const TEAM_VERIFICATION_STATUSES = ['Unverified', 'Pending', 'Verified', 'Rejected'];

const teamSchema = new mongoose.Schema(
  {
    teamCode: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    name: {
      type: String,
      required: [true, 'Team name is required'],
      trim: true,
      maxlength: 120
    },
    shortName: {
      type: String,
      required: [true, 'Team short name is required'],
      trim: true,
      uppercase: true,
      maxlength: 8
    },
    logo: {
      type: String,
      default: ''
    },
    city: {
      type: String,
      trim: true,
      default: ''
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    captain: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    viceCaptain: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    players: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    verificationStatus: {
      type: String,
      enum: TEAM_VERIFICATION_STATUSES,
      default: 'Unverified'
    },
    accountStatus: {
      type: String,
      enum: User.ACCOUNT_STATUSES,
      default: 'Active'
    },
    statusReason: {
      type: String,
      trim: true
    },
    statusHistory: [
      {
        previousStatus: String,
        newStatus: String,
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: String,
        timestamp: { type: Date, default: Date.now }
      }
    ],
    stats: {
      matchesPlayed: { type: Number, default: 0 },
      wins: { type: Number, default: 0 },
      losses: { type: Number, default: 0 },
      ties: { type: Number, default: 0 },
      noResults: { type: Number, default: 0 }
    },
    deletedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

teamSchema.index({ name: 'text', shortName: 'text', city: 'text', teamCode: 'text' });
teamSchema.index({ owner: 1 });
teamSchema.index({ captain: 1 });
teamSchema.index({ accountStatus: 1, verificationStatus: 1, deletedAt: 1 });

const Team = mongoose.models.Team || mongoose.model('Team', teamSchema);
Team.VERIFICATION_STATUSES = TEAM_VERIFICATION_STATUSES;

module.exports = Team;
