const Match = require('../models/Match');
const Team = require('../models/Team');
const Tournament = require('../models/Tournament');
const Player = require('../models/Player');
const User = require('../models/User');
const PlayerInvitation = require('../models/PlayerInvitation');
const { generateCode } = require('../utils/sequence');
const { normalizePhone, maskPhone } = require('../utils/phone');
const { buildSearchRegex } = require('../utils/sanitize');
const { createNotification, notifySuperAdmins } = require('../services/notificationService');
const { creditAwardTags } = require('../services/playerCareerService');
const {
  emitMatchUpdate,
  recordBall,
  swapStrike,
  setCreasePlayers,
  undoLastBall,
  computeAndFinalizeMatch,
  formatOvers
} = require('../services/matchScoringService');

const MIN_TEAM_MEMBERS_TO_START = 8;

async function resolveRegisteredUsersByPhones(phonesInput = []) {
  const rawList = Array.isArray(phonesInput)
    ? phonesInput.map((s) => String(s || '').trim()).filter(Boolean)
    : String(phonesInput || '')
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  if (rawList.length === 0) return [];

  const normalizedList = [];
  for (const raw of rawList) {
    normalizedList.push(normalizePhone(raw));
  }
  const uniquePhones = [...new Set(normalizedList)];

  const users = await User.find({
    phone: { $in: uniquePhones },
    accountStatus: 'Active'
  }).select('_id fullName phone phoneVerified roles verificationStatus');

  const byPhone = new Map(users.map((u) => [u.phone, u]));
  const missing = uniquePhones.filter((p) => !byPhone.has(p));
  if (missing.length > 0) {
    const err = new Error(
      `Only registered active players can participate. Mobile number not registered: ${missing.map(maskPhone).join(', ')}`
    );
    err.statusCode = 400;
    err.code = 'UNREGISTERED_MOBILE';
    throw err;
  }

  return uniquePhones.map((p) => byPhone.get(p));
}

async function validateMinimumTeamMembers(match) {
  if (match.isIndividual) {
    const unregA = (match.individualRoster?.teamA || []).filter((r) => !r.user);
    const unregB = (match.individualRoster?.teamB || []).filter((r) => !r.user);
    if (unregA.length > 0 || unregB.length > 0) {
      const err = new Error(
        'Every player must be added as a registered player using their registered mobile number before starting.'
      );
      err.statusCode = 400;
      err.code = 'REGISTERED_PLAYERS_ONLY';
      throw err;
    }

    const sideASet = new Set([
      ...(match.individualRoster?.teamA || []).map((r) => String(r.user)),
      ...(match.squads?.teamA || []).map(String)
    ]);
    const sideBSet = new Set([
      ...(match.individualRoster?.teamB || []).map((r) => String(r.user)),
      ...(match.squads?.teamB || []).map(String)
    ]);

    if (match.teamA) {
      const tA = await Team.findById(match.teamA).select('players');
      for (const pid of tA?.players || []) sideASet.add(String(pid));
    }
    if (match.teamB) {
      const tB = await Team.findById(match.teamB).select('players');
      for (const pid of tB?.players || []) sideBSet.add(String(pid));
    }

    const sideACount = sideASet.size;
    const sideBCount = sideBSet.size;

    if (sideACount < MIN_TEAM_MEMBERS_TO_START || sideBCount < MIN_TEAM_MEMBERS_TO_START) {
      const err = new Error(
        `Match can only start after adding minimum ${MIN_TEAM_MEMBERS_TO_START} registered players by mobile number in each team (${match.teamAName || 'Side A'}: ${sideACount}/${MIN_TEAM_MEMBERS_TO_START}, ${match.teamBName || 'Side B'}: ${sideBCount}/${MIN_TEAM_MEMBERS_TO_START}).`
      );
      err.statusCode = 400;
      err.code = 'MIN_TEAM_MEMBERS_REQUIRED';
      throw err;
    }
    return { teamA: null, teamB: null, sideACount, sideBCount };
  }

  const [teamA, teamB] = await Promise.all([
    Team.findById(match.teamA),
    Team.findById(match.teamB)
  ]);

  const sideASet = new Set([
    ...(teamA?.players || []).map(String),
    ...(match.squads?.teamA || []).map(String)
  ]);
  const sideBSet = new Set([
    ...(teamB?.players || []).map(String),
    ...(match.squads?.teamB || []).map(String)
  ]);

  const teamACount = sideASet.size;
  const teamBCount = sideBSet.size;

  if (teamACount < MIN_TEAM_MEMBERS_TO_START || teamBCount < MIN_TEAM_MEMBERS_TO_START) {
    const err = new Error(
      `Match can only start after adding minimum ${MIN_TEAM_MEMBERS_TO_START} registered players by mobile number in each team (${teamA?.name || 'Team A'}: ${teamACount}/${MIN_TEAM_MEMBERS_TO_START}, ${teamB?.name || 'Team B'}: ${teamBCount}/${MIN_TEAM_MEMBERS_TO_START}).`
    );
    err.statusCode = 400;
    err.code = 'MIN_TEAM_MEMBERS_REQUIRED';
    throw err;
  }

  return { teamA, teamB, teamACount, teamBCount };
}

