const mongoose = require('mongoose');

const TRANSACTION_TYPES = [
  'INITIAL_ALLOCATION',
  'PURSE_ADJUSTMENT',
  'PLAYER_SALE',
  'REVERSAL'
];

const virtualCoinTransactionSchema = new mongoose.Schema(
  {
    auction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Auction',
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
      default: null
    },
    transactionType: {
      type: String,
      enum: TRANSACTION_TYPES,
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    balanceBefore: {
      type: Number,
      required: true,
      min: 0
    },
    balanceAfter: {
      type: Number,
      required: true,
      min: 0
    },
    relatedBid: {
      amount: Number,
      bidder: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      bidVersion: Number,
      placedAt: Date
    },
    description: {
      type: String,
      trim: true
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  { timestamps: true }
);

// Prevent duplicate settlement transactions for the same player in an auction
virtualCoinTransactionSchema.index(
  { auction: 1, player: 1, transactionType: 1 },
  {
    unique: true,
    partialFilterExpression: { transactionType: 'PLAYER_SALE' }
  }
);
virtualCoinTransactionSchema.index({ auction: 1, createdAt: -1 });
virtualCoinTransactionSchema.index({ team: 1, auction: 1 });

const VirtualCoinTransaction =
  mongoose.models.VirtualCoinTransaction ||
  mongoose.model('VirtualCoinTransaction', virtualCoinTransactionSchema);
VirtualCoinTransaction.TYPES = TRANSACTION_TYPES;

module.exports = VirtualCoinTransaction;
