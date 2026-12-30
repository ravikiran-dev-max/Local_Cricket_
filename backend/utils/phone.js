const DEFAULT_COUNTRY_CODE = process.env.ADMIN_DEFAULT_COUNTRY_CODE || '+91';

/**
 * Normalize a mobile number into E.164 format (e.g. +917893124358).
 * Throws an Error with statusCode 400 when invalid.
 */
function normalizePhone(rawPhone, countryCode = DEFAULT_COUNTRY_CODE) {
  if (typeof rawPhone !== 'string' && typeof rawPhone !== 'number') {
    const err = new Error('Valid mobile number is required');
    err.statusCode = 400;
    throw err;
  }

  const trimmed = String(rawPhone).trim();
  if (!trimmed) {
    const err = new Error('Valid mobile number is required');
    err.statusCode = 400;
    throw err;
  }

  const ccDigits = String(countryCode || '+91').replace(/\D/g, '') || '91';
  let cleaned = trimmed.replace(/[\s\-().]/g, '');

  if (cleaned.startsWith('00')) {
    cleaned = `+${cleaned.slice(2)}`;
  }

  if (cleaned.startsWith('+')) {
    if (!/^\+[1-9]\d{7,14}$/.test(cleaned)) {
      const err = new Error('Mobile number must be a valid E.164 number');
      err.statusCode = 400;
      throw err;
    }
    return cleaned;
  }

  const digits = cleaned.replace(/\D/g, '');
  if (/^\d{10}$/.test(digits)) {
    return `+${ccDigits}${digits}`;
  }

  if (/^0\d{10}$/.test(digits)) {
    return `+${ccDigits}${digits.slice(1)}`;
  }

  if (digits.startsWith(ccDigits) && digits.length === ccDigits.length + 10) {
    return `+${digits}`;
  }

  if (/^[1-9]\d{8,14}$/.test(digits)) {
    return `+${digits}`;
  }

  const err = new Error('Invalid mobile number format. Provide a 10-digit or E.164 number.');
  err.statusCode = 400;
  throw err;
}

function tryNormalizePhone(rawPhone, countryCode = DEFAULT_COUNTRY_CODE) {
  try {
    return normalizePhone(rawPhone, countryCode);
  } catch {
    return null;
  }
}

/**
 * Mask a phone number so full mobile numbers are never exposed publicly.
 * Example: +917893124358 -> +91******4358
 */
function maskPhone(phone) {
  if (!phone) return '';
  const str = String(phone).trim();
  if (str.length <= 4) return '****';
  const last4 = str.slice(-4);
  if (str.startsWith('+') && str.length > 7) {
    const prefix = str.slice(0, 3);
    const maskLen = Math.max(4, str.length - 7);
    return `${prefix}${'*'.repeat(maskLen)}${last4}`;
  }
  return `${'*'.repeat(Math.max(4, str.length - 4))}${last4}`;
}

module.exports = {
  normalizePhone,
  tryNormalizePhone,
  maskPhone
};
