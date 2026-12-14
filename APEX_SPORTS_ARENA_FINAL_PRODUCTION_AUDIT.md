# APEX SPORTS ARENA — FINAL PRODUCTION AUDIT & REMEDIATION REPORT

**Audit Branch:** `production-final-audit`  
**Audit Date:** 2026-12-14  
**Repository:** `https://github.com/karthick-2006-15/barath-turf`  
**Hosting Provider:** FlareLax (preserved)  
**Target Production Domains:**
- Frontend: `https://apexsportarena.online` (`https://www.apexsportarena.online`)
- Backend API: `https://api.apexsportarena.online`

---

## 1. Executive Summary

A full-stack code, security, database, API, PWA, SEO, and deployment audit was performed on Apex Sports Arena on branch `production-final-audit`. Live checks against `https://apexsportarena.online`, `https://www.apexsportarena.online`, `https://api.apexsportarena.online/api/health`, and MongoDB Atlas confirmed that core booking, Razorpay Checkout verification, manual Cash/UPI ledgers, slot locking, and RBAC are operational—while identifying **one CRITICAL authentication bypass (`GET /api/contact` & `PATCH /api/contact/{id}/status` unauthenticated)**, **multiple HIGH/MEDIUM hardening gaps** (unauthenticated legacy upload endpoint, missing login rate limiting, public Swagger `/docs` in production, production frontend pointing to `api-barath-turf.flarelax.space` instead of `api.apexsportarena.online`, third-party `assets.emergent.sh` script in `index.html`, unused `mock.js` / `BookingSystem.jsx`, and missing SEO files).

All confirmed in-code issues were remediated safely on branch `production-final-audit`, verified by **43 passing backend regression tests**, a clean **`craco build` production bundle**, and live endpoint probes. Remaining external/manual deployment actions are documented explicitly below.

**Final Classification:** **B. READY AFTER MANUAL CONFIGURATION** *(once `production-final-audit` is merged/deployed to FlareLax with `APP_ENV=production`, `REACT_APP_BACKEND_URL=https://api.apexsportarena.online`, and live Razorpay credentials verified).*

---

## 2. Architecture Overview

| Layer | Technology / Details | Key Paths |
|---|---|---|
| Frontend | React 18, React Router v7, Tailwind CSS 3, Framer Motion, Axios, jsPDF, Lucide | [`frontend/src/App.js`](frontend/src/App.js), [`frontend/src/lib/api.js`](frontend/src/lib/api.js) |
| Backend | Python 3.11 (Docker), FastAPI 0.110.1, Uvicorn 0.25.0, Motor 3.7.1 / PyMongo | [`backend/server.py`](backend/server.py), [`backend/Dockerfile`](backend/Dockerfile) |
| Database | MongoDB Atlas (Motor async client + `certifi` TLS CA verification) | [`backend/database.py`](backend/database.py) |
| Online Payments | Razorpay Orders + Checkout HMAC-SHA256 + Raw-Body Webhooks + API Reconciliation | [`backend/routes/payments.py`](backend/routes/payments.py), [`backend/services/razorpay_client.py`](backend/services/razorpay_client.py) |
| Offline / Desk Payments | Manual bookings (Walk-in / Phone / Admin) + Cash / UPI / Card venue ledger | [`backend/routes/admin_ops.py`](backend/routes/admin_ops.py) |
| Receipts & WhatsApp | Client-side A4 PDF generation (`jsPDF`) + customer-initiated `wa.me` prefilled share *(automated Twilio dispatch removed per prior architectural decision)* | [`frontend/src/pages/BookingConfirmation.jsx`](frontend/src/pages/BookingConfirmation.jsx), [`frontend/src/lib/bookingReceiptPdf.js`](frontend/src/lib/bookingReceiptPdf.js) |
| Admin PWA | Standalone manifest + scoped service worker (`/admin/`) + Web Push | [`frontend/public/admin-manifest.webmanifest`](frontend/public/admin-manifest.webmanifest), [`frontend/public/admin/sw.js`](frontend/public/admin/sw.js) |

---

## 3. Frontend Audit

