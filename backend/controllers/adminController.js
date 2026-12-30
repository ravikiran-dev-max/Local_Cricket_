const bcrypt = require('bcryptjs');
const env = require('../config/env');
const User = require('../models/User');
const Player = require('../models/Player');
const Team = require('../models/Team');
const Match = require('../models/Match');
const Tournament = require('../models/Tournament');
const Auction = require('../models/Auction');
const AuctionPurse = require('../models/AuctionPurse');
const VirtualCoinTransaction = require('../models/VirtualCoinTransaction');
const Complaint = require('../models/Complaint');
const Notification = require('../models/Notification');
const AccountVerification = require('../models/AccountVerification');
const AdminActivityLog = require('../models/AdminActivityLog');
const PlatformSetting = require('../models/PlatformSetting');
const PlayerInvitation = require('../models/PlayerInvitation');
const RoleRequest = require('../models/RoleRequest');
const { normalizePhone, maskPhone } = require('../utils/phone');
const { generateCode } = require('../utils/sequence');
const { buildSearchRegex } = require('../utils/sanitize');
const { logAdminAction } = require('../services/auditLogService');
const { createNotification } = require('../services/notificationService');
const { emitMatchUpdate, formatOvers } = require('../services/matchScoringService');
const { executeMatchStart } = require('./matchController');
const {
  evaluateCareerAppreciationsOnDoc,
  notifyAppreciations
} = require('../services/playerCareerService');
const auctionEngine = require('../services/auctionEngine');
const { computeStatsImageStatus } = require('./playerController');

function requireReason(body) {
  const reason = String(body?.reason || '').trim();
  if (!reason) {
    const err = new Error('A documented reason is required for this administrative action.');
    err.statusCode = 400;
    throw err;
  }
  return reason;
}

// ==========================================
// OVERVIEW, STATISTICS & ACTIVITY LOGS
// ==========================================
exports.getOverview = async (req, res, next) => {
  try {
    const [
      totalRegisteredPlayers,
      verifiedPlayers,
      blockedPlayers,
      totalTeams,
      activeTournaments,
      totalMatches,
      liveMatches,
      activeAuctions,
      pendingComplaints,
      pendingOrganizerRequests,
      pendingMatchApprovals,
      recentLogs,
      complaintStatusBreakdown,
      matchStatusBreakdown
    ] = await Promise.all([
      Player.countDocuments({ deletedAt: null }),
      Player.countDocuments({ deletedAt: null, verificationStatus: 'Verified' }),
      Player.countDocuments({ deletedAt: null, accountStatus: 'Blocked' }),
      Team.countDocuments({ deletedAt: null }),
      Tournament.countDocuments({
        deletedAt: null,
        status: { $in: ['Registration Open', 'Upcoming', 'Ongoing'] }
      }),
      Match.countDocuments({ deletedAt: null }),
      Match.countDocuments({ deletedAt: null, status: { $in: ['Live', 'Innings Break'] } }),
      Auction.countDocuments({
        deletedAt: null,
        status: { $in: ['Registration Open', 'Ready', 'Live', 'Paused'] }
      }),
      Complaint.countDocuments({ status: { $in: ['Pending', 'Under Review', 'Waiting for Information'] } }),
      RoleRequest.countDocuments({ requestedRole: 'ORGANIZER', status: 'Pending' }),
      Match.countDocuments({ deletedAt: null, 'startApproval.status': 'Pending' }),
      AdminActivityLog.find().populate('admin', 'fullName').sort({ createdAt: -1 }).limit(10).lean(),
      Complaint.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Match.aggregate([
        { $match: { deletedAt: null } },
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ])
    ]);

    return res.json({
      success: true,
      cards: {
        totalRegisteredPlayers,
        verifiedPlayers,
        blockedPlayers,
        totalTeams,
        activeTournaments,
        totalMatches,
        liveMatches,
        activeAuctions,
        pendingComplaints,
        pendingOrganizerRequests,
        pendingMatchApprovals
      },
      charts: {
        complaintsByStatus: complaintStatusBreakdown,
        matchesByStatus: matchStatusBreakdown
      },
      recentLogs
    });
  } catch (err) {
    return next(err);
  }
};

exports.getStatistics = async (req, res, next) => {
  try {
    const [topBatsmen, topBowlers, topTeams, coinVolumeAgg, verificationBreakdown] = await Promise.all([
      Player.find({ deletedAt: null })
        .select('playerCode fullName playingRole stats.runs stats.matches stats.highScore stats.sixes')
        .sort({ 'stats.runs': -1 })
        .limit(10)
        .lean(),
      Player.find({ deletedAt: null })
        .select('playerCode fullName playingRole stats.wickets stats.matches stats.runsConceded')
        .sort({ 'stats.wickets': -1 })
        .limit(10)
        .lean(),
      Team.find({ deletedAt: null })
        .select('teamCode name shortName stats verificationStatus')
        .sort({ 'stats.wins': -1 })
        .limit(10)
        .lean(),
      VirtualCoinTransaction.aggregate([
        { $match: { transactionType: 'PLAYER_SALE' } },
        { $group: { _id: null, totalVolume: { $sum: '$amount' }, totalSales: { $sum: 1 } } }
      ]),
      Player.aggregate([
        { $match: { deletedAt: null } },
        { $group: { _id: '$verificationStatus', count: { $sum: 1 } } }
      ])
    ]);

    return res.json({
      success: true,
      statistics: {
        topBatsmen,
        topBowlers,
        topTeams,
        auctionSettlements: coinVolumeAgg[0] || { totalVolume: 0, totalSales: 0 },
        verificationBreakdown
      }
    });
  } catch (err) {
    return next(err);
  }
};

