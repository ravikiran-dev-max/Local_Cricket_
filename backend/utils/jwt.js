const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

const AUTH_COOKIE_NAME = 'lc_token';
const CSRF_COOKIE_NAME = 'lc_csrf';

function signAuthToken(user) {
  return jwt.sign(
    {
      id: user._id.toString(),
      tokenVersion: user.tokenVersion || 0
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpire }
  );
}

function verifyAuthToken(token) {
  return jwt.verify(token, env.jwtSecret);
}

function generateCsrfToken() {
  return crypto.randomBytes(24).toString('hex');
}

function setAuthCookies(res, token) {
  const csrfToken = generateCsrfToken();
  const maxAgeMs = 7 * 24 * 60 * 60 * 1000;

  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: env.cookieSameSite || 'lax',
    secure: env.cookieSecure,
    path: '/',
    maxAge: maxAgeMs
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: env.cookieSameSite || 'lax',
    secure: env.cookieSecure,
    path: '/',
    maxAge: maxAgeMs
  });

  return csrfToken;
}

function clearAuthCookies(res) {
  const opts = {
    path: '/',
    sameSite: env.cookieSameSite || 'lax',
    secure: env.cookieSecure
  };
  res.clearCookie(AUTH_COOKIE_NAME, { ...opts, httpOnly: true });
  res.clearCookie(CSRF_COOKIE_NAME, { ...opts, httpOnly: false });
}

module.exports = {
  AUTH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  signAuthToken,
  verifyAuthToken,
  generateCsrfToken,
  setAuthCookies,
  clearAuthCookies
};