| Check | Status | Evidence & Notes |
|---|---|---|
| Customer Routes (`/`, `/book`, `/pricing`, `/gallery`, `/about`, `/contact`, `/booking-confirmation/:bookingId`, `*` 404) | **PASS** | Verified in `frontend/src/App.js` with `React.lazy` route splitting. |
| Remove Mock / Demo / Legacy Unused Components | **FIXED** | Deleted unused `frontend/src/mock.js` (`mockBookings`) and dead legacy `frontend/src/components/BookingSystem.jsx`; confirmed zero remaining imports across `frontend/src/`. |
| Remove External Development/Platform Scripts | **FIXED** | Removed `<script src="https://assets.emergent.sh/scripts/emergent-main.js"></script>` from `frontend/public/index.html`. |
| Production API Base URL Alignment | **FIXED** | Updated `PRODUCTION_BACKEND_URL` in `frontend/src/lib/api.js` from `https://api-barath-turf.flarelax.space` to `https://api.apexsportarena.online`. |
| Booking Progress Stepper (`01 SELECT SLOTS` → `02 YOUR DETAILS` → `03 REVIEW & PAY`) | **PASS** | Verified across desktop (`1440px`) & mobile (`320px`, `375px`, `414px`) with preserved selections. |
| Booking Confirmation Guard & Receipt Actions | **PASS** | `BOOKING CONFIRMED` renders only for server-confirmed bookings (`PAID` for Razorpay, `CONFIRMED` for Manual Cash/UPI). Verified PDF download (`11,569` bytes) & manual `wa.me` share URL. |
| Customer-Facing Copy Consistency | **FIXED** | Aligned `frontend/public/index.html`, `HomeSections.jsx`, and `AboutPage.jsx` copy from automated WhatsApp claims to verified online confirmation & downloadable PDF receipts. |
| Console Debugging (`console.log` / `console.debug`) | **PASS** | Repository scan found zero `console.log`/`debug`/`warn`/`error` statements in `frontend/src/`. |
| Pricing Consistency & Responsive Layout | **PASS** | UI tier cards in `PricingPage.jsx` match backend `pricing.py` (`₹700`/`₹900` weekday, `₹800`/`₹1000` weekend, 30% advance / 70% balance). |

---

## 4. Backend Audit

| Route Group / Check | Status | Findings & Action |
|---|---|---|
| `GET /api/contact` & `PATCH /api/contact/{id}/status` | **FIXED** *(was CRITICAL FAIL)* | Were unauthenticated in production (`GET https://api.apexsportarena.online/api/contact` returned `200`). Enforced `require_roles(request, "OWNER", "ADMIN")` + status allowlist (`new`, `read`, `replied`, `resolved`) + `POST` input bounds & IP rate limit (`6/min`). |
| `POST /api/upload/payment-proof` | **FIXED** *(was HIGH)* | Legacy unauthenticated public upload endpoint retired (`410 Gone`). `/api/files/{path}` remains admin-authenticated. |
| `POST /api/auth/staff-login` | **FIXED** *(was HIGH)* | Added sliding-window brute-force throttling (max 8 failures per 10 min per IP/account → HTTP `429`). |
| `/docs`, `/redoc`, `/openapi.json` Exposure in Production | **FIXED** | Live `https://api.apexsportarena.online/docs` returned `200`. Updated `server.py` to disable `/docs`, `/redoc`, `/openapi.json` when `APP_ENV=production`. |
| Direct Unverified Booking Endpoints (`POST /api/bookings`, `/recurring`) | **PASS** | Disabled cleanly (`403 Forbidden`); all online bookings must enter through `/api/payments/razorpay/create-order`. |
| Slot Availability & Atomic Locks (`routes/bookings.py`, `services/slot_locks.py`) | **PASS** | Releases expired `PENDING_PAYMENT` locks first; prevents double booking via MongoDB unique index `(booking_date, slot_id)`. |
| Razorpay Webhook Raw-Body Signature & Event Deduplication | **PASS** | Reads `await request.body()`, verifies HMAC-SHA256, commits `webhook:{event_id}` only after successful verification so transient errors allow safe retries. |
| Admin / Staff Operational Endpoints (`routes/admin_ops.py`) | **PASS** | RBAC enforced across all 19 endpoints (`OWNER`, `ADMIN`, `STAFF`); integer-paise math and idempotency keys enforced on ledger writes. |

---

## 5. Database Audit (MongoDB Atlas — Read-Only Inspection)

Read-only diagnostic verification against configured MongoDB Atlas (`db=apex_sports_arena`) completed without altering or deleting any production records:

