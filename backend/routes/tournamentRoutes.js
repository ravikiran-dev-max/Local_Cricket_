const express = require('express');
const { body } = require('express-validator');
const tournamentController = require('../controllers/tournamentController');
const {
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  authorizeRoles
} = require('../middleware/auth');
const { requireOrganizerAccess } = require('../middleware/accessControl');
const validate = require('../middleware/validate');

const router = express.Router();

router.get('/', tournamentController.listTournaments);
router.get('/:id', tournamentController.getTournamentById);

router.post(
  '/',
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  authorizeRoles('ORGANIZER', 'SUPER_ADMIN'),
  [body('name').trim().notEmpty().withMessage('Tournament name is required'), validate],
  tournamentController.createTournament
);

router.patch(
  '/:id',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Tournament'),
  tournamentController.updateTournament
);

router.post(
  '/:id/teams',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Tournament'),
  tournamentController.addTeamToTournament
);

router.delete(
  '/:id/teams/:teamId',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Tournament'),
  tournamentController.removeTeamFromTournament
);

router.post(
  '/:id/start',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Tournament'),
  tournamentController.startTournament
);

router.post(
  '/:id/schedule-match',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Tournament'),
  tournamentController.scheduleTournamentMatch
);

router.post(
  '/:id/generate-schedule',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Tournament'),
  tournamentController.generateTournamentSchedule
);

router.post(
  '/:id/publish-results',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Tournament'),
  tournamentController.publishTournamentResults
);

module.exports = router;
