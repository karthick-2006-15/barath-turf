# Apex Sports Arena — Production Deployment Synchronization & Audit Report

**Audit Date:** 2026-12-14 (`15:38 IST` / `10:08 UTC`)  
**Repository:** `https://github.com/karthick-2006-15/barath-turf.git`  
**Production Frontend:** `https://apexsportarena.online` / `https://www.apexsportarena.online` (FlareLax default: `https://barath-turf.flarelax.space`)  
**Production Backend:** `https://api.apexsportarena.online` (FlareLax default: `https://api-barath-turf.flarelax.space`)  

---

## Status Summary

| Area | Status | Notes |
|---|---|---|
| Git Repository & Remote Sync | **FIXED** (local staging) / **BLOCKED ON MANUAL PUSH+DEPLOY** | `origin/main` is at `46288db`; the `/admin` `403` fix + `.env.example` + stray-SW guard are verified in the local workspace and ready to push to `origin/main`. |
| Live Customer Website (`https://apexsportarena.online/`) | **FAIL** (Stale Build Deployed) | Currently serving pre-`b14fb56` commit `1235236` (`main.c901da0f.js`, old title, `assets.emergent.sh` script, `404` on `/favicon.svg`, missing `Get Directions`, `Maragatham Street`, and `Download Booking Receipt`). |
| Live Admin Web Panel (`/admin` & `/admin/*`) | **FAIL** (Live `403 Forbidden` + Stale Build) | `https://apexsportarena.online/admin` currently returns **HTTP `403 Forbidden` (nginx)**. `/admin/login` loads `1235236` (missing `Manual Booking`, `UNBLOCK SLOT`, `Unblock Selected`, updated confirmation flow). |
| Local Admin `/admin` `403 Forbidden` Fix & Build | **FIXED** & **PASS** | Removed `frontend/public/admin/` directory (`sw.js` moved to `/admin-sw.js`); `build/admin/` no longer exists; `/admin`, `/admin/`, `/admin/login`, `/admin/dashboard`, `/admin/calendar`, `/book`, and `/` all verified HTTP `200 OK` locally. |
| Installed Admin PWA Update System (Local Build) | **FIXED** & **PASS** | `admin-sw.js` (`build=7a063ce302b1`) uses build-stamped `CACHE_VERSION`, network-first `/admin*` navigation (`no-store`), `SKIP_WAITING` + `controllerchange` reload, stray-SW cleanup, and strict `/api/` + `Authorization` bypass. |
| Installed Admin PWA Live Verification (On-Device) | **BLOCKED** / **NOT TESTED** | Cannot pass until local fix is pushed to `origin/main` and FlareLax deploys latest commit to `apexsportarena.online`. |
| Live Backend Health & CORS (`https://api.apexsportarena.online`) | **PASS** (Reachability/CORS) / **FAIL** (Stale Code) | `/api/health` returns `HTTP 200` (`{"status":"ok","database":"connected"}`) and valid CORS headers; however, `openapi.json` (`52` paths) confirms FlareLax backend is also running commit `1235236` (`2026-12-10`), missing newer unblock & security hardening routes. |
| Backend Automated Test Suites (Local vs MongoDB) | **PASS** | `42 / 42` active FastAPI `TestClient` tests pass cleanly (`15.90s`) including 9/9 Admin Calendar block/unblock concurrency & RBAC tests. |

---

## 1. Root Cause of Outdated Live Application & `403 Forbidden nginx`

