const mongoose = require('mongoose');
const User = require('./User');

const PLAYING_ROLES = ['Batsman', 'Bowler', 'All-Rounder', 'Wicket-Keeper'];
const BATTING_STYLES = ['Right-Handed', 'Left-Handed', 'Not Specified'];
const BOWLING_STYLES = [
  'Right-Arm Fast',
  'Right-Arm Medium',
  'Right-Arm Spin',
  'Left-Arm Fast',
  'Left-Arm Medium',
  'Left-Arm Spin',
  'None',
  'Not Specified'
];

const playerSchema = new mongoose.Schema(
  {
    playerCode: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true
    },
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120
    },
    phoneMasked: {
      type: String,
      required: true
    },
    profilePhoto: {
      type: String,
      default: ''
    },
    dateOfBirth: {
      type: Date
    },
    age: {
      type: Number,
      min: 10,
      max: 80
    },
    location: {
      type: String,
      trim: true,
      default: ''
    },
    playingRole: {
      type: String,
      enum: PLAYING_ROLES,
      default: 'All-Rounder'
    },
    battingStyle: {
      type: String,
      enum: BATTING_STYLES,
      default: 'Not Specified'
    },
    bowlingStyle: {
      type: String,
      enum: BOWLING_STYLES,
      default: 'Not Specified'
    },
    isOverseas: {
      type: Boolean,
      default: false
    },
    playerCategory: {
      type: String,
      trim: true,
      default: 'General'
    },
    teams: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Team' }],
    stats: {
      matches: { type: Number, default: 0 },
      innings: { type: Number, default: 0 },
      runs: { type: Number, default: 0 },
      ballsFaced: { type: Number, default: 0 },
      fours: { type: Number, default: 0 },
      sixes: { type: Number, default: 0 },
      thirties: { type: Number, default: 0 },
      fifties: { type: Number, default: 0 },
      hundreds: { type: Number, default: 0 },
      oneFifties: { type: Number, default: 0 },
      doubleHundreds: { type: Number, default: 0 },
      highScore: { type: Number, default: 0 },
      notOuts: { type: Number, default: 0 },
      wickets: { type: Number, default: 0 },
      ballsBowled: { type: Number, default: 0 },
      runsConceded: { type: Number, default: 0 },
      bestBowlingWickets: { type: Number, default: 0 },
      bestBowlingRuns: { type: Number, default: 0 },
      catches: { type: Number, default: 0 },
      stumpings: { type: Number, default: 0 },
      runOuts: { type: Number, default: 0 }
    },
    awards: {
      playerOfTheMatch: { type: Number, default: 0 },
      bestPlayer: { type: Number, default: 0 },
      bestBatsman: { type: Number, default: 0 },
      bestBowler: { type: Number, default: 0 },
      mvp: { type: Number, default: 0 },
      playerOfTheTournament: { type: Number, default: 0 }
    },
    awardRecords: [
      {
        tag: { type: String, required: true },
        scope: { type: String, enum: ['Match', 'Individual', 'Tournament'], default: 'Match' },
        title: { type: String, default: '' },
        entityId: { type: mongoose.Schema.Types.ObjectId },
        awardedAt: { type: Date, default: Date.now }
      }
    ],
    appreciations: [
      {
        code: { type: String, required: true },
        title: { type: String, required: true },
        badge: { type: String, default: 'Award' },
        description: { type: String, default: '' },
        unlockedAt: { type: Date, default: Date.now }
      }
    ],
    statsScreenshots: [
      {
        filename: String,
        originalName: String,
        url: String,
        caption: String,
        claimedStats: {
          matches: { type: Number, default: 0, min: 0 },
          innings: { type: Number, default: 0, min: 0 },
          runs: { type: Number, default: 0, min: 0 },
          highScore: { type: Number, default: 0, min: 0 },
          thirties: { type: Number, default: 0, min: 0 },
          fifties: { type: Number, default: 0, min: 0 },
          hundreds: { type: Number, default: 0, min: 0 },
          wickets: { type: Number, default: 0, min: 0 },
          catches: { type: Number, default: 0, min: 0 }
        },
        status: {
          type: String,
          enum: ['Pending Review', 'Approved', 'Rejected'],
          default: 'Pending Review'
        },
        reviewNote: { type: String, default: '' },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        reviewedAt: { type: Date, default: null },
        uploadedAt: { type: Date, default: Date.now }
      }
    ],
    statsImageStatus: {
      type: String,
      enum: ['Not Submitted', 'Pending Review', 'Verified', 'Rejected'],
      default: 'Not Submitted'
    },
    verificationStatus: {
      type: String,
      enum: User.VERIFICATION_STATUSES,
      default: 'Unverified'
    },
    accountStatus: {
      type: String,
      enum: User.ACCOUNT_STATUSES,
      default: 'Active'
    },
    deletedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

playerSchema.index({ fullName: 'text', location: 'text', playerCode: 'text' });
playerSchema.index({ verificationStatus: 1, accountStatus: 1, playingRole: 1 });
playerSchema.index({ deletedAt: 1 });

const Player = mongoose.models.Player || mongoose.model('Player', playerSchema);
Player.PLAYING_ROLES = PLAYING_ROLES;
Player.BATTING_STYLES = BATTING_STYLES;
Player.BOWLING_STYLES = BOWLING_STYLES;

module.exports = Player;
