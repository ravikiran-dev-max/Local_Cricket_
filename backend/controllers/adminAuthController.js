const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Player = require('../models/Player');
const { normalizePhone } = require('../utils/phone');
const { signAuthToken, setAuthCookies, clearAuthCookies } = require('../utils/jwt');
const { formatSafeUser } = require('./authController');
const { logAdminAction } = require('../services/auditLogService');

exports.adminLogin = async (req, res, next) => {
  try {
    const { phone, password } = req.body;
    const normalizedPhone = normalizePhone(phone);

    const user = await User.findOne({ phone: normalizedPhone }).select('+passwordHash');
    if (!user || !user.hasRole('SUPER_ADMIN')) {
      return res.status(401).json({
        success: false,
        message: 'Invalid administrator credentials.'
      });
    }

    const isMatch = await bcrypt.compare(String(password || ''), user.passwordHash);
    if (!isMatch) {
      await logAdminAction({
        adminId: user._id,
        action: 'ADMIN_LOGIN_FAILED',
        entityType: 'User',
        entityId: user._id,
        reason: 'Invalid password attempt',
        req,
        result: 'FAILURE'
      });
      return res.status(401).json({
        success: false,
        message: 'Invalid administrator credentials.'
      });
    }

    if (user.accountStatus !== 'Active') {
      return res.status(403).json({
        success: false,
        message: `Administrator account is ${user.accountStatus}.`
      });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAuthToken(user);
    const csrfToken = setAuthCookies(res, token);
    const player = await Player.findOne({ user: user._id });

    await logAdminAction({
      adminId: user._id,
      action: 'ADMIN_LOGIN',
      entityType: 'User',
      entityId: user._id,
      reason: 'Super administrator authenticated',
      req,
      result: 'SUCCESS'
    });

    return res.json({
      success: true,
      message: 'Super Administrator logged in successfully.',
      token,
      csrfToken,
      user: formatSafeUser(user),
      player
    });
  } catch (err) {
    return next(err);
  }
};

exports.adminLogout = async (req, res) => {
  if (req.user) {
    await logAdminAction({
      adminId: req.user._id,
      action: 'ADMIN_LOGOUT',
      entityType: 'User',
      entityId: req.user._id,
      reason: 'Administrator signed out',
      req,
      result: 'SUCCESS'
    });
  }
  clearAuthCookies(res);
  return res.json({ success: true, message: 'Administrator logged out successfully.' });
};

exports.adminChangePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!newPassword || String(newPassword).length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New administrator password must be at least 8 characters long.'
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password must differ from current password.'
      });
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    const isMatch = await bcrypt.compare(String(currentPassword || ''), user.passwordHash);
    if (!isMatch) {
      await logAdminAction({
        adminId: req.user._id,
        action: 'ADMIN_PASSWORD_CHANGE_FAILED',
        entityType: 'User',
        entityId: req.user._id,
        reason: 'Incorrect current password',
        req,
        result: 'FAILURE'
      });
      return res.status(401).json({
        success: false,
        message: 'Current password verification failed.'
      });
    }

    const salt = await bcrypt.genSalt(12);
    user.passwordHash = await bcrypt.hash(String(newPassword), salt);
    // Invalidate all existing JWT sessions immediately
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    await logAdminAction({
      adminId: req.user._id,
      action: 'ADMIN_PASSWORD_CHANGED',
      entityType: 'User',
      entityId: req.user._id,
      reason: 'Super administrator rotated password and invalidated active sessions',
      req,
      result: 'SUCCESS'
    });

    clearAuthCookies(res);

    return res.json({
      success: true,
      requiresReauth: true,
      message: 'Password changed successfully. All existing sessions have been invalidated.'
    });
  } catch (err) {
    return next(err);
  }
};
