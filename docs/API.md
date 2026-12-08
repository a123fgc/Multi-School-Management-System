# Authentication API (Phase 03)

All routes are prefixed with `/api`. JSON request bodies are validated with
Zod. Authentication failures use JSON responses with `error` and `message`;
validation errors additionally include field `details`.

## Login and tokens

### `POST /auth/platform/login`

Authenticates `super_admin` and `admin` platform users.

```json
{ "email": "admin@example.com", "password": "..." }
```

### `POST /auth/school/login`

Authenticates a `principal`, `teacher`, or `student` within one active school.
The school code is resolved through the platform database before the tenant
database is queried.

```json
{ "schoolCode": "NORTH-01", "email": "user@example.com", "password": "..." }
```

Successful login and refresh responses contain `accessToken`, `refreshToken`,
`tokenType`, `expiresIn`, and a public `user` object. Password hashes and raw
refresh tokens are never stored in PostgreSQL; refresh-token hashes are stored
in the account's platform or tenant database.

### `POST /auth/platform/refresh` and `POST /auth/school/refresh`

Accept `{ "refreshToken": "..." }`. Refresh tokens rotate once; reusing a
revoked token invalidates its token family.

### `POST /auth/platform/logout` and `POST /auth/school/logout`

Accept `{ "refreshToken": "..." }` and revoke it. Access tokens are short-lived
(15 minutes by default); they remain valid until expiry, but every protected
request also rechecks that the account and school are active.

## Protected account routes

- `GET /auth/me` — current active identity.
- `POST /auth/change-password` — requires a bearer access token and
  `{ "currentPassword": "...", "newPassword": "..." }`. The new password must
  be at least 12 characters and no more than 72 UTF-8 bytes. Existing refresh
  sessions are revoked.
- `GET /schools/:schoolId/context` — checks current school status and the
  caller's school authorization, then queries that tenant database. Platform
  super admins cannot access tenant databases through this route.
- `GET /admin/schools` — returns the active schools assigned to the signed-in
  platform admin.

Send access tokens using `Authorization: Bearer <accessToken>`.

## Password recovery

- `POST /auth/platform/forgot-password` — `{ "email": "..." }`.
- `POST /auth/school/forgot-password` — `{ "schoolCode": "...", "email": "..." }`.
- `POST /auth/platform/reset-password` — `{ "token": "...", "newPassword": "..." }`.
- `POST /auth/school/reset-password` — `{ "schoolCode": "...", "token": "...", "newPassword": "..." }`.

Forgot-password requests return a generic `202` response for missing,
inactive, and matching accounts. A configured SMTP transport is required; if
it is absent or email delivery fails, the API reports `503` rather than claiming
the reset email was sent. Reset tokens are random, single-use, hashed at rest,
and expire after 30 minutes by default. Resetting a password revokes all refresh
sessions for that user.

## Rate limits and status codes

Login and refresh requests are limited to 10 attempts per IP per 15 minutes.
Password recovery and reset requests are limited to 5 per IP per hour.
Validation failures return `400`; invalid credentials/tokens return `401`;
unauthorized roles or tenant access return `403`; rate limits return `429`;
unconfigured password recovery returns `503`.

## Super Admin platform API (Phase 04)

Every route below is prefixed with `/api/super-admin`, requires a platform
access token, and is restricted to the `super_admin` role. Paginated list
responses use `{ "items": [], "total": 0, "page": 1, "pageSize": 20 }`.
List endpoints accept `page`, `pageSize` (maximum 100), `q`, and `status`
(`all`, `active`, or `inactive`) where applicable.

- `GET /dashboard` — platform counts, 12-month school registrations, recent
  schools, and recent audit events.
- `GET /admins`, `GET /admins/:adminId` — list/search admins and view an
  admin's school assignments.
- `POST /admins` — `{ "email", "fullName", "password" }`; passwords require at
  least 12 characters and no more than 72 UTF-8 bytes.
- `PATCH /admins/:adminId` — update `email` and/or `fullName`.
- `PATCH /admins/:adminId/status` — `{ "isActive": true|false }`.
- `DELETE /admins/:adminId` — `{ "confirmationEmail": "<current admin email>" }`.
- `GET /schools` — list/search registered schools and assignment counts.
- `POST /schools` — create a school with `{ "name", "adminId", "email?",
  "phone?", "address?", "principal?" }`. The optional `principal` object
  contains `email`, `fullName`, `password`, and optional `phone`. The server
  generates a unique school code, creates a tenant database, runs all tenant
  migrations, optionally creates the first principal, then registers and
  assigns the school in one platform transaction. On failure it drops only
  the tenant database created for that request.
