Phase 01 — Project Foundation
Status: Blocked — local PostgreSQL credentials are not configured

Goal: Complete project setup and development environment.

Tasks:
- Create root school-management-system folder.
- Configure root package.json.
- Setup React + Vite.
- Setup Tailwind CSS.
- Setup Node.js + Express with ES modules.
- Configure PostgreSQL using pg.
- Configure environment variables.
- Setup Git and .gitignore.
- Configure development scripts.
Deliverables:
- Frontend running on localhost:5173.
- Backend running on localhost:5000.
- PostgreSQL connection working.
- Frontend successfully calling backend.
Testing: Run client and server independently and verify API health endpoint.

Phase 01 implementation record:
- Implemented: npm workspaces and root development scripts; React/Vite client;
  Tailwind CSS; Express ES-module server; PostgreSQL connection pool;
  environment configuration examples; CORS, Helmet, and request logging; a
  database-backed API health endpoint; and a responsive foundation status UI.
- Files created or modified: root `package.json`, `.gitignore`, `README.md`,
  root `package-lock.json`,
  `client/package.json`, `client/vite.config.js`, `client/index.html`,
  `client/tailwind.config.js`, `client/postcss.config.js`,
  `client/.env.example`, `client/src/App.jsx`, `client/src/main.jsx`,
  `client/src/index.css`, `client/src/services/api.js`,
  `server/package.json`, `server/.env.example`, `server/src/app.js`,
  `server/src/server.js`, `server/src/config/env.js`,
  `server/src/config/database.js`, `server/src/config/cors.js`, and this file.
- Tests performed: workspace dependency tree validated with `npm ls --depth=0`;
  frontend production build passed; `npm test` completed with five existing
  server test files (the scaffold files are empty, so this provides no
  assertion coverage); frontend and backend started independently on ports
  5173 and 5000; frontend returned HTTP 200; browser verification confirmed it
  calls the API and distinguishes API availability from database status; a
  390px mobile viewport had no horizontal overflow.
- Known issues: PostgreSQL connection requires a local `sms_platform` database
  connection credentials in `server/.env`; Phase 02 now creates
  `sms_platform` automatically. The local PostgreSQL service accepts
  connections, but `PGUSER=postgres` authentication failed with
  `fe_sendauth: no password supplied`; consequently `GET /api/health` returned
  HTTP 503 with database status unavailable. The live database connection
  requirement remains unverified.
- Next phase requirements: implement platform/tenant database migrations,
  migration tracking, tenant database provisioning, and pool lifecycle
  (implemented in Phase 02; real database verification remains blocked).

Phase 02 — Database Architecture & Migrations
Status: Implemented; PostgreSQL integration verification blocked by local credentials

Goal: Build the platform and tenant database architecture.

Tasks:
- Create platform database sms_platform.
- Create platform migrations.
- Create tenant database migrations.
- Create migration runner.
- Implement _migrations tracking.
- Create PostgreSQL database automatically.
- Implement database pool manager.
- Implement tenant database name validation.
- Implement pool eviction and connection cleanup.
Deliverables:
- Platform database working.
- Tenant database migration working.
- Automated database creation tested.
Testing: Create two school schemas and verify their tables exist independently.

Phase 02 implementation record:
- Implemented: platform and tenant PostgreSQL schema migrations; transactional
  ordered migrations with advisory locking and SHA-256 drift detection;
  automatic idempotent platform/tenant schema provisioning; strict tenant
  name validation; bounded per-tenant pools with idle-aware LRU and TTL eviction;
  CLI migration scripts; and an opt-in two-tenant database isolation test.
- Files created or modified: all 21 `database/platform/*.sql` and
  `database/tenant/*.sql` migrations; `server/src/config/env.js`,
  `server/src/config/database.js`, `server/src/database/platformPool.js`,
  `server/src/database/tenantPoolManager.js`,
  `server/src/database/migrationRunner.js`,
  `server/src/database/databaseProvisioner.js`, `server/src/server.js`,
  `server/scripts/migrate-platform.js`, `server/scripts/migrate-tenants.js`,
  `server/tests/database.test.js`,
  `server/tests/database.integration.test.js`, `server/package.json`,
  root `package.json`, `server/.env.example`, `docs/DATABASE.md`,
  `README.md`, and this file.
- Tests performed: `npm test` passed 12 tests, with the opt-in PostgreSQL
  integration test skipped; all changed JavaScript and package manifests passed
  syntax/JSON validation. `npm run db:migrate:platform` was run, but local
  provisioning could not connect to PostgreSQL.
- Known issues: real database provisioning and isolation must be verified
  against a PostgreSQL role with `CREATEDB`; `server/.env` is absent, and the
  local provisioning attempt failed with
  `client password must be a string`. The two-database integration test remains
  unverified until local PostgreSQL credentials are configured.
