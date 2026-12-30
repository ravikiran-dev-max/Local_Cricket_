const mongoose = require('mongoose');

const AUCTION_STATUSES = [
  'Draft',
  'Registration Open',
  'Ready',
  'Live',
  'Paused',
  'Completed',
  'Suspended',
  'Canceled'
];

const AUCTION_PLAYER_STATES = [
  'Registered',
  'Available',
  'Currently Bidding',
  'Sold',
  'Unsold',
  'Re-auction Eligible',
  'Withdrawn'
];

const auctionSchema = new mongoose.Schema(
  {
    auctionCode: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    name: {
      type: String,
      required: [true, 'Auction name is required'],
      trim: true,
      maxlength: 160
    },
    tournament: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tournament',
      default: null
    },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    ballType: {
      type: String,
      enum: ['Tennis Ball', 'Leather Ball'],
      default: 'Tennis Ball'
    },
    participatingTeamsCount: {
      type: Number,
      required: true,
      min: 2,
      max: 64
    },
    playersPerTeam: {
      type: Number,
      required: true,
      min: 1,
      max: 40
    },
    minSquadSize: {
      type: Number,
      required: true,
      min: 1,
      max: 40
    },
    maxSquadSize: {
      type: Number,
      required: true,
      min: 1,
      max: 40
    },
    playingXISize: {
      type: Number,
      required: true,
      min: 2,
      max: 11,
      default: 11
    },
    startingPursePerTeam: {
      type: Number,
      required: true,
      min: 0
    },
    minPlayerBasePrice: {
      type: Number,
      required: true,
      min: 0
    },
    minBidIncrement: {
      type: Number,
      required: true,
      min: 1
    },
    countdownSeconds: {
      type: Number,
      required: true,
      min: 5,
      max: 30,
      default: 15
    },
    randomCategoryOrder: [{ type: String, trim: true }],
    autoAdvanceLots: {
      type: Boolean,
      default: false
    },
    maxOverseasPlayers: {
      type: Number,
      min: 0,
      default: 0
    },
    playerCategories: [
      {
        name: { type: String, required: true, trim: true },
        basePrice: { type: Number, required: true, min: 0 },
        maxPerTeam: { type: Number, min: 0, default: 0 }
      }
    ],
    registrationDeadline: {
      type: Date
    },
    maxPoolSize: {
      type: Number,
      min: 1,
      default: 200
    },
    reAuctionRules: {
      allowed: { type: Boolean, default: true },
      maxRounds: { type: Number, min: 0, max: 5, default: 1 },
      basePriceDiscountPercent: { type: Number, min: 0, max: 90, default: 0 }
    },
    scheduledStartTime: {
      type: Date
    },
    endSettings: {
      autoEndWhenPoolEmpty: { type: Boolean, default: false },
      endAt: { type: Date }
    },
    participationRules: {
      requireVerifiedPhone: { type: Boolean, default: false },
      requireAdminVerified: { type: Boolean, default: false },
      allowSelfRegistration: { type: Boolean, default: true }
    },
    teams: [
      {
        team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
        customPurse: { type: Number, min: 0 }
      }
    ],
    playerPool: [
      {
        player: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        category: { type: String, default: 'General' },
        basePrice: { type: Number, required: true, min: 0 },
        status: {
          type: String,
          enum: AUCTION_PLAYER_STATES,
          default: 'Registered'
        },
        reAuctionCount: { type: Number, default: 0 },
        soldToTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
        soldPrice: { type: Number, default: 0 },
        soldAt: { type: Date }
      }
    ],
    currentLot: {
      player: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      category: { type: String, default: '' },
      basePrice: { type: Number, default: 0 },
      currentBid: { type: Number, default: 0 },
      highestBidTeam: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', default: null },
      highestBidderUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      bidVersion: { type: Number, default: 0 },
      startedAt: { type: Date },
      timerEndsAt: { type: Date },
      remainingWhenPausedSeconds: { type: Number },
      status: { type: String, enum: ['Idle', 'Currently Bidding'], default: 'Idle' }
    },
    bids: [
      {
        player: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        team: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true },
        bidder: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        amount: { type: Number, required: true, min: 0 },
        bidVersion: { type: Number, required: true },
        placedAt: { type: Date, default: Date.now }
      }
    ],
    status: {
      type: String,
      enum: AUCTION_STATUSES,
      default: 'Draft'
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
    deletedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

auctionSchema.pre('validate', function validateAuctionConfig(next) {
  if (this.minSquadSize > this.maxSquadSize) {
    return next(new Error('Minimum squad size cannot exceed maximum squad size'));
  }
  if (this.playingXISize > this.maxSquadSize) {
    return next(new Error('Playing XI size cannot exceed maximum squad size'));
  }
  if (this.minBidIncrement <= 0) {
    return next(new Error('Minimum bid increment must be positive'));
  }
  if (this.startingPursePerTeam < 0) {
    return next(new Error('Starting purse per team cannot be negative'));
  }
  if (this.countdownSeconds < 5 || this.countdownSeconds > 30) {
    return next(new Error('Player bidding time must be between 5 and 30 seconds'));
  }
  return next();
});

auctionSchema.index({ status: 1, scheduledStartTime: -1 });
auctionSchema.index({ organizer: 1 });
auctionSchema.index({ tournament: 1 });

const Auction = mongoose.models.Auction || mongoose.model('Auction', auctionSchema);
Auction.STATUSES = AUCTION_STATUSES;
Auction.PLAYER_STATES = AUCTION_PLAYER_STATES;

module.exports = Auction;