exports.listMatches = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 15));
    const filter = { deletedAt: null };

    if (req.query.status) filter.status = req.query.status;
    if (req.query.tournament) filter.tournament = req.query.tournament;
    if (req.query.ballType) filter.ballType = req.query.ballType;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ title: rx }, { matchCode: rx }, { venue: rx }];
    }

    const [matches, total] = await Promise.all([
      Match.find(filter)
        .populate('teamA', 'name shortName logo captain owner')
        .populate('teamB', 'name shortName logo captain owner')
        .populate('tournament', 'name tournamentCode')
        .populate('organizer', 'fullName')
        .sort({ scheduledAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Match.countDocuments(filter)
    ]);

    const enriched = matches.map((m) => ({
      ...m,
      innings: (m.innings || []).map((inn) => ({
        ...inn,
        oversText: formatOvers(inn.balls)
      }))
    }));

    return res.json({
      success: true,
      matches: enriched,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMatchById = async (req, res, next) => {
  try {
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null })
      .populate('teamA', 'name shortName logo captain viceCaptain owner city players')
      .populate('teamB', 'name shortName logo captain viceCaptain owner city players')
      .populate({
        path: 'teamA',
        populate: { path: 'players', select: 'fullName verificationStatus accountStatus' }
      })
      .populate({
        path: 'teamB',
        populate: { path: 'players', select: 'fullName verificationStatus accountStatus' }
      })
      .populate('tournament', 'name tournamentCode')
      .populate('organizer', 'fullName')
      .populate('umpires', 'fullName verificationStatus')
      .populate('captains.teamA', 'fullName')
      .populate('captains.teamB', 'fullName')
      .populate('viceCaptains.teamA', 'fullName')
      .populate('viceCaptains.teamB', 'fullName')
      .populate('individualRoster.teamA.user', 'fullName verificationStatus accountStatus')
      .populate('individualRoster.teamB.user', 'fullName verificationStatus accountStatus')
      .populate('squads.teamA', 'fullName verificationStatus accountStatus')
      .populate('squads.teamB', 'fullName verificationStatus accountStatus')
      .populate('playingXI.teamA', 'fullName verificationStatus')
      .populate('playingXI.teamB', 'fullName verificationStatus')
      .populate('innings.battingTeam', 'name shortName')
      .populate('innings.bowlingTeam', 'name shortName')
      .populate('innings.striker', 'fullName')
      .populate('innings.nonStriker', 'fullName')
      .populate('innings.currentBowler', 'fullName')
      .populate('innings.lastOverBowler', 'fullName')
      .populate('innings.battingStats.player', 'fullName')
      .populate('innings.bowlingStats.player', 'fullName')
      .populate('milestones.player', 'fullName')
      .populate('result.winnerTeam', 'name shortName')
      .populate('awards.playerOfTheMatch', 'fullName')
      .populate('awards.bestPlayer', 'fullName')
      .populate('awards.bestBatsman', 'fullName')
      .populate('awards.bestBowler', 'fullName')
      .populate('awards.mvp', 'fullName')
      .populate('startApproval.requestedBy', 'fullName')
      .lean();

    if (!match) {
      return res.status(404).json({ success: false, message: 'Match not found.' });
    }

    match.innings = (match.innings || []).map((inn) => ({
      ...inn,
      oversText: formatOvers(inn.balls)
    }));

    return res.json({ success: true, match });
  } catch (err) {
    return next(err);
  }
};

exports.createMatch = async (req, res, next) => {
  try {
    const {
      title,
      tournamentId,
      matchType,
      ballType,
      oversPerSide,
      playingXISize,
      requireVerifiedPlayers,
      requireAdminVerifiedPlayers,
      venue,
      scheduledAt,
      teamAId,
      teamBId,
      umpireIds,
      umpirePhones
    } = req.body;

    if (String(teamAId) === String(teamBId)) {
      return res.status(400).json({
        success: false,
        message: 'Team A and Team B must be different teams.'
      });
    }

    const [teamA, teamB] = await Promise.all([
      Team.findOne({ _id: teamAId, deletedAt: null }),
      Team.findOne({ _id: teamBId, deletedAt: null })
    ]);
    if (!teamA || !teamB) {
      return res.status(404).json({ success: false, message: 'Participating team not found.' });
    }
    if (teamA.accountStatus !== 'Active' || teamB.accountStatus !== 'Active') {
      return res.status(400).json({
        success: false,
        message: 'Blocked or suspended teams cannot be scheduled in a new match.'
      });
    }

    const resolvedUmpires = new Set((Array.isArray(umpireIds) ? umpireIds : []).map(String));
    if (umpirePhones) {
      const umpUsers = await resolveRegisteredUsersByPhones(umpirePhones);
      for (const u of umpUsers) resolvedUmpires.add(String(u._id));
    }

    const matchCode = await generateCode('match', 'LC-MCH-');
    const match = await Match.create({
      matchCode,
      title: title ? title.trim() : `${teamA.shortName} vs ${teamB.shortName}`,
      tournament: tournamentId || null,
      matchType: matchType || (tournamentId ? 'Tournament' : 'Friendly'),
      isIndividual: false,
      ballType: ballType || 'Tennis Ball',
      oversPerSide: Number(oversPerSide) || 10,
      playingXISize: Number(playingXISize) || 11,
      requireVerifiedPlayers: requireVerifiedPlayers !== undefined ? Boolean(requireVerifiedPlayers) : true,
      requireAdminVerifiedPlayers: Boolean(requireAdminVerifiedPlayers),
      venue: venue || 'Local Ground',
      scheduledAt: scheduledAt ? new Date(scheduledAt) : new Date(),
      organizer: req.user._id,
      teamA: teamA._id,
      teamB: teamB._id,
      teamAName: teamA.name,
      teamBName: teamB.name,
      captains: {
        teamA: teamA.captain || null,
        teamB: teamB.captain || null
      },
      viceCaptains: {
        teamA: teamA.viceCaptain || null,
        teamB: teamB.viceCaptain || null
      },
      umpires: [...resolvedUmpires],
      status: 'Scheduled'
    });

    if (tournamentId) {
      await Tournament.updateOne(
        { _id: tournamentId },
        {
          $addToSet: {
            matches: match._id,
            teams: { $each: [teamA._id, teamB._id] }
          }
        }
      );
    }

    return res.status(201).json({ success: true, message: 'Match created successfully.', match });
  } catch (err) {
    return next(err);
  }
};

exports.createIndividualMatch = async (req, res, next) => {
  try {
    const {
      title,
      teamAId,
      teamBId,
      teamAName,
      teamBName,
      ballType,
      oversPerSide,
      playingXISize,
      venue,
      scheduledAt,
      teamAPhones,
      teamBPhones,
      teamAPlayers,
      teamBPlayers,
      captainBPhone,
      vcCaptainAPhone,
      vcCaptainBPhone,
      umpirePhone,
      autoStart,
      requestApproval,
      requestNote,
      tossWinnerSide,
      tossDecision,
      strikerId,
      nonStrikerId,
      bowlerId
    } = req.body;

    // Reject un-phoned guest plain names because every match player must be added by registered mobile number
    if ((teamAPlayers && !teamAPhones) || (teamBPlayers && !teamBPhones)) {
      return res.status(400).json({
        success: false,
        code: 'REGISTERED_PLAYERS_ONLY',
        message: 'Add every player using their registered mobile number before creating/starting a match.'
      });
    }

    let teamADoc = null;
    let teamBDoc = null;
    if (teamAId && teamBId && String(teamAId) !== String(teamBId)) {
      [teamADoc, teamBDoc] = await Promise.all([
        Team.findOne({ _id: teamAId, deletedAt: null, accountStatus: 'Active' }).populate('players', '_id fullName'),
        Team.findOne({ _id: teamBId, deletedAt: null, accountStatus: 'Active' }).populate('players', '_id fullName')
      ]);
    }

    const resolvedTeamAName = (teamADoc?.name || teamAName || `${req.user.fullName}'s XI`).trim();
    const resolvedTeamBName = (teamBDoc?.name || teamBName || 'Challengers XI').trim();

    const [usersAFromPhone, usersBFromPhone] = await Promise.all([
      resolveRegisteredUsersByPhones(teamAPhones),
      resolveRegisteredUsersByPhones(teamBPhones)
    ]);

    const rosterA = [{ user: req.user._id, name: req.user.fullName }];
    const sideASeen = new Set([String(req.user._id)]);
    for (const p of teamADoc?.players || []) {
      if (!sideASeen.has(String(p._id))) {
        rosterA.push({ user: p._id, name: p.fullName });
        sideASeen.add(String(p._id));
      }
    }
    for (const u of usersAFromPhone) {
      if (!sideASeen.has(String(u._id))) {
        rosterA.push({ user: u._id, name: u.fullName });
        sideASeen.add(String(u._id));
      }
    }

    const rosterB = [];
    const sideBSeen = new Set();
    for (const p of teamBDoc?.players || []) {
      if (!sideBSeen.has(String(p._id)) && !sideASeen.has(String(p._id))) {
        rosterB.push({ user: p._id, name: p.fullName });
        sideBSeen.add(String(p._id));
      }
    }
    for (const u of usersBFromPhone) {
      if (sideASeen.has(String(u._id))) {
        return res.status(409).json({
          success: false,
          message: `${u.fullName} cannot play for both teams in the same match.`
        });
      }
      if (!sideBSeen.has(String(u._id))) {
        rosterB.push({ user: u._id, name: u.fullName });
        sideBSeen.add(String(u._id));
      }
    }

    let captainBId = teamBDoc?.captain || (rosterB[0]?.user || null);
    let vcAId = teamADoc?.viceCaptain || null;
    let vcBId = teamBDoc?.viceCaptain || null;
    const umpires = [];

    if (captainBPhone) {
      const [capBUser] = await resolveRegisteredUsersByPhones([captainBPhone]);
      if (capBUser) captainBId = capBUser._id;
    }
    if (vcCaptainAPhone) {
      const [vcAUser] = await resolveRegisteredUsersByPhones([vcCaptainAPhone]);
      if (vcAUser) vcAId = vcAUser._id;
    }
    if (vcCaptainBPhone) {
      const [vcBUser] = await resolveRegisteredUsersByPhones([vcCaptainBPhone]);
      if (vcBUser) vcBId = vcBUser._id;
    }
    if (umpirePhone) {
      const umpUsers = await resolveRegisteredUsersByPhones(umpirePhone);
      for (const u of umpUsers) umpires.push(u._id);
    }

    const matchCode = await generateCode('match', 'LC-IND-');
    const safeOvers = Math.min(50, Math.max(1, Number(oversPerSide) || 6));
    const safeXI = Math.min(11, Math.max(8, Number(playingXISize) || 8));

    const matchData = {
      matchCode,
      title: title && title.trim() ? title.trim() : `${resolvedTeamAName} vs ${resolvedTeamBName}`,
      tournament: null,
      matchType: 'Individual',
      isIndividual: true,
      ballType: ballType === 'Leather Ball' ? 'Leather Ball' : 'Tennis Ball',
      oversPerSide: safeOvers,
      playingXISize: safeXI,
      requireVerifiedPlayers: false,
      requireAdminVerifiedPlayers: false,
      venue: venue && venue.trim() ? venue.trim() : 'Local Ground',
      scheduledAt: scheduledAt ? new Date(scheduledAt) : new Date(),
      organizer: req.user._id,
      teamA: teamADoc ? teamADoc._id : null,
      teamB: teamBDoc ? teamBDoc._id : null,
      teamAName: resolvedTeamAName,
      teamBName: resolvedTeamBName,
      captains: {
        teamA: teamADoc?.captain || req.user._id,
        teamB: captainBId
      },
      viceCaptains: {
        teamA: vcAId,
        teamB: vcBId
      },
      umpires,
      individualRoster: { teamA: rosterA, teamB: rosterB },
      squads: {
        teamA: rosterA.map((r) => r.user),
        teamB: rosterB.map((r) => r.user)
      },
      status: 'Scheduled'
    };

    if (requestApproval) {
      await validateMinimumTeamMembers(matchData);
      matchData.startApproval = {
        status: 'Pending',
        requestedBy: req.user._id,
        requestedAt: new Date(),
        requestNote: String(requestNote || 'Requesting admin approval to start individual match').trim(),
        pendingStartPayload: {
          tossWinnerSide: tossWinnerSide === 'teamB' ? 'teamB' : 'teamA',
          decision: tossDecision === 'Bowl' ? 'Bowl' : 'Bat',
          strikerId,
          nonStrikerId,
          bowlerId
        }
      };
    } else if (autoStart) {
      await validateMinimumTeamMembers(matchData);

      const winnerSide = tossWinnerSide === 'teamB' ? 'teamB' : 'teamA';
      const decision = tossDecision === 'Bowl' ? 'Bowl' : 'Bat';
      const battingSide =
        decision === 'Bat' ? winnerSide : winnerSide === 'teamA' ? 'teamB' : 'teamA';
      const bowlingSide = battingSide === 'teamA' ? 'teamB' : 'teamA';
      const battingRoster = battingSide === 'teamA' ? rosterA : rosterB;
      const bowlingRoster = bowlingSide === 'teamA' ? rosterA : rosterB;

      const pickedStriker = battingRoster.find((p) => String(p.user) === String(strikerId)) || battingRoster[0];
      const pickedNonStriker =
        battingRoster.find((p) => String(p.user) === String(nonStrikerId) && String(p.user) !== String(pickedStriker?.user)) ||
        battingRoster[1];
      const pickedBowler = bowlingRoster.find((p) => String(p.user) === String(bowlerId)) || bowlingRoster[0];

      matchData.toss = {
        winner: winnerSide === 'teamA' ? matchData.teamA : matchData.teamB,
        winnerSide,
        winnerName: winnerSide === 'teamA' ? resolvedTeamAName : resolvedTeamBName,
        decision
      };
      matchData.status = 'Live';
      matchData.currentInnings = 1;
      matchData.innings = [
        {
          inningsNumber: 1,
          battingTeam: battingSide === 'teamA' ? matchData.teamA : matchData.teamB,
          bowlingTeam: bowlingSide === 'teamA' ? matchData.teamA : matchData.teamB,
          battingSide,
          battingTeamName: battingSide === 'teamA' ? resolvedTeamAName : resolvedTeamBName,
          bowlingTeamName: bowlingSide === 'teamA' ? resolvedTeamAName : resolvedTeamBName,
          striker: pickedStriker?.user || undefined,
          strikerName: pickedStriker?.name || '',
          nonStriker: pickedNonStriker?.user || undefined,
          nonStrikerName: pickedNonStriker?.name || '',
          currentBowler: pickedBowler?.user || undefined,
          currentBowlerName: pickedBowler?.name || ''
        }
      ];
    }

    const match = await Match.create(matchData);
    await emitMatchUpdate(match._id);

    if (requestApproval) {
      await notifySuperAdmins({
        type: 'SYSTEM_ANNOUNCEMENT',
        title: `Match Start Approval Request: ${match.title}`,
        message: `${req.user.fullName} requested Admin approval to start ${match.title}.`,
        entityType: 'Match',
        entityId: match._id,
        actionUrl: '/admin/matches'
      });
    }

    return res.status(201).json({
      success: true,
      message: requestApproval
        ? 'Individual match created and start approval request sent to Super Admin!'
        : autoStart
        ? 'Individual match created and started live!'
        : 'Individual match created! Add registered players by mobile number (min 8 each) to start.',
      match
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateMatch = async (req, res, next) => {
  try {
    if (req.match.status === 'Completed') {
      return res.status(400).json({
        success: false,
        message: 'Completed match records cannot be overwritten directly. Use auditable admin correction.'
      });
    }

    const allowed = ['title', 'venue', 'scheduledAt', 'oversPerSide', 'playingXISize', 'ballType'];
    for (const key of allowed) {
      if (req.body[key] !== undefined) req.match[key] = req.body[key];
    }
    await req.match.save();
    await emitMatchUpdate(req.match._id);

    return res.json({ success: true, message: 'Match updated.', match: req.match });
  } catch (err) {
    return next(err);
  }
};

async function executeMatchStart(match, payload = {}) {
  const {
    tossWinnerTeamId,
    tossWinnerSide,
    decision,
    strikerId,
    nonStrikerId,
    bowlerId,
    strikerName,
    nonStrikerName,
    bowlerName
  } = payload;

  if (['Canceled', 'Completed'].includes(match.status)) {
    const err = new Error(`Cannot start a ${match.status} match.`);
    err.statusCode = 400;
    throw err;
  }

  const { teamA: teamAInfo, teamB: teamBInfo } = await validateMinimumTeamMembers(match);

  let resolvedWinnerSide = tossWinnerSide === 'teamB' ? 'teamB' : tossWinnerSide === 'teamA' ? 'teamA' : null;
  if (!resolvedWinnerSide && tossWinnerTeamId) {
    const tAId = String(match.teamA?._id || match.teamA || '');
    const tBId = String(match.teamB?._id || match.teamB || '');
    if (tAId && String(tossWinnerTeamId) === tAId) resolvedWinnerSide = 'teamA';
    else if (tBId && String(tossWinnerTeamId) === tBId) resolvedWinnerSide = 'teamB';
  }

  if (!resolvedWinnerSide) {
    if (match.isIndividual || tossWinnerSide === undefined) {
      resolvedWinnerSide = 'teamA';
    } else {
      const err = new Error('Invalid toss winner team.');
      err.statusCode = 400;
      throw err;
    }
  }

  const safeDecision = decision === 'Bowl' ? 'Bowl' : 'Bat';
  const battingSide =
    safeDecision === 'Bat'
      ? resolvedWinnerSide
      : resolvedWinnerSide === 'teamA'
      ? 'teamB'
      : 'teamA';
  const bowlingSide = battingSide === 'teamA' ? 'teamB' : 'teamA';

  const firstBattingTeam = battingSide === 'teamA' ? match.teamA : match.teamB;
  const firstBowlingTeam = bowlingSide === 'teamA' ? match.teamA : match.teamB;
  const resolvedTeamAName = teamAInfo?.name || match.teamAName || 'Team A';
  const resolvedTeamBName = teamBInfo?.name || match.teamBName || 'Team B';

  const defaultBattingRoster = match.isIndividual
    ? (battingSide === 'teamA' ? match.individualRoster?.teamA : match.individualRoster?.teamB) || []
    : [];
  const defaultBowlingRoster = match.isIndividual
    ? (bowlingSide === 'teamA' ? match.individualRoster?.teamA : match.individualRoster?.teamB) || []
    : [];

  const fallbackTeamBatPlayers = !match.isIndividual
    ? (battingSide === 'teamA'
        ? (match.squads?.teamA?.length ? match.squads.teamA : teamAInfo?.players)
        : (match.squads?.teamB?.length ? match.squads.teamB : teamBInfo?.players)) || []
    : [];
  const fallbackTeamBowlPlayers = !match.isIndividual
    ? (bowlingSide === 'teamA'
        ? (match.squads?.teamA?.length ? match.squads.teamA : teamAInfo?.players)
        : (match.squads?.teamB?.length ? match.squads.teamB : teamBInfo?.players)) || []
    : [];

  match.toss = {
    winner: resolvedWinnerSide === 'teamA' ? match.teamA : match.teamB,
    winnerSide: resolvedWinnerSide,
    winnerName: resolvedWinnerSide === 'teamA' ? resolvedTeamAName : resolvedTeamBName,
    decision: safeDecision
  };
  match.status = 'Live';
  match.currentInnings = 1;
  if (match.innings.length === 0) {
    match.innings.push({
      inningsNumber: 1,
      battingTeam: firstBattingTeam || null,
      bowlingTeam: firstBowlingTeam || null,
      battingSide,
      battingTeamName: battingSide === 'teamA' ? resolvedTeamAName : resolvedTeamBName,
      bowlingTeamName: bowlingSide === 'teamA' ? resolvedTeamAName : resolvedTeamBName,
      striker: strikerId || fallbackTeamBatPlayers[0] || defaultBattingRoster[0]?.user || undefined,
      nonStriker: nonStrikerId || fallbackTeamBatPlayers[1] || defaultBattingRoster[1]?.user || undefined,
      currentBowler: bowlerId || fallbackTeamBowlPlayers[0] || defaultBowlingRoster[0]?.user || undefined,
      strikerName: strikerName ? String(strikerName).trim() : defaultBattingRoster[0]?.name || '',
      nonStrikerName: nonStrikerName ? String(nonStrikerName).trim() : defaultBattingRoster[1]?.name || '',
      currentBowlerName: bowlerName ? String(bowlerName).trim() : defaultBowlingRoster[0]?.name || ''
    });
  }

  await match.save();
  await emitMatchUpdate(match._id);
  return match;
}

exports.executeMatchStart = executeMatchStart;

exports.requestMatchStart = async (req, res, next) => {
  try {
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null })
      .populate('teamA', 'captain viceCaptain owner')
      .populate('teamB', 'captain viceCaptain owner');
    if (!match) {
      return res.status(404).json({ success: false, message: 'Match not found.' });
    }
    if (['Live', 'Completed', 'Canceled', 'Suspended'].includes(match.status)) {
      return res.status(400).json({ success: false, message: `Match is already ${match.status}.` });
    }

    const uid = String(req.user._id);
    const canRequest =
      req.user.hasRole('SUPER_ADMIN') ||
      req.user.hasRole('ORGANIZER') ||
      (match.organizer && String(match.organizer) === uid) ||
      [
        match.captains?.teamA,
        match.captains?.teamB,
        match.viceCaptains?.teamA,
        match.viceCaptains?.teamB,
        match.teamA?.captain,
        match.teamB?.captain,
        match.teamA?.owner,
        match.teamB?.owner,
        ...(match.umpires || [])
      ]
        .filter(Boolean)
        .some((x) => String(x) === uid);

    if (!canRequest) {
      return res.status(403).json({
        success: false,
        message: 'Only the match organizer, captain, vice-captain, owner, or umpire can request start approval.'
      });
    }

    await validateMinimumTeamMembers(match);

    if (req.user.hasRole('SUPER_ADMIN')) {
      match.startApproval = {
        status: 'Approved',
        requestedBy: req.user._id,
        requestedAt: new Date(),
        reviewedBy: req.user._id,
        reviewedAt: new Date(),
        requestNote: String(req.body.note || 'Approved by Super Admin').trim()
      };
      await executeMatchStart(match, req.body);
      return res.json({ success: true, message: 'Match approved and started Live!', match });
    }

    match.startApproval = {
      status: 'Pending',
      requestedBy: req.user._id,
      requestedAt: new Date(),
      requestNote: String(req.body.note || 'Requesting Super Admin approval to start match').trim(),
      pendingStartPayload: {
        tossWinnerTeamId: req.body.tossWinnerTeamId,
        tossWinnerSide: req.body.tossWinnerSide,
        decision: req.body.decision,
        strikerId: req.body.strikerId,
        nonStrikerId: req.body.nonStrikerId,
        bowlerId: req.body.bowlerId,
        strikerName: req.body.strikerName,
        nonStrikerName: req.body.nonStrikerName,
        bowlerName: req.body.bowlerName
      }
    };
    await match.save();
    await emitMatchUpdate(match._id);

    await notifySuperAdmins({
      type: 'SYSTEM_ANNOUNCEMENT',
      title: `Match Start Request: ${match.title}`,
      message: `${req.user.fullName} requested approval to start ${match.title} (${match.matchType}).`,
      entityType: 'Match',
      entityId: match._id,
      actionUrl: '/admin/matches'
    });

    return res.json({
      success: true,
      message: 'Start request sent to Super Admin. Match will go Live once approved.',
      match
    });
  } catch (err) {
    return next(err);
  }
};

exports.startMatchWithToss = async (req, res, next) => {
  try {
    const match = req.match;
    if (
      !req.user.hasRole('SUPER_ADMIN') &&
      match.startApproval &&
      ['Pending', 'Rejected'].includes(match.startApproval.status)
    ) {
      return res.status(403).json({
        success: false,
        code: 'START_APPROVAL_REQUIRED',
        message:
          match.startApproval.status === 'Pending'
            ? 'Match start request is pending Super Admin approval.'
            : `Match start request was rejected${match.startApproval.rejectionReason ? `: ${match.startApproval.rejectionReason}` : '.'}`
      });
    }

    await executeMatchStart(match, req.body);
    return res.json({ success: true, message: 'Match is now Live!', match });
  } catch (err) {
    return next(err);
  }
};

exports.recordBallScore = async (req, res, next) => {
  try {
    const { match, newMilestones } = await recordBall(req.match, req.body);
    return res.json({ success: true, message: 'Delivery recorded.', match, newMilestones });
  } catch (err) {
    return next(err);
  }
};

exports.swapMatchStrike = async (req, res, next) => {
  try {
    const match = await swapStrike(req.match);
    return res.json({ success: true, message: 'Strike swapped.', match });
  } catch (err) {
    return next(err);
  }
};

exports.setMatchCreasePlayers = async (req, res, next) => {
  try {
    const match = await setCreasePlayers(req.match, req.body);
    return res.json({ success: true, message: 'Crease players updated.', match });
  } catch (err) {
    return next(err);
  }
};

exports.undoLastBallScore = async (req, res, next) => {
  try {
    const match = await undoLastBall(req.match);
    return res.json({ success: true, message: 'Last ball reverted.', match });
  } catch (err) {
    return next(err);
  }
};

exports.addIndividualRosterMembers = async (req, res, next) => {
  try {
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null })
      .populate('teamA', 'captain viceCaptain owner players')
      .populate('teamB', 'captain viceCaptain owner players');
    if (!match) {
      return res.status(404).json({ success: false, message: 'Match not found.' });
    }
    if (['Completed', 'Canceled'].includes(match.status)) {
      return res.status(400).json({ success: false, message: `Match is ${match.status}.` });
    }

    const uid = String(req.user._id);
    const isAuthorized =
      req.user.hasRole('SUPER_ADMIN') ||
      (match.organizer && String(match.organizer) === uid) ||
      [
        match.captains?.teamA,
        match.captains?.teamB,
        match.viceCaptains?.teamA,
        match.viceCaptains?.teamB,
        match.teamA?.captain,
        match.teamB?.captain,
        match.teamA?.viceCaptain,
        match.teamB?.viceCaptain,
        ...(match.umpires || [])
      ]
        .filter(Boolean)
        .some((x) => String(x) === uid);

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Only authorized captain, vice-captain, organizer, or umpire can add players.'
      });
    }

    const { side, phone, phones, roleTag } = req.body;
    if (!['teamA', 'teamB'].includes(side)) {
      return res.status(400).json({ success: false, message: 'Side must be teamA or teamB.' });
    }

    const phoneList = phones || phone;
    if (!phoneList) {
      return res.status(400).json({
        success: false,
        code: 'REGISTERED_PLAYERS_ONLY',
        message: 'Enter a registered mobile number to add a player.'
      });
    }

    const resolvedUsers = await resolveRegisteredUsersByPhones(phoneList);
    const oppSide = side === 'teamA' ? 'teamB' : 'teamA';
    const oppIds = new Set([
      ...(match.squads?.[oppSide] || []).map(String),
      ...(match.individualRoster?.[oppSide] || []).filter((r) => r.user).map((r) => String(r.user))
    ]);

    const addedNames = [];
    for (const targetUser of resolvedUsers) {
      const targetId = String(targetUser._id);
      if (roleTag !== 'UMPIRE' && oppIds.has(targetId)) {
        return res.status(409).json({
          success: false,
          message: `${targetUser.fullName} is already registered in the opposing team for this match.`
        });
      }

      if (roleTag === 'UMPIRE') {
        if (!match.umpires.some((u) => String(u) === targetId)) {
          match.umpires.push(targetUser._id);
          addedNames.push(`${targetUser.fullName} (Umpire)`);
        }
        continue;
      }

      if (match.isIndividual) {
        const list = match.individualRoster[side] || [];
        if (!list.some((r) => r.user && String(r.user) === targetId)) {
          list.push({ user: targetUser._id, name: targetUser.fullName });
          match.individualRoster[side] = list;
        }
      }

      if (!match.squads[side].some((s) => String(s) === targetId)) {
        match.squads[side].push(targetUser._id);
        addedNames.push(targetUser.fullName);
      }

      if (!match.isIndividual && match[side]) {
        await Team.updateOne({ _id: match[side]._id || match[side] }, { $addToSet: { players: targetUser._id } });
        await Player.updateOne({ user: targetUser._id }, { $addToSet: { teams: match[side]._id || match[side] } });
      }

      if (roleTag === 'CAPTAIN') match.captains[side] = targetUser._id;
      if (roleTag === 'VC_CAPTAIN') match.viceCaptains[side] = targetUser._id;
    }

    await match.save();
    await emitMatchUpdate(match._id);

    return res.json({
      success: true,
      message: addedNames.length
        ? `Added by registered mobile: ${addedNames.join(', ')}`
        : 'Selected player(s) are already in the squad.',
      match
    });
  } catch (err) {
    return next(err);
  }
};