exports.getActivityLogs = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const filter = {};

    if (req.query.action) filter.action = req.query.action;
    if (req.query.entityType) filter.entityType = req.query.entityType;
    if (req.query.result) filter.result = req.query.result;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ action: rx }, { entityType: rx }, { reason: rx }, { entityId: rx }];
    }

    const [logs, total] = await Promise.all([
      AdminActivityLog.find(filter)
        .populate('admin', 'fullName roles')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AdminActivityLog.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      logs,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

// ==========================================
// ADMIN PLAYER MANAGEMENT
// ==========================================
exports.listPlayers = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 15));
    const filter = { deletedAt: null };

    if (req.query.verificationStatus) filter.verificationStatus = req.query.verificationStatus;
    if (req.query.accountStatus) filter.accountStatus = req.query.accountStatus;
    if (req.query.playingRole) filter.playingRole = req.query.playingRole;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ fullName: rx }, { playerCode: rx }, { location: rx }];
    }

    const [players, total] = await Promise.all([
      Player.find(filter)
        .populate('user', 'roles phoneVerified verificationStatus accountStatus createdAt lastLoginAt')
        .populate('teams', 'name shortName')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Player.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      players,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

exports.getPlayerDetails = async (req, res, next) => {
  try {
    const player = await Player.findOne({
      $or: [{ _id: req.params.id }, { user: req.params.id }],
      deletedAt: null
    })
      .populate('user', 'fullName roles phoneVerified verificationStatus accountStatus statusHistory createdAt lastLoginAt')
      .populate('teams', 'name shortName teamCode')
      .lean();

    if (!player) {
      return res.status(404).json({ success: false, message: 'Player not found.' });
    }

    const [verification, activityLogs] = await Promise.all([
      AccountVerification.findOne({ user: player.user?._id }).lean(),
      AdminActivityLog.find({ entityId: { $in: [String(player._id), String(player.user?._id)] } })
        .populate('admin', 'fullName')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean()
    ]);

    return res.json({ success: true, player, verification, activityLogs });
  } catch (err) {
    return next(err);
  }
};

exports.registerPlayerByAdmin = async (req, res, next) => {
  try {
    const { fullName, phone, password, location, playingRole, battingStyle, bowlingStyle, roles } = req.body;
    const normalizedPhone = normalizePhone(phone);
    const existing = await User.findOne({ phone: normalizedPhone });
    if (existing) {
      return res.status(409).json({ success: false, message: 'Mobile number already registered.' });
    }

    const salt = await bcrypt.genSalt(env.nodeEnv === 'test' ? 6 : 12);
    const passwordHash = await bcrypt.hash(String(password || ''), salt);
    const allowedRoles = Array.isArray(roles) && roles.length > 0
      ? roles.filter((r) => User.ROLES.includes(r))
      : ['PLAYER'];

    const user = await User.create({
      fullName: fullName.trim(),
      phone: normalizedPhone,
      passwordHash,
      roles: allowedRoles.length ? allowedRoles : ['PLAYER'],
      phoneVerified: false,
      verificationStatus: 'Unverified',
      accountStatus: 'Active'
    });

    const playerCode = await generateCode('player', 'LC-PLY-');
    const player = await Player.create({
      playerCode,
      user: user._id,
      fullName: user.fullName,
      phoneMasked: maskPhone(normalizedPhone),
      location: location || '',
      playingRole: playingRole || 'All-Rounder',
      battingStyle: battingStyle || 'Not Specified',
      bowlingStyle: bowlingStyle || 'Not Specified'
    });

    await AccountVerification.create({ user: user._id });

    await logAdminAction({
      adminId: req.user._id,
      action: 'PLAYER_REGISTERED_BY_ADMIN',
      entityType: 'Player',
      entityId: player._id,
      newValue: { playerCode, fullName: player.fullName, roles: user.roles },
      reason: req.body.reason || 'Registered by super administrator',
      req
    });

    return res.status(201).json({ success: true, message: 'Player registered.', player });
  } catch (err) {
    return next(err);
  }
};

exports.updatePlayerByAdmin = async (req, res, next) => {
  try {
    const player = await Player.findOne({
      $or: [{ _id: req.params.id }, { user: req.params.id }],
      deletedAt: null
    });
    if (!player) {
      return res.status(404).json({ success: false, message: 'Player not found.' });
    }

    const user = await User.findById(player.user);
    const previous = {
      fullName: player.fullName,
      location: player.location,
      playingRole: player.playingRole,
      roles: user?.roles
    };

    const editable = ['fullName', 'location', 'playingRole', 'battingStyle', 'bowlingStyle', 'age', 'isOverseas'];
    for (const key of editable) {
      if (req.body[key] !== undefined) player[key] = req.body[key];
    }
    await player.save();

    if (user) {
      if (req.body.fullName) user.fullName = req.body.fullName;
      if (Array.isArray(req.body.roles) && req.body.roles.length > 0) {
        const valid = req.body.roles.filter((r) => User.ROLES.includes(r));
        if (valid.length > 0) user.roles = valid;
      }
      await user.save();
    }

    await logAdminAction({
      adminId: req.user._id,
      action: 'PLAYER_UPDATED',
      entityType: 'Player',
      entityId: player._id,
      previousValue: previous,
      newValue: { fullName: player.fullName, playingRole: player.playingRole, roles: user?.roles },
      reason: req.body.reason || 'Admin updated player profile',
      req
    });

    return res.json({ success: true, message: 'Player updated.', player });
  } catch (err) {
    return next(err);
  }
};

async function changePlayerAccountStatus({ req, res, next, targetStatus, actionName, notifType }) {
  try {
    const reason = requireReason(req.body);
    const player = await Player.findOne({
      $or: [{ _id: req.params.id }, { user: req.params.id }],
      deletedAt: null
    });
    if (!player) {
      return res.status(404).json({ success: false, message: 'Player not found.' });
    }

    if (String(player.user) === String(req.user._id) && targetStatus !== 'Active') {
      return res.status(400).json({
        success: false,
        message: 'You cannot block or suspend your own active administrator account.'
      });
    }

    const user = await User.findById(player.user);
    const prevStatus = user.accountStatus;
    user.accountStatus = targetStatus;
    user.statusReason = reason;
    user.statusHistory.push({
      previousStatus: prevStatus,
      newStatus: targetStatus,
      changedBy: req.user._id,
      reason
    });
    if (targetStatus !== 'Active') {
      user.tokenVersion = (user.tokenVersion || 0) + 1;
    }
    await user.save();

    player.accountStatus = targetStatus;
    await player.save();

    await logAdminAction({
      adminId: req.user._id,
      action: actionName,
      entityType: 'Player',
      entityId: player._id,
      previousValue: { accountStatus: prevStatus },
      newValue: { accountStatus: targetStatus },
      reason,
      req
    });

    await createNotification({
      recipient: user._id,
      type: notifType,
      title: `Account ${targetStatus}`,
      message: `Your account status was updated to ${targetStatus}. Reason: ${reason}`,
      entityType: 'User',
      entityId: user._id,
      actionUrl: '/profile'
    });

    return res.json({
      success: true,
      message: `Player account marked ${targetStatus}.`,
      player
    });
  } catch (err) {
    return next(err);
  }
}

exports.blockPlayer = (req, res, next) =>
  changePlayerAccountStatus({
    req,
    res,
    next,
    targetStatus: 'Blocked',
    actionName: 'PLAYER_BLOCKED',
    notifType: 'ACCOUNT_BLOCKED'
  });

exports.unblockPlayer = (req, res, next) =>
  changePlayerAccountStatus({
    req,
    res,
    next,
    targetStatus: 'Active',
    actionName: 'PLAYER_UNBLOCKED',
    notifType: 'ACCOUNT_UNBLOCKED'
  });

exports.suspendPlayer = (req, res, next) =>
  changePlayerAccountStatus({
    req,
    res,
    next,
    targetStatus: 'Suspended',
    actionName: 'ACCOUNT_SUSPENDED',
    notifType: 'ACCOUNT_SUSPENDED'
  });

exports.reactivatePlayer = (req, res, next) =>
  changePlayerAccountStatus({
    req,
    res,
    next,
    targetStatus: 'Active',
    actionName: 'ACCOUNT_REACTIVATED',
    notifType: 'ACCOUNT_REACTIVATED'
  });

exports.deletePlayer = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const player = await Player.findOne({
      $or: [{ _id: req.params.id }, { user: req.params.id }],
      deletedAt: null
    });
    if (!player) {
      return res.status(404).json({ success: false, message: 'Player not found.' });
    }
    if (String(player.user) === String(req.user._id)) {
      return res.status(400).json({ success: false, message: 'Cannot delete active super admin.' });
    }

    // Soft-delete preserves historical match/auction references safely
    player.deletedAt = new Date();
    player.accountStatus = 'Suspended';
    await player.save();

    await User.updateOne(
      { _id: player.user },
      {
        $set: { accountStatus: 'Suspended', statusReason: reason },
        $inc: { tokenVersion: 1 },
        $push: {
          statusHistory: {
            previousStatus: 'Active',
            newStatus: 'Suspended',
            changedBy: req.user._id,
            reason: `Archived: ${reason}`
          }
        }
      }
    );

    await logAdminAction({
      adminId: req.user._id,
      action: 'PLAYER_ARCHIVED',
      entityType: 'Player',
      entityId: player._id,
      previousValue: { accountStatus: 'Active' },
      newValue: { deletedAt: player.deletedAt },
      reason,
      req
    });

    return res.json({
      success: true,
      message: 'Player archived safely while preserving historical match records.'
    });
  } catch (err) {
    return next(err);
  }
};

