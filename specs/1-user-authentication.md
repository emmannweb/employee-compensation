# User Authentication and Authorization

## Purpose

Plan authenticated access to API resources using Zitadel as the OIDC token issuer and role-based authorization. Each permission uses the canonical `resource:action` name format (for example,
`employees:read`).

This is a proposal for review, not an implementation. The application currently has no user or authorization model. It is a NestJS API using PostgreSQL/TypeORM, with Swagger UI and Docker Compose for
local PostgreSQL.

## Goals

- Authenticate callers and establish a stable user identity.
- Require explicit permission for protected operations and deny access by default.
- Make user-role and role-permission administration auditable and safe to change.
- Make permission changes effective on the next authorization check.
- Document authentication requirements and expected `401`/`403` responses in Swagger.
- Preserve employee data isolation if users should only access records in their scope.

## Recommended design

### Authentication and identity

Use Zitadel as the selected OIDC provider for issuing access tokens. Keep the API integration standards-based and configuration-driven (issuer, API audience, and discovery/JWKS configuration) so an
enterprise deployment can point to its approved OIDC issuer without changing business or domain code. The API validates access tokens; it does not issue production tokens or use an OIDC ID token as an
API access token.

Implement token verification with `jose`: resolve trusted signing keys from the issuer's trusted discovery/JWKS configuration, and verify the signature, exact issuer, expected API audience,
expiry/not-before, required claims, and a configured allowlist of signing algorithms. Never use a key URL supplied by the untrusted JWT header or choose the allowed algorithm from that header.
Validate configuration at startup and fail startup on missing or malformed required settings. Do not log raw tokens. Configure Zitadel to issue JWT access tokens for this API; if the selected token
format is opaque rather than JWT, signature/JWKS verification is not applicable and an introspection-based design would be needed instead.

On the first successfully verified login, create a local user record keyed by the unique `(oidc_issuer, oidc_subject)` pair. Email is optional, mutable profile data, and must not be used as the
identity key or for automatic account linking. The new local account has no role and therefore no resource permissions until an administrator assigns one. Disabled local users are denied even if their
OIDC token is valid. The API does not provision or manage credentials at Zitadel.

Automated tests should use controlled test keys/JWKS fixtures or a stubbed token verifier. Local end-to-end tests may use Zitadel test/development configuration; production credentials and signing
keys must never be committed.

### Authorization model

- Assign exactly one role to a user (nullable until assigned). Roles grant permissions. A permission is a unique, normalized `resource:action` identifier, such as `employees:read`, `employees:create`,
  or `compensation:update`.
- Define a registry of supported permissions in application code and associate each endpoint with its required permission. A database assignment must not create an unimplemented or implicitly powerful
  permission.
- Require an explicit permission for every protected route; default to deny. Authentication without sufficient permission returns `403`; missing or invalid authentication returns `401`.
- Keep record-level checks separate from permission checks. Where a permission alone is insufficient (for example, access to only a permitted department), add an explicit policy/ownership check in the
  use case or authorization policy layer.
- Do not accept permissions supplied by request bodies, query parameters, or untrusted token claims as proof of authorization.

### Suggested persistence

Use reviewed TypeORM migrations (not schema synchronization) for authorization tables. A starting model is:

- `users`: local ID, OIDC issuer, OIDC subject, nullable `role_id`, optional `employee_id`, active/disabled status, and timestamps. Enforce uniqueness on `(oidc_issuer, oidc_subject)`. `employee_id`
  is a nullable link only if the product needs to associate an API user with an employee; users and employees are separate concepts.
- `roles`: stable unique name, description, active/disabled status, `permissions_version`, and timestamps.
- `permissions`: canonical permission code as a stable key (for example, `compensation:update`) plus description.
- `role_permissions`: `role_id` and `permission_code`, with a composite primary key and foreign keys to `roles` and `permissions`. This is the many-to-many relationship: one role contains many
  permissions, and one permission can be granted to many roles.
