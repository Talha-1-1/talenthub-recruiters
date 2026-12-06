import { Navigate } from 'react-router-dom';
import { getStoredToken } from '../utils/api';

const ProtectedRoute = ({ user, children }) => {
  const token = getStoredToken();
  if (!token || !user) {
    return <Navigate to="/login" replace />;
  }
  return children;
};

export default ProtectedRoute;