### A. Why FlareLax Production Is Serving Dec 10 Code (`1235236`) Instead of Dec 14 Code (`b14fb56` / `46288db`)
Live HTTP inspection against `https://apexsportarena.online/`, `https://barath-turf.flarelax.space/`, `https://api.apexsportarena.online/openapi.json`, and `https://api-barath-turf.flarelax.space/openapi.json` revealed:
1. Both custom domains (`apexsportarena.online`, `www.apexsportarena.online`) and FlareLax domains (`barath-turf.flarelax.space`) resolve to `103.118.182.21` and serve the **exact same stale Dec 10 codebase (`1235236`)** despite Nginx `Last-Modified: Mon, 14 Dec 2026 09:54:39 GMT` (`15:24:39 IST`, ~7 minutes after `46288db` was pushed at `09:46:59Z`).
2. **Evidence proving live production built `1235236` (not `b14fb56` or `46288db`):**
   - `index.html` still loads `https://assets.emergent.sh/scripts/emergent-main.js` and `main.c901da0f.js`, lacks `<meta name="apex-admin-build">`, and uses old description/title.
   - Across all 20 JS bundles in live `asset-manifest.json`, `'UNBLOCK SLOT'`, `'Unblock Selected'`, `'Manual Booking'`, `'Download Booking Receipt'`, `'Get Directions'`, `'Update now'`, and `'Maragatham Street'` are all absent (`[]`). Only the pre-`b14fb56` `'Clear Day Blocks'` placeholder exists in `14.725af5fa.chunk.js`.
   - `/favicon.svg` returns `HTTP 404`; `/robots.txt`, `/sitemap.xml`, and `/admin/version.json` return SPA `index.html` fallback instead of dedicated static files.
   - `/admin/sw.js` still serves hardcoded `const CACHE_VERSION = 'apex-admin-shell-v1';` with premature `self.skipWaiting()`.
   - Backend `https://api.apexsportarena.online/openapi.json` still lists the `52` paths from `1235236` — `/api/blocked-slots/{date}/slots/{slot_id}` and `/api/blocked-slots/{date}/unblock` are missing, and `/openapi.json` is still publicly served.
3. **Why a Dec 14 `15:23–15:24 IST` FlareLax build still output `1235236`:**
   - In FlareLax Deploy, triggering **Redeploy** on an existing deployment re-runs that specific historical commit SHA (`1235236`), OR the service's Git trigger/branch cache/repository clone was pinned/cached at `1235236` instead of fetching `origin/main` HEAD (`46288db`), AND the newest `/admin` `403` + `admin-sw.js` fix is still only in the local working tree (not pushed to GitHub yet).

### B. Exact Cause of `HTTP 403 Forbidden nginx` on `/admin`
- Live probing returned `HTTP 403 Forbidden (nginx)` on `https://apexsportarena.online/admin` (`admin` directory index denied).
- **Mechanism:** Previously, `frontend/public/admin/sw.js` created a physical `build/admin/` folder inside the static Nginx webroot without a `build/admin/index.html`. Under standard Nginx SPA routing (`try_files $uri $uri/ /index.html;`), requests to `/admin` or `/admin/` matched `$uri/` (the physical `admin/` directory on disk) instead of falling back to `/index.html`, causing Nginx to respond with `403 Forbidden`.

---

## 2. Git Commit Verification

- **Repository Remote (`origin`):** `https://github.com/karthick-2006-15/barath-turf.git`
- **Remote Default Branch (`main`):** `46288db` (`2026-12-14T09:46:56Z` / `pushed_at: 2026-12-14T09:46:59Z`) — `"Update hero directions CTA, fix Admin PWA update detection & SW lifecycle, and add security/audit hardening"`
- **Parent Feature Commit (`b14fb56`):** `"Add manual booking & offline payments, customer WhatsApp receipt sharing, and admin calendar block/unblock fix"`
- **Local Uncommitted Changes (Verified Locally, Not Yet Pushed):**
  - Deletion of `frontend/public/admin/sw.js` and addition of `frontend/public/admin-sw.js`
  - Updates to `frontend/src/hooks/useAdminPwa.js`, `frontend/scripts/stamp-sw-version.js`, `frontend/scripts/verify-pwa-update.js`, `frontend/.env.example`, `PRODUCTION_403_FIX_REPORT.md`, and this report.

---

## 3. Frontend Deployment Status

- **Framework & Build:** React 18.3.1 + CRACO (`package.json` `"build": "craco build && node scripts/stamp-sw-version.js"`), output directory `frontend/build`.
- **Local Production Build (`CI=true npm run build`):** **PASS** — cleanly outputs `index.html`, `asset-manifest.json`, hashed `/static/js/*.js` + `/static/css/*.css`, `admin-sw.js`, `admin-version.json` (`build=7a063ce302b1`), `admin-manifest.webmanifest`, `admin-offline.html`, `robots.txt`, `sitemap.xml`, and `favicon.svg` with **no `build/admin/` directory**.
- **Live FlareLax Frontend Status:** **FAIL (Outdated)** — serving `1235236` (`main.c901da0f.js`). Needs fresh commit push + fresh `main` branch deploy on FlareLax.

