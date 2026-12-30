const Team = require('../models/Team');
const User = require('../models/User');
const Player = require('../models/Player');
const { generateCode } = require('../utils/sequence');
const { normalizePhone } = require('../utils/phone');
const { buildSearchRegex } = require('../utils/sanitize');

exports.listTeams = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const filter = { deletedAt: null, accountStatus: 'Active' };

    if (req.query.verificationStatus) filter.verificationStatus = req.query.verificationStatus;
    if (req.query.city) {
      const cityRx = buildSearchRegex(req.query.city);
      if (cityRx) filter.city = cityRx;
    }
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ name: rx }, { shortName: rx }, { teamCode: rx }, { city: rx }];
    }

    const [teams, total] = await Promise.all([
      Team.find(filter)
        .populate('owner', 'fullName')
        .populate('captain', 'fullName')
        .populate('viceCaptain', 'fullName')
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

exports.getMyTeams = async (req, res, next) => {
  try {
    const teams = await Team.find({
      deletedAt: null,
      $or: [
        { owner: req.user._id },
        { captain: req.user._id },
        { viceCaptain: req.user._id },
        { players: req.user._id }
      ]
    })
      .populate('owner', 'fullName')
      .populate('captain', 'fullName')
      .populate('viceCaptain', 'fullName')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({ success: true, teams });
  } catch (err) {
    return next(err);
  }
};

exports.getTeamById = async (req, res, next) => {
  try {
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null })
      .populate('owner', 'fullName')
      .populate('captain', 'fullName')
      .populate('viceCaptain', 'fullName')
      .populate('players', 'fullName verificationStatus accountStatus')
      .lean();

    if (!team) {
      return res.status(404).json({ success: false, message: 'Team not found.' });
    }

    const playerProfiles = await Player.find({ user: { $in: team.players.map((p) => p._id) } })
      .select('user playerCode fullName phoneMasked playingRole battingStyle bowlingStyle profilePhoto verificationStatus')
      .lean();

    return res.json({ success: true, team, playerProfiles });
  } catch (err) {
    return next(err);
  }
};

exports.createTeam = async (req, res, next) => {
  try {
    const { name, shortName, city, logo, captainId } = req.body;
    const teamCode = await generateCode('team', 'LC-TM-');

    const initialPlayers = [req.user._id];
    let assignedCaptain = req.user._id;

    if (captainId) {
      const capUser = await User.findOne({ _id: captainId, accountStatus: 'Active' });
      if (!capUser) {
        return res.status(404).json({ success: false, message: 'Selected captain not found or inactive.' });
      }
      assignedCaptain = capUser._id;
      if (String(capUser._id) !== String(req.user._id)) {
        initialPlayers.push(capUser._id);
      }
      if (!capUser.hasRole('CAPTAIN')) {
        capUser.roles.push('CAPTAIN');
        await capUser.save();
      }
    }

    if (!req.user.hasRole('TEAM_OWNER')) {
      req.user.roles.push('TEAM_OWNER');
    }
    if (String(assignedCaptain) === String(req.user._id) && !req.user.hasRole('CAPTAIN')) {
      req.user.roles.push('CAPTAIN');
    }
    await req.user.save();

    const team = await Team.create({
      teamCode,
      name: name.trim(),
      shortName: shortName.trim().toUpperCase(),
      city: city ? city.trim() : '',
      logo: logo || '',
      owner: req.user._id,
      captain: assignedCaptain,
      players: [...new Set(initialPlayers.map(String))],
      accountStatus: 'Active',
      verificationStatus: 'Unverified'
    });

    await Player.updateMany(
      { user: { $in: team.players } },
      { $addToSet: { teams: team._id } }
    );

    return res.status(201).json({ success: true, message: 'Team created successfully.', team });
  } catch (err) {
    return next(err);
  }
};

exports.updateTeam = async (req, res, next) => {
  try {
    const allowed = ['name', 'shortName', 'city', 'logo'];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        req.team[key] = key === 'shortName' ? String(req.body[key]).trim().toUpperCase() : req.body[key];
      }
    }
    await req.team.save();
    return res.json({ success: true, message: 'Team updated successfully.', team: req.team });
  } catch (err) {
    return next(err);
  }
};

exports.joinTeam = async (req, res, next) => {
  try {
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null });
    if (!team) {
      return res.status(404).json({ success: false, message: 'Team not found.' });
    }
    if (team.accountStatus !== 'Active') {
      return res.status(403).json({
        success: false,
        message: `Cannot join team because it is currently ${team.accountStatus}.`
      });
    }

    const alreadyMember = team.players.some((p) => String(p) === String(req.user._id));
    if (alreadyMember) {
      return res.status(400).json({ success: false, message: 'You are already a member of this team.' });
    }

    team.players.push(req.user._id);
    await team.save();
    await Player.updateOne({ user: req.user._id }, { $addToSet: { teams: team._id } });

    return res.json({ success: true, message: `Joined ${team.name} successfully.`, team });
  } catch (err) {
    return next(err);
  }
};

