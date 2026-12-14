# Apex Sports Arena – Production 403 Forbidden Fix Report

**Date:** 2026-12-14  
**Target Domain:** `https://apexsportarena.online` (`www.apexsportarena.online`, `api.apexsportarena.online`, `barath-turf.flarelax.space`)  
**Hosting:** FlareLax Deploy (Nginx static frontend + Python FastAPI backend)

---

## 1. Investigation & Actual Root Cause

Live inspection (`curl.exe` + DNS lookup + `git diff` against `origin/main`) confirmed:

1. **DNS & Backend Status (Healthy):**
   - `apexsportarena.online`, `www.apexsportarena.online`, `api.apexsportarena.online`, and `barath-turf.flarelax.space` all resolve to FlareLax (`103.118.182.21`).
   - `https://api.apexsportarena.online/api/health` and `https://api-barath-turf.flarelax.space/api/health` return `HTTP 200` (`{"status":"ok","database":"connected"}`).

2. **Exact Cause of `403 Forbidden nginx` (Reproduced Live):**
   - Live probing against both `https://apexsportarena.online/admin/` and `https://barath-turf.flarelax.space/admin/` returned literal:
     ```
     HTTP/1.1 403 Forbidden
     Server: nginx
     <html><head><title>403 Forbidden</title></head><body><center><h1>403 Forbidden</h1></center><hr><center>nginx</center></body></html>
     ```
   - `https://apexsportarena.online/admin` returned `HTTP 301 Moved Permanently` → `https://apexsportarena.online/admin/` → `403 Forbidden nginx`.
   - **Why:** `frontend/public/admin/sw.js` created a physical directory `build/admin/` inside the static Nginx webroot (`frontend/build/`) with no `index.html` inside it. Under standard Nginx SPA routing (`try_files $uri $uri/ /index.html;`), requests to `/admin` redirected (`301`) to `/admin/`, `$uri/` matched the physical `admin/` directory instead of falling back to `/index.html`, and Nginx returned `403 Forbidden` because directory indexing (`autoindex`) is disabled.

3. **Stale Production Frontend Build Deployed on FlareLax:**
   - Live `https://apexsportarena.online/` returned `HTTP 200` (`Last-Modified: Mon, 14 Dec 2026 09:54:39 GMT`) serving an older bundle (`main.c901da0f.js` / `main.c1113eff.css`, missing `/favicon.svg` `404` and returning HTML fallback for `/robots.txt` and `/admin/version.json`) rather than the newer `main` commit (`46288db`) or this fix.

---

## 2. Files & Configuration Changed

| File | Change |
|---|---|
| `frontend/public/admin-sw.js` *(replaces `frontend/public/admin/sw.js`)* | Moved the Admin PWA Service Worker out of the `/admin/` subdirectory to root `/admin-sw.js`, keeping W3C scope `/admin/` valid without needing `Service-Worker-Allowed`, removing the physical `build/admin/` directory completely, and explicitly preventing `403`/non-200 caching (`isSafeStaticResponse`). |
| `frontend/public/admin/` *(removed)* | Deleted the `public/admin/` folder so `craco build` never creates a `build/admin/` directory in the Nginx document root. |
| `frontend/src/hooks/useAdminPwa.js` | Updated `SW_URL` to `'/admin-sw.js'` (keeping `SW_SCOPE = '/admin/'` so existing installed `/admin/` registrations migrate seamlessly) and `VERSION_ENDPOINT` to `'/admin-version.json'`. |
| `frontend/scripts/stamp-sw-version.js` | Updated build stamping targets to `build/admin-sw.js` and `build/admin-version.json`, and cleans up any legacy `build/admin/` directory if present. |
| `frontend/scripts/verify-pwa-update.js` | Updated checks to assert `!fs.existsSync('build/admin')` (preventing Nginx `403` directory regression) and verify `403` responses are never cached by the Service Worker. |

*(No backend code, MongoDB records, Razorpay logic, or `admin-manifest.webmanifest` identity fields were altered.)*

---

## 3. Build & Local Verification Results

- **Clean Production Build (`CI=true npm run build` inside `frontend/`):** **PASS** (exit code `0`; `main.c70b064d.js`, `main.b578dcfb.css`, `index.html`, `admin-sw.js`, `admin-version.json` `f66a9f8f9a1f`, `admin-manifest.webmanifest`, `robots.txt`, `favicon.svg` verified in `frontend/build/`, with NO `frontend/build/admin` folder).
- **Automated PWA & Security Check (`node frontend/scripts/verify-pwa-update.js`):** **PASS** (`build=f66a9f8f9a1f cache=apex-admin-f66a9f8f9a1f`; verified no `build/admin` directory, `/api/` bypass, legacy cache removal, and `403` never cached).
- **Local Static Server Verification (`npx serve -s frontend/build -l 3005`):** **PASS** — `/`, `/book`, `/pricing`, `/gallery`, `/about`, `/contact`, `/admin`, `/admin/`, `/admin/login`, `/admin/dashboard`, `/admin-sw.js`, `/admin-version.json`, `/admin-manifest.webmanifest`, `/robots.txt`, `/favicon.svg`, `/static/js/main.c70b064d.js`, and `/static/css/main.b578dcfb.css` all returned **HTTP 200** (note: `serve` redirects `/index.html` → `/` `301`, whereas production Nginx serves `/index.html` as `200`).

---

## 4. Live Domain Status & Remaining FlareLax Deployment Step

**Live Production Status Before Pushing This Fix:**

| Endpoint | Observed Live Status (Pre-Push) | Expected After Push + FlareLax Redeploy |
|---|---|---|
| `https://apexsportarena.online/` | `200 OK` (older `main.c901da0f.js`) | `200 OK` (`main.c70b064d.js` + latest UI) |
| `https://www.apexsportarena.online/` | `200 OK` (older `main.c901da0f.js`) | `200 OK` |
| `https://apexsportarena.online/index.html` | `200 OK` | `200 OK` |
| `https://apexsportarena.online/admin` | `301` → `/admin/` (`403 Forbidden`) | `200 OK` |
| `https://apexsportarena.online/admin/` | **`403 Forbidden` (nginx)** | `200 OK` |
| `https://apexsportarena.online/robots.txt` | `200 OK` (HTML fallback from old build) | `200 OK` (`text/plain`) |
| `https://apexsportarena.online/admin-manifest.webmanifest` | `200 OK` | `200 OK` (`application/manifest+json`) |
| `https://apexsportarena.online/manifest.json` | Not configured (`index.html` SPA fallback `200`) | N/A (`/admin-manifest.webmanifest` used) |
| `https://api.apexsportarena.online/api/health` | `200 OK` (`{"status":"ok","database":"connected"}`) | `200 OK` |

### Remaining Action Required to Clear Live `403 Forbidden`
1. Push this fix to `origin/main` on GitHub.
2. In **FlareLax Deploy** → `barath-turf` → **frontend**, ensure:
   - **Root dir:** `frontend`
   - **Build command:** `npm install && npm run build` (or `npm ci && npm run build`)
   - **Publish / Output directory:** `build`
   - Trigger **Deploy only this app** (or **Deploy all**).
3. After FlareLax finishes deploying, re-verify `https://apexsportarena.online/admin/`, `https://apexsportarena.online/`, `https://apexsportarena.online/admin-sw.js`, `https://apexsportarena.online/robots.txt`, and `https://apexsportarena.online/api/health` all return `HTTP 200` on desktop and mobile.
