# Role-based access control (Phase 03)

## Role scope

| Role | Authentication scope | Tenant schema access through the API |
| --- | --- | --- |
| `super_admin` | Platform | Platform only |
| `admin` | Platform | Only schools assigned in `school_admins` |
| `principal` | One school | Only the school in the signed token |
| `teacher` | One school | Only the school in the signed token |
| `student` | One school | Only the school in the signed token |

All roles use one login endpoint. The platform identity registry resolves the
role and school association; a client cannot select them. Tenant schema names
are validated before a tenant pool is requested.

`authenticate` verifies the access JWT, loads the current user from the
central identity registry, and rejects inactive users or role changes.
`authorize(...roles)` enforces route role lists. `tenantResolver` additionally
checks the active school record and, for admins, a live school assignment before
attaching a tenant pool. `super_admin` is deliberately denied tenant API access.

The Supabase model is schema-per-school within one PostgreSQL database, not
physical database isolation. The shared runtime role can access registered
tenant schemas; see [DATABASE.md](DATABASE.md) for the RLS boundary and its
SQL-injection limitation.

## Token invalidation

Refresh JWTs are stored as SHA-256 hashes and rotated transactionally. Reuse
of a revoked refresh token revokes its family. Logout, password change, and
password reset revoke refresh sessions. Access JWTs are short-lived and every
request checks account activation; school access also checks current school
activation in the tenant resolver.

School-management endpoints select a tenant pool only after the resolver has
validated the active school and the platform-admin assignment. Principal
operations are additionally gated by the per-school `manageTeachers`,
`manageStudents`, `manageAcademics`, and `manageEnrollments` settings, which
default to deny and can be changed by the school admin. Teacher class/subject
assignment and student self-record restrictions are enforced by the
corresponding classroom endpoints.
