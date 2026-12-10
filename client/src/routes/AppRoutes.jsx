import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import SuperAdminLayout from '../layouts/SuperAdminLayout.jsx';
import AdminLayout from '../layouts/AdminLayout.jsx';
import ProtectedRoute from './ProtectedRoute.jsx';
import RoleRedirect from './RoleRedirect.jsx';
import Loader from '../components/common/Loader.jsx';
import { SchoolProvider } from '../context/SchoolContext.jsx';
import RoleLayout from '../layouts/RoleLayout.jsx';

const AdminsPage = lazy(() => import('../pages/super-admin/Admins.jsx'));
const AdminSchoolsPage = lazy(() => import('../pages/admin/Schools.jsx'));
const AdminClassesPage = lazy(() => import('../pages/admin/Classes.jsx'));
const AdminAssignmentsPage = lazy(() => import('../pages/admin/Assignments.jsx'));
const AdminEnrollmentsPage = lazy(() => import('../pages/admin/Enrollments.jsx'));
const AdminPrincipalsPage = lazy(() => import('../pages/admin/Principals.jsx'));
const AdminSectionsPage = lazy(() => import('../pages/admin/Sections.jsx'));
const AdminSessionsPage = lazy(() => import('../pages/admin/Sessions.jsx'));
const AdminStudentsPage = lazy(() => import('../pages/admin/Students.jsx'));
const AdminSubjectsPage = lazy(() => import('../pages/admin/Subjects.jsx'));
const AdminTeachersPage = lazy(() => import('../pages/admin/Teachers.jsx'));
const AdminTimetablePage = lazy(() => import('../pages/admin/Timetable.jsx'));
const AdminSettingsPage = lazy(() => import('../pages/admin/Settings.jsx'));
const AdminAnnouncementsPage = lazy(() => import('../pages/admin/Announcements.jsx'));
const AdminReportsPage = lazy(() => import('../pages/admin/Reports.jsx'));
const AdminDashboardPage = lazy(() => import('../pages/admin/Dashboard.jsx'));
const TenantAuditLogsPage = lazy(() => import('../pages/admin/AuditLogs.jsx'));
const AssignmentsPage = lazy(() => import('../pages/super-admin/Assignments.jsx'));
const AuditLogsPage = lazy(() => import('../pages/super-admin/AuditLogs.jsx'));
const DashboardPage = lazy(() => import('../pages/super-admin/Dashboard.jsx'));
const LoginPage = lazy(() => import('../pages/auth/Login.jsx'));
const ResetPasswordPage = lazy(() => import('../pages/auth/ResetPassword.jsx'));
const SchoolsPage = lazy(() => import('../pages/super-admin/Schools.jsx'));
const SettingsPage = lazy(() => import('../pages/super-admin/Settings.jsx'));
const UnauthorizedPage = lazy(() => import('../pages/Unauthorized.jsx'));
const ClassroomPage = lazy(() => import('../pages/classroom/ClassroomPage.jsx'));
const FeesPage = lazy(() => import('../pages/fees/Fees.jsx'));
const PrincipalAnnouncementsPage = lazy(() => import('../pages/principal/Announcements.jsx'));
const PrincipalReportsPage = lazy(() => import('../pages/principal/Reports.jsx'));
const PrincipalDashboardPage = lazy(() => import('../pages/principal/Dashboard.jsx'));
const TeacherAnnouncementsPage = lazy(() => import('../pages/teacher/Announcements.jsx'));
const StudentAnnouncementsPage = lazy(() => import('../pages/student/Announcements.jsx'));

export default function AppRoutes() {
  return (
    <Suspense fallback={<Loader label="Loading workspace…" />}>
      <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<Navigate to="/login" replace />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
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
          <Route path="dashboard" element={<AdminDashboardPage />} />
          <Route path="schools" element={<AdminSchoolsPage />} />
          <Route path="principals" element={<AdminPrincipalsPage />} />
          <Route path="teachers" element={<AdminTeachersPage />} />
          <Route path="students" element={<AdminStudentsPage />} />
          <Route path="sessions" element={<AdminSessionsPage />} />
          <Route path="classes" element={<AdminClassesPage />} />
          <Route path="sections" element={<AdminSectionsPage />} />
          <Route path="subjects" element={<AdminSubjectsPage />} />
          <Route path="assignments" element={<AdminAssignmentsPage />} />
          <Route path="timetable" element={<AdminTimetablePage />} />
          <Route path="enrollments" element={<AdminEnrollmentsPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
          <Route path="announcements" element={<AdminAnnouncementsPage />} />
          <Route path="reports" element={<AdminReportsPage />} />
          <Route path="audit-logs" element={<TenantAuditLogsPage />} />
          <Route path="attendance" element={<ClassroomPage resource="attendance" />} />
          <Route path="teacher-attendance" element={<ClassroomPage resource="teacher-attendance" />} />
          <Route path="homework" element={<ClassroomPage resource="homework" />} />
          <Route path="exams" element={<ClassroomPage resource="exams" />} />
          <Route path="marks" element={<ClassroomPage resource="marks" />} />
          <Route path="results" element={<ClassroomPage resource="results" />} />
          <Route path="fees" element={<FeesPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute allowedRoles={['principal']} />}>
        <Route path="/principal" element={<RoleLayout role="principal" />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<PrincipalDashboardPage />} />
          <Route path="attendance" element={<ClassroomPage resource="attendance" />} />
          <Route path="teacher-attendance" element={<ClassroomPage resource="teacher-attendance" />} />
          <Route path="homework" element={<ClassroomPage resource="homework" />} />
          <Route path="exams" element={<ClassroomPage resource="exams" />} />
          <Route path="results" element={<ClassroomPage resource="results" />} />
          <Route path="fees" element={<FeesPage />} />
          <Route path="announcements" element={<PrincipalAnnouncementsPage />} />
          <Route path="reports" element={<PrincipalReportsPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
        <Route path="/teacher" element={<RoleLayout role="teacher" />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<ClassroomPage resource="dashboard" />} />
          <Route path="attendance" element={<ClassroomPage resource="attendance" />} />
          <Route path="teacher-attendance" element={<ClassroomPage resource="teacher-attendance" />} />
          <Route path="homework" element={<ClassroomPage resource="homework" />} />
          <Route path="exams" element={<ClassroomPage resource="exams" />} />
          <Route path="marks" element={<ClassroomPage resource="marks" />} />
          <Route path="announcements" element={<TeacherAnnouncementsPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute allowedRoles={['student']} />}>
        <Route path="/student" element={<RoleLayout role="student" />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<ClassroomPage resource="dashboard" />} />
          <Route path="attendance" element={<ClassroomPage resource="attendance" />} />
          <Route path="homework" element={<ClassroomPage resource="homework" />} />
          <Route path="exams" element={<ClassroomPage resource="exams" />} />
          <Route path="results" element={<ClassroomPage resource="results" />} />
          <Route path="announcements" element={<StudentAnnouncementsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}