const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Player = require('../models/Player');
const AccountVerification = require('../models/AccountVerification');
const RoleRequest = require('../models/RoleRequest');
const { normalizePhone, maskPhone } = require('../utils/phone');
const { generateCode } = require('../utils/sequence');
const {
  signAuthToken,
  setAuthCookies,
  clearAuthCookies,
  generateCsrfToken,
  CSRF_COOKIE_NAME
} = require('../utils/jwt');
const env = require('../config/env');
const otpService = require('../services/otpService');
const { createNotification, notifySuperAdmins } = require('../services/notificationService');

const SELF_REGISTRABLE_ROLES = new Set([
  'PLAYER',
  'SPECTATOR',
  'CAPTAIN',
  'VC_CAPTAIN',
  'TEAM_OWNER',
  'ORGANIZER',
  'UMPIRE'
]);

const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_RESEND_COOLDOWN_SECONDS = 30;
const OTP_MAX_ATTEMPTS = 5;
const OTP_LOCKOUT_MS = 15 * 60 * 1000;

function formatSafeUser(user) {
  return {
    _id: user._id,
    fullName: user.fullName,
    phoneMasked: maskPhone(user.phone),
    email: user.email || '',
    roles: user.roles,
    phoneVerified: user.phoneVerified,
    phoneVerifiedAt: user.phoneVerifiedAt,
    verificationStatus: user.verificationStatus,
    accountStatus: user.accountStatus,
    createdAt: user.createdAt
  };
}

exports.getOtpStatus = (_req, res) => {
  const caps = otpService.getOtpCapabilities();
  return res.json({
    success: true,
    ...caps
  });
};

exports.verifyFirebasePhone = async (req, res, next) => {
  try {
    const { idToken } = req.body;
    if (!idToken) {
      return res.status(400).json({ success: false, message: 'Firebase ID token is required.' });
    }

    const fbResult = await otpService.verifyFirebasePhoneToken(idToken);
    const normalizedPhone = normalizePhone(fbResult.phoneE164);

    const user = await User.findOne({ phone: normalizedPhone });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No registered account found for this verified phone number.'
      });
    }

    const duplicateVerified = await User.findOne({
      _id: { $ne: user._id },
      phone: normalizedPhone,
      phoneVerified: true
    });
    if (duplicateVerified) {
      return res.status(409).json({
        success: false,
        message: 'Another verified account already uses this mobile number.'
      });
    }

    const verifiedAt = new Date();
    const prevStatus = user.verificationStatus;
    user.phoneVerified = true;
    user.phoneVerifiedAt = verifiedAt;
    if (user.verificationStatus === 'Unverified') {
      user.verificationStatus = 'Phone Verified';
    }
    await user.save();

    await Player.updateOne(
      { user: user._id },
      { $set: { verificationStatus: user.verificationStatus } }
    );

    let verification = await AccountVerification.findOne({ user: user._id });
    if (!verification) verification = new AccountVerification({ user: user._id });
    verification.phoneVerified = true;
    verification.phoneVerifiedAt = verifiedAt;
    verification.verificationProvider = 'firebase_phone';
    verification.providerReference = fbResult.reference;
    if (verification.adminVerificationStatus === 'Unverified') {
      verification.adminVerificationStatus = 'Phone Verified';
    }
    verification.verificationHistory.push({
      action: 'PHONE_VERIFIED',
      previousStatus: prevStatus,
      newStatus: user.verificationStatus,
      performedBy: user._id,
      reason: 'Verified via firebase_phone'
    });
    await verification.save();

    const token = signAuthToken(user);
    const csrfToken = setAuthCookies(res, token);
    const player = await Player.findOne({ user: user._id });

    return res.json({
      success: true,
      message: 'Mobile number verified via Firebase Phone Auth.',
      token,
      csrfToken,
      user: formatSafeUser(user),
      player
    });
  } catch (err) {
    return next(err);
  }
};

exports.getCsrfToken = (req, res) => {
  let token = req.cookies?.[CSRF_COOKIE_NAME];
  if (!token) {
    token = generateCsrfToken();
    res.cookie(CSRF_COOKIE_NAME, token, {
      httpOnly: false,
      sameSite: env.cookieSameSite || 'lax',
      secure: env.cookieSecure,
      path: '/',
      maxAge: 7 * 24 * 60 * 60 * 1000
    });
  }
  return res.json({ success: true, csrfToken: token });
};

