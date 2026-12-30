const Auction = require('../models/Auction');
const AuctionPurse = require('../models/AuctionPurse');
const Team = require('../models/Team');
const User = require('../models/User');
const Player = require('../models/Player');
const VirtualCoinTransaction = require('../models/VirtualCoinTransaction');
const { generateCode } = require('../utils/sequence');
const { buildSearchRegex } = require('../utils/sanitize');
const auctionEngine = require('../services/auctionEngine');
const { createNotification } = require('../services/notificationService');

function formatScheduledCountdownLabel(scheduledStartTime) {
  if (!scheduledStartTime) return '';
  const diffMs = new Date(scheduledStartTime).getTime() - Date.now();
  if (diffMs <= 0) return 'Starting shortly';
  const totalMins = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0) return `Starting in ${hours}h ${mins}m`;
  return `Starting in ${mins}m`;
}

exports.listAuctions = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const filter = { deletedAt: null };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.ballType) filter.ballType = req.query.ballType;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ name: rx }, { auctionCode: rx }];
    }

    const [auctions, total] = await Promise.all([
      Auction.find(filter)
        .populate('tournament', 'name tournamentCode')
        .populate('organizer', 'fullName')
        .populate('teams.team', 'name shortName logo')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Auction.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      auctions,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

exports.getAuctionById = async (req, res, next) => {
  try {
    const state = await auctionEngine.buildPublicAuctionState(req.params.id);
    if (!state) {
      return res.status(404).json({ success: false, message: 'Auction not found.' });
    }
    return res.json({ success: true, auction: state });
  } catch (err) {
    return next(err);
  }
};

exports.createAuction = async (req, res, next) => {
  try {
    const {
      name,
      tournamentId,
      ballType,
      participatingTeamsCount,
      playersPerTeam,
      minSquadSize,
      maxSquadSize,
      playingXISize,
      startingPursePerTeam,
      minPlayerBasePrice,
      minBidIncrement,
      countdownSeconds,
      maxOverseasPlayers,
      playerCategories,
      registrationDeadline,
      maxPoolSize,
      reAuctionRules,
      scheduledStartTime,
      endSettings,
      participationRules,
      teams
    } = req.body;

    if (Number(minSquadSize) > Number(maxSquadSize)) {
      return res.status(400).json({
        success: false,
        message: 'Minimum squad size cannot exceed maximum squad size.'
      });
    }
    if (Number(playingXISize) > Number(maxSquadSize)) {
      return res.status(400).json({
        success: false,
        message: 'Playing XI size cannot exceed maximum squad size.'
      });
    }
    if (Number(minBidIncrement) <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Minimum bid increment must be positive.'
      });
    }
    if (Number(startingPursePerTeam) < 0 || Number(minPlayerBasePrice) < 0) {
      return res.status(400).json({
        success: false,
        message: 'Virtual coin purse and base prices cannot be negative.'
      });
    }
    const parsedCountdown =
      countdownSeconds !== undefined && countdownSeconds !== '' ? Number(countdownSeconds) : 15;
    if (!Number.isFinite(parsedCountdown) || parsedCountdown < 5 || parsedCountdown > 30) {
      return res.status(400).json({
        success: false,
        message: 'Bidding countdown timer per player must be between 5 and 30 seconds.'
      });
    }
    const scheduledStart = scheduledStartTime ? new Date(scheduledStartTime) : undefined;
    if (scheduledStart && Number.isNaN(scheduledStart.getTime())) {
      return res.status(400).json({
        success: false,
        message: 'Invalid scheduled start time.'
      });
    }

    const auctionCode = await generateCode('auction', 'LC-AUC-');

    if (!req.user.hasRole('ORGANIZER') && !req.user.hasRole('SUPER_ADMIN')) {
      req.user.roles.push('ORGANIZER');
      await req.user.save();
    }

    const sanitizedTeams = [];
    if (Array.isArray(teams)) {
      for (const entry of teams) {
        const teamId = typeof entry === 'string' ? entry : entry.team || entry.teamId;
        const customPurse =
          entry && entry.customPurse !== undefined ? Number(entry.customPurse) : undefined;
        if (customPurse !== undefined && customPurse < 0) {
          return res.status(400).json({
            success: false,
            message: 'Individual team coin allocation cannot be negative.'
          });
        }
        if (teamId) {
          sanitizedTeams.push({ team: teamId, customPurse });
        }
      }
    }

    const auction = await Auction.create({
      auctionCode,
      name: name.trim(),
      tournament: tournamentId || null,
      organizer: req.user._id,
      ballType: ballType || 'Tennis Ball',
      participatingTeamsCount: Number(participatingTeamsCount) || 4,
      playersPerTeam: Number(playersPerTeam) || 15,
      minSquadSize: Number(minSquadSize) || 11,
      maxSquadSize: Number(maxSquadSize) || 15,
      playingXISize: Number(playingXISize) || 11,
      startingPursePerTeam: Number(startingPursePerTeam),
      minPlayerBasePrice: Number(minPlayerBasePrice),
      minBidIncrement: Number(minBidIncrement),
      countdownSeconds: Math.round(parsedCountdown),
      randomCategoryOrder: auctionEngine.generateRandomCategoryOrder(),
      autoAdvanceLots: Boolean(req.body.autoAdvanceLots),
      maxOverseasPlayers: Number(maxOverseasPlayers) || 0,
      playerCategories: Array.isArray(playerCategories) ? playerCategories : [],
      registrationDeadline: registrationDeadline ? new Date(registrationDeadline) : undefined,
      maxPoolSize: Number(maxPoolSize) || 200,
      reAuctionRules: reAuctionRules || { allowed: true, maxRounds: 1, basePriceDiscountPercent: 0 },
      scheduledStartTime: scheduledStart,
      endSettings: endSettings || { autoEndWhenPoolEmpty: false },
      participationRules: participationRules || {
        requireVerifiedPhone: false,
        requireAdminVerified: false,
        allowSelfRegistration: true
      },
      teams: sanitizedTeams,
      status: 'Registration Open'
    });

    for (const tEntry of sanitizedTeams) {
      const coins =
        tEntry.customPurse !== undefined ? tEntry.customPurse : auction.startingPursePerTeam;
      const purse = await AuctionPurse.create({
        auction: auction._id,
        team: tEntry.team,
        initialCoins: coins,
        remainingCoins: coins,
        totalSpent: 0
      });
      await VirtualCoinTransaction.create({
        auction: auction._id,
        team: tEntry.team,
        transactionType: 'INITIAL_ALLOCATION',
        amount: coins,
        balanceBefore: 0,
        balanceAfter: coins,
        description: `Initial virtual purse allocated for ${auction.name}`,
        performedBy: req.user._id
      });
      void purse;
    }

    if (sanitizedTeams.length > 0) {
      const countdownNote = formatScheduledCountdownLabel(auction.scheduledStartTime);
      const teamDocs = await Team.find({
        _id: { $in: sanitizedTeams.map((t) => t.team) }
      }).select('owner name');
      await Promise.all(
        teamDocs
          .filter((t) => t.owner)
          .map((t) =>
            createNotification({
              recipient: t.owner,
              type: 'SYSTEM_ANNOUNCEMENT',
              title: `Team Enrolled: ${auction.name}`,
              message: `${t.name} is registered for ${auction.name}${countdownNote ? ` (${countdownNote})` : ''}. Open your Team Bidding Desk anytime.`,
              entityType: 'Auction',
              entityId: auction._id,
              actionUrl: `/owner/auctions/${auction._id}/bid`
            })
          )
      );
    }

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.status(201).json({
      success: true,
      message: 'Customizable auction created successfully.',
      auction: fullState
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateAuction = async (req, res, next) => {
  try {
    const auction = req.auction;
    if (['Completed', 'Canceled'].includes(auction.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot edit auction while status is ${auction.status}.`
      });
    }

    const structuralKeys = [
      'name',
      'ballType',
      'participatingTeamsCount',
      'playersPerTeam',
      'minSquadSize',
      'maxSquadSize',
      'playingXISize',
      'startingPursePerTeam',
      'minPlayerBasePrice',
      'minBidIncrement',
      'maxOverseasPlayers',
      'playerCategories',
      'registrationDeadline',
      'maxPoolSize',
      'reAuctionRules',
      'scheduledStartTime',
      'endSettings',
      'participationRules',
      'status'
    ];
    if (auction.status === 'Live') {
      const triedStructural = structuralKeys.some((k) => req.body[k] !== undefined);
      if (triedStructural) {
        return res.status(400).json({
          success: false,
          message: 'Core configuration cannot be changed while Live. Only player bidding timer (5s–30s) and auto-advance can be tuned.'
        });
      }
    } else {
      for (const key of structuralKeys) {
        if (req.body[key] !== undefined) auction[key] = req.body[key];
      }
    }

    if (req.body.autoAdvanceLots !== undefined) {
      auction.autoAdvanceLots = Boolean(req.body.autoAdvanceLots);
    }
    if (req.body.countdownSeconds !== undefined) {
      const secs = Number(req.body.countdownSeconds);
      if (!Number.isFinite(secs) || secs < 5 || secs > 30) {
        return res.status(400).json({
          success: false,
          message: 'Bidding countdown timer per player must be between 5 and 30 seconds.'
        });
      }
      auction.countdownSeconds = Math.round(secs);
    }
    await auction.save();
    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.json({ success: true, message: 'Auction updated.', auction: fullState });
  } catch (err) {
    return next(err);
  }
};

exports.registerTeamInAuction = async (req, res, next) => {
  try {
    const auction = req.auction;
    const { teamId, customPurse } = req.body;

    const team = await Team.findOne({ _id: teamId, deletedAt: null });
    if (!team || team.accountStatus !== 'Active') {
      return res.status(400).json({
        success: false,
        message: 'Team not found or currently blocked/suspended.'
      });
    }

    const coins =
      customPurse !== undefined && customPurse !== null
        ? Number(customPurse)
        : auction.startingPursePerTeam;
    if (!Number.isFinite(coins) || coins < 0) {
      return res.status(400).json({
        success: false,
        message: 'Team coin allocation cannot be negative.'
      });
    }

    const existingTeam = auction.teams.find((t) => String(t.team) === String(team._id));
    if (!existingTeam) {
      if (auction.teams.length >= auction.participatingTeamsCount) {
        return res.status(400).json({
          success: false,
          message: `Maximum participating teams limit (${auction.participatingTeamsCount}) reached.`
        });
      }
      auction.teams.push({ team: team._id, customPurse: coins });
      await auction.save();

      await AuctionPurse.create({
        auction: auction._id,
        team: team._id,
        initialCoins: coins,
        remainingCoins: coins,
        totalSpent: 0
      });

      await VirtualCoinTransaction.create({
        auction: auction._id,
        team: team._id,
        transactionType: 'INITIAL_ALLOCATION',
        amount: coins,
        balanceBefore: 0,
        balanceAfter: coins,
        description: `Virtual purse allocated for ${team.name} in ${auction.name}`,
        performedBy: req.user._id
      });

      if (team.owner) {
        const countdownNote = formatScheduledCountdownLabel(auction.scheduledStartTime);
        await createNotification({
          recipient: team.owner,
          type: 'SYSTEM_ANNOUNCEMENT',
          title: `Team Registered in Auction: ${auction.name}`,
          message: `${team.name} has been registered with ${coins.toLocaleString()} virtual coins${countdownNote ? ` (${countdownNote})` : ''}.`,
          entityType: 'Auction',
          entityId: auction._id,
          actionUrl: `/owner/auctions/${auction._id}/bid`
        });
      }
    } else if (['Draft', 'Registration Open', 'Ready'].includes(auction.status)) {
      const purse = await AuctionPurse.findOne({ auction: auction._id, team: team._id });
      const prevCoins = purse ? purse.remainingCoins : 0;
      if (purse) {
        purse.initialCoins = coins;
        purse.remainingCoins = coins - purse.totalSpent;
        if (purse.remainingCoins < 0) {
          return res.status(400).json({
            success: false,
            message: 'New allocation cannot be less than coins already spent.'
          });
        }
        await purse.save();
        await VirtualCoinTransaction.create({
          auction: auction._id,
          team: team._id,
          transactionType: 'PURSE_ADJUSTMENT',
          amount: Math.abs(purse.remainingCoins - prevCoins),
          balanceBefore: prevCoins,
          balanceAfter: purse.remainingCoins,
          description: `Organizer adjusted purse for ${team.name}`,
          performedBy: req.user._id
        });
      }
      existingTeam.customPurse = coins;
      await auction.save();
    }

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.json({
      success: true,
      message: `${team.name} virtual purse configured (${coins} coins).`,
      auction: fullState
    });
  } catch (err) {
    return next(err);
  }
};

exports.registerMyTeamInAuction = async (req, res, next) => {
  try {
    const auction = await Auction.findById(req.params.id);
    if (!auction) {
      return res.status(404).json({ success: false, message: 'Auction not found.' });
    }
    if (!['Draft', 'Registration Open', 'Ready'].includes(auction.status)) {
      return res.status(400).json({
        success: false,
        message: `Team registration is closed (auction status: ${auction.status}).`
      });
    }
    const { teamId } = req.body;
    if (!teamId) {
      return res.status(400).json({ success: false, message: 'Team ID is required.' });
    }

    const team = await Team.findOne({ _id: teamId, deletedAt: null });
    if (!team || team.accountStatus !== 'Active') {
      return res.status(404).json({ success: false, message: 'Active team not found.' });
    }
    if (!team.owner || (!team.owner.equals(req.user._id) && !req.user.hasRole('SUPER_ADMIN'))) {
      return res.status(403).json({
        success: false,
        message: 'Only the team owner can enroll this team in an auction.'
      });
    }

    if (auction.teams.some((t) => String(t.team) === String(team._id))) {
      return res.status(409).json({
        success: false,
        message: `${team.name} is already registered in this auction.`
      });
    }
    if (auction.teams.length >= auction.participatingTeamsCount) {
      return res.status(400).json({
        success: false,
        message: `Maximum participating teams limit (${auction.participatingTeamsCount}) reached.`
      });
    }

    const coins = auction.startingPursePerTeam;
    auction.teams.push({ team: team._id, customPurse: coins });
    await auction.save();

    await AuctionPurse.create({
      auction: auction._id,
      team: team._id,
      initialCoins: coins,
      remainingCoins: coins,
      totalSpent: 0
    });

    await VirtualCoinTransaction.create({
      auction: auction._id,
      team: team._id,
      transactionType: 'INITIAL_ALLOCATION',
      amount: coins,
      balanceBefore: 0,
      balanceAfter: coins,
      description: `Initial virtual purse allocated for ${team.name} in ${auction.name}`,
      performedBy: req.user._id
    });

    const countdownNote = formatScheduledCountdownLabel(auction.scheduledStartTime);
    await createNotification({
      recipient: req.user._id,
      type: 'SYSTEM_ANNOUNCEMENT',
      title: `Team Desk Ready: ${auction.name}`,
      message: `${team.name} joined ${auction.name} with ${coins.toLocaleString()} virtual coins${countdownNote ? ` (${countdownNote})` : ''}.`,
      entityType: 'Auction',
      entityId: auction._id,
      actionUrl: `/owner/auctions/${auction._id}/bid`
    });

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.status(201).json({
      success: true,
      message: `${team.name} registered for ${auction.name}!`,
      auction: fullState
    });
  } catch (err) {
    return next(err);
  }
};

exports.registerPlayerInAuction = async (req, res, next) => {
  try {
    const auction = await Auction.findById(req.params.id);
    if (!auction) {
      return res.status(404).json({ success: false, message: 'Auction not found.' });
    }

    const isOrganizer =
      auction.organizer.equals(req.user._id) || req.user.hasRole('SUPER_ADMIN');
    const targetPlayerId = isOrganizer && req.body.playerId ? req.body.playerId : req.user._id;

    if (!isOrganizer && !auction.participationRules?.allowSelfRegistration) {
      return res.status(403).json({
        success: false,
        message: 'Only the organizer can add players to this auction.'
      });
    }

    if (
      !isOrganizer &&
      auction.registrationDeadline &&
      new Date() > new Date(auction.registrationDeadline)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Player registration deadline for this auction has passed.'
      });
    }

    if (auction.playerPool.length >= auction.maxPoolSize) {
      return res.status(400).json({
        success: false,
        message: `Auction player pool limit (${auction.maxPoolSize}) reached.`
      });
    }

    const user = await User.findById(targetPlayerId);
    if (!user || user.accountStatus !== 'Active') {
      return res.status(400).json({
        success: false,
        message: 'Player not found or account is blocked/suspended.'
      });
    }

    if (auction.participationRules?.requireVerifiedPhone && !user.phoneVerified) {
      return res.status(403).json({
        success: false,
        message: 'Verified mobile number is required to register for this auction.'
      });
    }
    if (auction.participationRules?.requireAdminVerified && user.verificationStatus !== 'Verified') {
      return res.status(403).json({
        success: false,
        message: 'Administrator verification is required for this auction.'
      });
    }

    if (auction.playerPool.some((p) => String(p.player) === String(user._id))) {
      return res.status(409).json({
        success: false,
        message: 'Player is already registered in this auction pool.'
      });
    }

    const requestedBasePrice =
      req.body.basePrice !== undefined
        ? Number(req.body.basePrice)
        : auction.minPlayerBasePrice;
    if (requestedBasePrice < auction.minPlayerBasePrice) {
      return res.status(400).json({
        success: false,
        message: `Base price cannot be less than auction minimum (${auction.minPlayerBasePrice} coins).`
      });
    }

    const profile = await Player.findOne({ user: user._id }).select('playingRole');
    auction.playerPool.push({
      player: user._id,
      category: req.body.category || profile?.playingRole || 'General',
      basePrice: requestedBasePrice,
      status: isOrganizer ? 'Available' : 'Registered'
    });
    await auction.save();

    const countdownNote = formatScheduledCountdownLabel(auction.scheduledStartTime);
    await createNotification({
      recipient: user._id,
      type: 'SYSTEM_ANNOUNCEMENT',
      title: `Registered in Auction: ${auction.name}`,
      message: `You are entered in ${auction.name} (Base Price: ${requestedBasePrice.toLocaleString()} coins)${countdownNote ? ` — ${countdownNote}` : ''}.`,
      entityType: 'Auction',
      entityId: auction._id,
      actionUrl: `/auctions/${auction._id}`
    });

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.status(201).json({
      success: true,
      message: `${user.fullName} added to auction pool.`,
      auction: fullState
    });
  } catch (err) {
    return next(err);
  }
};

exports.updatePoolPlayerStatus = async (req, res, next) => {
  try {
    const auction = req.auction;
    const { playerId } = req.params;
    const { status, basePrice } = req.body;

    if (!Auction.PLAYER_STATES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid player auction state.' });
    }

    const entry = auction.playerPool.find((p) => String(p.player) === String(playerId));
    if (!entry) {
      return res.status(404).json({ success: false, message: 'Player not found in auction pool.' });
    }

    if (entry.status === 'Sold' && status !== 'Sold') {
      return res.status(400).json({
        success: false,
        message: 'Sold player status cannot be altered directly without transaction reversal.'
      });
    }

    entry.status = status;
    if (basePrice !== undefined && Number(basePrice) >= auction.minPlayerBasePrice) {
      entry.basePrice = Number(basePrice);
    }
    await auction.save();

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.json({ success: true, message: 'Player auction state updated.', auction: fullState });
  } catch (err) {
    return next(err);
  }
};

exports.startAuction = async (req, res, next) => {
  try {
    const auction = req.auction;
    if (['Canceled', 'Suspended', 'Completed'].includes(auction.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot start auction while status is ${auction.status}.`
      });
    }

    const prevStatus = auction.status;
    auction.status = 'Live';
    if (!auction.randomCategoryOrder || auction.randomCategoryOrder.length === 0) {
      auction.randomCategoryOrder = auctionEngine.generateRandomCategoryOrder();
    }
    if (req.body?.autoAdvanceLots !== undefined) {
      auction.autoAdvanceLots = Boolean(req.body.autoAdvanceLots);
    }
    auction.statusHistory.push({
      previousStatus: prevStatus,
      newStatus: 'Live',
      changedBy: req.user._id,
      reason: 'Auction started by organizer'
    });
    await auction.save();

    auctionEngine.emitToAuction(auction._id, 'auction:started', {
      auctionId: String(auction._id),
      status: 'Live',
      randomCategoryOrder: auction.randomCategoryOrder
    });

    const teams = await Team.find({ _id: { $in: auction.teams.map((t) => t.team) } }).select('owner');
    const notifyTargets = new Set(teams.filter((t) => t.owner).map((t) => String(t.owner)));
    for (const p of auction.playerPool || []) {
      if (p.player) notifyTargets.add(String(p.player));
    }

    await Promise.all(
      [...notifyTargets].map((recipient) =>
        createNotification({
          recipient,
          type: 'AUCTION_STARTED',
          title: `Auction Live: ${auction.name}`,
          message: `${auction.name} has started! Enter the live auction room now.`,
          entityType: 'Auction',
          entityId: auction._id,
          actionUrl: `/auctions/${auction._id}`
        })
      )
    );

    if (req.body?.autoSelectFirst) {
      await auctionEngine.selectNextRandomLot(auction._id);
    }

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.json({ success: true, message: 'Auction is now Live!', auction: fullState });
  } catch (err) {
    return next(err);
  }
};

exports.pauseAuction = async (req, res, next) => {
  try {
    const auction = req.auction;
    if (auction.status !== 'Live') {
      return res.status(400).json({ success: false, message: 'Only live auctions can be paused.' });
    }
    const prev = auction.status;
    auction.status = 'Paused';
    if (auction.currentLot?.timerEndsAt) {
      auction.currentLot.remainingWhenPausedSeconds = Math.max(
        0,
        Math.ceil((auction.currentLot.timerEndsAt.getTime() - Date.now()) / 1000)
      );
      auction.currentLot.timerEndsAt = null;
    }
    auction.statusHistory.push({
      previousStatus: prev,
      newStatus: 'Paused',
      changedBy: req.user._id,
      reason: req.body?.reason || 'Paused by organizer'
    });
    await auction.save();
    auctionEngine.clearAuctionTimer(auction._id);
    auctionEngine.emitToAuction(auction._id, 'auction:paused', {
      auctionId: String(auction._id),
      status: 'Paused'
    });

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.json({ success: true, message: 'Auction paused.', auction: fullState });
  } catch (err) {
    return next(err);
  }
};

exports.resumeAuction = async (req, res, next) => {
  try {
    const auction = req.auction;
    if (auction.status !== 'Paused') {
      return res.status(400).json({ success: false, message: 'Only paused auctions can be resumed.' });
    }
    auction.status = 'Live';
    if (auction.currentLot?.status === 'Currently Bidding') {
      const secs = auction.currentLot.remainingWhenPausedSeconds || auction.countdownSeconds;
      auction.currentLot.timerEndsAt = new Date(Date.now() + secs * 1000);
      auction.currentLot.remainingWhenPausedSeconds = null;
      auctionEngine.startLotTimer(auction._id);
    }
    auction.statusHistory.push({
      previousStatus: 'Paused',
      newStatus: 'Live',
      changedBy: req.user._id,
      reason: 'Resumed by organizer'
    });
    await auction.save();
    auctionEngine.emitToAuction(auction._id, 'auction:resumed', {
      auctionId: String(auction._id),
      status: 'Live'
    });

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.json({ success: true, message: 'Auction resumed.', auction: fullState });
  } catch (err) {
    return next(err);
  }
};

exports.endAuction = async (req, res, next) => {
  try {
    const auction = req.auction;
    const prev = auction.status;
    auction.status = 'Completed';
    auction.currentLot.status = 'Idle';
    auction.currentLot.player = null;
    auction.currentLot.timerEndsAt = null;
    auction.statusHistory.push({
      previousStatus: prev,
      newStatus: 'Completed',
      changedBy: req.user._id,
      reason: req.body?.reason || 'Completed by organizer'
    });
    await auction.save();
    auctionEngine.clearAuctionTimer(auction._id);
    auctionEngine.emitToAuction(auction._id, 'auction:ended', {
      auctionId: String(auction._id),
      status: 'Completed'
    });

    const teams = await Team.find({ _id: { $in: auction.teams.map((t) => t.team) } }).select('owner');
    await Promise.all(
      teams
        .filter((t) => t.owner)
        .map((t) =>
          createNotification({
            recipient: t.owner,
            type: 'AUCTION_COMPLETED',
            title: `Auction Completed: ${auction.name}`,
            message: `${auction.name} has concluded. View final squads and coin transaction history.`,
            entityType: 'Auction',
            entityId: auction._id,
            actionUrl: `/auctions/${auction._id}`
          })
        )
    );

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    return res.json({ success: true, message: 'Auction completed.', auction: fullState });
  } catch (err) {
    return next(err);
  }
};

exports.selectNextRandomPlayer = async (req, res, next) => {
  try {
    const auction = req.auction;
    if (auction.status !== 'Live') {
      return res.status(400).json({
        success: false,
        message: 'Auction must be Live to bring the next random player to the stage.'
      });
    }
    if (auction.currentLot?.status === 'Currently Bidding') {
      return res.status(400).json({
        success: false,
        message: 'Settle the current player round before drawing the next random player.'
      });
    }

    const fullState = await auctionEngine.selectNextRandomLot(auction._id);
    if (!fullState) {
      return res.status(400).json({
        success: false,
        message: 'No remaining eligible players (Batsmen, All-Rounders, Bowlers) in the auction pool.'
      });
    }

    return res.json({
      success: true,
      message: `Next random lot (${fullState.currentLot?.category || 'Player'}) placed on auction stage!`,
      auction: fullState
    });
  } catch (err) {
    return next(err);
  }
};

exports.selectPlayerForBidding = async (req, res, next) => {
  try {
    const auction = req.auction;
    const { playerId } = req.body;

    if (!playerId) {
      return exports.selectNextRandomPlayer(req, res, next);
    }

    if (auction.status !== 'Live') {
      return res.status(400).json({
        success: false,
        message: 'Auction must be Live to start a player bidding round.'
      });
    }

    if (auction.currentLot?.status === 'Currently Bidding') {
      return res.status(400).json({
        success: false,
        message: 'Finish or settle the current player round before selecting the next player.'
      });
    }

    const poolEntry = auction.playerPool.find((p) => String(p.player) === String(playerId));
    if (!poolEntry) {
      return res.status(404).json({ success: false, message: 'Player is not in the auction pool.' });
    }

    if (!['Registered', 'Available', 'Re-auction Eligible'].includes(poolEntry.status)) {
      return res.status(400).json({
        success: false,
        message: `Player is currently ${poolEntry.status} and cannot enter bidding.`
      });
    }

    if (poolEntry.status === 'Re-auction Eligible') {
      poolEntry.reAuctionCount = (poolEntry.reAuctionCount || 0) + 1;
    }
    poolEntry.status = 'Currently Bidding';

    const countdown = Math.min(30, Math.max(5, Number(auction.countdownSeconds) || 15));
    const timerEndsAt = new Date(Date.now() + countdown * 1000);
    auction.currentLot = {
      player: poolEntry.player,
      category: poolEntry.category,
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
    auctionEngine.startLotTimer(auction._id);

    const fullState = await auctionEngine.buildPublicAuctionState(auction._id);
    auctionEngine.emitToAuction(auction._id, 'auction:playerSelected', {
      auctionId: String(auction._id),
      currentLot: fullState.currentLot
    });

    return res.json({
      success: true,
      message: 'Player placed on auction stage for bidding.',
      auction: fullState
    });
  } catch (err) {
    return next(err);
  }
};

exports.placeBid = async (req, res, next) => {
  try {
    const result = await auctionEngine.placeBid({
      auctionId: req.params.id,
      teamId: req.biddingTeam._id,
      bidderUser: req.user,
      amount: req.body.amount
    });

    const fullState = await auctionEngine.buildPublicAuctionState(req.params.id);
    return res.json({
      success: true,
      message: `Bid of ${result.bid.amount} virtual coins accepted.`,
      bid: result.bid,
      auction: fullState
    });
  } catch (err) {
    return next(err);
  }
};

exports.sellCurrentPlayer = async (req, res, next) => {
  try {
    const result = await auctionEngine.sellCurrentLot({
      auctionId: req.params.id,
      performedBy: req.user._id
    });
    const fullState = await auctionEngine.buildPublicAuctionState(req.params.id);
    return res.json({
      success: true,
      message: 'Player sold and virtual coin transaction committed atomically.',
      transaction: result.transaction,
      purse: result.purse,
      auction: fullState
    });
  } catch (err) {
    return next(err);
  }
};

exports.markCurrentPlayerUnsold = async (req, res, next) => {
  try {
    await auctionEngine.markCurrentLotUnsold({
      auctionId: req.params.id,
      performedBy: req.user._id
    });
    const fullState = await auctionEngine.buildPublicAuctionState(req.params.id);
    return res.json({
      success: true,
      message: 'Player marked unsold.',
      auction: fullState
    });
  } catch (err) {
    return next(err);
  }
};

exports.getAuctionBids = async (req, res, next) => {
  try {
    const auction = await Auction.findById(req.params.id)
      .select('bids name auctionCode')
      .populate('bids.team', 'name shortName')
      .populate('bids.player', 'fullName')
      .populate('bids.bidder', 'fullName')
      .lean();
    if (!auction) {
      return res.status(404).json({ success: false, message: 'Auction not found.' });
    }
    return res.json({
      success: true,
      bids: (auction.bids || []).slice().reverse()
    });
  } catch (err) {
    return next(err);
  }
};

exports.getAuctionTransactions = async (req, res, next) => {
  try {
    const filter = { auction: req.params.id };
    if (req.query.teamId) filter.team = req.query.teamId;

    const transactions = await VirtualCoinTransaction.find(filter)
      .populate('team', 'name shortName')
      .populate('player', 'fullName')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ success: true, transactions });
  } catch (err) {
    return next(err);
  }
};

exports.getAuctionPurses = async (req, res, next) => {
  try {
    const purses = await AuctionPurse.find({ auction: req.params.id })
      .populate('team', 'name shortName logo owner')
      .populate('playersBought.player', 'fullName')
      .lean();
    return res.json({ success: true, purses });
  } catch (err) {
    return next(err);
  }
};

exports.getMyAuctionPurse = async (req, res, next) => {
  try {
    const myTeams = await Team.find({ owner: req.user._id, deletedAt: null }).select('_id name shortName');
    const teamIds = myTeams.map((t) => t._id);

    const [purses, transactions] = await Promise.all([
      AuctionPurse.find({ auction: req.params.id, team: { $in: teamIds } })
        .populate('team', 'name shortName logo')
        .populate('playersBought.player', 'fullName')
        .lean(),
      VirtualCoinTransaction.find({ auction: req.params.id, team: { $in: teamIds } })
        .populate('team', 'name shortName')
        .populate('player', 'fullName')
        .sort({ createdAt: -1 })
        .lean()
    ]);

    return res.json({ success: true, myTeams, purses, transactions });
  } catch (err) {
    return next(err);
  }
};