exports.assignMatchOfficials = async (req, res, next) => {
  try {
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null })
      .populate('teamA', 'captain viceCaptain owner')
      .populate('teamB', 'captain viceCaptain owner');
    if (!match) {
      return res.status(404).json({ success: false, message: 'Match not found.' });
    }

    const uid = String(req.user._id);
    const canManage =
      req.user.hasRole('SUPER_ADMIN') ||
      (match.organizer && String(match.organizer) === uid) ||
      [
        match.captains?.teamA,
        match.captains?.teamB,
        match.teamA?.captain,
        match.teamB?.captain,
        match.teamA?.owner,
        match.teamB?.owner
      ]
        .filter(Boolean)
        .some((x) => String(x) === uid);

    if (!canManage) {
      return res.status(403).json({
        success: false,
        message: 'Only Organizer, Team Owners, Captains, or Admin can assign match officials.'
      });
    }

    const { role, side, phone, userId } = req.body;
    let targetUser = null;
    if (userId) {
      targetUser = await User.findOne({ _id: userId, accountStatus: 'Active' });
    } else if (phone) {
      const [u] = await resolveRegisteredUsersByPhones([phone]);
      targetUser = u;
    }

    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'Active registered user not found.' });
    }

    if (role === 'UMPIRE') {
      if (!match.umpires.some((u) => String(u) === String(targetUser._id))) {
        match.umpires.push(targetUser._id);
      }
      if (!targetUser.hasRole('UMPIRE')) {
        targetUser.roles.push('UMPIRE');
        await targetUser.save();
      }
    } else if (role === 'VC_CAPTAIN' && ['teamA', 'teamB'].includes(side)) {
      match.viceCaptains[side] = targetUser._id;
      if (!targetUser.hasRole('VC_CAPTAIN')) {
        targetUser.roles.push('VC_CAPTAIN');
        await targetUser.save();
      }
    } else if (role === 'CAPTAIN' && ['teamA', 'teamB'].includes(side)) {
      match.captains[side] = targetUser._id;
      if (!targetUser.hasRole('CAPTAIN')) {
        targetUser.roles.push('CAPTAIN');
        await targetUser.save();
      }
    } else {
      return res.status(400).json({ success: false, message: 'Invalid official role or side.' });
    }

    await match.save();
    await emitMatchUpdate(match._id);

    return res.json({
      success: true,
      message: `${targetUser.fullName} assigned as ${role}.`,
      match
    });
  } catch (err) {
    return next(err);
  }
};