- `PATCH /schools/:schoolId/status` — `{ "isActive": true|false }`.
- `DELETE /schools/:schoolId` — `{ "confirmationCode": "<school code>" }`.
  The service deactivates the school, closes its local tenant pool, drops its
  tenant database, then removes the platform record. If database deletion
  fails, the school remains inactive for a safe retry.
- `GET /assignments`, `POST /assignments` — create with `{ "adminId",
  "schoolId" }`; both records must be active.
- `DELETE /assignments/:schoolId/:adminId` — unassign an admin.
- `GET /settings`, `PATCH /settings` — read/update `{ "maxSchools": number }`.
  The limit cannot be lowered below the current registered school count.
- `GET /audit-logs` — paginated, searchable platform activity.

Platform mutations write audit records in the same transaction as the change,
except for multi-step school deletion, which records start, failure, and
completion events separately. The platform database trigger also enforces the
school limit for future school-registration code paths.

Platform admins can switch between their assigned schools in the admin
workspace. The context request resolves the selected school through the
platform database and checks the assignment before returning a tenant pool
connection status; clients must continue to identify the school on tenant API
requests so authorization and pool selection are repeated server-side.

## School management API (Phases 06–07)

All routes below are prefixed with `/api/schools/:schoolId`, require a bearer
token and resolve the tenant database on every request. Platform admins must
be actively assigned to the school. Mutations are audited in that tenant
database. Principal operations are denied unless the school enables the
corresponding permission in its settings.

- `GET|POST /principals`; `GET|PATCH|DELETE /principals/:userId`;
  `PATCH /principals/:userId/status` — principal CRUD. Creation is available
  to assigned platform admins; `DELETE` deactivates instead of erasing history.
- `GET|POST /teachers`; `GET|PATCH|DELETE /teachers/:userId`;
  `PATCH /teachers/:userId/status` — teacher CRUD and profile management.
  Employee IDs are generated per tenant.
- `GET|POST /students`; `GET|PATCH|DELETE /students/:userId`;
  `PATCH /students/:userId/status` — student CRUD and profile management.
  Admission numbers are generated per tenant, and creation enrolls the student
  in the current academic session and selected class/section in one transaction.
- `GET|PATCH /settings/principal-permissions` — read/update
  `manageTeachers`, `manageStudents`, `manageAcademics`, and
  `manageEnrollments`, `manageFees`, and `manageAnnouncements`. All
  permissions default to `false`.
- `GET|POST /academic-sessions`; `PATCH|DELETE /academic-sessions/:sessionId`;
  `PATCH /academic-sessions/:sessionId/current` — manage school sessions and
  select the current session. A partial unique index permits at most one.
- `GET|POST /classes`; `PATCH|DELETE /classes/:classId`.
- `GET|POST /sections`; `PATCH|DELETE /sections/:sectionId`.
- `GET|POST /subjects`; `PATCH|DELETE /subjects/:subjectId`.
- `GET|POST /teacher-subjects`; `DELETE /teacher-subjects/:assignmentId`.
- `GET|POST /enrollments`; `PATCH /enrollments/:enrollmentId` — create or
  update a student's class, section and enrollment status.
- `GET|POST /timetable`; `PATCH|DELETE /timetable/:timetableEntryId` —
  scheduled teachers must be assigned to that subject and section. Overlapping
  periods for either a section or a teacher are rejected.

User and enrollment lists support `page`, `pageSize` (maximum 100), `q`, and
`status` filters. Academic lists accept `sessionId`, `classId`, and `sectionId`
where relevant. Request payloads use camelCase fields; passwords must be at
least 12 characters and no more than 72 UTF-8 bytes.

## Classroom operations API (Phase 08)

All routes below are prefixed with `/api/schools/:schoolId/classroom`, require
an authenticated school or assigned platform-admin account, and use that
school's tenant database.

- `GET /dashboard` — role-specific attendance, homework, and exam summary.
- `GET /assignments` — teacher-subject-class-section assignments.
- `GET /students` — active students, with pagination and optional `q`,
  `classId`, and `sectionId` filters.
- `GET /attendance` and `GET /attendance/me` — leadership/teacher attendance
  records or the signed-in student's own attendance history.
- `GET|PUT /attendance/sheet` — load/save a section's attendance in bulk.
  Teachers must be assigned to that class and section, and every student must
  have an active enrollment in the current session.
- `GET /teacher-attendance`, `GET /teacher-attendance/me`, and
  `GET|PUT /teacher-attendance/sheet` — leadership monitoring, a teacher's
  own history, and bulk teacher attendance.
