# TchristsFoM Backend API

Production REST API for TchristsFoM. The Next.js site calls this service; there is no frontend here.

## Stack

- Node 20+, TypeScript (strict), Express
- PostgreSQL (Neon-compatible, SSL required)
- Prisma + Prisma Migrate
- Zod, Helmet, CORS allow-list, express-rate-limit, pino
- argon2 passwords; JWT access (15m) + hashed/rotated refresh (7d)
- exceljs / csv-parse / multer for bulk import
- Vitest + Supertest

## Quick start

```bash
cp .env.example .env
# Prefer Neon: neon login && neon deploy   # writes DATABASE_URL + DATABASE_URL_UNPOOLED into .env
# Or set DATABASE_URL / DATABASE_URL_UNPOOLED manually (SSL required)

npm install
npm run db:migrate
npm run seed          # refuses NODE_ENV=production
npm run dev
```

### Neon

- Project linked via `.neon` / `neon.ts` (Postgres only; app auth stays JWT/argon2).
- `neon deploy` pulls `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct).
- Prisma uses pooled URL for the app and `directUrl` for migrations.

Health: `GET /health` → `{ "ok": true }`  
All other routes live under `/v1`.

## Environment

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Postgres connection string (SSL required) |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | ≥32 chars each |
| `WEBSITE_API_KEY` | Bearer key for `POST /v1/verifications` (≥16) |
| `CORS_ORIGINS` | Comma-separated allow-list |
| `VERIFY_RATE_LIMIT_IP_PER_MIN` | Default 30 |
| `VERIFY_RATE_LIMIT_EMAIL_PER_HOUR` | Default 5 |
| `LOGIN_RATE_LIMIT_*` | Default 10 / 15 minutes |
| `APP_BASE_URL` | Public site URL used in email links (`https://www.tchrists.com` in production) |
| `ADMIN_NOTIFY_EMAIL` | Admin inboxes for verification escalations, comma-separated. Default `johnsond@tchrists.com,info@tchrists.com` |
| `VERIFICATION_ESCALATION_EMAIL` | `false` (default): the website sends escalation emails, because Render blocks outgoing SMTP. `true`: this API sends them too (expect duplicates while the website also does) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` | Outgoing mail. Empty `SMTP_HOST` in development logs emails instead of sending |
| `MAIL_FROM` | Sender, e.g. `TchristsFoM <no-reply@tchrists.com>` |
| `MAIL_RELAY_URL` / `MAIL_RELAY_SECRET` | **Production (Render):** send all email through the website, because Render blocks outgoing SMTP. URL `https://www.tchrists.com/api/internal/mail`; the secret (32+ characters) must equal the website's `MAIL_RELAY_SECRET`. When both are set, SMTP settings are ignored |

In production the API logs an error at startup if SMTP or an https `APP_BASE_URL` is missing (and `ADMIN_NOTIFY_EMAIL`, when `VERIFICATION_ESCALATION_EMAIL=true`).

The process **exits on boot** if env validation fails.

## Seed users (dev/test only)

| Email | Password | Role |
|-------|----------|------|
| admin@tchrists.com | Admin123! | admin |
| staff@tchrists.com | Staff123! | staff |

## Public verification

Contract for the Next.js route `POST /api/verify` — **do not change**:

`POST /v1/verifications` with `Authorization: Bearer <WEBSITE_API_KEY>`.

Business outcomes always return **HTTP 200** with `{ reference, status, checkedAt }` where `status` is `verified` | `not_verified` | `unable_to_process`.

- Wrong/missing key → 401
- Validation failures → 400
- Rate limits → 429 (30/min/IP, 5/hour/email)
- Never stores DOB or fullName input on `VerificationEvent`
- **Escalation:** every `not_verified` or `unable_to_process` result is emailed to the admin inboxes with the reference, requester details and the student details entered (Reply-To is the requester). The **website** sends these emails, including when it cannot reach this API at all. This API only sends them itself when `VERIFICATION_ESCALATION_EMAIL=true`. The details are emailed, not stored.

### Retention purge (Render Cron)

```bash
npm run retention:purge
```

Deletes `verification_events` older than **24 months**. On Render, add a Cron Job with that command (e.g. monthly `0 3 1 * *`).

## Auth

| Method | Path | Notes |
|--------|------|-------|
| POST | `/v1/auth/login` | `{ accessToken, refreshToken, user }` |
| POST | `/v1/auth/refresh` | Rotates refresh token |
| POST | `/v1/auth/logout` | Revokes refresh token(s) |
| POST | `/v1/auth/change-password` | Min 10 chars; revokes other sessions |
| POST | `/v1/auth/accept-invite` | Completes invite |
| POST | `/v1/auth/forgot-password` | `{ email }` → always `{ ok: true }`; emails a 1-hour reset link to active users |
| POST | `/v1/auth/reset-password` | `{ token, password }`; single-use (token is tied to the current password); signs out other sessions |