exports.reviewPlayerStatsScreenshot = async (req, res, next) => {
  try {
    const { status, reason, applyClaimedStats = true, verifiedStats = null } = req.body;
    if (!['Approved', 'Rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be Approved or Rejected.' });
    }
    const reviewReason = requireReason({ reason });

    const player = await Player.findOne({
      $or: [{ _id: req.params.id }, { user: req.params.id }],
      deletedAt: null
    });
    if (!player) {
      return res.status(404).json({ success: false, message: 'Player not found.' });
    }

    const shot = player.statsScreenshots.id(req.params.screenshotId);
    if (!shot) {
      return res.status(404).json({ success: false, message: 'Stats screenshot not found.' });
    }

    const prevStatus = shot.status;
    shot.status = status;
    shot.reviewNote = reviewReason;
    shot.reviewedBy = req.user._id;
    shot.reviewedAt = new Date();

    if (status === 'Approved' && applyClaimedStats !== false) {
      const source = verifiedStats || shot.claimedStats || {};
      const addMatches = Number(source.matches) || 0;
      const addInnings = Number(source.innings) || 0;
      const addRuns = Number(source.runs) || 0;
      const addWickets = Number(source.wickets) || 0;
      const addCatches = Number(source.catches) || 0;
      const addThirties = Number(source.thirties) || 0;
      const addFifties = Number(source.fifties) || 0;
      const addHundreds = Number(source.hundreds) || 0;
      const hs = Number(source.highScore) || 0;

      player.stats.matches += Math.max(0, addMatches);
      player.stats.innings += Math.max(0, addInnings);
      player.stats.runs += Math.max(0, addRuns);
      player.stats.wickets += Math.max(0, addWickets);
      player.stats.catches += Math.max(0, addCatches);
      player.stats.thirties = (player.stats.thirties || 0) + Math.max(0, addThirties);
      player.stats.fifties += Math.max(0, addFifties);
      player.stats.hundreds += Math.max(0, addHundreds);
      if (hs > player.stats.highScore) player.stats.highScore = hs;
    }

    player.statsImageStatus = computeStatsImageStatus(player.statsScreenshots);
    const newlyUnlocked = status === 'Approved' ? evaluateCareerAppreciationsOnDoc(player) : [];
    await player.save();
    await notifyAppreciations(player.user, newlyUnlocked);

    await logAdminAction({
      adminId: req.user._id,
      action: status === 'Approved' ? 'PLAYER_STATS_IMAGE_APPROVED' : 'PLAYER_STATS_IMAGE_REJECTED',
      entityType: 'Player',
      entityId: player._id,
      previousValue: { screenshotStatus: prevStatus },
      newValue: { screenshotStatus: status, statsImageStatus: player.statsImageStatus },
      reason: reviewReason,
      req
    });

    await createNotification({
      recipient: player.user,
      type: 'SYSTEM_ANNOUNCEMENT',
      title: `Stats Screenshot ${status}`,
      message: `Your uploaded cricket stats screenshot (${shot.caption || shot.originalName}) was ${status}. Note: ${reviewReason}`,
      entityType: 'Player',
      entityId: player._id,
      actionUrl: '/profile'
    });

    return res.json({
      success: true,
      message: `Stats screenshot ${status.toLowerCase()}.`,
      player
    });
  } catch (err) {
    return next(err);
  }
};

// ==========================================
// ADMIN TEAM MANAGEMENT
// ==========================================
exports.listTeams = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 15));
    const filter = { deletedAt: null };

    if (req.query.accountStatus) filter.accountStatus = req.query.accountStatus;
    if (req.query.verificationStatus) filter.verificationStatus = req.query.verificationStatus;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ name: rx }, { shortName: rx }, { teamCode: rx }, { city: rx }];
    }

    const [teams, total] = await Promise.all([
      Team.find(filter)
        .populate('owner', 'fullName')
        .populate('captain', 'fullName')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Team.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      teams,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

exports.getTeamDetails = async (req, res, next) => {
  try {
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null })
      .populate('owner', 'fullName')
      .populate('captain', 'fullName')
      .populate('players', 'fullName verificationStatus accountStatus')
      .lean();
    if (!team) {
      return res.status(404).json({ success: false, message: 'Team not found.' });
    }
    const activityLogs = await AdminActivityLog.find({ entityId: String(team._id) })
      .populate('admin', 'fullName')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    return res.json({ success: true, team, activityLogs });
  } catch (err) {
    return next(err);
  }
};

exports.createTeamByAdmin = async (req, res, next) => {
  try {
    const { name, shortName, city, ownerId, captainId, verificationStatus } = req.body;
    const teamCode = await generateCode('team', 'LC-TM-');
    const owner = ownerId || req.user._id;
    const captain = captainId || owner;

    const team = await Team.create({
      teamCode,
      name: name.trim(),
      shortName: shortName.trim().toUpperCase(),
      city: city || '',
      owner,
      captain,
      players: [...new Set([String(owner), String(captain)])],
      verificationStatus: verificationStatus || 'Verified'
    });

    await User.updateOne({ _id: owner }, { $addToSet: { roles: 'TEAM_OWNER' } });
    await User.updateOne({ _id: captain }, { $addToSet: { roles: 'CAPTAIN' } });

    await logAdminAction({
      adminId: req.user._id,
      action: 'TEAM_CREATED',
      entityType: 'Team',
      entityId: team._id,
      newValue: { teamCode, name: team.name },
      reason: req.body.reason || 'Team created by super admin',
      req
    });

    return res.status(201).json({ success: true, message: 'Team created.', team });
  } catch (err) {
    return next(err);
  }
};

exports.updateTeamByAdmin = async (req, res, next) => {
  try {
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null });
    if (!team) {
      return res.status(404).json({ success: false, message: 'Team not found.' });
    }
    const isVerificationChange =
      req.body.verificationStatus !== undefined &&
      req.body.verificationStatus !== team.verificationStatus;
    const reason = isVerificationChange
      ? requireReason(req.body)
      : req.body.reason || 'Admin updated team';

    const prev = { name: team.name, shortName: team.shortName, verificationStatus: team.verificationStatus };
    const editable = ['name', 'shortName', 'city', 'verificationStatus', 'owner', 'captain'];
    for (const key of editable) {
      if (req.body[key] !== undefined) {
        team[key] = key === 'shortName' ? String(req.body[key]).trim().toUpperCase() : req.body[key];
      }
    }
    await team.save();

    await logAdminAction({
      adminId: req.user._id,
      action: isVerificationChange ? 'TEAM_VERIFICATION_UPDATED' : 'TEAM_UPDATED',
      entityType: 'Team',
      entityId: team._id,
      previousValue: prev,
      newValue: { name: team.name, verificationStatus: team.verificationStatus },
      reason,
      req
    });

    return res.json({ success: true, message: 'Team updated.', team });
  } catch (err) {
    return next(err);
  }
};