exports.register = async (req, res, next) => {
  try {
    const {
      fullName,
      phone,
      countryCode,
      email,
      password,
      playingRole,
      location,
      battingStyle,
      bowlingStyle,
      roles
    } = req.body;

    const normalizedPhone = normalizePhone(phone, countryCode);

    const existing = await User.findOne({ phone: normalizedPhone });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this mobile number already exists.'
      });
    }

    let safeRoles = ['PLAYER'];
    if (Array.isArray(roles) && roles.length > 0) {
      const requestedUpper = roles.map((r) => String(r).toUpperCase());
      if (requestedUpper.includes('SUPER_ADMIN')) {
        return res.status(403).json({
          success: false,
          message: 'Administrator privileges cannot be requested during self-registration.'
        });
      }
      const filtered = [...new Set(requestedUpper.filter((r) => SELF_REGISTRABLE_ROLES.has(r)))];
      if (filtered.length > 0) safeRoles = filtered;
    }

    const salt = await bcrypt.genSalt(env.nodeEnv === 'test' ? 6 : 12);
    const passwordHash = await bcrypt.hash(password, salt);

    const user = await User.create({
      fullName: fullName.trim(),
      phone: normalizedPhone,
      email: email ? email.trim().toLowerCase() : undefined,
      passwordHash,
      roles: safeRoles,
      phoneVerified: false,
      verificationStatus: 'Unverified',
      accountStatus: 'Active'
    });

    const playerCode = await generateCode('player', 'LC-PLY-');
    const player = await Player.create({
      playerCode,
      user: user._id,
      fullName: user.fullName,
      phoneMasked: maskPhone(normalizedPhone),
      location: location ? location.trim() : '',
      playingRole: Player.PLAYING_ROLES.includes(playingRole) ? playingRole : 'All-Rounder',
      battingStyle: Player.BATTING_STYLES.includes(battingStyle) ? battingStyle : 'Not Specified',
      bowlingStyle: Player.BOWLING_STYLES.includes(bowlingStyle) ? bowlingStyle : 'Not Specified',
      verificationStatus: 'Unverified',
      accountStatus: 'Active'
    });

    const verificationDoc = await AccountVerification.create({
      user: user._id,
      phoneVerified: false,
      verificationProvider: 'none',
      adminVerificationStatus: 'Unverified',
      verificationHistory: [
        {
          action: 'ACCOUNT_REGISTERED',
          previousStatus: 'None',
          newStatus: 'Unverified',
          performedBy: user._id,
          reason: 'Initial player registration'
        }
      ]
    });

    let otpDispatch = null;
    if (req.body.sendOtp === true || req.body.sendOtp === 'true') {
      try {
        const providerResult = await otpService.sendVerificationOtp(normalizedPhone);
        verificationDoc.verificationProvider = providerResult.provider || 'twilio_verify';
        verificationDoc.providerReference = providerResult.reference || '';
        verificationDoc.otpCodeHash = providerResult.otpCodeHash || undefined;
        verificationDoc.otpLastSentAt = new Date();
        verificationDoc.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
        verificationDoc.otpAttempts = 0;
        verificationDoc.otpLockedUntil = null;
        await verificationDoc.save();

        otpDispatch = {
          sent: true,
          provider: verificationDoc.verificationProvider,
          phoneMasked: maskPhone(normalizedPhone),
          cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
          expiresInSeconds: 600,
          fallbackReason: providerResult.fallbackReason || '',
          message:
            providerResult.provider === 'dev_sandbox'
              ? providerResult.fallbackReason
                ? `Carrier SMS unavailable (${providerResult.fallbackReason}). Backup verification code generated below.`
                : 'Verification code generated in Sandbox Mode below. Enter it to verify your mobile number.'
              : 'Verification OTP dispatched via SMS.'
        };
        if (env.allowDevOtp && providerResult.provider === 'dev_sandbox' && providerResult.devOtpCode) {
          otpDispatch.devOtp = providerResult.devOtpCode;
        }
      } catch (otpErr) {
        otpDispatch = {
          sent: false,
          error: otpErr.message || 'Could not dispatch OTP automatically.',
          message: otpErr.message || 'Could not dispatch OTP automatically. Click Resend OTP below.'
        };
      }
    }

    const token = signAuthToken(user);
    const csrfToken = setAuthCookies(res, token);

    return res.status(201).json({
      success: true,
      message: 'Registration successful. Please verify your mobile number via SMS OTP.',
      token,
      csrfToken,
      user: formatSafeUser(user),
      player,
      otpDispatch
    });
  } catch (err) {
    return next(err);
  }
};

