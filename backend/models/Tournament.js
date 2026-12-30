const mongoose = require('mongoose');

const TOURNAMENT_STATUSES = [
  'Draft',
  'Registration Open',
  'Upcoming',
  'Ongoing',
  'Completed',
  'Suspended',
  'Canceled'
];

const tournamentSchema = new mongoose.Schema(
  {
    tournamentCode: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    name: {
      type: String,
      required: [true, 'Tournament name is required'],
      trim: true,
      maxlength: 160
    },
    season: {
      type: String,
      trim: true,
      default: '2026'
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000
    },
    ballType: {
      type: String,
      enum: ['Tennis Ball', 'Leather Ball'],
      default: 'Tennis Ball'
    },
    format: {
      type: String,
      enum: ['League', 'Knockout', 'League + Knockout'],
      default: 'League'
    },
    venue: {
      type: String,
      trim: true,
      default: ''
    },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    teams: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Team' }],
    matches: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Match' }],
    standings: [
      {
        team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
        played: { type: Number, default: 0 },
        won: { type: Number, default: 0 },
        lost: { type: Number, default: 0 },
        tied: { type: Number, default: 0 },
        noResult: { type: Number, default: 0 },
        points: { type: Number, default: 0 },
        netRunRate: { type: Number, default: 0 },
        runsScored: { type: Number, default: 0 },
        ballsFaced: { type: Number, default: 0 },
        runsConceded: { type: Number, default: 0 },
        ballsBowled: { type: Number, default: 0 }
      }
    ],
    scheduleNotes: {
      type: String,
      trim: true
    },
    plannedMatchesCount: {
      type: Number,
      default: 0
    },
    finalMatch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Match',
      default: null
    },
    scheduleGeneratedAt: {
      type: Date,
      default: null
    },
    startDate: Date,
    endDate: Date,
    status: {
      type: String,
      enum: TOURNAMENT_STATUSES,
      default: 'Upcoming'
    },
    publishedResults: {
      isPublished: { type: Boolean, default: false },
      winnerTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
      runnerUpTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
      playerOfTheTournament: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      bestPlayer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      bestBatsman: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      bestBowler: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      mvp: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      summary: { type: String, trim: true },
      publishedAt: Date,
      publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
    },
    deletedAt: {
      type: Date,
      default: null
    },
    statusHistory: [
      {
        previousStatus: String,
        newStatus: String,
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: String,
        timestamp: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

tournamentSchema.index({ name: 'text', season: 'text', tournamentCode: 'text' });
tournamentSchema.index({ organizer: 1, status: 1 });

const Tournament = mongoose.models.Tournament || mongoose.model('Tournament', tournamentSchema);
Tournament.STATUSES = TOURNAMENT_STATUSES;

module.exports = Tournament;