---

## 4. Backend Deployment Status

- **Runtime & Start Command:** Python 3.11 (`backend/Dockerfile` uses `python:3.11-slim`, `.python-version` / `backend/runtime.txt` = `3.11.11`), FastAPI + Uvicorn (`uvicorn server:app --host 0.0.0.0 --port ${PORT:-8001}`).
- **Live Health & DB (`https://api.apexsportarena.online/api/health`):** **PASS** (`HTTP 200`, `{"status":"ok","database":"connected"}`).
- **Live Code Version:** **FAIL (Outdated)** — `openapi.json` reflects `1235236` (`52` routes, missing individual/batch blocked-slot unblock endpoints, missing `APP_ENV=production` OpenAPI suppression). Needs fresh deploy from `origin/main` on FlareLax.

---

## 5. Admin Deployment Status

- **Architecture:** Admin routes (`/admin`, `/admin/dashboard`, `/admin/bookings`, `/admin/calendar`, `/admin/payments`, `/admin/customers`, `/admin/reports`, `/admin/staff`, `/admin/settings`, `/admin/login`) are lazy-loaded chunks built from the single `frontend/` React bundle — NOT a separate repository or build.
- **Included Verified Features in Local Build (`build=7a063ce302b1`):**
  - Dashboard KPIs, Daily Bookings, Booking Calendar with per-slot reasons + **Blocked Slot Action Panel** (`Slot Date`, `Time`, `Block Reason`, `UNBLOCK SLOT`) + confirmation + Multi-slot **`Unblock Selected`** + **`Clear Day Blocks`**, Manual Booking creation (`WALK_IN`, `PHONE`, `ADMIN_MANUAL`), Cash & UPI payment recording / ledger collection, Payments, Reports & CSV export, Customers, Staff management, Settings & Audit logs, and Admin PWA installation/update banner.
- **Local Static Server Check (`npx serve -s frontend/build -l 3005`):** **PASS** (`/admin` and `/admin/login` return HTTP `200`, zero `403` errors).

---

## 6. PWA Cache & Update Findings

- **Live Deployed Defect (from `1235236`):**
  - `/admin/sw.js` hardcodes `CACHE_VERSION = 'apex-admin-shell-v1'`, calls premature `self.skipWaiting()` in `install`, uses stale-while-revalidate without HTML/non-200 rejection, and causes Nginx `403` due to the `/admin/` subdirectory.
- **Fixed Implementation (Local Workspace Ready for Push):**
  - Root Service Worker `/admin-sw.js` with `scope: '/admin/'` eliminates `build/admin/`, preserves PWA manifest identity (`id: "/admin/"`, `start_url: "/admin/dashboard"`, `scope: "/admin/"`), stamps unique build hashes (`apex-admin-7a063ce302b1`), and purges `'apex-admin-shell-v1'` + all obsolete `apex-admin-*` caches on `activate`.
  - Unconditionally bypasses `/api/*`, `Authorization` headers, cross-origin URLs, `/admin-sw.js`, `/admin-version.json`, legacy `/admin/sw.js`, and `/admin/version.json` so authenticated API responses, customer details, and payment data are never cached.
  - `isSafeStaticResponse()` rejects `403`/`404`/`5xx` and `text/html` MIME fallbacks from static cache writes.
  - `useAdminPwa.js` registers `/admin-sw.js` with `{ scope: '/admin/', updateViaCache: 'none' }`, unregisters any conflicting non-`/admin/` registrations via `getRegistrations()`, checks updates on mount/focus/visibility/online/5-minute interval + `/admin-version.json`, waits for `controllerchange` before clean reload on `"Update now"`, and protects active manual booking / balance collection forms via `useAdminOperationLock()`.

---

## 7. Domain & API Configuration