exports.sendOtp = async (req, res, next) => {
  try {
    const rawPhone =
      req.body.phone && String(req.body.phone).trim() ? req.body.phone : req.user?.phone;
    const normalizedPhone = normalizePhone(rawPhone, req.body.countryCode);
    const user = await User.findOne({ phone: normalizedPhone });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No registered account found for this mobile number.'
      });
    }

    if (user.accountStatus !== 'Active') {
      return res.status(403).json({
        success: false,
        message: `Account is currently ${user.accountStatus}.`
      });
    }

    if (user.phoneVerified) {
      return res.status(400).json({
        success: false,
        message: 'This mobile number is already verified.'
      });
    }

    let verification = await AccountVerification.findOne({ user: user._id }).select('+otpCodeHash');
    if (!verification) {
      verification = await AccountVerification.create({ user: user._id });
    }

    if (verification.otpLockedUntil && verification.otpLockedUntil > new Date()) {
      return res.status(429).json({
        success: false,
        message: 'Too many failed OTP attempts. Please wait before requesting a new OTP.'
      });
    }

    if (
      verification.otpLastSentAt &&
      Date.now() - verification.otpLastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS
    ) {
      const waitSeconds = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS - (Date.now() - verification.otpLastSentAt.getTime())) / 1000
      );
      return res.status(429).json({
        success: false,
        message: `Please wait ${waitSeconds}s before requesting another OTP.`
      });
    }

    const providerResult = await otpService.sendVerificationOtp(normalizedPhone);

    verification.verificationProvider = providerResult.provider || 'twilio_verify';
    verification.providerReference = providerResult.reference || '';
    verification.otpCodeHash = providerResult.otpCodeHash || undefined;
    verification.otpLastSentAt = new Date();
    verification.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    verification.otpAttempts = 0;
    verification.otpLockedUntil = null;
    await verification.save();

    const responsePayload = {
      success: true,
      message:
        providerResult.provider === 'dev_sandbox'
          ? 'Verification OTP generated! Enter the verification code shown below.'
          : 'Verification OTP has been dispatched via SMS.',
      provider: verification.verificationProvider,
      phoneMasked: maskPhone(normalizedPhone),
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      expiresInSeconds: 600
    };
    if (env.allowDevOtp && providerResult.provider === 'dev_sandbox' && providerResult.devOtpCode) {
      responsePayload.devOtp = providerResult.devOtpCode;
    }

    return res.json(responsePayload);
  } catch (err) {
    return next(err);
  }
};

exports.resendOtp = exports.sendOtp;

