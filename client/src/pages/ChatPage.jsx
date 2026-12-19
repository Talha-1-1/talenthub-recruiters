import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import ChatList from '../components/ChatList';
import ChatWindow from '../components/ChatWindow';
import { clearAuth } from '../utils/api';

const ChatPage = ({ user, onLogout }) => {
  const navigate = useNavigate();
  const [activeRoom, setActiveRoom] = useState(null);
  const [latestRoomActivity, setLatestRoomActivity] = useState(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);

  const handleSelectRoom = useCallback((room, isAutoSelect = false) => {
    setActiveRoom(room);
    if (!isAutoSelect) {
      setMobileShowChat(true);
    }
  }, []);

  const handleBackToRooms = useCallback(() => {
    setMobileShowChat(false);
  }, []);

  const handleRoomActivity = useCallback((message) => {
    setLatestRoomActivity({
      roomId: message.roomId,
      content: message.content,
      createdAt: message.createdAt,
    });
  }, []);

  const handleLogout = () => {
    clearAuth();
    onLogout();
    navigate('/login', { replace: true });
  };

  return (
    <div
      className={`chat-layout ${mobileShowChat ? 'mobile-show-chat' : 'mobile-show-list'}`}
    >
      <ChatList
        currentUser={user}
        activeRoom={activeRoom}
        onSelectRoom={handleSelectRoom}
        onLogout={handleLogout}
        latestRoomActivity={latestRoomActivity}
      />
      <ChatWindow
        activeRoom={activeRoom}
        currentUser={user}
        onRoomActivity={handleRoomActivity}
        onBackToRooms={handleBackToRooms}
      />
    </div>
  );
};

export default ChatPage;