exports.addPlayerToTeamByAdmin = async (req, res, next) => {
  try {
    const { playerId } = req.body;
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null });
    if (!team) return res.status(404).json({ success: false, message: 'Team not found.' });

    const user = await User.findById(playerId);
    if (!user || user.accountStatus !== 'Active') {
      return res.status(400).json({ success: false, message: 'Player not found or inactive.' });
    }

    await Team.updateOne({ _id: team._id }, { $addToSet: { players: user._id } });
    await Player.updateOne({ user: user._id }, { $addToSet: { teams: team._id } });

    await logAdminAction({
      adminId: req.user._id,
      action: 'TEAM_PLAYER_ADDED',
      entityType: 'Team',
      entityId: team._id,
      newValue: { playerId: user._id },
      reason: req.body.reason || 'Admin added player to team',
      req
    });

    return res.json({ success: true, message: `${user.fullName} added to ${team.name}.` });
  } catch (err) {
    return next(err);
  }
};

exports.removePlayerFromTeamByAdmin = async (req, res, next) => {
  try {
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null });
    if (!team) return res.status(404).json({ success: false, message: 'Team not found.' });

    team.players = team.players.filter((p) => String(p) !== String(req.params.playerId));
    await team.save();
    await Player.updateOne({ user: req.params.playerId }, { $pull: { teams: team._id } });

    await logAdminAction({
      adminId: req.user._id,
      action: 'TEAM_PLAYER_REMOVED',
      entityType: 'Team',
      entityId: team._id,
      previousValue: { playerId: req.params.playerId },
      reason: req.body?.reason || 'Admin removed player from team',
      req
    });

    return res.json({ success: true, message: 'Player removed from team.' });
  } catch (err) {
    return next(err);
  }
};

exports.changeTeamCaptainByAdmin = async (req, res, next) => {
  try {
    const { captainId } = req.body;
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null });
    if (!team) return res.status(404).json({ success: false, message: 'Team not found.' });

    const cap = await User.findOne({ _id: captainId, accountStatus: 'Active' });
    if (!cap) return res.status(404).json({ success: false, message: 'Captain user not found.' });

    const prevCap = team.captain;
    team.captain = cap._id;
    if (!team.players.some((p) => String(p) === String(cap._id))) {
      team.players.push(cap._id);
    }
    await team.save();
    await User.updateOne({ _id: cap._id }, { $addToSet: { roles: 'CAPTAIN' } });

    await logAdminAction({
      adminId: req.user._id,
      action: 'TEAM_CAPTAIN_CHANGED',
      entityType: 'Team',
      entityId: team._id,
      previousValue: { captain: prevCap },
      newValue: { captain: cap._id },
      reason: req.body.reason || 'Admin updated team captain',
      req
    });

    return res.json({ success: true, message: 'Team captain updated.', team });
  } catch (err) {
    return next(err);
  }
};

async function changeTeamAccountStatus({ req, res, next, targetStatus, actionName }) {
  try {
    const reason = requireReason(req.body);
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null });
    if (!team) {
      return res.status(404).json({ success: false, message: 'Team not found.' });
    }
    const prev = team.accountStatus;
    team.accountStatus = targetStatus;
    team.statusReason = reason;
    team.statusHistory.push({
      previousStatus: prev,
      newStatus: targetStatus,
      changedBy: req.user._id,
      reason
    });
    await team.save();

    await logAdminAction({
      adminId: req.user._id,
      action: actionName,
      entityType: 'Team',
      entityId: team._id,
      previousValue: { accountStatus: prev },
      newValue: { accountStatus: targetStatus },
      reason,
      req
    });

    if (team.owner) {
      await createNotification({
        recipient: team.owner,
        type: 'SYSTEM_ANNOUNCEMENT',
        title: `Team ${targetStatus}: ${team.name}`,
        message: `${team.name} status was changed to ${targetStatus}. Reason: ${reason}`,
        entityType: 'Team',
        entityId: team._id,
        actionUrl: `/teams/${team._id}`
      });
    }

    return res.json({ success: true, message: `Team marked ${targetStatus}.`, team });
  } catch (err) {
    return next(err);
  }
}

exports.blockTeam = (req, res, next) =>
  changeTeamAccountStatus({ req, res, next, targetStatus: 'Blocked', actionName: 'TEAM_BLOCKED' });
exports.unblockTeam = (req, res, next) =>
  changeTeamAccountStatus({ req, res, next, targetStatus: 'Active', actionName: 'TEAM_UNBLOCKED' });
exports.suspendTeam = (req, res, next) =>
  changeTeamAccountStatus({ req, res, next, targetStatus: 'Suspended', actionName: 'TEAM_SUSPENDED' });
exports.reactivateTeam = (req, res, next) =>
  changeTeamAccountStatus({ req, res, next, targetStatus: 'Active', actionName: 'TEAM_REACTIVATED' });

exports.deleteTeam = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null });
    if (!team) return res.status(404).json({ success: false, message: 'Team not found.' });

    const matchCount = await Match.countDocuments({
      $or: [{ teamA: team._id }, { teamB: team._id }],
      status: 'Completed'
    });
    if (matchCount > 0) {
      team.deletedAt = new Date();
      team.accountStatus = 'Suspended';
      await team.save();
    } else {
      team.deletedAt = new Date();
      await team.save();
    }

    await logAdminAction({
      adminId: req.user._id,
      action: 'TEAM_ARCHIVED',
      entityType: 'Team',
      entityId: team._id,
      reason,
      req
    });

    return res.json({
      success: true,
      message: 'Team archived safely while preserving historical match records.'
    });
  } catch (err) {
    return next(err);
  }
};

