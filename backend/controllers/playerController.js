const Player = require('../models/Player');
const User = require('../models/User');
const { notifySuperAdmins } = require('../services/notificationService');
const { normalizePhone, maskPhone } = require('../utils/phone');
const { buildSearchRegex } = require('../utils/sanitize');

function computeStatsImageStatus(screenshots = []) {
  if (!Array.isArray(screenshots) || screenshots.length === 0) return 'Not Submitted';
  const hasPending = screenshots.some((s) => (s.status || 'Pending Review') === 'Pending Review');
  if (hasPending) return 'Pending Review';
  const hasApproved = screenshots.some((s) => s.status === 'Approved');
  if (hasApproved) return 'Verified';
  return 'Rejected';
}

function parseNonNegInt(val) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

exports.listPlayers = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const filter = { deletedAt: null, accountStatus: 'Active' };

    if (req.query.role) filter.playingRole = req.query.role;
    if (req.query.verificationStatus) filter.verificationStatus = req.query.verificationStatus;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ fullName: rx }, { playerCode: rx }, { location: rx }];
    }

    const [players, total] = await Promise.all([
      Player.find(filter)
        .populate('teams', 'name shortName logo')
        .sort({ 'stats.runs': -1, createdAt: -1 })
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

exports.getMyPlayerProfile = async (req, res, next) => {
  try {
    const player = await Player.findOne({ user: req.user._id, deletedAt: null }).populate(
      'teams',
      'name shortName teamCode logo'
    );
    if (!player) {
      return res.status(404).json({ success: false, message: 'Player profile not found.' });
    }
    return res.json({ success: true, player });
  } catch (err) {
    return next(err);
  }
};

exports.updateMyPlayerProfile = async (req, res, next) => {
  try {
    const allowedFields = [
      'fullName',
      'dateOfBirth',
      'age',
      'location',
      'playingRole',
      'battingStyle',
      'bowlingStyle',
      'isOverseas',
      'playerCategory'
    ];
    const updates = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) updates[field] = req.body[field];
    }

    const player = await Player.findOneAndUpdate(
      { user: req.user._id, deletedAt: null },
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!player) {
      return res.status(404).json({ success: false, message: 'Player profile not found.' });
    }

    if (updates.fullName) {
      await User.updateOne({ _id: req.user._id }, { $set: { fullName: updates.fullName } });
    }

    return res.json({ success: true, message: 'Profile updated successfully.', player });
  } catch (err) {
    return next(err);
  }
};

exports.uploadAvatar = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Profile photo image is required.' });
    }
    const url = `/uploads/avatars/${req.file.filename}`;
    const player = await Player.findOneAndUpdate(
      { user: req.user._id, deletedAt: null },
      { $set: { profilePhoto: url } },
      { new: true }
    );
    return res.json({ success: true, message: 'Profile photo updated.', profilePhoto: url, player });
  } catch (err) {
    return next(err);
  }
};

exports.uploadStatsScreenshot = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Screenshot image is required.' });
    }
    const player = await Player.findOne({ user: req.user._id, deletedAt: null });
    if (!player) {
      return res.status(404).json({ success: false, message: 'Player profile not found.' });
    }

    const entry = {
      filename: req.file.filename,
      originalName: req.file.originalname,
      url: `/uploads/stats/${req.file.filename}`,
      caption: String(req.body.caption || '').trim().slice(0, 200),
      claimedStats: {
        matches: parseNonNegInt(req.body.matches),
        innings: parseNonNegInt(req.body.innings),
        runs: parseNonNegInt(req.body.runs),
        highScore: parseNonNegInt(req.body.highScore),
        thirties: parseNonNegInt(req.body.thirties),
        fifties: parseNonNegInt(req.body.fifties),
        hundreds: parseNonNegInt(req.body.hundreds),
        wickets: parseNonNegInt(req.body.wickets),
        catches: parseNonNegInt(req.body.catches)
      },
      status: 'Pending Review',
      uploadedAt: new Date()
    };

    player.statsScreenshots.push(entry);
    player.statsImageStatus = computeStatsImageStatus(player.statsScreenshots);
    await player.save();

    await notifySuperAdmins({
      type: 'SYSTEM_ANNOUNCEMENT',
      title: 'Stats Image Uploaded for Review',
      message: `${player.fullName} uploaded a cricket statistics image (${entry.caption || entry.originalName}).`,
      entityType: 'Player',
      entityId: player._id,
      actionUrl: '/admin/players'
    });

    const created = player.statsScreenshots[player.statsScreenshots.length - 1];
    return res.status(201).json({
      success: true,
      message: 'Statistics screenshot uploaded with Pending Review status.',
      screenshot: created,
      statsImageStatus: player.statsImageStatus,
      player
    });
  } catch (err) {
    return next(err);
  }
};

