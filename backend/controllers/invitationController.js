const Match = require('../models/Match');
const User = require('../models/User');
const Player = require('../models/Player');
const PlayerInvitation = require('../models/PlayerInvitation');
const { normalizePhone, maskPhone } = require('../utils/phone');
const { createNotification } = require('../services/notificationService');

exports.searchPlayerByPhoneForMatch = async (req, res, next) => {
  try {
    const match = req.match;
    if (match.status === 'Canceled') {
      return res.status(400).json({
        success: false,
        message: 'Cannot invite players to a canceled match.'
      });
    }

    const normalizedPhone = normalizePhone(req.query.phone || '');
    const user = await User.findOne({ phone: normalizedPhone }).select(
      'fullName phone phoneVerified verificationStatus accountStatus roles'
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No registered player found with this mobile number.'
      });
    }

    const player = await Player.findOne({ user: user._id, deletedAt: null }).select(
      'playerCode fullName phoneMasked playingRole battingStyle bowlingStyle location profilePhoto stats verificationStatus accountStatus'
    );

    const inTeamA = match.squads.teamA.some((p) => String(p) === String(user._id));
    const inTeamB = match.squads.teamB.some((p) => String(p) === String(user._id));
    const existingInvite = await PlayerInvitation.findOne({
      match: match._id,
      player: user._id,
      status: { $in: ['Pending', 'Accepted'] }
    });

    let eligibilityIssue = null;
    if (user.accountStatus !== 'Active') {
      eligibilityIssue = `Player account is currently ${user.accountStatus}.`;
    } else if (!user.phoneVerified) {
      eligibilityIssue = 'Player mobile number is not OTP-verified.';
    } else if (match.requireAdminVerifiedPlayers && user.verificationStatus !== 'Verified') {
      eligibilityIssue = 'This match requires administrator-verified players.';
    } else if (inTeamA || inTeamB) {
      eligibilityIssue = 'Player is already in a squad for this match.';
    } else if (existingInvite) {
      eligibilityIssue = `Player already has a ${existingInvite.status} invitation for this match.`;
    }

    return res.json({
      success: true,
      player: {
        userId: user._id,
        playerCode: player?.playerCode || '',
        fullName: user.fullName,
        phoneMasked: player?.phoneMasked || maskPhone(user.phone),
        playingRole: player?.playingRole || 'All-Rounder',
        battingStyle: player?.battingStyle || 'Not Specified',
        bowlingStyle: player?.bowlingStyle || 'Not Specified',
        location: player?.location || '',
        profilePhoto: player?.profilePhoto || '',
        verificationStatus: user.verificationStatus,
        phoneVerified: user.phoneVerified,
        accountStatus: user.accountStatus,
        stats: player?.stats || {},
        eligible: !eligibilityIssue,
        eligibilityIssue
      }
    });
  } catch (err) {
    return next(err);
  }
};

