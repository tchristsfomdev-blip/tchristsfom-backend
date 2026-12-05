# Frontend integration prompt — TchristsFoM API

Copy everything below the line into a Cursor/agent chat in the **Next.js frontend** repo.

---

## ROLE

You are a senior Next.js engineer. Integrate this existing production REST API into the TchristsFoM frontend. Do **not** rebuild the backend. Do **not** change the public verification response contract. Prefer the smallest secure changes that wire real HTTP calls and auth.

## BACKEND BASE

- Local API: `http://localhost:4000`
- Production API: `https://api.tchristsfom.com` (no `/v1`, no trailing slash)
- Health: `GET /health` → `{ "ok": true }`
- All app routes under `/v1` (except `/health`)
- Errors: `{ "error": string, "details"?: unknown }`
- List endpoints: `{ data: T[], page, pageSize, total }` (default page=1, pageSize=20, max 100)

### Frontend env (server-only unless noted)

```env
# Local
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
API_BASE_URL=http://localhost:4000
VERIFICATION_API_URL=http://localhost:4000/v1/verifications
VERIFICATION_API_KEY=<same value as backend WEBSITE_API_KEY — server-only, never commit>

# Production (website host)
NEXT_PUBLIC_SITE_URL=https://www.tchrists.com
NEXT_PUBLIC_API_BASE_URL=https://api.tchristsfom.com
API_BASE_URL=https://api.tchristsfom.com
VERIFICATION_API_URL=https://api.tchristsfom.com/v1/verifications
```

Do not expose `WEBSITE_API_KEY` or JWT secrets to the browser. `https://api.tchristsfom.com` is the API. `https://www.tchrists.com` is the site.

Backend `CORS_ORIGINS` for production: `https://www.tchrists.com,https://tchrists.com`. Local `.env` also allows `http://localhost:3000`. Production returns 403 for plain HTTP, so the API base must be `https://`.

---

## 1) PUBLIC VERIFICATION (existing UI — keep contract)

The browser must keep calling **`POST /api/verify`** on Next.js (same origin).  
That Next route must server-side call the backend:

```http
POST {VERIFICATION_API_URL}
Authorization: Bearer {VERIFICATION_API_KEY}
Content-Type: application/json
```

### Request body (exact)

```json
{
  "requester": {
    "name": "string",
    "organisation": "string",
    "email": "string",
    "purpose": "employment" | "admission" | "other"
  },
  "student": {
    "fullName": "string",
    "studentId": "string",
    "dateOfBirth": "YYYY-MM-DD"
  },
  "consent": true
}
```

### Backend response (HTTP 200 for all business outcomes)

```json
{
  "reference": "SV-YYYYMMDD-XXXXXX",
  "status": "verified" | "not_verified" | "unable_to_process",
  "checkedAt": "ISO-8601"
}
```

### Map backend status codes in the Next proxy

| Backend | Next `/api/verify` should |
|---------|---------------------------|
| 200 + body above | 200 + same body (or existing UI receipt shape derived only from these fields) |
| 400 | 400 `{ error, details? }` |
| 401 | 401 `{ error }` |
| 429 | 429 `{ error }` |
| network / 5xx | treat as `unable_to_process` or 502 — never leak raw upstream errors to the client |

**Rules**

- Never send `VERIFICATION_API_KEY` to the browser.
- Never display address, phone, grades, documents, notes, or other student fields (API does not return them).
- Do not change field names expected by `VerificationForm` unless you update the form in the same PR.
- Limits: name≤120, organisation≤160, email≤180, studentId≤40, fullName≤120; `consent` must be `true`.

Implement/update: `src/app/api/verify/route.ts` to use `VERIFICATION_API_URL` + `VERIFICATION_API_KEY`.

---

## 2) ADMIN / STAFF AUTH

Base: `/v1/auth`

| Method | Path | Body | Success |
|--------|------|------|---------|
| POST | `/v1/auth/login` | `{ email, password }` | `{ accessToken, refreshToken, user: { id, name, email, role } }` |
| POST | `/v1/auth/refresh` | `{ refreshToken }` | new token pair + user |
| POST | `/v1/auth/logout` | optional `{ refreshToken }` | `{ ok: true }` (requires Bearer access) |
| POST | `/v1/auth/change-password` | `{ currentPassword, newPassword }` (min 10) | `{ ok: true }` |
| POST | `/v1/auth/accept-invite` | `{ token, password }` | token pair + user |

### Client auth rules

- Store `accessToken` (15 min) + `refreshToken` (7 days) securely (httpOnly cookies preferred; if localStorage, document XSS risk).
- Send `Authorization: Bearer <accessToken>` on all `/v1/admin/**` calls.
- On 401, try refresh once; if refresh fails, clear session and send user to login.
- Roles: `admin` | `staff`. Admin satisfies staff. Show 403 UI on `{ error: "Forbidden" }`.
- Seed (dev only): `admin@tchrists.com` / `Admin123!`, `staff@tchrists.com` / `Staff123!`.

### Permission matrix (hide/disable UI accordingly)

| Capability | admin | staff |
|------------|:-----:|:-----:|
| View dashboard / students / register / certifications | ✓ | ✓ |
| Add students, add certs to students, import | ✓ | ✓ |
| Edit student / student-cert (non-delete) | ✓ | ✓ |
| Issue / bulk-issue certificates | ✓ | ✓ |
| Programme master create/edit | ✓ | ✗ |
| Revoke certificate | ✓ | ✗ |
| Delete / bulk-delete students | ✓ | ✗ |
| Terms, settings, users/invite | ✓ | ✗ |

---

## 3) ADMIN API MAP

All JSON unless noted. Auth required. Staff minimum unless marked **admin**.

