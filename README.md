# Multi-School Management System

A multi-tenant school management platform with a React/Vite client and an
Express/PostgreSQL API. The Supabase deployment model uses one Supabase project
and one PostgreSQL database: platform data lives in `public`, and each school
uses its own `tenant_<school>_<hash>` schema.

## Requirements

- Node.js 20.19+ (Node.js 24 LTS recommended)
- npm 10+
- PostgreSQL 15+ or a Supabase PostgreSQL project

## Configure the database

Copy `server/.env.example` to `server/.env`; never commit credentials.

For Supabase, use the same project/database for both connection URLs and set
`PGDATABASE=postgres` and `PGSSL=true`. Use a direct or session-mode connection
that supports PostgreSQL startup options; transaction-mode poolers are not
compatible with the schema-specific `search_path` used by tenant pools.
Configure `DATABASE_URL` with the dedicated runtime role and
`MIGRATION_DATABASE_URL` with the separate privileged migration role. See
[docs/DATABASE.md](docs/DATABASE.md) for role setup, migration limitations,
and the schema-isolation security boundary.

For local PostgreSQL, the example can use `PGHOST`, `PGPORT`, `PGDATABASE`,
`PGUSER`, and `PGPASSWORD` instead of `DATABASE_URL`. The local migration role
needs permission to create schemas and apply migrations.

Set distinct random `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values (at
least 32 characters each). Configure SMTP settings if Admins or Super Admins
will send password-reset emails.

## Install, migrate, and start

From the repository root:

```sh
npm install
npm run db:migrate:platform
npm run dev
```

The platform migration initializes the central tables and database grants.
New schools are provisioned by a Super Admin through the app; the API creates
the schema, applies tenant migrations, and records the school centrally. The
`db:migrate:tenant` command is for an already registered school code.

The Vite frontend is at <http://localhost:5173>; the Express API is at
<http://localhost:5000>.

## First Super Admin and demo accounts

Set `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_NAME`, and `SUPER_ADMIN_PASSWORD` in the
current terminal session, then run:

```sh
npm run db:create-super-admin
```

The bootstrap command only works while the platform has no Super Admin. Do not
save the password in the repository or a committed environment file.

To create a local demo school and its platform Admin, Principal, Teacher, and
Student accounts:

```sh
ALLOW_DEMO_SEED=1 DEMO_PASSWORD='<local password of 12+ characters>' npm run db:seed:demo
```

PowerShell:

```powershell
$env:ALLOW_DEMO_SEED = '1'
$env:DEMO_PASSWORD = '<local password of 12+ characters>'
npm run db:seed:demo
```

Use the password you supplied for each seeded role. The command prints login
emails and the generated school code, not passwords. Demo seeding is blocked
in production; never use demo accounts in a production environment.

## Build, tests, and backups

```sh
npm test
npm run build
npm run db:backup
```

`npm test` runs the server unit suite; PostgreSQL integration tests are
opt-in. They create and remove uniquely named school schemas and temporary
records, so run them only against an isolated test database/project with
dedicated credentials:

```powershell
$env:SMS_RUN_DATABASE_INTEGRATION_TESTS = '1'
npm run test:database-integration
```

`npm run db:backup` uses `pg_dump` to archive the configured PostgreSQL
database, including the platform and all tenant schemas, and writes a
SHA-256 manifest. It does not schedule, encrypt, retain, or upload archives;
see [docs/DATABASE.md](docs/DATABASE.md) for recovery and off-site retention
requirements.

Production startup requires distinct JWT secrets, an explicit `CLIENT_ORIGIN`
allowlist, separate runtime and migration database roles, and TLS to Supabase.
The server defaults to listening on `0.0.0.0` in production; readiness is
available at `/api/health`.

See [docs/API.md](docs/API.md) for API routes, [docs/RBAC.md](docs/RBAC.md)
for access rules, and [docs/DEVELOPMENT_PHASES.md](docs/DEVELOPMENT_PHASES.md)
for phase status and known limitations.
