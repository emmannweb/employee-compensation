# Employee & Compensation Management API

A NestJS REST API for managing employee profiles, compensation records, and access control. The project is organized into presentation, application, domain, and infrastructure layers. It uses PostgreSQL through TypeORM for persistence, Redis for versioned role-permission caching, and Zitadel-issued OpenID Connect (OIDC) JWT access tokens for authentication. Employee and compensation changes persist domain events to a PostgreSQL outbox in the same transaction; a background processor handles email notifications with leases and retries.

## Features

### Employee & Compensation Management

- **Employee profiles:** Create employees, retrieve employee details, and browse the directory using page-number and page-size pagination.
- **Compensation records:** Add or update an employee's base salary, bonus, or allowance.
- **Input and domain validation:** Validate requests at the API boundary and enforce business rules in domain entities.

### Authentication & Access Control

- **OAuth 2.0 / OIDC resource server:** Accept Zitadel-issued JWT access tokens as bearer tokens. Validate their signatures against the configured JWKS endpoint and check issuer, audience, expiration, and allowed signing algorithms. The API validates access tokens; it does not issue tokens or handle login.
- **Just-in-time user provisioning:** Create a local user record on the user's first successfully authenticated request. New users have no role by default unless the optional bootstrap administrator setting applies.
- **Permission-based RBAC:** Enforce route-level permissions from the registered permission catalog.
- **Access-control administration:** Manage users, role assignments, account status, roles, and role permissions. Administrative changes write audit records transactionally.
- **Versioned permission cache:** Cache role-permission sets in Redis using versioned keys. On cache misses or Redis unavailability, PostgreSQL remains the source of truth and is used as the fallback.

### Outbox & API Support

- **Transactional event persistence:** Save employee and compensation domain events to the outbox in the same database transaction as the corresponding employee change. Access-control changes are audited transactionally but do not use the outbox.
- **Asynchronous email processing:** Emails are processed only for employee and compensation changes that committed with an outbox event. Delivery is at least once: if the email is accepted but the worker cannot record the event as processed, a retry may send a duplicate. The processor uses worker leases, exponential-backoff retries, and dead-letter tracking.
- **Consistent API errors:** Return structured JSON error responses, including a request ID when available.
- **Interactive API documentation:** Explore the API through Swagger (OpenAPI).

## Architecture

The code is organized by responsibility:

| Layer             | Responsibility                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------------- |
| `presentation/`   | HTTP controllers and API routing                                                                                |
| `application/`    | Use cases, application ports, and request/response DTOs                                                         |
| `domain/`         | Employee, compensation, and access-control policies, entities, events, and domain repository contracts          |
| `infrastructure/` | PostgreSQL/TypeORM adapters, OIDC/JWT and Redis adapters, Nest guards, outbox processing, SMTP, logging, Swagger |
| `shared/`         | Cross-cutting configuration and shared pagination types                                                        |

### Request and notification flow

```mermaid
flowchart LR
    Client --> Controller[EmployeeController]
    Controller --> UseCase[Application use case]
    UseCase --> Domain[Employee domain model]
    Domain -->|domain event| Repository[PostgresEmployeeRepository]
    Repository -->|one transaction| DB[(PostgreSQL: employee data + outbox)]
    Worker[OutboxProcessor: every 5 seconds] -->|claim due message| DB
    Worker --> Handler[EventHandlerService]
    Handler --> Mail[EmailService]
    Mail --> SMTP[SMTP server]
    Worker -->|acknowledge or schedule retry| DB
```

Employee creation and compensation updates do **not** send email in the HTTP request. The use case changes the domain model, and the repository saves the data and its outbox event atomically. The
background processor later claims the message, dispatches it by event type, and acknowledges it after the email handler succeeds.

The outbox is for employee and compensation domain events and their email notifications only. User-role and role-permission changes do **not** enqueue outbox messages. Role assignment and changed role-permission updates commit in PostgreSQL, then synchronously refresh the assigned or affected role's Redis permission cache. Removing a role or changing user status relies on authorization's per-request PostgreSQL state check and does not refresh the role cache. If a synchronous refresh fails, the API reports that the database change committed but the cache refresh failed; there is no authorization outbox or background retry. PostgreSQL remains authoritative.

### Persistence model

