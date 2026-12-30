const Match = require('../models/Match');
const Player = require('../models/Player');
const Team = require('../models/Team');
const Tournament = require('../models/Tournament');
const { getSocketIO, createNotification } = require('./notificationService');
const {
  evaluateCareerAppreciationsOnDoc,
  notifyAppreciations,
  creditAwardTags
} = require('./playerCareerService');

const MILESTONE_THRESHOLDS = [
  { runs: 50, label: 'Half-Century! 50 Runs!' },
  { runs: 100, label: 'Century! 100 Runs!' },
  { runs: 150, label: 'Super 150! 150 Runs!' },
  { runs: 200, label: 'Double Century! 200 Runs!' }
];

function formatOvers(balls) {
  const whole = Math.floor((balls || 0) / 6);
  const rem = (balls || 0) % 6;
  return `${whole}.${rem}`;
}

function buildStatKey(playerId, playerName) {
  if (playerId) return `uid:${String(playerId)}`;
  return `name:${String(playerName || 'Player').trim().toLowerCase()}`;
}

function samePerson(idA, nameA, idB, nameB) {
  if (idA && idB) return String(idA) === String(idB);
  const nA = String(nameA || '').trim().toLowerCase();
  const nB = String(nameB || '').trim().toLowerCase();
  return Boolean(nA && nB && nA === nB);
}

async function getBowlingSidePlayerCount(match, innings) {
  const battingSide = innings.battingSide || 'teamA';
  const bowlingSide = battingSide === 'teamA' ? 'teamB' : 'teamA';

  if (match.isIndividual) {
    const set = new Set();
    for (const r of match.individualRoster?.[bowlingSide] || []) {
      if (r.user) set.add(String(r.user));
      else if (r.name) set.add(`name:${r.name.trim().toLowerCase()}`);
    }
    for (const s of match.squads?.[bowlingSide] || []) set.add(String(s));
    return set.size;
  }

  const bowlingTeamId = innings.bowlingTeam || match[bowlingSide];
  const squad = match.squads?.[bowlingSide] || [];
  const xi = match.playingXI?.[bowlingSide] || [];
  if (xi.length >= 2) return xi.length;
  if (squad.length >= 2) return squad.length;

  if (bowlingTeamId) {
    const t = await Team.findById(bowlingTeamId).select('players').lean();
    if (t?.players?.length) return t.players.length;
  }
  return Math.max(xi.length, squad.length, 0);
}

function getOrCreateBattingEntry(innings, playerId, playerName = '') {
  const statKey = buildStatKey(playerId, playerName);
  let entry = innings.battingStats.find(
    (b) =>
      (b.statKey && b.statKey === statKey) ||
      (playerId && b.player && String(b.player) === String(playerId))
  );
  if (!entry) {
    innings.battingStats.push({
      player: playerId || null,
      playerName: playerName || '',
      statKey
    });
    entry = innings.battingStats[innings.battingStats.length - 1];
  } else if (playerName && !entry.playerName) {
    entry.playerName = playerName;
  }
  return entry;
}

function getOrCreateBowlingEntry(innings, playerId, playerName = '') {
  const statKey = buildStatKey(playerId, playerName);
  let entry = innings.bowlingStats.find(
    (b) =>
      (b.statKey && b.statKey === statKey) ||
      (playerId && b.player && String(b.player) === String(playerId))
  );
  if (!entry) {
    innings.bowlingStats.push({
      player: playerId || null,
      playerName: playerName || '',
      statKey
    });
    entry = innings.bowlingStats[innings.bowlingStats.length - 1];
  } else if (playerName && !entry.playerName) {
    entry.playerName = playerName;
  }
  return entry;
}

function computeRunsRanBetweenWickets(runsScored, extraType, extraRuns) {
  const batOrRun = Number(runsScored) || 0;
  const ext = Number(extraRuns) || 0;
  if (extraType === 'NONE') return batOrRun;
  if (extraType === 'BYE' || extraType === 'LEG_BYE') {
    return ext > 0 ? ext : batOrRun;
  }
  if (extraType === 'WIDE' || extraType === 'NO_BALL') {
    const additionalExt = ext > 1 ? ext - 1 : 0;
    return batOrRun + additionalExt;
  }
  return batOrRun;
}

function swapCreaseBatters(innings) {
  const tmpId = innings.striker;
  const tmpName = innings.strikerName;
  innings.striker = innings.nonStriker;
  innings.strikerName = innings.nonStrikerName;
  innings.nonStriker = tmpId;
  innings.nonStrikerName = tmpName;
}

