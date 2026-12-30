const crypto = require('crypto');
const twilio = require('twilio');
const env = require('../config/env');

let testProviderDouble = null;

function setOtpProviderForTests(provider) {
  if (env.nodeEnv !== 'test') {
    throw new Error('OTP test doubles may only be configured in automated tests (NODE_ENV=test).');
  }
  testProviderDouble = provider;
}

function getTwilioConfigStatus() {
  const hasVerify = Boolean(env.twilioAccountSid && env.twilioAuthToken && env.twilioVerifyServiceSid);
  const hasMessaging = Boolean(env.twilioAccountSid && env.twilioAuthToken && env.twilioFromNumber);
  return hasVerify || hasMessaging;
}

function getTwilioMode() {
  if (env.twilioAccountSid && env.twilioAuthToken && env.twilioVerifyServiceSid) return 'verify';
  if (env.twilioAccountSid && env.twilioAuthToken && env.twilioFromNumber) return 'sms';
  return null;
}

function isFast2SmsConfigured() {
  return Boolean(env.fast2smsApiKey);
}

function isRealSmsConfigured() {
  return getTwilioConfigStatus() || isFast2SmsConfigured();
}

function isDevSandboxActive() {
  return env.nodeEnv !== 'test' && env.allowDevOtp && !isRealSmsConfigured();
}

function hashOtpCode(phoneE164, code) {
  return crypto
    .createHmac('sha256', env.jwtSecret)
    .update(`${String(phoneE164)}:${String(code).trim()}`)
    .digest('hex');
}