exports.verifyOtp = async (req, res, next) => {
  try {
    const rawPhone =
      req.body.phone && String(req.body.phone).trim() ? req.body.phone : req.user?.phone;
    const normalizedPhone = normalizePhone(rawPhone, req.body.countryCode);
    const code = String(req.body.otp || '').trim();
    if (!code || code.length < 4 || code.length > 10) {
      return res.status(400).json({ success: false, message: 'Valid OTP code is required.' });
    }

    const user = await User.findOne({ phone: normalizedPhone });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Account not found for this mobile number.'
      });
    }

    if (user.phoneVerified) {
      return res.status(400).json({
        success: false,
        message: 'Mobile number is already verified. OTP codes cannot be reused.'
      });
    }

    const duplicateVerified = await User.findOne({
      _id: { $ne: user._id },
      phone: normalizedPhone,
      phoneVerified: true
    });
    if (duplicateVerified) {
      return res.status(409).json({
        success: false,
        message: 'Another verified account already uses this mobile number.'
      });
    }

    const verification = await AccountVerification.findOne({ user: user._id }).select('+otpCodeHash');
    if (!verification || !verification.otpLastSentAt) {
      return res.status(400).json({
        success: false,
        message: 'Please request an OTP first before verifying.'
      });
    }

    if (verification.otpLockedUntil && verification.otpLockedUntil > new Date()) {
      return res.status(429).json({
        success: false,
        message: 'OTP verification temporarily locked due to too many failed attempts.'
      });
    }

    if (verification.otpExpiresAt && verification.otpExpiresAt < new Date()) {
      return res.status(400).json({
        success: false,
        message: 'OTP has expired. Please request a new OTP.'
      });
    }

    const check = await otpService.verifyVerificationOtp(normalizedPhone, code, verification);
    if (!check.valid) {
      verification.otpAttempts += 1;
      if (verification.otpAttempts >= OTP_MAX_ATTEMPTS) {
        verification.otpLockedUntil = new Date(Date.now() + OTP_LOCKOUT_MS);
      }
      await verification.save();
      return res.status(400).json({
        success: false,
        message:
          verification.otpAttempts >= OTP_MAX_ATTEMPTS
            ? 'Maximum OTP attempts exceeded. Verification locked for 15 minutes.'
            : 'Invalid or expired OTP code.'
      });
    }

    const verifiedAt = new Date();
    const prevStatus = user.verificationStatus;
    user.phoneVerified = true;
    user.phoneVerifiedAt = verifiedAt;
    if (user.verificationStatus === 'Unverified') {
      user.verificationStatus = 'Phone Verified';
    }
    await user.save();

    await Player.updateOne(
      { user: user._id },
      { $set: { verificationStatus: user.verificationStatus } }
    );

    verification.phoneVerified = true;
    verification.phoneVerifiedAt = verifiedAt;
    verification.providerReference = check.reference || verification.providerReference;
    verification.otpCodeHash = undefined;
    verification.otpAttempts = 0;
    verification.otpLockedUntil = null;
    verification.otpExpiresAt = null;
    verification.otpLastSentAt = null;
    if (verification.adminVerificationStatus === 'Unverified') {
      verification.adminVerificationStatus = 'Phone Verified';
    }
    verification.verificationHistory.push({
      action: 'PHONE_VERIFIED',
      previousStatus: prevStatus,
      newStatus: user.verificationStatus,
      performedBy: user._id,
      reason: `Verified via ${verification.verificationProvider}`
    });
    await verification.save();

    await createNotification({
      recipient: user._id,
      type: 'PHONE_VERIFICATION_COMPLETED',
      title: 'Mobile Number Verified',
      message: 'Your mobile number is verified. You can now accept match invitations and join official squads.',
      entityType: 'AccountVerification',
      entityId: verification._id,
      actionUrl: '/player/verification'
    });

    const token = signAuthToken(user);
    const csrfToken = setAuthCookies(res, token);
    const player = await Player.findOne({ user: user._id });

    return res.json({
      success: true,
      message: 'Mobile number verified successfully.',
      token,
      csrfToken,
      user: formatSafeUser(user),
      player,
      verification
    });
  } catch (err) {
    return next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { phone, countryCode, password } = req.body;
    const normalizedPhone = normalizePhone(phone, countryCode);

    const user = await User.findOne({ phone: normalizedPhone }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid mobile number or password.'
      });
    }

    const isMatch = await bcrypt.compare(String(password || ''), user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid mobile number or password.'
      });
    }

    if (user.accountStatus !== 'Active') {
      return res.status(403).json({
        success: false,
        message: `Your account is currently ${user.accountStatus}${user.statusReason ? `: ${user.statusReason}` : '.'}`
      });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAuthToken(user);
    const csrfToken = setAuthCookies(res, token);
    const player = await Player.findOne({ user: user._id });

    return res.json({
      success: true,
      message: 'Logged in successfully.',
      token,
      csrfToken,
      user: formatSafeUser(user),
      player
    });
  } catch (err) {
    return next(err);
  }
};

exports.logout = async (req, res) => {
  clearAuthCookies(res);
  return res.json({ success: true, message: 'Logged out successfully.' });
};

