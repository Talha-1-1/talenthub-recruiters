const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const {
  getChatRooms,
  getRoomMessages,
  sendRoomMessage,
} = require('../controllers/chatController');

// All chat routes require a valid JWT
router.use(protect);

router.get('/', getChatRooms);
router.get('/:roomId', getRoomMessages);
router.post('/:roomId', sendRoomMessage);

module.exports = router;
