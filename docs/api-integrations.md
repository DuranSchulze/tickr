# API Integrations

Trackly exposes a read-only workspace API for external systems that need to fetch workspace data. Integrators authenticate with a workspace API key created by a workspace Owner or Admin.

## 1. Create an API Key

1. Sign in to Trackly as a workspace Owner or Admin.
2. Open **Workspace settings**.
3. Find the **API keys** panel.
4. Enter a key name, such as `Payroll sync` or `Reporting warehouse`.
5. Optionally choose an expiration date.
6. Click **Create API key**.
7. Copy the generated key immediately. It is shown only once.

API keys are workspace-scoped. A key created in one workspace can only fetch data for that workspace.

## 2. Open Swagger Docs

Swagger UI is available at:

```txt
/api/docs
```

For local development:

```txt
http://localhost:3000/api/docs
```

The OpenAPI JSON document is available at:

```txt
/api/openapi.json
```

## 3. Authenticate Requests

There are several ways to authenticate: send the raw workspace API key directly, exchange it for a short-lived JWT, use a developer access account, or sign in with a Trackly account's own credentials.

### Option A — Raw API key

Use the API key as a bearer token:

```bash
curl \
  -H "Authorization: Bearer tickr_your_api_key_here" \
  http://localhost:3000/api/v1/workspace
```

Alternatively, use the `X-API-Key` header:

```bash
curl \
  -H "X-API-Key: tickr_your_api_key_here" \
  http://localhost:3000/api/v1/workspace
```

Never send API keys in query parameters.

### Option B — Sign in for a JWT

Exchange the API key for a short-lived bearer JWT, then send the JWT on subsequent requests. This keeps the long-lived key off the wire after the initial exchange.

```bash
curl -X POST \
  -H "Content-Type: application/json" \
  -d '{"apiKey": "tickr_your_api_key_here"}' \
  http://localhost:3000/api/v1/auth/sign-in
```

Example response:

```json
{
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresInSeconds": 3600,
    "expiresAt": "2026-06-28T10:00:00.000Z",
    "workspace": { "id": "ws_123", "name": "Acme Inc", "slug": "acme-inc" }
  }
}
```

Then authorize with the JWT:

```bash
curl \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." \
  http://localhost:3000/api/v1/workspace
```

Notes:

- JWTs expire after `EXTERNAL_API_JWT_TTL_SECONDS` (default `3600` = 1 hour).
- When a token expires, call `/api/v1/auth/sign-in` again to get a fresh one.
- Revoking or expiring the underlying API key takes effect immediately, even for already-issued JWTs.
- The raw key and the JWT are interchangeable for all `/api/v1/*` endpoints.
- `EXTERNAL_API_JWT_SECRET` is used to sign JWTs; it falls back to `BETTER_AUTH_SECRET` when unset. Set it in production.

### Option C — Developer access accounts

Developer access accounts are dedicated API logins (email + password) created by a workspace Owner or Admin. They sign in with their own endpoint and receive a JWT with **high-level (OWNER) access** to the workspace.

Create the first account with the bootstrap script:

```bash
dotenv -e .env.local -- tsx scripts/create-developer-account.ts \
  --workspace acme-inc \
  --name "Payroll Integration" \
  --email dev@example.com \
  --password "change-me-please"
```

`--workspace` accepts a workspace slug or id. Pass `--permission ADMIN` for ADMIN level instead of the default OWNER. Passwords are stored as salted scrypt hashes and are never recoverable.

Sign in with the account:

```bash
curl -X POST \
  -H "Content-Type: application/json" \
  -d '{"email": "dev@example.com", "password": "change-me-please"}' \
  http://localhost:3000/api/v1/auth/developer-sign-in
```

Example response:

```json
{
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresInSeconds": 3600,
    "expiresAt": "2026-06-28T10:00:00.000Z",
    "permissionLevel": "OWNER",
    "workspace": { "id": "ws_123", "name": "Acme Inc", "slug": "acme-inc" }
  }
}
```

Use the token exactly like any other bearer token:

```bash
curl \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." \
  http://localhost:3000/api/v1/workspace
```

Notes:

- Developer tokens are workspace-scoped and carry the account's `permissionLevel` claim.
- The account can be disabled at any time; disabled accounts are rejected immediately, even with an unexpired token.
- The same `EXTERNAL_API_JWT_SECRET` and TTL settings apply to developer tokens.

### Option D — Trackly account credentials