- Next phase requirements: build authentication, token management, password
  hashing, validation, role authorization, tenant resolution, and account
  activation checks.

Phase 03 — Authentication & Security
Status: Implemented; live PostgreSQL verification blocked by local credentials

Goal: Implement secure authentication and authorization.

Tasks:
- Login API.
- Access and refresh JWT tokens.
- Bcrypt password hashing.
- Refresh token endpoint.
- Logout / token invalidation strategy.
- Get current user (/me).
- Change password.
- Forgot password.
- Reset password.
- Login rate limiting.
- Account activation checks.
- Role-based middleware.
- Tenant resolver middleware.
- Central error handler.
- Zod validation.
Deliverables:
- Platform login.
- School login.
- Protected APIs.
- Role-based authorization.
Testing: Test all five roles and unauthorized requests.

Phase 03 implementation record:
- Implemented: platform and school login; role-scoped access/refresh JWTs;
  bcrypt password hashing; transactional refresh rotation and token-family
  revocation; logout, `/me`, password change and reset; SMTP password recovery;
  login/recovery rate limits; active-account and active-school checks; live
  admin-school assignment checks; role authorization; tenant resolution; Zod
  request validation; and centralized API errors.
- Files created or modified: `server/src/modules/auth/auth.repository.js`,
  `server/src/modules/auth/auth.service.js`,
  `server/src/modules/auth/auth.controller.js`,
  `server/src/modules/auth/auth.routes.js`,
  `server/src/modules/auth/auth.schema.js`,
  `server/src/middleware/authenticate.js`,
  `server/src/middleware/authorize.js`,
  `server/src/middleware/tenantResolver.js`,
  `server/src/middleware/validate.js`,
  `server/src/middleware/rateLimiter.js`,
  `server/src/middleware/errorHandler.js`,
  `server/src/middleware/asyncHandler.js`,
  `server/src/utils/authError.js`,
  `server/src/services/passwordResetEmail.service.js`,
  `server/src/routes/index.js`, `server/src/app.js`,
  `server/src/config/env.js`, `server/.env.example`,
  `database/platform/005_create_auth_tokens.sql`,
  `database/tenant/018_create_auth_tokens.sql`,
  `server/tests/auth.test.js`, `server/package.json`, `client/package.json`,
  `client/src/main.jsx`, `package-lock.json`, `docs/API.md`, `docs/RBAC.md`,
  `docs/DATABASE.md`, `README.md`, and this file.
- Tests performed: `npm test` passed 18 tests (including all five roles,
  invalid credentials, token rotation/reuse, password reset, authorization,
  and cross-school denial); the opt-in PostgreSQL integration test was skipped.
  Auth-route smoke checks returned `400` for invalid login input and `401` for
  missing bearer credentials. The frontend production build passed, and
  `npm audit` reported zero vulnerabilities.
- Known issues: real database-backed auth, migration application, and account
  activation checks could not be exercised because `server/.env` is absent and
  local PostgreSQL authentication is not configured. Configure SMTP before
  password recovery. The reset email link points to a frontend reset form that
  will be implemented in Phase 11; the reset API is available now.
- Next phase requirements: build super-admin account and platform management
  APIs and responsive dashboard pages on the Phase 03 protected routes.

Phase 04 — Super Admin Panel
Status: Implementation complete; PostgreSQL integration verification blocked by local database credentials

Goal: Build complete platform-level management.

Tasks:
- Super Admin dashboard.
- Admin CRUD.
- Admin activation/deactivation.
- Maximum school limit.
- Schools listing.
- School activation/deactivation.
- Admin-school assignment.
- Admin-school unassignment.
- School deletion with confirmation.
- Platform statistics.
- Platform audit logs.
Deliverables:
- Fully functional Super Admin panel.
- Platform database integration.
Testing: Create admins, assign schools, deactivate accounts and delete a test school.

Phase 04 implementation record:
- Implemented: platform statistics and registration chart; Super Admin login
  entry and protected responsive workspace; Admin list/create/read/update,
  activation/deactivation and confirmed deletion; school listing and
  activation/deactivation; admin-school assignment and unassignment; platform
  max-school settings with a database-level insert limit; searchable audit
  logs; and first-Super-Admin bootstrap.
