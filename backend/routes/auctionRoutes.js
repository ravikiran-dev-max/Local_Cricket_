const express = require('express');
const { body } = require('express-validator');
const auctionController = require('../controllers/auctionController');
const {
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  authorizeRoles
} = require('../middleware/auth');
const {
  requireOrganizerAccess,
  requireAuctionBidPermission
} = require('../middleware/accessControl');
const validate = require('../middleware/validate');

const router = express.Router();

router.get('/', auctionController.listAuctions);
router.get('/:id', auctionController.getAuctionById);
router.get('/:id/bids', auctionController.getAuctionBids);
router.get('/:id/transactions', auctionController.getAuctionTransactions);
router.get('/:id/purses', auctionController.getAuctionPurses);
router.get(
  '/:id/my-purse',
  authenticateUser,
  requireActiveAccount,
  auctionController.getMyAuctionPurse
);

router.post(
  '/',
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  authorizeRoles('ORGANIZER', 'SUPER_ADMIN'),
  [
    body('name').trim().notEmpty().withMessage('Auction name is required'),
    body('startingPursePerTeam').isNumeric().withMessage('Starting purse is required'),
    body('minPlayerBasePrice').isNumeric().withMessage('Minimum base price is required'),
    body('minBidIncrement').isNumeric().withMessage('Minimum bid increment is required'),
    validate
  ],
  auctionController.createAuction
);

router.patch(
  '/:id',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.updateAuction
);

router.post(
  '/:id/teams',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.registerTeamInAuction
);

router.post(
  '/:id/teams/register',
  authenticateUser,
  requireActiveAccount,
  requireVerifiedPhone,
  authorizeRoles('TEAM_OWNER', 'SUPER_ADMIN'),
  auctionController.registerMyTeamInAuction
);

router.post(
  '/:id/players',
  authenticateUser,
  requireActiveAccount,
  auctionController.registerPlayerInAuction
);

router.patch(
  '/:id/players/:playerId/status',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.updatePoolPlayerStatus
);

router.post(
  '/:id/start',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.startAuction
);

router.post(
  '/:id/pause',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.pauseAuction
);

router.post(
  '/:id/resume',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.resumeAuction
);

router.post(
  '/:id/end',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.endAuction
);

router.post(
  '/:id/select-player',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.selectPlayerForBidding
);

router.post(
  '/:id/next-player',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.selectNextRandomPlayer
);

router.post(
  '/:id/bids',
  authenticateUser,
  requireActiveAccount,
  requireAuctionBidPermission,
  auctionController.placeBid
);

router.post(
  '/:id/sell',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.sellCurrentPlayer
);

router.post(
  '/:id/unsold',
  authenticateUser,
  requireActiveAccount,
  requireOrganizerAccess('Auction'),
  auctionController.markCurrentPlayerUnsold
);

module.exports = router;
