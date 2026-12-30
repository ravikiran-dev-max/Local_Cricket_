const express = require('express');
const { body } = require('express-validator');
const adminAuthController = require('../controllers/adminAuthController');
const adminController = require('../controllers/adminController');
const matchController = require('../controllers/matchController');
const tournamentController = require('../controllers/tournamentController');
const { requireAdminAccess } = require('../middleware/auth');
const { requireOrganizerAccess } = require('../middleware/accessControl');
const { adminLoginLimiter } = require('../middleware/rateLimiter');
const validate = require('../middleware/validate');
const { logAdminAction } = require('../services/auditLogService');

const router = express.Router();

function withAuditLog(action, entityType) {
  return (req, res, next) => {
    const origJson = res.json.bind(res);
    res.json = (payload) => {
      if (res.statusCode >= 200 && res.statusCode < 300 && req.user) {
        const entityId =
          payload?.match?._id ||
          payload?.tournament?._id ||
          payload?.team?._id ||
          req.params?.id ||
          '';
        logAdminAction({
          adminId: req.user._id,
          action,
          entityType,
          entityId,
          newValue: payload?.[entityType.toLowerCase()] || {},
          reason: req.body?.reason || `Admin executed ${action}`,
          req
        });
      }
      return origJson(payload);
    };
    return next();
  };
}

// Public Admin Authentication Endpoints (Rate Limited)
router.post(
  '/login',
  adminLoginLimiter,
  [
    body('phone').trim().notEmpty().withMessage('Admin phone number is required'),
    body('password').notEmpty().withMessage('Admin password is required'),
    validate
  ],
  adminAuthController.adminLogin
);

router.post('/logout', requireAdminAccess, adminAuthController.adminLogout);

router.post(
  '/change-password',
  requireAdminAccess,
  [
    body('currentPassword').notEmpty().withMessage('Current password is required'),
    body('newPassword')
      .isLength({ min: 8 })
      .withMessage('New password must be at least 8 characters long'),
    validate
  ],
  adminAuthController.adminChangePassword
);

// Protected Super-Admin Management Endpoints
router.use(requireAdminAccess);

router.get('/overview', adminController.getOverview);
router.get('/statistics', adminController.getStatistics);
router.get('/activity-logs', adminController.getActivityLogs);

// Players
router.get('/players', adminController.listPlayers);
router.post(
  '/players',
  [
    body('fullName').trim().notEmpty().withMessage('Full name is required'),
    body('phone').trim().notEmpty().withMessage('Phone is required'),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
    validate
  ],
  adminController.registerPlayerByAdmin
);
router.get('/players/:id', adminController.getPlayerDetails);
router.patch('/players/:id', adminController.updatePlayerByAdmin);
router.patch('/players/:id/block', adminController.blockPlayer);
router.patch('/players/:id/unblock', adminController.unblockPlayer);
router.patch('/players/:id/suspend', adminController.suspendPlayer);
router.patch('/players/:id/reactivate', adminController.reactivatePlayer);
router.patch('/players/:id/make-organizer', adminController.promoteToOrganizer);
router.patch('/players/:id/revoke-organizer', adminController.revokeOrganizer);
router.patch('/players/:id/stats-screenshots/:screenshotId', adminController.reviewPlayerStatsScreenshot);
router.delete('/players/:id', adminController.deletePlayer);

// Organizer Role Requests
router.get('/organizer-requests', adminController.listOrganizerRequests);
router.patch('/organizer-requests/:id/approve', adminController.approveOrganizerRequest);
router.patch('/organizer-requests/:id/reject', adminController.rejectOrganizerRequest);

// Teams
router.get('/teams', adminController.listTeams);
router.post(
  '/teams',
  [
    body('name').trim().notEmpty().withMessage('Team name is required'),
    body('shortName').trim().notEmpty().withMessage('Short name is required'),
    validate
  ],
  adminController.createTeamByAdmin
);
router.get('/teams/:id', adminController.getTeamDetails);
router.patch('/teams/:id', adminController.updateTeamByAdmin);
router.post('/teams/:id/players', adminController.addPlayerToTeamByAdmin);
router.delete('/teams/:id/players/:playerId', adminController.removePlayerFromTeamByAdmin);
router.patch('/teams/:id/captain', adminController.changeTeamCaptainByAdmin);
router.patch('/teams/:id/block', adminController.blockTeam);
router.patch('/teams/:id/unblock', adminController.unblockTeam);
router.patch('/teams/:id/suspend', adminController.suspendTeam);
router.patch('/teams/:id/reactivate', adminController.reactivateTeam);
router.delete('/teams/:id', adminController.deleteTeam);