- `access_audit_log`: administrator/actor, action, affected user or role, changed permission/role assignment, timestamp, and request/correlation ID. Never record credentials or bearer tokens.

The core relationships are:

```mermaid
erDiagram
    ROLES ||--o{ USERS : assigned_to
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : included_in
    USERS {
        uuid id PK
        string oidc_issuer
        string oidc_subject
        uuid role_id FK
        string status
    }
    ROLES {
        uuid id PK
        string name UK
        string status
        bigint permissions_version
    }
    PERMISSIONS {
        string code PK
        string description
    }
    ROLE_PERMISSIONS {
        uuid role_id PK, FK
        string permission_code PK, FK
    }
```

The user-to-role relationship is many-users-to-one-role, represented directly by `users.role_id`; it does not need a `user_roles` table. The role-to-permission relationship is many-to-many and needs
`role_permissions`. Do not add a `user_permissions` table in this design: effective access is derived from the user's one active role and that role's active permissions. Changing a role's permissions
affects every user assigned that role.

Keep the supported permission catalog in application code and seed/validate its database rows with reviewed migrations or an idempotent seed. Role administration may assign only registered permission
codes; it must not invent arbitrary permission strings.

### Clean Architecture and NestJS boundaries

Keep authentication and authorization as separate concerns within this one initiative. Follow the existing layered project structure and dependency direction:

- **Domain:** authorization concepts and policies that do not depend on NestJS, `jose`, TypeORM, or Redis. Keep framework and provider types out.
- **Application:** use cases for verifying/resolving a caller, retrieving effective permissions, assigning a user's role, and changing a role's permissions. Depend on application ports for token
  verification and persistence; keep transaction and post-commit behavior explicit.
- **Presentation:** NestJS guards, `@RequirePermissions(...)` decorator, controllers, and request principal mapping. Guards call application services; they do not query TypeORM or Redis directly.
- **Infrastructure:** `jose` token-verifier adapter, TypeORM entities and repository adapters, migrations, and Redis cache adapter.

In this repository, a practical mapping is domain authorization types and repository contracts alongside the existing domain entities/tokens, use cases under `src/application/use-cases`,
guards/controllers under `src/presentation`, and OIDC/TypeORM adapters under `src/infrastructure`. Keep the `jose` dependency and provider-specific claim parsing out of domain and application business
rules.

Possible Nest modules are `AuthModule`, `AuthorizationModule`, and `UsersModule`, but their wiring should avoid circular dependencies and keep controller/guard adapters separate from application
contracts. User endpoints may include `GET /users/me` and administrator-only user lookup, role assignment, and role permission-management endpoints. Do not allow users to assign a role to themselves;
audit administrative changes.

For example, the authorization metadata can be applied at a controller or route level. This illustrates the pattern; it is not an existing project endpoint:

```ts
@Controller('orders')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class OrdersController {
  @Post(':id/refund')
  @RequirePermissions(Permission.ORDERS_REFUND)
  refundOrder(@Param('id') id: string) {
    return { orderId: id, status: 'refund_initiated' };
  }
}
```

In this example, `JwtAuthGuard` validates the Zitadel-issued access token and resolves the local user. `PermissionsGuard` checks that user's role grants `orders:refund`. Guards/decorators are NestJS
presentation adapters; token verification and permission lookup are delegated to application ports/use cases. Choose either global guards with explicit public-route metadata or controller/route-scoped
guards, and ensure every protected route is covered without accidentally registering duplicate checks.

### Request enforcement

1. Validate the caller's access token in an authentication guard and attach a typed principal containing the local user ID and stable external identity.
2. Mark public routes explicitly; protect all other routes by default.
3. Declare endpoint requirements with a typed permission decorator and enforce them through an authorization guard/policy service.
4. Read the user's active status, current role, and that role's permission version from the PostgreSQL primary. Load the role's permissions from Redis using the role ID and version, or load them from
   PostgreSQL on a cache miss; deny if the user is inactive, has no active role, lacks the required permission, or cannot be resolved.
