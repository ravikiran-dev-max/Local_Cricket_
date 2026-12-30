const crypto = require('crypto');
const Auction = require('../models/Auction');
const AuctionPurse = require('../models/AuctionPurse');
const Team = require('../models/Team');
const Player = require('../models/Player');
const VirtualCoinTransaction = require('../models/VirtualCoinTransaction');
const { runInTransaction } = require('./transactionHelper');
const { getSocketIO, createNotification } = require('./notificationService');

// Per-auction async mutex queue & timer maps to serialize rapid bids & timers cleanly
const auctionLocks = new Map();
const auctionTimers = new Map();
const autoAdvanceTimers = new Map();

function withAuctionLock(auctionId, fn) {
  const key = String(auctionId);
  const prev = auctionLocks.get(key) || Promise.resolve();
  const next = prev.then(
    () => fn(),
    () => fn()
  );
  auctionLocks.set(
    key,
    next.catch(() => {})
  );
  return next;
}

function clearAuctionTimer(auctionId) {
  const key = String(auctionId);
  const handle = auctionTimers.get(key);
  if (handle) {
    clearInterval(handle);
    auctionTimers.delete(key);
  }
  const advHandle = autoAdvanceTimers.get(key);
  if (advHandle) {
    clearTimeout(advHandle);
    autoAdvanceTimers.delete(key);
  }
}

function clearAllAuctionTimers() {
  for (const key of [...auctionTimers.keys()]) {
    clearAuctionTimer(key);
  }
  for (const key of [...autoAdvanceTimers.keys()]) {
    const h = autoAdvanceTimers.get(key);
    if (h) clearTimeout(h);
    autoAdvanceTimers.delete(key);
  }
}

function generateRandomCategoryOrder() {
  const coreRoles = ['Batsman', 'All-Rounder', 'Bowler'];
  for (let i = coreRoles.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = coreRoles[i];
    coreRoles[i] = coreRoles[j];
    coreRoles[j] = tmp;
  }
  return [...coreRoles, 'Wicket-Keeper', 'Marquee', 'General'];
}

function getHammerStage(remainingSeconds, totalSeconds) {
  if (remainingSeconds <= 0) return 'HAMMER_DOWN';
  if (remainingSeconds === 1) return 'GOING_TWICE';
  if (remainingSeconds <= Math.min(3, Math.max(2, Math.floor((totalSeconds || 15) / 3)))) {
    return 'GOING_ONCE';
  }
  return 'OPEN';
}

function emitToAuction(auctionId, event, payload) {
  const io = getSocketIO();
  if (!io) return;
  io.to(`auction:${String(auctionId)}`).emit(event, payload);
}

async function buildPublicAuctionState(auctionId) {
  const auction = await Auction.findById(auctionId)
    .populate('tournament', 'name tournamentCode')
    .populate('organizer', 'fullName')
    .populate('teams.team', 'name shortName logo teamCode city owner players')
    .populate('playerPool.player', 'fullName verificationStatus')
    .populate('playerPool.soldToTeam', 'name shortName logo')
    .populate('currentLot.player', 'fullName')
    .populate('currentLot.highestBidTeam', 'name shortName logo')
    .populate('bids.team', 'name shortName')
    .populate('bids.player', 'fullName')
    .lean();

  if (!auction) return null;

  const purses = await AuctionPurse.find({ auction: auctionId })
    .populate('team', 'name shortName logo owner players')
    .populate('playersBought.player', 'fullName')
    .lean();

  const playerIds = auction.playerPool.map((p) => p.player?._id || p.player).filter(Boolean);
  const playerProfiles = await Player.find({ user: { $in: playerIds } })
    .select('user playerCode playingRole battingStyle bowlingStyle location profilePhoto stats awards appreciations isOverseas')
    .lean();
  const profileMap = new Map(playerProfiles.map((p) => [String(p.user), p]));

  const enrichedPool = auction.playerPool.map((entry) => {
    const uid = String(entry.player?._id || entry.player);
    return {
      ...entry,
      profile: profileMap.get(uid) || null
    };
  });

  const enrichedPurses = purses.map((purse) => ({
    ...purse,
    playersBought: (purse.playersBought || []).map((b) => {
      const uid = String(b.player?._id || b.player);
      return {
        ...b,
        profile: profileMap.get(uid) || null
      };
    })
  }));

  const currentPlayerUid = auction.currentLot?.player
    ? String(auction.currentLot.player._id || auction.currentLot.player)
    : null;

  const timerRemainingSeconds = auction.currentLot?.timerEndsAt
    ? Math.max(0, Math.ceil((new Date(auction.currentLot.timerEndsAt).getTime() - Date.now()) / 1000))
    : auction.currentLot?.remainingWhenPausedSeconds || 0;

  return {
    ...auction,
    playerPool: enrichedPool,
    currentLot: {
      ...auction.currentLot,
      profile: currentPlayerUid ? profileMap.get(currentPlayerUid) || null : null,
      timerRemainingSeconds,
      hammerStage: getHammerStage(timerRemainingSeconds, auction.countdownSeconds)
    },
    purses: enrichedPurses,
    recentBids: (auction.bids || []).slice(-25).reverse()
  };
}