Accounts created in the app can sign in to the public API with the same email and password they use on the web. This is intended for your own backend or companion service acting on behalf of a workspace member.

```bash
curl -X POST \
  -H "Content-Type: application/json" \
  -d '{"email": "jane@acme.com", "password": "her-trackly-password"}' \
  http://localhost:3000/api/v1/auth/login
```

Example response:

```json
{
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "tokenType": "Bearer",
    "expiresInSeconds": 3600,
    "expiresAt": "2026-06-28T10:00:00.000Z",
    "user": { "id": "usr_123", "name": "Jane Doe", "email": "jane@acme.com" },
    "workspace": { "id": "ws_123", "name": "Acme Inc", "slug": "acme-inc" }
  }
}
```

New accounts can be created with the same credentials the web sign-up form uses:

```bash
curl -X POST \
  -H "Content-Type: application/json" \
  -d '{"name": "Jane Doe", "email": "jane@acme.com", "password": "her-trackly-password"}' \
  http://localhost:3000/api/v1/auth/register
```

When the new account already belongs to a workspace (for example it was invited by email), the response is the same shape as `login` with a `201` status. Otherwise `token` is `null` and the account must be granted workspace access before it can call protected endpoints.

Notes:

- The resulting JWT is interchangeable with an API-key or developer token on all `/api/v1/*` endpoints.
- `login` returns `403 no_workspace_access` when the account has no workspace membership, and `401` for bad credentials.
- `register` returns `409` when the email already has an account.
- These endpoints are not rate-limited yet; add a gateway/edge limit if you expose them publicly.

## 4. Available Endpoints

All endpoints are read-only and return JSON.

### Authentication

| Endpoint                              | Description                                                      |
| ------------------------------------- | ---------------------------------------------------------------- |
| `POST /api/v1/auth/sign-in`           | Exchange a workspace API key for a short-lived JWT               |
| `POST /api/v1/auth/developer-sign-in` | Sign in a developer access account for a JWT                     |
| `POST /api/v1/auth/login`             | Sign in a Trackly account (email + password) for a JWT           |
| `POST /api/v1/auth/register`          | Create a Trackly account (signs in when it has workspace access) |

### Workspace

| Endpoint                | Description                                        |
| ----------------------- | -------------------------------------------------- |
| `GET /api/v1/workspace` | Fetch workspace metadata for the authenticated key |

### Members

| Endpoint                          | Description                                                      |
| --------------------------------- | ---------------------------------------------------------------- |
| `GET /api/v1/members`             | List workspace members                                           |
| `GET /api/v1/member-day-activity` | Fetch one member's time-in/time-out and task activity for a date |

### Catalogs

| Endpoint                  | Description                |
| ------------------------- | -------------------------- |
| `GET /api/v1/clients`     | List workspace clients     |
| `GET /api/v1/projects`    | List workspace projects    |
| `GET /api/v1/tasks`       | List project tasks         |
| `GET /api/v1/tags`        | List workspace tags        |
| `GET /api/v1/departments` | List workspace departments |

### Time Tracking

| Endpoint                   | Description                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/time-entries` | Personal entries and daily workspace summaries for user JWTs; workspace entries for service credentials |

### Integration

| Endpoint                      | Description                                                                |
| ----------------------------- | -------------------------------------------------------------------------- |
| `GET /api/v1/dtr-integration` | Fetch one member's daily time record (DTR): time-in, time-out, total hours |

List endpoints support these query parameters:

| Parameter      | Description                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| `limit`        | Number of records to return. Defaults to `50`; maximum is `100`.                                        |
| `page`         | One-based page number. Defaults to `1`.                                                                 |
| `updatedSince` | Optional ISO datetime filter for records updated at or after the given time.                            |
| `search`       | Optional free-text search across the record name (and email for members, description for time entries). |
| `sortBy`       | Optional sort column. Defaults vary per endpoint (see the endpoint sections below).                     |
| `sortDir`      | Optional sort direction: `asc` (default) or `desc`.                                                     |

### Filters by endpoint

| Endpoint                   | Extra filters                                                                                                                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/members`      | `status` (`ACTIVE`, `INVITED`, `DISABLED`), `roleId`, `departmentId`. `sortBy`: `name`, `email`, `status`, `createdAt`, `updatedAt`.                                                    |
| `GET /api/v1/clients`      | `status` (`ACTIVE`, `INACTIVE`, `SUSPENDED`). `sortBy`: `name`, `status`, `createdAt`, `updatedAt`.                                                                                     |
| `GET /api/v1/projects`     | `clientId`, `archived` (`true`/`false`). `sortBy`: `name`, `clientId`, `archived`, `createdAt`, `updatedAt`.                                                                            |
| `GET /api/v1/tasks`        | `projectId`, `archived` (`true`/`false`). `sortBy`: `name`, `projectId`, `archived`, `createdAt`, `updatedAt`.                                                                          |
| `GET /api/v1/tags`         | `archived` (`true`/`false`). `sortBy`: `name`, `archived`, `createdAt`, `updatedAt`.                                                                                                    |
| `GET /api/v1/departments`  | None. `sortBy`: `name`, `createdAt`, `updatedAt`.                                                                                                                                       |
| `GET /api/v1/time-entries` | `memberId`, `projectId`, `taskId`, `billable` (`true`/`false`), `running` (`true`/`false`), `startDate`, `endDate`. `sortBy`: `startedAt`, `createdAt`, `updatedAt`, `durationSeconds`. |