// Matches
router.get('/matches', adminController.listMatches);
router.post(
  '/matches',
  withAuditLog('MATCH_CREATED_BY_ADMIN', 'Match'),
  matchController.createMatch
);
router.patch(
  '/matches/:id',
  requireOrganizerAccess('Match'),
  withAuditLog('MATCH_EDITED_BY_ADMIN', 'Match'),
  matchController.updateMatch
);
router.patch('/matches/:id/correct', adminController.correctMatchRecord);
router.patch('/matches/:id/approve-start', adminController.approveMatchStart);
router.patch('/matches/:id/reject-start', adminController.rejectMatchStart);
router.patch('/matches/:id/cancel', adminController.cancelMatchByAdmin);
router.patch('/matches/:id/suspend', adminController.suspendMatchByAdmin);
router.delete('/matches/:id', adminController.deleteMatchByAdmin);

// Tournaments
router.get('/tournaments', tournamentController.listTournaments);
router.post(
  '/tournaments',
  withAuditLog('TOURNAMENT_CREATED_BY_ADMIN', 'Tournament'),
  tournamentController.createTournament
);
router.post(
  '/tournaments/:id/start',
  requireOrganizerAccess('Tournament'),
  withAuditLog('TOURNAMENT_STARTED_BY_ADMIN', 'Tournament'),
  tournamentController.startTournament
);
router.post(
  '/tournaments/:id/schedule-match',
  requireOrganizerAccess('Tournament'),
  withAuditLog('TOURNAMENT_MATCH_SCHEDULED_BY_ADMIN', 'Tournament'),
  tournamentController.scheduleTournamentMatch
);
router.post(
  '/tournaments/:id/generate-schedule',
  requireOrganizerAccess('Tournament'),
  withAuditLog('TOURNAMENT_SCHEDULE_GENERATED_BY_ADMIN', 'Tournament'),
  tournamentController.generateTournamentSchedule
);
router.patch(
  '/tournaments/:id',
  requireOrganizerAccess('Tournament'),
  withAuditLog('TOURNAMENT_UPDATED_BY_ADMIN', 'Tournament'),
  tournamentController.updateTournament
);
router.post(
  '/tournaments/:id/teams',
  requireOrganizerAccess('Tournament'),
  withAuditLog('TOURNAMENT_TEAM_ADDED_BY_ADMIN', 'Tournament'),
  tournamentController.addTeamToTournament
);
router.delete(
  '/tournaments/:id/teams/:teamId',
  requireOrganizerAccess('Tournament'),
  withAuditLog('TOURNAMENT_TEAM_REMOVED_BY_ADMIN', 'Tournament'),
  tournamentController.removeTeamFromTournament
);
router.post(
  '/tournaments/:id/publish-results',
  requireOrganizerAccess('Tournament'),
  withAuditLog('TOURNAMENT_RESULTS_PUBLISHED', 'Tournament'),
  tournamentController.publishTournamentResults
);
router.patch('/tournaments/:id/suspend', adminController.suspendTournament);
router.delete('/tournaments/:id', adminController.deleteTournamentByAdmin);

// Auctions
router.get('/auctions', adminController.listAuctions);
router.patch('/auctions/:id/suspend', adminController.suspendOrCancelAuction);
router.patch('/auctions/:id/cancel', adminController.suspendOrCancelAuction);
router.delete('/auctions/:id', adminController.deleteAuctionByAdmin);

// Complaints
router.get('/complaints', adminController.listComplaints);
router.get('/complaints/:id', adminController.getComplaintDetails);
router.patch('/complaints/:id/status', adminController.updateComplaintStatus);
router.post('/complaints/:id/note', adminController.addComplaintInternalNote);
router.post('/complaints/:id/request-info', adminController.requestComplaintInfo);

// Verifications
router.get('/verifications', adminController.listVerifications);
router.patch('/verifications/:id/approve', adminController.approveVerification);
router.patch('/verifications/:id/reject', adminController.rejectVerification);
router.patch('/verifications/:id/request-details', adminController.requestVerificationDetails);
router.patch('/verifications/:id/suspend', adminController.suspendVerification);

// Notifications & Settings
router.get('/notifications', adminController.listAllNotifications);
router.post('/notifications', adminController.sendPlatformNotification);
router.get('/settings', adminController.getPlatformSettings);
router.patch('/settings', adminController.updatePlatformSettings);

module.exports = router;