async function pickNextRandomPlayerEntry(auction) {
  const eligible = (auction.playerPool || []).filter((p) =>
    ['Registered', 'Available', 'Re-auction Eligible'].includes(p.status)
  );
  if (eligible.length === 0) return null;

  const userIds = eligible.map((e) => e.player);
  const profiles = await Player.find({ user: { $in: userIds } }).select('user playingRole').lean();
  const roleMap = new Map(profiles.map((p) => [String(p.user), p.playingRole]));

  const order =
    Array.isArray(auction.randomCategoryOrder) && auction.randomCategoryOrder.length > 0
      ? auction.randomCategoryOrder
      : generateRandomCategoryOrder();

  // Check each role category in the randomized Batsman / All-Rounder / Bowler order
  for (const cat of order) {
    const catLower = cat.toLowerCase();
    const bucket = eligible.filter((entry) => {
      const pRole = String(roleMap.get(String(entry.player)) || '').toLowerCase();
      const eCat = String(entry.category || '').toLowerCase();
      return pRole === catLower || eCat === catLower;
    });
    if (bucket.length > 0) {
      const randomIndex = crypto.randomInt(0, bucket.length);
      return {
        entry: bucket[randomIndex],
        resolvedCategory: roleMap.get(String(bucket[randomIndex].player)) || bucket[randomIndex].category || cat
      };
    }
  }

  // Fallback to any remaining eligible player randomly
  const idx = crypto.randomInt(0, eligible.length);
  const picked = eligible[idx];
  return {
    entry: picked,
    resolvedCategory: roleMap.get(String(picked.player)) || picked.category || 'General'
  };
}

async function executeSelectNextRandomLot(auctionId) {
  const auction = await Auction.findById(auctionId);
  if (!auction || auction.status !== 'Live') return null;
  if (auction.currentLot?.status === 'Currently Bidding') return auction;

  if (!auction.randomCategoryOrder || auction.randomCategoryOrder.length === 0) {
    auction.randomCategoryOrder = generateRandomCategoryOrder();
  }

  const picked = await pickNextRandomPlayerEntry(auction);
  if (!picked) {
    if (auction.endSettings?.autoEndWhenPoolEmpty) {
      const prev = auction.status;
      auction.status = 'Completed';
      auction.currentLot.status = 'Idle';
      auction.currentLot.player = null;
      auction.currentLot.timerEndsAt = null;
      auction.statusHistory.push({
        previousStatus: prev,
        newStatus: 'Completed',
        changedBy: auction.organizer,
        reason: 'All auction pool players processed'
      });
      await auction.save();
      clearAuctionTimer(auctionId);
      emitToAuction(auctionId, 'auction:ended', {
        auctionId: String(auctionId),
        status: 'Completed'
      });
    }
    return null;
  }

  const poolEntry = picked.entry;
  if (poolEntry.status === 'Re-auction Eligible') {
    poolEntry.reAuctionCount = (poolEntry.reAuctionCount || 0) + 1;
  }
  poolEntry.status = 'Currently Bidding';

  const countdown = Math.min(30, Math.max(5, Number(auction.countdownSeconds) || 15));
  const timerEndsAt = new Date(Date.now() + countdown * 1000);
  auction.currentLot = {
    player: poolEntry.player,
    category: picked.resolvedCategory,
    basePrice: poolEntry.basePrice,
    currentBid: poolEntry.basePrice,
    highestBidTeam: null,
    highestBidderUser: null,
    bidVersion: (auction.currentLot?.bidVersion || 0) + 1,
    startedAt: new Date(),
    timerEndsAt,
    status: 'Currently Bidding'
  };

  await auction.save();
  startLotTimer(auctionId);

  const fullState = await buildPublicAuctionState(auctionId);
  emitToAuction(auctionId, 'auction:playerSelected', {
    auctionId: String(auctionId),
    currentLot: fullState.currentLot
  });
  emitToAuction(auctionId, 'auction:timerUpdated', {
    auctionId: String(auctionId),
    playerId: String(poolEntry.player),
    remainingSeconds: countdown,
    timerEndsAt,
    hammerStage: getHammerStage(countdown, countdown)
  });

  return fullState;
}