exports.getMe = async (req, res, next) => {
  try {
    const [player, verification, organizerRequest] = await Promise.all([
      Player.findOne({ user: req.user._id }).populate('teams', 'name shortName teamCode logo'),
      AccountVerification.findOne({ user: req.user._id }),
      RoleRequest.findOne({ user: req.user._id, requestedRole: 'ORGANIZER' }).sort({ createdAt: -1 })
    ]);

    return res.json({
      success: true,
      user: formatSafeUser(req.user),
      player,
      verification,
      organizerRequest
    });
  } catch (err) {
    return next(err);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!newPassword || String(newPassword).length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters long.'
      });
    }

    const user = await User.findById(req.user._id).select('+passwordHash');
    const isMatch = await bcrypt.compare(String(currentPassword || ''), user.passwordHash);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect.'
      });
    }

    const salt = await bcrypt.genSalt(env.nodeEnv === 'test' ? 6 : 12);
    user.passwordHash = await bcrypt.hash(String(newPassword), salt);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    clearAuthCookies(res);

    return res.json({
      success: true,
      requiresReauth: true,
      message: 'Password updated and all existing sessions invalidated. Please log in again.'
    });
  } catch (err) {
    return next(err);
  }
};

exports.forgotPasswordSendOtp = async (req, res, next) => {
  try {
    const normalizedPhone = normalizePhone(req.body.phone || '', req.body.countryCode);
    if (!normalizedPhone || normalizedPhone.length < 10) {
      return res.status(400).json({ success: false, message: 'Valid registered mobile number is required.' });
    }

    const user = await User.findOne({ phone: normalizedPhone });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'No registered account found for this mobile number.'
      });
    }
    if (user.accountStatus !== 'Active') {
      return res.status(403).json({
        success: false,
        message: `Account is currently ${user.accountStatus}.`
      });
    }

    let verification = await AccountVerification.findOne({ user: user._id }).select('+otpCodeHash');
    if (!verification) {
      verification = await AccountVerification.create({ user: user._id });
    }

    if (verification.otpLockedUntil && verification.otpLockedUntil > new Date()) {
      return res.status(429).json({
        success: false,
        message: 'Too many failed OTP attempts. Please wait before trying again.'
      });
    }

    if (
      verification.otpLastSentAt &&
      Date.now() - verification.otpLastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS
    ) {
      const waitSeconds = Math.ceil(
        (OTP_RESEND_COOLDOWN_MS - (Date.now() - verification.otpLastSentAt.getTime())) / 1000
      );
      return res.status(429).json({
        success: false,
        message: `Please wait ${waitSeconds}s before requesting another password reset OTP.`
      });
    }

    const providerResult = await otpService.sendVerificationOtp(normalizedPhone);
    verification.verificationProvider = providerResult.provider || 'twilio_verify';
    verification.providerReference = providerResult.reference || '';
    verification.otpCodeHash = providerResult.otpCodeHash || undefined;
    verification.otpLastSentAt = new Date();
    verification.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    verification.otpAttempts = 0;
    verification.otpLockedUntil = null;
    await verification.save();

    const payload = {
      success: true,
      message:
        providerResult.provider === 'dev_sandbox'
          ? 'Password reset OTP generated below.'
          : 'Password reset OTP sent via SMS.',
      provider: verification.verificationProvider,
      phoneMasked: maskPhone(normalizedPhone),
      cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      expiresInSeconds: 600
    };
    if (env.allowDevOtp && providerResult.provider === 'dev_sandbox' && providerResult.devOtpCode) {
      payload.devOtp = providerResult.devOtpCode;
    }

    return res.json(payload);
  } catch (err) {
    return next(err);
  }
};

