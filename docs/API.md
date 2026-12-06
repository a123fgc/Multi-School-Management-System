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
