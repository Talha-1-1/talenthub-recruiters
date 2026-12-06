const Message = require('../models/Message');
const User = require('../models/User');

// Default recruitment support channels available to all authenticated users
const DEFAULT_CHANNELS = [
  {
    roomId: 'general-support',
    name: 'General Support Lounge',
    description: 'Live candidate & recruiter Q&A channel',
    type: 'channel',
  },
  {
    roomId: 'interview-prep',
    name: 'Interview & Scheduling',
    description: 'Coordinate interview slots and prep details',
    type: 'channel',
  },
  {
    roomId: 'onboarding-desk',
    name: 'Offer & Onboarding Desk',
    description: 'Contracts, documentation, and start dates',
    type: 'channel',
  },
];

const buildDirectRoomId = (userIdA, userIdB) => {
  return `dm_${[userIdA.toString(), userIdB.toString()].sort().join('_')}`;
};

// @desc    Get list of chat rooms (channels + direct conversations) for logged-in user
// @route   GET /api/chats
// @access  Private
const getChatRooms = async (req, res) => {
  try {
    const currentUserId = req.user._id.toString();

    // Fetch other registered users to build 1-on-1 direct message rooms
    const otherUsers = await User.find({ _id: { $ne: req.user._id } })
      .select('name email role title')
      .sort({ role: 1, name: 1 });

    const directRooms = otherUsers.map((other) => ({
      roomId: buildDirectRoomId(currentUserId, other._id),
      name: other.name,
      description: other.title || (other.role === 'agent' ? 'Recruitment Agent' : 'Candidate'),
      type: 'direct',
      participant: {
        _id: other._id,
        name: other.name,
        email: other.email,
        role: other.role,
        title: other.title,
      },
    }));

    const allRooms = [...DEFAULT_CHANNELS, ...directRooms];
    const roomIds = allRooms.map((r) => r.roomId);

    // Fetch latest message per room in a single aggregation query
    const latestMessages = await Message.aggregate([
      { $match: { roomId: { $in: roomIds } } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$roomId',
          lastMessage: { $first: '$content' },
          lastMessageAt: { $first: '$createdAt' },
        },
      },
    ]);

    const latestByRoom = new Map(
      latestMessages.map((item) => [item._id, item])
    );

    const rooms = allRooms.map((room) => {
      const latest = latestByRoom.get(room.roomId);
      return {
        ...room,
        lastMessage: latest ? latest.lastMessage : null,
        lastMessageAt: latest ? latest.lastMessageAt : null,
      };
    });

    return res.status(200).json({
      success: true,
      count: rooms.length,
      rooms,
    });
  } catch (error) {
    console.error('[Chat Error - getChatRooms]:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve chat rooms',
      error: error.message,
    });
  }
};

// @desc    Get persisted message history for a specific room
// @route   GET /api/chats/:roomId
// @access  Private
const getRoomMessages = async (req, res) => {
  try {
    const { roomId } = req.params;

    if (!roomId || !roomId.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Room ID is required',
      });
    }

    const messages = await Message.find({ roomId: roomId.trim() })
      .populate('sender', 'name email role title')
      .sort({ createdAt: 1 });

    return res.status(200).json({
      success: true,
      roomId: roomId.trim(),
      count: messages.length,
      messages,
    });
  } catch (error) {
    console.error('[Chat Error - getRoomMessages]:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve chat messages',
      error: error.message,
    });
  }
};

// @desc    Send & persist a message to a room via REST (fallback/testing)
// @route   POST /api/chats/:roomId
// @access  Private
const sendRoomMessage = async (req, res) => {
  try {
    const { roomId } = req.params;
    const { content } = req.body;

    if (!roomId || !roomId.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Room ID is required',
      });
    }

    if (!content || !content.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Message content cannot be empty',
      });
    }

    const message = await Message.create({
      roomId: roomId.trim(),
      sender: req.user._id,
      content: content.trim(),
    });

    const populated = await message.populate('sender', 'name email role title');

    return res.status(201).json({
      success: true,
      message: populated,
    });
  } catch (error) {
    console.error('[Chat Error - sendRoomMessage]:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to send message',
      error: error.message,
    });
  }
};

module.exports = {
  getChatRooms,
  getRoomMessages,
  sendRoomMessage,
};