async function emitMatchUpdate(matchId) {
  const io = getSocketIO();
  if (!io) return;
  const match = await Match.findById(matchId)
    .populate('teamA', 'name shortName logo captain viceCaptain owner')
    .populate('teamB', 'name shortName logo captain viceCaptain owner')
    .populate('umpires', 'fullName')
    .populate('captains.teamA', 'fullName')
    .populate('captains.teamB', 'fullName')
    .populate('viceCaptains.teamA', 'fullName')
    .populate('viceCaptains.teamB', 'fullName')
    .populate('innings.battingTeam', 'name shortName')
    .populate('innings.bowlingTeam', 'name shortName')
    .populate('innings.striker', 'fullName')
    .populate('innings.nonStriker', 'fullName')
    .populate('innings.currentBowler', 'fullName')
    .populate('innings.lastOverBowler', 'fullName')
    .populate('innings.battingStats.player', 'fullName')
    .populate('innings.bowlingStats.player', 'fullName')
    .populate('milestones.player', 'fullName')
    .populate('awards.playerOfTheMatch', 'fullName')
    .populate('awards.bestPlayer', 'fullName')
    .populate('awards.bestBatsman', 'fullName')
    .populate('awards.bestBowler', 'fullName')
    .populate('awards.mvp', 'fullName')
    .populate('startApproval.requestedBy', 'fullName');

  if (match) {
    io.to(`match:${String(matchId)}`).emit('match:updated', match);
    io.to('live_matches').emit('match:summaryUpdated', {
      _id: match._id,
      matchCode: match.matchCode,
      title: match.title,
      isIndividual: match.isIndividual,
      matchType: match.matchType,
      status: match.status,
      currentInnings: match.currentInnings,
      teamA: match.teamA,
      teamB: match.teamB,
      teamAName: match.teamAName,
      teamBName: match.teamBName,
      innings: match.innings.map((inn) => ({
        inningsNumber: inn.inningsNumber,
        battingTeam: inn.battingTeam,
        battingTeamName: inn.battingTeamName,
        totalRuns: inn.totalRuns,
        wickets: inn.wickets,
        balls: inn.balls,
        oversText: formatOvers(inn.balls)
      })),
      result: match.result
    });
  }
}

