const crypto = require('crypto');

const nodeEnv = process.env.NODE_ENV || 'development';

let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  if (nodeEnv === 'production') {
    throw new Error('FATAL: JWT_SECRET environment variable must be configured in production.');
  }
  jwtSecret = process.env.__EPHEMERAL_JWT_SECRET || crypto.randomBytes(48).toString('hex');
  process.env.__EPHEMERAL_JWT_SECRET = jwtSecret;
}

function normalizeOrigin(raw) {
  return String(raw || '').trim().replace(/\/+$/, '');
}

const clientUrlRaw = process.env.CLIENT_URL || 'http://localhost:5173';
const clientUrls = clientUrlRaw
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const allowVercelOrigins =
  process.env.ALLOW_VERCEL_ORIGINS !== undefined
    ? process.env.ALLOW_VERCEL_ORIGINS === 'true'
    : clientUrls.some((u) => u.endsWith('.vercel.app'));

function isOriginAllowed(origin) {
  if (!origin) return true;
  const clean = normalizeOrigin(origin);
  if (clientUrls.includes('*') || clientUrls.includes(clean)) return true;
  if (allowVercelOrigins && /^https:\/\/[a-z0-9.-]+\.vercel\.app$/i.test(clean)) return true;
  if (nodeEnv !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clean)) {
    return true;
  }
  return false;
}

const defaultSameSite = process.env.COOKIE_SAME_SITE
  ? process.env.COOKIE_SAME_SITE
  : nodeEnv === 'production' && process.env.SERVE_FRONTEND === 'false'
  ? 'none'
  : 'lax';

module.exports = {
  nodeEnv,
  port: Number(process.env.PORT) || 5000,
  clientUrl: clientUrls[0] || 'http://localhost:5173',
  clientUrls,
  normalizeOrigin,
  allowVercelOrigins,
  isOriginAllowed,
  serveFrontend: process.env.SERVE_FRONTEND === 'true' || (nodeEnv === 'production' && process.env.SERVE_FRONTEND !== 'false'),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/local_cricket',
  jwtSecret,
  jwtExpire: process.env.JWT_EXPIRE || '7d',
  cookieSecure: process.env.COOKIE_SECURE === 'true' || nodeEnv === 'production',
  cookieSameSite: defaultSameSite,
  adminPhone: process.env.ADMIN_PHONE || '7893124358',
  adminDefaultCountryCode: process.env.ADMIN_DEFAULT_COUNTRY_CODE || '+91',
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || '',
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || '',
  twilioVerifyServiceSid: process.env.TWILIO_VERIFY_SERVICE_SID || '',
  twilioFromNumber: process.env.TWILIO_FROM_NUMBER || '',
  fast2smsApiKey: process.env.FAST2SMS_API_KEY || '',
  fast2smsRoute: process.env.FAST2SMS_ROUTE || 'q',
  firebaseWebApiKey: process.env.FIREBASE_WEB_API_KEY || '',
  allowDevOtp:
    process.env.ALLOW_DEV_OTP !== undefined
      ? process.env.ALLOW_DEV_OTP === 'true'
      : nodeEnv !== 'test',
  allowOtpFallbackOnError: process.env.ALLOW_OTP_FALLBACK_ON_ERROR === 'true',
  maxUploadSizeBytes: (Number(process.env.MAX_UPLOAD_SIZE_MB) || 5) * 1024 * 1024
};