// ==========================================
// ADMIN MATCH MANAGEMENT
// ==========================================
exports.listMatches = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 15));
    const filter = { deletedAt: null };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.approvalStatus) filter['startApproval.status'] = req.query.approvalStatus;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ title: rx }, { matchCode: rx }, { venue: rx }];
    }

    const [matches, total] = await Promise.all([
      Match.find(filter)
        .populate('teamA', 'name shortName')
        .populate('teamB', 'name shortName')
        .populate('tournament', 'name')
        .populate('organizer', 'fullName')
        .populate('startApproval.requestedBy', 'fullName')
        .sort({ scheduledAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Match.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      matches: matches.map((m) => ({
        ...m,
        innings: (m.innings || []).map((inn) => ({ ...inn, oversText: formatOvers(inn.balls) }))
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

exports.correctMatchRecord = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null });
    if (!match) return res.status(404).json({ success: false, message: 'Match not found.' });

    const prevSnapshot = {
      status: match.status,
      result: match.result,
      inningsSummary: match.innings.map((i) => ({
        inningsNumber: i.inningsNumber,
        totalRuns: i.totalRuns,
        wickets: i.wickets,
        balls: i.balls
      }))
    };

    if (req.body.inningsUpdates && Array.isArray(req.body.inningsUpdates)) {
      for (const upd of req.body.inningsUpdates) {
        const inn = match.innings.find((i) => i.inningsNumber === Number(upd.inningsNumber));
        if (inn) {
          if (upd.totalRuns !== undefined) inn.totalRuns = Number(upd.totalRuns);
          if (upd.wickets !== undefined) inn.wickets = Number(upd.wickets);
          if (upd.balls !== undefined) inn.balls = Number(upd.balls);
        }
      }
    }
    if (req.body.resultSummary !== undefined) {
      match.result.summary = req.body.resultSummary;
    }
    if (req.body.winnerTeamId !== undefined) {
      match.result.winnerTeam = req.body.winnerTeamId || null;
    }

    const newSnapshot = {
      status: match.status,
      result: match.result,
      inningsSummary: match.innings.map((i) => ({
        inningsNumber: i.inningsNumber,
        totalRuns: i.totalRuns,
        wickets: i.wickets,
        balls: i.balls
      }))
    };

    match.correctionHistory.push({
      correctedBy: req.user._id,
      reason,
      summary: req.body.summary || 'Score/result record corrected by super admin',
      previousSnapshot: prevSnapshot,
      newSnapshot
    });
    await match.save();
    await emitMatchUpdate(match._id);

    await logAdminAction({
      adminId: req.user._id,
      action: 'MATCH_CORRECTED',
      entityType: 'Match',
      entityId: match._id,
      previousValue: prevSnapshot,
      newValue: newSnapshot,
      reason,
      req
    });

    return res.json({
      success: true,
      message: 'Match record corrected with full audit trail preserved.',
      match
    });
  } catch (err) {
    return next(err);
  }
};

exports.cancelMatchByAdmin = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null });
    if (!match) return res.status(404).json({ success: false, message: 'Match not found.' });
    if (match.status === 'Completed') {
      return res.status(400).json({ success: false, message: 'Completed matches cannot be canceled.' });
    }

    const prevStatus = match.status;
    match.status = 'Canceled';
    match.statusReason = reason;
    await match.save();

    await PlayerInvitation.updateMany(
      { match: match._id, status: 'Pending' },
      { $set: { status: 'Canceled' } }
    );

    await logAdminAction({
      adminId: req.user._id,
      action: 'MATCH_CANCELED',
      entityType: 'Match',
      entityId: match._id,
      previousValue: { status: prevStatus },
      newValue: { status: 'Canceled' },
      reason,
      req
    });
    await emitMatchUpdate(match._id);

    return res.json({ success: true, message: 'Match canceled.', match });
  } catch (err) {
    return next(err);
  }
};

exports.suspendMatchByAdmin = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null });
    if (!match) return res.status(404).json({ success: false, message: 'Match not found.' });

    const prevStatus = match.status;
    match.status = 'Suspended';
    match.statusReason = reason;
    await match.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'MATCH_SUSPENDED',
      entityType: 'Match',
      entityId: match._id,
      previousValue: { status: prevStatus },
      newValue: { status: 'Suspended' },
      reason,
      req
    });
    await emitMatchUpdate(match._id);

    return res.json({ success: true, message: 'Match suspended.', match });
  } catch (err) {
    return next(err);
  }
};

exports.deleteMatchByAdmin = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null });
    if (!match) return res.status(404).json({ success: false, message: 'Match not found.' });
    match.deletedAt = new Date();
    await match.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'MATCH_DELETED',
      entityType: 'Match',
      entityId: match._id,
      previousValue: { status: match.status, title: match.title },
      newValue: { deletedAt: match.deletedAt },
      reason,
      req
    });

    return res.json({ success: true, message: 'Match deleted (historical stats preserved in audit log).' });
  } catch (err) {
    return next(err);
  }
};

exports.approveMatchStart = async (req, res, next) => {
  try {
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null });
    if (!match) return res.status(404).json({ success: false, message: 'Match not found.' });
    if (['Completed', 'Canceled'].includes(match.status)) {
      return res.status(400).json({ success: false, message: `Cannot approve start for a ${match.status} match.` });
    }

    match.startApproval = {
      ...(match.startApproval || {}),
      status: 'Approved',
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
      rejectionReason: ''
    };

    const shouldAutoStart = req.body?.autoStart !== false && match.status === 'Scheduled';
    if (shouldAutoStart) {
      await executeMatchStart(match, {
        ...(match.startApproval.pendingStartPayload || {}),
        ...(req.body || {})
      });
    } else {
      await match.save();
      await emitMatchUpdate(match._id);
    }

    await logAdminAction({
      adminId: req.user._id,
      action: 'MATCH_START_APPROVED',
      entityType: 'Match',
      entityId: match._id,
      newValue: { status: match.status, approvalStatus: 'Approved' },
      reason: req.body?.reason || 'Approved match start request',
      req
    });

    const recipient = match.startApproval?.requestedBy || match.organizer;
    if (recipient) {
      await createNotification({
        recipient,
        type: 'SYSTEM_ANNOUNCEMENT',
        title: `Match Start Approved: ${match.title}`,
        message: shouldAutoStart
          ? `${match.title} has been approved by Super Admin and is now Live!`
          : `Super Admin approved ${match.title} to start!`,
        entityType: 'Match',
        entityId: match._id,
        actionUrl: `/matches/${match._id}`
      });
    }

    return res.json({
      success: true,
      message: shouldAutoStart ? 'Match approved and started Live!' : 'Match start approved!',
      match
    });
  } catch (err) {
    return next(err);
  }
};

exports.rejectMatchStart = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null });
    if (!match) return res.status(404).json({ success: false, message: 'Match not found.' });

    match.startApproval = {
      ...(match.startApproval || {}),
      status: 'Rejected',
      reviewedBy: req.user._id,
      reviewedAt: new Date(),
      rejectionReason: reason
    };
    await match.save();
    await emitMatchUpdate(match._id);

    await logAdminAction({
      adminId: req.user._id,
      action: 'MATCH_START_REJECTED',
      entityType: 'Match',
      entityId: match._id,
      newValue: { approvalStatus: 'Rejected' },
      reason,
      req
    });

    const recipient = match.startApproval?.requestedBy || match.organizer;
    if (recipient) {
      await createNotification({
        recipient,
        type: 'SYSTEM_ANNOUNCEMENT',
        title: `Match Start Rejected: ${match.title}`,
        message: `Super Admin rejected start request for ${match.title}. Reason: ${reason}`,
        entityType: 'Match',
        entityId: match._id,
        actionUrl: `/matches/${match._id}`
      });
    }

    return res.json({ success: true, message: 'Match start request rejected.', match });
  } catch (err) {
    return next(err);
  }
};

// ==========================================
// ADMIN TOURNAMENTS & AUCTIONS
// ==========================================
exports.suspendTournament = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const tournament = await Tournament.findById(req.params.id);
    if (!tournament) return res.status(404).json({ success: false, message: 'Tournament not found.' });

    const prev = tournament.status;
    tournament.status = 'Suspended';
    tournament.statusHistory.push({
      previousStatus: prev,
      newStatus: 'Suspended',
      changedBy: req.user._id,
      reason
    });
    await tournament.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'TOURNAMENT_SUSPENDED',
      entityType: 'Tournament',
      entityId: tournament._id,
      previousValue: { status: prev },
      newValue: { status: 'Suspended' },
      reason,
      req
    });

    return res.json({ success: true, message: 'Tournament suspended.', tournament });
  } catch (err) {
    return next(err);
  }
};

