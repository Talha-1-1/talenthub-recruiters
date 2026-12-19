import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { apiRequest, getStoredToken } from '../utils/api';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || '/';

const formatTimestamp = (isoDate) => {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
};

const ChatWindow = ({ activeRoom, currentUser, onRoomActivity, onBackToRooms }) => {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [socketStatus, setSocketStatus] = useState('connecting');
  const [socketError, setSocketError] = useState('');
  const [typingUser, setTypingUser] = useState(null);

  const socketRef = useRef(null);
  const activeRoomIdRef = useRef(null);
  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  useEffect(() => {
    activeRoomIdRef.current = activeRoom?.roomId || null;
  }, [activeRoom]);

  // Initialize JWT-authenticated Socket.io client once per session
  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;

    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketStatus('connected');
      setSocketError('');
      if (activeRoomIdRef.current) {
        socket.emit('join_room', activeRoomIdRef.current);
      }
    });

    socket.on('connect_error', () => {
      setSocketStatus('fallback');
      setSocketError('');
    });

    socket.on('disconnect', () => {
      setSocketStatus((prev) => (prev === 'fallback' ? 'fallback' : 'disconnected'));
    });

    socket.on('receive_message', (incoming) => {
      onRoomActivity?.(incoming);
      if (incoming.roomId !== activeRoomIdRef.current) return;

      setMessages((prev) => {
        if (prev.some((m) => m._id === incoming._id)) return prev;
        return [...prev, incoming];
      });
    });

    socket.on('user_typing', ({ roomId, user }) => {
      if (roomId === activeRoomIdRef.current && user?._id !== currentUser._id) {
        setTypingUser(user);
      }
    });

    socket.on('user_stop_typing', ({ roomId, userId }) => {
      if (roomId === activeRoomIdRef.current && userId !== currentUser._id) {
        setTypingUser(null);
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [currentUser._id]);

  // Load persisted history from GET /api/chats/:roomId and join Socket.io room
  useEffect(() => {
    if (!activeRoom?.roomId) return;

    const roomId = activeRoom.roomId;
    let cancelled = false;

    const loadHistory = async () => {
      setLoadingHistory(true);
      setTypingUser(null);
      try {
        const data = await apiRequest(`/api/chats/${encodeURIComponent(roomId)}`);
        if (!cancelled) {
          setMessages(data.messages || []);
        }
      } catch (err) {
        console.error('Failed to fetch chat history:', err.message);
      } finally {
        if (!cancelled) {
          setLoadingHistory(false);
        }
      }
    };

    loadHistory();

    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('join_room', roomId);
    }

    // Serverless fallback: poll for new messages every 3s when WebSocket is unavailable
    let pollInterval = null;
    if (socketStatus === 'fallback') {
      pollInterval = setInterval(async () => {
        try {
          const data = await apiRequest(`/api/chats/${encodeURIComponent(roomId)}`);
          if (!cancelled && Array.isArray(data.messages)) {
            setMessages(data.messages);
          }
        } catch {
          // Ignore transient polling errors
        }
      }, 3000);
    }

    return () => {
      cancelled = true;
      if (pollInterval) clearInterval(pollInterval);
      if (socketRef.current && socketRef.current.connected) {
        socketRef.current.emit('leave_room', roomId);
      }
    };
  }, [activeRoom?.roomId, socketStatus]);

  // Auto-scroll to the latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typingUser]);

  const handleInputChange = (e) => {
    setInput(e.target.value);

    if (!socketRef.current || !activeRoom?.roomId) return;
    socketRef.current.emit('typing', { roomId: activeRoom.roomId });

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = setTimeout(() => {
      socketRef.current?.emit('stop_typing', { roomId: activeRoom.roomId });
    }, 1200);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const content = input.trim();
    if (!content || !activeRoom?.roomId) return;

    if (socketRef.current && socketRef.current.connected) {
      socketRef.current.emit('stop_typing', { roomId: activeRoom.roomId });
      socketRef.current.emit(
        'send_message',
        { roomId: activeRoom.roomId, content },
        (ack) => {
          if (ack && !ack.success) {
            setSocketError(ack.message || 'Failed to send message');
          }
        }
      );
      setInput('');
      return;
    }

    // Serverless REST fallback
    try {
      setInput('');
      const data = await apiRequest(
        `/api/chats/${encodeURIComponent(activeRoom.roomId)}`,
        {
          method: 'POST',
          body: JSON.stringify({ content }),
        }
      );
      if (data.message) {
        onRoomActivity?.(data.message);
        setMessages((prev) =>
          prev.some((m) => m._id === data.message._id)
            ? prev
            : [...prev, data.message]
        );
      }
    } catch (err) {
      setSocketError(err.message || 'Failed to send message');
    }
  };

  if (!activeRoom) {
    return (
      <main className="chat-main empty-state">
        <div className="empty-box">
          <h3>Select a conversation</h3>
          <p>Choose a support channel or direct conversation from the left panel.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="chat-main">
      <header className="chat-header">
        <div className="chat-header-left">
          {onBackToRooms && (
            <button
              type="button"
              className="btn-back"
              onClick={onBackToRooms}
              aria-label="Back to rooms"
            >
              ← Rooms
            </button>
          )}
          <div className="chat-header-info">
            <div className="chat-title-row">
              <h3>
                {activeRoom.type === 'channel' ? '# ' : ''}
                {activeRoom.name}
              </h3>
              {activeRoom.participant?.role && (
                <span className={`role-pill role-${activeRoom.participant.role}`}>
                  {activeRoom.participant.role}
                </span>
              )}
            </div>
            <p className="chat-subtitle">{activeRoom.description}</p>
          </div>
        </div>

        <div className={`socket-pill status-${socketStatus}`}>
          <span className="status-dot" />
          {socketStatus === 'connected'
            ? 'Live Connected'
            : socketStatus === 'fallback'
              ? 'REST Sync'
              : socketStatus === 'connecting'
                ? 'Connecting...'
                : 'Disconnected'}
        </div>
      </header>

      {socketError && (
        <div className="alert-error banner">{socketError}</div>
      )}

      <div className="messages-container">
        {loadingHistory ? (
          <div className="messages-state">Loading message history...</div>
        ) : messages.length === 0 ? (
          <div className="messages-state">
            No messages yet in <strong>{activeRoom.name}</strong>. Say hello!
          </div>
        ) : (
          messages.map((msg) => {
            const senderObj = msg.sender || {};
            const isOwn = senderObj._id === currentUser._id;

            return (
              <div
                key={msg._id}
                className={`message-row ${isOwn ? 'own' : 'other'}`}
              >
                <div className="message-bubble">
                  <div className="message-meta">
                    <span className="sender-name">
                      {isOwn ? 'You' : senderObj.name || 'User'}
                    </span>
                    {senderObj.role && (
                      <span className={`role-pill role-${senderObj.role}`}>
                        {senderObj.role}
                      </span>
                    )}
                    <span className="message-time">
                      {formatTimestamp(msg.createdAt)}
                    </span>
                  </div>
                  <div className="message-text">{msg.content}</div>
                </div>
              </div>
            );
          })
        )}

        {typingUser && (
          <div className="typing-indicator">
            {typingUser.name} is typing...
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <form className="chat-composer" onSubmit={handleSend}>
        <input
          type="text"
          value={input}
          onChange={handleInputChange}
          placeholder={`Message ${activeRoom.name}...`}
        />
        <button
          type="submit"
          className="btn-send"
          disabled={!input.trim()}
        >
          Send
        </button>
      </form>
    </main>
  );
};

export default ChatWindow;