async function applyMatchStatsOnCompletion(match) {
  // Atomically guard against double-counting career stats
  const lock = await Match.findOneAndUpdate(
    { _id: match._id, statsApplied: { $ne: true } },
    { $set: { statsApplied: true } },
    { new: false }
  );
  if (!lock) return;
  match.statsApplied = true;

  const participantIds = new Set();
  for (const inn of match.innings || []) {
    for (const b of inn.battingStats || []) {
      if (b.player) participantIds.add(String(b.player));
    }
    for (const bw of inn.bowlingStats || []) {
      if (bw.player) participantIds.add(String(bw.player));
    }
  }
  for (const id of match.playingXI?.teamA || []) if (id) participantIds.add(String(id));
  for (const id of match.playingXI?.teamB || []) if (id) participantIds.add(String(id));
  for (const id of match.squads?.teamA || []) if (id) participantIds.add(String(id));
  for (const id of match.squads?.teamB || []) if (id) participantIds.add(String(id));
  for (const r of match.individualRoster?.teamA || []) {
    if (r?.user) participantIds.add(String(r.user));
  }
  for (const r of match.individualRoster?.teamB || []) {
    if (r?.user) participantIds.add(String(r.user));
  }

  const sideAUsers = new Set([
    ...(match.playingXI?.teamA || []).map(String),
    ...(match.squads?.teamA || []).map(String)
  ]);
  const sideBUsers = new Set([
    ...(match.playingXI?.teamB || []).map(String),
    ...(match.squads?.teamB || []).map(String)
  ]);

  if (match.teamA || match.teamB) {
    const [tA, tB] = await Promise.all([
      match.teamA ? Team.findById(match.teamA).select('players').lean() : null,
      match.teamB ? Team.findById(match.teamB).select('players').lean() : null
    ]);
    if (tA?.players?.length) {
      for (const pid of tA.players) {
        participantIds.add(String(pid));
        sideAUsers.add(String(pid));
      }
    }
    if (tB?.players?.length) {
      for (const pid of tB.players) {
        participantIds.add(String(pid));
        sideBUsers.add(String(pid));
      }
    }
  }

  for (const pId of participantIds) {
    const player = await Player.findOne({ user: pId });
    if (!player) continue;

    player.stats.matches += 1;
    if (match.teamA && sideAUsers.has(pId) && !player.teams.some((t) => String(t) === String(match.teamA))) {
      player.teams.push(match.teamA);
    }
    if (match.teamB && sideBUsers.has(pId) && !player.teams.some((t) => String(t) === String(match.teamB))) {
      player.teams.push(match.teamB);
    }

    for (const inn of match.innings || []) {
      const bat = inn.battingStats.find((b) => b.player && String(b.player) === pId);
      if (bat && (bat.balls > 0 || bat.runs > 0 || bat.isOut)) {
        player.stats.innings += 1;
        player.stats.runs += bat.runs;
        player.stats.ballsFaced += bat.balls;
        player.stats.fours += bat.fours;
        player.stats.sixes += bat.sixes;
        if (!bat.isOut) player.stats.notOuts += 1;
        if (bat.runs > player.stats.highScore) player.stats.highScore = bat.runs;
        if (bat.runs >= 200) {
          player.stats.doubleHundreds = (player.stats.doubleHundreds || 0) + 1;
          player.stats.hundreds += 1;
        } else if (bat.runs >= 150) {
          player.stats.oneFifties = (player.stats.oneFifties || 0) + 1;
          player.stats.hundreds += 1;
        } else if (bat.runs >= 100) {
          player.stats.hundreds += 1;
        } else if (bat.runs >= 50) {
          player.stats.fifties += 1;
        } else if (bat.runs >= 30) {
          player.stats.thirties = (player.stats.thirties || 0) + 1;
        }
      }

      const bowl = inn.bowlingStats.find((b) => b.player && String(b.player) === pId);
      if (bowl && (bowl.balls > 0 || bowl.wickets > 0 || bowl.runsConceded > 0)) {
        player.stats.wickets += bowl.wickets;
        player.stats.ballsBowled += bowl.balls;
        player.stats.runsConceded += bowl.runsConceded;
        if (
          bowl.wickets > player.stats.bestBowlingWickets ||
          (bowl.wickets === player.stats.bestBowlingWickets &&
            bowl.runsConceded < player.stats.bestBowlingRuns)
        ) {
          player.stats.bestBowlingWickets = bowl.wickets;
          player.stats.bestBowlingRuns = bowl.runsConceded;
        }
      }
    }

    const newlyUnlocked = evaluateCareerAppreciationsOnDoc(player);
    await player.save();
    await notifyAppreciations(player.user, newlyUnlocked);
  }

  if (match.teamA && match.teamB) {
    const [teamA, teamB] = await Promise.all([Team.findById(match.teamA), Team.findById(match.teamB)]);
    if (teamA && teamB) {
      teamA.stats.matchesPlayed += 1;
      teamB.stats.matchesPlayed += 1;
      if (match.result?.isTie) {
        teamA.stats.ties += 1;
        teamB.stats.ties += 1;
      } else if (match.result?.winnerTeam) {
        if (String(match.result.winnerTeam) === String(teamA._id)) {
          teamA.stats.wins += 1;
          teamB.stats.losses += 1;
        } else {
          teamB.stats.wins += 1;
          teamA.stats.losses += 1;
        }
      }
      await teamA.save();
      await teamB.save();
    }
  }

  if (match.tournament && match.innings.length >= 2) {
    const tournament = await Tournament.findById(match.tournament);
    if (tournament) {
      for (const teamId of [match.teamA, match.teamB]) {
        if (!teamId) continue;
        let standing = tournament.standings.find((s) => String(s.team) === String(teamId));
        if (!standing) {
          tournament.standings.push({ team: teamId });
          standing = tournament.standings[tournament.standings.length - 1];
        }
        standing.played += 1;
        if (match.result?.isTie) {
          standing.tied += 1;
          standing.points += 1;
        } else if (match.result?.winnerTeam && String(match.result.winnerTeam) === String(teamId)) {
          standing.won += 1;
          standing.points += 2;
        } else {
          standing.lost += 1;
        }

        const batInn = match.innings.find((i) => String(i.battingTeam) === String(teamId));
        const bowlInn = match.innings.find((i) => String(i.bowlingTeam) === String(teamId));
        if (batInn) {
          standing.runsScored += batInn.totalRuns;
          standing.ballsFaced +=
            batInn.isCompleted && batInn.wickets >= (match.playingXISize || 11) - 1
              ? match.oversPerSide * 6
              : batInn.balls;
        }
        if (bowlInn) {
          standing.runsConceded += bowlInn.totalRuns;
          standing.ballsBowled +=
            bowlInn.isCompleted && bowlInn.wickets >= (match.playingXISize || 11) - 1
              ? match.oversPerSide * 6
              : bowlInn.balls;
        }

        const runRateFor = standing.ballsFaced > 0 ? standing.runsScored / (standing.ballsFaced / 6) : 0;
        const runRateAgainst =
          standing.ballsBowled > 0 ? standing.runsConceded / (standing.ballsBowled / 6) : 0;
        standing.netRunRate = Number((runRateFor - runRateAgainst).toFixed(3));
      }

      tournament.standings.sort((a, b) => b.points - a.points || b.netRunRate - a.netRunRate);
      await tournament.save();
    }
  }
}