- **Connectivity & TLS:** `PASS` — Motor `3.7.1` + `pymongo` + `certifi` CA validation active; `/api/health` returns `200 {"status": "ok", "database": "connected"}`.
- **Collections & Document Counts Observed:**
  - `bookings`: `4` documents (`3` `CANCELLED` unpaid checkouts + `1` `CONFIRMED` & `PAID` Razorpay booking `APX20261210CEB2A408` for `₹900`, all created `2026-12-10`)
  - `payments`: `1` document
  - `slot_locks`: `1` document
  - `admin_users`: `1` document
  - `customers`: `1` document
  - `audit_logs`: `25` documents
- **Indexes:** Verified active indexes including unique `bookings.booking_id_1`, unique `slot_locks.booking_date_1_slot_id_1`, `payments.payment_record_id_1`, `payments.idempotency_key_1`, `customers.phone_e164_1`, `audit_logs.timestamp_-1`. (`bookings.manual_idempotency_key_1` will be created automatically on next deploy startup via `ensure_indexes`).
- **Suspected Test Records Cleanup Report (No Destructive Action Taken):**
  - Automated regex search found **0** `TEST`/`DEMO` booking IDs in production `bookings`. The 3 `CANCELLED` booking documents (`APX202612101C174CBA`, `APX2026121007DA8E2E`, `APX202612108FC1C210`, ₹0 paid) are historical cancelled checkout attempts and do **not** hold active slot locks; `APX20261210CEB2A408` is a `CONFIRMED` / `PAID` ₹900 booking. **Explicit owner approval is required before deleting any historical booking documents.**

---

## 6. Authentication and Security Audit

| Control | Status | Details |
|---|---|---|
| Password Hashing | **PASS** | `hashlib.scrypt` with random 16-byte salt & constant-time `hmac.compare_digest` verification (`routes/auth.py`). |
| Session Cookies | **PASS** | `httponly=True`, dynamic `secure=is_https`, `samesite="none"` over HTTPS / `"lax"` over HTTP, 7-day expiry checked in MongoDB. |
| Single-Admin Bootstrap & Lockout | **PASS** | One-time atomic `bootstrap_locks` collection + `OWNER_BOOTSTRAP_SECRET` (`>=16` chars). Empty `ADMIN_EMAILS` allows only first bootstrap if 0 admins exist. |
| Brute-Force Protection (`POST /api/auth/staff-login`) | **FIXED** | Added IP + email sliding-window lockout (`429` after 8 failed logins / 10 min). |
| Public Phone Masking | **PASS** | Public booking lookups (`payments.py`, `bookings.py`) mask middle digits (`+91 ******XXXX`). |
| Admin / Staff RBAC | **PASS** | Verified in `test_flexible_payments_and_admin.py` and `test_security_remediation.py`. |
| Contact PII Access Control | **FIXED** | `GET /api/contact` and `PATCH /api/contact/{id}/status` restricted to `OWNER` and `ADMIN`. |
| Secret Management | **PASS** | No hardcoded Razorpay secrets, Twilio tokens, or MongoDB URIs in `frontend/src/`, `.env.example`, or error responses. |
| Emergent OAuth Dependency | **INFORMATIONAL** | `AdminLogin.jsx` ("Whitelisted Admin Google Sign-In") and `POST /api/auth/session` delegate Google OAuth via `auth.emergentagent.com` / `demobackend.emergentagent.com`. Password login (`/api/auth/staff-login`) works completely standalone without Emergent. |

---

## 7. Razorpay Payment Audit

| Verification Area | Status | Notes |
|---|---|---|
| Order Creation (`POST /api/payments/razorpay/create-order`) | **PASS** | Computes canonical pricing + 30% advance or 100% full in integer paise server-side; ignores client amounts; acquires atomic `slot_locks`. |
| Checkout Verification (`POST /api/payments/razorpay/verify`) | **PASS** | Verifies HMAC-SHA256 signature AND fetches live payment from Razorpay API verifying `order_id`, `INR`, `amount`, and `status == "captured"`. |
| Webhook Verification & Idempotency (`POST /api/payments/razorpay/webhook`) | **PASS** | Verifies `X-Razorpay-Signature` over raw body bytes; commits `webhook:{event_id}` strictly after processing so transient 5xx responses retry cleanly. |
| Late Capture / Refresh / Conflict Handling | **PASS** | Status polling queries Razorpay API even after local TTL expiry (`test_reg2`), and multi-slot partial conflicts roll back all locks (`CONFLICT_REFUND_REQUIRED`, `test_reg4`). |
| Live Credential Readiness | **BLOCKED (Manual)** | Live Razorpay checkout requires real `rzp_live_...` keys & configured webhook URL (`https://api.apexsportarena.online/api/payments/razorpay/webhook`) in FlareLax & Razorpay Dashboard. Automated suites verify against `FakeRazorpayClient`. |