`GET /api/v1/time-entries` with an API key or developer JWT also supports:

| Parameter   | Description                                        |
| ----------- | -------------------------------------------------- |
| `startDate` | Optional ISO datetime lower bound for `startedAt`. |
| `endDate`   | Optional ISO datetime upper bound for `startedAt`. |
| `cursor`    | Optional. Continues from the previous response.    |

#### Reading many time entries

Use `cursor` instead of `page` to read a long list, such as a full export or sync. High page numbers get slower because the database must read past every earlier entry; a cursor continues from where the last response ended.

1. Send your first request with the filters, sorting, and `limit` you want, without `page` or `cursor`.
2. Read `pagination.nextCursor` from the response.
3. Send the same request again with `cursor` set to that value.
4. Repeat until `nextCursor` is `null`.

```bash
curl -G -H "Authorization: Bearer tickr_your_api_key_here" \
  --data-urlencode "limit=100" \
  --data-urlencode "cursor=$NEXT_CURSOR" \
  "http://localhost:3000/api/v1/time-entries"
```

- Treat the cursor as an opaque value: do not build or edit it.
- Keep the same filters, `sortBy`, and `sortDir`. A changed sort returns `400`.
- `cursor` and `page` cannot be combined. In cursor responses, `pagination.page` is `null`; `total` is still exact.
- New entries do not make a cursor repeat or skip existing ones. An entry whose sort value changes while you read can move, so prefer `startedAt` or `createdAt` over `updatedAt`.
- User JWTs do not support `cursor`; use `page`.

Example:

```bash
curl \
  -H "Authorization: Bearer tickr_your_api_key_here" \
  "http://localhost:3000/api/v1/time-entries?limit=100&page=1&startDate=2026-06-01T00:00:00.000Z&endDate=2026-06-30T23:59:59.999Z"
```

Filtered and sorted member example:

```bash
curl \
  -H "Authorization: Bearer tickr_your_api_key_here" \
  "http://localhost:3000/api/v1/members?search=alex&status=ACTIVE&sortBy=name&sortDir=asc&limit=25&page=2"
```

### Personal time entries (user JWT)

A JWT obtained through `POST /api/v1/auth/login` makes `GET /api/v1/time-entries` personal: it always restricts records to the token owner across their **ACTIVE** workspace memberships. An Owner/Admin user token cannot read another user’s entries through this endpoint. Existing API-key and developer-JWT requests retain their workspace-scoped response and filters.

| Parameter              | Personal behavior                                                                                                                                                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userId`               | Optional confirmation of the JWT owner; another ID returns `403`. Omit it to use the authenticated identity.                                                                                                      |
| `workspaceId`          | Optional active workspace membership filter; unauthorized or disabled memberships return `403`.                                                                                                                   |
| `memberId`             | Optional member filter, restricted to an active membership belonging to the JWT owner in the selected workspace scope.                                                                                            |
| `date`                 | `YYYY-MM-DD` in each workspace’s timezone. With no date filters, defaults to today separately in each workspace.                                                                                                  |
| `startDate`, `endDate` | Supply both ISO timestamps with offsets (`Z` or `+08:00`). Start is inclusive; end is exclusive. The interval must be positive and at most 31 days. Do not combine with `date`.                                   |
| Other list filters     | Existing `search`, `updatedSince`, `projectId`, `taskId`, `billable`, `running`, `sortBy`, `sortDir`, `page`, and `limit` still apply. Pagination is global across selected workspaces; maximum page size is 100. |

Examples (use a **user JWT**, not a developer token or API key):

```bash
# Your entries for today across your active workspaces.
curl -H "Authorization: Bearer $USER_JWT" \
  "http://localhost:3000/api/v1/time-entries"

