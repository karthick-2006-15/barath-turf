# Apex Sports Arena – Admin Calendar Block/Unblock Fix Report

**Date:** 2026-12-14  
**Scope:** Investigation and fix of Admin Booking Calendar block/unblock, clear-day, status synchronization, RBAC protection, regression tests, and live browser QA.

---

## 1. Root Cause Analysis

1. **Primary Bug — Unhandled `NameError` (`HTTP 500`) in `DELETE /api/blocked-slots/{date}`:**  
   In `backend/routes/blocked_slots.py`, `delete_blocked_slots(date: str, request: Request)` previously referenced undefined variables `blocked_input.date` and `blocked_input.slot_ids` inside the audit logging / block removal path, raising `NameError: name 'blocked_input' is not defined` and returning a plain-text `500 Internal Server Error` without JSON `detail`. In MongoDB Atlas (`apex_sports_arena`), `2026-12-14` actually held `blocked_slots` (`slot_ids: [1, 2]`, `reason: "Maintenance / Private Event"`), while `AdminCalendarPage.jsx` fell back to `"No blocked slots found or failed to unblock."` because `err.response?.data?.detail` was empty on the `500` response.
2. **Additive Block Overwrite in `POST /api/blocked-slots`:**  
   Blocking additional slots on a date that already had blocked slots previously overwrote `existing["slot_ids"]` instead of merging, silently unblocking existing maintenance blocks.
3. **Missing Individual Slot Unblock & Missing Confirmation Count Check:**  
   There was no endpoint to remove an individual slot from a day's maintenance blocks, and the frontend **Clear Day Blocks** button triggered `DELETE` without first querying actual eligible blocks or asking for confirmation with the block count.
4. **Slot Status Priority Inversion:**  
   Public availability (`backend/routes/bookings.py`) and admin calendar/daily schedule views (`backend/routes/admin_ops.py`) previously evaluated `BLOCKED` before `CONFIRMED` / `TEMPORARILY_RESERVED` locks, allowing an overlapping block record to mask an active or confirmed booking.

---

## 2. Files Changed & Created

| File | Summary of Changes |
|---|---|
| `backend/models/blocked_slot.py` | Added `created_by_user_id`, `created_by_name`, `created_by_role`, and `updated_at` fields to `BlockedSlot`. |
| `backend/database.py` | Added unique index on `blocked_slots.date` (`ensure_indexes`). |
| `backend/routes/blocked_slots.py` | Fixed `NameError` in `DELETE /api/blocked-slots/{date}`; made `POST /api/blocked-slots` additive (merging new `slot_ids`) with occupied/locked `409` rejection and `YYYY-MM-DD` / slot-ID `400` validation; upgraded `GET /api/blocked-slots/{date}` to return `slot_ids`, `eligible_slot_ids`, `locked_overlap_slot_ids`, `blocked_count`, and `reason`; added `DELETE /api/blocked-slots/{date}/slots/{slot_id}` for individual unblock (`409` on booked/locked slot, atomic `$pull` + cleanup + audit log); updated `DELETE /api/blocked-slots/{date}` to remove only eligible maintenance blocks while never deleting confirmed bookings, active customer locks, or payment records. |
| `backend/routes/bookings.py` | Corrected slot status priority in `GET /api/bookings/availability/{date}` to `BOOKED` → `TEMPORARILY_RESERVED` → `BLOCKED` → `AVAILABLE`. |
| `backend/routes/admin_ops.py` | Corrected slot status priority (`CONFIRMED` → `TEMPORARILY_RESERVED` → `BLOCKED` → `AVAILABLE`) in `admin_daily_schedule` and `admin_calendar_view`, and adjusted `blocked_c` count to exclude locked slots. |
| `frontend/src/pages/admin/AdminCalendarPage.jsx` | Upgraded **Clear Day Blocks** to inspect `GET /api/blocked-slots/{date}` first, display a confirmation modal with the exact count of eligible maintenance blocks (`Confirm Clear Day Blocks`), call `DELETE /api/blocked-slots/{date}`, and refresh calendar data; made `BLOCKED` slot tiles clickable for `OWNER`/`ADMIN` with an **Unblock Slot** confirmation dialog (`DELETE /api/blocked-slots/{date}/slots/{slot_id}`); added `Cancelled` pill to the calendar legend; replaced combined fallback message with specific error/success messages (`"No maintenance blocks exist for this date."`, `"Successfully removed <N> blocked slot(s)."`, `"Unable to remove blocks. Please try again."`, `"Cannot unblock a slot containing a confirmed booking."`, `"Session expired. Please log in again."`). |
| `backend/tests/test_calendar_block_unblock.py` | Added 6-part regression test suite covering single/additive blocking, clear-day & empty-day `404`, single-slot unblock, confirmed-booking/lock/payment preservation + priority sync, RBAC/date validation/IST boundary handling, and concurrent booking/unblock safety. |
| `ADMIN_CALENDAR_BLOCK_FIX_REPORT.md` | This fix report. |

---

## 3. Specific Error & Status Messages Implemented

