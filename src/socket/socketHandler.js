const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Message = require('../models/Message');

/**
 * Extract JWT from Socket.io handshake (auth.token, Authorization header, or query.token)
 */
const extractSocketToken = (handshake) => {
  if (handshake.auth && handshake.auth.token) {
    const raw = handshake.auth.token;
    return raw.startsWith('Bearer ') ? raw.split(' ')[1] : raw;
  }

  const authHeader = handshake.headers && handshake.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.split(' ')[1];
  }

  if (handshake.query && handshake.query.token) {
    return handshake.query.token;
  }

  return null;
};

/**
 * Initialize Socket.io middleware & event handlers
 */
const initSocket = (io) => {
  // JWT authentication middleware for every incoming socket connection
  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket.handshake);

      if (!token) {
        return next(new Error('Authentication error: No JWT token provided'));
      }

      const decoded = jwt.verify(
        token,
        process.env.JWT_SECRET || 'talenthub_default_secret_key_change_me'
      );

      const user = await User.findById(decoded.id).select('-password');
      if (!user) {
        return next(new Error('Authentication error: User account not found'));
      }

      socket.user = user;
      return next();
    } catch (error) {
      return next(new Error(`Authentication error: ${error.message}`));
    }
  });

  io.on('connection', (socket) => {
    console.log(
      `[Socket.io] Connected: ${socket.user.name} (${socket.user.role}) [${socket.id}]`
    );

    // Join a conversation room
    socket.on('join_room', (roomId) => {
      if (!roomId || typeof roomId !== 'string') return;
      const cleanRoom = roomId.trim();
      socket.join(cleanRoom);
      socket.emit('joined_room', { roomId: cleanRoom });
    });

    // Leave a conversation room
    socket.on('leave_room', (roomId) => {
      if (!roomId || typeof roomId !== 'string') return;
      socket.leave(roomId.trim());
    });

    // Receive new chat message, persist in MongoDB, and broadcast to room participants
    socket.on('send_message', async (payload, callback) => {
      try {
        const roomId = payload && payload.roomId ? String(payload.roomId).trim() : '';
        const content = payload && payload.content ? String(payload.content).trim() : '';

        if (!roomId || !content) {
          if (typeof callback === 'function') {
            callback({ success: false, message: 'roomId and content are required' });
          }
          return;
        }

        const savedMessage = await Message.create({
          roomId,
          sender: socket.user._id,
          content,
        });

        const populatedMessage = await savedMessage.populate(
          'sender',
          'name email role title'
        );

        // Broadcast instant update to all clients in the room (including sender)
        io.to(roomId).emit('receive_message', populatedMessage);

        // Notify clients to refresh room list preview
        io.emit('room_updated', {
          roomId,
          lastMessage: populatedMessage.content,
          lastMessageAt: populatedMessage.createdAt,
        });

        if (typeof callback === 'function') {
          callback({ success: true, message: populatedMessage });
        }
      } catch (error) {
        console.error('[Socket.io send_message Error]:', error.message);
        if (typeof callback === 'function') {
          callback({ success: false, message: 'Failed to send message' });
        }
      }
    });

    // Typing indicators
    socket.on('typing', ({ roomId }) => {
      if (!roomId) return;
      socket.to(String(roomId).trim()).emit('user_typing', {
        roomId: String(roomId).trim(),
        user: {
          _id: socket.user._id,
          name: socket.user.name,
          role: socket.user.role,
        },
      });
    });

    socket.on('stop_typing', ({ roomId }) => {
      if (!roomId) return;
      socket.to(String(roomId).trim()).emit('user_stop_typing', {
        roomId: String(roomId).trim(),
        userId: socket.user._id,
      });
    });

    socket.on('disconnect', (reason) => {
      console.log(
        `[Socket.io] Disconnected: ${socket.user.name} (${reason})`
      );
    });
  });
};

module.exports = initSocket;
