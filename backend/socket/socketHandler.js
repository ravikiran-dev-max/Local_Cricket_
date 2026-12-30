const User = require('../models/User');
const Team = require('../models/Team');
const Auction = require('../models/Auction');
const Match = require('../models/Match');
const { AUTH_COOKIE_NAME, verifyAuthToken } = require('../utils/jwt');
const { setSocketIO } = require('../services/notificationService');
const auctionEngine = require('../services/auctionEngine');
const { formatOvers } = require('../services/matchScoringService');

function parseCookies(cookieHeader) {
  if (!cookieHeader) return {};
  const result = {};
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx > -1) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  }
  return result;
}

function initSocketIO(io) {
  setSocketIO(io);

  io.use(async (socket, next) => {
    try {
      const authToken = socket.handshake.auth?.token;
      const cookies = parseCookies(socket.handshake.headers?.cookie);
      const token = authToken || cookies[AUTH_COOKIE_NAME];

      if (!token) {
        return next(new Error('Authentication required for real-time updates.'));
      }

      const decoded = verifyAuthToken(token);
      const user = await User.findById(decoded.id);
      if (!user || (user.tokenVersion || 0) !== (decoded.tokenVersion || 0)) {
        return next(new Error('Invalid or expired real-time session.'));
      }
      if (user.accountStatus !== 'Active') {
        return next(new Error(`Account is ${user.accountStatus}.`));
      }

      socket.user = user;
      return next();
    } catch {
      return next(new Error('Unauthorized socket connection.'));
    }
  });

  io.on('connection', (socket) => {
    const userId = String(socket.user._id);
    // Private user-specific notification room only
    socket.join(`user:${userId}`);

    socket.on('live_matches:join', () => {
      socket.join('live_matches');
    });

    socket.on('live_matches:leave', () => {
      socket.leave('live_matches');
    });

    socket.on('match:join', async ({ matchId }) => {
      try {
        if (!matchId) return;
        const match = await Match.findOne({ _id: matchId, deletedAt: null })
          .populate('teamA', 'name shortName logo')
          .populate('teamB', 'name shortName logo')
          .populate('innings.battingTeam', 'name shortName')
          .populate('innings.bowlingTeam', 'name shortName')
          .populate('innings.striker', 'fullName')
          .populate('innings.nonStriker', 'fullName')
          .populate('innings.currentBowler', 'fullName')
          .lean();

        if (!match) return;
        socket.join(`match:${String(matchId)}`);
        match.innings = (match.innings || []).map((inn) => ({
          ...inn,
          oversText: formatOvers(inn.balls)
        }));
        socket.emit('match:state', match);
      } catch {
        // Ignore invalid room ids
      }
    });

    socket.on('match:leave', ({ matchId }) => {
      if (matchId) socket.leave(`match:${String(matchId)}`);
    });

    socket.on('auction:join', async ({ auctionId }) => {
      try {
        if (!auctionId) return;
        const state = await auctionEngine.buildPublicAuctionState(auctionId);
        if (!state) return;
        socket.join(`auction:${String(auctionId)}`);
        socket.emit('auction:state', state);
      } catch {
        // Ignore invalid auction id
      }
    });

    socket.on('auction:leave', ({ auctionId }) => {
      if (auctionId) socket.leave(`auction:${String(auctionId)}`);
    });

    socket.on('auction:placeBid', async ({ auctionId, teamId, amount }, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        if (!socket.user.hasRole('TEAM_OWNER')) {
          return reply({ success: false, message: 'Only authorized team owners can bid.' });
        }

        const [auction, team] = await Promise.all([
          Auction.findById(auctionId),
          Team.findOne({ _id: teamId, deletedAt: null })
        ]);

        if (!auction || !team) {
          return reply({ success: false, message: 'Auction or team not found.' });
        }

        if (!team.owner || !team.owner.equals(socket.user._id)) {
          return reply({
            success: false,
            message: 'You are not authorized to bid on behalf of this team.'
          });
        }

        if (team.accountStatus !== 'Active') {
          return reply({ success: false, message: `Team is ${team.accountStatus}.` });
        }

        if (!auction.teams.some((t) => String(t.team) === String(team._id))) {
          return reply({ success: false, message: 'Team is not registered in this auction.' });
        }

        if (auction.participationRules?.requireVerifiedPhone && !socket.user.phoneVerified) {
          return reply({
            success: false,
            message: 'Verified mobile number is required to bid.'
          });
        }

        const result = await auctionEngine.placeBid({
          auctionId,
          teamId,
          bidderUser: socket.user,
          amount
        });

        return reply({ success: true, bid: result.bid });
      } catch (err) {
        return reply({ success: false, message: err.message || 'Bid failed.' });
      }
    });
  });

  return io;
}

module.exports = { initSocketIO };
