const AdminActivityLog = require('../models/AdminActivityLog');

const SENSITIVE_KEY_PATTERN = /password|hash|otp|token|secret|cookie|authorization|verificationCode/i;

function sanitizeValue(value, depth = 0) {
  if (value === null || value === undefined || depth > 4) return value;
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1));
  }

  const sanitized = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      sanitized[k] = '[REDACTED]';
    } else {
      sanitized[k] = sanitizeValue(v, depth + 1);
    }
  }
  return sanitized;
}

async function logAdminAction({
  adminId,
  action,
  entityType,
  entityId = '',
  previousValue = null,
  newValue = null,
  reason = '',
  req = null,
  result = 'SUCCESS',
  session = null
}) {
  try {
    const metadata = req
      ? {
          ip: req.ip,
          method: req.method,
          path: req.originalUrl,
          userAgent: req.headers['user-agent'] || ''
        }
      : {};

    const doc = {
      admin: adminId,
      action,
      entityType,
      entityId: entityId ? String(entityId) : '',
      previousValue: sanitizeValue(previousValue),
      newValue: sanitizeValue(newValue),
      reason: reason || '',
      metadata: sanitizeValue(metadata),
      result
    };

    if (session) {
      const [created] = await AdminActivityLog.create([doc], { session });
      return created;
    }
    return await AdminActivityLog.create(doc);
  } catch (err) {
    console.error('[AUDIT_LOG_ERROR]', err.message);
    return null;
  }
}

module.exports = {
  logAdminAction,
  sanitizeValue
};