```mermaid
erDiagram
    EMPLOYEES ||--o{ COMPENSATIONS : has
    EMPLOYEES {
        uuid id PK
        string name
        string email UK
        date birth_date
        date contract_date
        string profession
        string address_street
        string address_city
        string address_country
        string address_zip_code
    }
    COMPENSATIONS {
        uuid id PK
        uuid employee_id FK
        string type
        decimal amount
        string currency
        timestamp effective_date
    }
    OUTBOX_MESSAGES {
        uuid id PK
        uuid aggregate_id
        string event_type
        jsonb payload
        timestamp created_at
        timestamp processed_at
        integer attempt_count
        timestamp next_attempt_at
        uuid lease_owner
        uuid lease_token
        timestamp lease_until
        string last_error
        timestamp dead_lettered_at
    }
```

`outbox_messages.aggregate_id` identifies the employee aggregate but is not a foreign key. This allows the outbox to retain an event independently of the employee row.

### Outbox delivery behavior

- The processor polls every 5 seconds and handles up to 20 messages per invocation, claiming one message at a time.
- PostgreSQL row locking with `SKIP LOCKED` prevents concurrent workers from claiming the same available message.
- A claim has a 5-minute lease, renewed every 30 seconds during a long-running delivery.
- Failed deliveries are retried with exponential backoff: a 5-second initial delay, capped at 1 hour, for up to 8 attempts.
- Messages that exhaust their attempts receive `dead_lettered_at` and are not retried automatically.
- Delivery is **at-least-once**, not exactly-once. If SMTP accepts an email and the process stops before the database acknowledgement, a retry can send a duplicate. SMTP does not provide a general
  idempotency key.

Dead-lettered messages currently require operator intervention; there is no API or UI for inspecting or requeueing them.

## API

