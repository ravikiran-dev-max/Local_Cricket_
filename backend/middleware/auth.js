const User = require('../models/User');
const { AUTH_COOKIE_NAME, verifyAuthToken } = require('../utils/jwt');

function extractToken(req) {
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    return { token: req.headers.authorization.slice(7).trim(), fromCookie: false };
  }
  if (req.cookies && req.cookies[AUTH_COOKIE_NAME]) {
    return { token: req.cookies[AUTH_COOKIE_NAME], fromCookie: true };
  }
  return { token: null, fromCookie: false };
}

async function authenticateUser(req, res, next) {
  try {
    const { token, fromCookie } = extractToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    let decoded;
    try {
      decoded = verifyAuthToken(token);
    } catch {
      return res.status(401).json({ success: false, message: 'Invalid or expired session' });
    }

    const user = await User.findById(decoded.id);
    if (!user) {
      return res.status(401).json({ success: false, message: 'Account no longer exists' });
    }

    if ((user.tokenVersion || 0) !== (decoded.tokenVersion || 0)) {
      return res.status(401).json({
        success: false,
        message: 'Session invalidated due to security update. Please log in again.'
      });
    }

    req.user = user;
    req.authViaCookie = fromCookie;
    return next();
  } catch (err) {
    return next(err);
  }
}

async function optionalAuth(req, res, next) {
  try {
    const { token, fromCookie } = extractToken(req);
    if (!token) return next();

    const decoded = verifyAuthToken(token);
    const user = await User.findById(decoded.id);
    if (user && (user.tokenVersion || 0) === (decoded.tokenVersion || 0)) {
      req.user = user;
      req.authViaCookie = fromCookie;
    }
    return next();
  } catch {
    return next();
  }
}

function requireActiveAccount(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (req.user.accountStatus !== 'Active') {
    return res.status(403).json({
      success: false,
      code: 'ACCOUNT_RESTRICTED',
      message: `Your account is currently ${req.user.accountStatus}${req.user.statusReason ? `: ${req.user.statusReason}` : '.'}`
    });
  }
  return next();
}

function requireVerifiedPhone(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (!req.user.phoneVerified) {
    return res.status(403).json({
      success: false,
      code: 'PHONE_VERIFICATION_REQUIRED',
      message: 'Verified mobile number is required to perform this action.'
    });
  }
  return next();
}

function requireAdminVerified(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  if (req.user.verificationStatus !== 'Verified') {
    return res.status(403).json({
      success: false,
      code: 'ADMIN_VERIFICATION_REQUIRED',
      message: 'Administrator verification is required for this activity.'
    });
  }
  return next();
}

function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    if (!req.user.hasAnyRole(allowedRoles)) {
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_ROLE',
        message: 'You do not have permission to perform this action.'
      });
    }
    return next();
  };
}

const requireAdminAccess = [authenticateUser, requireActiveAccount, authorizeRoles('SUPER_ADMIN')];

module.exports = {
  extractToken,
  authenticateUser,
  optionalAuth,
  requireActiveAccount,
  requireVerifiedPhone,
  requireAdminVerified,
  authorizeRoles,
  requireAdminAccess
};