exports.resetPasswordWithOtp = async (req, res, next) => {
  try {
    const normalizedPhone = normalizePhone(req.body.phone || '', req.body.countryCode);
    const code = String(req.body.otp || '').trim();
    const newPassword = String(req.body.newPassword || '');

    if (!normalizedPhone || normalizedPhone.length < 10) {
      return res.status(400).json({ success: false, message: 'Valid mobile number is required.' });
    }
    if (!code || code.length < 4 || code.length > 10) {
      return res.status(400).json({ success: false, message: 'Valid OTP code is required.' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'New password must be at least 8 characters long.' });
    }

    const user = await User.findOne({ phone: normalizedPhone }).select('+passwordHash');
    if (!user) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }

    const verification = await AccountVerification.findOne({ user: user._id }).select('+otpCodeHash');
    if (!verification || !verification.otpLastSentAt) {
      return res.status(400).json({ success: false, message: 'Request a password reset OTP first.' });
    }
    if (verification.otpLockedUntil && verification.otpLockedUntil > new Date()) {
      return res.status(429).json({ success: false, message: 'OTP verification locked due to repeated failures.' });
    }
    if (verification.otpExpiresAt && verification.otpExpiresAt < new Date()) {
      return res.status(400).json({ success: false, message: 'OTP expired. Request a new code.' });
    }

    const check = await otpService.verifyVerificationOtp(normalizedPhone, code, verification);
    if (!check.valid) {
      verification.otpAttempts += 1;
      if (verification.otpAttempts >= OTP_MAX_ATTEMPTS) {
        verification.otpLockedUntil = new Date(Date.now() + OTP_LOCKOUT_MS);
      }
      await verification.save();
      return res.status(400).json({ success: false, message: 'Invalid or expired OTP code.' });
    }

    const salt = await bcrypt.genSalt(env.nodeEnv === 'test' ? 6 : 12);
    user.passwordHash = await bcrypt.hash(newPassword, salt);
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    if (!user.phoneVerified) {
      user.phoneVerified = true;
      user.phoneVerifiedAt = new Date();
      if (user.verificationStatus === 'Unverified') {
        user.verificationStatus = 'Phone Verified';
      }
      await Player.updateOne({ user: user._id }, { $set: { verificationStatus: user.verificationStatus } });
    }
    await user.save();

    verification.otpCodeHash = undefined;
    verification.otpAttempts = 0;
    verification.otpLockedUntil = null;
    verification.otpExpiresAt = null;
    verification.otpLastSentAt = null;
    verification.otpLastSentAt = null;
    if (!verification.phoneVerified) {
      verification.phoneVerified = true;
      verification.phoneVerifiedAt = new Date();
    }
    verification.verificationHistory.push({
      action: 'PASSWORD_RESET_BY_OTP',
      previousStatus: user.verificationStatus,
      newStatus: user.verificationStatus,
      performedBy: user._id,
      reason: 'Password reset via mobile OTP'
    });
    await verification.save();

    clearAuthCookies(res);

    return res.json({
      success: true,
      message: 'Password reset successfully. Please log in with your new password.'
    });
  } catch (err) {
    return next(err);
  }
};

exports.submitOrganizerRequest = async (req, res, next) => {
  try {
    if (req.user.roles.includes('ORGANIZER') || req.user.roles.includes('SUPER_ADMIN')) {
      return res.status(400).json({
        success: false,
        message: 'You already have organizer access.'
      });
    }

    const pending = await RoleRequest.findOne({
      user: req.user._id,
      requestedRole: 'ORGANIZER',
      status: 'Pending'
    });
    if (pending) {
      return res.status(409).json({
        success: false,
        message: 'Your organizer access request is already pending Super Admin review.',
        request: pending
      });
    }

    const reason = String(req.body.reason || '').trim();
    if (!reason || reason.length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a brief reason (at least 10 characters) for requesting Organizer privileges.'
      });
    }

    const request = await RoleRequest.create({
      user: req.user._id,
      requestedRole: 'ORGANIZER',
      reason,
      experience: String(req.body.experience || '').trim(),
      city: String(req.body.city || '').trim()
    });

    await notifySuperAdmins({
      type: 'SYSTEM_ANNOUNCEMENT',
      title: 'New Organizer Role Request',
      message: `${req.user.fullName} requested Organizer privileges (${reason.slice(0, 80)}).`,
      entityType: 'User',
      entityId: req.user._id,
      actionUrl: '/admin/players'
    });

    return res.status(201).json({
      success: true,
      message: 'Organizer request submitted for Super Admin review.',
      request
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMyOrganizerRequest = async (req, res, next) => {
  try {
    const requests = await RoleRequest.find({
      user: req.user._id,
      requestedRole: 'ORGANIZER'
    })
      .sort({ createdAt: -1 })
      .limit(10);

    return res.json({
      success: true,
      requests,
      latest: requests[0] || null
    });
  } catch (err) {
    return next(err);
  }
};

exports.formatSafeUser = formatSafeUser;