- **DNS Resolution (`103.118.182.21`):** `apexsportarena.online`, `www.apexsportarena.online`, `barath-turf.flarelax.space`, `api.apexsportarena.online`, and `api-barath-turf.flarelax.space` all resolve cleanly to FlareLax.
- **Frontend API Resolution (`frontend/src/lib/api.js` + built `main.9a92e4e6.js`):**
  - Defaults in production directly to `https://api.apexsportarena.online` (`API = https://api.apexsportarena.online/api`), with trailing slash & `/api` deduplication, placeholder rejection, and `axios.defaults.withCredentials = true`.
  - Verified built `main.9a92e4e6.js` contains `https://api.apexsportarena.online` and zero `api-barath-turf.flarelax.space` references.
- **CORS (`backend/server.py`):** Preflight `OPTIONS` verified `200 OK` with `Access-Control-Allow-Credentials: true` for `https://apexsportarena.online`, `https://www.apexsportarena.online`, and `https://barath-turf.flarelax.space`.

---

## 8. Files Changed (Current Uncommitted Remediation Batch on `main`)

| File | Purpose |
|---|---|
| `frontend/public/admin-sw.js` *(replaces `frontend/public/admin/sw.js`)* | Root-level Service Worker scoped to `/admin/` eliminating the physical `build/admin/` Nginx directory (`403` fix) while keeping build-stamped caching and strict API/auth exclusions. |
| `frontend/src/hooks/useAdminPwa.js` | Updated `SW_URL` to `/admin-sw.js`, `VERSION_ENDPOINT` to `/admin-version.json`, and added automatic cleanup of any stray conflicting SW registrations outside `/admin/` scope. |
| `frontend/scripts/stamp-sw-version.js` | Stamps `build/admin-sw.js`, `build/admin-version.json`, and `build/index.html`, and removes any stale `build/admin/` folder. |
| `frontend/scripts/verify-pwa-update.js` | Same-origin (`https://apexsportarena.online`) SW simulation checks verifying `build/admin/` absence, `/api/` + auth bypass, `403` non-caching, and legacy `apex-admin-shell-v1` purge. |
| `frontend/.env.example` | Updated `REACT_APP_BACKEND_URL` example from outdated `api-barath-turf.flarelax.space` to `https://api.apexsportarena.online`. |
| `PRODUCTION_403_FIX_REPORT.md` & `PRODUCTION_DEPLOYMENT_SYNCHRONIZATION_REPORT.md` | Diagnostic and deployment synchronization reports. |

*(Plus all previously committed `b14fb56` + `46288db` improvements awaiting FlareLax deployment.)*

---

## 9. Tests Performed

| Test / Check | Result | Observed Evidence |
|---|---|---|
| Live Domain & OpenAPI Inspection (`inspect_prod.py`, `inspect_prod2.py`, `check_all_chunks.py`) | **COMPLETED (Detected Stale Deploy)** | Proved live sites still serve `1235236` (`main.c901da0f.js`, `/admin` `403 Forbidden`, `52` backend routes). |
| Frontend Production Build (`CI=true npm run build` + `verify-pwa-update.js`) | **PASS** | Built `main.9a92e4e6.js` + `main.b578dcfb.css`, stamped `build=7a063ce302b1`; SW simulation passed (`apex-admin-shell-v1` purge, auth/API bypass, `403` non-caching, no `build/admin/`). |
| Built Bundle API Audit | **PASS** | Verified `https://api.apexsportarena.online` baked in, zero `api-barath-turf.flarelax.space`, zero `assets.emergent.sh` in `build/index.html`. |
| Browser Verification (`http://localhost:3005`) | **PASS** | Verified `/`, `/admin` (`200 OK`, no `403`, redirects cleanly to `/admin/login?expired=1`), `/admin/login`, `/admin-version.json`, `/admin-manifest.webmanifest`, `/admin-sw.js`, and 3-stage `/book` with zero console/SW errors. *(In-page `getRegistrations()` console eval unsupported in subagent tool; visual/network SW fetch verified).* |
| Backend Automated Suites (`pytest`) | **PASS** | `42 / 42` active `TestClient` tests passed (`15.90s`), including `test_calendar_block_unblock.py` (`9/9`), `test_manual_bookings_and_offline_payments.py`, `test_flexible_payments_and_admin.py`, `test_razorpay_payments.py`, and `test_security_remediation.py`. |
| Live Post-Deployment End-to-End & Physical Android PWA Verification | **BLOCKED** | Requires pushing local `main` to GitHub and deploying latest `main` in FlareLax first. |