- **Success (Clear Day):** `"Successfully removed <N> blocked slot(s)."` (e.g., `"Successfully removed 2 blocked slots."`)
- **Success (Single Slot):** `"Successfully removed 1 blocked slot."`
- **No Blocks (`404` / pre-check):** `"No maintenance blocks exist for this date."`
- **Booked Slot Protection (`409`):** `"Cannot unblock a slot containing a confirmed booking."`
- **Auth Expiry (`401`):** `"Session expired. Please log in again."`
- **Server / Network Fallback:** `"Unable to remove blocks. Please try again."`

---

## 4. Verification Results

### A. Backend Automated Tests (`pytest`)
Run against local test DB (`apex_sports_arena_test`):

| Test Suite | Result | Notes |
|---|---|---|
| `backend/tests/test_calendar_block_unblock.py` | **PASS (6 / 6)** | Single + additive blocking, 2026-12-14 clear-day + empty-day `404`, individual unblock, confirmed booking/lock/payment protection, RBAC (`401`/`403`) + IST date validation, concurrent booking race safety. |
| `backend/tests/test_manual_bookings_and_offline_payments.py` | **PASS (4 / 4)** | Run standalone after final edit; covers manual bookings, CASH/UPI/partial/pending, and admin calendar integration. |
| `backend/tests/test_flexible_payments_and_admin.py` | **PASS (7 / 7)** | Run standalone; covers 30%/100% flows, RBAC, reports, calendar blocking, and PWA KPIs. |
| `backend/tests/test_database_diagnostics.py` | **PASS (4 / 4)** | Run standalone; covers DB sanitization, TLS config, and `/api/health`. |
| `backend/tests/test_razorpay_payments.py` | **18 passed, 1 failed** | `test_reg2_status_poll_recovers_captured_payment_after_local_expiry` failed on pre-existing assertion `KeyError: 'whatsapp_sent'` (automated Twilio `whatsapp_sent` key removed previously). |
| `backend/tests/test_twilio_whatsapp.py` | **ERROR (11 collection/setup errors)** | Pre-existing suite still monkeypatches removed `services.notifications.NotificationSender`. |

*(Note: Running multiple `TestClient`-based suites in a single combined `pytest` invocation can collide across async module lifecycles when `database.close_db()` overlaps setup/teardown; running each test suite independently is deterministic.)*

### B. Frontend Production Build
- Command: `cd frontend; npm run build` (`craco build`)
- Result: **PASS** (exit code `0`, zero compilation errors; compiled `main.5c2aa4a2.js` and lazy chunks).

### C. Live Browser Verification (Isolated QA DB: `apex_sports_arena_qa`)
Verified on `http://localhost:3001` connected to a QA FastAPI instance on `http://127.0.0.1:8002` with `DB_NAME=apex_sports_arena_qa` (live `apex_sports_arena` data was never modified by QA):

- Logged in as QA `OWNER` (`owner@qa.test`) -> `POST /api/auth/staff-login` `200 OK`.
- Loaded `/admin/calendar` for `2026-12-14`: verified slots `05:00 PM - 06:00 PM` & `06:00 PM - 07:00 PM` showed `BLOCKED` (`Tap to unblock`).
- Clicked **Clear Day Blocks** -> confirmed count modal (**Remove 2 Blocks**) -> verified `"Successfully removed 2 blocked slots."` and both slots became `AVAILABLE`.
- Clicked **Clear Day Blocks** with 0 blocks -> verified `"No maintenance blocks exist for this date."`.
- Selected `05:00 PM - 06:00 PM` & `06:00 PM - 07:00 PM`, clicked **Block ( 2 )** -> both switched to `BLOCKED`.
- Clicked ONLY `05:00 PM - 06:00 PM` -> confirmed **Unblock Slot** modal -> verified `"Successfully removed 1 blocked slot."`, `05:00 PM - 06:00 PM` switched to `AVAILABLE`, and `06:00 PM - 07:00 PM` stayed `BLOCKED`.
- Reloaded `/admin/calendar` -> confirmed persisted `AVAILABLE` / `BLOCKED` state.
- Switched to `2026-12-15` (with seeded `WALK_IN` booking `APXQA121501` for `QA Verified Player` on `07:00 PM - 08:00 PM` + maintenance blocks `[1, 2]`) -> cleared day blocks (`Remove 2 Blocks`) -> verified blocked slots turned `AVAILABLE` while `APXQA121501` remained intact.
- Checked public `/` availability on `Monday, 14 Dec 2026`: confirmed `05:00 PM to 06:00 PM` (`AVAILABLE`) and `06:00 PM to 07:00 PM` (`BLOCKED`) with zero console/JS errors or unexpected HTTP 4xx/5xx responses.
- Dropped `apex_sports_arena_qa` and stopped temporary QA servers (`3001`, `8002`) after verification.

---

## 5. Production Deployment Notes

- Local source changes and the verified production build are ready, but **not yet pushed/redeployed to FlareLax** (`barath-turf.flarelax.space` / `api-barath-turf.flarelax.space`).
- Push to GitHub `main` and redeploy backend + frontend on FlareLax so the owner can clear/unblock `2026-12-14` slots `1` and `2` on live production.
