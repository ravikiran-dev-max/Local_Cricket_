const mongoose = require('mongoose');

const REQUEST_STATUSES = ['Pending', 'Approved', 'Rejected'];

const roleRequestSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    requestedRole: {
      type: String,
      enum: ['ORGANIZER'],
      default: 'ORGANIZER'
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: 'Requesting permission to organize tournaments, matches, and auctions.'
    },
    experience: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ''
    },
    city: {
      type: String,
      trim: true,
      maxlength: 120,
      default: ''
    },
    status: {
      type: String,
      enum: REQUEST_STATUSES,
      default: 'Pending'
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    reviewNote: {
      type: String,
      trim: true,
      default: ''
    }
  },
  { timestamps: true }
);

roleRequestSchema.index({ user: 1, status: 1, createdAt: -1 });
roleRequestSchema.index({ status: 1, createdAt: -1 });

const RoleRequest =
  mongoose.models.RoleRequest || mongoose.model('RoleRequest', roleRequestSchema);
RoleRequest.STATUSES = REQUEST_STATUSES;

module.exports = RoleRequest;
