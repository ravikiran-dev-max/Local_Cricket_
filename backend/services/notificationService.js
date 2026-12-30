const Notification = require('../models/Notification');
const User = require('../models/User');

let ioInstance = null;

function setSocketIO(io) {
  ioInstance = io;
}

function getSocketIO() {
  return ioInstance;
}

async function createNotification({
  recipient,
  type,
  title,
  message,
  entityType = '',
  entityId = null,
  actionUrl = '',
  metadata = {},
  session = null
}) {
  if (!recipient) return null;

  const payload = {
    recipient,
    type,
    title,
    message,
    entityType,
    entityId,
    actionUrl,
    metadata
  };

  let created;
  if (session) {
    [created] = await Notification.create([payload], { session });
  } else {
    created = await Notification.create(payload);
  }

  if (ioInstance) {
    ioInstance.to(`user:${String(recipient)}`).emit('notification:new', {
      _id: created._id,
      type: created.type,
      title: created.title,
      message: created.message,
      entityType: created.entityType,
      entityId: created.entityId,
      actionUrl: created.actionUrl,
      isRead: created.isRead,
      createdAt: created.createdAt
    });
  }

  return created;
}

async function notifySuperAdmins({
  type,
  title,
  message,
  entityType = '',
  entityId = null,
  actionUrl = '',
  metadata = {}
}) {
  const admins = await User.find({ roles: 'SUPER_ADMIN', accountStatus: 'Active' }).select('_id');
  await Promise.all(
    admins.map((admin) =>
      createNotification({
        recipient: admin._id,
        type,
        title,
        message,
        entityType,
        entityId,
        actionUrl,
        metadata
      })
    )
  );
}

module.exports = {
  setSocketIO,
  getSocketIO,
  createNotification,
  notifySuperAdmins
};