exports.startSecondInnings = async (req, res, next) => {
  try {
    const match = req.match;
    if (['Completed', 'Canceled'].includes(match.status)) {
      return res.status(400).json({ success: false, message: `Match is already ${match.status}.` });
    }
    if (match.innings.length < 1) {
      return res.status(400).json({ success: false, message: 'First innings has not started.' });
    }

    const first = match.innings[0];
    first.isCompleted = true;
    first.needsBowlerChange = false;

    if (match.innings.length < 2) {
      const nextBattingSide = first.battingSide === 'teamA' ? 'teamB' : 'teamA';
      const nextBowlingSide = nextBattingSide === 'teamA' ? 'teamB' : 'teamA';
      const batRoster = match.isIndividual
        ? match.individualRoster?.[nextBattingSide] || []
        : [];
      const bowlRoster = match.isIndividual
        ? match.individualRoster?.[nextBowlingSide] || []
        : [];

      const [teamBat, teamBowl] = !match.isIndividual
        ? await Promise.all([
            first.bowlingTeam ? Team.findById(first.bowlingTeam).select('players').lean() : null,
            first.battingTeam ? Team.findById(first.battingTeam).select('players').lean() : null
          ])
        : [null, null];

      const fallbackBat = match.isIndividual
        ? batRoster.map((r) => r.user).filter(Boolean)
        : (match.squads?.[nextBattingSide]?.length ? match.squads[nextBattingSide] : teamBat?.players) || [];
      const fallbackBowl = match.isIndividual
        ? bowlRoster.map((r) => r.user).filter(Boolean)
        : (match.squads?.[nextBowlingSide]?.length ? match.squads[nextBowlingSide] : teamBowl?.players) || [];

      match.innings.push({
        inningsNumber: 2,
        battingTeam: first.bowlingTeam || null,
        bowlingTeam: first.battingTeam || null,
        battingSide: nextBattingSide,
        battingTeamName: first.bowlingTeamName || (nextBattingSide === 'teamA' ? match.teamAName : match.teamBName),
        bowlingTeamName: first.battingTeamName || (nextBattingSide === 'teamA' ? match.teamBName : match.teamAName),
        striker: req.body.strikerId || fallbackBat[0] || undefined,
        nonStriker: req.body.nonStrikerId || fallbackBat[1] || undefined,
        currentBowler: req.body.bowlerId || fallbackBowl[0] || undefined,
        strikerName: req.body.strikerName ? String(req.body.strikerName).trim() : batRoster[0]?.name || '',
        nonStrikerName: req.body.nonStrikerName ? String(req.body.nonStrikerName).trim() : batRoster[1]?.name || '',
        currentBowlerName: req.body.bowlerName ? String(req.body.bowlerName).trim() : bowlRoster[0]?.name || ''
      });
    }

    match.currentInnings = 2;
    match.status = 'Live';
    await match.save();
    await emitMatchUpdate(match._id);

    return res.json({ success: true, message: 'Second innings started.', match });
  } catch (err) {
    return next(err);
  }
};