exports.listAuctions = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 15));
    const filter = { deletedAt: null };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ name: rx }, { auctionCode: rx }];
    }

    const [auctions, total] = await Promise.all([
      Auction.find(filter)
        .populate('tournament', 'name')
        .populate('organizer', 'fullName')
        .populate('teams.team', 'name shortName')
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

exports.suspendOrCancelAuction = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const targetStatus = req.path.endsWith('/cancel') ? 'Canceled' : 'Suspended';
    const auction = await Auction.findById(req.params.id);
    if (!auction) return res.status(404).json({ success: false, message: 'Auction not found.' });

    const prev = auction.status;
    auction.status = targetStatus;
    auction.statusReason = reason;
    auction.currentLot.status = 'Idle';
    auction.currentLot.timerEndsAt = null;
    auction.statusHistory.push({
      previousStatus: prev,
      newStatus: targetStatus,
      changedBy: req.user._id,
      reason
    });
    await auction.save();
    auctionEngine.clearAuctionTimer(auction._id);
    auctionEngine.emitToAuction(auction._id, 'auction:ended', {
      auctionId: String(auction._id),
      status: targetStatus,
      reason
    });

    await logAdminAction({
      adminId: req.user._id,
      action: targetStatus === 'Canceled' ? 'AUCTION_CANCELED' : 'AUCTION_SUSPENDED',
      entityType: 'Auction',
      entityId: auction._id,
      previousValue: { status: prev },
      newValue: { status: targetStatus },
      reason,
      req
    });

    return res.json({ success: true, message: `Auction ${targetStatus.toLowerCase()}.`, auction });
  } catch (err) {
    return next(err);
  }
};

// ==========================================
// ADMIN COMPLAINTS MANAGEMENT
// ==========================================
exports.listComplaints = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 15));
    const filter = {};

    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = req.query.category;
    if (req.query.fromDate || req.query.toDate) {
      filter.createdAt = {};
      if (req.query.fromDate) filter.createdAt.$gte = new Date(req.query.fromDate);
      if (req.query.toDate) filter.createdAt.$lte = new Date(req.query.toDate);
    }
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) {
        const matchingUsers = await User.find({ fullName: rx }).select('_id');
        filter.$or = [
          { complaintId: rx },
          { title: rx },
          { submittedBy: { $in: matchingUsers.map((u) => u._id) } }
        ];
      }
    }

    const [complaints, total, summaryAgg] = await Promise.all([
      Complaint.find(filter)
        .populate('submittedBy', 'fullName verificationStatus')
        .populate('relatedMatch', 'title matchCode')
        .populate('relatedTournament', 'name')
        .populate('relatedTeam', 'name shortName')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Complaint.countDocuments(filter),
      Complaint.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
    ]);

    const counts = {
      total: 0,
      Pending: 0,
      'Under Review': 0,
      'Waiting for Information': 0,
      Resolved: 0,
      Rejected: 0
    };
    for (const row of summaryAgg) {
      counts[row._id] = row.count;
      counts.total += row.count;
    }

    return res.json({
      success: true,
      counts,
      complaints,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

exports.getComplaintDetails = async (req, res, next) => {
  try {
    const complaint = await Complaint.findById(req.params.id)
      .populate('submittedBy', 'fullName verificationStatus accountStatus')
      .populate('relatedMatch', 'title matchCode')
      .populate('relatedTournament', 'name')
      .populate('relatedTeam', 'name shortName')
      .populate('adminNotes.author', 'fullName')
      .populate('messages.sender', 'fullName')
      .populate('statusHistory.updatedBy', 'fullName')
      .lean();
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found.' });
    return res.json({ success: true, complaint });
  } catch (err) {
    return next(err);
  }
};

exports.updateComplaintStatus = async (req, res, next) => {
  try {
    const { status, reason, resolutionMessage } = req.body;
    if (!Complaint.STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint status.' });
    }
    if (['Resolved', 'Rejected'].includes(status) && !String(reason || '').trim()) {
      return res.status(400).json({
        success: false,
        message: 'A reason is required when resolving or rejecting a complaint.'
      });
    }

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found.' });

    const prevStatus = complaint.status;
    complaint.status = status;
    complaint.assignedAdmin = req.user._id;
    complaint.statusHistory.push({
      previousStatus: prevStatus,
      newStatus: status,
      updatedBy: req.user._id,
      reason: reason || `Status updated to ${status}`
    });

    if (resolutionMessage) {
      complaint.messages.push({
        sender: req.user._id,
        senderRole: 'SUPER_ADMIN',
        message: resolutionMessage.trim()
      });
    }

    if (status === 'Resolved' || status === 'Rejected') {
      complaint.resolvedBy = req.user._id;
      complaint.resolution = (resolutionMessage || reason || '').trim();
      complaint.resolvedAt = new Date();
    }

    await complaint.save();

    const notifType =
      status === 'Resolved'
        ? 'COMPLAINT_RESOLVED'
        : status === 'Rejected'
        ? 'COMPLAINT_REJECTED'
        : 'COMPLAINT_STATUS_CHANGED';

    await createNotification({
      recipient: complaint.submittedBy,
      type: notifType,
      title: `Complaint ${complaint.complaintId}: ${status}`,
      message:
        resolutionMessage ||
        `Your complaint "${complaint.title}" status changed from ${prevStatus} to ${status}.`,
      entityType: 'Complaint',
      entityId: complaint._id,
      actionUrl: `/player/complaints/${complaint._id}`
    });

    await logAdminAction({
      adminId: req.user._id,
      action:
        status === 'Resolved'
          ? 'COMPLAINT_RESOLVED'
          : status === 'Rejected'
          ? 'COMPLAINT_REJECTED'
          : 'COMPLAINT_STATUS_UPDATED',
      entityType: 'Complaint',
      entityId: complaint._id,
      previousValue: { status: prevStatus },
      newValue: { status },
      reason: reason || '',
      req
    });

    return res.json({ success: true, message: `Complaint marked ${status}.`, complaint });
  } catch (err) {
    return next(err);
  }
};

exports.addComplaintInternalNote = async (req, res, next) => {
  try {
    const note = String(req.body.note || '').trim();
    if (!note) return res.status(400).json({ success: false, message: 'Note text is required.' });

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found.' });

    complaint.adminNotes.push({ author: req.user._id, note });
    await complaint.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'COMPLAINT_INTERNAL_NOTE_ADDED',
      entityType: 'Complaint',
      entityId: complaint._id,
      reason: 'Internal admin review note',
      req
    });

    return res.json({ success: true, message: 'Internal admin note added.', complaint });
  } catch (err) {
    return next(err);
  }
};

exports.requestComplaintInfo = async (req, res, next) => {
  try {
    const message = String(req.body.message || '').trim();
    if (!message) {
      return res.status(400).json({
        success: false,
        message: 'Specify what additional information is requested from the player.'
      });
    }

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ success: false, message: 'Complaint not found.' });

    const prevStatus = complaint.status;
    complaint.status = 'Waiting for Information';
    complaint.assignedAdmin = req.user._id;
    complaint.messages.push({
      sender: req.user._id,
      senderRole: 'SUPER_ADMIN',
      message
    });
    complaint.statusHistory.push({
      previousStatus: prevStatus,
      newStatus: 'Waiting for Information',
      updatedBy: req.user._id,
      reason: message
    });
    await complaint.save();

    await createNotification({
      recipient: complaint.submittedBy,
      type: 'COMPLAINT_INFO_REQUESTED',
      title: `Info Requested: ${complaint.complaintId}`,
      message,
      entityType: 'Complaint',
      entityId: complaint._id,
      actionUrl: `/player/complaints/${complaint._id}`
    });

    await logAdminAction({
      adminId: req.user._id,
      action: 'COMPLAINT_INFO_REQUESTED',
      entityType: 'Complaint',
      entityId: complaint._id,
      previousValue: { status: prevStatus },
      newValue: { status: 'Waiting for Information' },
      reason: message,
      req
    });

    return res.json({
      success: true,
      message: 'Information request sent to player.',
      complaint
    });
  } catch (err) {
    return next(err);
  }
};