function scheduleAutoAdvance(auctionId, delayMs = 1500) {
  const key = String(auctionId);
  const prev = autoAdvanceTimers.get(key);
  if (prev) clearTimeout(prev);

  const t = setTimeout(() => {
    autoAdvanceTimers.delete(key);
    withAuctionLock(auctionId, () => executeSelectNextRandomLot(auctionId)).catch(() => {});
  }, delayMs);
  if (typeof t.unref === 'function') t.unref();
  autoAdvanceTimers.set(key, t);
}

async function executeSellCurrentLot({ auctionId, performedBy, allowAutoAdvance = false }) {
  const result = await runInTransaction(async (session) => {
    const auctionQuery = Auction.findById(auctionId);
    if (session) auctionQuery.session(session);
    const auction = await auctionQuery;

    if (!auction) {
      const err = new Error('Auction not found');
      err.statusCode = 404;
      throw err;
    }

    if (!['Live', 'Paused'].includes(auction.status)) {
      const err = new Error(`Cannot finalize sale while auction is ${auction.status}.`);
      err.statusCode = 400;
      throw err;
    }

    const lot = auction.currentLot;
    if (!lot || lot.status !== 'Currently Bidding' || !lot.player) {
      const err = new Error('No active player round to settle.');
      err.statusCode = 400;
      throw err;
    }

    if (!lot.highestBidTeam || lot.currentBid < lot.basePrice) {
      const err = new Error('No valid winning bid exists. Mark the player unsold instead.');
      err.statusCode = 400;
      throw err;
    }

    const playerId = lot.player;
    const winningTeamId = lot.highestBidTeam;
    const winningBid = lot.currentBid;

    const dupQuery = VirtualCoinTransaction.findOne({
      auction: auctionId,
      player: playerId,
      transactionType: 'PLAYER_SALE'
    });
    if (session) dupQuery.session(session);
    const existingSaleTx = await dupQuery;
    if (existingSaleTx) {
      const err = new Error('Duplicate purchase prevented: player is already sold in this auction.');
      err.statusCode = 409;
      throw err;
    }

    const purseBeforeQuery = AuctionPurse.findOne({ auction: auctionId, team: winningTeamId });
    if (session) purseBeforeQuery.session(session);
    const purseBefore = await purseBeforeQuery;

    if (!purseBefore) {
      const err = new Error('Winning team purse record not found.');
      err.statusCode = 400;
      throw err;
    }

    if (purseBefore.remainingCoins < winningBid) {
      const err = new Error('Insufficient virtual coin balance to settle winning bid.');
      err.statusCode = 400;
      throw err;
    }

    if (purseBefore.playersBought.length >= auction.maxSquadSize) {
      const err = new Error('Winning team has reached maximum squad size.');
      err.statusCode = 400;
      throw err;
    }

    const alreadyInPurse = purseBefore.playersBought.some(
      (b) => String(b.player) === String(playerId)
    );
    if (alreadyInPurse) {
      const err = new Error('Duplicate purchase prevented: player already assigned to team squad.');
      err.statusCode = 409;
      throw err;
    }

    const soldAt = new Date();
    const updatedAuction = await Auction.findOneAndUpdate(
      {
        _id: auctionId,
        'currentLot.status': 'Currently Bidding',
        'currentLot.player': playerId,
        playerPool: {
          $elemMatch: {
            player: playerId,
            status: 'Currently Bidding'
          }
        }
      },
      {
        $set: {
          'playerPool.$.status': 'Sold',
          'playerPool.$.soldToTeam': winningTeamId,
          'playerPool.$.soldPrice': winningBid,
          'playerPool.$.soldAt': soldAt,
          'currentLot.status': 'Idle',
          'currentLot.player': null,
          'currentLot.category': '',
          'currentLot.basePrice': 0,
          'currentLot.currentBid': 0,
          'currentLot.highestBidTeam': null,
          'currentLot.highestBidderUser': null,
          'currentLot.timerEndsAt': null
        }
      },
      { new: true, session: session || undefined }
    );

    if (!updatedAuction) {
      const err = new Error('Sale conflict: player lot was already settled or modified.');
      err.statusCode = 409;
      throw err;
    }

    const updatedPurse = await AuctionPurse.findOneAndUpdate(
      {
        _id: purseBefore._id,
        remainingCoins: { $gte: winningBid }
      },
      {
        $inc: {
          remainingCoins: -winningBid,
          totalSpent: winningBid
        },
        $push: {
          playersBought: {
            player: playerId,
            price: winningBid,
            boughtAt: soldAt
          }
        }
      },
      { new: true, session: session || undefined }
    );

    if (!updatedPurse) {
      const err = new Error('Insufficient virtual coin balance to settle winning bid.');
      err.statusCode = 400;
      throw err;
    }

    // Immediately add bought player to their winning Team roster & Player.teams
    const updatedTeam = await Team.findOneAndUpdate(
      { _id: winningTeamId },
      { $addToSet: { players: playerId } },
      { new: true, session: session || undefined }
    ).select('name shortName owner players');

    await Player.updateOne(
      { user: playerId },
      { $addToSet: { teams: winningTeamId } },
      { session: session || undefined }
    );

    const lastBid = (auction.bids || [])
      .slice()
      .reverse()
      .find((b) => String(b.player) === String(playerId) && String(b.team) === String(winningTeamId));

    const [transaction] = await VirtualCoinTransaction.create(
      [
        {
          auction: auctionId,
          team: winningTeamId,
          player: playerId,
          transactionType: 'PLAYER_SALE',
          amount: winningBid,
          balanceBefore: purseBefore.remainingCoins,
          balanceAfter: updatedPurse.remainingCoins,
          relatedBid: lastBid
            ? {
                amount: lastBid.amount,
                bidder: lastBid.bidder,
                bidVersion: lastBid.bidVersion,
                placedAt: lastBid.placedAt
              }
            : undefined,
          description: `Sold player in ${auction.name} for ${winningBid} virtual coins`,
          performedBy: performedBy || auction.organizer
        }
      ],
      { session: session || undefined }
    );

    return {
      auction: updatedAuction,
      purse: updatedPurse,
      teamDoc: updatedTeam,
      transaction,
      playerId,
      winningTeamId,
      winningBid
    };
  });

  clearAuctionTimer(auctionId);

  const playerDoc = await Player.findOne({ user: result.playerId }).select('fullName playerCode playingRole');
  const teamDoc = result.teamDoc;

  emitToAuction(auctionId, 'auction:playerSold', {
    auctionId: String(auctionId),
    playerId: String(result.playerId),
    playerName: playerDoc?.fullName || 'Player',
    playingRole: playerDoc?.playingRole || '',
    teamId: String(result.winningTeamId),
    teamName: teamDoc?.name || 'Team',
    soldPrice: result.winningBid,
    transactionId: result.transaction._id
  });
  emitToAuction(auctionId, 'auction:purseUpdated', {
    auctionId: String(auctionId),
    teamId: String(result.winningTeamId),
    remainingCoins: result.purse.remainingCoins,
    totalSpent: result.purse.totalSpent
  });
  emitToAuction(auctionId, 'auction:squadUpdated', {
    auctionId: String(auctionId),
    teamId: String(result.winningTeamId),
    playersBought: result.purse.playersBought,
    teamRosterIds: teamDoc?.players || []
  });

  await createNotification({
    recipient: result.playerId,
    type: 'AUCTION_PLAYER_SOLD',
    title: 'Auction Player Sold!',
    message: `Congratulations! You were bought by ${teamDoc?.name || 'a team'} for ${result.winningBid} virtual coins and added to their squad.`,
    entityType: 'Auction',
    entityId: auctionId,
    actionUrl: `/teams/${result.winningTeamId}`
  });

  if (teamDoc?.owner) {
    await createNotification({
      recipient: teamDoc.owner,
      type: 'AUCTION_PLAYER_SOLD',
      title: `Acquired ${playerDoc?.fullName || 'Player'}`,
      message: `${teamDoc.name} acquired ${playerDoc?.fullName || 'player'} for ${result.winningBid} virtual coins. Added immediately to team squad.`,
      entityType: 'Auction',
      entityId: auctionId,
      actionUrl: `/teams/${teamDoc._id}`
    });
  }

  if (allowAutoAdvance && result.auction.autoAdvanceLots && result.auction.status === 'Live') {
    scheduleAutoAdvance(auctionId);
  }

  return result;
}