5. Perform resource-specific ownership/scope checks before returning or modifying employee and compensation data.

Keep authentication and authorization checks independent of controller business logic where possible, and do not treat a hidden Swagger operation as protection.

## Permission cache, refresh, and revocation

PostgreSQL is authoritative. Redis caches each role's permission set, not tokens or authorization decisions. Every protected request reads the user's active status and current `role_id` from the
PostgreSQL primary. It also reads the role's `permissions_version` from PostgreSQL and uses a versioned key such as `authz:role:{roleId}:permissions:v{permissionsVersion}`. A cache entry from an older
version can therefore never grant or deny access after a committed role permission change.

PostgreSQL and Redis are not updated atomically and do not need a distributed transaction. The database transaction commits first; the application then invalidates the old Redis version and eagerly
builds the new version. The version check and PostgreSQL fallback keep authorization correct during the short refresh window.

Use cache-aside loading on a miss: load the registered permissions for that role from PostgreSQL, populate Redis, and evaluate the required permission. After a cache entry expires, the next
authorization check reloads the current permissions from PostgreSQL and repopulates Redis. Set a maximum TTL of **300 seconds (5 minutes)** for role-permission cache entries. The TTL bounds
storage/recovery of obsolete entries; it is not the revocation delay. It may be configured lower, but not higher. Do not put tokens or unnecessary personal data in cache keys or values.

### Administrator change flow

1. In one PostgreSQL transaction, update `users.role_id` for a user-role assignment, or update `role_permissions` and increment that role's `permissions_version` for a role permission change.
   Initialize the version to `1` and increment it atomically only when the permission set changes. Write the corresponding audit record in the same transaction. Record a cache-refresh event in a
   durable outbox in that transaction for recovery if Redis is unavailable; reuse the existing outbox only if its event handling supports this purpose.
2. Commit the transaction.
3. Immediately after commit, invalidate/delete the old versioned Redis key, then synchronously load the committed permission set for the affected role and write it under its current versioned key with
   the configured TTL. For a user-role assignment, warm the assigned role's current permission key. Await the Redis acknowledgement before returning ordinary success to the administrator.
4. Mark the refresh event complete. If the synchronous refresh fails, leave the durable event pending for retry and return an explicit outcome that says the database change committed but cache refresh
   is pending; do not imply the transaction rolled back or return an unqualified success.

The versioned key also handles concurrent requests safely: a request that began before the transaction commits may finish with the old version or repopulate the old key, but after commit new
authorization checks read the new version from PostgreSQL and cannot use an old Redis key. If Redis is unavailable, authorization falls back to PostgreSQL; if PostgreSQL is unavailable (so the current
user role/version cannot be checked), fail closed. A retry worker should process pending refresh events, and refresh operations must be idempotent. Do not rely on Redis Pub/Sub alone for durable
recovery or use `KEYS` scans for invalidation.

Role assignment does not require a new login or permission claims in a token. The next protected API request resolves the user's current role from PostgreSQL and uses that role's current Redis
permission entry (or repopulates it from the database). An already-running request authorized before the administrator's transaction commits may complete; revocation does not cancel in-flight work.

### Docker Compose

Add Redis to Docker Compose for development and integration tests with a pinned image, health check, environment-based connection settings, and no public network exposure by default. Treat it as
disposable cache state; production Redis needs separate operational design, and Compose is not a production high-availability strategy.

## Swagger / OpenAPI

Update Swagger to describe bearer-token authentication using an OpenAPI security scheme, and annotate protected operations with the applicable security requirement. Document expected `401` and `403`
responses and the permission required by each operation where the tooling supports it.

Swagger UI may allow a developer to enter a bearer token for trying requests, but Swagger metadata does **not** validate credentials or grant access. Runtime token validation and NestJS
guards/policies must enforce access regardless of whether a request came from Swagger UI, another client, or direct HTTP. Never place a real token in the published OpenAPI document.

## Implementation steps and objectives

### Step 1 — Confirm product and security decisions

**Objective:** Fix identity, onboarding, access, and data-scope rules before implementation.