---

## 8. WhatsApp Audit

| Channel | Status | Details |
|---|---|---|
| Automated Twilio WhatsApp API | **INTENTIONALLY DISABLED** | Removed per immediately preceding user directive (`NOTIFICATION_PROVIDER=disabled`, Twilio webhook route unmounted, admin retry/sync endpoints return `410`, `whatsapp_sent` always `False`, booking confirmation never blocked). Previous Twilio error `572002` is therefore inapplicable unless automated Twilio messaging is re-requested later. |
| Customer Manual WhatsApp Receipt Sharing (`wa.me`) | **PASS** | Verified on `BookingConfirmation.jsx`: `"SHARE RECEIPT ON WHATSAPP"` opens prefilled `https://wa.me/?text=...` with Booking ID, Customer Name, Date, Time Slot, Total, Paid, Balance, and Payment Method for manual send; never marks any automated sent flag. |

---

## 9. Manual Booking and Offline Payment Audit

Verified end-to-end across `test_manual_bookings_and_offline_payments.py`, `test_flexible_payments_and_admin.py`, and `test_calendar_block_unblock.py`:

- **Scenarios A–J (Full Cash, Full UPI, Partial Cash, Partial UPI, Pay at Venue, Remaining Balance Collection, Multi-collection, Duplicate Idempotency Rejection, Over-collection Rejection `400`, Concurrent Slot Lock `409`):** **PASS**
- **Integer Paise & Immutable Ledger (`db.payments`):** **PASS**
- **Staff Attribution & Audit Logs (`collected_by_user_id`, `audit_logs`):** **PASS**

---

## 10. Admin Dashboard Audit

| Area | Status | Notes |
|---|---|---|
| Login, RBAC, Staff Create/Deactivate/Password Reset | **PASS** | `OWNER` manages staff/settings/adjustments; `ADMIN` manages bookings/calendar/blocks/reports/customers/contacts; `STAFF` restricted to desk overview/schedule/manual bookings/collections (`403` enforced on restricted routes). |
| Real Backend Data (Zero Demo/Mock KPIs) | **PASS** | All KPIs (`/admin/overview`, `/admin/reports`, `/admin/payments`) aggregate directly from MongoDB `bookings` and `payments`. |
| Calendar Slot Block/Unblock & Protection | **PASS** | Confirmed bookings protected from unblocking/overwriting (`test_calendar_block_unblock.py`). |
| Twilio Banner/Retry Cleanup | **PASS** | Stale Twilio retry buttons and WhatsApp SID columns removed from `AdminDashboard.jsx`, `AdminBookingsPage.jsx`, and `CollectBalanceModal.jsx`. |

---

## 11. Admin PWA Audit

| Check | Status | Details |
|---|---|---|
| Manifest & Icons (`/admin-manifest.webmanifest`, `/admin-icons/*`) | **PASS** | `start_url: "/admin/dashboard"`, `scope: "/admin/"`, `display: "standalone"`, `192px`/`512px`/`maskable`/`180px` Apple touch icon verified. |
| Service Worker Security (`/admin/sw.js`) | **PASS** | Never intercepts or caches `/api/` or cross-origin backend responses; static app shell & offline fallback `/admin-offline.html` only. |
| Offline Guard on Mutations | **PASS** | `AdminLogin.jsx` & `CollectBalanceModal.jsx` disable authentication and financial submission when `!navigator.onLine`. |

---

## 12. SEO & Branding Audit