async function computeAndFinalizeMatch(match, extraAwards = {}, customSummary = '') {
  const inn1 = match.innings[0];
  const inn2 = match.innings[1];
  let winnerTeam = null;
  let winnerSide = null;
  let winnerName = '';
  let isTie = false;
  let summary = customSummary || '';
  let margin = '';

  if (inn1 && inn2) {
    inn1.isCompleted = true;
    inn1.needsBowlerChange = false;
    inn2.isCompleted = true;
    inn2.needsBowlerChange = false;

    if (inn1.totalRuns > inn2.totalRuns) {
      winnerTeam = inn1.battingTeam || null;
      winnerSide = inn1.battingSide || 'teamA';
      winnerName = inn1.battingTeamName || '';
      margin = `${inn1.totalRuns - inn2.totalRuns} runs`;
    } else if (inn2.totalRuns > inn1.totalRuns) {
      winnerTeam = inn2.battingTeam || null;
      winnerSide = inn2.battingSide || 'teamB';
      winnerName = inn2.battingTeamName || '';
      const wkLeft = Math.max(1, (match.playingXISize || 11) - 1 - inn2.wickets);
      margin = `${wkLeft} wickets`;
    } else {
      isTie = true;
      margin = 'Match Tied';
    }

    if (!summary) {
      const winDoc = winnerTeam ? await Team.findById(winnerTeam).select('name') : null;
      const resolvedWinner = winDoc?.name || winnerName || 'Winner';
      if (!winnerName) winnerName = resolvedWinner;
      summary = isTie ? 'Match Tied' : `${resolvedWinner} won by ${margin}`;
    }
  } else if (inn1) {
    inn1.isCompleted = true;
    inn1.needsBowlerChange = false;
    summary = summary || 'Match ended';
  }

  match.status = 'Completed';
  match.result = { winnerTeam, winnerSide, winnerName, isTie, summary, margin };
  if (extraAwards.playerOfTheMatch) match.awards.playerOfTheMatch = extraAwards.playerOfTheMatch;
  if (extraAwards.bestPlayer) match.awards.bestPlayer = extraAwards.bestPlayer;
  if (extraAwards.bestBatsman) match.awards.bestBatsman = extraAwards.bestBatsman;
  if (extraAwards.bestBowler) match.awards.bestBowler = extraAwards.bestBowler;
  if (extraAwards.mvp) match.awards.mvp = extraAwards.mvp;

  await match.save();
  await applyMatchStatsOnCompletion(match);
  await creditAwardTags({
    entityId: match._id,
    scope: match.isIndividual ? 'Individual' : match.tournament ? 'Tournament' : 'Match',
    title: match.title,
    awardsMap: {
      playerOfTheMatch: match.awards?.playerOfTheMatch,
      bestPlayer: match.awards?.bestPlayer,
      bestBatsman: match.awards?.bestBatsman,
      bestBowler: match.awards?.bestBowler,
      mvp: match.awards?.mvp
    }
  });

  const io = getSocketIO();
  if (io) {
    io.to(`match:${String(match._id)}`).emit('match:completed', {
      matchId: match._id,
      title: match.title,
      result: match.result
    });
    io.to('live_matches').emit('match:completed', {
      matchId: match._id,
      title: match.title,
      result: match.result
    });
  }

  return match;
}