async function executeMarkUnsold({ auctionId, allowAutoAdvance = false }) {
  const auction = await Auction.findById(auctionId);
  if (!auction) {
    const err = new Error('Auction not found');
    err.statusCode = 404;
    throw err;
  }

  const lot = auction.currentLot;
  if (!lot || lot.status !== 'Currently Bidding' || !lot.player) {
    const err = new Error('No active player round to mark unsold.');
    err.statusCode = 400;
    throw err;
  }

  const poolEntry = auction.playerPool.find((p) => String(p.player) === String(lot.player));
  const canReAuction =
    auction.reAuctionRules?.allowed &&
    (poolEntry?.reAuctionCount || 0) < (auction.reAuctionRules?.maxRounds ?? 1);

  if (poolEntry) {
    poolEntry.status = canReAuction ? 'Re-auction Eligible' : 'Unsold';
    if (canReAuction && auction.reAuctionRules?.basePriceDiscountPercent > 0) {
      const discount = auction.reAuctionRules.basePriceDiscountPercent / 100;
      poolEntry.basePrice = Math.max(
        auction.minPlayerBasePrice,
        Math.floor(poolEntry.basePrice * (1 - discount))
      );
    }
  }

  const unsoldPlayerId = lot.player;
  auction.currentLot = {
    player: null,
    category: '',
    basePrice: 0,
    currentBid: 0,
    highestBidTeam: null,
    highestBidderUser: null,
    bidVersion: (lot.bidVersion || 0) + 1,
    timerEndsAt: null,
    status: 'Idle'
  };

  await auction.save();
  clearAuctionTimer(auctionId);

  emitToAuction(auctionId, 'auction:playerUnsold', {
    auctionId: String(auctionId),
    playerId: String(unsoldPlayerId),
    reAuctionEligible: Boolean(canReAuction)
  });

  await createNotification({
    recipient: unsoldPlayerId,
    type: 'AUCTION_PLAYER_UNSOLD',
    title: 'Auction Round Result',
    message: canReAuction
      ? 'Your auction lot went unsold and is eligible for re-auction.'
      : 'Your auction lot went unsold.',
    entityType: 'Auction',
    entityId: auctionId,
    actionUrl: `/auctions/${auctionId}`
  });

  if (allowAutoAdvance && auction.autoAdvanceLots && auction.status === 'Live') {
    scheduleAutoAdvance(auctionId);
  }

  return auction;
}