exports.completeMatch = async (req, res, next) => {
  try {
    const match = req.match;
    if (match.status === 'Completed') {
      return res.status(400).json({ success: false, message: 'Match is already completed.' });
    }

    await computeAndFinalizeMatch(
      match,
      {
        playerOfTheMatch: req.body.playerOfTheMatch,
        bestPlayer: req.body.bestPlayer,
        bestBatsman: req.body.bestBatsman,
        bestBowler: req.body.bestBowler,
        mvp: req.body.mvp
      },
      req.body.summary
    );
    await emitMatchUpdate(match._id);

    return res.json({ success: true, message: 'Match completed and statistics updated.', match });
  } catch (err) {
    return next(err);
  }
};

exports.awardMatchTags = async (req, res, next) => {
  try {
    const match = req.match;
    const { playerOfTheMatch, bestPlayer, bestBatsman, bestBowler, mvp } = req.body;
    if (!match.awards) match.awards = {};

    if (playerOfTheMatch) match.awards.playerOfTheMatch = playerOfTheMatch;
    if (bestPlayer) match.awards.bestPlayer = bestPlayer;
    if (bestBatsman) match.awards.bestBatsman = bestBatsman;
    if (bestBowler) match.awards.bestBowler = bestBowler;
    if (mvp) match.awards.mvp = mvp;

    await match.save();

    await creditAwardTags({
      entityId: match._id,
      scope: match.isIndividual ? 'Individual' : match.tournament ? 'Tournament' : 'Match',
      title: match.title,
      awardsMap: {
        playerOfTheMatch,
        bestPlayer,
        bestBatsman,
        bestBowler,
        mvp
      }
    });

    await emitMatchUpdate(match._id);

    return res.json({
      success: true,
      message: 'Match award tags recorded and credited to player profiles.',
      match
    });
  } catch (err) {
    return next(err);
  }
};