---

## 10. Remaining Manual Steps (GitHub Push + FlareLax Deploy + Post-Deploy Verification)

1. **Commit & Push the Local Fix to GitHub `origin/main`:**
   ```bash
   git add frontend/public/admin-sw.js frontend/public/admin/sw.js frontend/src/hooks/useAdminPwa.js frontend/scripts/stamp-sw-version.js frontend/scripts/verify-pwa-update.js frontend/.env.example PRODUCTION_403_FIX_REPORT.md PRODUCTION_DEPLOYMENT_SYNCHRONIZATION_REPORT.md
   git commit -m "Fix /admin Nginx 403, migrate SW to /admin-sw.js, clean stale workers, and update env config"
   git push origin main
   ```
   *(Confirm commit SHA on GitHub `main` matches your new local `HEAD`.)*

2. **Deploy Latest `main` Commit on FlareLax — Backend Service (`api.apexsportarena.online`):**
   - Open **FlareLax Dashboard** → `barath-turf` → **Backend service**.
   - Check **Source / Branch settings**: ensure it tracks GitHub `karthick-2006-15/barath-turf`, branch **`main`** (NOT pinned to an old commit SHA like `1235236`).
   - Verify **Root Directory:** `backend` (Dockerfile `FROM python:3.11-slim` + start command `uvicorn server:app --host 0.0.0.0 --port ${PORT:-8001}`).
   - Verify **Production Environment Variables:**
     - `APP_ENV=production`
     - `CORS_ORIGINS=https://apexsportarena.online,https://www.apexsportarena.online,https://barath-turf.flarelax.space`
     - Existing `MONGO_URL`, `DB_NAME`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `ADMIN_EMAILS`, and `NOTIFICATION_PROVIDER=disabled`.
   - Click **Deploy latest commit / Rebuild without cache** (do **NOT** click historical-SHA "Redeploy" on `1235236`).
   - Confirm build logs show the **new commit SHA** and health check `/api/health` returns `200 OK` (and `/openapi.json` returns `404` when `APP_ENV=production`).

3. **Deploy Latest `main` Commit on FlareLax — Frontend Service (`apexsportarena.online`):**
   - Open **FlareLax Dashboard** → `barath-turf` → **Frontend service**.
   - Check **Source / Branch settings**: confirm GitHub branch **`main`** and latest commit SHA.
   - Verify **Root Directory:** `frontend`, **Build Command:** `npm ci && npm run build`, **Output / Publish Directory:** `build`.
   - Verify **Build Environment Variable:** `REACT_APP_BACKEND_URL=https://api.apexsportarena.online`.
   - Confirm custom domains mapped cleanly to this frontend service: `apexsportarena.online` and `www.apexsportarena.online`.
   - Trigger **Deploy latest commit / Clear build cache & deploy**.
   - Confirm build log prints `[stamp-sw-version] Stamped Admin PWA build=... cache=apex-admin-...`.

4. **Post-Deploy Live Verification Checklist:**
   - Customer site: Open `https://apexsportarena.online/` and `https://www.apexsportarena.online/` → verify `"Get Turf Directions"`, Guduvancheri address, `/favicon.svg` `200 OK`.
   - Nginx 403 fix: Open `https://apexsportarena.online/admin` and `https://apexsportarena.online/admin/` → verify `200 OK` (no `403 Forbidden`).
   - PWA artifacts: Check `https://apexsportarena.online/admin-sw.js` and `https://apexsportarena.online/admin-version.json` match the new `buildId`.
   - Admin Calendar & Booking flows: Log in at `https://apexsportarena.online/admin/login`, verify `Manual Booking`, open `/admin/calendar`, unblock slots `05:00 PM - 06:00 PM` & `06:00 PM - 07:00 PM` via **`UNBLOCK SLOT`**, and verify `Download Booking Receipt` PDF + WhatsApp share on confirmation page.
   - **Installed Admin PWA (Android/iOS):** Open the already-installed Apex Admin PWA → verify `"Update available – New version of Apex Admin is ready."` banner appears → tap **`Update now`** → confirm reload to the new UI and verify legacy `apex-admin-shell-v1` cache is removed.