exports.assignCaptain = async (req, res, next) => {
  try {
    const { captainId, phone } = req.body;
    let capUser = null;
    if (captainId) {
      capUser = await User.findOne({ _id: captainId, accountStatus: 'Active' });
    } else if (phone) {
      const normalized = normalizePhone(phone);
      capUser = await User.findOne({ phone: normalized, accountStatus: 'Active' });
    }
    if (!capUser || !capUser.phoneVerified) {
      return res.status(400).json({
        success: false,
        message: 'Designated captain must be an active, phone-verified registered player.'
      });
    }

    req.team.captain = capUser._id;
    if (!req.team.players.some((p) => String(p) === String(capUser._id))) {
      req.team.players.push(capUser._id);
    }
    await req.team.save();

    if (!capUser.hasRole('CAPTAIN')) {
      capUser.roles.push('CAPTAIN');
      await capUser.save();
    }
    await Player.updateOne({ user: capUser._id }, { $addToSet: { teams: req.team._id } });

    return res.json({
      success: true,
      message: `${capUser.fullName} assigned as team captain.`,
      team: req.team
    });
  } catch (err) {
    return next(err);
  }
};

exports.assignViceCaptain = async (req, res, next) => {
  try {
    const { viceCaptainId, phone } = req.body;
    let vcUser = null;
    if (viceCaptainId) {
      vcUser = await User.findOne({ _id: viceCaptainId, accountStatus: 'Active' });
    } else if (phone) {
      const normalized = normalizePhone(phone);
      vcUser = await User.findOne({ phone: normalized, accountStatus: 'Active' });
    }
    if (!vcUser || !vcUser.phoneVerified) {
      return res.status(400).json({
        success: false,
        message: 'Designated vice-captain must be an active, phone-verified registered player.'
      });
    }

    req.team.viceCaptain = vcUser._id;
    if (!req.team.players.some((p) => String(p) === String(vcUser._id))) {
      req.team.players.push(vcUser._id);
    }
    await req.team.save();

    if (!vcUser.hasRole('VC_CAPTAIN')) {
      vcUser.roles.push('VC_CAPTAIN');
      await vcUser.save();
    }
    await Player.updateOne({ user: vcUser._id }, { $addToSet: { teams: req.team._id } });

    return res.json({
      success: true,
      message: `${vcUser.fullName} assigned as team vice-captain (VC).`,
      team: req.team
    });
  } catch (err) {
    return next(err);
  }
};

exports.addPlayerToTeam = async (req, res, next) => {
  try {
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null });
    if (!team) {
      return res.status(404).json({ success: false, message: 'Team not found.' });
    }
    if (team.accountStatus !== 'Active') {
      return res.status(403).json({ success: false, message: `Team is ${team.accountStatus}.` });
    }

    const isOwner = team.owner && team.owner.equals(req.user._id);
    const isCaptain = team.captain && team.captain.equals(req.user._id);
    if (!isOwner && !isCaptain && !req.user.hasRole('ORGANIZER') && !req.user.hasRole('SUPER_ADMIN')) {
      return res.status(403).json({
        success: false,
        message: 'Only team owner, captain, organizer, or super admin can add players to this team.'
      });
    }

    const { playerId, phone } = req.body;
    let targetUser = null;
    if (playerId) {
      targetUser = await User.findOne({ _id: playerId, accountStatus: 'Active' });
    } else if (phone) {
      const normalized = normalizePhone(phone);
      targetUser = await User.findOne({ phone: normalized, accountStatus: 'Active' });
    }

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'Active registered player not found.'
      });
    }

    if (team.players.some((p) => String(p) === String(targetUser._id))) {
      return res.status(409).json({
        success: false,
        message: `${targetUser.fullName} is already a member of ${team.name}.`
      });
    }

    team.players.push(targetUser._id);
    await team.save();
    await Player.updateOne({ user: targetUser._id }, { $addToSet: { teams: team._id } });

    return res.json({
      success: true,
      message: `${targetUser.fullName} added to ${team.name}.`,
      team
    });
  } catch (err) {
    return next(err);
  }
};

exports.removePlayerFromTeam = async (req, res, next) => {
  try {
    const team = await Team.findOne({ _id: req.params.id, deletedAt: null });
    if (!team) {
      return res.status(404).json({ success: false, message: 'Team not found.' });
    }
    const { playerId } = req.params;
    const isOwner = team.owner && team.owner.equals(req.user._id);
    const isCaptain = team.captain && team.captain.equals(req.user._id);
    if (!isOwner && !isCaptain && !req.user.hasRole('ORGANIZER') && !req.user.hasRole('SUPER_ADMIN')) {
      return res.status(403).json({ success: false, message: 'Not authorized to manage this team roster.' });
    }

    team.players = team.players.filter((p) => String(p) !== String(playerId));
    if (team.captain && String(team.captain) === String(playerId)) {
      team.captain = team.owner;
    }
    if (team.viceCaptain && String(team.viceCaptain) === String(playerId)) {
      team.viceCaptain = null;
    }
    await team.save();
    await Player.updateOne({ user: playerId }, { $pull: { teams: team._id } });

    return res.json({ success: true, message: 'Player removed from team.', team });
  } catch (err) {
    return next(err);
  }
};
