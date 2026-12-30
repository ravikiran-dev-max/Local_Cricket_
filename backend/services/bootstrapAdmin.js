const env = require('../config/env');
const User = require('../models/User');
const Player = require('../models/Player');
const AccountVerification = require('../models/AccountVerification');
const { normalizePhone, maskPhone } = require('../utils/phone');
const { generateCode } = require('../utils/sequence');

const BCRYPT_HASH_PATTERN = /^\$2[aby]\$\d{2}\$.{53}$/;

async function bootstrapSuperAdmin() {
  const normalizedAdminPhone = normalizePhone(env.adminPhone, env.adminDefaultCountryCode);

  const existingAdmin = await User.findOne({
    $or: [{ phone: normalizedAdminPhone, roles: 'SUPER_ADMIN' }, { isBootstrappedAdmin: true }]
  });

  // Never recreate, reset, or overwrite an existing administrator account
  if (existingAdmin) {
    return { status: 'ALREADY_EXISTS', adminId: existingAdmin._id };
  }

  if (!env.adminPasswordHash) {
    if (env.nodeEnv !== 'test') {
      console.warn(
        '[BOOTSTRAP] ADMIN_PASSWORD_HASH is not set; skipping super-admin bootstrap. Run `npm run hash-password --prefix backend -- "<password>"` and set ADMIN_PASSWORD_HASH in backend/.env.'
      );
    }
    return { status: 'SKIPPED_NO_HASH' };
  }

  if (!BCRYPT_HASH_PATTERN.test(env.adminPasswordHash)) {
    throw new Error('ADMIN_PASSWORD_HASH must be a valid bcryptjs password hash.');
  }

  const existingUserSamePhone = await User.findOne({ phone: normalizedAdminPhone });
  if (existingUserSamePhone) {
    return { status: 'PHONE_ALREADY_REGISTERED' };
  }

  const adminUser = await User.create({
    fullName: 'Super Administrator',
    phone: normalizedAdminPhone,
    passwordHash: env.adminPasswordHash,
    roles: ['SUPER_ADMIN', 'PLAYER', 'ORGANIZER'],
    phoneVerified: true,
    phoneVerifiedAt: new Date(),
    verificationStatus: 'Verified',
    accountStatus: 'Active',
    isBootstrappedAdmin: true
  });

  const playerCode = await generateCode('player', 'LC-PLY-');
  await Player.create({
    playerCode,
    user: adminUser._id,
    fullName: adminUser.fullName,
    phoneMasked: maskPhone(normalizedAdminPhone),
    playingRole: 'All-Rounder',
    verificationStatus: 'Verified',
    accountStatus: 'Active'
  });

  await AccountVerification.create({
    user: adminUser._id,
    phoneVerified: true,
    phoneVerifiedAt: new Date(),
    verificationProvider: 'none',
    adminVerificationStatus: 'Verified',
    verificationHistory: [
      {
        action: 'ADMIN_BOOTSTRAP_VERIFIED',
        previousStatus: 'Unverified',
        newStatus: 'Verified',
        performedBy: adminUser._id,
        reason: 'One-time initial super-admin bootstrap'
      }
    ]
  });

  return { status: 'CREATED', adminId: adminUser._id };
}

module.exports = {
  bootstrapSuperAdmin,
  BCRYPT_HASH_PATTERN
};
