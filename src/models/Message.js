const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: [true, 'Room ID is required'],
      trim: true,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender is required'],
    },
    content: {
      type: String,
      required: [true, 'Message content cannot be empty'],
      trim: true,
      maxlength: [2000, 'Message cannot exceed 2000 characters'],
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for fast chronological message history queries per room
messageSchema.index({ roomId: 1, createdAt: 1 });

messageSchema.methods.toJSON = function () {
  const msg = this.toObject();
  delete msg.__v;
  return msg;
};

const Message = mongoose.model('Message', messageSchema);

module.exports = Message;
