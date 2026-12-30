const path = require('path');
const fs = require('fs');
const Complaint = require('../models/Complaint');
const Match = require('../models/Match');
const Tournament = require('../models/Tournament');
const Team = require('../models/Team');
const { generateCode } = require('../utils/sequence');
const { buildSearchRegex } = require('../utils/sanitize');
const { createNotification, notifySuperAdmins } = require('../services/notificationService');

function mapUploadedAttachments(files = []) {
  return files.map((file) => ({
    filename: file.filename,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    url: `/api/complaints/attachment/${file.filename}`
  }));
}

exports.createComplaint = async (req, res, next) => {
  try {
    const { title, category, description, relatedMatch, relatedTournament, relatedTeam } = req.body;

    if (!Complaint.CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, message: 'Invalid complaint category.' });
    }

    if (relatedMatch) {
      const m = await Match.findOne({ _id: relatedMatch, deletedAt: null }).select('_id');
      if (!m) {
        return res.status(404).json({ success: false, message: 'Referenced match not found.' });
      }
    }
    if (relatedTournament) {
      const tr = await Tournament.findById(relatedTournament).select('_id');
      if (!tr) {
        return res.status(404).json({ success: false, message: 'Referenced tournament not found.' });
      }
    }
    if (relatedTeam) {
      const tm = await Team.findOne({ _id: relatedTeam, deletedAt: null }).select('_id');
      if (!tm) {
        return res.status(404).json({ success: false, message: 'Referenced team not found.' });
      }
    }

    const year = new Date().getFullYear();
    const complaintId = await generateCode(`complaint_${year}`, `CMP-${year}-`);
    const attachments = mapUploadedAttachments(req.files || []);

    const complaint = await Complaint.create({
      complaintId,
      submittedBy: req.user._id,
      title: title.trim(),
      category,
      description: description.trim(),
      relatedMatch: relatedMatch || null,
      relatedTournament: relatedTournament || null,
      relatedTeam: relatedTeam || null,
      attachments,
      status: 'Pending',
      statusHistory: [
        {
          previousStatus: 'None',
          newStatus: 'Pending',
          updatedBy: req.user._id,
          reason: 'Complaint submitted'
        }
      ],
      messages: [
        {
          sender: req.user._id,
          senderRole: 'PLAYER',
          message: description.trim(),
          attachments
        }
      ]
    });

    await createNotification({
      recipient: req.user._id,
      type: 'COMPLAINT_SUBMITTED',
      title: `Complaint Submitted (${complaintId})`,
      message: `Your complaint "${complaint.title}" has been registered and is pending review.`,
      entityType: 'Complaint',
      entityId: complaint._id,
      actionUrl: `/player/complaints/${complaint._id}`
    });

    await notifySuperAdmins({
      type: 'COMPLAINT_SUBMITTED',
      title: `New Complaint ${complaintId}`,
      message: `${req.user.fullName} submitted a ${category} complaint: ${complaint.title}`,
      entityType: 'Complaint',
      entityId: complaint._id,
      actionUrl: `/admin/complaints`
    });

    const sanitized = complaint.toObject();
    delete sanitized.adminNotes;

    return res.status(201).json({
      success: true,
      message: `Complaint ${complaintId} submitted successfully.`,
      complaint: sanitized
    });
  } catch (err) {
    return next(err);
  }
};

exports.getMyComplaints = async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const filter = { submittedBy: req.user._id };

    if (req.query.status) filter.status = req.query.status;
    if (req.query.category) filter.category = req.query.category;
    if (req.query.search) {
      const rx = buildSearchRegex(req.query.search);
      if (rx) filter.$or = [{ complaintId: rx }, { title: rx }];
    }

    const [complaints, total] = await Promise.all([
      Complaint.find(filter)
        .select('-adminNotes')
        .populate('relatedMatch', 'title matchCode')
        .populate('relatedTournament', 'name tournamentCode')
        .populate('relatedTeam', 'name shortName')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Complaint.countDocuments(filter)
    ]);

    return res.json({
      success: true,
      complaints,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1 }
    });
  } catch (err) {
    return next(err);
  }
};

exports.getComplaintById = async (req, res, next) => {
  try {
    const complaint = await Complaint.findById(req.params.id)
      .select('-adminNotes')
      .populate('submittedBy', 'fullName')
      .populate('relatedMatch', 'title matchCode')
      .populate('relatedTournament', 'name tournamentCode')
      .populate('relatedTeam', 'name shortName')
      .populate('messages.sender', 'fullName')
      .populate('statusHistory.updatedBy', 'fullName')
      .lean();

    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found.' });
    }

    if (String(complaint.submittedBy?._id || complaint.submittedBy) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to access another user’s private complaint.'
      });
    }

    return res.json({ success: true, complaint });
  } catch (err) {
    return next(err);
  }
};

exports.replyToComplaint = async (req, res, next) => {
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Complaint not found.' });
    }

    if (!complaint.submittedBy.equals(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: 'You can only provide information on your own complaint.'
      });
    }

    if (['Resolved', 'Rejected'].includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: `Complaint is already ${complaint.status}.`
      });
    }

    const messageText = String(req.body.message || '').trim();
    const attachments = mapUploadedAttachments(req.files || []);
    if (!messageText && attachments.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Provide additional details or an attachment.'
      });
    }

    complaint.messages.push({
      sender: req.user._id,
      senderRole: 'PLAYER',
      message: messageText || 'Uploaded requested attachment',
      attachments
    });

    if (complaint.status === 'Waiting for Information') {
      complaint.statusHistory.push({
        previousStatus: 'Waiting for Information',
        newStatus: 'Under Review',
        updatedBy: req.user._id,
        reason: 'Player provided requested information'
      });
      complaint.status = 'Under Review';
    }

    await complaint.save();

    await notifySuperAdmins({
      type: 'COMPLAINT_STATUS_CHANGED',
      title: `Additional Info Received (${complaint.complaintId})`,
      message: `${req.user.fullName} responded on complaint ${complaint.complaintId}.`,
      entityType: 'Complaint',
      entityId: complaint._id,
      actionUrl: `/admin/complaints`
    });

    const sanitized = complaint.toObject();
    delete sanitized.adminNotes;

    return res.json({
      success: true,
      message: 'Additional information submitted.',
      complaint: sanitized
    });
  } catch (err) {
    return next(err);
  }
};

exports.serveComplaintAttachment = async (req, res, next) => {
  try {
    const filename = path.basename(req.params.filename);
    const complaint = await Complaint.findOne({
      $or: [{ 'attachments.filename': filename }, { 'messages.attachments.filename': filename }]
    }).select('submittedBy');

    if (!complaint) {
      return res.status(404).json({ success: false, message: 'Attachment not found.' });
    }

    const isOwner = complaint.submittedBy.equals(req.user._id);
    const isAdmin = req.user.hasRole('SUPER_ADMIN');
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Access denied to this attachment.' });
    }

    const fullPath = path.join(__dirname, '..', 'uploads', 'complaints', filename);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ success: false, message: 'Attachment file missing.' });
    }
    return res.sendFile(fullPath);
  } catch (err) {
    return next(err);
  }
};
