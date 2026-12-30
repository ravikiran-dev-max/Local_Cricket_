const mongoose = require('mongoose');

const adminActivityLogSchema = new mongoose.Schema(
  {
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    action: {
      type: String,
      required: true,
      trim: true
    },
    entityType: {
      type: String,
      required: true,
      trim: true
    },
    entityId: {
      type: String,
      default: ''
    },
    previousValue: {
      type: mongoose.Schema.Types.Mixed
    },
    newValue: {
      type: mongoose.Schema.Types.Mixed
    },
    reason: {
      type: String,
      trim: true,
      default: ''
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed
    },
    result: {
      type: String,
      enum: ['SUCCESS', 'FAILURE'],
      default: 'SUCCESS'
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

function rejectMutation(next) {
  next(new Error('AdminActivityLog records are append-only and cannot be modified or deleted.'));
}

adminActivityLogSchema.pre('updateOne', rejectMutation);
adminActivityLogSchema.pre('updateMany', rejectMutation);
adminActivityLogSchema.pre('findOneAndUpdate', rejectMutation);
adminActivityLogSchema.pre('deleteOne', rejectMutation);
adminActivityLogSchema.pre('deleteMany', rejectMutation);
adminActivityLogSchema.pre('findOneAndDelete', rejectMutation);

adminActivityLogSchema.index({ admin: 1, createdAt: -1 });
adminActivityLogSchema.index({ action: 1, entityType: 1, createdAt: -1 });

const AdminActivityLog =
  mongoose.models.AdminActivityLog || mongoose.model('AdminActivityLog', adminActivityLogSchema);

module.exports = AdminActivityLog;