# Your entries for a particular workspace-local day.
curl -H "Authorization: Bearer $USER_JWT" \
  "http://localhost:3000/api/v1/time-entries?workspaceId=ws_example&date=2026-10-13&limit=20&page=1"

# Exact interval; encode the plus sign in timezone offsets.
curl -G -H "Authorization: Bearer $USER_JWT" \
  --data-urlencode "startDate=2026-10-13T00:00:00+08:00" \
  --data-urlencode "endDate=2026-10-14T00:00:00+08:00" \
  "http://localhost:3000/api/v1/time-entries"
```

Response shape (entry records retain all existing fields):

```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0,
    "hasMore": false
  },
  "summaries": [
    {
      "workspace": {
        "id": "ws_example",
        "name": "Example workspace",
        "slug": "example",
        "timezone": "Asia/Manila"
      },
      "date": "2026-10-13",
      "timeIn": null,
      "timeOut": null,
      "durationSeconds": 0,
      "entryCount": 0,
      "running": false
    }
  ],
  "generatedAt": "2026-10-13T04:00:00.000Z"
}
```

Each entry adds `workspace: { id, name, slug, timezone }`. Entries preserve actual `startedAt` and `endedAt` in UTC ISO format; a running timer has `endedAt: null`. Entries are included when their time interval overlaps the requested period, including work that started the previous day. An entry ending exactly at the interval start, or starting exactly at its end, is excluded.

Summaries include every selected workspace/day, even with no matching activity. They cover **all matching records**, not just the current page, and apply the same entry filters. `timeIn` is the earliest start clipped to the day/interval; `timeOut` is the latest clipped completed end, or null if there is no activity or an overlapping running timer. `durationSeconds` sums clipped entry intervals, including running elapsed time at the single `generatedAt` instant. Breaks are excluded; overlapping records are summed individually rather than merged. Entry `durationSeconds` remains its stored value and may differ from a clipped summary total.

Timestamp-range summaries split at local midnight in each workspace and correctly handle 23/25-hour DST days. Summary timestamps are UTC ISO strings; `date` and `workspace.timezone` provide their local context. Unknown/invalid date ranges return `400`; foreign user/workspace/member selections return `403` without data, counts, or summaries. API keys and developer JWTs receive `400` if supplied the personal-only `userId`, `workspaceId`, or `date` parameters. JWT signature/expiry and originating workspace membership checks still run on every request; removal from the token’s originating workspace invalidates that token.

For implementation validation, the opt-in PostgreSQL fixture suite uses only session-local temporary tables and rolls them back:

```bash
PERSONAL_API_TEST_DATABASE_URL="$TEST_DATABASE_URL" pnpm exec vitest run src/lib/server/__tests__/personal-time-entries.postgres.test.ts
```

### Daily Time Record (DTR)

Use this endpoint when an integration needs one member's daily time record for a specific date — the same shape a timekeeping system prints on a DTR card.

```txt
GET /api/v1/dtr-integration
```

Query parameters:

| Parameter | Required | Description                                                                               |
| --------- | -------- | ----------------------------------------------------------------------------------------- |
| `user`    | Yes      | Member email address or display name search. Exact email matches are preferred.           |
| `date`    | No       | Workspace-local date in `YYYY-MM-DD` format. Defaults to today in the workspace timezone. |

Example:

```bash
curl \
  -H "Authorization: Bearer tickr_your_api_key_here" \
  "http://localhost:3000/api/v1/dtr-integration?user=alex@example.com&date=2026-05-15"
