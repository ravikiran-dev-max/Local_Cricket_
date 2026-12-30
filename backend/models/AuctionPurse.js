const mongoose = require('mongoose');

const auctionPurseSchema = new mongoose.Schema(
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
    initialCoins: {
      type: Number,
      required: true,
      min: 0
    },
    remainingCoins: {
      type: Number,
      required: true,
      min: 0
    },
    totalSpent: {
      type: Number,
      default: 0,
      min: 0
    },
    playersBought: [
      {
        player: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        price: { type: Number, required: true, min: 0 },
        boughtAt: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

auctionPurseSchema.index({ auction: 1, team: 1 }, { unique: true });

const AuctionPurse =
  mongoose.models.AuctionPurse || mongoose.model('AuctionPurse', auctionPurseSchema);

module.exports = AuctionPurse;
