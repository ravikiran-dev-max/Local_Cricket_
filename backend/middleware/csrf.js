const crypto = require('crypto');
const { AUTH_COOKIE_NAME, CSRF_COOKIE_NAME } = require('../utils/jwt');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/send-otp',
  '/api/auth/verify-otp',
  '/api/auth/resend-otp',
  '/api/auth/verify-firebase-phone',
  '/api/auth/forgot-password/send-otp',
  '/api/auth/forgot-password/reset',
  '/api/admin/login'
]);

function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  if (CSRF_EXEMPT_PATHS.has(req.originalUrl.split('?')[0])) return next();

  const hasAuthCookie = Boolean(req.cookies && req.cookies[AUTH_COOKIE_NAME]);
  const hasBearerHeader = Boolean(
    req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
  );

  // Enforce CSRF token validation whenever session cookie is used without Bearer token
  if (!hasAuthCookie || hasBearerHeader) {
    return next();
  }

  const cookieToken = req.cookies[CSRF_COOKIE_NAME];
  const headerToken = req.headers['x-csrf-token'];

  if (!cookieToken || !headerToken || typeof headerToken !== 'string') {
    return res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_MISSING',
      message: 'CSRF token missing or invalid'
    });
  }

  const a = Buffer.from(String(cookieToken));
  const b = Buffer.from(String(headerToken));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_TOKEN_MISMATCH',
      message: 'CSRF token verification failed'
    });
  }

  return next();
}

module.exports = csrfProtection;
