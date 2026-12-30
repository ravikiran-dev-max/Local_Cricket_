const mongoose = require('mongoose');

const ROLES = [
  'SUPER_ADMIN',
  'PLAYER',
  'CAPTAIN',
  'VC_CAPTAIN',
  'UMPIRE',
  'TEAM_OWNER',
  'ORGANIZER',
  'SPECTATOR'
];
const VERIFICATION_STATUSES = [
  'Unverified',
  'Phone Verified',
  'Pending Admin Verification',
  'Verified',
  'Rejected',
  'Suspended'
];
const ACCOUNT_STATUSES = ['Active', 'Blocked', 'Suspended'];

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      maxlength: 120
    },
    phone: {
      type: String,
      required: [true, 'Mobile number is required'],
      trim: true,
      unique: true
    },
    email: {
      type: String,
      trim: true,
      lowercase: true
    },
    passwordHash: {
      type: String,
      required: true,
      select: false
    },
    roles: {
      type: [String],
      enum: ROLES,
      default: ['PLAYER'],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'User must have at least one role'
      }
    },
    phoneVerified: {
      type: Boolean,
      default: false
    },
    phoneVerifiedAt: {
      type: Date
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'Unverified'
    },
    accountStatus: {
      type: String,
      enum: ACCOUNT_STATUSES,
      default: 'Active'
    },
    statusReason: {
      type: String,
      trim: true
    },
    statusHistory: [
      {
        previousStatus: String,
        newStatus: String,
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reason: String,
        timestamp: { type: Date, default: Date.now }
      }
    ],
    tokenVersion: {
      type: Number,
      default: 0
    },
    isBootstrappedAdmin: {
      type: Boolean,
      default: false
    },
    lastLoginAt: {
      type: Date
    }
  },
  {
    timestamps: true
  }
);

userSchema.index(
  { phone: 1, phoneVerified: 1 },
  { unique: true, partialFilterExpression: { phoneVerified: true } }
);
userSchema.index({ roles: 1, accountStatus: 1, verificationStatus: 1 });

userSchema.methods.hasRole = function hasRole(role) {
  return Array.isArray(this.roles) && this.roles.includes(role);
};

userSchema.methods.hasAnyRole = function hasAnyRole(allowedRoles = []) {
  return Array.isArray(this.roles) && allowedRoles.some((r) => this.roles.includes(r));
};

const User = mongoose.models.User || mongoose.model('User', userSchema);
User.ROLES = ROLES;
User.VERIFICATION_STATUSES = VERIFICATION_STATUSES;
User.ACCOUNT_STATUSES = ACCOUNT_STATUSES;

module.exports = User;
