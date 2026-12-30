const Tournament = require('../models/Tournament');
const Team = require('../models/Team');
const Match = require('../models/Match');
const { generateCode } = require('../utils/sequence');
const { buildSearchRegex } = require('../utils/sanitize');
const { createNotification } = require('../services/notificationService');
const { creditAwardTags } = require('../services/playerCareerService');

exports.listTournaments = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
    const filter = { deletedAt: null };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.ballType) filter.ballType = req.query.ballType;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ name: rx }, { tournamentCode: rx }, { season: rx }];
    }

    const [tournaments, total] = await Promise.all([
      Tournament.find(filter)
        .populate('organizer', 'fullName')
        .populate('teams', 'name shortName logo')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Tournament.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      tournaments,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

exports.getTournamentById = async (req, res, next) => {
  try {
    const tournament = await Tournament.findOne({ _id: req.params.id, deletedAt: null })
      .populate('organizer', 'fullName')
      .populate('teams', 'name shortName logo city teamCode verificationStatus accountStatus captain owner')
      .populate({
        path: 'matches',
        match: { deletedAt: null },
        populate: [
          { path: 'teamA', select: 'name shortName logo' },
          { path: 'teamB', select: 'name shortName logo' }
        ],
        options: { sort: { matchNumber: 1, scheduledAt: 1 } }
      })
      .populate('finalMatch', 'title matchCode scheduledAt venue status result teamAName teamBName')
      .populate('standings.team', 'name shortName logo')
      .populate('publishedResults.winnerTeam', 'name shortName logo')
      .populate('publishedResults.runnerUpTeam', 'name shortName logo')
      .populate('publishedResults.playerOfTheTournament', 'fullName')
      .populate('publishedResults.bestPlayer', 'fullName')
      .populate('publishedResults.bestBatsman', 'fullName')
      .populate('publishedResults.bestBowler', 'fullName')
      .populate('publishedResults.mvp', 'fullName');

    if (!tournament) {
      return res.status(404).json({ success: false, message: 'Tournament not found.' });
    }

    return res.json({ success: true, tournament });
  } catch (err) {
    return next(err);
  }
};

exports.createTournament = async (req, res, next) => {
  try {
    const {
      name,
      season,
      description,
      ballType,
      format,
      venue,
      startDate,
      endDate,
      scheduleNotes,
      teamIds
    } = req.body;

    const tournamentCode = await generateCode('tournament', 'LC-TRN-');
    const uniqueTeamIds = Array.isArray(teamIds) ? [...new Set(teamIds.map(String))] : [];
    const standings = uniqueTeamIds.map((tId) => ({ team: tId }));

    if (!req.user.hasRole('ORGANIZER') && !req.user.hasRole('SUPER_ADMIN')) {
      req.user.roles.push('ORGANIZER');
      await req.user.save();
    }

    const tournament = await Tournament.create({
      tournamentCode,
      name: name.trim(),
      season: season || '2026',
      description: description || '',
      ballType: ballType || 'Tennis Ball',
      format: format || 'League',
      venue: venue || '',
      organizer: req.user._id,
      teams: uniqueTeamIds,
      standings,
      scheduleNotes: scheduleNotes || '',
      startDate,
      endDate,
      status: 'Upcoming'
    });

    return res.status(201).json({
      success: true,
      message: 'Tournament created successfully.',
      tournament
    });
  } catch (err) {
    return next(err);
  }
};

exports.updateTournament = async (req, res, next) => {
  try {
    const allowed = [
      'name',
      'season',
      'description',
      'ballType',
      'format',
      'venue',
      'startDate',
      'endDate',
      'scheduleNotes',
      'status'
    ];
    const prevStatus = req.tournament.status;
    for (const key of allowed) {
      if (req.body[key] !== undefined) req.tournament[key] = req.body[key];
    }

    if (req.body.status && req.body.status !== prevStatus) {
      req.tournament.statusHistory.push({
        previousStatus: prevStatus,
        newStatus: req.body.status,
        changedBy: req.user._id,
        reason: req.body.reason || 'Updated by organizer'
      });
    }

    await req.tournament.save();
    return res.json({
      success: true,
      message: 'Tournament updated successfully.',
      tournament: req.tournament
    });
  } catch (err) {
    return next(err);
  }
};

exports.addTeamToTournament = async (req, res, next) => {
  try {
    const { teamId } = req.body;
    const team = await Team.findOne({ _id: teamId, deletedAt: null });
    if (!team || team.accountStatus !== 'Active') {
      return res.status(400).json({
        success: false,
        message: 'Team not found or is currently blocked/suspended.'
      });
    }

    if (!req.tournament.teams.some((t) => String(t) === String(team._id))) {
      req.tournament.teams.push(team._id);
      req.tournament.standings.push({ team: team._id });
      await req.tournament.save();
    }

    await createNotification({
      recipient: team.owner,
      type: 'TOURNAMENT_UPDATED',
      title: `Added to ${req.tournament.name}`,
      message: `${team.name} has been enrolled in ${req.tournament.name}.`,
      entityType: 'Tournament',
      entityId: req.tournament._id,
      actionUrl: `/tournaments/${req.tournament._id}`
    });

    return res.json({
      success: true,
      message: 'Team added to tournament.',
      tournament: req.tournament
    });
  } catch (err) {
    return next(err);
  }
};

exports.removeTeamFromTournament = async (req, res, next) => {
  try {
    const { teamId } = req.params;
    req.tournament.teams = req.tournament.teams.filter((t) => String(t) !== String(teamId));
    req.tournament.standings = req.tournament.standings.filter(
      (s) => String(s.team) !== String(teamId)
    );
    await req.tournament.save();
    return res.json({
      success: true,
      message: 'Team removed from tournament.',
      tournament: req.tournament
    });
  } catch (err) {
    return next(err);
  }
};

exports.publishTournamentResults = async (req, res, next) => {
  try {
    const {
      winnerTeam,
      runnerUpTeam,
      playerOfTheTournament,
      bestPlayer,
      bestBatsman,
      bestBowler,
      mvp,
      summary
    } = req.body;
    const prevStatus = req.tournament.status;
    req.tournament.status = 'Completed';
    req.tournament.publishedResults = {
      isPublished: true,
      winnerTeam: winnerTeam || null,
      runnerUpTeam: runnerUpTeam || null,
      playerOfTheTournament: playerOfTheTournament || null,
      bestPlayer: bestPlayer || null,
      bestBatsman: bestBatsman || null,
      bestBowler: bestBowler || null,
      mvp: mvp || null,
      summary: summary || '',
      publishedAt: new Date(),
      publishedBy: req.user._id
    };
    req.tournament.statusHistory.push({
      previousStatus: prevStatus,
      newStatus: 'Completed',
      changedBy: req.user._id,
      reason: 'Tournament results published'
    });
    await req.tournament.save();

    await creditAwardTags({
      entityId: req.tournament._id,
      scope: 'Tournament',
      title: req.tournament.name,
      awardsMap: {
        playerOfTheTournament,
        bestPlayer,
        bestBatsman,
        bestBowler,
        mvp
      }
    });

    const teams = await Team.find({ _id: { $in: req.tournament.teams } }).select('owner captain');
    const recipientIds = new Set();
    for (const t of teams) {
      if (t.owner) recipientIds.add(String(t.owner));
      if (t.captain) recipientIds.add(String(t.captain));
    }
    await Promise.all(
      [...recipientIds].map((recipient) =>
        createNotification({
          recipient,
          type: 'TOURNAMENT_UPDATED',
          title: `${req.tournament.name} Results Published`,
          message: summary || `Official results for ${req.tournament.name} are now published.`,
          entityType: 'Tournament',
          entityId: req.tournament._id,
          actionUrl: `/tournaments/${req.tournament._id}`
        })
      )
    );

    return res.json({
      success: true,
      message: 'Tournament results and award tags published successfully.',
      tournament: req.tournament
    });
  } catch (err) {
    return next(err);
  }
};

exports.startTournament = async (req, res, next) => {
  try {
    const tournament = req.tournament;
    if (['Completed', 'Canceled', 'Suspended'].includes(tournament.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot start a tournament whose status is ${tournament.status}.`
      });
    }
    if (tournament.status === 'Ongoing') {
      return res.json({
        success: true,
        message: `${tournament.name} is already Ongoing.`,
        tournament
      });
    }

    const prevStatus = tournament.status;
    tournament.status = 'Ongoing';
    if (!tournament.startDate) tournament.startDate = new Date();
    tournament.statusHistory.push({
      previousStatus: prevStatus,
      newStatus: 'Ongoing',
      changedBy: req.user._id,
      reason: req.body?.reason || 'Tournament started by organizer'
    });
    await tournament.save();

    const teams = await Team.find({ _id: { $in: tournament.teams } }).select('owner captain');
    const notifyUsers = new Set();
    for (const t of teams) {
      if (t.owner) notifyUsers.add(String(t.owner));
      if (t.captain) notifyUsers.add(String(t.captain));
    }
    await Promise.all(
      [...notifyUsers].map((recipient) =>
        createNotification({
          recipient,
          type: 'TOURNAMENT_UPDATED',
          title: `Tournament Started: ${tournament.name}`,
          message: `${tournament.name} (${tournament.season || '2026'}) is now Ongoing! Check your scheduled fixtures.`,
          entityType: 'Tournament',
          entityId: tournament._id,
          actionUrl: `/tournaments/${tournament._id}`
        })
      )
    );

    return res.json({
      success: true,
      message: `${tournament.name} is now Ongoing!`,
      tournament
    });
  } catch (err) {
    return next(err);
  }
};

exports.scheduleTournamentMatch = async (req, res, next) => {
  try {
    const tournament = req.tournament;
    const {
      teamAId,
      teamBId,
      title,
      stage = 'Tournament',
      matchNumber,
      ballType,
      oversPerSide,
      playingXISize,
      venue,
      scheduledAt
    } = req.body;

    if (!teamAId || !teamBId || String(teamAId) === String(teamBId)) {
      return res.status(400).json({
        success: false,
        message: 'Two distinct teams (Team A and Team B) are required to schedule a match.'
      });
    }

    const [teamA, teamB] = await Promise.all([
      Team.findOne({ _id: teamAId, deletedAt: null, accountStatus: 'Active' }),
      Team.findOne({ _id: teamBId, deletedAt: null, accountStatus: 'Active' })
    ]);
    if (!teamA || !teamB) {
      return res.status(404).json({
        success: false,
        message: 'Selected teams must exist and be Active.'
      });
    }

    for (const t of [teamA, teamB]) {
      if (!tournament.teams.some((id) => String(id) === String(t._id))) {
        tournament.teams.push(t._id);
        tournament.standings.push({ team: t._id });
      }
    }

    const resolvedStage = ['Tournament', 'Quarter-Final', 'Semi-Final', 'Final', 'Third-Place'].includes(stage)
      ? stage
      : 'Tournament';
    const nextMatchNum = Number(matchNumber) || (tournament.matches?.length || 0) + 1;
    const matchCode = await generateCode('match', 'LC-MCH-');

    const match = await Match.create({
      matchCode,
      title:
        title && String(title).trim()
          ? String(title).trim()
          : `${resolvedStage === 'Tournament' ? `Match #${nextMatchNum}` : resolvedStage}: ${teamA.shortName} vs ${teamB.shortName}`,
      tournament: tournament._id,
      matchType: resolvedStage,
      tournamentStage: resolvedStage,
      matchNumber: nextMatchNum,
      isIndividual: false,
      ballType: ballType || tournament.ballType || 'Tennis Ball',
      oversPerSide: Number(oversPerSide) || 10,
      playingXISize: Math.min(11, Math.max(8, Number(playingXISize) || 11)),
      requireVerifiedPlayers: false,
      venue: (venue && String(venue).trim()) || tournament.venue || 'Main Ground',
      scheduledAt: scheduledAt ? new Date(scheduledAt) : new Date(Date.now() + nextMatchNum * 24 * 60 * 60 * 1000),
      organizer: req.user._id,
      teamA: teamA._id,
      teamB: teamB._id,
      teamAName: teamA.name,
      teamBName: teamB.name,
      captains: { teamA: teamA.captain || null, teamB: teamB.captain || null },
      viceCaptains: { teamA: teamA.viceCaptain || null, teamB: teamB.viceCaptain || null },
      status: 'Scheduled'
    });

    tournament.matches.push(match._id);
    if (resolvedStage === 'Final') tournament.finalMatch = match._id;
    tournament.plannedMatchesCount = Math.max(
      tournament.plannedMatchesCount || 0,
      tournament.matches.length
    );
    await tournament.save();

    return res.status(201).json({
      success: true,
      message: `${resolvedStage} fixture scheduled: ${teamA.shortName} vs ${teamB.shortName}`,
      match,
      tournament
    });
  } catch (err) {
    return next(err);
  }
};

exports.generateTournamentSchedule = async (req, res, next) => {
  try {
    const tournament = req.tournament;
    const {
      teamIds,
      totalMatches,
      startDate,
      startTime = '16:00',
      matchesPerDay = 2,
      intervalHours = 3,
      venue,
      oversPerSide = 10,
      ballType,
      includeKnockouts = true
    } = req.body;

    const poolIds =
      Array.isArray(teamIds) && teamIds.length >= 2
        ? [...new Set(teamIds.map(String))]
        : (tournament.teams || []).map(String);

    if (poolIds.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Enroll or select at least 2 participating teams before generating a tournament schedule.'
      });
    }

    const teams = await Team.find({
      _id: { $in: poolIds },
      deletedAt: null,
      accountStatus: 'Active'
    });
    if (teams.length < 2) {
      return res.status(400).json({ success: false, message: 'At least 2 Active teams are required.' });
    }

    for (const t of teams) {
      if (!tournament.teams.some((id) => String(id) === String(t._id))) {
        tournament.teams.push(t._id);
        tournament.standings.push({ team: t._id });
      }
    }

    // Build full round-robin pairs first
    const rrPairs = [];
    for (let i = 0; i < teams.length; i++) {
      for (let j = i + 1; j < teams.length; j++) {
        rrPairs.push({ teamA: teams[i], teamB: teams[j], stage: 'Tournament' });
      }
    }

    const requestedLeagueCount =
      totalMatches && Number(totalMatches) > 0
        ? Math.min(50, Math.floor(Number(totalMatches)))
        : rrPairs.length;

    const plannedFixtures = [];
    for (let k = 0; k < requestedLeagueCount; k++) {
      const pair = rrPairs[k % rrPairs.length];
      plannedFixtures.push({
        teamA: k >= rrPairs.length && k % 2 === 1 ? pair.teamB : pair.teamA,
        teamB: k >= rrPairs.length && k % 2 === 1 ? pair.teamA : pair.teamB,
        stage: 'Tournament'
      });
    }

    if (includeKnockouts) {
      if (teams.length >= 4) {
        plannedFixtures.push({ teamA: teams[0], teamB: teams[3], stage: 'Semi-Final' });
        plannedFixtures.push({ teamA: teams[1], teamB: teams[2], stage: 'Semi-Final' });
      }
      plannedFixtures.push({ teamA: teams[0], teamB: teams[1], stage: 'Final' });
    }

    const [startHourRaw, startMinRaw] = String(startTime || '16:00').split(':');
    const baseDate = startDate ? new Date(startDate) : new Date(tournament.startDate || Date.now());
    baseDate.setHours(Number(startHourRaw) || 16, Number(startMinRaw) || 0, 0, 0);

    const perDay = Math.max(1, Math.min(6, Number(matchesPerDay) || 2));
    const slotGapHours = Math.max(1, Math.min(12, Number(intervalHours) || 3));
    const existingCount = tournament.matches?.length || 0;
    const createdMatches = [];

    for (let idx = 0; idx < plannedFixtures.length; idx++) {
      const fx = plannedFixtures[idx];
      const dayOffset = Math.floor(idx / perDay);
      const slotInDay = idx % perDay;
      const scheduledAt = new Date(baseDate.getTime());
      scheduledAt.setDate(scheduledAt.getDate() + dayOffset);
      scheduledAt.setHours(scheduledAt.getHours() + slotInDay * slotGapHours);

      const matchNumber = existingCount + idx + 1;
      const matchCode = await generateCode('match', 'LC-MCH-');
      const labelPrefix = fx.stage === 'Tournament' ? `Match #${matchNumber}` : fx.stage;

      const created = await Match.create({
        matchCode,
        title: `${labelPrefix}: ${fx.teamA.shortName} vs ${fx.teamB.shortName}`,
        tournament: tournament._id,
        matchType: fx.stage,
        tournamentStage: fx.stage,
        matchNumber,
        isIndividual: false,
        ballType: ballType || tournament.ballType || 'Tennis Ball',
        oversPerSide: Number(oversPerSide) || 10,
        playingXISize: 11,
        requireVerifiedPlayers: false,
        venue: (venue && String(venue).trim()) || tournament.venue || 'Main Ground',
        scheduledAt,
        organizer: req.user._id,
        teamA: fx.teamA._id,
        teamB: fx.teamB._id,
        teamAName: fx.teamA.name,
        teamBName: fx.teamB.name,
        captains: { teamA: fx.teamA.captain || null, teamB: fx.teamB.captain || null },
        viceCaptains: { teamA: fx.teamA.viceCaptain || null, teamB: fx.teamB.viceCaptain || null },
        status: 'Scheduled'
      });

      createdMatches.push(created);
      tournament.matches.push(created._id);
      if (fx.stage === 'Final') tournament.finalMatch = created._id;
    }

    tournament.plannedMatchesCount = tournament.matches.length;
    tournament.scheduleGeneratedAt = new Date();
    await tournament.save();

    return res.status(201).json({
      success: true,
      message: `Scheduled ${createdMatches.length} tournament matches${includeKnockouts ? ' including Final' : ''}!`,
      createdCount: createdMatches.length,
      matches: createdMatches,
      tournament
    });
  } catch (err) {
    return next(err);
  }
};