### Dashboard
- `GET /v1/admin/dashboard`  
  → `{ totals: { students, certificatesIssued, pendingDraft, issuedThisMonth }, recentStudents, recentCertificates }`

### Students
- `GET /v1/admin/students?q=&status=active|inactive&certificationId=&page=&pageSize=&sort=createdAt|name|studentId|updatedAt&dir=asc|desc`
- `POST /v1/admin/students`  
  Body: `{ name*, email?, phone?, studentId?, dateOfBirth?, certificationId*, duration*, startDate*, completionDate*, rNr: "R"|"NR", remarks?, cpdRef? }`  
  → creates Student + first StudentCertification in one transaction  
  Note: `studentId` + `dateOfBirth` optional on create; without both, student can never verify publicly.
- `GET /v1/admin/students/:id`
- `PATCH /v1/admin/students/:id` `{ name?, email?, phone?, studentId?, dateOfBirth?, status? }`
- `DELETE /v1/admin/students/:id` **admin** (soft-delete)
- `POST /v1/admin/students/bulk-delete` **admin** `{ ids: string[] }` (max 200)
- `POST /v1/admin/students/import`  
  - multipart: `file` (.xlsx/.csv ≤5MB) + `importValidOnly` optional  
  - or JSON `{ rows: [...], importValidOnly?: boolean }`  
  - Columns: `CPD REF | R / NR | Srno | Certification | Name | Duration | Start Date | Completion Date | Certificate Number | Remarks`  
  - Response: `{ imported, failed, errors: [{ row, messages[] }] }` (`row` is 1-based incl. header; first data row = 2)  
  - `importValidOnly=false` (default): any bad row → import nothing

### Student certifications
- `GET /v1/admin/students/:id/certifications` → `{ data }`
- `POST /v1/admin/students/:id/certifications` `{ certificationId, duration, startDate, completionDate, rNr, remarks?, cpdRef?, certificateNo?, status?: pending|draft }`
- `PATCH /v1/admin/student-certifications/:id` (ignore/strip `srNo` if sent)
- `POST /v1/admin/student-certifications/:id/issue`
- `POST /v1/admin/student-certifications/:id/revoke` **admin**
- Status machine: `pending → draft → issued → revoked`; legacy `active` ≈ issued. Invalid transition → 409.

### Activity
- `GET /v1/admin/students/:id/activity` → `{ data }`

### Programmes (certifications master)
- `GET /v1/admin/certifications` → `{ data }`
- `POST /v1/admin/certifications` **admin** `{ title, defaultDuration, active? }`
- `PATCH /v1/admin/certifications/:id` **admin** `{ title?, defaultDuration?, active? }`

### Register
- `GET /v1/admin/register?q=&status=&page=&pageSize=`  
  rows: `{ cpdRef, rNr, srNo, certification, name, duration, startDate, completionDate, certificateNo, remarks, status }`
- `GET /v1/admin/register/export.xlsx` → download (same headers as import template)

### Certificates
- `GET /v1/admin/certificates/preview-data?studentId=&recordId=`  
  → `{ studentName, certification, duration, completionDate, certificateNo, cpdRef, signatories: { authorised, academic, accreditation } }`  
  Use this for client-side PDF/print. Backend PDF is stubbed.
- `POST /v1/admin/certificates/issue` `{ recordId }`
- `POST /v1/admin/certificates/bulk-issue` `{ recordIds: string[] }` (max 200) → `{ issued, failed: [{ recordId, error }] }`

### Terms **admin**
- `GET /v1/admin/terms`
- `GET /v1/admin/terms/current`
- `POST /v1/admin/terms/draft` `{ content, showOnCertificate?, showOnVerification? }`
- `PATCH /v1/admin/terms/:id` (draft only)
- `POST /v1/admin/terms/:id/publish`

### Settings **admin**
- `GET /v1/admin/settings`
- `PATCH /v1/admin/settings` `{ name?, logoUrl?, defaultCpdRef?, certificateNumberHint?, signatoryAuthorised?, signatoryAcademic?, signatoryAccreditation? }`

### Users **admin**
- `GET /v1/admin/users`
- `POST /v1/admin/users/invite` `{ name, email, role: "admin"|"staff" }` → `{ user, inviteToken }` (show token once / build accept-invite link)
- `PATCH /v1/admin/users/:id` `{ name?, role?, status?: active|invited|deactivated }`

---

## 4) IMPLEMENTATION GUIDANCE FOR THE FRONTEND

1. Add a small typed API client (fetch wrapper) with base URL, JSON parsing, and 401→refresh.
2. Wire public verify proxy first (highest priority — already has UI).
3. Wire admin login + dashboard next.
4. Students list/create/import, then register export, then certificates issue/preview.
5. Admin-only screens: programmes, terms, settings, users.
6. Dates: always `YYYY-MM-DD` in JSON.
7. Certificate numbers are server-generated (`cpdRef + rNr + srNo`); do not invent `srNo` in the UI.
8. Keep UI dumb: no business rules that contradict the API state machine.

## 5) ACCEPTANCE CHECKLIST

- [ ] `.env.local` has `VERIFICATION_API_URL` + `VERIFICATION_API_KEY`
- [ ] Browser verify form still posts to `/api/verify` only
- [ ] Verified / not_verified / unable_to_process render correctly from backend statuses
- [ ] Admin login stores tokens; dashboard loads from Neon-backed API
- [ ] Staff cannot see/delete/revoke/settings/users (UI + 403 handling)
- [ ] Import + register export work with the shared column headers
- [ ] Certificate preview uses `preview-data` (no dependency on backend PDF)

## 6) OUT OF SCOPE

- Do not regenerate Prisma schema or Express routes.
- Do not enable Neon Auth on the frontend.
- Do not expose API keys or refresh tokens in client bundles if avoidable.