- Configure Zitadel as the initial OIDC issuer. Record issuer, API audience, and discovery/JWKS settings as deployment configuration so another enterprise OIDC provider can be selected without
  changing domain/application code.
- Approve just-in-time local user creation on first valid login. New users have no role and therefore no resource permissions until an administrator assigns one.
- Decide whether local user records need an optional link to an employee record; do not assume every employee is an API user or put OIDC identity fields on the employee aggregate.
- Confirm user and role active/disabled behavior, permission catalog, initial role definitions, and whether resource ownership/department rules apply.
- Define "immediate" as effective on the next authorization check after the administrator's database transaction commits. A request already authorized before commit may complete.
- Decide administrator eligibility and audit requirements.

**Exit criteria:** Zitadel configuration contract, onboarding policy, role and permission matrix, protected-route map, and revocation semantics are approved.

### Step 2 — Add domain and application authorization contracts

**Objective:** Define auth and authorization behavior without coupling core policies to NestJS, `jose`, TypeORM, or Redis.

- Define the supported permission codes in application/domain code, preserving the `resource:action` format.
- Define ports for token verification and user/role/permission persistence.
- Define use cases for resolving an authenticated identity, loading effective permissions, assigning a role to a user, and updating a role's permissions.
- Keep compensation-specific decisions (such as manager scope, salary-band constraints, and self-approval) in the relevant use cases/domain policies, not in a generic permission guard.

**Exit criteria:** Application contracts express the required behavior and can be unit-tested without NestJS or infrastructure dependencies.

### Step 3 — Persist users, roles, and permissions

**Objective:** Store identity mapping and role-based grants with relational integrity.

- Add TypeORM entities and reviewed migrations for `users`, `roles`, `permissions`, `role_permissions`, and the access audit log.
- Put nullable `role_id` on `users` (one role per user); add unique `(oidc_issuer, oidc_subject)` and an optional employee foreign key only if approved in Step 1.
- Add `permissions_version` to `roles` (initial value `1`); make `(role_id, permission_code)` the `role_permissions` composite key and enforce foreign keys and active-status rules.
- Seed the initial permission catalog and least-privilege roles idempotently.
- Record user-role changes and role-permission changes with actor, target, timestamp, and request ID in the same transaction as each change where feasible.
- Do not expose unaudited or self-service role/permission assignment.

**Exit criteria:** Fresh migrations and repeatable seeds create the approved schema; duplicate, unknown, and invalid assignments are rejected.

### Step 4 — Verify Zitadel tokens and resolve local users

**Objective:** Authenticate the request and map external identity to an active local account.

- Implement the application token-verification port with an infrastructure adapter using `jose`, remote JWKS, explicit issuer/audience, required claims, and an allowlisted algorithm.
- Validate required OIDC settings at startup. Configure JWKS refresh/rotation behavior and bounded network timeouts.
- Add a presentation `JwtAuthGuard` that extracts bearer tokens and delegates verification/resolution to application services; attach a typed local principal to the request.
- Create the local user on first verified login using `(issuer, subject)` with a uniqueness-safe transaction. Do not silently link accounts by email.
- Return `401` for missing/invalid tokens. A disabled local user receives `403`; an authenticated user with no role is resolved successfully but receives `403` from the permission guard on protected
  routes.

**Exit criteria:** Valid Zitadel access tokens resolve to the correct local principal; invalid signature, wrong issuer/audience, expired/not-yet-valid tokens, unsupported algorithms, and disabled
accounts are denied.

### Step 5 — Enforce permissions and add audited administration

**Objective:** Check permissions server-side and let authorized administrators manage access safely.

- Add `@RequirePermissions(...)` and a presentation `PermissionsGuard` using typed permission constants.
- Read the active user's role and current `permissions_version` from the PostgreSQL primary on each authorization check. Load the role's permission set from the matching versioned Redis key, or from
  PostgreSQL on a cache miss; deny by default when route metadata, user, role, or required permission is absent.
