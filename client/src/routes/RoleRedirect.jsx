import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Loader from '../components/common/Loader.jsx';

export default function RoleRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return <Loader label="Loading your workspace…" />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return user.role === 'super_admin'
    ? <Navigate to="/super-admin" replace />
    : user.role === 'admin'
      ? <Navigate to="/admin/schools" replace />
    : <Navigate to="/unauthorized" replace />;
}