- Files created or modified: `database/platform/006_create_platform_settings_and_school_limit.sql`,
  `server/src/modules/super-admin/super-admin.schema.js`,
  `server/src/modules/super-admin/super-admin.repository.js`,
  `server/src/modules/super-admin/super-admin.service.js`,
  `server/src/modules/super-admin/super-admin.controller.js`,
  `server/src/modules/super-admin/super-admin.routes.js`,
  `server/src/routes/index.js`, `server/src/middleware/validate.js`,
  `server/src/middleware/errorHandler.js`,
  `server/scripts/create-super-admin.js`, `server/package.json`,
  `server/tests/super-admin.test.js`,
  `server/tests/super-admin.integration.test.js`,
  `server/tests/database.integration.test.js`, `package.json`,
  `client/src/App.jsx`, `client/src/context/AuthContext.jsx`,
  `client/src/context/ToastContext.jsx`, `client/src/services/api.js`,
  `client/src/services/auth.service.js`, `client/src/services/tokenStore.js`,
  `client/src/services/superAdmin.service.js`, `client/src/routes/`,
  `client/src/layouts/SuperAdminLayout.jsx`,
  `client/src/pages/super-admin/`, `client/src/pages/auth/Login.jsx`,
  `client/src/pages/Unauthorized.jsx`, `client/src/components/common/`,
  `client/src/utils/format.js`, `client/src/index.css`, `docs/API.md`,
  `docs/DATABASE.md`, `README.md`, and this file.
- Tests performed: `npm test` passed 26 tests with 2 opt-in PostgreSQL
  integration tests skipped. Super Admin unit tests cover password hashing,
  exact deletion confirmation, ordered school deletion, failure auditing,
  request validation, and school-limit error responses. `npm run build`
  passed; `npm audit --omit=dev` reported zero vulnerabilities. Browser smoke
  testing confirmed the platform login renders and has no horizontal overflow
  at 390px. The opt-in PostgreSQL integration test provisions a temporary
  platform and tenant database and exercises admin creation, assignment,
  status changes, school-cap enforcement, and school/database deletion, but
  it has not been run in this environment.
- Known issues: PostgreSQL integration and destructive school deletion have
  not run in this environment because local PostgreSQL credentials are not
  configured. Apply platform migrations and bootstrap the first Super Admin
  before using the panel. School creation/provisioning remains Phase 05.
- Next phase requirements: implement school creation, unique-code generation,
  tenant database provisioning/migration, rollback, and admin school switching.

Phase 05 — School Creation & Tenant Management
Status: Implemented; live PostgreSQL integration verification remains opt-in

Goal: Make the multi-school architecture functional.

Tasks:
- Create school API.
- Generate unique school code.
- Automatically create school database.
- Execute tenant migrations.
- Register school in platform database.
- Assign admin to school.
- Optionally create first principal.
- Implement transaction-like rollback / cleanup on failure.
- Admin school switcher.
- School-specific context.
- Tenant database pool selection.
Deliverables:
- Admin can manage multiple schools.
- Each school gets its own database.
Testing: Create School A and School B and verify separate schema records.

Phase 05 implementation record:
- Implemented: Super Admin school creation with generated collision-resistant
  codes, tenant database provisioning and migrations, transactional platform
  registration/admin assignment/auditing, optional first-principal creation,
  rollback cleanup, and a platform-admin assigned-school switcher that
  resolves and validates each tenant context.
- Tests: focused unit coverage verifies provisioning order and cleanup after
  migration failure. An opt-in PostgreSQL integration test creates two schools,
  verifies their separate tenant databases and migrated tables, and confirms a
  tenant setting written in School A is absent from School B.
- Verification limitation: the live integration test requires PostgreSQL
  credentials with `CREATEDB` and database-drop permissions and runs only when
  `SMS_RUN_DATABASE_INTEGRATION_TESTS=1` is set.

Phase 06 — Principal, Teacher & Student Management
Status: Implemented; live PostgreSQL verification is opt-in

Goal: Build complete user management inside each school.

Tasks:
- Principal CRUD.
- Teacher CRUD.
- Student CRUD.
- Profile management.
- Account activation/deactivation.
- Student admission number generation.
- Teacher employee ID generation.
- Principal assignment.
- Principal permissions through school settings.
- Automatic student enrollment in current academic session.
Deliverables:
- Principal, Teacher and Student accounts.
- School-specific user management.
Testing: Create users in two schools and verify they cannot access each other's data.

Phase 06 implementation record:
- Implemented tenant-scoped principal, teacher and student CRUD/profile APIs;
  account activation controls; generated employee/admission identifiers;
  automatic student enrollment in the current session; audited mutations; and
  admin pages for user/profile management and principal permission settings.
- Principal access to teacher, student, academic and enrollment operations is
  denied by default and can be granted per school. School resolution and admin
  assignment are checked for every request before selecting a tenant pool.
- Verification: focused service/schema tests and an opt-in PostgreSQL test
  exercise duplicate emails and independent user/profile records in two tenant
  databases. Live database verification requires the configured integration
  PostgreSQL role and was not run as part of the default test suite.

Phase 07 — Academic Management
Status: Implemented; live PostgreSQL verification is opt-in

Goal: Build academic structure and class management.