exports.cancelMatch = async (req, res, next) => {
  try {
    const match = req.match;
    if (match.status === 'Completed') {
      return res.status(400).json({ success: false, message: 'Completed matches cannot be canceled.' });
    }

    match.status = 'Canceled';
    match.statusReason = req.body.reason || 'Canceled by organizer';
    await match.save();

    await PlayerInvitation.updateMany(
      { match: match._id, status: 'Pending' },
      {
        $set: { status: 'Canceled' },
        $push: {
          invitationHistory: {
            previousStatus: 'Pending',
            newStatus: 'Canceled',
            actionBy: req.user._id,
            reason: match.statusReason
          }
        }
      }
    );

    const notifyIds = new Set([
      ...match.squads.teamA.map(String),
      ...match.squads.teamB.map(String)
    ]);
    await Promise.all(
      [...notifyIds].map((recipient) =>
        createNotification({
          recipient,
          type: 'MATCH_CANCELED',
          title: `Match Canceled: ${match.title}`,
          message: `${match.title} has been canceled. Reason: ${match.statusReason}`,
          entityType: 'Match',
          entityId: match._id,
          actionUrl: `/matches/${match._id}`
        })
      )
    );

    await emitMatchUpdate(match._id);
    return res.json({ success: true, message: 'Match canceled.', match });
  } catch (err) {
    return next(err);
  }
};

