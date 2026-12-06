# Multi-School Management System

A multi-tenant school management platform developed in 12 sequential phases.
Phases 01 and 02 establish the development environment, PostgreSQL platform
and tenant databases, and migration tooling. Phase 03 adds the authentication
API and authorization middleware. Phase 04 adds the Super Admin panel and
platform management APIs. Tenant provisioning remains part of Phase 05.

## Requirements

- Node.js 20.19+ (Node.js 24 LTS recommended)
- npm 10+
- PostgreSQL 15+

## Local setup

1. Create a PostgreSQL role allowed to create the platform and school databases
   (for local development only):

   ```sql
   CREATE ROLE sms_app LOGIN PASSWORD 'replace-with-a-local-password' CREATEDB;
   ```

2. Copy `server/.env.example` to `server/.env` and set `PGUSER` and
   `PGPASSWORD` to the PostgreSQL role credentials. Alternatively, set
   `DATABASE_URL`. Set separate random `JWT_ACCESS_SECRET` and
   `JWT_REFRESH_SECRET` values (at least 32 characters each); SMTP settings are
   required for password recovery.
3. Copy `client/.env.example` to `client/.env` if the API is not at its default
   `http://localhost:5000/api`.
4. From the project root, install dependencies and apply the platform
   migrations (this creates `sms_platform` if it does not exist):

   ```sh
   npm install
   npm run db:migrate:platform
   ```

5. Set `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_NAME`, and `SUPER_ADMIN_PASSWORD` in
   the current terminal session, then create the initial platform account:

   ```sh
   npm run db:create-super-admin
   ```

   The bootstrap command only works while the platform has no Super Admin.
   Do not save the password in the repository or a committed environment file.

6. Create/migrate an individual tenant database and start both services:

   ```sh
   npm run db:migrate:tenant -- --school-code NORTH-01
   npm run dev
   ```

The Vite frontend is at <http://localhost:5173>; the Express API is at
<http://localhost:5000>.

## Run services independently

```sh
npm run dev:server
npm run dev:client
```

`npm run build` creates the frontend production build. `npm test` runs the
server's automated tests. See [docs/API.md](docs/API.md) for the Phase 03
authentication and Phase 04 Super Admin APIs, [docs/RBAC.md](docs/RBAC.md) for
access rules, and
[docs/DATABASE.md](docs/DATABASE.md) for migration and database test instructions.

## Health check

`GET /api/health` executes `SELECT 1` against PostgreSQL. It returns HTTP 200
with `status: "ok"` and `database.status: "connected"` when the database is
reachable; otherwise it returns HTTP 503 with a degraded status. The frontend
uses this endpoint to display actual API and database connectivity.

## Development roadmap

See [docs/DEVELOPMENT_PHASES.md](docs/DEVELOPMENT_PHASES.md) for phase status,
delivered features, test evidence, known issues, and the next phase.