exports.sendMatchInvitation = async (req, res, next) => {
  try {
    const match = req.match;
    const team = req.team;

    if (['Canceled', 'Completed'].includes(match.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot send invitations for a ${match.status} match.`
      });
    }

    const { phone, playerId, message, expiresInHours, organizerOverrideReason } = req.body;
    let targetUser = null;
    if (playerId) {
      targetUser = await User.findById(playerId);
    } else if (phone) {
      const normalized = normalizePhone(phone);
      targetUser = await User.findOne({ phone: normalized });
    }

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: 'Only registered players can be invited.'
      });
    }

    if (targetUser.accountStatus !== 'Active') {
      return res.status(403).json({
        success: false,
        message: `Cannot invite player: account is ${targetUser.accountStatus}.`
      });
    }

    const isOrganizer = match.organizer && match.organizer.equals(req.user._id);
    const hasOverride = Boolean(isOrganizer && organizerOverrideReason);

    if (!targetUser.phoneVerified) {
      return res.status(403).json({
        success: false,
        message: 'Player mobile number must be verified before receiving official match invitations.'
      });
    }

    if (
      match.requireAdminVerifiedPlayers &&
      targetUser.verificationStatus !== 'Verified' &&
      !hasOverride
    ) {
      return res.status(403).json({
        success: false,
        message: 'This match requires administrator-verified players (or organizer override approval).'
      });
    }

    const inTeamA = match.squads.teamA.some((p) => String(p) === String(targetUser._id));
    const inTeamB = match.squads.teamB.some((p) => String(p) === String(targetUser._id));
    if (inTeamA || inTeamB) {
      return res.status(409).json({
        success: false,
        message: 'Player is already added to a squad for this match.'
      });
    }

    const activeExisting = await PlayerInvitation.findOne({
      match: match._id,
      player: targetUser._id,
      status: { $in: ['Pending', 'Accepted'] }
    });
    if (activeExisting) {
      return res.status(409).json({
        success: false,
        message: 'An active invitation already exists for this player in this match.'
      });
    }

    const expiryHours = Math.min(336, Math.max(1, Number(expiresInHours) || 48));
    const invitation = await PlayerInvitation.create({
      match: match._id,
      team: team._id,
      player: targetUser._id,
      invitedBy: req.user._id,
      status: 'Pending',
      expiresAt: new Date(Date.now() + expiryHours * 60 * 60 * 1000),
      message: message ? String(message).trim() : `Invitation to play for ${team.name}`,
      organizerOverride: hasOverride
        ? { approved: true, approvedBy: req.user._id, reason: String(organizerOverrideReason).trim() }
        : { approved: false },
      invitationHistory: [
        {
          previousStatus: 'None',
          newStatus: 'Pending',
          actionBy: req.user._id,
          reason: `Invited by ${req.user.fullName} for ${team.name}`
        }
      ]
    });

    await createNotification({
      recipient: targetUser._id,
      type: 'MATCH_INVITATION_RECEIVED',
      title: `Match Invitation: ${team.name}`,
      message: `${req.user.fullName} invited you to join ${team.name} for ${match.title}.`,
      entityType: 'PlayerInvitation',
      entityId: invitation._id,
      actionUrl: '/player/invitations'
    });

    return res.status(201).json({
      success: true,
      message: `Match invitation sent to ${targetUser.fullName}.`,
      invitation
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMatchInvitations = async (req, res, next) => {
  try {
    const match = req.match;
    const team = req.team;

    await PlayerInvitation.updateMany(
      { match: match._id, status: 'Pending', expiresAt: { $lte: new Date() } },
      {
        $set: { status: 'Expired' },
        $push: {
          invitationHistory: {
            previousStatus: 'Pending',
            newStatus: 'Expired',
            reason: 'Invitation expired past deadline'
          }
        }
      }
    );

    const invitations = await PlayerInvitation.find({
      match: match._id,
      ...(req.query.allTeams === 'true' && match.organizer.equals(req.user._id)
        ? {}
        : { team: team._id })
    })
      .populate('player', 'fullName verificationStatus accountStatus')
      .populate('invitedBy', 'fullName')
      .populate('team', 'name shortName')
      .sort({ createdAt: -1 })
      .lean();

    const playerIds = invitations.map((i) => i.player?._id).filter(Boolean);
    const profiles = await Player.find({ user: { $in: playerIds } })
      .select('user playerCode phoneMasked playingRole profilePhoto')
      .lean();
    const profileMap = new Map(profiles.map((p) => [String(p.user), p]));

    const enriched = invitations.map((inv) => ({
      ...inv,
      playerProfile: profileMap.get(String(inv.player?._id)) || null
    }));

    return res.json({
      success: true,
      team,
      invitations: enriched,
      squad: String(team._id) === String(match.teamA) ? match.squads.teamA : match.squads.teamB,
      playingXI:
        String(team._id) === String(match.teamA) ? match.playingXI.teamA : match.playingXI.teamB,
      playingXISize: match.playingXISize
    });
  } catch (err) {
    return next(err);
  }
};

exports.removeSquadMember = async (req, res, next) => {
  try {
    const match = req.match;
    const team = req.team;
    const { playerId } = req.params;

    if (['Completed', 'Canceled'].includes(match.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot modify squad for a ${match.status} match.`
      });
    }

    const isTeamA = String(team._id) === String(match.teamA);
    if (isTeamA) {
      match.squads.teamA = match.squads.teamA.filter((p) => String(p) !== String(playerId));
      match.playingXI.teamA = match.playingXI.teamA.filter((p) => String(p) !== String(playerId));
    } else {
      match.squads.teamB = match.squads.teamB.filter((p) => String(p) !== String(playerId));
      match.playingXI.teamB = match.playingXI.teamB.filter((p) => String(p) !== String(playerId));
    }

    match.squadHistory.push({
      team: team._id,
      player: playerId,
      action: 'SQUAD_MEMBER_REMOVED',
      performedBy: req.user._id,
      reason: req.body?.reason || 'Removed by captain/organizer'
    });
    await match.save();

    await PlayerInvitation.updateOne(
      { match: match._id, team: team._id, player: playerId, status: 'Accepted' },
      {
        $set: { status: 'Canceled' },
        $push: {
          invitationHistory: {
            previousStatus: 'Accepted',
            newStatus: 'Canceled',
            actionBy: req.user._id,
            reason: 'Removed from match squad'
          }
        }
      }
    );

    return res.json({ success: true, message: 'Player removed from match squad.' });
  } catch (err) {
    return next(err);
  }
};