```

Example response:

```json
{
  "data": {
    "date": "2026-05-15",
    "dateLabel": "May 15",
    "dayOfWeek": "Friday",
    "timezone": "Asia/Manila",
    "member": {
      "id": "member_id",
      "name": "Alex Santos",
      "email": "alex@example.com"
    },
    "entryCount": 3,
    "timeIn": {
      "at": "2026-05-14T22:48:00.000Z",
      "local": "6:48:00 AM"
    },
    "timeOut": {
      "at": "2026-05-15T08:55:00.000Z",
      "local": "4:55:00 PM"
    },
    "totalSeconds": 32820,
    "totalHours": "9:07:00"
  }
}
```

The row your integration can build from this response is:

```txt
May 15	Friday	6:48:00 AM	4:55:00 PM	9:07:00
```

- `timeIn` is the first entry's start time; `timeOut` is the last completed entry's end time.
- `totalHours` is the sum of all logged entry durations for the day (`H:MM:SS`), so breaks and gaps are excluded.
- If the member has no entries on the date, `timeIn` and `timeOut` are `null` and `totalHours` is `0:00:00`.

### Member Day Activity

Use this endpoint when an integration needs one member's time-in, time-out, and task activity for a specific day.

```txt
GET /api/v1/member-day-activity
```

Query parameters:

| Parameter | Required | Description                                                                               |
| --------- | -------- | ----------------------------------------------------------------------------------------- |
| `user`    | Yes      | Member email address or display name search. Exact email matches are preferred.           |
| `date`    | No       | Workspace-local date in `YYYY-MM-DD` format. Defaults to today in the workspace timezone. |

Example by email:

```bash
curl \
  -H "Authorization: Bearer tickr_your_api_key_here" \
  "http://localhost:3000/api/v1/member-day-activity?user=alex@example.com&date=2026-06-28"
```

Example by display name:

```bash
curl \
  -H "Authorization: Bearer tickr_your_api_key_here" \
  "http://localhost:3000/api/v1/member-day-activity?user=Alex"
