const mongoose = require('mongoose');

const MATCH_STATUSES = [
  'Scheduled',
  'Live',
  'Innings Break',
  'Completed',
  'Canceled',
  'Suspended'
];

const inningsSchema = new mongoose.Schema(
  {
    inningsNumber: { type: Number, required: true, enum: [1, 2] },
    battingTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    bowlingTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
    battingSide: { type: String, enum: ['teamA', 'teamB'], default: 'teamA' },
    battingTeamName: { type: String, trim: true, default: '' },
    bowlingTeamName: { type: String, trim: true, default: '' },
    totalRuns: { type: Number, default: 0, min: 0 },
    wickets: { type: Number, default: 0, min: 0, max: 10 },
    balls: { type: Number, default: 0, min: 0 },
    extras: {
      wides: { type: Number, default: 0 },
      noBalls: { type: Number, default: 0 },
      byes: { type: Number, default: 0 },
      legByes: { type: Number, default: 0 }
    },
    striker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    nonStriker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    currentBowler: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    strikerName: { type: String, trim: true, default: '' },
    nonStrikerName: { type: String, trim: true, default: '' },
    currentBowlerName: { type: String, trim: true, default: '' },
    needsBowlerChange: { type: Boolean, default: false },
    lastOverBowler: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    lastOverBowlerName: { type: String, trim: true, default: '' },
    battingStats: [
      {
        player: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        playerName: { type: String, trim: true, default: '' },
        statKey: { type: String, trim: true, default: '' },
        runs: { type: Number, default: 0 },
        balls: { type: Number, default: 0 },
        fours: { type: Number, default: 0 },
        sixes: { type: Number, default: 0 },
        isOut: { type: Boolean, default: false },
        dismissalText: { type: String, default: 'not out' }
      }
    ],
    bowlingStats: [
      {
        player: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        playerName: { type: String, trim: true, default: '' },
        statKey: { type: String, trim: true, default: '' },
        balls: { type: Number, default: 0 },
        runsConceded: { type: Number, default: 0 },
        wickets: { type: Number, default: 0 },
        wides: { type: Number, default: 0 },
        noBalls: { type: Number, default: 0 }
      }
    ],
    fallOfWickets: [
      {
        wicketNumber: Number,
        score: Number,
        oversText: String,
        player: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        playerName: { type: String, trim: true, default: '' }
      }
    ],
    recentBalls: [
      {
        over: Number,
        ballInOver: Number,
        striker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        nonStriker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        bowler: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        strikerName: { type: String, trim: true, default: '' },
        nonStrikerName: { type: String, trim: true, default: '' },
        bowlerName: { type: String, trim: true, default: '' },
        runsScored: { type: Number, default: 0 },
        extraType: { type: String, enum: ['NONE', 'WIDE', 'NO_BALL', 'BYE', 'LEG_BYE'], default: 'NONE' },
        extraRuns: { type: Number, default: 0 },
        totalDeliveryRuns: { type: Number, default: 0 },
        legalDelivery: { type: Boolean, default: true },
        strikeRotated: { type: Boolean, default: false },
        isWicket: { type: Boolean, default: false },
        wicketType: { type: String, default: '' },
        dismissedPlayer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        dismissedPlayerName: { type: String, trim: true, default: '' },
        prevStriker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        prevNonStriker: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        prevBowler: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        prevStrikerName: { type: String, trim: true, default: '' },
        prevNonStrikerName: { type: String, trim: true, default: '' },
        prevBowlerName: { type: String, trim: true, default: '' },
        milestoneReached: { type: Number, default: null },
        commentary: String,
        timestamp: { type: Date, default: Date.now }
      }
    ],
    isCompleted: { type: Boolean, default: false }
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchCode: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    title: {
      type: String,
      required: [true, 'Match title is required'],
      trim: true,
      maxlength: 160
    },
    tournament: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tournament',
      default: null
    },
    matchType: {
      type: String,
      enum: [
        'Individual',
        'Friendly',
        'League',
        'Tournament',
        'Knockout',
        'Quarter-Final',
        'Semi-Final',
        'Third-Place',
        'Final'
      ],
      default: 'Friendly'
    },
    tournamentStage: {
      type: String,
      trim: true,
      default: ''
    },
    matchNumber: {
      type: Number,
      default: null
    },
    isIndividual: {
      type: Boolean,
      default: false
    },
    ballType: {
      type: String,
      enum: ['Tennis Ball', 'Leather Ball'],
      default: 'Tennis Ball'
    },
    oversPerSide: {
      type: Number,
      required: true,
      min: 1,
      max: 50,
      default: 10
    },
    playingXISize: {
      type: Number,
      required: true,
      min: 1,
      max: 11,
      default: 11
    },
    requireVerifiedPlayers: {
      type: Boolean,
      default: true
    },
    requireAdminVerifiedPlayers: {
      type: Boolean,
      default: false
    },
    venue: {
      type: String,
      trim: true,
      default: 'Local Ground'
    },
    scheduledAt: {
      type: Date,
      required: true
    },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    umpires: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    captains: {
      teamA: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      teamB: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
    },
    viceCaptains: {
      teamA: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      teamB: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
    },
    teamA: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      default: null
    },
    teamB: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      default: null
    },
    teamAName: {
      type: String,
      trim: true,
      default: ''
    },
    teamBName: {
      type: String,
      trim: true,
      default: ''
    },
    individualRoster: {
      teamA: [
        {
          user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
          name: { type: String, trim: true }
        }
      ],
      teamB: [
        {
          user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
          name: { type: String, trim: true }
        }
      ]
    },
    squads: {
      teamA: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      teamB: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
    },
    playingXI: {
      teamA: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      teamB: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
    },
    squadHistory: [
      {
        team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team' },
        player: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        action: String,
        performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: String,
        isOverride: { type: Boolean, default: false },
        timestamp: { type: Date, default: Date.now }
      }
    ],
    toss: {
      winner: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
      winnerSide: { type: String, enum: ['teamA', 'teamB', null], default: null },
      winnerName: { type: String, trim: true, default: '' },
      decision: { type: String, enum: ['Bat', 'Bowl'] }
    },
    status: {
      type: String,
      enum: MATCH_STATUSES,
      default: 'Scheduled'
    },
    statusReason: {
      type: String,
      trim: true
    },
    currentInnings: {
      type: Number,
      default: 1
    },
    innings: [inningsSchema],
    result: {
      winnerTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
      winnerSide: { type: String, enum: ['teamA', 'teamB', null], default: null },
      winnerName: { type: String, trim: true, default: '' },
      isTie: { type: Boolean, default: false },
      summary: { type: String, trim: true },
      margin: { type: String, trim: true }
    },
    awards: {
      playerOfTheMatch: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      bestPlayer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      bestBatsman: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      bestBowler: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      mvp: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
    },
    startApproval: {
      status: {
        type: String,
        enum: ['Not Requested', 'Pending', 'Approved', 'Rejected'],
        default: 'Not Requested'
      },
      requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      requestedAt: { type: Date, default: null },
      requestNote: { type: String, trim: true, default: '' },
      pendingStartPayload: { type: mongoose.Schema.Types.Mixed, default: null },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      rejectionReason: { type: String, trim: true, default: '' }
    },
    milestones: [
      {
        player: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
        playerName: { type: String, trim: true, default: '' },
        milestone: { type: Number, enum: [50, 100, 150, 200], required: true },
        runs: { type: Number, required: true },
        balls: { type: Number, default: 0 },
        fours: { type: Number, default: 0 },
        sixes: { type: Number, default: 0 },
        inningsNumber: { type: Number, default: 1 },
        message: { type: String, trim: true },
        achievedAt: { type: Date, default: Date.now }
      }
    ],
    statsApplied: {
      type: Boolean,
      default: false
    },
    correctionHistory: [
      {
        correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        reason: { type: String, required: true },
        summary: { type: String, required: true },
        previousSnapshot: { type: mongoose.Schema.Types.Mixed },
        newSnapshot: { type: mongoose.Schema.Types.Mixed },
        timestamp: { type: Date, default: Date.now }
      }
    ],
    deletedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

matchSchema.index({ status: 1, scheduledAt: -1 });
matchSchema.index({ teamA: 1, teamB: 1 });
matchSchema.index({ tournament: 1, scheduledAt: 1 });
matchSchema.index({ organizer: 1 });
matchSchema.index({ deletedAt: 1 });

const Match = mongoose.models.Match || mongoose.model('Match', matchSchema);
Match.STATUSES = MATCH_STATUSES;

module.exports = Match;
