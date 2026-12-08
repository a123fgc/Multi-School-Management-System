# Database architecture

The platform and each school use separate PostgreSQL databases:

- Platform database: `sms_platform` (override with `PGDATABASE`).
- Tenant databases: `sms_school_<school-code>`, with school codes normalized
  to lowercase and hyphens preserved.

Platform migration files live in `database/platform/`; tenant migration files
live in `database/tenant/`. Each database records applied migration filenames,
SHA-256 checksums, and timestamps in its own `_migrations` table. Migrations
run in lexical filename order, each in its own transaction while holding a
PostgreSQL advisory lock. Editing an applied migration is rejected; add a new
numbered migration instead.

## Provision and migrate

Set `PGUSER`/`PGPASSWORD` (or `DATABASE_URL`) in `server/.env`. The role must
connect to `PGADMIN_DATABASE` (default `postgres`) and have the PostgreSQL
`CREATEDB` privilege. Use a dedicated migration/provisioning role in deployed
environments.

From the repository root:

```sh
npm run db:migrate:platform
npm run db:migrate:tenant -- --school-code NORTH-01
```

The platform command creates the configured platform database when missing and
applies its migrations. The tenant command validates the school code, creates
the corresponding tenant database if needed, and applies all tenant
migrations. Both commands can be rerun safely.

Tenant database names are checked against the `sms_school_` naming convention
before connecting or issuing a database-creation statement. PostgreSQL does
not permit parameters for database identifiers, so the identifier is validated
and quoted before use; catalog lookups and migration values are parameterized.

## Tenant connection pools

`TenantPoolManager` creates pools on demand, caps the pool count with
`TENANT_POOL_MAX`, evicts least-recently-used pools only when no clients are
checked out, and reaps expired idle pools after
`TENANT_POOL_IDLE_TIMEOUT_MS`. `close()` clears its timer and awaits cleanup of
all pools. The regular PostgreSQL pool settings are configurable with
`PGPOOL_MAX`, `PGIDLE_TIMEOUT_MS`, and `PGCONNECTION_TIMEOUT_MS`.

## Schema overview

Platform migrations create platform users, schools, admin-school assignments,
platform audit logs, refresh/password-reset token records, and the platform
settings singleton. Migration `006` adds a transactional school-count trigger
that enforces `platform_settings.max_schools` for every school insert. Tenant
migrations create user accounts and profiles, refresh/password-reset token
records, academic sessions, classes, sections, subjects and assignments,
enrollments, attendance, timetables, homework, examinations and marks, fees
and payments, announcements, notifications, settings, and tenant audit logs.
Tenant migration `019` adds local employee/admission ID sequences and secure
default principal permissions. School-management operations use tenant-local
transactions; account removal is deactivation, and referenced academic records
are protected from deletion. Tenant migration `020` adds classroom query
indexes and database triggers that prevent marks from exceeding an exam's
maximum or lowering an exam maximum below marks already awarded.
Tenant migration `021` snapshots the academic session and class on each
generated student fee, backfills those fields for existing records, and adds
the default-deny `manageFees` principal permission.
Tenant migration `022` links announcement notifications to their source,
adds audit actor attribution for platform admins, indexes common reporting and
audit filters, and adds the default-deny `manageAnnouncements` principal
permission. Announcement publication and notification fanout run in one
tenant transaction; notification reads are filtered by the authenticated
tenant user ID. Tenant report queries use only the selected tenant pool.

School deletion is a Super Admin operation. It first deactivates the platform
record, closes the local tenant pool, drops the validated tenant database name
using PostgreSQL `DROP DATABASE ... WITH (FORCE)`, and then deletes the platform
record. The configured administration role must have permission to drop the
tenant database. A database-drop failure leaves the school inactive and
audited so an operator can fix the cause and retry.

School creation is also a Super Admin operation. The API generates a
collision-resistant code from the school name, provisions a fresh tenant
database, runs the tenant migrations, and optionally creates the first
principal. It then inserts the platform school, admin assignment, and audit
record in one platform transaction. Provisioning is serialized by database
name; on failure the API closes its temporary tenant pool and drops only the
database it created. If cleanup itself fails, the API reports that explicitly
so an operator can remove the orphaned database safely.

Platform admins can list their active assignments and open a school context.
The context resolver rechecks the assignment and school status against the
platform database before selecting the corresponding tenant pool.

## Database verification

Unit tests for name validation, migration ordering/checksums/rollback,
provisioning, and pool eviction run with `npm test`.

To create two temporary school databases, apply tenant migrations, verify the
tables, and prove a setting written to one tenant is absent from the other:

1. Configure a local PostgreSQL role with `CREATEDB` and database connection
   values in `server/.env`.
2. Set `SMS_RUN_DATABASE_INTEGRATION_TESTS=1` in `server/.env`.
3. Run `npm run test:database-integration`. This also creates isolated
   teacher/student, academic, enrollment, timetable, attendance, homework,
   examination, fee/payment, announcement, and notification records in
   temporary tenant databases and verifies tenant isolation, financial
   balances, and audience/recipient scoping.

The integration test uses random, test-prefixed database names and drops those
databases after the test. Do not point test credentials at production.

To migrate an existing tenant, run from `server/`:
`npm run db:migrate:tenant -- --school-code SCHOOL_CODE`. The tenant migration
runner requires an explicit school code; new school databases receive the
current tenant migrations during provisioning.
