import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import SuperAdminLayout from '../layouts/SuperAdminLayout.jsx';
import AdminLayout from '../layouts/AdminLayout.jsx';
import ProtectedRoute from './ProtectedRoute.jsx';
import RoleRedirect from './RoleRedirect.jsx';
import Loader from '../components/common/Loader.jsx';
import { SchoolProvider } from '../context/SchoolContext.jsx';

const AdminsPage = lazy(() => import('../pages/super-admin/Admins.jsx'));
const AdminSchoolsPage = lazy(() => import('../pages/admin/Schools.jsx'));
const AssignmentsPage = lazy(() => import('../pages/super-admin/Assignments.jsx'));
const AuditLogsPage = lazy(() => import('../pages/super-admin/AuditLogs.jsx'));
const DashboardPage = lazy(() => import('../pages/super-admin/Dashboard.jsx'));
const LoginPage = lazy(() => import('../pages/auth/Login.jsx'));
const SchoolsPage = lazy(() => import('../pages/super-admin/Schools.jsx'));
const SettingsPage = lazy(() => import('../pages/super-admin/Settings.jsx'));
const UnauthorizedPage = lazy(() => import('../pages/Unauthorized.jsx'));

export default function AppRoutes() {
  return (
    <Suspense fallback={<Loader label="Loading workspace…" />}>
      <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />
      <Route path="/" element={<RoleRedirect />} />
      <Route element={<ProtectedRoute allowedRoles={['super_admin']} />}>
        <Route path="/super-admin" element={<SuperAdminLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="admins" element={<AdminsPage />} />
          <Route path="schools" element={<SchoolsPage />} />
          <Route path="assignments" element={<AssignmentsPage />} />
          <Route path="audit-logs" element={<AuditLogsPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
        <Route
          path="/admin"
          element={(
            <SchoolProvider>
              <AdminLayout />
            </SchoolProvider>
          )}
        >
          <Route index element={<Navigate to="schools" replace />} />
          <Route path="schools" element={<AdminSchoolsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}