exports.deleteMyStatsScreenshot = async (req, res, next) => {
  try {
    const player = await Player.findOne({ user: req.user._id, deletedAt: null });
    if (!player) {
      return res.status(404).json({ success: false, message: 'Player profile not found.' });
    }

    const idx = player.statsScreenshots.findIndex(
      (s) => String(s._id) === String(req.params.screenshotId)
    );
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'Stats screenshot not found.' });
    }

    if (player.statsScreenshots[idx].status === 'Approved') {
      return res.status(400).json({
        success: false,
        message: 'Approved statistics screenshots cannot be deleted.'
      });
    }

    player.statsScreenshots.splice(idx, 1);
    player.statsImageStatus = computeStatsImageStatus(player.statsScreenshots);
    await player.save();

    return res.json({
      success: true,
      message: 'Stats screenshot removed.',
      statsImageStatus: player.statsImageStatus,
      player
    });
  } catch (err) {
    return next(err);
  }
};

exports.computeStatsImageStatus = computeStatsImageStatus;

exports.lookupPlayerByPhone = async (req, res, next) => {
  try {
    const rawPhone = req.query.phone || '';
    const normalized = normalizePhone(rawPhone);
    if (!normalized || normalized.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Enter a valid registered mobile number.'
      });
    }

    const user = await User.findOne({ phone: normalized }).select(
      'fullName phone phoneVerified verificationStatus accountStatus roles'
    );
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No registered player found with this mobile number.'
      });
    }
    if (user.accountStatus !== 'Active') {
      return res.status(403).json({
        success: false,
        message: `Player account is currently ${user.accountStatus}.`
      });
    }

    const player = await Player.findOne({ user: user._id, deletedAt: null })
      .select('playerCode fullName playingRole battingStyle bowlingStyle verificationStatus profilePhoto stats awards appreciations')
      .lean();

    return res.json({
      success: true,
      player: {
        userId: user._id,
        playerId: player?._id || null,
        playerCode: player?.playerCode || '',
        fullName: player?.fullName || user.fullName,
        phoneMasked: maskPhone(user.phone),
        playingRole: player?.playingRole || 'All-Rounder',
        battingStyle: player?.battingStyle || '',
        bowlingStyle: player?.bowlingStyle || '',
        verificationStatus: user.verificationStatus,
        phoneVerified: user.phoneVerified,
        accountStatus: user.accountStatus,
        roles: user.roles,
        stats: player?.stats || {},
        awards: player?.awards || {}
      }
    });
  } catch (err) {
    return next(err);
  }
};

exports.getPlayerById = async (req, res, next) => {
  try {
    const player = await Player.findOne({
      $or: [{ _id: req.params.id }, { user: req.params.id }],
      deletedAt: null
    }).populate('teams', 'name shortName teamCode logo');

    if (!player) {
      return res.status(404).json({ success: false, message: 'Player not found.' });
    }

    return res.json({ success: true, player });
  } catch (err) {
    return next(err);
  }
};