| Check | Status | Change Applied |
|---|---|---|
| `robots.txt` & `sitemap.xml` | **FIXED** | Added `frontend/public/robots.txt` (disallowing `/admin/`, `/booking-confirmation/`) and `frontend/public/sitemap.xml` (`https://apexsportarena.online`). |
| Canonical URL, Open Graph, Twitter, JSON-LD | **FIXED** | Added canonical URL, OG tags, Twitter metadata, `SportsActivityLocation` structured data, and `/favicon.svg` to `frontend/public/index.html`. |
| Branding Consistency | **FIXED** | Updated `AdminLogin.jsx` email placeholder (`admin@apexsportarena.online`) and aligned copy across `index.html`, `HomeSections.jsx`, `AboutPage.jsx`. |

---

## 13. Performance Measurements

### Measured Frontend Production Bundle (`craco build`, gzipped)
- Main JS bundle: `175.82 kB` (`main.a6291781.js`)
- Lazy-loaded chunks include `598.eb8b256d.chunk.js` (`135.4 kB` — `jspdf`/vendor), `927.ce465fba.chunk.js` (`129.12 kB`), `239.0c922ff9.chunk.js` (`46.36 kB`), `732.5bec6538.chunk.js` (`33.57 kB`)
- Main CSS: `15.9 kB` (`main.8b58608f.css`)

### Measured Backend API Response Latencies
| Environment | Endpoint | HTTP Status | Observed Latency |
|---|---|---|---|
| Local FastAPI TestClient (`10` reqs) | `/api/health` | `200` | Median `2.3 ms`, p95 `2.9 ms` *(within `<300 ms` target)* |
| Local FastAPI TestClient (`10` reqs) | `/api/bookings/availability/2026-12-20` | `200` | Median `10.8 ms`, p95 `12.2 ms` *(within `<300 ms` target)* |
| Live FlareLax (`https://api.apexsportarena.online`, `5` reqs over public HTTPS) | `/api/health` | `200` | Min `180.1 ms`, Median `311.6 ms`, Max `805.5 ms` |
| Live FlareLax (`https://api.apexsportarena.online`, `5` reqs over public HTTPS) | `/api/bookings/availability/2026-12-20` | `200` | Min `314.5 ms`, Median `368.2 ms`, Max `469.7 ms` |

*(Core Web Vitals LCP `<2.5 s`, CLS `<0.1`, INP `<200 ms` remain targets requiring production Lighthouse / RUM measurement once deployed.)*

---

## 14. FlareLax Deployment Audit

| Item | Status | Evidence |
|---|---|---|
| Live Frontend Domains (`apexsportarena.online`, `www.apexsportarena.online`) | **PASS** | Both respond HTTP `200` over HTTPS. *(Currently serving previous build prior to deploying `production-final-audit`.)* |
| Live Backend Custom Domain (`api.apexsportarena.online`) | **PASS** | `GET https://api.apexsportarena.online/api/health` responds `200 {"status": "ok", "database": "connected"}`. |
| Production Backend Hardening Status on Live Host | **FIXED IN CODE (Pending Deploy)** | Live `https://api.apexsportarena.online/api/contact` & `/docs` currently respond `200` without auth because FlareLax has not yet deployed `production-final-audit`. Merging & redeploying activates both fixes + `APP_ENV=production` `/docs` hiding. |
| Python Runtime & Healthcheck (`Dockerfile`, `runtime.txt`, `requirements.txt`) | **PASS** | Python `3.11-slim`, `uvicorn server:app --host 0.0.0.0 --port ${PORT:-8001}`, healthcheck on `/api/health`. |

---

## 15–17. Complete Regression Testing & Scenario Results

Executed after final edits:

- **Backend Automated Suites (`pytest`, 43/43 PASSED in `11.25 s`):**
  - `tests/test_razorpay_payments.py`: Signature verification, amount tamper rejection, webhook raw-body signature & duplicate event idempotency, late capture / status poll recovery, slot conflict rollback, manual receipt / Twilio disabled verification.
  - `tests/test_flexible_payments_and_admin.py`: 30% Advance (`₹270` paid / `₹630` balance) & 100% Full Pay (`₹700` paid / `₹0` balance), partial venue collections, RBAC (OWNER/ADMIN/STAFF), reports/CSV, PWA KPIs, OWNER bootstrap lockout.
  - `tests/test_manual_bookings_and_offline_payments.py`: Walk-in & phone Cash/UPI/partial/pay-at-venue scenarios, duplicate collection idempotency, over-collection guard, daily revenue ledger.
  - `tests/test_calendar_block_unblock.py`: Slot block/unblock, clear-day, protected confirmed bookings, timezone boundaries.
  - `tests/test_database_diagnostics.py`: URI sanitization, `certifi` TLS enforcement, `/api/health` 200/503 diagnostics.
  - `tests/test_security_remediation.py`: `GET/PATCH /api/contact` RBAC (`401`/`403`/`200`/`400`), `POST /api/contact` rate limit (`429`), retired `POST /api/upload/payment-proof` (`410`), and `POST /api/auth/staff-login` brute-force lockout (`429`).
