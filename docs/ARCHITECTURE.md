
school-management-system/
│
├── client/
│   ├── public/
│   │   └── images/
│   │
│   ├── src/
│   │   ├── assets/
│   │   │   ├── images/
│   │   │   └── icons/
│   │   │
│   │   ├── components/
│   │   │   ├── common/
│   │   │   │   ├── DataTable.jsx
│   │   │   │   ├── Modal.jsx
│   │   │   │   ├── ConfirmDialog.jsx
│   │   │   │   ├── Toast.jsx
│   │   │   │   ├── Loader.jsx
│   │   │   │   └── EmptyState.jsx
│   │   │   │
│   │   │   ├── forms/
│   │   │   ├── charts/
│   │   │   ├── tables/
│   │   │   ├── navigation/
│   │   │   └── dashboard/
│   │   │
│   │   ├── layouts/
│   │   │   ├── SuperAdminLayout.jsx
│   │   │   ├── AdminLayout.jsx
│   │   │   ├── PrincipalLayout.jsx
│   │   │   ├── TeacherLayout.jsx
│   │   │   └── StudentLayout.jsx
│   │   │
│   │   ├── pages/
│   │   │   ├── auth/
│   │   │   │   ├── Login.jsx
│   │   │   │   ├── ForgotPassword.jsx
│   │   │   │   └── ResetPassword.jsx
│   │   │   │
│   │   │   ├── super-admin/
│   │   │   │   ├── Dashboard.jsx
│   │   │   │   ├── Admins.jsx
│   │   │   │   ├── Schools.jsx
│   │   │   │   ├── Assignments.jsx
│   │   │   │   ├── AuditLogs.jsx
│   │   │   │   └── Settings.jsx
│   │   │   │
│   │   │   ├── admin/
│   │   │   │   ├── Dashboard.jsx
│   │   │   │   ├── Schools.jsx
│   │   │   │   ├── Principals.jsx
│   │   │   │   ├── Teachers.jsx
│   │   │   │   ├── Students.jsx
│   │   │   │   ├── Classes.jsx
│   │   │   │   ├── Sections.jsx
│   │   │   │   ├── Subjects.jsx
│   │   │   │   ├── Sessions.jsx
│   │   │   │   ├── Timetable.jsx
│   │   │   │   ├── Fees.jsx
│   │   │   │   ├── Announcements.jsx
│   │   │   │   └── Settings.jsx
│   │   │   │
│   │   │   ├── principal/
│   │   │   │   ├── Dashboard.jsx
│   │   │   │   ├── Teachers.jsx
│   │   │   │   ├── Students.jsx
│   │   │   │   ├── Attendance.jsx
│   │   │   │   ├── Exams.jsx
│   │   │   │   ├── Results.jsx
│   │   │   │   ├── Timetable.jsx
│   │   │   │   ├── Reports.jsx
│   │   │   │   └── Announcements.jsx
│   │   │   │
│   │   │   ├── teacher/
│   │   │   │   ├── Dashboard.jsx
│   │   │   │   ├── MyClasses.jsx
│   │   │   │   ├── Attendance.jsx
│   │   │   │   ├── Homework.jsx
│   │   │   │   ├── Exams.jsx
│   │   │   │   ├── Marks.jsx
│   │   │   │   └── Timetable.jsx
│   │   │   │
│   │   │   └── student/
│   │   │       ├── Dashboard.jsx
│   │   │       ├── Profile.jsx
│   │   │       ├── Attendance.jsx
│   │   │       ├── Timetable.jsx
│   │   │       ├── Homework.jsx
│   │   │       ├── Exams.jsx
│   │   │       ├── Results.jsx
│   │   │       ├── Fees.jsx
│   │   │       └── Announcements.jsx
│   │   │
│   │   ├── routes/
│   │   │   ├── AppRoutes.jsx
│   │   │   ├── ProtectedRoute.jsx
│   │   │   └── RoleRedirect.jsx
│   │   │
│   │   ├── context/
│   │   │   ├── AuthContext.jsx
│   │   │   ├── SchoolContext.jsx
│   │   │   └── ToastContext.jsx
│   │   │
│   │   ├── hooks/
│   │   ├── services/
│   │   │   ├── api.js
│   │   │   ├── auth.service.js
│   │   │   ├── school.service.js
│   │   │   └── resource.service.js
│   │   │
│   │   ├── config/
│   │   ├── utils/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   │
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
│
├── server/
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.js
│   │   │   ├── database.js
│   │   │   ├── cors.js
│   │   │   └── constants.js
│   │   │
│   │   ├── database/
│   │   │   ├── platformPool.js
│   │   │   ├── tenantPoolManager.js
│   │   │   ├── migrationRunner.js
│   │   │   └── databaseProvisioner.js
│   │   │
│   │   ├── middleware/
│   │   │   ├── authenticate.js
│   │   │   ├── authorize.js
│   │   │   ├── tenantResolver.js
│   │   │   ├── validate.js
│   │   │   ├── rateLimiter.js
│   │   │   ├── auditLogger.js
│   │   │   └── errorHandler.js
│   │   │
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   │   ├── auth.routes.js
│   │   │   │   ├── auth.controller.js
│   │   │   │   ├── auth.service.js
│   │   │   │   └── auth.schema.js
│   │   │   │
│   │   │   ├── admins/
│   │   │   ├── schools/
│   │   │   ├── principals/
│   │   │   ├── teachers/
│   │   │   ├── students/
│   │   │   ├── sessions/
│   │   │   ├── classes/
│   │   │   ├── sections/
│   │   │   ├── subjects/
│   │   │   ├── teacher-subjects/
│   │   │   ├── enrollments/
│   │   │   ├── attendance/
│   │   │   ├── teacher-attendance/
│   │   │   ├── timetable/
│   │   │   ├── homework/
│   │   │   ├── exams/
│   │   │   ├── marks/
│   │   │   ├── results/
│   │   │   ├── fees/
│   │   │   ├── fee-payments/
│   │   │   ├── announcements/
│   │   │   ├── notifications/
│   │   │   ├── reports/
│   │   │   ├── dashboards/
│   │   │   ├── settings/
│   │   │   └── audit-logs/
│   │   │
│   │   ├── utils/
│   │   │   ├── jwt.js
│   │   │   ├── password.js
│   │   │   ├── generateCode.js
│   │   │   ├── pagination.js
│   │   │   └── apiResponse.js
│   │   │
│   │   ├── validators/
│   │   ├── routes/
│   │   │   └── index.js
│   │   │
│   │   ├── app.js
│   │   └── server.js
│   │
│   ├── scripts/
│   │   ├── migrate-platform.js
│   │   ├── migrate-tenants.js
│   │   ├── seed-super-admin.js
│   │   └── seed-demo.js
│   │
│   ├── tests/
│   │   ├── auth.test.js
│   │   ├── rbac.test.js
│   │   ├── tenant-isolation.test.js
│   │   ├── attendance.test.js
│   │   ├── fees.test.js
│   │   └── helpers/
│   │
│   ├── .env.example
│   └── package.json
│
├── database/
│   ├── platform/
│   │   ├── 001_create_users.sql
│   │   ├── 002_create_schools.sql
│   │   ├── 003_create_school_admins.sql
│   │   └── 004_create_audit_logs.sql
│   │
│   └── tenant/
│       ├── 001_create_users.sql
│       ├── 002_create_profiles.sql
│       ├── 003_create_academic_sessions.sql
│       ├── 004_create_classes_sections.sql
│       ├── 005_create_subjects.sql
│       ├── 006_create_enrollments.sql
│       ├── 007_create_attendance.sql
│       ├── 008_create_teacher_attendance.sql
│       ├── 009_create_timetable.sql
│       ├── 010_create_homework.sql
│       ├── 011_create_exams_marks.sql
│       ├── 012_create_fees.sql
│       ├── 013_create_fee_payments.sql
│       ├── 014_create_announcements.sql
│       ├── 015_create_notifications.sql
│       ├── 016_create_settings.sql
│       └── 017_create_audit_logs.sql
│
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── API.md
│   ├── RBAC.md
│   └── DEVELOPMENT_PHASES.md
│
├── .gitignore
├── package.json
└── README.md