The local API listens on port `3000` by default. Interactive Swagger documentation is available at [`/api`](http://localhost:3000/api). All employee endpoints are versioned under `/api/v1`.

The API allows **60 requests per minute per client IP**. Requests over the limit receive `429 Too Many Requests`. The default limiter uses in-memory storage; deployments with multiple API instances
should use a shared throttling store for a consistent limit.

### `POST /api/v1/employees`

Create an employee. Dates use `YYYY-MM-DD`; employees must be at least 18 years old, and the contract date cannot be in the future.

Request:

```json
{
  "name": "Alex Johnson",
  "email": "alex.johnson@example.com",
  "birthDate": "1990-08-26",
  "contractDate": "2020-08-28",
  "profession": "Engineer",
  "address": {
    "street": "16 Lotus Street",
    "city": "Belo Horizonte",
    "country": "Brazil",
    "zipCode": "45898"
  }
}
```

Success: `201 Created`, returning the employee UUID as a string.

### `GET /api/v1/employees`

Return a paginated employee list.

| Query parameter | Default | Constraints               |
| --------------- | ------- | ------------------------- |
| `pageNumber`    | `1`     | Positive integer          |
| `pageSize`      | `10`    | Integer from `1` to `100` |

Example: `GET /api/v1/employees?pageNumber=1&pageSize=10`

```json
{
  "items": [
    {
      "id": "a06a98d5-0c66-49f8-a525-7f8ac25612f8",
      "name": "Alex Johnson",
      "email": "alex.johnson@example.com",
      "birthDate": "1990-08-26",
      "contractDate": "2020-08-28",
      "profession": "Engineer",
      "address": {
        "street": "16 Lotus Street",
        "city": "Belo Horizonte",
        "country": "Brazil",
        "zipCode": "45898"
      }
    }
  ],
  "pageNumber": 1,
  "pageSize": 10,
  "totalPages": 1,
  "totalRecords": 1
}
```

### `GET /api/v1/employees/:id`

Return an employee and their compensations. The path parameter must be a UUID v4.

```json
{
  "id": "a06a98d5-0c66-49f8-a525-7f8ac25612f8",
  "name": "Alex Johnson",
  "email": "alex.johnson@example.com",
  "birthDate": "1990-08-26",
  "contractDate": "2020-08-28",
  "profession": "Engineer",
  "address": {
    "street": "16 Lotus Street",
    "city": "Belo Horizonte",
    "country": "Brazil",
    "zipCode": "45898"
  },
  "compensations": [
    {
      "id": "417be850-7aae-4bc4-9345-8ace2aa242b1",
      "type": "BASE_SALARY",
      "amount": 75000,
      "currency": "USD",
      "effectiveDate": "2026-01-01T00:00:00.000Z"
    }
  ]
}
```

Returns `404 Not Found` when the employee does not exist.

### `POST /api/v1/employees/:id/compensations`

Add a compensation or update the employee's existing compensation of the same type. Amounts must be positive.

Request:

```json
{
  "type": "BASE_SALARY",
  "amount": 75000,
  "currency": "USD"
}
```

Allowed types: `BASE_SALARY`, `BONUS`, `ALLOWANCE`. Success: `200 OK`, returning the employee UUID as a string.

### Authentication and access-control endpoints

The API does not provide a login or token-issuing endpoint. Sign in through the configured OIDC provider (Zitadel) and send its **JWT access token** on protected requests:

```http
Authorization: Bearer <access-token>
```

The first successfully authenticated request creates the local user if needed. `GET /api/v1/users/me` returns that local account. A newly provisioned account has no role and therefore no permissions until an administrator assigns one.

| Method   | Endpoint                        | Required permission | Success |
| -------- | ------------------------------- | ------------------- | ------- |
| `GET`    | `/api/v1/users/me`              | Authenticated       | `200`   |
| `GET`    | `/api/v1/users`                 | `users:read`         | `200`   |
| `PUT`    | `/api/v1/users/:id/role`        | `users:manage`       | `204`   |
| `DELETE` | `/api/v1/users/:id/role`        | `users:manage`       | `204`   |
| `PATCH`  | `/api/v1/users/:id/status`      | `users:manage`       | `204`   |
| `GET`    | `/api/v1/roles`                 | `roles:read`         | `200`   |
| `POST`   | `/api/v1/roles`                 | `roles:manage`       | `201`   |
| `PUT`    | `/api/v1/roles/:id/permissions` | `roles:manage`       | `204`   |

Role assignment body:

```json
{ "roleId": "role-uuid" }
```

User status body:

```json
{ "status": "active" }
```

Role creation body:

```json
{ "name": "employee_reader", "description": "Read employee records" }
```

Replace a role's permission set:

```json
{ "permissions": ["employees:read"] }
```

These mutation endpoints return `204 No Content` and no response body. Users cannot change their own role assignment or disable their own account. A `401` means the token is missing or invalid; a `403` means the authenticated user lacks the required permission or is disabled.

### Error responses

Errors use a consistent JSON shape. Validation errors return `400`, missing employees return `404`, duplicate-email conflicts return `409`, and unexpected errors return `500` without exposing internal
details.

```json
{
  "status": "error",
  "statusCode": 409,
  "error": "Conflict",
  "message": "An employee with this email already exists.",
  "timestamp": "2026-11-23T12:00:00.000Z",
  "path": "/api/v1/employees",
  "requestId": "request-123"
}
```

`requestId` is optional.

## Getting started

### Requirements

- Node.js 20 or later
- PostgreSQL
- Redis
- A Zitadel OIDC application that issues access tokens for this API
- An SMTP account for email notifications

### Install and configure

```bash
npm install
```

Start the local database, cache, and Zitadel stack:

```bash
docker compose up -d postgres redis zitadel-proxy
```

Create a local `.env` file with your database, SMTP, Zitadel, and Redis settings. Values below are examples; configure `OIDC_AUDIENCE` to match an audience actually issued in your API access token.

```dotenv
DATABASE_URL=postgresql://app_user:app_password@localhost:5432/app_db
SMTP_HOST=<smtp-host>
SMTP_PORT=587
SMTP_USER=<smtp-user>
SMTP_PASS=<smtp-password>

OIDC_ISSUER=http://localhost:8080
OIDC_AUDIENCE=employee-api
OIDC_JWKS_URI=http://localhost:8080/oauth/v2/keys
OIDC_ALGORITHMS=RS256
REDIS_URL=redis://localhost:6379
AUTHZ_PERMISSION_CACHE_TTL_SECONDS=300
ZITADEL_MASTERKEY=MasterkeyNeedsToHave32Characters
LOGIN_SESSION_COOKIE_SECRET=SessionCookieSecretNeedsAtLeast32Chars
ZITADEL_POSTGRES_USER=zitadel
ZITADEL_POSTGRES_PASSWORD=zitadel-local-password
ZITADEL_POSTGRES_DB=zitadel
# Optional: exact Zitadel subject allowed to receive administrator on first login
# OIDC_BOOTSTRAP_ADMIN_SUBJECT=<zitadel-subject>

# Optional
PORT=3000
DB_POOL_MAX=10
NODE_ENV=development
LOG_LEVEL=debug
DB_MIGRATIONS_RUN=true
# Local development only: create/update TypeORM entity tables automatically
DB_SYNCHRONIZE=true
```

These Zitadel settings and credentials are for loopback-only local development. Do not expose this Compose stack to a network or reuse its development secrets in another environment. `.env` files are
ignored by Git. The local Zitadel console is at `http://localhost:8080/ui/console`; the official quickstart initial login is `zitadel-admin@zitadel.localhost` / `Password1!`. Change that password
after the first login. The container and local Login UI setup follows the [official Zitadel Docker Compose guide](https://zitadel.com/docs/self-hosting/deploy/compose).

Create a Zitadel project and a public application using **Authorization Code with PKCE**. For Postman, register `https://oauth.pstmn.io/v1/callback` as its redirect URI. Configure the application to issue a signed JWT access token for this API; an encrypted JWE access token is not accepted. `OIDC_AUDIENCE` must match an audience in the access token exactly. `OIDC_ISSUER` must exactly match the token's issuer, and `OIDC_JWKS_URI` points to the local instance's signing-key endpoint.

To request a token in Postman, choose **OAuth 2.0** and configure:

| Setting | Value |
| ------- | ----- |
| Grant Type | Authorization Code (With PKCE) |
| Callback URL | `https://oauth.pstmn.io/v1/callback` |
| Auth URL | `http://localhost:8080/oauth/v2/authorize` |
| Access Token URL | `http://localhost:8080/oauth/v2/token` |
| Client ID | The ID generated for the Zitadel application |
| Client Secret | Empty for a public PKCE client |
| Code Challenge Method | `S256` |
| Scope | `openid profile email` |

After login, select **Use Token** in Postman and send the **access token** to the API. Do not send the ID token or refresh token. If Postman reuses an existing Zitadel browser session, sign out or use a private browser window to test another user.

### Migrate and run the API

```bash
npm run build
DB_MIGRATIONS_RUN=true npm run start:prod
```

The application starts at `http://localhost:3000`; Swagger is at `http://localhost:3000/api`. The authorization migration is applied on startup when `DB_MIGRATIONS_RUN=true`. In a disposable local database, `DB_SYNCHRONIZE=true` lets TypeORM create/update tables for registered entities, including the employee tables. Disable it after local setup if you want migrations to control schema changes. Never enable schema synchronization in production; the application rejects this configuration when `NODE_ENV=production`. For development, run `npm run start:dev` after starting the Compose services.

### Authentication and authorization

- Send a Zitadel-issued **access token** as `Authorization: Bearer <token>`. The API validates its signature against the configured JWKS and checks issuer, audience, expiration, and the configured
  algorithm allowlist.
- The first successful authenticated request provisions a local user identified by `(issuer, subject)` with no role by default. An administrator must assign an active role before protected resources are available.
  `OIDC_BOOTSTRAP_ADMIN_SUBJECT` can assign the administrator role only when that exact subject's local user is first created; configure it before the user's first API request. It does not promote an already-created user.
- Roles grant permission codes such as `employees:read` and `compensation:update`. The local permission catalog is defined in code and seeded by the migration; administrators can only assign catalog
  entries.
- `GET /api/v1/users/me` returns the caller's local account. User and role administration endpoints require the corresponding `users:*` or `roles:*` permission. The void mutation endpoints return `204 No Content`. Swagger's Authorize control accepts the
  bearer access token.
- Each protected request reads current user status, role, and permission version from PostgreSQL. Role permission sets are cached in Redis for at most 300 seconds; a cache miss or Redis outage falls
  back to PostgreSQL. PostgreSQL failures fail closed.
- Role permission updates commit in PostgreSQL first and increment the role's permission version only when the set changes. When permissions change, the request invalidates the prior Redis key and synchronously writes
  the committed permission set before returning success. This flow does not use the employee outbox. If refresh fails, the API reports that the database change committed but cache refresh failed; there is no authorization event queued for retry, so verify the state before retrying the mutation.
- Redis in Compose is a local development dependency, bound only to loopback and without persistent cache data. Production Redis should use an appropriately secured and highly available deployment.

## Tests and build

```bash
npm test -- --runInBand
npm run test:e2e -- --runInBand
npm run build
```

The PostgreSQL/outbox integration suite requires a **dedicated test database**. It uses TypeORM synchronization and removes unprocessed outbox rows between tests.

```bash
TEST_DATABASE_URL=postgresql://<user>:<password>@localhost:5432/employee_compensation_test \
  npm run test:integration -- --runInBand
```

Do not point `TEST_DATABASE_URL` at a development or production database.

## Production considerations

- Review and apply database migrations deliberately; production startup currently runs them automatically. Employee tables are currently created from TypeORM entity metadata when local schema synchronization is enabled; add and review a migration before relying on those tables in a fresh production database.
- Protect the API, PostgreSQL, Redis, and Zitadel credentials with deployment secrets and TLS. Production configuration requires HTTPS OIDC endpoints and a TLS Redis URL.
- Configure and validate SMTP credentials through a secret manager or deployment environment.
- Monitor outbox retries and dead-lettered messages; define an audited operational requeue process.
- SMTP delivery is at-least-once and can result in duplicate emails in the crash window described above.

## Author

**Emmanuel F.**