async function recordBall(match, payload) {
  if (!['Live'].includes(match.status)) {
    const err = new Error('Match is no longer Live. Live scoring stops automatically once completed.');
    err.statusCode = 400;
    throw err;
  }

  const innings = match.innings.find((i) => i.inningsNumber === match.currentInnings);
  if (!innings || innings.isCompleted) {
    const err = new Error('Current innings is already completed.');
    err.statusCode = 400;
    throw err;
  }

  const {
    strikerId,
    nonStrikerId,
    bowlerId,
    strikerName,
    nonStrikerName,
    bowlerName,
    runsScored = 0,
    extraType = 'NONE',
    extraRuns = 0,
    isWicket = false,
    wicketType = '',
    dismissedPlayerId,
    dismissedPlayerName,
    nextBatsmanId,
    nextBatsmanName
  } = payload;

  const strikerSpecified = Boolean(strikerId || (strikerName && String(strikerName).trim()));
  const nonStrikerSpecified = Boolean(nonStrikerId || (nonStrikerName && String(nonStrikerName).trim()));
  const bowlerSpecified = Boolean(bowlerId || (bowlerName && String(bowlerName).trim()));

  const activeStrikerId = strikerSpecified ? strikerId || null : innings.striker || null;
  const activeStrikerName = strikerSpecified
    ? String(strikerName || '').trim()
    : innings.strikerName || '';

  const activeNonStrikerId = nonStrikerSpecified
    ? nonStrikerId || null
    : innings.nonStriker || null;
  const activeNonStrikerName = nonStrikerSpecified
    ? String(nonStrikerName || '').trim()
    : innings.nonStrikerName || '';

  const activeBowlerId = bowlerSpecified ? bowlerId || null : innings.currentBowler || null;
  const activeBowlerName = bowlerSpecified
    ? String(bowlerName || '').trim()
    : innings.currentBowlerName || '';

  if ((!activeStrikerId && !activeStrikerName) || (!activeBowlerId && !activeBowlerName)) {
    const err = new Error('Striker and current bowler are required.');
    err.statusCode = 400;
    throw err;
  }

  // Enforce over-completion bowler change rule
  if (innings.needsBowlerChange) {
    const bowlingCount = await getBowlingSidePlayerCount(match, innings);
    const sameAsPrevBowler = samePerson(
      activeBowlerId,
      activeBowlerName,
      innings.lastOverBowler,
      innings.lastOverBowlerName
    );
    if (bowlingCount >= 2 && sameAsPrevBowler) {
      const err = new Error(
        'Over completed! Please select a new bowler from the bowling team before bowling the next over.'
      );
      err.statusCode = 400;
      err.code = 'BOWLER_CHANGE_REQUIRED';
      throw err;
    }
    innings.needsBowlerChange = false;
  }

  const prevStriker = innings.striker || null;
  const prevNonStriker = innings.nonStriker || null;
  const prevBowler = innings.currentBowler || null;
  const prevStrikerName = innings.strikerName || '';
  const prevNonStrikerName = innings.nonStrikerName || '';
  const prevBowlerName = innings.currentBowlerName || '';

  const legalDelivery = extraType !== 'WIDE' && extraType !== 'NO_BALL';

  let normalizedBatRuns = Number(runsScored) || 0;
  let normalizedExtraRuns = Number(extraRuns) || 0;

  if (extraType === 'WIDE' || extraType === 'NO_BALL') {
    normalizedExtraRuns = normalizedExtraRuns > 0 ? normalizedExtraRuns : 1;
  } else if (extraType === 'BYE' || extraType === 'LEG_BYE') {
    if (normalizedExtraRuns <= 0 && normalizedBatRuns > 0) {
      normalizedExtraRuns = normalizedBatRuns;
    }
    normalizedBatRuns = 0;
  }

  const totalDeliveryRuns = normalizedBatRuns + normalizedExtraRuns;

  innings.totalRuns += totalDeliveryRuns;
  if (legalDelivery) {
    innings.balls += 1;
  }

  if (extraType === 'WIDE') innings.extras.wides += normalizedExtraRuns;
  if (extraType === 'NO_BALL') innings.extras.noBalls += normalizedExtraRuns;
  if (extraType === 'BYE') innings.extras.byes += normalizedExtraRuns;
  if (extraType === 'LEG_BYE') innings.extras.legByes += normalizedExtraRuns;

  const batEntry = getOrCreateBattingEntry(innings, activeStrikerId, activeStrikerName);
  const runsBeforeBall = batEntry.runs || 0;
  if (extraType !== 'WIDE') {
    batEntry.balls += 1;
  }
  if (extraType === 'NONE' || extraType === 'NO_BALL') {
    batEntry.runs += normalizedBatRuns;
    if (normalizedBatRuns === 4) batEntry.fours += 1;
    if (normalizedBatRuns === 6) batEntry.sixes += 1;
  }
  const runsAfterBall = batEntry.runs || 0;

  if (activeNonStrikerId || activeNonStrikerName) {
    getOrCreateBattingEntry(innings, activeNonStrikerId, activeNonStrikerName);
  }

  const bowlEntry = getOrCreateBowlingEntry(innings, activeBowlerId, activeBowlerName);
  if (legalDelivery) bowlEntry.balls += 1;
  if (extraType === 'WIDE') bowlEntry.wides += 1;
  if (extraType === 'NO_BALL') bowlEntry.noBalls += 1;
  if (extraType !== 'BYE' && extraType !== 'LEG_BYE') {
    bowlEntry.runsConceded += totalDeliveryRuns;
  }

  // Track batsman milestone shout-outs (50, 100, 150, 200)
  const newMilestones = [];
  let highestMilestoneHit = null;
  for (const ms of MILESTONE_THRESHOLDS) {
    if (runsBeforeBall < ms.runs && runsAfterBall >= ms.runs) {
      const alreadyRecorded = (match.milestones || []).some(
        (m) =>
          m.inningsNumber === innings.inningsNumber &&
          m.milestone === ms.runs &&
          samePerson(m.player, m.playerName, activeStrikerId, activeStrikerName)
      );
      if (!alreadyRecorded) {
        highestMilestoneHit = ms.runs;
        const playerLabel = activeStrikerName || batEntry.playerName || 'Batsman';
        const fullLabel = `${playerLabel} reached ${ms.runs}! (${ms.label})`;
        const msDoc = {
          inningsNumber: innings.inningsNumber,
          player: activeStrikerId || null,
          playerName: playerLabel,
          milestone: ms.runs,
          runs: runsAfterBall,
          balls: batEntry.balls || 0,
          fours: batEntry.fours || 0,
          sixes: batEntry.sixes || 0,
          message: fullLabel
        };
        match.milestones.push(msDoc);
        newMilestones.push({
          ...msDoc,
          runsAtMilestone: runsAfterBall,
          ballsFaced: batEntry.balls || 0,
          label: fullLabel
        });
      }
    }
  }

  if (isWicket) {
    innings.wickets += 1;
    const outId = dismissedPlayerId || (!dismissedPlayerName ? activeStrikerId : null);
    const outName = dismissedPlayerName || (!dismissedPlayerId ? activeStrikerName : '');
    const outEntry = getOrCreateBattingEntry(innings, outId, outName);
    outEntry.isOut = true;
    outEntry.dismissalText = wicketType || 'out';

    if (!['Run Out', 'Retired Hurt'].includes(wicketType)) {
      bowlEntry.wickets += 1;
    }

    innings.fallOfWickets.push({
      wicketNumber: innings.wickets,
      score: innings.totalRuns,
      oversText: formatOvers(innings.balls),
      player: outId || null,
      playerName: outName || ''
    });

    if (nextBatsmanId || nextBatsmanName) {
      const strikerKey = buildStatKey(activeStrikerId, activeStrikerName);
      const outKey = buildStatKey(outId, outName);
      getOrCreateBattingEntry(innings, nextBatsmanId || null, String(nextBatsmanName || '').trim());
      if (outKey === strikerKey) {
        innings.striker = nextBatsmanId || null;
        innings.strikerName = String(nextBatsmanName || '').trim();
        innings.nonStriker = activeNonStrikerId;
        innings.nonStrikerName = activeNonStrikerName;
      } else {
        innings.striker = activeStrikerId;
        innings.strikerName = activeStrikerName;
        innings.nonStriker = nextBatsmanId || null;
        innings.nonStrikerName = String(nextBatsmanName || '').trim();
      }
    } else {
      innings.striker = activeStrikerId;
      innings.strikerName = activeStrikerName;
      innings.nonStriker = activeNonStrikerId;
      innings.nonStrikerName = activeNonStrikerName;
    }
  } else {
    innings.striker = activeStrikerId;
    innings.strikerName = activeStrikerName;
    innings.nonStriker = activeNonStrikerId;
    innings.nonStrikerName = activeNonStrikerName;
  }

  innings.currentBowler = activeBowlerId;
  innings.currentBowlerName = activeBowlerName;

  const hasBothBatters =
    Boolean(innings.striker || innings.strikerName) &&
    Boolean(innings.nonStriker || innings.nonStrikerName);

  const runsRan = computeRunsRanBetweenWickets(normalizedBatRuns, extraType, normalizedExtraRuns);
  let strikeRotated = false;
  if (!isWicket && runsRan % 2 === 1 && hasBothBatters) {
    swapCreaseBatters(innings);
    strikeRotated = !strikeRotated;
  }
  const overCompletedNow = legalDelivery && innings.balls > 0 && innings.balls % 6 === 0;
  if (overCompletedNow && hasBothBatters) {
    swapCreaseBatters(innings);
    strikeRotated = !strikeRotated;
  }

  const overIndex = Math.floor((innings.balls > 0 ? innings.balls - 1 : 0) / 6);
  const ballInOver = legalDelivery ? ((innings.balls - 1) % 6) + 1 : innings.balls % 6;

  innings.recentBalls.push({
    over: overIndex,
    ballInOver,
    striker: activeStrikerId,
    nonStriker: activeNonStrikerId,
    bowler: activeBowlerId,
    strikerName: activeStrikerName,
    nonStrikerName: activeNonStrikerName,
    bowlerName: activeBowlerName,
    runsScored: normalizedBatRuns,
    extraType,
    extraRuns: normalizedExtraRuns,
    totalDeliveryRuns,
    legalDelivery,
    strikeRotated,
    isWicket: Boolean(isWicket),
    wicketType,
    milestoneReached: highestMilestoneHit,
    dismissedPlayer: isWicket ? dismissedPlayerId || activeStrikerId : undefined,
    dismissedPlayerName: isWicket ? dismissedPlayerName || activeStrikerName : '',
    prevStriker,
    prevNonStriker,
    prevBowler,
    prevStrikerName,
    prevNonStrikerName,
    prevBowlerName,
    commentary: payload.commentary || ''
  });
  if (innings.recentBalls.length > 180) {
    innings.recentBalls = innings.recentBalls.slice(-180);
  }

  const maxBalls = match.oversPerSide * 6;
  const maxWickets = Math.max(1, (match.playingXISize || 11) - 1);
  if (innings.balls >= maxBalls || innings.wickets >= maxWickets) {
    innings.isCompleted = true;
    if (match.currentInnings === 1) {
      match.status = 'Innings Break';
    }
  }

  let matchCompletedNow = false;
  if (match.currentInnings === 2 && match.innings.length >= 2) {
    const target = match.innings[0].totalRuns + 1;
    if (innings.totalRuns >= target || innings.isCompleted) {
      innings.isCompleted = true;
      matchCompletedNow = true;
    }
  }

  if (!innings.isCompleted && overCompletedNow) {
    innings.needsBowlerChange = true;
    innings.lastOverBowler = activeBowlerId || null;
    innings.lastOverBowlerName = activeBowlerName || '';
  } else if (innings.isCompleted) {
    innings.needsBowlerChange = false;
  }

  if (matchCompletedNow) {
    await computeAndFinalizeMatch(match);
  } else {
    await match.save();
  }

  // Emit milestone shout-out socket events and save notification
  if (newMilestones.length > 0) {
    const io = getSocketIO();
    for (const msEntry of newMilestones) {
      if (io) {
        io.to(`match:${String(match._id)}`).emit('match:milestoneShoutout', {
          matchId: match._id,
          matchTitle: match.title,
          ...msEntry
        });
        io.to('live_matches').emit('match:milestoneShoutout', {
          matchId: match._id,
          matchTitle: match.title,
          ...msEntry
        });
      }
      if (msEntry.player) {
        await createNotification({
          recipient: msEntry.player,
          type: 'BATSMAN_MILESTONE',
          title: `Milestone Shout-Out: ${msEntry.milestone} Runs!`,
          message: `${msEntry.label} in ${match.title}.`,
          entityType: 'Match',
          entityId: match._id,
          actionUrl: `/matches/${match._id}`,
          metadata: { milestone: msEntry.milestone, runs: msEntry.runsAtMilestone }
        });
      }
    }
  }

  await emitMatchUpdate(match._id);
  return { match, newMilestones };
}

