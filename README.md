# Multi-School Management System

A multi-tenant school management platform developed in 12 sequential phases. The
current implementation scope is **Phase 01 — Project Foundation**; later
application features are intentionally not included yet.

## Requirements

- Node.js 20.19+ (Node.js 24 LTS recommended)
- npm 10+
- PostgreSQL 15+

## Local setup

1. Create a PostgreSQL database for the platform (migrations are introduced in
   Phase 02):

   ```sql
   CREATE DATABASE sms_platform;
   ```

2. Copy `server/.env.example` to `server/.env` and set `PGUSER` and
   `PGPASSWORD` to a PostgreSQL role that can connect to `sms_platform`.
   Alternatively, set `DATABASE_URL`.
3. Copy `client/.env.example` to `client/.env` if the API is not at its default
   `http://localhost:5000/api`.
4. From the project root, install dependencies and start both services:

   ```sh
   npm install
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
server's automated tests.

## Health check

`GET /api/health` executes `SELECT 1` against PostgreSQL. It returns HTTP 200
with `status: "ok"` and `database.status: "connected"` when the database is
reachable; otherwise it returns HTTP 503 with a degraded status. The frontend
uses this endpoint to display actual API and database connectivity.

## Development roadmap

See [docs/DEVELOPMENT_PHASES.md](docs/DEVELOPMENT_PHASES.md) for phase status,
delivered features, test evidence, known issues, and the next phase.