- Select global guards plus explicit public metadata or scoped controller guards; ensure every protected endpoint is covered exactly once.
- Protect employee and compensation routes with the approved permission codes.
- Add administrator-only endpoints/use cases for user role assignment and role permission changes. Protect these with permissions of their own and audit each successful change.
- In a transaction, persist each role-permission change, increment `permissions_version` only when the permission set changes, write the audit record, and enqueue a durable cache-refresh event. After
  commit, invalidate the old versioned key, synchronously populate the new versioned Redis entry, and await acknowledgement before returning ordinary success. Warm the assigned role's permission entry
  after a user-role assignment.
- If Redis refresh fails after the database commit, preserve the pending refresh event for retry and clearly report that the database change committed but cache refresh is pending. Authorization must
  still use the new database version and fall back to PostgreSQL rather than use a stale cache entry.
- Apply record-level ownership/department policies in the relevant use case when required; a general `employees:read` grant alone may not establish record scope.
- Read authorization state from the primary database, not a lagging replica, to preserve the agreed next-check revocation behavior.

**Exit criteria:** Requests return `401` for unauthenticated callers, `403` for authenticated callers without a role/grant, and proceed only when the required permission and any resource-level policy
pass. A committed admin change affects the next authorization check.

### Step 6 — Update Swagger, tests, and local development

**Objective:** Document and verify the end-to-end security behavior.

- Add the OpenAPI bearer scheme and annotate protected operations with `401`/`403` responses; document permissions without placing real tokens in Swagger.
- Add unit tests for token-verifier adapter behavior, identity resolution, permission evaluation, and compensation-specific policies.
- Add API/e2e tests for first login without a role, role assignment, allowed and denied routes, invalid tokens, disabled users, and permission changes taking effect on the next request.
- Add cache tests for versioned keys, TTL expiry followed by cache-aside reload, the 300-second maximum TTL, synchronous post-commit refresh, concurrent stale-fill races, Redis failure/fallback, and
  durable refresh retries.
- Use test keys/JWKS fixtures or a stub token-verifier port in automated tests; add optional Zitadel-backed local e2e tests for real JWKS behavior/key rotation.
- Document Zitadel app/client setup, API audience, required environment variables, local startup, migrations, and test commands.
- Add Redis to the local Compose stack and document its connection settings and health check.

**Exit criteria:** Tests demonstrate correct authentication, deny-by-default authorization, immediate next-check changes, post-commit cache refresh, refresh recovery, and accurate Swagger
documentation. The local Compose workflow starts PostgreSQL and Redis successfully.

## Initial permission examples

| Permission            | Intended operation                                                      |
| --------------------- | ----------------------------------------------------------------------- |
| `employees:read`      | List and view employee records, subject to any record-scope policy      |
| `employees:create`    | Create an employee                                                      |
| `compensation:update` | Add or update employee compensation                                     |
| `users:read`          | View users and their assigned roles                                     |
| `users:manage`        | Provision/deactivate users and assign roles, subject to audit           |
| `roles:read`          | View roles and their permissions                                        |
| `roles:manage`        | Create/update roles and assign registered permissions, subject to audit |

The final catalog and role matrix must be approved before Step 2. Avoid a broad `*:admin` permission unless its scope and risk are explicitly justified.

## Acceptance criteria

- Every non-public endpoint has an explicit authentication and permission policy.
- Authorization is enforced in the API, not only in Swagger or the client.
- Roles grant only registered permissions; unrecognized requirements and absent grants fail closed.
- User-role and role-permission changes are audited; role-permission changes refresh Redis after commit, and every subsequent authorization check uses the committed role and permission version.
- PostgreSQL is the source of truth; stale Redis versions cannot be used after a committed permission update, and cache failure falls back to PostgreSQL.
- Role-permission cache entries have a TTL no greater than 300 seconds.
- Swagger describes bearer authentication and endpoint responses without containing real credentials.
- Database migrations, tests, local Compose setup, and operational rollout steps are reviewed before production enablement.