// ==========================================
// ADMIN VERIFICATION MANAGEMENT
// ==========================================
exports.listVerifications = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 15));
    const filter = {};
    if (req.query.status) filter.adminVerificationStatus = req.query.status;

    const [verifications, total] = await Promise.all([
      AccountVerification.find(filter)
        .populate('user', 'fullName verificationStatus accountStatus roles')
        .populate('reviewedBy', 'fullName')
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AccountVerification.countDocuments(filter)
    ]);

    const userIds = verifications.map((v) => v.user?._id).filter(Boolean);
    const players = await Player.find({ user: { $in: userIds } })
      .select('user playerCode phoneMasked playingRole location profilePhoto')
      .lean();
    const pMap = new Map(players.map((p) => [String(p.user), p]));

    return res.json({
      success: true,
      verifications: verifications.map((v) => ({
        ...v,
        playerProfile: pMap.get(String(v.user?._id)) || null
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

async function handleVerificationDecision({ req, res, next, targetStatus, action, notifType }) {
  try {
    const reason = requireReason(req.body);
    let verification = await AccountVerification.findById(req.params.id);
    if (!verification) {
      verification = await AccountVerification.findOne({ user: req.params.id });
    }
    if (!verification) {
      const player = await Player.findById(req.params.id).select('user');
      if (player) {
        verification = await AccountVerification.findOne({ user: player.user });
      }
    }
    if (!verification) {
      return res.status(404).json({ success: false, message: 'Verification record not found.' });
    }

    const prevStatus = verification.adminVerificationStatus;
    verification.adminVerificationStatus = targetStatus;
    verification.reviewedBy = req.user._id;
    verification.reviewedAt = new Date();
    if (targetStatus === 'Rejected') verification.rejectionReason = reason;
    verification.verificationHistory.push({
      action,
      previousStatus: prevStatus,
      newStatus: targetStatus,
      performedBy: req.user._id,
      reason
    });
    await verification.save();

    await User.updateOne(
      { _id: verification.user },
      { $set: { verificationStatus: targetStatus } }
    );
    await Player.updateOne(
      { user: verification.user },
      { $set: { verificationStatus: targetStatus } }
    );

    await createNotification({
      recipient: verification.user,
      type: notifType,
      title: `Player Verification ${targetStatus}`,
      message: `Your player verification status is now ${targetStatus}. Reason: ${reason}`,
      entityType: 'AccountVerification',
      entityId: verification._id,
      actionUrl: '/player/verification'
    });

    await logAdminAction({
      adminId: req.user._id,
      action,
      entityType: 'AccountVerification',
      entityId: verification._id,
      previousValue: { status: prevStatus },
      newValue: { status: targetStatus },
      reason,
      req
    });

    return res.json({
      success: true,
      message: `Verification marked ${targetStatus}.`,
      verification
    });
  } catch (err) {
    return next(err);
  }
}

exports.approveVerification = (req, res, next) =>
  handleVerificationDecision({
    req,
    res,
    next,
    targetStatus: 'Verified',
    action: 'PLAYER_VERIFIED',
    notifType: 'ADMIN_VERIFICATION_APPROVED'
  });

exports.rejectVerification = (req, res, next) =>
  handleVerificationDecision({
    req,
    res,
    next,
    targetStatus: 'Rejected',
    action: 'VERIFICATION_REJECTED',
    notifType: 'ADMIN_VERIFICATION_REJECTED'
  });

exports.requestVerificationDetails = (req, res, next) =>
  handleVerificationDecision({
    req,
    res,
    next,
    targetStatus: 'Pending Admin Verification',
    action: 'VERIFICATION_DETAILS_REQUESTED',
    notifType: 'ADMIN_VERIFICATION_INFO_REQUESTED'
  });

exports.suspendVerification = (req, res, next) =>
  handleVerificationDecision({
    req,
    res,
    next,
    targetStatus: 'Suspended',
    action: 'VERIFICATION_SUSPENDED',
    notifType: 'ADMIN_VERIFICATION_REJECTED'
  });

// ==========================================
// ADMIN NOTIFICATIONS & PLATFORM SETTINGS
// ==========================================
exports.listAllNotifications = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const [notifications, total] = await Promise.all([
      Notification.find()
        .populate('recipient', 'fullName roles')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments()
    ]);
    return res.json({
      success: true,
      notifications,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

exports.sendPlatformNotification = async (req, res, next) => {
  try {
    const { title, message, recipientId } = req.body;
    if (!title || !message) {
      return res.status(400).json({ success: false, message: 'Title and message are required.' });
    }

    let targets = [];
    if (recipientId) {
      targets = [recipientId];
    } else {
      const users = await User.find({ accountStatus: 'Active' }).select('_id');
      targets = users.map((u) => u._id);
    }

    await Promise.all(
      targets.map((recipient) =>
        createNotification({
          recipient,
          type: 'SYSTEM_ANNOUNCEMENT',
          title: title.trim(),
          message: message.trim(),
          entityType: 'Platform',
          actionUrl: '/notifications'
        })
      )
    );

    await logAdminAction({
      adminId: req.user._id,
      action: 'PLATFORM_NOTIFICATION_SENT',
      entityType: 'Notification',
      entityId: recipientId || 'BROADCAST',
      newValue: { title, recipientCount: targets.length },
      reason: 'Admin sent notification',
      req
    });

    return res.status(201).json({
      success: true,
      message: `Notification dispatched to ${targets.length} recipient(s).`
    });
  } catch (err) {
    return next(err);
  }
};

exports.getPlatformSettings = async (req, res, next) => {
  try {
    let settings = await PlatformSetting.findOne({ key: 'default' });
    if (!settings) settings = await PlatformSetting.create({ key: 'default' });
    return res.json({ success: true, settings });
  } catch (err) {
    return next(err);
  }
};

exports.updatePlatformSettings = async (req, res, next) => {
  try {
    let settings = await PlatformSetting.findOne({ key: 'default' });
    if (!settings) settings = new PlatformSetting({ key: 'default' });

    const prev = settings.toObject();
    const editable = [
      'platformName',
      'requireVerifiedPhoneForInvitations',
      'requireAdminVerificationForTournaments',
      'defaultPlayingXISize',
      'invitationExpiryHours',
      'allowPlayerSelfRegistration',
      'maintenanceBanner'
    ];
    for (const key of editable) {
      if (req.body[key] !== undefined) settings[key] = req.body[key];
    }
    settings.updatedBy = req.user._id;
    await settings.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'PLATFORM_SETTINGS_UPDATED',
      entityType: 'PlatformSetting',
      entityId: settings._id,
      previousValue: prev,
      newValue: settings.toObject(),
      reason: req.body.reason || 'Updated platform settings',
      req
    });

    return res.json({ success: true, message: 'Platform settings updated.', settings });
  } catch (err) {
    return next(err);
  }
};

// ==========================================
// ADMIN DELETE TOURNAMENT & AUCTION
// ==========================================
exports.deleteTournamentByAdmin = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const tournament = await Tournament.findOne({ _id: req.params.id, deletedAt: null });
    if (!tournament) return res.status(404).json({ success: false, message: 'Tournament not found.' });

    tournament.deletedAt = new Date();
    await tournament.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'TOURNAMENT_DELETED',
      entityType: 'Tournament',
      entityId: tournament._id,
      previousValue: { name: tournament.name, status: tournament.status },
      newValue: { deletedAt: tournament.deletedAt },
      reason,
      req
    });

    return res.json({ success: true, message: 'Tournament deleted cleanly.' });
  } catch (err) {
    return next(err);
  }
};

exports.deleteAuctionByAdmin = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const auction = await Auction.findOne({ _id: req.params.id, deletedAt: null });
    if (!auction) return res.status(404).json({ success: false, message: 'Auction not found.' });

    auctionEngine.clearAuctionTimer(auction._id);
    auction.deletedAt = new Date();
    if (auction.status === 'Live') auction.status = 'Canceled';
    await auction.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'AUCTION_DELETED',
      entityType: 'Auction',
      entityId: auction._id,
      previousValue: { name: auction.name, status: auction.status },
      newValue: { deletedAt: auction.deletedAt },
      reason,
      req
    });

    return res.json({ success: true, message: 'Auction deleted cleanly.' });
  } catch (err) {
    return next(err);
  }
};

