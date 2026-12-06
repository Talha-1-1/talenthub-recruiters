import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AuthPage from './components/AuthPage';
import ProtectedRoute from './components/ProtectedRoute';
import ChatPage from './pages/ChatPage';
import { getStoredUser } from './utils/api';

function App() {
  const [user, setUser] = useState(() => getStoredUser());

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            user ? (
              <Navigate to="/chat" replace />
            ) : (
              <AuthPage onAuthSuccess={(loggedUser) => setUser(loggedUser)} />
            )
          }
        />
        <Route
          path="/chat"
          element={
            <ProtectedRoute user={user}>
              <ChatPage user={user} onLogout={() => setUser(null)} />
            </ProtectedRoute>
          }
        />
        <Route
          path="*"
          element={<Navigate to={user ? '/chat' : '/login'} replace />}
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
