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
  const destinations = {
    super_admin: '/super-admin',
    admin: '/admin/schools',
    principal: '/principal/dashboard',
    teacher: '/teacher/dashboard',
    student: '/student/dashboard',
  };
  return <Navigate to={destinations[user.role] ?? '/unauthorized'} replace />;
}