const express = require('express');
const { body } = require('express-validator');
const matchController = require('../controllers/matchController');
const invitationController = require('../controllers/invitationController');
const {
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  authorizeRoles
} = require('../middleware/auth');
const {
  requireTeamCaptain,
  requireOrganizerAccess,
  requireMatchScorerAccess
} = require('../middleware/accessControl');
const validate = require('../middleware/validate');

const router = express.Router();

router.get('/', matchController.listMatches);
router.get('/:id', matchController.getMatchById);

router.post(
  '/',
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  authorizeRoles('ORGANIZER', 'SUPER_ADMIN'),
  [
    body('teamAId').notEmpty().withMessage('Team A is required'),
    body('teamBId').notEmpty().withMessage('Team B is required'),
    validate
  ],
  matchController.createMatch
);

// Every active player can start their own individual match
router.post(
  '/individual',
  authenticateUser,
  requireActiveAccount,
  matchController.createIndividualMatch
);

router.patch(
  '/:id',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Match'),
  matchController.updateMatch
);

router.patch(
  '/:id/officials',
  authenticateUser,
  requireActiveAccount,
  matchController.assignMatchOfficials
);

router.post(
  '/:id/request-start',
  authenticateUser,
  requireActiveAccount,
  matchController.requestMatchStart
);

router.post(
  '/:id/start',
  authenticateUser,
  requireActiveAccount,
  requireMatchScorerAccess,
  matchController.startMatchWithToss
);

router.post(
  '/:id/ball',
  authenticateUser,
  requireActiveAccount,
  requireMatchScorerAccess,
  matchController.recordBallScore
);

router.post(
  '/:id/swap-strike',
  authenticateUser,
  requireActiveAccount,
  requireMatchScorerAccess,
  matchController.swapMatchStrike
);

router.post(
  '/:id/set-players',
  authenticateUser,
  requireActiveAccount,
  requireMatchScorerAccess,
  matchController.setMatchCreasePlayers
);

router.post(
  '/:id/undo-ball',
  authenticateUser,
  requireActiveAccount,
  requireMatchScorerAccess,
  matchController.undoLastBallScore
);

router.post(
  '/:id/roster',
  authenticateUser,
  requireActiveAccount,
  matchController.addIndividualRosterMembers
);

router.post(
  '/:id/second-innings',
  authenticateUser,
  requireActiveAccount,
  requireMatchScorerAccess,
  matchController.startSecondInnings
);

router.post(
  '/:id/complete',
  authenticateUser,
  requireActiveAccount,
  requireMatchScorerAccess,
  matchController.completeMatch
);

router.post(
  '/:id/awards',
  authenticateUser,
  requireActiveAccount,
  requireMatchScorerAccess,
  matchController.awardMatchTags
);

router.post(
  '/:id/cancel',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Match'),
  matchController.cancelMatch
);

// Registered Player Match Invitations & Squad Management
router.get(
  '/:id/invitations/search-player',
  authenticateUser,
  requireActiveAccount,
  requireTeamCaptain,
  invitationController.searchPlayerByPhoneForMatch
);

router.post(
  '/:id/invitations',
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  requireTeamCaptain,
  invitationController.sendMatchInvitation
);

router.get(
  '/:id/invitations',
  authenticateUser,
  requireActiveAccount,
  requireTeamCaptain,
  invitationController.getMatchInvitations
);

router.delete(
  '/:id/squad/:playerId',
  authenticateUser,
  requireActiveAccount,
  requireTeamCaptain,
  invitationController.removeSquadMember
);

router.put(
  '/:id/playing-xi',
  authenticateUser,
  requireActiveAccount,
  requireTeamCaptain,
  matchController.selectPlayingXI
);

router.post(
  '/:id/squad/override',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Match'),
  matchController.organizerSquadOverride
);

module.exports = router;