async function swapStrike(match) {
  if (!['Live', 'Innings Break'].includes(match.status)) {
    const err = new Error('Match must be Live to swap strike.');
    err.statusCode = 400;
    throw err;
  }
  const innings = match.innings.find((i) => i.inningsNumber === match.currentInnings);
  if (!innings) {
    const err = new Error('Current innings not found.');
    err.statusCode = 400;
    throw err;
  }
  if (!innings.striker && !innings.strikerName && !innings.nonStriker && !innings.nonStrikerName) {
    const err = new Error('No active batters to swap strike.');
    err.statusCode = 400;
    throw err;
  }

  swapCreaseBatters(innings);
  await match.save();
  await emitMatchUpdate(match._id);
  return match;
}

async function setCreasePlayers(match, payload) {
  if (!['Live', 'Innings Break'].includes(match.status)) {
    const err = new Error('Match must be Live to update crease players.');
    err.statusCode = 400;
    throw err;
  }
  const innings = match.innings.find((i) => i.inningsNumber === match.currentInnings);
  if (!innings) {
    const err = new Error('Current innings not found.');
    err.statusCode = 400;
    throw err;
  }

  const {
    strikerId,
    nonStrikerId,
    bowlerId,
    strikerName,
    nonStrikerName,
    bowlerName
  } = payload;

  if (strikerId !== undefined || strikerName !== undefined) {
    innings.striker = strikerId || null;
    innings.strikerName = String(strikerName || '').trim();
    if (innings.striker || innings.strikerName) {
      getOrCreateBattingEntry(innings, innings.striker, innings.strikerName);
    }
  }
  if (nonStrikerId !== undefined || nonStrikerName !== undefined) {
    innings.nonStriker = nonStrikerId || null;
    innings.nonStrikerName = String(nonStrikerName || '').trim();
    if (innings.nonStriker || innings.nonStrikerName) {
      getOrCreateBattingEntry(innings, innings.nonStriker, innings.nonStrikerName);
    }
  }
  if (bowlerId !== undefined || bowlerName !== undefined) {
    const candidateId = bowlerId || null;
    const candidateName = String(bowlerName || '').trim();
    if (innings.needsBowlerChange) {
      const bowlingCount = await getBowlingSidePlayerCount(match, innings);
      const isSame = samePerson(
        candidateId,
        candidateName,
        innings.lastOverBowler,
        innings.lastOverBowlerName
      );
      if (bowlingCount >= 2 && isSame) {
        const err = new Error('Select a different bowler after a completed over.');
        err.statusCode = 400;
        err.code = 'BOWLER_CHANGE_REQUIRED';
        throw err;
      }
      innings.needsBowlerChange = false;
    }
    innings.currentBowler = candidateId;
    innings.currentBowlerName = candidateName;
    if (innings.currentBowler || innings.currentBowlerName) {
      getOrCreateBowlingEntry(innings, innings.currentBowler, innings.currentBowlerName);
    }
  }

  await match.save();
  await emitMatchUpdate(match._id);
  return match;
}