function startLotTimer(auctionId) {
  const key = String(auctionId);
  const existing = auctionTimers.get(key);
  if (existing) {
    clearInterval(existing);
    auctionTimers.delete(key);
  }

  const interval = setInterval(async () => {
    try {
      const auction = await Auction.findById(auctionId).select('status countdownSeconds currentLot');
      if (
        !auction ||
        auction.status !== 'Live' ||
        auction.currentLot?.status !== 'Currently Bidding' ||
        !auction.currentLot.timerEndsAt
      ) {
        clearAuctionTimer(auctionId);
        return;
      }

      const remainingSeconds = Math.max(
        0,
        Math.ceil((auction.currentLot.timerEndsAt.getTime() - Date.now()) / 1000)
      );

      emitToAuction(auctionId, 'auction:timerUpdated', {
        auctionId: key,
        playerId: auction.currentLot.player,
        remainingSeconds,
        timerEndsAt: auction.currentLot.timerEndsAt,
        hammerStage: getHammerStage(remainingSeconds, auction.countdownSeconds)
      });

      if (remainingSeconds <= 0) {
        const handle = auctionTimers.get(key);
        if (handle) {
          clearInterval(handle);
          auctionTimers.delete(key);
        }

        // Auto-hammer on countdown reaching 0s inside mutex lock
        await withAuctionLock(auctionId, async () => {
          const fresh = await Auction.findById(auctionId);
          if (
            !fresh ||
            fresh.status !== 'Live' ||
            fresh.currentLot?.status !== 'Currently Bidding' ||
            !fresh.currentLot.timerEndsAt ||
            fresh.currentLot.timerEndsAt.getTime() > Date.now() + 250
          ) {
            return;
          }
          if (fresh.currentLot.highestBidTeam && fresh.currentLot.currentBid >= fresh.currentLot.basePrice) {
            await executeSellCurrentLot({
              auctionId,
              performedBy: fresh.organizer,
              allowAutoAdvance: true
            });
          } else {
            await executeMarkUnsold({
              auctionId,
              allowAutoAdvance: true
            });
          }
        });
      }
    } catch {
      const handle = auctionTimers.get(key);
      if (handle) {
        clearInterval(handle);
        auctionTimers.delete(key);
      }
    }
  }, 1000);

  if (typeof interval.unref === 'function') {
    interval.unref();
  }
  auctionTimers.set(key, interval);
}

