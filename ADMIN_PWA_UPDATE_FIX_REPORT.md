# Apex Sports Arena – Admin PWA Update Mechanism Fix Report

**Date:** 2026-12-14  
**Scope:** Root-cause analysis and fix for automatic Service Worker update detection, safe activation, cache cleanup, and reload behavior on the installed Apex Admin PWA (`/admin/`).

---

## 1. Root Causes Identified

1. **Static, Never-Changing Service Worker & Cache Version (`frontend/public/admin/sw.js`):**  
   `CACHE_VERSION` was hardcoded to `'apex-admin-shell-v1'` with no build stamp. Because browsers only trigger a PWA update when `/admin/sw.js` changes byte-for-byte, installed Android PWAs never detected new React deployments.
2. **Premature `self.skipWaiting()` Inside `install`:**  
   `sw.js` called `self.skipWaiting()` unconditionally inside `install`, bypassing the `waiting` state (`reg.waiting`) so the update prompt failed to appear reliably and could swap the controlling SW underneath an active admin session.
3. **Synchronous `window.location.reload()` Before Activation (`frontend/src/hooks/useAdminPwa.js`):**  
   `applySwUpdate()` called `window.location.reload()` immediately on the line after `updateWaiting.postMessage({ type: 'SKIP_WAITING' })`, reloading the page before the waiting worker activated or purged obsolete caches.
4. **Missing Cache-Bypassing & Resume Checks:**  
   - `navigator.serviceWorker.register` omitted `{ updateViaCache: 'none' }`, allowing HTTP caches to hold old `sw.js`.
   - No `visibilitychange`, `focus`, `online`, periodic interval, or uncached `/admin/version.json` checks ran when an installed Android PWA resumed from the home screen or background.
   - Navigation `/admin*` fetches in `sw.js` used standard `fetch(request)` instead of `{ cache: 'no-store' }`, risking stale cached HTML pointing to superseded JS/CSS chunks.
   - `/admin/login` (`AdminLogin.jsx`) did not display the update banner even though it registered the SW via `useAdminPwa()`.
5. **Active Operation Protection:**  
   No guard prevented an accidental update reload while a manual booking (`CreateManualBookingModal`) or venue payment collection (`CollectBalanceModal`) request was actively submitting.

---

## 2. Files Changed & Created

| File | Purpose |
|---|---|
| `frontend/scripts/stamp-sw-version.js` | Postbuild script computing a deterministic 12-char SHA-256 `buildId` across `build/asset-manifest.json`, `build/index.html`, `sw.js`, and `admin-manifest.webmanifest`; stamps `build/admin/sw.js`, injects `<meta name="apex-admin-build" content="...">` into `build/index.html`, and writes `build/admin/version.json`. |
| `frontend/package.json` | Updated `"build"` script to `"craco build && node scripts/stamp-sw-version.js"`. |
| `frontend/public/index.html` | Added `<meta name="apex-admin-build" content="__APEX_ADMIN_BUILD_ID__" />` placeholder for production stamping. |
| `frontend/public/admin/sw.js` | Removed premature `self.skipWaiting()` in `install`; added build-scoped `CACHE_VERSION = apex-admin-<buildId>`; deleted legacy `apex-admin-shell-v1` and obsolete `apex-admin-*` caches on `activate` + `self.clients.claim()`; switched `/admin*` HTML navigations and `/admin-manifest.webmanifest` / `/admin-offline.html` / `/admin-icons/*` to network-first (`cache: 'no-store'`); kept cache-first only for content-hashed `/static/*` bundles with non-HTML validation; strictly excluded `/api/*`, `Authorization` requests, `/admin/sw.js`, `/admin/version.json`, and cross-origin requests. |
| `frontend/src/hooks/useAdminPwa.js` | Registered `/admin/sw.js` with `{ scope: '/admin/', updateViaCache: 'none' }`; added `checkForUpdates()` on mount, `visibilitychange`, `focus`, `online`, and 5-minute intervals + `/admin/version.json?t=...` comparison; refactored `applySwUpdate()` to wait for `controllerchange` before reloading cleanly (with 2.5s safe fallback cache purge that never touches JWT cookies or auth storage); added `useAdminOperationLock()` to prevent interrupting active booking/payment submissions. |
| `frontend/src/components/admin/AdminLayout.jsx` | Updated banner copy to `"Update available – New version of Apex Admin is ready."` with `"Update now"` button and deferred-operation notice if active submission is in progress. |
| `frontend/src/pages/AdminLogin.jsx` | Added `"Update available"` / `"Update now"` banner on `/admin/login` so installed PWAs landing on login can update immediately. |
| `frontend/src/components/admin/CollectBalanceModal.jsx` | Wired `useAdminOperationLock(submitting)` to block interruption during venue payment submission. |
| `frontend/src/components/admin/CreateManualBookingModal.jsx` | Wired `useAdminOperationLock(submitting)` to block interruption during manual booking submission. |
| `frontend/scripts/verify-pwa-update.js` | Automated deploy-ready verification script testing stamped artifacts, SW lifecycle (`install`, `SKIP_WAITING`, `activate` legacy cache removal), and `/api/` / `Authorization` / metadata bypass rules. |

