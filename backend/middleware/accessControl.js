const Team = require('../models/Team');
const Match = require('../models/Match');
const Auction = require('../models/Auction');

/**
 * Ensures the authenticated user owns the target team (or is SUPER_ADMIN where permitted).
 */
function requireTeamOwnership(options = { allowAdmin: false }) {
  return async (req, res, next) => {
    try {
      const teamId = req.params.teamId || req.params.id || req.body.teamId;
      if (!teamId) {
        return res.status(400).json({ success: false, message: 'Team ID is required' });
      }
      const team = await Team.findOne({ _id: teamId, deletedAt: null });
      if (!team) {
        return res.status(404).json({ success: false, message: 'Team not found' });
      }

      const isOwner = team.owner && team.owner.equals(req.user._id);
      const isAdmin = options.allowAdmin && req.user.hasRole('SUPER_ADMIN');
      if (!isOwner && !isAdmin) {
        return res.status(403).json({
          success: false,
          message: 'Only the authorized team owner can manage this team.'
        });
      }

      req.team = team;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Ensures the authenticated user is the captain of the authorized team (or match organizer on squad override).
 */
async function requireTeamCaptain(req, res, next) {
  try {
    const matchId = req.params.id || req.params.matchId || req.body.matchId;
    const teamId = req.body.teamId || req.params.teamId || req.query.teamId;

    if (matchId) {
      const match = await Match.findOne({ _id: matchId, deletedAt: null });
      if (!match) {
        return res.status(404).json({ success: false, message: 'Match not found' });
      }
      if (!match.teamA || !match.teamB) {
        return res.status(400).json({
          success: false,
          message: 'Team squad invitations require registered teams on this match.'
        });
      }

      const teamA = await Team.findById(match.teamA);
      const teamB = await Team.findById(match.teamB);
      const targetTeamId = teamId ? String(teamId) : null;

      let authorizedTeam = null;
      if (targetTeamId) {
        if (teamA && String(teamA._id) === targetTeamId) authorizedTeam = teamA;
        else if (teamB && String(teamB._id) === targetTeamId) authorizedTeam = teamB;
        else {
          return res.status(400).json({
            success: false,
            message: 'Selected team is not participating in this match'
          });
        }

        const isCaptainOfTarget =
          authorizedTeam.captain && authorizedTeam.captain.equals(req.user._id);
        const isOrganizer = match.organizer && match.organizer.equals(req.user._id);
        if (!isCaptainOfTarget && !isOrganizer) {
          return res.status(403).json({
            success: false,
            message: 'You are not authorized as captain or organizer for this team in this match.'
          });
        }
      } else {
        const isCaptainA = teamA && teamA.captain && teamA.captain.equals(req.user._id);
        const isCaptainB = teamB && teamB.captain && teamB.captain.equals(req.user._id);
        const isOrganizer = match.organizer && match.organizer.equals(req.user._id);

        if (isCaptainA) authorizedTeam = teamA;
        else if (isCaptainB) authorizedTeam = teamB;
        else if (isOrganizer) authorizedTeam = teamA;
        else {
          return res.status(403).json({
            success: false,
            message: 'Only an authorized match team captain or organizer can access squad management.'
          });
        }
      }

      req.match = match;
      req.team = authorizedTeam;
      return next();
    }

    if (!teamId) {
      return res.status(400).json({ success: false, message: 'Match ID or Team ID is required' });
    }
    const team = await Team.findOne({ _id: teamId, deletedAt: null });
    if (!team) {
      return res.status(404).json({ success: false, message: 'Team not found' });
    }
    if (!team.captain || !team.captain.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'Only the designated captain of this team can perform this action.'
      });
    }
    req.team = team;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Verifies organizer ownership over a resource (Match, Tournament, Auction).
 */
function requireOrganizerAccess(modelName) {
  return async (req, res, next) => {
    try {
      const resourceId = req.params.id;
      let doc = null;
      if (modelName === 'Match') doc = await Match.findOne({ _id: resourceId, deletedAt: null });
      else if (modelName === 'Auction') doc = await Auction.findById(resourceId);
      else if (modelName === 'Tournament') {
        const Tournament = require('../models/Tournament');
        doc = await Tournament.findById(resourceId);
      }

      if (!doc) {
        return res.status(404).json({ success: false, message: `${modelName} not found` });
      }

      const isOrganizer = doc.organizer && doc.organizer.equals(req.user._id);
      const isAdmin = req.user.hasRole('SUPER_ADMIN');
      if (!isOrganizer && !isAdmin) {
        return res.status(403).json({
          success: false,
          message: `Only the authorized ${modelName.toLowerCase()} organizer can manage this resource.`
        });
      }

      req[modelName.toLowerCase()] = doc;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Ensures only an authorized Team Owner of a participating team can bid in an auction.
 * Spectators, players without team ownership, and owners of unrelated teams are rejected.
 */
async function requireAuctionBidPermission(req, res, next) {
  try {
    if (!req.user.hasRole('TEAM_OWNER')) {
      return res.status(403).json({
        success: false,
        message: 'Only authorized team owners can place auction bids.'
      });
    }

    const auction = await Auction.findById(req.params.id);
    if (!auction) {
      return res.status(404).json({ success: false, message: 'Auction not found' });
    }

    const { teamId } = req.body;
    if (!teamId) {
      return res.status(400).json({ success: false, message: 'Team ID is required to bid' });
    }

    const team = await Team.findOne({ _id: teamId, deletedAt: null });
    if (!team) {
      return res.status(404).json({ success: false, message: 'Bidding team not found' });
    }

    if (team.accountStatus !== 'Active') {
      return res.status(403).json({
        success: false,
        message: `Team is currently ${team.accountStatus} and cannot participate in bidding.`
      });
    }

    if (!team.owner || !team.owner.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to bid on behalf of this team.'
      });
    }

    const isRegisteredInAuction = auction.teams.some((t) => String(t.team) === String(team._id));
    if (!isRegisteredInAuction) {
      return res.status(403).json({
        success: false,
        message: 'This team is not registered in this auction.'
      });
    }

    if (auction.participationRules?.requireVerifiedPhone && !req.user.phoneVerified) {
      return res.status(403).json({
        success: false,
        message: 'Verified mobile number is required to bid in this auction.'
      });
    }

    req.auction = auction;
    req.biddingTeam = team;
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Strictly restricts live match scoring (start, ball recording, strike swap, bowler/batter change,
 * undo, second innings start, complete) to ONLY Team Captains, Team Vice-Captains,
 * Match Captains/VC Captains, or assigned Match Umpires.
 */
async function requireMatchScorerAccess(req, res, next) {
  try {
    const match = await Match.findOne({ _id: req.params.id, deletedAt: null });
    if (!match) {
      return res.status(404).json({ success: false, message: 'Match not found' });
    }

    const [teamA, teamB] = await Promise.all([
      match.teamA ? Team.findById(match.teamA).select('captain viceCaptain') : null,
      match.teamB ? Team.findById(match.teamB).select('captain viceCaptain') : null
    ]);

    const uid = String(req.user._id);
    const scorerIds = new Set(
      [
        match.captains?.teamA,
        match.captains?.teamB,
        match.viceCaptains?.teamA,
        match.viceCaptains?.teamB,
        teamA?.captain,
        teamB?.captain,
        teamA?.viceCaptain,
        teamB?.viceCaptain,
        ...(Array.isArray(match.umpires) ? match.umpires : [])
      ]
        .filter(Boolean)
        .map((id) => String(id._id || id))
    );

    if (!scorerIds.has(uid)) {
      return res.status(403).json({
        success: false,
        message: 'Live scoring is strictly restricted to Match Captain, Vice-Captain (VC), or assigned Umpire.'
      });
    }

    req.match = match;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  requireTeamOwnership,
  requireTeamCaptain,
  requireOrganizerAccess,
  requireAuctionBidPermission,
  requireMatchScorerAccess
};