exports.selectPlayingXI = async (req, res, next) => {
  try {
    const match = req.match;
    const team = req.team;
    const { playerIds } = req.body;

    if (['Canceled', 'Completed'].includes(match.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot modify Playing XI for a ${match.status} match.`
      });
    }

    if (!Array.isArray(playerIds) || playerIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Select players for the Playing XI.' });
    }

    const uniqueIds = [...new Set(playerIds.map(String))];
    if (uniqueIds.length !== playerIds.length) {
      return res.status(400).json({
        success: false,
        message: 'Duplicate players are not allowed in Playing XI.'
      });
    }

    if (uniqueIds.length > match.playingXISize) {
      return res.status(400).json({
        success: false,
        message: `Playing XI cannot exceed ${match.playingXISize} players for this match.`
      });
    }

    const isTeamA = String(team._id) === String(match.teamA);
    const mySquad = (isTeamA ? match.squads.teamA : match.squads.teamB).map(String);
    const oppSquad = (isTeamA ? match.squads.teamB : match.squads.teamA).map(String);

    for (const pId of uniqueIds) {
      if (!mySquad.includes(pId)) {
        return res.status(400).json({
          success: false,
          message: 'Every Playing XI player must first accept their match invitation and belong to this team squad.'
        });
      }
      if (oppSquad.includes(pId)) {
        return res.status(400).json({
          success: false,
          message: 'A player cannot participate for both competing teams in the same match.'
        });
      }
    }

    const activeCheck = await Player.find({
      user: { $in: uniqueIds },
      accountStatus: 'Active',
      deletedAt: null
    }).select('user');

    if (activeCheck.length !== uniqueIds.length) {
      return res.status(400).json({
        success: false,
        message: 'One or more selected players are currently blocked or suspended.'
      });
    }

    if (isTeamA) match.playingXI.teamA = uniqueIds;
    else match.playingXI.teamB = uniqueIds;

    match.squadHistory.push({
      team: team._id,
      action: 'PLAYING_XI_UPDATED',
      performedBy: req.user._id,
      reason: `Selected ${uniqueIds.length} players for Playing XI`
    });
    await match.save();
    await emitMatchUpdate(match._id);

    return res.json({
      success: true,
      message: `Playing XI updated (${uniqueIds.length} players).`,
      playingXI: isTeamA ? match.playingXI.teamA : match.playingXI.teamB
    });
  } catch (err) {
    return next(err);
  }
};

exports.organizerSquadOverride = async (req, res, next) => {
  try {
    const match = req.match;
    const { teamId, playerId, reason } = req.body;
    if (!reason || !String(reason).trim()) {
      return res.status(400).json({
        success: false,
        message: 'A documented reason is required for organizer squad override.'
      });
    }
    if (['Canceled', 'Completed'].includes(match.status)) {
      return res.status(400).json({ success: false, message: `Match is ${match.status}.` });
    }

    const isTeamA = String(teamId) === String(match.teamA);
    const isTeamB = String(teamId) === String(match.teamB);
    if (!isTeamA && !isTeamB) {
      return res.status(400).json({ success: false, message: 'Team is not in this match.' });
    }

    const inTeamA = match.squads.teamA.some((p) => String(p) === String(playerId));
    const inTeamB = match.squads.teamB.some((p) => String(p) === String(playerId));
    if (inTeamA || inTeamB) {
      return res.status(409).json({
        success: false,
        message: 'Player is already in a match squad for this match.'
      });
    }

    if (isTeamA) match.squads.teamA.push(playerId);
    else match.squads.teamB.push(playerId);

    match.squadHistory.push({
      team: teamId,
      player: playerId,
      action: 'ORGANIZER_SQUAD_OVERRIDE',
      performedBy: req.user._id,
      reason: reason.trim(),
      isOverride: true
    });
    await match.save();

    return res.json({
      success: true,
      message: 'Exceptional squad override approved and logged.',
      match
    });
  } catch (err) {
    return next(err);
  }
};