async function placeBid({ auctionId, teamId, bidderUser, amount }) {
  return withAuctionLock(auctionId, async () => {
    const auction = await Auction.findById(auctionId);
    if (!auction) {
      const err = new Error('Auction not found');
      err.statusCode = 404;
      throw err;
    }

    if (auction.status !== 'Live') {
      const err = new Error(`Auction is currently ${auction.status}. Bidding is not active.`);
      err.statusCode = 400;
      throw err;
    }

    const lot = auction.currentLot;
    if (!lot || lot.status !== 'Currently Bidding' || !lot.player) {
      const err = new Error('No player is currently open for bidding.');
      err.statusCode = 400;
      throw err;
    }

    const poolEntry = auction.playerPool.find((p) => String(p.player) === String(lot.player));
    if (!poolEntry || poolEntry.status !== 'Currently Bidding') {
      const err = new Error('Player is no longer eligible for bidding in this round.');
      err.statusCode = 400;
      throw err;
    }

    if (lot.highestBidTeam && String(lot.highestBidTeam) === String(teamId)) {
      const err = new Error('Your team already holds the highest bid for this player.');
      err.statusCode = 400;
      throw err;
    }

    const minRequired = lot.highestBidTeam
      ? lot.currentBid + auction.minBidIncrement
      : lot.basePrice;

    const numericAmount = amount !== undefined && amount !== null ? Number(amount) : minRequired;
    if (!Number.isFinite(numericAmount) || numericAmount < 0 || !Number.isInteger(numericAmount)) {
      const err = new Error('Bid amount must be a valid whole number of virtual coins.');
      err.statusCode = 400;
      throw err;
    }

    if (numericAmount < minRequired) {
      emitToAuction(auctionId, 'auction:bidRejected', {
        teamId,
        reason: `Bid must be at least ${minRequired} virtual coins.`
      });
      const err = new Error(`Minimum allowed bid is ${minRequired} virtual coins.`);
      err.statusCode = 400;
      throw err;
    }

    const purse = await AuctionPurse.findOne({ auction: auctionId, team: teamId });
    if (!purse) {
      const err = new Error('Team virtual purse is not initialized for this auction.');
      err.statusCode = 400;
      throw err;
    }

    if (purse.remainingCoins < numericAmount) {
      emitToAuction(auctionId, 'auction:bidRejected', {
        teamId,
        reason: 'Insufficient virtual coin balance in team purse.'
      });
      const err = new Error(
        `Bid of ${numericAmount} exceeds available purse (${purse.remainingCoins} coins).`
      );
      err.statusCode = 400;
      throw err;
    }

    if (purse.playersBought.length >= auction.maxSquadSize) {
      const err = new Error(`Team has reached maximum squad limit (${auction.maxSquadSize}).`);
      err.statusCode = 400;
      throw err;
    }

    const playerProfile = await Player.findOne({ user: lot.player }).select('isOverseas');
    if (auction.maxOverseasPlayers > 0 && playerProfile?.isOverseas) {
      const boughtIds = purse.playersBought.map((b) => b.player);
      const overseasCount = await Player.countDocuments({
        user: { $in: boughtIds },
        isOverseas: true
      });
      if (overseasCount >= auction.maxOverseasPlayers) {
        const err = new Error(
          `Team has reached maximum overseas player limit (${auction.maxOverseasPlayers}).`
        );
        err.statusCode = 400;
        throw err;
      }
    }

    const countdown = Math.min(30, Math.max(5, Number(auction.countdownSeconds) || 15));
    const newVersion = (lot.bidVersion || 0) + 1;
    const newTimerEndsAt = new Date(Date.now() + countdown * 1000);
    const bidRecord = {
      player: lot.player,
      team: teamId,
      bidder: bidderUser._id,
      amount: numericAmount,
      bidVersion: newVersion,
      placedAt: new Date()
    };

    const updatedAuction = await Auction.findOneAndUpdate(
      {
        _id: auctionId,
        status: 'Live',
        'currentLot.status': 'Currently Bidding',
        'currentLot.player': lot.player,
        'currentLot.bidVersion': lot.bidVersion
      },
      {
        $set: {
          'currentLot.currentBid': numericAmount,
          'currentLot.highestBidTeam': teamId,
          'currentLot.highestBidderUser': bidderUser._id,
          'currentLot.bidVersion': newVersion,
          'currentLot.timerEndsAt': newTimerEndsAt
        },
        $push: { bids: bidRecord }
      },
      { new: true }
    );

    if (!updatedAuction) {
      emitToAuction(auctionId, 'auction:bidRejected', {
        teamId,
        reason: 'Simultaneous bid conflict: round state changed.'
      });
      const err = new Error('Bid conflict detected due to simultaneous bidding. Please retry.');
      err.statusCode = 409;
      throw err;
    }

    const teamDoc = await Team.findById(teamId).select('name shortName');
    const eventPayload = {
      auctionId: String(auctionId),
      playerId: String(lot.player),
      teamId: String(teamId),
      teamName: teamDoc?.name || 'Team',
      teamShortName: teamDoc?.shortName || '',
      amount: numericAmount,
      bidVersion: newVersion,
      timerEndsAt: newTimerEndsAt
    };

    emitToAuction(auctionId, 'auction:bidPlaced', eventPayload);
    emitToAuction(auctionId, 'auction:bidAccepted', eventPayload);
    emitToAuction(auctionId, 'auction:timerUpdated', {
      auctionId: String(auctionId),
      playerId: String(lot.player),
      remainingSeconds: countdown,
      timerEndsAt: newTimerEndsAt,
      hammerStage: getHammerStage(countdown, countdown)
    });
    startLotTimer(auctionId);

    return {
      auction: updatedAuction,
      bid: bidRecord
    };
  });
}

async function selectNextRandomLot(auctionId) {
  return withAuctionLock(auctionId, () => executeSelectNextRandomLot(auctionId));
}

async function sellCurrentLot({ auctionId, performedBy, allowAutoAdvance = false }) {
  return withAuctionLock(auctionId, () =>
    executeSellCurrentLot({ auctionId, performedBy, allowAutoAdvance })
  );
}

async function markCurrentLotUnsold({ auctionId, allowAutoAdvance = false }) {
  return withAuctionLock(auctionId, () => executeMarkUnsold({ auctionId, allowAutoAdvance }));
}

module.exports = {
  withAuctionLock,
  clearAuctionTimer,
  clearAllAuctionTimers,
  generateRandomCategoryOrder,
  buildPublicAuctionState,
  emitToAuction,
  startLotTimer,
  placeBid,
  selectNextRandomLot,
  sellCurrentLot,
  markCurrentLotUnsold
};
