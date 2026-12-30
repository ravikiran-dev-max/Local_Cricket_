const mongoose = require('mongoose');

const platformSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true
    },
    platformName: {
      type: String,
      default: 'LOCAL CRICKET'
    },
    requireVerifiedPhoneForInvitations: {
      type: Boolean,
      default: true
    },
    requireAdminVerificationForTournaments: {
      type: Boolean,
      default: false
    },
    defaultPlayingXISize: {
      type: Number,
      default: 11,
      min: 2,
      max: 11
    },
    invitationExpiryHours: {
      type: Number,
      default: 48,
      min: 1,
      max: 336
    },
    allowPlayerSelfRegistration: {
      type: Boolean,
      default: true
    },
    maintenanceBanner: {
      type: String,
      default: ''
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  { timestamps: true }
);

const PlatformSetting =
  mongoose.models.PlatformSetting || mongoose.model('PlatformSetting', platformSettingSchema);

module.exports = PlatformSetting;