## Admin API (Bearer access token)

List endpoints: `{ data, page, pageSize, total }` (page 1, pageSize 20, max 100).

| Area | Paths |
|------|-------|
| Dashboard | `GET /v1/admin/dashboard` |
| Students | `GET/POST /v1/admin/students`, `GET/PATCH/DELETE :id`, `POST bulk-delete`, `POST import` |
| Student certs | `GET/POST .../students/:id/certifications`, `PATCH/issue/revoke .../student-certifications/:id` |
| Activity | `GET /v1/admin/students/:id/activity` |
| Programmes | `GET/POST/PATCH /v1/admin/certifications` |
| Register | `GET /v1/admin/register`, `GET /v1/admin/register/export.xlsx` |
| Certificates | `GET preview-data`, `GET :recordId/pdf`, `POST issue`, `POST bulk-issue` |
| Terms | `GET /`, `GET /current`, `POST /draft`, `PATCH /:id`, `POST /:id/publish` |
| Settings | `GET/PATCH /v1/admin/settings` |
| Users | `GET /`, `POST /invite` (emails the invite link; returns `inviteEmailSent`), `PATCH /:id` |

### Certificate PDF

`GET /v1/admin/certificates/:recordId/pdf` returns the official A4 certificate as a PDF built on the server (pdfkit) from the saved record and org signatory settings, so it renders the same in every browser. Artwork lives in `assets/certificate/` (copied from the website's `public/images/certificate/`; keep them in sync). Records that are not issued are stamped **DRAFT – NOT ISSUED**; revoked records are stamped **REVOKED**.

### Roles

Admin satisfies staff. Forbidden → `403 { error }`.

Staff can manage students/certs (non-delete), import, issue.  
Admin-only: programmes CRUD, revoke, delete students, terms, settings, users/invite.

### Certificate numbers

`certificate_no = cpd_ref + r_nr + sr_no` (plain concatenation).  
`sr_no` comes from a locked counter row (`sr_no_sequence`); clients cannot set it.

Status machine: `pending → draft → issued → revoked`.  
**`active` is a legacy alias treated as issued-and-currently-valid.** Issue from pending/draft/active; revoke from issued/active. Invalid transitions → 409.

### Import

`POST /v1/admin/students/import` — JSON `{ rows, importValidOnly? }` or multipart `.xlsx`/`.csv` (≤5 MB, ≤5000 rows).

Columns (exact):  
`CPD REF | R / NR | Srno | Certification | Name | Duration | Start Date | Completion Date | Certificate Number | Remarks`

- `row` in errors is **1-based spreadsheet row including the header** (first data row is 2).
- `importValidOnly=false` (default): any failure → import nothing.
- Unknown certifications are row errors (not auto-created).

## Deploy (Render)

1. Web Service, Node 20, build: `npm install && npx prisma generate && npm run build`
2. Start: `npx prisma migrate deploy && npm start`
3. Set env vars; ensure `DATABASE_URL` uses SSL. Public API origin: `https://api.tchristsfom.com`. `CORS_ORIGINS` is the site (`https://www.tchrists.com,https://tchrists.com`), not the API host.
4. `app.set("trust proxy", 1)` is enabled for correct client IPs
5. Cron Job for `npm run retention:purge`

## Scripts

```bash
npm run dev
npm run build && npm start
npm test
npm run seed
npm run retention:purge
npm run db:migrate:dev
```

## Assumptions

1. **Certificate PDF**: generated server-side in `src/modules/certificates/pdf.ts`, mirroring the website's certificate preview layout.
2. **Terms / settings / users** APIs were inferred from the data model and permission matrix as admin-only.
3. **Password hashing**: argon2id (not bcrypt).
4. **Invite flow**: `POST /v1/admin/users/invite` returns `{ user, inviteToken }` once; the admin shares the token for `POST /v1/auth/accept-invite`. Invites expire in 7 days.
5. **Logout**: requires auth; optional `refreshToken` in body — if omitted, all of the user’s refresh tokens are revoked.
6. **CORS**: requests with no `Origin` (server-to-server) are allowed; browser origins must be in `CORS_ORIGINS`.
7. **HTTPS**: in production, requests must be HTTPS (via `x-forwarded-proto` behind Render).
8. **Student create**: creates Student + first StudentCertification in one transaction; `studentId` / `dateOfBirth` optional (verification requires both).
9. **Soft delete**: sets `deleted_at` on student and related certifications; unique `student_id` allows reuse after delete.
10. **Import Srno**: if supplied and unused, it is stored; sequence is advanced past the max imported value.
11. **Global rate limit**: 300 req/min/IP in addition to verification/login limits.
12. **Compiled output**: TypeScript compiles `src/` → `dist/`; start with `node dist/index.js`.

## Certificate status note

Legacy rows may use status `active`. The API treats `active` as issued-and-currently-valid for dashboards, issue/revoke rules, and counts.