- **Frontend Production Build:** `cd frontend && npm run build` — **PASS** (`Compiled successfully`, `0` errors).
- **Scenarios 1–14 Mapping:**
  - Scenarios 1–7, 11–14: **PASS** (verified via automated backend suites; real money & real customer messages mocked).
  - Scenarios 8–10 (Automated Twilio): **N/A / Intentionally Disabled** per prior requirement (`NOTIFICATION_PROVIDER=disabled`; manual `wa.me` share & PDF receipt active).

---

## 18. Files Modified, Added, and Removed in This Audit (`production-final-audit`)

**Modified:**
- `backend/routes/contact.py` (added `OWNER`/`ADMIN` auth on `GET`/`PATCH`, status validation, length limits, rate limit on `POST`)
- `backend/routes/auth.py` (added sliding-window brute-force rate limit on `/staff-login`)
- `backend/routes/uploads.py` (retired public `/upload/payment-proof` with `410 Gone`)
- `backend/server.py` (disabled `/docs`, `/redoc`, `/openapi.json` when `APP_ENV=production`)
- `frontend/src/lib/api.js` (`PRODUCTION_BACKEND_URL` → `https://api.apexsportarena.online`)
- `frontend/public/index.html` (removed Emergent script, added canonical URL, OG/Twitter tags, favicon link, JSON-LD structured data, updated copy)
- `frontend/src/components/home/HomeSections.jsx` & `frontend/src/pages/AboutPage.jsx` (aligned confirmation/receipt copy)
- `frontend/src/pages/AdminLogin.jsx` (updated email placeholder)

**Added:**
- `backend/tests/test_security_remediation.py`
- `frontend/public/favicon.svg`
- `frontend/public/robots.txt`
- `frontend/public/sitemap.xml`
- `APEX_SPORTS_ARENA_FINAL_PRODUCTION_AUDIT.md`

**Deleted:**
- `frontend/src/mock.js`
- `frontend/src/components/BookingSystem.jsx`

---

## 19. Remaining External Configuration & Deployment Checklist

1. **Git Merge & Redeploy on FlareLax:**
   - Review and merge `production-final-audit` (plus prior confirmation commit `b14fb56`) into `main`.
   - Set Backend FlareLax env vars: `APP_ENV=production`, `NOTIFICATION_PROVIDER=disabled`, live `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `CORS_ORIGINS=https://apexsportarena.online,https://www.apexsportarena.online`.
   - Set Frontend FlareLax env var: `REACT_APP_BACKEND_URL=https://api.apexsportarena.online`.
   - Trigger fresh builds on both FlareLax services.
2. **Post-Deploy Live Smoke Verification:**
   - Confirm `GET https://api.apexsportarena.online/api/contact` returns `401` (no public PII access).
   - Confirm `GET https://api.apexsportarena.online/docs` returns `404` (`APP_ENV=production` active).
   - Confirm `GET https://apexsportarena.online/robots.txt` & `sitemap.xml` return `200`.
   - Execute 1 real ₹1 / minimum-amount live Razorpay Checkout test, verify `BOOKING CONFIRMED`, download PDF receipt, and verify manual `SHARE RECEIPT ON WHATSAPP` link.
   - *(Optional Database Cleanup)* Review the 3 historical `CANCELLED` booking rows in MongoDB Atlas (`bookings`) before deciding whether to remove them.

---

## 20. Final Go-Live Gate Decision

**Classification: B. READY AFTER MANUAL CONFIGURATION**

All critical in-repo code, security, and booking integrity vulnerabilities have been remediated and verified cleanly in tests and production builds. Production go-live requires deploying the updated branch to FlareLax with production environment variables (`APP_ENV=production`, `REACT_APP_BACKEND_URL=https://api.apexsportarena.online`, live Razorpay keys & webhook) and confirming post-deploy smoke checks.