- `GET|POST /homework`; `PATCH|DELETE /homework/:homeworkId` — homework CRUD.
  Teachers can only modify homework they own; homework creation requires an
  assigned teacher/subject/class/section.
- `GET|POST /exams`; `PATCH|DELETE /exams/:examId` — exam CRUD. Teachers can
  only modify exams they own and must be assigned to the exam subject/class.
- `GET /marks/sheet?examId=...` and `PUT /exams/:examId/marks` — retrieve and
  bulk-save marks for actively enrolled students. API validation and a database
  trigger reject marks above the exam maximum.
- `GET /results` — leadership results for a selected student;
  `GET /results/me` — the signed-in student's own results and percentages.

Lists accept `page` and `pageSize` (maximum 100). Date filters use
`YYYY-MM-DD`; attendance status values are `present`, `absent`, `late`, or
`excused`, and teacher attendance additionally supports `leave`.

## Fees and financial management API (Phase 09)

All endpoints are prefixed with `/api/schools/:schoolId/fees` and use the
selected school's tenant database. Platform admins can manage assigned
schools; principals need the `manageFees` permission, which is disabled by
default and configured in the admin's Principal permissions page.

- `GET|POST /structures` — list/create a fee structure for an academic
  session, optionally limited to a class. `PATCH|DELETE /structures/:structureId`
  updates or removes a structure; structures with generated fees cannot be
  deleted. Updating a structure does not change already-generated fee amounts.
- `GET /options` — list the academic sessions and classes available for fee
  setup, under the same fee-management authorization.
- `GET /eligible-students?feeStructureId=...` — list actively enrolled
  students eligible for individual fee generation.
- `POST /generate` — generate a fee for one eligible student.
- `POST /generate/class` — generate fees for active students in a specified
  class and structure session.
- `POST /generate/bulk` — generate fees for all eligible active enrollments.
  Generation is idempotent and skips existing student/structure pairs.
- `GET /` — paginated fee records with `status` (`all`, `pending`, `partial`,
  or `paid`), `sessionId`, `classId`, and `q` filters. Status and outstanding
  amounts are derived from the stored due/paid amounts.
- `POST /:feeId/payments` — record a cash, card, bank transfer, online, or
  other payment with an optional transaction reference. Partial and full
  payments are accepted; a payment above the locked outstanding balance is
  rejected. `GET /:feeId/payments` returns that fee's payment history.
- `GET /reports` — total billed, collected, outstanding, and grouped status
  counts/amounts, optionally filtered by session and class.

Monetary inputs allow at most two decimal places. Payment recording locks the
student fee and updates its payment ledger and balance atomically.

## Communication, reports, audit, and school settings API (Phase 10)

All endpoints below are prefixed with `/api/schools/:schoolId` and use the
requested school's tenant database after the platform admin assignment or
school-user relationship is checked.

- `GET /announcements` — paginated list. Principals, teachers, and students
  receive only currently published announcements addressed to their role or
  `all`; admins can also review drafts and expired announcements.
- `POST /announcements`, `PATCH|DELETE /announcements/:announcementId`, and
  `POST /announcements/:announcementId/publish|unpublish` — announcement
  management. Principals require the default-deny `manageAnnouncements`
  permission. Published records must be unpublished before editing/deleting.
  Publishing atomically creates in-app notifications for active accounts in
  the selected audience; unpublishing removes those notifications.
- `GET /notifications/me` — list notifications belonging to the authenticated
  principal, teacher, or student. `PATCH /notifications/:notificationId`
  marks only the caller's notification read/unread; `POST
  /notifications/read-all` marks only the caller's notifications read.
- `GET /reports/options`, `/reports/overview`, `/reports/attendance`,
  `/reports/classes`, and `/reports/academic` — school-level reporting for
  admins and principals. Date ranges use `YYYY-MM-DD` and are limited to 366
  days. Pending fee values in the overview are omitted unless the principal
  has `manageFees`.
- `GET /reports/pending-fees` — class-aggregated outstanding balances; a
  principal requires `manageFees`.
- `GET /audit-logs` — searchable tenant activity, admins only.
- `GET|PATCH /settings` — school contact and regional settings, admins only.
  The update accepts the defined contact, timezone, currency, and date-format
  fields; arbitrary settings keys are not accepted.

Announcement text is rendered as plain text. Notification reads are always
scoped to the authenticated tenant user, and school activity changes are
recorded in the tenant audit log.

To bootstrap the first Super Admin after applying platform migrations, set
`SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_NAME`, and `SUPER_ADMIN_PASSWORD` in the
process environment, then run `npm run db:create-super-admin`. The command
refuses to create another Super Admin once one exists.
