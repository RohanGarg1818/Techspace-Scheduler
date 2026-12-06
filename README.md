# Techspace Scheduler — API Reference

A meeting calendar and coordination backend for a tech society
---

## Contents

1. [Setup & Installation](#setup--installation)
2. [Database Setup](#database-setup)
3. [Running the server](#running-the-server)
4. [Basics](#basics)
5. [Roles and permissions](#roles-and-permissions)
6. [Response envelope](#response-envelope)
7. [Error format](#error-format)
8. [Data shapes](#data-shapes)
9. [Auth routes](#auth-routes)
10. [User routes](#user-routes)
11. [Team routes](#team-routes)
12. [Dashboard route](#dashboard-route)
13. [Meeting routes](#meeting-routes)
14. [Tentative Meeting routes](#tentative-meeting-routes)
15. [Announcement routes](#announcement-routes)

---

## Setup & Installation

### Prerequisites

- Node.js 18+ (tested on v20+)
- PostgreSQL 14+ database
- npm or yarn package manager

### 1. Clone and Install

### 2. Environment Configuration

Create a `.env` file in the project root:

```env
# Server
PORT=8000
CORS_ORIGIN=http://localhost:5173

# JWT
JWT_SECRET=your-super-secret-jwt-key-change-in-production
JWT_EXPIRES_IN=7d

# Database
DATABASE_URL=postgresql://username:password@localhost:5432/techspace
# For local dev without SSL:
DATABASE_SSL=false

# Environment
NODE_ENV=development
```

**Security Note**: Change `JWT_SECRET` to a strong random string in production. Generate one with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Database Setup

```bash
export DATABASE_URL="postgresql://user:pass@host:5432/dbname?sslmode=require"

# 2. Run migrations
npm run migrate

# 3. Create your first admin user (defaults to faculty role)
npm run createadmin

# 4. Start server
npm start
```

### Available Scripts

| Command               | Description                                                           |
| --------------------- | --------------------------------------------------------------------- |
| `npm run dev`         | Start development server with nodemon (auto-restart)                  |
| `npm start`           | Start production server                                               |
| `npm run migrate`     | Run database migrations (idempotent, safe to re-run)                  |
| `npm run createadmin` | Interactive script to create an admin user (defaults to faculty role) |
| `npm run lint`        | Run ESLint                                                            |
| `npm run format`      | Format code with Prettier                                             |

## Running the server

```bash
# development (nodemon with auto-restart)
npm run dev

# production
npm start
```

Default port is `8000`. Set `PORT` in `.env` to override.

**Health Check:**

```bash
curl http://localhost:8000/api/v1/healthcheck
```

---

## Basics

| Item         | Value                            |
| ------------ | -------------------------------- |
| Base URL     | `/api/v1`                        |
| Content type | `application/json`               |
| Auth header  | `Authorization: Bearer <token>`  |
| Date format  | `YYYY-MM-DD` (e.g. `2026-11-20`) |
| Time format  | `HH:mm` 24-hour (e.g. `15:30`)   |
| IDs          | UUID strings                     |

Every route except `POST /auth/login` requires a valid JWT token in the `Authorization` header. Any protected route returns `401 UNAUTHENTICATED` when the token is missing, invalid, expired, or was issued before a password change. Tokens expire after **7 days**.

---

## Roles and permissions

| Role        | Description                          |
| ----------- | ------------------------------------ |
| `ob`        | Office Bearer — full admin           |
| `faculty`   | Faculty coordinator — view only      |
| `executive` | Executive — view only                |
| `team_lead` | Lead or co-lead of one or more teams |
| `member`    | General member — view only           |

**Global permission matrix**

| Action                     | ob     | faculty | executive | team_lead         | member      |
| -------------------------- | ------ | ------- | --------- | ----------------- | ----------- |
| View everything            | ✅     | ✅      | ✅        | ⚠️ Filtered       | ⚠️ Filtered |
| Create users               | ❌     | ✅ any  | ❌        | ✅ members only   | ❌          |
| Edit / delete users        | ❌     | ✅      | ❌        | ❌                | ❌          |
| Manage teams               | ❌     | ✅      | ❌        | ❌                | ❌          |
| Manage team members        | ✅ all | ✅ all  | ❌        | ✅ own teams only | ❌          |
| Create meeting             | ✅     | ✅      | ✅        | ✅ own team only  | ❌          |
| Edit / cancel meeting      | ✅ own | ✅ all  | ✅ own    | ✅ own creations  | ❌          |
| Delete meeting permanently | ✅     | ✅      | ❌        | ❌                | ❌          |
| Create announcement        | ✅     | ✅      | ❌        | ✅ own team only  | ❌          |
| Edit / delete announcement | ✅ own | ✅ all  | ❌        | ✅ own creations  | ❌          |
| Change own password        | ✅     | ✅      | ✅        | ✅                | ✅          |

**Note**: Team Leads and Members see filtered meeting lists based on audience visibility (see [Meeting Audience System](#meeting-audience-system) below).

---

## Meeting Audience System

### Audience Types

| Audience        | Description                      | Who Can Create                                            | Who Can View                           |
| --------------- | -------------------------------- | --------------------------------------------------------- | -------------------------------------- |
| `ob_only`       | Private OB-only meetings         | OB, Faculty                                               | OB, Faculty, Executives                |
| `leads_only`    | Leadership coordination meetings | OB, Faculty, Executives                                   | OB, Faculty, Executives, Team Leads    |
| `members`       | General society-wide meetings    | OB, Faculty, Executives                                   | Everyone                               |
| `team_specific` | Team-specific meetings           | OB, Faculty, Execs (any team); Team Leads (own team only) | Team members + OB, Faculty, Executives |

### Creation Matrix

| Your Role | `ob_only` | `leads_only` | `members` | `team_specific`  |
| --------- | --------- | ------------ | --------- | ---------------- |
| OB        | ✅        | ✅           | ✅        | ✅ Any team      |
| Faculty   | ✅        | ✅           | ✅        | ✅ Any team      |
| Executive | ❌        | ✅           | ✅        | ✅ Any team      |
| Team Lead | ❌        | ❌           | ❌        | ✅ Own team only |
| Member    | ❌        | ❌           | ❌        | ❌               |

### Visibility Matrix

| Your Role | What You See                                                    |
| --------- | --------------------------------------------------------------- |
| OB        | **All meetings** (no filtering)                                 |
| Faculty   | **All meetings** (no filtering)                                 |
| Executive | **All meetings** (no filtering)                                 |
| Team Lead | `leads_only` + `members` + your team's `team_specific` meetings |
| Member    | `members` + your team's `team_specific` meetings                |

### Usage Examples

**Example 1: OB creating a private strategy meeting**

```json
POST /api/v1/meetings
{
  "topic": "Q1 Strategy Discussion",
  "date": "2024-01-20",
  "startTime": "10:00",
  "endTime": "12:00",
  "audience": "ob_only",
  "teamId": null
}
```

✅ Only OBs, Faculty, and Executives will see this meeting.

**Example 2: Executive creating a leadership coordination meeting**

```json
POST /api/v1/meetings
{
  "topic": "Inter-Team Coordination",
  "date": "2024-01-22",
  "startTime": "15:00",
  "endTime": "16:30",
  "audience": "leads_only",
  "teamId": null
}
```

✅ All leadership roles (OBs, Faculty, Executives, Team Leads) will see this.

**Example 3: Team Lead creating a team meeting**

```json
POST /api/v1/meetings
{
  "topic": "Sprint Planning",
  "date": "2024-01-25",
  "startTime": "14:00",
  "endTime": "15:00",
  "audience": "team_specific",
  "teamId": "uuid-of-tech-team"
}
```

✅ Only Tech Team members (+ OBs, Faculty, Executives) will see this.

**Example 4: OB creating a society-wide meeting**

```json
POST /api/v1/meetings
{
  "topic": "Annual General Meeting",
  "date": "2024-02-01",
  "startTime": "18:00",
  "endTime": "20:00",
  "audience": "members",
  "teamId": null
}
```

✅ Everyone in the society will see this meeting.

### Important Notes

- **Required field**: The `audience` field is **required** when creating meetings (starting from v1.1)
- **Team ID validation**:
  - `team_specific` requires a valid `teamId`
  - Other audience types require `teamId` to be `null`
- **Automatic filtering**: All meeting list endpoints automatically filter results based on the user's viewing permissions
- **Existing meetings**: All pre-v1.1 meetings default to `audience: "members"` (visible to everyone)

---

## Response envelope

Every response with a body is wrapped in this shape:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Success",
  "data": {}
}
```

What goes in `data`:

- **Single resource** — the object itself.
- **Paginated list** — `{ "items": [...], "pagination": { ... } }`.
- **Unpaginated list** (teams, meetings) — `{ "items": [...] }`.
- **204 No Content** — no body at all.

**Pagination object**

```json
{
  "page": 1,
  "limit": 20,
  "total": 45,
  "totalPages": 3,
  "hasNextPage": true,
  "hasPreviousPage": false
}
```

---

## Error format

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Invalid input",
  "error": {
    "code": "VALIDATION_ERROR",
    "details": [
      { "field": "password", "issue": "Must be at least 8 characters" }
    ]
  },
  "data": null
}
```

`error.details` is `null` for every error code except `VALIDATION_ERROR`, where it is an array of `{ field, issue }` objects.

**Error codes**

| HTTP | code               | when                                                |
| ---- | ------------------ | --------------------------------------------------- |
| 400  | `VALIDATION_ERROR` | Missing or invalid field                            |
| 401  | `UNAUTHENTICATED`  | No token, bad token, or wrong password              |
| 403  | `FORBIDDEN`        | Role not allowed                                    |
| 404  | `NOT_FOUND`        | Resource doesn't exist                              |
| 409  | `CONFLICT`         | Duplicate email, delete self, last OB, etc.         |
| 409  | `MEETING_CLASH`    | Meeting time overlaps an existing scheduled meeting |

For `MEETING_CLASH`, `data` is not null — it contains `{ "clashes": [ <Meeting>, ... ] }`.

---

## Data shapes

### User

```json
{
  "id": "uuid",
  "name": "Priyanshu Yadav",
  "email": "priyanshu@techspace.com",
  "role": "team_lead",
  "obTitle": null,
  "teams": [{ "teamId": "uuid", "teamName": "Tech Team", "position": "lead" }]
}
```

`obTitle` is a string for `ob` role (e.g. `"President"`), `null` for everyone else.  
`teams` is an empty array when the user belongs to no teams.  
`password` is never returned.

### Team

```json
{
  "id": "uuid",
  "name": "Tech Team",
  "type": "core",
  "description": "Builds and maintains society tech",
  "leads": [{ "id": "uuid", "name": "Priyanshu Yadav" }],
  "memberCount": 12
}
```

The detail view (`GET /teams/:id`) adds a `members` array:

```json
"members": [
  { "id": "uuid", "name": "Priyanshu Yadav", "position": "lead" },
  { "id": "uuid", "name": "Riya Sharma", "position": "member" }
]
```

### Meeting

```json
{
  "id": "uuid",
  "type": "core",
  "color": "#0D9488",
  "team": { "id": "uuid", "name": "Tech Team" },
  "topic": "Website Planning",
  "date": "2026-11-20",
  "startTime": "15:00",
  "endTime": "16:00",
  "audience": "team_specific",
  "note": "Bring laptops",
  "location": "Room 204",
  "link": null,
  "createdBy": { "id": "uuid", "name": "Priyanshu Yadav" },
  "status": "scheduled"
}
```

| Field      | Notes                                                                                |
| ---------- | ------------------------------------------------------------------------------------ |
| `type`     | Set by server: `"ob"` / `"core"` / `"subclub"`                                       |
| `color`    | Set by server: ob = `#1E3A8A`, core = `#0D9488`, subclub = `#7C3AED`                 |
| `team`     | `null` for OB meetings                                                               |
| `audience` | `"ob_only"` / `"leads_only"` / `"members"` / `"team_specific"` — controls visibility |
| `status`   | `"scheduled"` or `"cancelled"`                                                       |

### Announcement

```json
{
  "id": "uuid",
  "type": "society",
  "team": null,
  "title": "Annual Techfest",
  "content": "Full announcement body here.",
  "priority": "urgent",
  "isPinned": true,
  "createdBy": { "id": "uuid", "name": "Aman Verma" },
  "createdAt": "2026-11-20T10:00:00.000Z",
  "updatedAt": null
}
```

`type` is set by the server: `"society"` when no `teamId`, `"team"` otherwise.  
`updatedAt` is `null` until the first edit.

## Auth routes

### `POST /api/v1/auth/login`

Public. No token required.

**Body**

| Field      | Type   | Required | Notes            |
| ---------- | ------ | -------- | ---------------- |
| `email`    | string | ✅       | Case-insensitive |
| `password` | string | ✅       |                  |

**200 OK**

```json
{
  "token": "eyJhbGci...",
  "user": { <User> }
}
```

**Errors**

| Status | Code               | Reason                                             |
| ------ | ------------------ | -------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Missing email or password, or invalid email format |
| 401    | `UNAUTHENTICATED`  | Email not found or wrong password                  |

---

### `GET /api/v1/auth/me`

Returns the currently authenticated user.

**Auth** — any role.

**200 OK** — `data` is a `User` object. `password` is never included.

**Errors**

| Status | Code              | Reason                       |
| ------ | ----------------- | ---------------------------- |
| 401    | `UNAUTHENTICATED` | No / invalid / expired token |

---

### `POST /api/v1/auth/change-password`

**Auth** — any role.

**Body**

| Field             | Type   | Required | Notes                          |
| ----------------- | ------ | -------- | ------------------------------ |
| `currentPassword` | string | ✅       | Must match the stored password |
| `newPassword`     | string | ✅       | Min 8 characters, max 100      |

**204 No Content** on success.

After a successful password change, all previously issued tokens for this user become invalid immediately. The user must log in again.

**Errors**

| Status | Code               | Reason                                                    |
| ------ | ------------------ | --------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | `newPassword` under 8 characters, or either field missing |
| 401    | `UNAUTHENTICATED`  | `currentPassword` is wrong                                |

---

## User routes

### `GET /api/v1/users`

**Auth** — any role.

**Query parameters**

| Param    | Type    | Required | Notes                                                               |
| -------- | ------- | -------- | ------------------------------------------------------------------- |
| `role`   | string  | ❌       | Filter by role: `ob`, `faculty`, `executive`, `team_lead`, `member` |
| `teamId` | string  | ❌       | Filter users who belong to this team                                |
| `q`      | string  | ❌       | Search by name or email (case-insensitive substring)                |
| `page`   | integer | ❌       | Default `1`                                                         |
| `limit`  | integer | ❌       | Default `20`, max `100`                                             |

**200 OK** — paginated list.

```json
{
  "items": [ <User>, ... ],
  "pagination": { ... }
}
```

Soft-deleted users never appear.

**Errors**

| Status | Code               | Reason                                   |
| ------ | ------------------ | ---------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid `role`, `page`, or `limit` value |

---

### `GET /api/v1/users/:id`

**Auth** — any role.

**Path params** — `id`: user UUID.

**200 OK** — `data` is a `User` object.

**Errors**

| Status | Code        | Reason                         |
| ------ | ----------- | ------------------------------ |
| 404    | `NOT_FOUND` | User not found or soft-deleted |

---

### `POST /api/v1/users`

**Auth** — `faculty` or `team_lead`.

**Team Lead Restriction:** Team Leads can only create users with `role: "member"`. Faculty can create users with any role.

**Body**

| Field      | Type   | Required | Notes                                                                       |
| ---------- | ------ | -------- | --------------------------------------------------------------------------- |
| `name`     | string | ✅       | 1–100 characters, trimmed                                                   |
| `email`    | string | ✅       | Valid email, stored lowercase, must be unique                               |
| `password` | string | ✅       | Min 8 characters, max 100; stored as bcrypt hash                            |
| `role`     | string | ✅       | One of: `ob`, `faculty`, `executive`, `team_lead`, `member`                 |
| `obTitle`  | string | ❌       | Only allowed when `role` is `ob` (e.g. `"President"`)                       |
| `teams`    | array  | ❌       | Array of `{ "teamId": "uuid", "position": "lead" \| "colead" \| "member" }` |

**Cross-field rules** (all validated server-side):

1. `role = "team_lead"` requires at least one entry in `teams` with `position` of `"lead"` or `"colead"`.
2. `position` of `"lead"` or `"colead"` is only valid when `role = "team_lead"`.
3. `obTitle` is only valid when `role = "ob"`. Must be omitted or `null` for all other roles.
4. Every `teamId` in `teams` must exist.

**201 Created** — `data` is the new `User` object (no password).

**Errors**

| Status | Code               | Reason                                                                         |
| ------ | ------------------ | ------------------------------------------------------------------------------ |
| 400    | `VALIDATION_ERROR` | Missing field, bad email, short password, bad role, or cross-field rule broken |
| 403    | `FORBIDDEN`        | Caller is not authorized, or Team Lead trying to create non-member user        |
| 404    | `NOT_FOUND`        | A `teamId` in `teams` does not exist                                           |
| 409    | `CONFLICT`         | Email already in use                                                           |

---

### `PATCH /api/v1/users/:id`

**Auth** — `faculty` only.

**Path params** — `id`: user UUID.

**Body** — send only the fields you want to change. At least one field is required.

| Field      | Type          | Notes                                                                        |
| ---------- | ------------- | ---------------------------------------------------------------------------- |
| `name`     | string        | 1–100 characters                                                             |
| `email`    | string        | Valid email, must be unique                                                  |
| `password` | string        | Min 8 characters; stored as a new bcrypt hash                                |
| `role`     | string        | One of the valid roles                                                       |
| `obTitle`  | string / null | Only valid for `role = "ob"`                                                 |
| `teams`    | array         | Fully **replaces** the user's team list. Send `[]` to remove from all teams. |

_*Important behaviours:*
// Other roles cannot manage teams_

- Cross-field rules are validated against the **final merged state** (existing values combined with your changes).
- Changing `role` away from `ob` automatically clears `obTitle` to `null`.
- A faculty user cannot change their own role (returns `403`).
- Cannot demote the last remaining faculty user (returns `409`).

**200 OK** — `data` is the updated `User`.

**Errors**

| Status | Code               | Reason                                                            |
| ------ | ------------------ | ----------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | No fields sent, invalid value, or cross-field rule broken         |
| 403    | `FORBIDDEN`        | Caller is not faculty, or faculty trying to change their own role |
| 404    | `NOT_FOUND`        | User or a `teamId` doesn't exist                                  |
| 409    | `CONFLICT`         | Email taken, or demoting the last faculty                         |

---

### `DELETE /api/v1/users/:id`

**Auth** — `faculty` only.

**Path params** — `id`: user UUID.

**Soft delete** — sets a `deletedAt` timestamp. The user can no longer log in and is hidden from all list responses. Their meetings, announcements

The user is automatically removed from all teams on deletion.

**204 No Content** on success.

**Errors**

| Status | Code        | Reason                                               |
| ------ | ----------- | ---------------------------------------------------- |
| 403    | `FORBIDDEN` | Caller is not faculty                                |
| 404    | `NOT_FOUND` | User not found or already deleted                    |
| 409    | `CONFLICT`  | Cannot delete yourself, or deleting the last faculty |

---

## Team routes

### `GET /api/v1/teams`

**Auth** — any role.

**Query parameters**

| Param  | Type   | Required | Notes                   |
| ------ | ------ | -------- | ----------------------- |
| `type` | string | ❌       | `"core"` or `"subclub"` |

**200 OK**

```json
{
  "items": [ <Team>, ... ]
}
```

No pagination. `leads` and `memberCount` are computed live from the current user list.

**Errors**

| Status | Code               | Reason               |
| ------ | ------------------ | -------------------- |
| 400    | `VALIDATION_ERROR` | Invalid `type` value |

---

### `GET /api/v1/teams/:id`

**Auth** — any role.

**Path params** — `id`: team UUID.

**200 OK** — `data` is a `Team` object with the full `members` array included.

```json
{
  "id": "uuid",
  "name": "Tech Team",
  "type": "core",
  "description": "...",
  "leads": [{ "id": "uuid", "name": "Priyanshu Yadav" }],
  "memberCount": 2,
  "members": [
    { "id": "uuid", "name": "Priyanshu Yadav", "position": "lead" },
    { "id": "uuid", "name": "Riya Sharma", "position": "member" }
  ]
}
```

**Errors**

| Status | Code        | Reason         |
| ------ | ----------- | -------------- |
| 404    | `NOT_FOUND` | Team not found |

---

### `POST /api/v1/teams`

**Auth** — `faculty` only.

**Body**

| Field         | Type   | Required | Notes                            |
| ------------- | ------ | -------- | -------------------------------- |
| `name`        | string | ✅       | 1–100 characters, must be unique |
| `type`        | string | ✅       | `"core"` or `"subclub"`          |
| `description` | string | ❌       | Optional free text               |

**201 Created** — `data` is the new `Team` (no `members` array, `leads` will be empty until members are added).

**Errors**

| Status | Code               | Reason                                      |
| ------ | ------------------ | ------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Missing `name` or `type`, or invalid `type` |
| 403    | `FORBIDDEN`        | Caller is not faculty                       |
| 409    | `CONFLICT`         | Team name already exists                    |

---

### `PATCH /api/v1/teams/:id`

**Auth** — `faculty` only.

**Path params** — `id`: team UUID.

**Body** — at least one field required.

| Field         | Type          | Notes                   |
| ------------- | ------------- | ----------------------- |
| `name`        | string        | 1–100 characters        |
| `type`        | string        | `"core"` or `"subclub"` |
| `description` | string / null | Pass `null` to clear    |

**200 OK** — `data` is the updated `Team`.

**Errors**

| Status | Code               | Reason                                 |
| ------ | ------------------ | -------------------------------------- |
| 400    | `VALIDATION_ERROR` | No fields sent or invalid value        |
| 403    | `FORBIDDEN`        | Caller is not faculty                  |
| 404    | `NOT_FOUND`        | Team not found                         |
| 409    | `CONFLICT`         | New name already taken by another team |

---

### `DELETE /api/v1/teams/:id`

**Auth** — `faculty` only.

**Path params** — `id`: team UUID.

**Hard delete.** Removes the team entirely. Members of this team are automatically removed from it.

**204 No Content** on success.

**Errors**

| Status | Code        | Reason                                                                                                                                 |
| ------ | ----------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 403    | `FORBIDDEN` | Caller is not faculty                                                                                                                  |
| 404    | `NOT_FOUND` | Team not found                                                                                                                         |
| 409    | `CONFLICT`  | Deleting this team would leave a `team_lead` user with no lead/colead team, **or** the team has upcoming or today's scheduled meetings |

---

### `PUT /api/v1/teams/:id/members/:userId`

Add a user to a team, or update their position if already a member.

**Auth** — `faculty`, `ob`, or the `team_lead` who leads/co-leads this team.

**Team Lead Restrictions:**

- Cannot modify their own position
- Cannot assign or modify `lead` or `colead` positions (only Faculty can)
- Cannot add or modify Faculty or OB members (only Faculty/OB can)
- Can only manage members with role `member`, `team_lead`, or `executive`

**Path params**

| Param    | Notes     |
| -------- | --------- |
| `id`     | Team UUID |
| `userId` | User UUID |

**Body**

| Field      | Type   | Required | Notes                               |
| ---------- | ------ | -------- | ----------------------------------- |
| `position` | string | ✅       | `"lead"`, `"colead"`, or `"member"` |

**Rule:** `"lead"` or `"colead"` position can only be assigned to a user whose `role` is `"team_lead"`.

**200 OK** — `data` is the updated `Team` including the full `members` array.

**Errors**

| Status | Code               | Reason                                                                 |
| ------ | ------------------ | ---------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Invalid `position`, or assigning lead/colead to a non-`team_lead` user |
| 403    | `FORBIDDEN`        | Caller is not authorized, or Team Lead trying restricted action        |
| 404    | `NOT_FOUND`        | Team or user not found                                                 |

---

### `DELETE /api/v1/teams/:id/members/:userId`

Remove a user from a team.

**Auth** — `faculty`, `ob`, or the `team_lead` who leads/co-leads this team.

**Team Lead Restrictions:**

- Cannot remove themselves
- Cannot remove users with `lead` or `colead` positions (only Faculty can)
- Cannot remove Faculty or OB members (only Faculty/OB can)

**Path params**

| Param    | Notes     |
| -------- | --------- |
| `id`     | Team UUID |
| `userId` | User UUID |

**204 No Content** on success.

**Errors**

| Status | Code               | Reason                                                                |
| ------ | ------------------ | --------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Removing this user would leave a `team_lead` with no lead/colead team |
| 403    | `FORBIDDEN`        | Caller is not authorized, or Team Lead trying restricted action       |
| 404    | `NOT_FOUND`        | Team not found, user not found, or user is not a member of this team  |

---

## Dashboard route

### `GET /api/v1/dashboard`

Returns everything the dashboard page needs in one call.

**Auth** — any role.

**200 OK**

```json
{
  "counts": {
    "members": 120,
    "officeBearers": 6,
    "executives": 10,
    "teamLeads": 14,
    "faculty": 3
  },
  "officeBearers": [
    { "id": "uuid", "name": "Aman Verma", "obTitle": "President" }
  ],
  "executives": [{ "id": "uuid", "name": "Neha Singh" }],
  "coreTeams": [
    {
      "id": "uuid",
      "name": "Tech Team",
      "type": "core",
      "leads": [{ "id": "uuid", "name": "Priyanshu Yadav" }],
      "memberCount": 12
    }
  ],
  "subClubs": [
    {
      "id": "uuid",
      "name": "Design Club",
      "type": "subclub",
      "leads": [{ "id": "uuid", "name": "Kabir Mehta" }],
      "memberCount": 8
    }
  ]
}
```

Soft-deleted users are excluded from all counts and lists.

**Errors**

| Status | Code              | Reason             |
| ------ | ----------------- | ------------------ |
| 401    | `UNAUTHENTICATED` | No / invalid token |

---

## Meeting routes

### `GET /api/v1/meetings`

**Auth** — any role.

**Query parameters**

| Param      | Type   | Required | Notes                                                          |
| ---------- | ------ | -------- | -------------------------------------------------------------- |
| `from`     | string | ✅       | Start of date range, `YYYY-MM-DD`                              |
| `to`       | string | ✅       | End of date range, `YYYY-MM-DD`                                |
| `type`     | string | ❌       | `"ob"`, `"core"`, or `"subclub"`                               |
| `teamId`   | string | ❌       | Filter to one team's meetings                                  |
| `audience` | string | ❌       | `"ob_only"`, `"leads_only"`, `"members"`, or `"team_specific"` |
| `status`   | string | ❌       | `"scheduled"` (default), `"cancelled"`, or `"all"`             |

The range between `from` and `to` cannot exceed **62 days**.  
By default (no `status` param), only `"scheduled"` meetings are returned. Cancelled meetings are hidden unless `status=cancelled` or `status=all`.

**⚠️ Automatic Filtering**: Results are automatically filtered based on your role and audience visibility. See [Meeting Audience System](#meeting-audience-system).

Results are sorted by `date` then `startTime` ascending.

**200 OK**

```json
{
  "items": [ <Meeting>, ... ]
}
```

**Errors**

| Status | Code               | Reason                                                                                                 |
| ------ | ------------------ | ------------------------------------------------------------------------------------------------------ |
| 400    | `VALIDATION_ERROR` | Missing `from`/`to`, bad date format, `from` > `to`, range > 62 days, or invalid `type`/`status` value |
| 401    | `UNAUTHENTICATED`  | No / invalid token                                                                                     |

---

### `GET /api/v1/meetings/:id`

**Auth** — any role.

**Path params** — `id`: meeting UUID.

**200 OK** — `data` is a `Meeting` object.

**Errors**

| Status | Code        | Reason            |
| ------ | ----------- | ----------------- |
| 404    | `NOT_FOUND` | Meeting not found |

---

### `POST /api/v1/meetings/check-clash`

Live clash check without saving anything. Use this to show a warning while the user fills out the form.

**Auth** — any role.

**Body**

| Field              | Type          | Required | Notes                                                                            |
| ------------------ | ------------- | -------- | -------------------------------------------------------------------------------- |
| `date`             | string        | ✅       | `YYYY-MM-DD`                                                                     |
| `startTime`        | string        | ✅       | `HH:mm` 24-hour                                                                  |
| `endTime`          | string        | ✅       | `HH:mm` 24-hour, must be after `startTime`                                       |
| `excludeMeetingId` | string / null | ❌       | Pass the meeting's own ID when checking an edit, so it doesn't clash with itself |

**200 OK — no clash**

```json
{ "hasClash": false, "clashes": [] }
```

**200 OK — clash found**

```json
{
  "hasClash": true,
  "clashes": [ <Meeting>, ... ]
}
```

**Errors**

| Status | Code               | Reason                                                        |
| ------ | ------------------ | ------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Missing field, bad format, or `endTime` not after `startTime` |

---

### `POST /api/v1/meetings`

**Auth** — `ob`, `faculty`, `executive`, or `team_lead`.

**Query parameters**

| Param              | Type     | Notes                                      |
| ------------------ | -------- | ------------------------------------------ |
| `acknowledgeClash` | `"true"` | Force-save despite clash (alias: `force`)  |
| `force`            | `"true"` | Same as `acknowledgeClash` (both accepted) |

**Body**

| Field       | Type          | Required    | Notes                                                                                                            |
| ----------- | ------------- | ----------- | ---------------------------------------------------------------------------------------------------------------- |
| `topic`     | string        | ✅          | 1–200 characters                                                                                                 |
| `date`      | string        | ✅          | `YYYY-MM-DD`                                                                                                     |
| `startTime` | string        | ✅          | `HH:mm` 24-hour                                                                                                  |
| `endTime`   | string        | ✅          | `HH:mm`, must be after `startTime`                                                                               |
| `audience`  | string        | ✅          | `"ob_only"`, `"leads_only"`, `"members"`, or `"team_specific"` — See [Audience System](#meeting-audience-system) |
| `teamId`    | string / null | Conditional | Required for `team_specific` audience. Must be `null` for other audiences                                        |
| `note`      | string        | ❌          | Short optional note                                                                                              |
| `location`  | string        | ❌          | Room name or location                                                                                            |
| `link`      | string        | ❌          | Valid URL (meet/zoom link)                                                                                       |

**Server-set fields** (never send these): `type`, `color`, `createdBy`, `status`.

**Rules:**

- **Audience permissions**: Your role determines which `audience` values you can use (see [Creation Matrix](#meeting-audience-system))
- A `team_lead` can only create `team_specific` meetings for teams they lead or co-lead
- An `executive` can create `leads_only` and `team_specific` meetings
- OBs and faculty can create all audience types
- `team_specific` requires a valid `teamId`; other audiences require `teamId` to be `null`
- If `endTime` is not strictly after `startTime`, returns `400`
- **Clash check**: Returns `409` if the time overlaps any scheduled meeting (regular or tentative) on that date
- **Tentative overlap**: Also checks against tentative meetings - returns `409` if date/time falls within tentative range
- Use `?force=true` or `?acknowledgeClash=true` to override and save anyway

**Overlap rule:** `newStart < existingEnd AND newEnd > existingStart AND existing.status == "scheduled"`

**201 Created** — `data` is the new `Meeting`.

**Errors**

| Status | Code               | Reason                                                                                         |
| ------ | ------------------ | ---------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Missing field, bad format, `endTime` not after `startTime`, invalid `audience`, or invalid URL |
| 403    | `FORBIDDEN`        | Your role cannot create meetings with this `audience`, or trying to use a team you don't lead  |
| 404    | `NOT_FOUND`        | `teamId` doesn't exist                                                                         |
| 409    | `MEETING_CLASH`    | Time overlaps another scheduled meeting (data contains `clashes` array)                        |

**403 messages:**

- Wrong audience for role: `"Your role (member) cannot create meetings with audience 'leads_only'"`
- Team lead without permission: `"You can only assign meetings to teams you lead or co-lead"`
- Audience/teamId mismatch: `"teamId is required for team_specific audience"` or `"teamId must be null for 'leads_only' audience type"`
  | `force` | `"true"` | Same as `acknowledgeClash` (both accepted) |

**Body**

| Field       | Type          | Required    | Notes                                                                                      |
| ----------- | ------------- | ----------- | ------------------------------------------------------------------------------------------ |
| `topic`     | string        | ✅          | 1–200 characters                                                                           |
| `date`      | string        | ✅          | `YYYY-MM-DD`                                                                               |
| `startTime` | string        | ✅          | `HH:mm` 24-hour                                                                            |
| `endTime`   | string        | ✅          | `HH:mm`, must be after `startTime`                                                         |
| `teamId`    | string / null | Conditional | Required for `team_lead`. OBs and faculty omit it (or pass `null`) to create an OB meeting |
| `note`      | string        | ❌          | Short optional note                                                                        |
| `location`  | string        | ❌          | Room name or location                                                                      |
| `link`      | string        | ❌          | Valid URL (meet/zoom link)                                                                 |

**Server-set fields** (never send these): `type`, `color`, `createdBy`, `status`.

**Rules:**

- A `team_lead` must supply a `teamId` for a team they lead or co-lead.
- An OB or faculty can create either an OB meeting (no `teamId`) or a team meeting (with `teamId`).
- If `endTime` is not strictly after `startTime`, returns `400`.
- **Clash check**: Returns `409` if the time overlaps any scheduled meeting (regular or tentative) on that date
- **Tentative overlap**: Also checks against tentative meetings - returns `409` if date/time falls within tentative range
- Use `?force=true` or `?acknowledgeClash=true` to override and save anyway

**Overlap rule:** `newStart < existingEnd AND newEnd > existingStart AND existing.status == "scheduled"`

**201 Created** — `data` is the new `Meeting`.

**Errors**

| Status | Code               | Reason                                                                                                |
| ------ | ------------------ | ----------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Missing field, bad format, `endTime` not after `startTime`, or invalid URL                            |
| 403    | `FORBIDDEN`        | `team_lead` trying to create an OB meeting (no `teamId`), or `team_lead` using a team they don't lead |
| 404    | `NOT_FOUND`        | `teamId` doesn't exist                                                                                |
| 409    | `MEETING_CLASH`    | Time overlaps another scheduled meeting (data contains `clashes` array)                               |

**403 messages:**

- Team lead without teamId: `"Only OBs and faculty can create or change a meeting to an OB meeting"`
- Team lead with wrong team: `"You can only assign meetings to teams you lead or co-lead"`

---

### `PATCH /api/v1/meetings/:id`

**Auth** — creator of the meeting, or faculty (faculty can edit any meeting).

**Path params** — `id`: meeting UUID.

**Query parameters**

| Param              | Type     | Notes                      |
| ------------------ | -------- | -------------------------- |
| `acknowledgeClash` | `"true"` | Force-save despite a clash |

**Body** — send only the fields you want to change. At least one is required.

| Field       | Type          | Notes                                                                                                                                                                                        |
| ----------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `topic`     | string        | 1–200 characters                                                                                                                                                                             |
| `date`      | string        | `YYYY-MM-DD`                                                                                                                                                                                 |
| `startTime` | string        | `HH:mm`                                                                                                                                                                                      |
| `endTime`   | string        | `HH:mm`                                                                                                                                                                                      |
| `note`      | string / null | Pass `null` to clear                                                                                                                                                                         |
| `location`  | string / null | Pass `null` to clear                                                                                                                                                                         |
| `link`      | string / null | Valid URL or `null`                                                                                                                                                                          |
| `teamId`    | string / null | Reassign the meeting's team. Pass a team UUID to change teams (OB/faculty: any team; `team_lead`: only a team they lead/co-lead). Pass `null` to convert to an OB meeting — OB/faculty only. |

**Rules:**

- Cannot edit a cancelled meeting (returns `409 CONFLICT`).
- Clash check runs only when `date`, `startTime`, or `endTime` is changing. If only `note`, `location`, `topic`, etc. change with no time change, no clash check is performed.
- Uses `?acknowledgeClash=true` to override a clash, same as create.

**200 OK** — `data` is the updated `Meeting`.

**Errors**

| Status | Code               | Reason                                                                                                                                       |
| ------ | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | No fields sent, bad format, or `endTime` not after `startTime`                                                                               |
| 403    | `FORBIDDEN`        | Not the creator or faculty; or `team_lead` trying to convert to OB meeting (`teamId: null`); or `team_lead` assigning a team they don't lead |
| 404    | `NOT_FOUND`        | Meeting not found, or `teamId` doesn't exist                                                                                                 |
| 409    | `CONFLICT`         | Meeting is already cancelled                                                                                                                 |
| 409    | `MEETING_CLASH`    | Time change causes an overlap                                                                                                                |

**403 messages:**

- Not creator/faculty: `"Only the creator or faculty can edit this meeting"`
- Team lead trying OB meeting: `"Only OBs and faculty can create or change a meeting to an OB meeting"`
- Team lead with wrong team: `"You can only assign meetings to teams you lead or co-lead"`

---

### `POST /api/v1/meetings/:id/cancel`

Soft cancel — sets status to `"cancelled"`. The meeting stays in the database and still appears on the calendar when filtered by `status=cancelled`.

**Auth** — creator of the meeting, or faculty (faculty can cancel any meeting).

**Path params** — `id`: meeting UUID.

No body.

**200 OK** — `data` is the meeting with `"status": "cancelled"`.

**Errors**

| Status | Code        | Reason                               |
| ------ | ----------- | ------------------------------------ |
| 403    | `FORBIDDEN` | Caller is not the creator or faculty |
| 404    | `NOT_FOUND` | Meeting not found                    |
| 409    | `CONFLICT`  | Meeting is already cancelled         |

---

### `DELETE /api/v1/meetings/:id`

**Auth** — `ob` or `faculty`.

**Path params** — `id`: meeting UUID.

**Hard delete.** Permanently removes the meeting

**204 No Content** on success.

**Errors**

| Status | Code        | Reason                      |
| ------ | ----------- | --------------------------- |
| 403    | `FORBIDDEN` | Caller is not OB or faculty |
| 404    | `NOT_FOUND` | Meeting not found           |

---

## Tentative Meeting routes

**What are Tentative Meetings?**

Tentative meetings allow admins and team leads to "block" date/time ranges when the exact meeting schedule is not yet confirmed. This helps coordinate scheduling by warning others when they try to book meetings during tentative periods.

**Key Features:**

- **Date ranges**: Specify `startDate` to `endDate` (can be same day or span multiple days)
- **Optional time ranges**: Can specify `startTime`/`endTime`, or leave blank for all-day
- **Clash warnings**: Creating regular or tentative meetings during tentative periods triggers a `409` error
- **Force override**: Use `?force=true` to save anyway despite overlaps
- **Bidirectional**: Regular meetings also check for tentative meeting clashes

### `GET /api/v1/tentative-meetings`

**Auth** — any role.

**Query parameters**

| Param    | Type   | Required | Notes                                                  |
| -------- | ------ | -------- | ------------------------------------------------------ |
| `from`   | string | ❌       | Filter: tentative meetings overlapping this date range |
| `to`     | string | ❌       | Must be used with `from`. Format: `YYYY-MM-DD`         |
| `teamId` | string | ❌       | Filter by team                                         |
| `status` | string | ❌       | `"scheduled"` (default), `"cancelled"`, or `"all"`     |

**200 OK** — `data.items` is an array of `TentativeMeeting` objects.

**Tentative Meeting shape:**

```json
{
  "id": "uuid",
  "type": "ob" | "core" | "subclub",
  "color": "#1E3A8A",
  "team": { "id": "uuid", "name": "string" } | null,
  "topic": "Planning Week",
  "startDate": "2026-11-20",
  "endDate": "2026-11-25",
  "startTime": "14:00" | null,
  "endTime": "16:00" | null,
  "note": "string" | null,
  "location": "string" | null,
  "link": "string" | null,
  "status": "scheduled" | "cancelled",
  "createdBy": { "id": "uuid", "name": "string" },
  "createdAt": "2026-11-15T10:00:00.000Z",
  "updatedAt": "2026-11-15T12:00:00.000Z" | null
}
```

**Notes:**

- If `startTime`/`endTime` are `null`, the tentative period is all-day
- Date range is inclusive (`startDate` and `endDate` both included)
- Default: only `scheduled` tentative meetings are returned

---

### `GET /api/v1/tentative-meetings/:id`

**Auth** — any role.

**Path params** — `id`: tentative meeting UUID.

**200 OK** — `data` is a `TentativeMeeting` object.

**Errors**

| Status | Code        | Reason                      |
| ------ | ----------- | --------------------------- |
| 404    | `NOT_FOUND` | Tentative meeting not found |

---

### `POST /api/v1/tentative-meetings`

**Auth** — `ob` or `team_lead`.

**Query parameters**

| Param   | Type     | Notes                                        |
| ------- | -------- | -------------------------------------------- |
| `force` | `"true"` | Save despite overlaps with existing meetings |

**Body**

| Field       | Type          | Required    | Notes                                                         |
| ----------- | ------------- | ----------- | ------------------------------------------------------------- |
| `topic`     | string        | ✅          | 1–200 characters                                              |
| `startDate` | string        | ✅          | `YYYY-MM-DD`                                                  |
| `endDate`   | string        | ✅          | `YYYY-MM-DD`, must be on or after `startDate`                 |
| `startTime` | string / null | Conditional | `HH:mm`. Must provide both or neither                         |
| `endTime`   | string / null | Conditional | `HH:mm`, must be after `startTime`                            |
| `teamId`    | string / null | Conditional | Required for `team_lead`. OBs and faculty omit for OB meeting |
| `note`      | string        | ❌          | Optional note                                                 |
| `location`  | string        | ❌          | Room or location                                              |
| `link`      | string        | ❌          | Valid URL                                                     |

**Rules:**

- Clash check returns `409` if overlapping scheduled meetings/tentatives exist
- Use `?force=true` to override and save anyway

**201 Created** — includes tentative meeting + `warning` + `overlaps` details if forced.

**Errors**

| Status | Code               | Reason                                                                                    |
| ------ | ------------------ | ----------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Missing field, invalid format, date/time validation failed                                |
| 403    | `FORBIDDEN`        | `team_lead` trying to create an OB meeting (no `teamId`), or using a team they don't lead |
| 404    | `NOT_FOUND`        | `teamId` doesn't exist                                                                    |
| 409    | `MEETING_CLASH`    | Overlaps existing meetings. Use `?force=true` to override                                 |

**403 messages:**

- Team lead without teamId: `"Only OBs and faculty can create or change a tentative meeting to an OB meeting"`
- Team lead with wrong team: `"You can only assign tentative meetings to teams you lead or co-lead"`

---

### `PATCH /api/v1/tentative-meetings/:id`

**Auth** — creator, or faculty (faculty can edit any tentative meeting).

**Query param** — `force="true"` to update despite overlaps.

**Body** — partial update (at least one field required).

**200 OK** — updated tentative meeting + warnings/overlaps if applicable.

---

### `POST /api/v1/tentative-meetings/:id/cancel`

**Auth** — creator, or faculty (faculty can cancel any tentative meeting).

Soft cancel (sets status to `"cancelled"`).

**200 OK** — cancelled tentative meeting.

---

### `DELETE /api/v1/tentative-meetings/:id`

**Auth** — `ob` or `faculty`.

Hard delete.

**204 No Content** — successful deletion.

---

## Announcement routes

### `GET /api/v1/announcements`

**Auth** — any role.

**Query parameters**

| Param      | Type    | Required | Notes                              |
| ---------- | ------- | -------- | ---------------------------------- |
| `type`     | string  | ❌       | `"society"` or `"team"`            |
| `teamId`   | string  | ❌       | Filter to one team's announcements |
| `isPinned` | string  | ❌       | `"true"` or `"false"`              |
| `priority` | string  | ❌       | `"normal"` or `"urgent"`           |
| `page`     | integer | ❌       | Default `1`                        |
| `limit`    | integer | ❌       | Default `20`, max `100`            |

**Sorting:** Pinned announcements (`isPinned: true`) always come first, sorted by `createdAt DESC`. Unpinned follow, also sorted by `createdAt DESC`.

**200 OK** — paginated list.

```json
{
  "items": [ <Announcement>, ... ],
  "pagination": { ... }
}
```

**Errors**

| Status | Code               | Reason                                                                         |
| ------ | ------------------ | ------------------------------------------------------------------------------ |
| 400    | `VALIDATION_ERROR` | Invalid query param value (`type`, `priority`, `isPinned`, `page`, or `limit`) |

---

### `GET /api/v1/announcements/:id`

**Auth** — any role.

**Path params** — `id`: announcement UUID.

**200 OK** — `data` is an `Announcement` object.

**Errors**

| Status | Code        | Reason                 |
| ------ | ----------- | ---------------------- |
| 404    | `NOT_FOUND` | Announcement not found |

---

### `POST /api/v1/announcements`

**Auth** — `ob` or `team_lead`.

**Body**

| Field      | Type          | Required    | Notes                                                                 |
| ---------- | ------------- | ----------- | --------------------------------------------------------------------- |
| `title`    | string        | ✅          | 1–150 characters                                                      |
| `content`  | string        | ✅          | Non-empty                                                             |
| `teamId`   | string / null | Conditional | Required for team announcements. Omit or pass `null` for society-wide |
| `priority` | string        | ❌          | `"normal"` (default) or `"urgent"`                                    |
| `isPinned` | boolean       | ❌          | Default `false`                                                       |

**Rules:**

- If `teamId` is omitted/`null`, only `ob` or `faculty` can create (type becomes `"society"`).
- If `teamId` is provided, a `team_lead` can only post for a team they lead or co-lead. An `ob` or `faculty` can post for any team.
- `type` and `createdBy` are set by the server.

**201 Created** — `data` is the new `Announcement`.

**Errors**

| Status | Code               | Reason                                                                                                                     |
| ------ | ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| 400    | `VALIDATION_ERROR` | Missing title/content, or invalid priority value                                                                           |
| 403    | `FORBIDDEN`        | Role is not `ob` or `team_lead`; or non-OB/faculty trying a society-wide post; or `team_lead` using a team they don't lead |
| 404    | `NOT_FOUND`        | `teamId` doesn't exist                                                                                                     |

---

### `PATCH /api/v1/announcements/:id`

**Auth** — creator of the announcement, or faculty (faculty can edit any announcement).

**Path params** — `id`: announcement UUID.

**Body** — at least one field required.

| Field      | Type    | Notes                    |
| ---------- | ------- | ------------------------ |
| `title`    | string  | 1–150 characters         |
| `content`  | string  | Non-empty                |
| `priority` | string  | `"normal"` or `"urgent"` |
| `isPinned` | boolean |                          |

`updatedAt` is automatically set to the current timestamp on every successful update.

**200 OK** — `data` is the updated `Announcement`.

**Errors**

| Status | Code               | Reason                               |
| ------ | ------------------ | ------------------------------------ |
| 400    | `VALIDATION_ERROR` | No fields sent, or invalid value     |
| 403    | `FORBIDDEN`        | Caller is not the creator or faculty |
| 404    | `NOT_FOUND`        | Announcement not found               |

---

### `DELETE /api/v1/announcements/:id`

**Auth** — creator of the announcement, or faculty (faculty can delete any announcement).

**Path params** — `id`: announcement UUID.

**Hard delete.** Permanently removes the announcement
**204 No Content** on success.

**Errors**

| Status | Code        | Reason                               |
| ------ | ----------- | ------------------------------------ |
| 403    | `FORBIDDEN` | Caller is not the creator or faculty |
| 404    | `NOT_FOUND` | Announcement not found               |

---
