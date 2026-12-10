# Database architecture

## Supabase model

The supported Supabase setup is one Supabase project and one PostgreSQL
database. Platform records are in `public`; each school has a distinct schema
named `tenant_<normalized-school-code>_<sha256-suffix>`. The suffix prevents
different school codes that normalize to the same slug from colliding.
`schools.schema_name` is the authoritative mapping from a school identity to
its schema.

This is logical schema separation, not the physical isolation of separate
databases. The application connects with a shared runtime role that is granted
access to registered schemas. Tenant pools set a schema-specific `search_path`
and `app.tenant_schema`; row-level security policies are also enabled on tenant
tables. These policies are defense in depth, not a hard boundary against a
compromised runtime role or SQL injection: PostgreSQL custom settings and
`search_path` are mutable by that role, and schema access is shared. Do not
represent this configuration as equivalent to per-school database credentials
or claim it prevents every cross-tenant database query. If that threat model is
required, use separate databases/credentials or introduce a separately
reviewed database-enforced tenant identity design.

## Supabase connection configuration

Copy `server/.env.example` to `server/.env` and keep it out of source control.
Configure:

- `PGDATABASE=postgres` for the standard Supabase database.
- `DATABASE_URL` with a dedicated runtime login role.
- `MIGRATION_DATABASE_URL` with a separate privileged role used only by
  migration/provisioning scripts and school creation/deletion.
- `RUNTIME_DATABASE_ROLE` to the exact login role used in `DATABASE_URL`.
- `PGSSL=true`.

Create the runtime login in the Supabase SQL editor using a unique password
stored only in your secret manager:

```sql
CREATE ROLE sms_runtime LOGIN PASSWORD 'replace-with-a-generated-secret'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
GRANT CONNECT ON DATABASE postgres TO sms_runtime;
```

Set `RUNTIME_DATABASE_ROLE=sms_runtime` and use this role in `DATABASE_URL`.
Keep the Supabase `postgres` credentials in `MIGRATION_DATABASE_URL` only.
Do not run the SQL snippet with the placeholder password.

Use the Supabase direct connection or a session-mode pooler that preserves
startup connection options. Tenant pools need PostgreSQL startup options for
`search_path` and `app.tenant_schema`; transaction-mode poolers do not
reliably preserve those session settings and are not supported by this setup.
Keep the runtime role non-superuser, non-owner of tenant schemas, and
`NOBYPASSRLS`. Production startup checks that it does not have superuser or
`BYPASSRLS` privileges.

The platform migration command applies the grants needed by the application
runtime role. Do not use the privileged migration URL as the API's
`DATABASE_URL`. Restrict access to both URLs, rotate credentials if exposed,
and never put them in the client environment.

For local PostgreSQL, the fallback variables are `PGHOST`, `PGPORT`,
`PGDATABASE`, `PGUSER`, `PGPASSWORD`, and `PGSSL`. The local migration role
must be able to create and alter schemas, tables, functions, and triggers.

## Migrations and school provisioning

Platform migration files are in `database/platform/`; tenant migration files
are in `database/tenant/`. The migration runner applies SQL files in lexical
order, records filenames and SHA-256 checksums in `_migrations`, and uses a
PostgreSQL advisory lock. Editing an applied migration is rejected; add a
numbered migration instead.

Run platform migrations from the repository root:

```sh
npm run db:migrate:platform
```

Super Admin school creation provisions the tenant schema, applies tenant
migrations, grants runtime access, and then registers the school and admin
assignment in the platform transaction. Optional initial principal creation
happens after the school is registered, so its identity can be synchronized to
the platform identity registry.

For an existing, registered school, run tenant migrations with its school
code:

```sh
npm run db:migrate:tenant -- --school-code NORTH-01
```

The command refuses unknown or inactive school codes. It does not register a
school by itself.

Migration `007_convert_school_database_to_schema.sql` refuses to run if the
platform already contains schools from the prior separate-database model.
There is no automatic export/import migration for existing tenant databases.
Back up the old installation, plan and test a deliberate tenant-data export
and schema import, and only then apply the schema-model migration. Existing
duplicate email addresses across schools also conflict with the global
case-insensitive email identity index and must be resolved first.

## Authentication and identity

One login endpoint accepts only email and password. The backend resolves the
account's role and school association through `public.auth_identities`; the
client cannot select a role, scope, or school during login. Platform and tenant
user-table triggers maintain the central identity registry. Refresh and
password-reset tokens are centrally stored as hashes.

Only Admins and Super Admins can initiate password resets for managed accounts.
Admins are restricted to users in schools assigned to them. Students and
other school users do not have a self-service forgot-password flow.

## Backups and recovery

Run the backup command with `pg_dump` installed and a working migration/admin
connection:

```sh
npm run db:backup
```

It creates one PostgreSQL custom-format archive of the configured database,
which contains `public` and all tenant schemas, plus a `manifest.json` with a
SHA-256 checksum. Output is written to a timestamped directory under
`server/backups/` or `BACKUP_DIR`. The script does not schedule, encrypt,
retain, or upload archives. Configure encrypted off-host storage, access
controls, retention, alerting, and restore drills separately. Do not commit
backup archives.

For recovery, stop API writers and restore a verified archive to a newly
created, empty database:

```sh
pg_restore --no-owner --no-privileges --dbname <target-database> <archive.dump>
```

Verify the manifest checksum before restore, then run the health check and
tenant-isolation smoke tests before resuming traffic. Do not restore over a
live database or use `--clean` without an approved recovery plan. Protect
archives as sensitive school records and verify recovery objectives through
scheduled drills.

## Integration testing

Unit tests for schema validation, migration ordering/checksums/rollback,
provisioning, and pool eviction run with `npm test`.

The opt-in PostgreSQL suite creates temporary schemas and platform records,
applies migrations, checks RLS configuration and ordinary query routing, and
then removes only the uniquely named fixture schemas/records. It requires the
same runtime and migration-role setup as the app and must only be run against
an isolated local database or dedicated Supabase test project:

```powershell
$env:SMS_RUN_DATABASE_INTEGRATION_TESTS = '1'
npm run test:database-integration
```

The tests do not create or drop databases. Still, they write to the configured
database and create/drop schemas; never point them at production or a shared
team database.

## Demo data

Demo seeding is opt-in and disabled in production:

```powershell
$env:ALLOW_DEMO_SEED = '1'
$env:DEMO_PASSWORD = '<local-only password of 12+ characters>'
npm run db:seed:demo
```

An active Super Admin and migrated platform schema are required. The script
creates/reuses the demo school and role-specific accounts; it refuses to
reactivate inactive accounts or schools. It prints the school code and account
emails, never the password. Use demo accounts only in an isolated
non-production environment.