exports.getMyInvitations = async (req, res, next) => {
  try {
    await PlayerInvitation.updateMany(
      { player: req.user._id, status: 'Pending', expiresAt: { $lte: new Date() } },
      {
        $set: { status: 'Expired' },
        $push: {
          invitationHistory: {
            previousStatus: 'Pending',
            newStatus: 'Expired',
            reason: 'Invitation expired past deadline'
          }
        }
      }
    );

    const invitations = await PlayerInvitation.find({ player: req.user._id })
      .populate({
        path: 'match',
        select: 'matchCode title venue scheduledAt status ballType oversPerSide playingXISize squads playingXI teamA teamB',
        populate: [
          { path: 'teamA', select: 'name shortName' },
          { path: 'teamB', select: 'name shortName' }
        ]
      })
      .populate('team', 'name shortName logo')
      .populate('invitedBy', 'fullName')
      .sort({ createdAt: -1 })
      .lean();

    const formatted = invitations.map((inv) => {
      const m = inv.match;
      const inSquad = m
        ? [...(m.squads?.teamA || []), ...(m.squads?.teamB || [])].some(
            (id) => String(id) === String(req.user._id)
          )
        : false;
      const inPlayingXI = m
        ? [...(m.playingXI?.teamA || []), ...(m.playingXI?.teamB || [])].some(
            (id) => String(id) === String(req.user._id)
          )
        : false;
      return {
        ...inv,
        squadParticipationStatus: inPlayingXI
          ? 'Selected in Playing XI'
          : inSquad
          ? 'In Match Squad'
          : 'Not in Squad'
      };
    });

    return res.json({ success: true, invitations: formatted });
  } catch (err) {
    return next(err);
  }
};

exports.acceptInvitation = async (req, res, next) => {
  try {
    const invitation = await PlayerInvitation.findById(req.params.id);
    if (!invitation) {
      return res.status(404).json({ success: false, message: 'Invitation not found.' });
    }

    if (!invitation.player.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'You can only respond to your own match invitations.'
      });
    }

    if (invitation.status !== 'Pending') {
      return res.status(400).json({
        success: false,
        message: `Invitation has already been ${invitation.status}.`
      });
    }

    if (invitation.expiresAt <= new Date()) {
      invitation.status = 'Expired';
      invitation.invitationHistory.push({
        previousStatus: 'Pending',
        newStatus: 'Expired',
        actionBy: req.user._id,
        reason: 'Attempted acceptance after expiration'
      });
      await invitation.save();
      return res.status(400).json({
        success: false,
        message: 'This invitation has expired and can no longer be accepted.'
      });
    }

    const match = await Match.findOne({ _id: invitation.match, deletedAt: null });
    if (!match || ['Canceled', 'Completed'].includes(match.status)) {
      return res.status(400).json({
        success: false,
        message: `Match is ${match ? match.status : 'unavailable'} and invitations cannot be accepted.`
      });
    }

    const inTeamA = match.squads.teamA.some((p) => String(p) === String(req.user._id));
    const inTeamB = match.squads.teamB.some((p) => String(p) === String(req.user._id));
    if (inTeamA || inTeamB) {
      return res.status(409).json({
        success: false,
        message: 'You are already part of a squad in this match.'
      });
    }

    const isTeamA = String(invitation.team) === String(match.teamA);
    if (isTeamA) match.squads.teamA.push(req.user._id);
    else match.squads.teamB.push(req.user._id);

    match.squadHistory.push({
      team: invitation.team,
      player: req.user._id,
      action: 'INVITATION_ACCEPTED_ADDED_TO_SQUAD',
      performedBy: req.user._id,
      reason: 'Player accepted match invitation'
    });
    await match.save();

    invitation.status = 'Accepted';
    invitation.respondedAt = new Date();
    invitation.invitationHistory.push({
      previousStatus: 'Pending',
      newStatus: 'Accepted',
      actionBy: req.user._id,
      reason: 'Player accepted invitation'
    });
    await invitation.save();

    await createNotification({
      recipient: invitation.invitedBy,
      type: 'MATCH_INVITATION_ACCEPTED',
      title: 'Invitation Accepted',
      message: `${req.user.fullName} accepted your invitation for ${match.title} and joined the squad.`,
      entityType: 'Match',
      entityId: match._id,
      actionUrl: `/captain/matches/${match._id}/squad`
    });

    return res.json({
      success: true,
      message: 'Invitation accepted. You have been added to the match squad.',
      invitation
    });
  } catch (err) {
    return next(err);
  }
};

exports.declineInvitation = async (req, res, next) => {
  try {
    const invitation = await PlayerInvitation.findById(req.params.id);
    if (!invitation) {
      return res.status(404).json({ success: false, message: 'Invitation not found.' });
    }

    if (!invitation.player.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'You can only respond to your own match invitations.'
      });
    }

    if (invitation.status !== 'Pending') {
      return res.status(400).json({
        success: false,
        message: `Invitation is already ${invitation.status}.`
      });
    }

    invitation.status = 'Declined';
    invitation.respondedAt = new Date();
    invitation.invitationHistory.push({
      previousStatus: 'Pending',
      newStatus: 'Declined',
      actionBy: req.user._id,
      reason: req.body?.reason || 'Player declined invitation'
    });
    await invitation.save();

    await createNotification({
      recipient: invitation.invitedBy,
      type: 'MATCH_INVITATION_DECLINED',
      title: 'Invitation Declined',
      message: `${req.user.fullName} declined the match invitation.`,
      entityType: 'Match',
      entityId: invitation.match,
      actionUrl: `/captain/matches/${invitation.match}/squad`
    });

    return res.json({ success: true, message: 'Invitation declined.', invitation });
  } catch (err) {
    return next(err);
  }
};
