import { useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../utils/api';

const formatShortTime = (isoDate) => {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const ChatList = ({
  currentUser,
  activeRoom,
  onSelectRoom,
  onLogout,
  latestRoomActivity,
}) => {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchRooms = useCallback(async () => {
    try {
      setError('');
      const data = await apiRequest('/api/chats');
      const fetchedRooms = data.rooms || [];
      setRooms(fetchedRooms);

      // Auto-select the first room if none is selected yet
      if (!activeRoom && fetchedRooms.length > 0) {
        onSelectRoom(fetchedRooms[0], true);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeRoom, onSelectRoom]);

  useEffect(() => {
    fetchRooms();
  }, []);

  // Update room preview immediately when a new message arrives in ChatWindow
  useEffect(() => {
    if (!latestRoomActivity) return;
    setRooms((prev) =>
      prev.map((room) =>
        room.roomId === latestRoomActivity.roomId
          ? {
              ...room,
              lastMessage: latestRoomActivity.content,
              lastMessageAt: latestRoomActivity.createdAt,
            }
          : room
      )
    );
  }, [latestRoomActivity]);

  const channels = rooms.filter((r) => r.type === 'channel');
  const directRooms = rooms.filter((r) => r.type === 'direct');

  const renderRoomItem = (room) => {
    const isActive = activeRoom?.roomId === room.roomId;
    const roleBadge = room.participant?.role;

    return (
      <button
        key={room.roomId}
        type="button"
        className={`room-item ${isActive ? 'active' : ''}`}
        onClick={() => onSelectRoom(room)}
      >
        <div className="room-avatar">
          {room.type === 'channel' ? '#' : room.name.charAt(0).toUpperCase()}
        </div>
        <div className="room-meta">
          <div className="room-top">
            <span className="room-name">{room.name}</span>
            {room.lastMessageAt && (
              <span className="room-time">
                {formatShortTime(room.lastMessageAt)}
              </span>
            )}
          </div>
          <div className="room-bottom">
            <span className="room-preview">
              {room.lastMessage || room.description}
            </span>
            {roleBadge && (
              <span className={`role-pill role-${roleBadge}`}>
                {roleBadge}
              </span>
            )}
          </div>
        </div>
      </button>
    );
  };

  return (
    <aside className="chat-sidebar">
      <div className="sidebar-header">
        <div className="brand-inline">
          <span className="brand-dot" />
          <div>
            <h2>TalentHub Chat</h2>
            <span className="subtitle">Recruitment Desk</span>
          </div>
        </div>
        <button
          type="button"
          className="btn-ghost"
          onClick={fetchRooms}
          title="Refresh rooms"
        >
          Refresh
        </button>
      </div>

      <div className="sidebar-scroll">
        {loading && <div className="sidebar-state">Loading rooms...</div>}
        {error && <div className="alert-error">{error}</div>}

        {!loading && channels.length > 0 && (
          <div className="room-group">
            <div className="group-label">Support Channels</div>
            {channels.map(renderRoomItem)}
          </div>
        )}

        {!loading && (
          <div className="room-group">
            <div className="group-label">Direct Conversations</div>
            {directRooms.length > 0 ? (
              directRooms.map(renderRoomItem)
            ) : (
              <div className="sidebar-empty">
                No other users registered yet. Register a second user in another tab to chat 1-on-1.
              </div>
            )}
          </div>
        )}
      </div>

      <div className="sidebar-footer">
        <div className="user-badge">
          <div className="user-avatar">
            {currentUser.name.charAt(0).toUpperCase()}
          </div>
          <div className="user-details">
            <div className="user-name">{currentUser.name}</div>
            <div className="user-role">
              <span className={`role-pill role-${currentUser.role}`}>
                {currentUser.role}
              </span>
              {currentUser.title && <span> · {currentUser.title}</span>}
            </div>
          </div>
        </div>
        <button type="button" className="btn-logout" onClick={onLogout}>
          Logout
        </button>
      </div>
    </aside>
  );
};

export default ChatList;
