const express = require('express');
const { body } = require('express-validator');
const teamController = require('../controllers/teamController');
const {
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone
} = require('../middleware/auth');
const { requireTeamOwnership } = require('../middleware/accessControl');
const validate = require('../middleware/validate');

const router = express.Router();

router.get('/', teamController.listTeams);
router.get('/my', authenticateUser, requireActiveAccount, teamController.getMyTeams);
router.get('/:id', teamController.getTeamById);

router.post(
  '/',
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  [
    body('name').trim().notEmpty().withMessage('Team name is required'),
    body('shortName').trim().notEmpty().withMessage('Team short name is required').isLength({ max: 8 }),
    validate
  ],
  teamController.createTeam
);

router.patch(
  '/:id',
  authenticateUser,
  requireActiveAccount,
  requireTeamOwnership({ allowAdmin: true }),
  teamController.updateTeam
);

router.post(
  '/:id/join',
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  teamController.joinTeam
);

router.patch(
  '/:id/captain',
  authenticateUser,
  requireActiveAccount,
  requireTeamOwnership({ allowAdmin: true }),
  teamController.assignCaptain
);

router.patch(
  '/:id/vice-captain',
  authenticateUser,
  requireActiveAccount,
  requireTeamOwnership({ allowAdmin: true }),
  teamController.assignViceCaptain
);

router.post(
  '/:id/players',
  authenticateUser,
  requireActiveAccount,
  teamController.addPlayerToTeam
);

router.delete(
  '/:id/players/:playerId',
  authenticateUser,
  requireActiveAccount,
  teamController.removePlayerFromTeam
);

module.exports = router;
