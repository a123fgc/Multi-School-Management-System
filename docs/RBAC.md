# Role-based access control (Phase 03)

## Role scope

| Role | Authentication scope | Tenant database access |
| --- | --- | --- |
| `super_admin` | Platform | Platform only |
| `admin` | Platform | Only schools assigned in `school_admins` |
| `principal` | One school | Only the school in the signed token |
| `teacher` | One school | Only the school in the signed token |
| `student` | One school | Only the school in the signed token |

Platform and school login endpoints are separate. A platform token cannot be
used as a school refresh token, and a school login only queries the tenant
resolved from an active platform school record. School database names are
validated before a tenant pool is requested.

`authenticate` verifies the access JWT, loads the current user from the
appropriate database, and rejects inactive users or role changes.
`authorize(...roles)` enforces route role lists. `tenantResolver` additionally
checks the active school record and, for admins, a live school assignment before
attaching a tenant pool. `super_admin` is deliberately denied tenant database
access.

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
assignment and student self-record restrictions remain enforced by the
corresponding classroom endpoints as those later-phase APIs are added.
