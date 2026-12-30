const Player = require('../models/Player');
const { getSocketIO, createNotification } = require('./notificationService');

const APPRECIATION_MILESTONES = [
  { code: 'RUNS_250', title: '250 Runs Milestone', badge: 'Flame', description: 'Scored 250+ career runs in LOCAL CRICKET.', check: (s) => (s.runs || 0) >= 250 },
  { code: 'RUNS_500', title: '500 Runs Club', badge: 'Award', description: 'Scored 500+ career runs.', check: (s) => (s.runs || 0) >= 500 },
  { code: 'RUNS_1000', title: '1,000 Runs Club', badge: 'Trophy', description: 'Achieved 1,000+ career runs — elite batter milestone!', check: (s) => (s.runs || 0) >= 1000 },
  { code: 'RUNS_2500', title: '2,500 Runs Maestro', badge: 'Crown', description: 'Passed 2,500+ career runs.', check: (s) => (s.runs || 0) >= 2500 },
  { code: 'RUNS_5000', title: '5,000 Runs Hall of Fame', badge: 'Crown', description: 'Legendary 5,000+ career runs.', check: (s) => (s.runs || 0) >= 5000 },
  { code: 'WICKETS_25', title: '25 Wickets Breaker', badge: 'Zap', description: 'Claimed 25+ career wickets.', check: (s) => (s.wickets || 0) >= 25 },
  { code: 'WICKETS_50', title: '50 Wickets Strike Bowler', badge: 'Zap', description: 'Claimed 50+ career wickets.', check: (s) => (s.wickets || 0) >= 50 },
  { code: 'WICKETS_100', title: '100 Wickets Club', badge: 'Trophy', description: 'Achieved 100+ career wickets — bowling centurion!', check: (s) => (s.wickets || 0) >= 100 },
  { code: 'WICKETS_200', title: '200 Wickets Titan', badge: 'Crown', description: 'Claimed 200+ career wickets.', check: (s) => (s.wickets || 0) >= 200 },
  { code: 'CENTURY_1', title: 'Century Maker (100+)', badge: 'Star', description: 'Scored your first official century (100+ runs).', check: (s) => (s.hundreds || 0) >= 1 },
  { code: 'FIFTIES_5', title: 'Half-Century Star (5+ 50s)', badge: 'Star', description: 'Registered 5 or more half-centuries.', check: (s) => (s.fifties || 0) >= 5 },
  { code: 'THIRTIES_5', title: 'Steady Impact (5+ 30s)', badge: 'Award', description: 'Registered 5 or more 30+ scores.', check: (s) => (s.thirties || 0) >= 5 },
  { code: 'MATCHES_25', title: '25 Matches Veteran', badge: 'Shield', description: 'Appeared in 25+ cricket matches.', check: (s) => (s.matches || 0) >= 25 },
  { code: 'MATCHES_50', title: '50 Matches Stalwart', badge: 'Shield', description: 'Appeared in 50+ cricket matches.', check: (s) => (s.matches || 0) >= 50 },
  { code: 'MATCHES_100', title: '100 Caps Centurion', badge: 'Trophy', description: 'Appeared in 100+ matches.', check: (s) => (s.matches || 0) >= 100 },
  {
    code: 'AWARD_STAR_3',
    title: 'Match-Winner (3+ Honours)',
    badge: 'Trophy',
    description: 'Earned 3 or more Player of the Match / MVP / Best Player tags.',
    check: (_s, a) =>
      (a?.playerOfTheMatch || 0) + (a?.mvp || 0) + (a?.bestPlayer || 0) >= 3
  }
];

const AWARD_TAG_MAP = {
  playerOfTheMatch: 'Player of the Match',
  bestPlayer: 'Best Player',
  bestBatsman: 'Best Batsman',
  bestBowler: 'Best Bowler',
  mvp: 'MVP',
  playerOfTheTournament: 'Player of the Tournament'
};

function evaluateCareerAppreciationsOnDoc(player) {
  const existingCodes = new Set((player.appreciations || []).map((a) => a.code));
  const unlocked = [];
  const s = player.stats || {};
  const a = player.awards || {};

  for (const ms of APPRECIATION_MILESTONES) {
    if (!existingCodes.has(ms.code) && ms.check(s, a)) {
      const entry = {
        code: ms.code,
        title: ms.title,
        badge: ms.badge,
        description: ms.description,
        unlockedAt: new Date()
      };
      player.appreciations.push(entry);
      unlocked.push(entry);
      existingCodes.add(ms.code);
    }
  }
  return unlocked;
}

async function notifyAppreciations(userId, unlocked = []) {
  if (!unlocked.length || !userId) return;
  const io = getSocketIO();
  for (const item of unlocked) {
    if (io) {
      io.to(`user:${String(userId)}`).emit('player:appreciation', {
        playerId: String(userId),
        ...item
      });
    }
    await createNotification({
      recipient: userId,
      type: 'BATSMAN_MILESTONE',
      title: `Career Appreciation: ${item.title}!`,
      message: `${item.description}`,
      entityType: 'Player',
      entityId: userId,
      actionUrl: '/profile',
      metadata: { appreciationCode: item.code }
    });
  }
}

async function creditAwardTags({ entityId, scope = 'Match', title = '', awardsMap = {} }) {
  if (!entityId) return [];
  const credited = [];

  for (const [field, tagLabel] of Object.entries(AWARD_TAG_MAP)) {
    const userId = awardsMap[field];
    if (!userId) continue;

    const player = await Player.findOne({
      $or: [{ user: userId }, { _id: userId }],
      deletedAt: null
    });
    if (!player) continue;

    const alreadyTagged = (player.awardRecords || []).some(
      (r) => r.entityId && String(r.entityId) === String(entityId) && r.tag === tagLabel
    );
    if (alreadyTagged) continue;

    if (!player.awards) player.awards = {};
    player.awards[field] = (player.awards[field] || 0) + 1;
    player.awardRecords.push({
      tag: tagLabel,
      scope,
      title,
      entityId,
      awardedAt: new Date()
    });

    const newlyUnlocked = evaluateCareerAppreciationsOnDoc(player);
    await player.save();
    await notifyAppreciations(player.user, newlyUnlocked);

    await createNotification({
      recipient: player.user,
      type: 'SYSTEM_ANNOUNCEMENT',
      title: `Award Tag Earned: ${tagLabel}!`,
      message: `Congratulations! You were tagged "${tagLabel}" for ${title || scope}.`,
      entityType: scope === 'Tournament' ? 'Tournament' : 'Match',
      entityId,
      actionUrl: '/profile'
    });

    credited.push({ userId: player.user, tag: tagLabel, playerName: player.fullName });
  }

  return credited;
}

module.exports = {
  APPRECIATION_MILESTONES,
  AWARD_TAG_MAP,
  evaluateCareerAppreciationsOnDoc,
  notifyAppreciations,
  creditAwardTags
};
