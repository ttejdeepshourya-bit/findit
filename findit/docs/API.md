# FindIt AI REST API Documentation

All protected endpoints require a valid session cookie (`findit_session`, HttpOnly) or `Authorization: Bearer <token>` header, plus `X-Requested-With: FindItAI` on state-changing requests.

## Health & Public Statistics

- `GET /api/health` — Returns service health and whether `GEMINI_API_KEY` is configured.
- `GET /api/stats` — Returns aggregate lost/found/recovery KPIs, sanitized recent recoveries, and active matching weights.

## Authentication

- `POST /api/auth/signup` — Creates a new user account (`email`, `password`, `fullName`, `campusUnit`).
- `POST /api/auth/login` — Authenticates with email and password (`scrypt` verification).
- `POST /api/auth/google` — Verifies a Firebase Google Sign-In ID token via `firebase-admin` and issues a FindIt AI session.
- `POST /api/auth/demo-session` — Starts a clearly labeled demo session (`persona`: `'student' | 'finder' | 'admin'`).
- `POST /api/auth/forgot-password` — Generates a 30-minute password reset token.
- `POST /api/auth/reset-password` — Applies a new password using a valid reset token.
- `POST /api/auth/logout` — Clears session cookie.
- `GET /api/auth/me` — Returns current authenticated `UserProfile`.
- `PATCH /api/auth/profile` — Updates `fullName`, `campusUnit`, and `phoneMasked`.

## Media Uploads

- `POST /api/uploads` — Authenticated base64 image upload (JPEG, PNG, WebP up to 4 MB; magic-byte validated). Returns `{ url }`.
- `GET /uploads/:filename` — Serves uploaded item photographs safely with `X-Content-Type-Options: nosniff`.

## Catalog & Reports

- `GET /api/items` — Paginated search & filtering (`type`, `category`, `location`, `status`, `q`, `dateFrom`, `page`, `limit`). Private clues and storage locations are stripped from public responses.
- `POST /api/lost-items` — Submits a lost item report and runs Agents 1, 2, 4, and 6.
- `POST /api/found-items` — Submits a found item report and runs Agents 1, 2, 4, and 6.

## User Dashboard, Verification & Recovery

- `GET /api/dashboard` — Returns user KPIs, own lost/found reports, potential matches with weighted score breakdowns, claims, and notifications.
- `POST /api/matches/:matchId/request-verification` — Invokes Agent 3 & Agent 4 to initiate a claim and generate private verification questions.
- `GET /api/claims/:claimId` — Returns claim status, verification questions (never `expected_hint`), submitted answers, and recovery record.
- `POST /api/claims/:claimId/submit-answers` — Evaluates claimant answers via Agent 3 and routes deterministically via Agent 6.
- `POST /api/recoveries/:recoveryId/confirm` — Records party or coordinator handover confirmation and completes recovery.
- `POST /api/notifications/:id/read` / `POST /api/notifications/read-all` — Updates notification read state.

## Admin Governance (`role === 'admin'` enforced server-side)

- `GET /api/admin/overview` — Returns system KPIs, users, all items, verification claims with confidential ground truth, weights, audit logs, and 6-agent trace.
- `POST /api/admin/claims/:claimId/decision` — Approves (with safe handover location) or rejects a claim.
- `PATCH /api/admin/matching-weights` — Normalizes and persists matching weights and recalculates pending matches.
- `PATCH /api/admin/items/:type/:id/status` — Updates item status with audit logging.
- `PATCH /api/admin/users/:id/role` — Updates user role with audit logging.
