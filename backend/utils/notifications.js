const Notification = require('../models/Notification');
const { emitUserNotification } = require('../socket/socket');

/**
 * Create a persistent notification in MongoDB and push it in real time via Socket.io.
 */
async function createAndEmitNotification({ userId, message, type, projectId = null, taskId = null }) {
  if (!userId || !message) return null;
  const notification = await Notification.create({
    user: userId,
    message,
    type: type || 'task_assigned',
    project: projectId,
    task: taskId,
  });
  emitUserNotification(userId, notification);
  return notification;
}

module.exports = { createAndEmitNotification };