Tasks:
- Academic session CRUD.
- Only one current session per school.
- Class CRUD.
- Section CRUD.
- Subject CRUD.
- Teacher-subject assignments.
- Student enrollments.
- Class and section assignments.
- Timetable management.
Deliverables:
- Complete academic administration.
- Teacher and student class relationships.
Testing: Verify class, section and subject assignments.

Phase 07 implementation record:
- Implemented academic-session, class, section and subject CRUD; one-current-
  session enforcement; teacher-subject assignments; student enrollment and
  status/placement management; and timetable create/update/delete with
  teacher-assignment validation and section/teacher overlap prevention.
- Added admin navigation and school-specific management screens for the
  academic resources. Deletions preserve linked history by rejecting records
  that are still referenced.
- Verification: server tests and frontend production build pass; the opt-in
  tenant integration test creates academic structures, enrolls users, creates
  timetable entries and confirms records remain isolated between two school
  databases.

Phase 08 — Attendance, Homework & Examinations

Goal: Build classroom operations.

Tasks:
- Student attendance.
- Bulk attendance sheet.
- Individual attendance history.
- Teacher attendance.
- Homework CRUD.
- Exam CRUD.
- Marks entry.
- Bulk marks entry.
- Maximum marks validation.
- Student results.
Deliverables:
- Teacher academic dashboard.
- Principal academic monitoring.
Testing: Unit tests cover request validation and teacher assignment denial.
The opt-in PostgreSQL integration test verifies bulk attendance, homework
ownership, marks maximum enforcement, and student result scoping.

Phase 09 — Fees & Financial Management

Goal: Complete school fee management.

Tasks:
- Fee structure CRUD with session/class validation.
- Individual, bulk and class-wise fee generation.
- Transaction-safe full and partial payments.
- Pending, partial and paid status with outstanding balances.
- Payment history and financial summary reports.
Deliverables:
- Complete fee management module.

Testing: Unit tests cover input validation and overpayment error mapping.
The opt-in PostgreSQL integration test verifies idempotent fee generation,
partial/full payments, payment history, status totals, and outstanding balances.

Phase 10 — Announcements, Notifications & Reports

Goal: Add communication and reporting.

Tasks:
- Create, edit, publish, and withdraw announcements for all users or a selected
  role audience (principals, teachers, or students).
- Generate in-app notifications on publication and provide per-user read state.
- Add attendance, class-wise, pending-fee, and academic reports with bounded
  date/session/class filters.
- Add school analytics and admin-only tenant audit-log review.
- Add admin-managed school contact/regional settings and default-deny principal
  announcement-management permission.
Deliverables:

- Complete reporting and communication modules.

Testing: Unit tests cover strict audience/settings/date validation and prevent
cross-user notification updates. The opt-in PostgreSQL integration test verifies
that a student-targeted announcement and its notification reach students only,
not teachers or principals.

Phase 11 — Complete Frontend & Dashboards

Goal: Connect all APIs with professional frontend interfaces.

Tasks:
- Login page.
- Forgot/reset password pages.
- Five role-based layouts.
- Five role-based dashboards.
- Responsive sidebars.
- Admin school switcher.
- Reusable DataTable.
- Reusable modal forms.
- Generic ResourcePage.
- Confirmation dialogs.
- Toast notifications.
- Loading states.
- Empty states.
- Charts with Recharts.
- Attendance marking UI.
- Marks entry UI.
- Fee payment UI.
- Weekly timetable UI.
- Reports UI.
Deliverables:
- Complete responsive application.
- All frontend pages connected to backend.
Testing: Test all screens using each role's credentials.

Phase 12 — Integration, Security & Deployment
Final

Status: Supabase schema/auth migration is implemented but not fully verified. The current server unit suite passes 49 tests (7 database integration tests are skipped by default), and the client production build passes. The PostgreSQL integration suite and live Supabase migration/startup have not been run in this environment. Migration `007` intentionally refuses a populated installation using the former separate-database model; existing data needs a deliberate export/import plan. The shared runtime role and mutable tenant session settings also mean schema-level RLS is not a hard SQL-injection isolation boundary. Production backup scheduling, off-site retention, and restore drills remain deployment-operator responsibilities.

Goal: Production readiness.

Tasks:
- Automated tenant isolation tests.
- RBAC tests.
- Account deactivation tests.
- School deactivation tests.
- Cross-tenant access tests.
- SQL injection protection checks.
- API validation checks.
- Audit log verification.
- Database backup strategy.
- Client production build.
- Server production startup.
- Seed scripts.
- Demo credentials.
- README documentation.
Deliverables:
- Production-style working project.
- Successful client build.
- Verified schema routing and RLS behavior in an isolated Supabase/PostgreSQL test project.
- Complete documentation.
Testing: Run the complete automated test suite and verify the two tenant schemas through psql.