---

## 3. Preserved Identity & Security Boundaries

- **Manifest Identity Untouched (`frontend/public/admin-manifest.webmanifest`):** Preserved `id: "/admin/"`, `start_url: "/admin/dashboard"`, `scope: "/admin/"`, colors, and all icons so existing home-screen installations continue seamlessly without reinstallation.
- **No Sensitive Caching:** `/api/*`, cross-origin requests, `Authorization` headers, `/admin/sw.js`, and `/admin/version.json` are never cached in `CacheStorage`; JWT cookies, `localStorage`, and `sessionStorage` are never wiped during cache cleanup.

---

## 4. Verification Results

| Check | Result | Details |
|---|---|---|
| Production build (`npm run build`) | **PASS** | `craco build` + `stamp-sw-version.js` exited `0`; stamped `buildId=6f48e711e7c3`, `cache=apex-admin-6f48e711e7c3`. |
| Automated SW & Deploy Checks (`node frontend/scripts/verify-pwa-update.js`) | **PASS** | Verified build artifacts, manifest identity, `install` waiting behavior, `SKIP_WAITING`, deletion of `apex-admin-shell-v1` + obsolete caches on `activate`, and non-interception of `/api/*` & `Authorization` requests. |
| Local Headless Browser Live Upgrade Test (`http://localhost:3004/admin/login`) | **PASS** | Started open tab on staged v1 (`0000000000v1`), swapped deployed files to v2 (`6f48e711e7c3`), verified focus triggered `/admin/version.json` & `/admin/sw.js` checks, banner `"Update available"` / `"Update now"` appeared without manual reload, clicking `"Update now"` automatically reloaded to `6f48e711e7c3`, banner disappeared, zero JS console errors. |
| **Live Deployed Verification on Already-Installed Android Device** | **PENDING / NOT TESTED** | Changes are local and not yet deployed to FlareLax (`barath-turf.flarelax.space`), and no physical Android device with an already-installed Apex Admin PWA is connected to this environment. |

---

## 5. Deployment & On-Device Android Verification Steps

1. Commit and push these changes to `origin/main` on GitHub (`https://github.com/karthick-2006-15/barath-turf.git`).
2. Trigger **Deploy all** (or **frontend**) on FlareLax so `npm run build` compiles and stamps `/admin/sw.js` and `/admin/version.json`.
3. Wait for FlareLax deployment to reach **Live** status.
4. On an Android device where **Apex Admin** is **already installed** on the Home Screen:
   - Open the installed Apex Admin PWA (without uninstalling or clearing browser data).
   - Bring the app to the foreground / wait a few seconds; verify the `"Update available – New version of Apex Admin is ready."` + **`Update now`** banner appears.
   - Tap **`Update now`** -> verify the PWA activates the new Service Worker, reloads cleanly, stays logged in (or preserves `/admin/login`), displays the latest UI (e.g., Calendar Clear Day Blocks / Manual Booking updates), and dismisses the banner.
5. Make one small subsequent UI deploy or verify with Chrome Remote Debugging (`chrome://inspect`) -> Application -> Service Workers & Cache Storage that only `apex-admin-<buildId>` exists (legacy `apex-admin-shell-v1` removed) and no `/api/*` entries exist in Cache Storage.