```

Example response:

```json
{
  "data": {
    "date": "2026-06-28",
    "timezone": "Asia/Manila",
    "member": {
      "id": "member_id",
      "userId": "user_id",
      "name": "Alex Santos",
      "email": "alex@example.com",
      "userEmail": "alex@example.com",
      "image": null,
      "status": "ACTIVE",
      "workspaceRoleId": "role_id",
      "roleName": "Employee",
      "permissionLevel": "EMPLOYEE",
      "departmentId": "department_id",
      "departmentName": "Operations",
      "billableRate": 500
    },
    "firstTimeIn": {
      "at": "2026-06-28T01:00:00.000Z",
      "localAt": "2026-06-28 09:00"
    },
    "lastTimeOut": {
      "at": "2026-06-28T09:00:00.000Z",
      "localAt": "2026-06-28 17:00"
    },
    "entries": [
      {
        "id": "entry_id",
        "description": "Landing page fixes",
        "projectId": "project_id",
        "projectName": "Website",
        "clientName": "Acme",
        "taskId": "task_id",
        "taskName": "Frontend QA",
        "billable": true,
        "startedAt": "2026-06-28T01:00:00.000Z",
        "startedAtLocal": "2026-06-28 09:00",
        "endedAt": "2026-06-28T03:00:00.000Z",
        "endedAtLocal": "2026-06-28 11:00",
        "durationSeconds": 7200,
        "isRunning": false
      }
    ]
  }
}
```

## 5. Response Shape

Single-resource endpoints return:

```json
{
  "data": {
    "id": "workspace_id",
    "name": "Workspace name"
  }
}
```

List endpoints return:

```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "limit": 50,
    "total": 137,
    "totalPages": 3,
    "hasMore": true
  }
}
```

The `pagination` object always includes `total` (matching records after filters) and `totalPages`, so integrators can render page controls without extra requests. `GET /api/v1/time-entries` with an API key or developer JWT also returns `nextCursor`; see [Reading many time entries](#reading-many-time-entries).

Error responses return:

```json
{
  "error": {
    "code": "invalid_api_key",
    "message": "Invalid API key."
  }
}
```

Common status codes:

| Status | Meaning                                       |
| ------ | --------------------------------------------- |
| `200`  | Request succeeded                             |
| `400`  | Invalid query parameters                      |
| `401`  | Missing, invalid, expired, or revoked API key |
| `404`  | Requested resource was not found              |
| `500`  | Unexpected server error                       |

## 6. Security Notes

- Store API keys as secrets in the integrating system.
- Prefer exchanging keys for short-lived JWTs via `/api/v1/auth/sign-in` when integrations run continuously.
- Rotate keys by creating a replacement key and revoking the old key.
- Revoke keys immediately when an integration is no longer used.
- Use HTTPS in production.
- API keys are not user session tokens and cannot access the authenticated app UI.
- API responses are always scoped to the workspace that created the key.

## 7. MCP (pilot)

Tickr exposes [Model Context Protocol](https://modelcontextprotocol.io) tools so an AI client (MCP Inspector, Codex, Claude) can read the signed-in user's own tracked time and, if the user approves write access, start/stop their timer and log time. It is **off by default** and admits only pilot users. Spec and evidence: `.harness/tickr-mcp-read-only/`.

### Endpoint and discovery

| What                          | Value                                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------------- |
| MCP endpoint                  | `POST {BETTER_AUTH_URL}/api/mcp` (Streamable HTTP, stateless; `GET`/`DELETE` return 405)     |
| Protected resource metadata   | `{BETTER_AUTH_URL}/.well-known/oauth-protected-resource/api/mcp`                             |
| Authorization server (issuer) | `{BETTER_AUTH_URL}/api/auth`, metadata at `/.well-known/oauth-authorization-server/api/auth` |
| Scopes                        | `time_entries:read` (always required), `time_entries:write` (optional), `offline_access`     |
| Read tools                    | `list_my_time_entries`, `list_my_catalog`                                                    |
| Write tools                   | `start_timer`, `stop_timer`, `create_time_entry` (listed only for `time_entries:write`)      |

A client only needs the endpoint URL. An unauthenticated call returns `401` with `WWW-Authenticate: Bearer resource_metadata="…"`; the client then registers itself (dynamic client registration), sends the user through Tickr sign-in and the consent page (`/oauth/consent`), and exchanges the code with PKCE (S256).

### Authentication model

- OAuth 2.1 via `@better-auth/oauth-provider@1.6.18` (pinned to `better-auth` 1.6.x). Users sign in with their normal email and password.
- Access tokens are **opaque**, prefixed `tmcp_at_`, valid 15 minutes, and stored only as SHA-256 hashes (`hashMcpToken`). Refresh tokens are prefixed `tmcp_rt_`.
- `/api/mcp` looks the token up on every call (`requireMcpGrant`), so disconnecting takes effect on the next request. It also re-checks the pilot list on every call.
- MCP tokens never work on `/api/v1/*`, and REST JWTs, workspace API keys and session cookies never work on `/api/mcp`.
- Disconnecting in **Profile → Connected apps** deletes the app's access tokens, refresh tokens and consent. Signing out of Tickr does **not** disconnect apps.

### Tool contract — `list_my_time_entries`

Arguments (all optional): `date` (`YYYY-MM-DD`), `workspaceId`, `startDate` + `endDate` (ISO 8601 with offset; requires `workspaceId`; max 31 days), `page` (default 1), `limit` (default 50, max 100). Unknown arguments such as `userId` are rejected with `invalid_arguments`.

Output (`structuredContent`): `entries[]` (workspace, project name, task name, start, end, duration, running), `dailyTotals[]` (workspace, date, duration, count, running), `pagination`, `generatedAt`. Notes, descriptions, client names, tags, other people and internal IDs are never returned.

### Tool contract — `list_my_catalog`

Arguments (all optional): `workspaceId` (optional when the user has one active workspace), `search` (project or client name), `page`, `limit` (max 100). Returns `workspaces[]`, the selected `workspace`, `projects[]` (id, name, `client { id, name, status }`, `tasks[]`), `tags[]` (max 200) and `pagination`. It lists exactly what the timer picker offers: archived projects, tasks and tags and projects of **INACTIVE** clients are left out; **SUSPENDED** clients are included with their status. These IDs are the only way write tools pick a project, task or tag; names are never matched.

### Write tools (`time_entries:write`)

The consent page shows write access separately and offers **Allow read only**, which grants the requested scopes minus `time_entries:write`. A token without the write scope never sees the write tools. Write tools reuse the app's own write paths (`startTimerFor`, `stopTimerFor`, `createManualEntryFor`) and rules, plus a few stricter MCP-only checks:

| Rule                                                                                                                                       | Source                             |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| Project in the workspace and not archived; task under that project; tags in the workspace                                                  | App (`assertWorkspaceCatalogs`)    |
| Workspace subscription allows writes                                                                                                       | App (`assertWorkspaceWriteAccess`) |
| One running timer; stopping needs description, project and a tag                                                                           | App (timer service)                |
| Project's client is not INACTIVE                                                                                                           | MCP (matches the picker)           |
| `start_timer` / `stop_timer` act **now**; no backdating                                                                                    | MCP                                |
| `create_time_entry` needs description, project and ≥1 tag; ends in the past; ≤ 24 h; must not overlap any entry, including a running timer | MCP                                |
| No IP, user agent or location is stored (the request comes from the AI host, not the user's device)                                        | MCP                                |

Write tools return `entry` (workspace, project, client, task and tag names, billable, start, end, duration, running); entry IDs and notes are not returned. `create_time_entry` writes the same `ENTRY_CREATE` audit log row as the app.

Errors are tool results with `isError: true` and a JSON body `{ error, message, retryable }`: `invalid_arguments`, `workspace_filter_required`, `workspace_required` (several workspaces, none named; the message lists them), `workspace_not_accessible`, `workspace_read_only`, `rule_violation`, `no_running_timer`, `overlapping_entry`, `temporarily_unavailable` (retryable) and `outcome_unknown` (a write may have landed; check `list_my_time_entries` before retrying). HTTP `429` with `Retry-After` after 60 calls per minute per app and user.

Apps registered before `time_entries:write` existed are limited to the scopes they registered with; re-register (in Claude Code: `/mcp` → the server → clear authentication) to request write. No migration is needed: scopes are stored as text arrays.

### Enable, disable, roll back

1. Apply migration `drizzle/0029_mcp_oauth_provider.sql` (creates `oauth_clients`, `oauth_access_tokens`, `oauth_refresh_tokens`, `oauth_consents`). Production requires explicit confirmation and a Neon rollback point first.
2. Set `MCP_ENABLED=true` and `MCP_PILOT_USER_IDS=<comma-separated user IDs>`. An empty list admits nobody.
3. `BETTER_AUTH_URL` must be the exact public origin clients reach (for local testing, `http://localhost:3000`; not `https://localhost`).
4. **Disable:** set `MCP_ENABLED=false` and restart. `/api/mcp`, the `.well-known` routes and every `/api/auth/oauth2/*` endpoint return 404; sign-in and the REST API keep working.
5. **Block one user:** remove their ID from `MCP_PILOT_USER_IDS`; their existing tokens fail on the next call.
6. **Roll back code:** the four tables are additive and become inert; drop them later with a reviewed migration.

### Local test with MCP Inspector

```bash
# .env (or shell): a non-production database, then
MCP_ENABLED=true MCP_PILOT_USER_IDS=<your user id> BETTER_AUTH_URL=http://localhost:3000 pnpm dev
npx @modelcontextprotocol/inspector@2.16.0
```

In Inspector set the transport to Streamable HTTP and the URL to `http://localhost:3000/api/mcp`, then **Connect**. Sign in, approve, list tools and call `list_my_time_entries`. To test writes, approve **Allow read and logging**, call `list_my_catalog`, then `start_timer` / `stop_timer` or `create_time_entry` with IDs from it. Then disconnect in **Profile → Connected apps** and confirm the next call is refused.

## 8. Google Sheets (Apps Script)

For a spreadsheet that should show one member's time in, time out, and total
hours per row of dates, generate the script from **Workspace settings →
Developer → Google Sheets**. The panel builds a ready-to-paste `Code.gs` for the
selected member, tab, date column, and API origin.

You can also write it by hand. The script is a thin wrapper around the DTR
endpoint:

```txt
GET /api/v1/dtr-integration?user=<member email>&date=<YYYY-MM-DD>
Authorization: Bearer <workspace API key>
```

What the generated script does:

- adds a **Trackly** menu with _Sync time in / time out_, _Test connection_, and
  _Clear results_;
- reads the date cells in the configured column, accepting real dates and text
  such as `December 19` (the current year is assumed unless the cell has one);
- fetches each distinct date once per run, then writes `B` time in, `C` time out,
  `D` total hours, and `E` status (kept as text so `6:48:00 AM` is not converted
  to a time serial);
- reports `Invalid or revoked API key`, `Member not found in this workspace`,
  and `Rate limited` in the status column instead of failing silently.

Notes:

- Entries are counted on the workspace-local day they **start**. An overnight
  shift appears on its start date and does not add a time-out on the next day.
- The API key is workspace-scoped, so the sheet can only read the workspace it
  was created in. Store it as a secret; revoking it disconnects the sheet on the
  next run.
- Columns `B`–`E` hold the results, so the date column must be a different one.
- The script uses `UrlFetchApp`, which is subject to the consumer/pro Workspace
  Apps Script quotas.
