const { Server } = require('socket.io');
const { verifySocketToken } = require('../middleware/auth');
const Project = require('../models/Project');

let ioInstance = null;

/**
 * Initialize Socket.io on the HTTP server with JWT authentication and room helpers.
 */
function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization ||
        socket.handshake.query?.token;

      const user = await verifySocketToken(token);
      if (!user) {
        return next(new Error('Authentication failed'));
      }
      socket.user = user;
      return next();
    } catch (err) {
      return next(new Error('Invalid authentication token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const userId = String(socket.user._id);
    socket.join(`user:${userId}`);

    socket.on('project:join', async (projectId) => {
      try {
        if (!projectId) return;
        const project = await Project.findById(projectId).select('owner members');
        if (!project) return;

        const isMember =
          String(project.owner) === userId ||
          project.members.some((m) => String(m) === userId);

        if (isMember) {
          socket.join(`project:${projectId}`);
          socket.emit('project:joined', { projectId });
        }
      } catch (err) {
        // Ignore invalid room join attempts
      }
    });

    socket.on('project:leave', (projectId) => {
      if (projectId) {
        socket.leave(`project:${projectId}`);
      }
    });
  });

  return ioInstance;
}

function emitProjectEvent(projectId, eventName, payload) {
  if (!ioInstance || !projectId) return;
  ioInstance.to(`project:${String(projectId)}`).emit(eventName, payload);
}

function emitUserNotification(userId, notification) {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${String(userId)}`).emit('notification:new', notification);
}

module.exports = {
  initSocket,
  emitProjectEvent,
  emitUserNotification,
};