// ==========================================
// ORGANIZER ROLE REQUESTS & DIRECT PROMOTION
// ==========================================
exports.listOrganizerRequests = async (req, res, next) => {
  try {
    const filter = { requestedRole: 'ORGANIZER' };
    if (req.query.status) filter.status = req.query.status;

    const requests = await RoleRequest.find(filter)
      .populate('user', 'fullName phone roles verificationStatus accountStatus')
      .populate('reviewedBy', 'fullName')
      .sort({ createdAt: -1 })
      .lean();

    const safeRequests = requests.map((r) => ({
      ...r,
      user: r.user
        ? {
            _id: r.user._id,
            fullName: r.user.fullName,
            phoneMasked: maskPhone(r.user.phone),
            roles: r.user.roles,
            verificationStatus: r.user.verificationStatus,
            accountStatus: r.user.accountStatus
          }
        : null
    }));

    return res.json({ success: true, requests: safeRequests });
  } catch (err) {
    return next(err);
  }
};

exports.approveOrganizerRequest = async (req, res, next) => {
  try {
    const roleReq = await RoleRequest.findById(req.params.id);
    if (!roleReq) return res.status(404).json({ success: false, message: 'Organizer request not found.' });

    const user = await User.findById(roleReq.user);
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

    if (!user.roles.includes('ORGANIZER')) {
      user.roles.push('ORGANIZER');
      await user.save();
    }

    roleReq.status = 'Approved';
    roleReq.reviewedBy = req.user._id;
    roleReq.reviewedAt = new Date();
    roleReq.reviewNote = String(req.body?.note || req.body?.reason || 'Approved by Super Admin').trim();
    await roleReq.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'USER_PROMOTED_ORGANIZER',
      entityType: 'User',
      entityId: user._id,
      newValue: { roles: user.roles, requestId: roleReq._id },
      reason: roleReq.reviewNote,
      req
    });

    await createNotification({
      recipient: user._id,
      type: 'SYSTEM_ANNOUNCEMENT',
      title: 'Organizer Access Approved!',
      message: 'Super Admin approved your Organizer request. You can now start tournaments, manage teams & players, and run auctions.',
      entityType: 'User',
      entityId: user._id,
      actionUrl: '/tournaments'
    });

    return res.json({
      success: true,
      message: `${user.fullName} is now an Organizer!`,
      request: roleReq,
      roles: user.roles
    });
  } catch (err) {
    return next(err);
  }
};

exports.rejectOrganizerRequest = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const roleReq = await RoleRequest.findById(req.params.id);
    if (!roleReq) return res.status(404).json({ success: false, message: 'Organizer request not found.' });

    roleReq.status = 'Rejected';
    roleReq.reviewedBy = req.user._id;
    roleReq.reviewedAt = new Date();
    roleReq.reviewNote = reason;
    await roleReq.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'ORGANIZER_REQUEST_REJECTED',
      entityType: 'User',
      entityId: roleReq.user,
      reason,
      req
    });

    await createNotification({
      recipient: roleReq.user,
      type: 'SYSTEM_ANNOUNCEMENT',
      title: 'Organizer Request Declined',
      message: `Your Organizer access request was declined. Reason: ${reason}`,
      entityType: 'User',
      entityId: roleReq.user,
      actionUrl: '/profile'
    });

    return res.json({ success: true, message: 'Organizer request rejected.', request: roleReq });
  } catch (err) {
    return next(err);
  }
};

exports.promoteToOrganizer = async (req, res, next) => {
  try {
    const player = await Player.findOne({
      $or: [{ _id: req.params.id }, { user: req.params.id }],
      deletedAt: null
    });
    const userId = player ? player.user : req.params.id;
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

    const prevRoles = [...user.roles];
    if (!user.roles.includes('ORGANIZER')) {
      user.roles.push('ORGANIZER');
      await user.save();
    }

    await RoleRequest.updateMany(
      { user: user._id, requestedRole: 'ORGANIZER', status: 'Pending' },
      {
        $set: {
          status: 'Approved',
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
          reviewNote: req.body?.reason || 'Directly promoted by Super Admin'
        }
      }
    );

    await logAdminAction({
      adminId: req.user._id,
      action: 'USER_PROMOTED_ORGANIZER',
      entityType: 'User',
      entityId: user._id,
      previousValue: { roles: prevRoles },
      newValue: { roles: user.roles },
      reason: req.body?.reason || 'Promoted player / team owner to Organizer',
      req
    });

    await createNotification({
      recipient: user._id,
      type: 'SYSTEM_ANNOUNCEMENT',
      title: 'Promoted to Organizer!',
      message: 'Super Admin granted you Organizer privileges to manage tournaments, teams, and auctions.',
      entityType: 'User',
      entityId: user._id,
      actionUrl: '/tournaments'
    });

    return res.json({
      success: true,
      message: `${user.fullName} granted Organizer role!`,
      roles: user.roles
    });
  } catch (err) {
    return next(err);
  }
};

exports.revokeOrganizer = async (req, res, next) => {
  try {
    const reason = requireReason(req.body);
    const player = await Player.findOne({
      $or: [{ _id: req.params.id }, { user: req.params.id }],
      deletedAt: null
    });
    const userId = player ? player.user : req.params.id;
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ success: false, message: 'User not found.' });

    const prevRoles = [...user.roles];
    user.roles = user.roles.filter((r) => r !== 'ORGANIZER');
    if (user.roles.length === 0) user.roles = ['PLAYER'];
    await user.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'USER_ORGANIZER_REVOKED',
      entityType: 'User',
      entityId: user._id,
      previousValue: { roles: prevRoles },
      newValue: { roles: user.roles },
      reason,
      req
    });

    return res.json({
      success: true,
      message: `Organizer role removed for ${user.fullName}.`,
      roles: user.roles
    });
  } catch (err) {
    return next(err);
  }
};