function verifyOtpHash(phoneE164, code, otpCodeHash) {
  if (!otpCodeHash) return false;
  const suppliedHash = hashOtpCode(phoneE164, code);
  const a = Buffer.from(suppliedHash, 'hex');
  const b = Buffer.from(otpCodeHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function formatProviderError(err) {
  const raw = String(err?.message || 'Failed to dispatch SMS verification code.');
  const code = err?.code;
  if (code === 21608 || /unverified/i.test(raw)) {
    return 'Twilio Trial restriction: add this phone to Verified Caller IDs in Twilio Console or upgrade Twilio account / enable Fast2SMS.';
  }
  if (code === 21211 || /invalid.*phone/i.test(raw)) {
    return 'Invalid mobile number format rejected by SMS carrier. Select the right country code and 10-digit number.';
  }
  if (code === 20003 || /authenticate/i.test(raw)) {
    return 'SMS provider authentication failed. Check TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN on the server.';
  }
  return raw;
}

function getOtpCapabilities() {
  const twilioConfigured = getTwilioConfigStatus();
  const fast2smsConfigured = isFast2SmsConfigured();
  const firebaseConfigured = Boolean(env.firebaseWebApiKey);
  const devSandboxEnabled = isDevSandboxActive();
  const activeProviderName = getTwilioMode()
    ? `twilio_${getTwilioMode()}`
    : fast2smsConfigured
    ? 'fast2sms'
    : devSandboxEnabled
    ? 'dev_sandbox'
    : 'none';

  return {
    twilioConfigured,
    twilioMode: getTwilioMode(),
    fast2smsConfigured,
    firebaseConfigured,
    devSandboxEnabled,
    activeProviderName,
    realProviderConfigured: twilioConfigured || fast2smsConfigured || firebaseConfigured,
    otpDispatchAvailable: twilioConfigured || fast2smsConfigured || devSandboxEnabled
  };
}

function createSandboxProvider() {
  return {
    name: 'dev_sandbox',
    async sendOtp(phoneE164) {
      const devOtpCode = String(crypto.randomInt(100000, 1000000));
      return {
        provider: 'dev_sandbox',
        reference: `SANDBOX-OTP-${Date.now()}`,
        status: 'pending',
        otpCodeHash: hashOtpCode(phoneE164, devOtpCode),
        devOtpCode
      };
    },
    async verifyOtp(phoneE164, code, verificationDoc) {
      const valid = verifyOtpHash(phoneE164, code, verificationDoc?.otpCodeHash);
      return {
        provider: 'dev_sandbox',
        valid,
        status: valid ? 'approved' : verificationDoc?.otpCodeHash ? 'denied' : 'expired_or_not_found',
        reference: verificationDoc?.providerReference || 'SANDBOX-OTP'
      };
    }
  };
}

function getActiveProvider() {
  if (env.nodeEnv === 'test' && testProviderDouble) {
    return testProviderDouble;
  }

  const twilioMode = getTwilioMode();
  if (twilioMode === 'verify') {
    const client = twilio(env.twilioAccountSid, env.twilioAuthToken);
    return {
      name: 'twilio_verify',
      async sendOtp(phoneE164) {
        const verification = await client.verify.v2
          .services(env.twilioVerifyServiceSid)
          .verifications.create({ to: phoneE164, channel: 'sms' });
        return {
          provider: 'twilio_verify',
          reference: verification.sid,
          status: verification.status
        };
      },
      async verifyOtp(phoneE164, code) {
        const check = await client.verify.v2
          .services(env.twilioVerifyServiceSid)
          .verificationChecks.create({ to: phoneE164, code: String(code).trim() });
        return {
          provider: 'twilio_verify',
          valid: check.status === 'approved',
          status: check.status,
          reference: check.sid
        };
      }
    };
  }

  if (twilioMode === 'sms') {
    const client = twilio(env.twilioAccountSid, env.twilioAuthToken);
    return {
      name: 'twilio_sms',
      async sendOtp(phoneE164) {
        const otpCode = String(crypto.randomInt(100000, 1000000));
        const msg = await client.messages.create({
          to: phoneE164,
          from: env.twilioFromNumber,
          body: `Your LOCAL CRICKET mobile verification code is ${otpCode}. Valid for 10 minutes.`
        });
        return {
          provider: 'twilio_sms',
          reference: msg.sid,
          status: msg.status || 'sent',
          otpCodeHash: hashOtpCode(phoneE164, otpCode)
        };
      },
      async verifyOtp(phoneE164, code, verificationDoc) {
        const valid = verifyOtpHash(phoneE164, code, verificationDoc?.otpCodeHash);
        return {
          provider: 'twilio_sms',
          valid,
          status: valid ? 'approved' : 'denied',
          reference: verificationDoc?.providerReference || 'TWILIO-SMS'
        };
      }
    };
  }

  if (isFast2SmsConfigured()) {
    return {
      name: 'fast2sms',
      async sendOtp(phoneE164) {
        const digits = String(phoneE164).replace(/\D/g, '');
        const localNumber = digits.length > 10 ? digits.slice(-10) : digits;
        const otpCode = String(crypto.randomInt(100000, 1000000));
        const route = env.fast2smsRoute || 'q';
        const bodyPayload =
          route === 'otp'
            ? { route: 'otp', variables_values: otpCode, numbers: localNumber }
            : {
                route: 'q',
                message: `Your LOCAL CRICKET OTP is ${otpCode}. Valid for 10 minutes.`,
                language: 'english',
                flash: 0,
                numbers: localNumber
              };

        const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
          method: 'POST',
          headers: {
            authorization: env.fast2smsApiKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(bodyPayload)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.return === false) {
          throw new Error(data.message || `Fast2SMS HTTP ${response.status}`);
        }
        return {
          provider: 'fast2sms',
          reference: data.request_id || `FAST2SMS-${Date.now()}`,
          status: 'sent',
          otpCodeHash: hashOtpCode(phoneE164, otpCode)
        };
      },
      async verifyOtp(phoneE164, code, verificationDoc) {
        const valid = verifyOtpHash(phoneE164, code, verificationDoc?.otpCodeHash);
        return {
          provider: 'fast2sms',
          valid,
          status: valid ? 'approved' : 'denied',
          reference: verificationDoc?.providerReference || 'FAST2SMS'
        };
      }
    };
  }

  if (isDevSandboxActive()) {
    return createSandboxProvider();
  }

  return null;
}

async function sendVerificationOtp(phoneE164) {
  const provider = getActiveProvider();
  if (!provider) {
    const err = new Error(
      'SMS OTP provider is not configured. Set Twilio Verify/SMS credentials, FAST2SMS_API_KEY, or enable ALLOW_DEV_OTP=true.'
    );
    err.statusCode = 503;
    err.code = 'OTP_PROVIDER_UNCONFIGURED';
    throw err;
  }

  try {
    return await provider.sendOtp(phoneE164);
  } catch (err) {
    if (env.nodeEnv !== 'test' && env.allowOtpFallbackOnError && env.allowDevOtp) {
      const sandbox = createSandboxProvider();
      const fallbackRes = await sandbox.sendOtp(phoneE164);
      return {
        ...fallbackRes,
        fallbackReason: formatProviderError(err)
      };
    }

    const providerErr = new Error(formatProviderError(err));
    providerErr.statusCode = err.statusCode || 502;
    providerErr.code = 'OTP_PROVIDER_ERROR';
    throw providerErr;
  }
}

async function verifyVerificationOtp(phoneE164, code, verificationDoc = null) {
  // Always honor hashed verification records issued by local/SMS hash providers
  if (
    verificationDoc?.otpCodeHash &&
    ['dev_sandbox', 'twilio_sms', 'fast2sms'].includes(verificationDoc.verificationProvider)
  ) {
    const valid = verifyOtpHash(phoneE164, code, verificationDoc.otpCodeHash);
    return {
      provider: verificationDoc.verificationProvider,
      valid,
      status: valid ? 'approved' : 'denied',
      reference: verificationDoc.providerReference || 'HASH-OTP'
    };
  }

  const provider = getActiveProvider();
  if (!provider) {
    const err = new Error(
      'Real SMS OTP verification provider is not configured. Configure Twilio Verify credentials.'
    );
    err.statusCode = 503;
    err.code = 'OTP_PROVIDER_UNCONFIGURED';
    throw err;
  }

  try {
    return await provider.verifyOtp(phoneE164, code, verificationDoc);
  } catch (err) {
    if (err.status === 404 || err.code === 20404) {
      return {
        provider: provider.name || 'twilio_verify',
        valid: false,
        status: 'expired_or_not_found'
      };
    }
    const providerErr = new Error(formatProviderError(err));
    providerErr.statusCode = err.statusCode || 502;
    providerErr.code = 'OTP_PROVIDER_ERROR';
    throw providerErr;
  }
}

async function verifyFirebasePhoneToken(idToken) {
  if (!env.firebaseWebApiKey) {
    const err = new Error('Firebase Phone Auth is not configured on this server.');
    err.statusCode = 503;
    throw err;
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.firebaseWebApiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    }
  );
  const data = await response.json();
  if (!response.ok || !data.users || !data.users[0]?.phoneNumber) {
    const err = new Error('Invalid Firebase phone authentication token.');
    err.statusCode = 400;
    throw err;
  }

  return {
    provider: 'firebase_phone',
    phoneE164: data.users[0].phoneNumber,
    reference: data.users[0].localId || 'firebase'
  };
}

module.exports = {
  setOtpProviderForTests,
  getTwilioConfigStatus,
  getOtpCapabilities,
  sendVerificationOtp,
  verifyVerificationOtp,
  verifyFirebasePhoneToken
};
