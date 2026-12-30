const mongoose = require('mongoose');

const COMPLAINT_CATEGORIES = [
  'Match Scoring Issue',
  'Incorrect Player Statistics',
  'Team-Related Problem',
  'Tournament-Related Problem',
  'Auction-Related Problem',
  'Player Misconduct',
  'Account or Registration Problem',
  'Payment or Virtual Coin Issue',
  'Technical Problem',
  'Other'
];

const COMPLAINT_STATUSES = [
  'Pending',
  'Under Review',
  'Waiting for Information',
  'Resolved',
  'Rejected'
];

const attachmentSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    url: { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const complaintSchema = new mongoose.Schema(
  {
    complaintId: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    title: {
      type: String,
      required: [true, 'Complaint title is required'],
      trim: true,
      maxlength: 200
    },
    category: {
      type: String,
      enum: COMPLAINT_CATEGORIES,
      required: [true, 'Complaint category is required']
    },
    description: {
      type: String,
      required: [true, 'Detailed description is required'],
      trim: true,
      maxlength: 4000
    },
    relatedMatch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Match',
      default: null
    },
    relatedTournament: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tournament',
      default: null
    },
    relatedTeam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      default: null
    },
    attachments: [attachmentSchema],
    status: {
      type: String,
      enum: COMPLAINT_STATUSES,
      default: 'Pending'
    },
    // Strictly internal admin notes; never returned in player-facing API payloads
    adminNotes: [
      {
        author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        note: { type: String, required: true, trim: true, maxlength: 2000 },
        createdAt: { type: Date, default: Date.now }
      }
    ],
    // Player-facing communication messages
    messages: [
      {
        sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        senderRole: { type: String, enum: ['PLAYER', 'SUPER_ADMIN'], required: true },
        message: { type: String, required: true, trim: true, maxlength: 3000 },
        attachments: [attachmentSchema],
        createdAt: { type: Date, default: Date.now }
      }
    ],
    statusHistory: [
      {
        previousStatus: String,
        newStatus: { type: String, required: true },
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        reason: { type: String, trim: true },
        timestamp: { type: Date, default: Date.now }
      }
    ],
    assignedAdmin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    resolution: {
      type: String,
      trim: true,
      maxlength: 2000
    },
    resolvedAt: {
      type: Date
    }
  },
  { timestamps: true }
);

complaintSchema.index({ submittedBy: 1, createdAt: -1 });
complaintSchema.index({ status: 1, category: 1, createdAt: -1 });
complaintSchema.index({ title: 'text', complaintId: 'text', description: 'text' });

const Complaint = mongoose.models.Complaint || mongoose.model('Complaint', complaintSchema);
Complaint.CATEGORIES = COMPLAINT_CATEGORIES;
Complaint.STATUSES = COMPLAINT_STATUSES;

module.exports = Complaint;