async function undoLastBall(match) {
  if (!['Live', 'Innings Break'].includes(match.status)) {
    const err = new Error('Can only undo balls during an active match.');
    err.statusCode = 400;
    throw err;
  }
  const innings = match.innings.find((i) => i.inningsNumber === match.currentInnings);
  if (!innings || !innings.recentBalls || innings.recentBalls.length === 0) {
    const err = new Error('No recorded balls to undo in the current innings.');
    err.statusCode = 400;
    throw err;
  }

  const last = innings.recentBalls.pop();
  const totalDelta =
    last.totalDeliveryRuns !== undefined
      ? Number(last.totalDeliveryRuns)
      : Number(last.runsScored || 0) + Number(last.extraRuns || 0);
  const legal = last.legalDelivery !== undefined
    ? Boolean(last.legalDelivery)
    : last.extraType !== 'WIDE' && last.extraType !== 'NO_BALL';

  innings.totalRuns = Math.max(0, innings.totalRuns - totalDelta);
  if (legal) innings.balls = Math.max(0, innings.balls - 1);

  if (last.extraType === 'WIDE') {
    innings.extras.wides = Math.max(0, innings.extras.wides - (last.extraRuns || 1));
  }
  if (last.extraType === 'NO_BALL') {
    innings.extras.noBalls = Math.max(0, innings.extras.noBalls - (last.extraRuns || 1));
  }
  if (last.extraType === 'BYE') {
    innings.extras.byes = Math.max(0, innings.extras.byes - (last.extraRuns || 0));
  }
  if (last.extraType === 'LEG_BYE') {
    innings.extras.legByes = Math.max(0, innings.extras.legByes - (last.extraRuns || 0));
  }

  const batKey = buildStatKey(last.striker, last.strikerName);
  const batEntry = innings.battingStats.find(
    (b) => (b.statKey && b.statKey === batKey) || (last.striker && b.player && String(b.player) === String(last.striker))
  );
  if (batEntry) {
    if (last.extraType !== 'WIDE') batEntry.balls = Math.max(0, batEntry.balls - 1);
    if (last.extraType === 'NONE' || last.extraType === 'NO_BALL') {
      const batRuns = Number(last.runsScored || 0);
      batEntry.runs = Math.max(0, batEntry.runs - batRuns);
      if (batRuns === 4) batEntry.fours = Math.max(0, batEntry.fours - 1);
      if (batRuns === 6) batEntry.sixes = Math.max(0, batEntry.sixes - 1);
    }
  }

  if (last.milestoneReached) {
    match.milestones = (match.milestones || []).filter(
      (m) =>
        !(
          m.inningsNumber === innings.inningsNumber &&
          m.milestone === last.milestoneReached &&
          samePerson(m.player, m.playerName, last.striker, last.strikerName)
        )
    );
  }

  const bowlKey = buildStatKey(last.bowler, last.bowlerName);
  const bowlEntry = innings.bowlingStats.find(
    (b) => (b.statKey && b.statKey === bowlKey) || (last.bowler && b.player && String(b.player) === String(last.bowler))
  );
  if (bowlEntry) {
    if (legal) bowlEntry.balls = Math.max(0, bowlEntry.balls - 1);
    if (last.extraType === 'WIDE') bowlEntry.wides = Math.max(0, bowlEntry.wides - 1);
    if (last.extraType === 'NO_BALL') bowlEntry.noBalls = Math.max(0, bowlEntry.noBalls - 1);
    if (last.extraType !== 'BYE' && last.extraType !== 'LEG_BYE') {
      bowlEntry.runsConceded = Math.max(0, bowlEntry.runsConceded - totalDelta);
    }
  }

  if (last.isWicket) {
    innings.wickets = Math.max(0, innings.wickets - 1);
    const outKey = buildStatKey(last.dismissedPlayer, last.dismissedPlayerName);
    const outEntry = innings.battingStats.find(
      (b) =>
        (b.statKey && b.statKey === outKey) ||
        (last.dismissedPlayer && b.player && String(b.player) === String(last.dismissedPlayer))
    );
    if (outEntry) {
      outEntry.isOut = false;
      outEntry.dismissalText = 'not out';
    }
    if (bowlEntry && !['Run Out', 'Retired Hurt'].includes(last.wicketType)) {
      bowlEntry.wickets = Math.max(0, bowlEntry.wickets - 1);
    }
    if (innings.fallOfWickets.length > 0) {
      innings.fallOfWickets.pop();
    }
  }

  innings.striker = last.prevStriker || last.striker || null;
  innings.strikerName = last.prevStrikerName || last.strikerName || '';
  innings.nonStriker = last.prevNonStriker || last.nonStriker || null;
  innings.nonStrikerName = last.prevNonStrikerName || last.nonStrikerName || '';
  innings.currentBowler = last.prevBowler || last.bowler || null;
  innings.currentBowlerName = last.prevBowlerName || last.bowlerName || '';

  innings.isCompleted = false;
  innings.needsBowlerChange = innings.balls > 0 && innings.balls % 6 === 0;
  match.status = 'Live';

  await match.save();
  await emitMatchUpdate(match._id);
  return match;
}

module.exports = {
  formatOvers,
  computeRunsRanBetweenWickets,
  emitMatchUpdate,
  recordBall,
  swapStrike,
  setCreasePlayers,
  undoLastBall,
  applyMatchStatsOnCompletion,
  computeAndFinalizeMatch
};
