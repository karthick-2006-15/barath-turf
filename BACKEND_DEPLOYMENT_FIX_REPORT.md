# Apex Sports Arena — Backend Deployment Fix Report

**Target Repository:** `https://github.com/karthick-2006-15/barath-turf`  
**Hosting Platform:** FlareLax  
**Required Runtime:** Python 3.11  
**Report Date:** 2026-12-10

---

## 1. Root Cause

The FlareLax deployment log reported:

```text
FAILED: app backend: this server can't run it yet:
- python3.11 is not installed on this server
```

Inspection of the repository and Git history (`c0b37cc`) identified the root causes:

1. **Missing Host Runtime (`python3.11` absent on FlareLax node):** Commit `c0b37cc` added `.python-version` (`3.11.11`), `runtime.txt` (`python-3.11.11`), `backend/.python-version` (`3.11.11`), and `backend/runtime.txt` (`python-3.11.11`). FlareLax's standard App Hosting runs Python web apps in host-level virtual environments directly against preinstalled server Python binaries rather than building custom Python toolchains via `pyenv`/Nixpacks. Because `python3.11` is not installed on that host server, FlareLax's pre-flight check aborts deployment before the app starts.
2. **No Containerized Python 3.11 Fallback (`Dockerfile` absent):** Neither `backend/` nor the repository root had a `Dockerfile` or `.dockerignore` to provide a self-contained Python `3.11` runtime (`python:3.11-slim`).
3. **Production vs. Development Dependency Coupling:** `backend/requirements.txt` included `pytest>=8.0.0,<10.0.0`, which is only used by automated tests under `backend/tests/`.
4. **Root Health Probe Coverage:** FastAPI exposed `/api/` and `/api/health`, but lacked root `/` and `/health` probes often used by container health checks and reverse-proxy readiness checks.

Per project rules, Python `3.11` was **not** downgraded in `runtime.txt` or `.python-version`.

---

## 2. Files Changed

### Created
- `backend/Dockerfile` — Official `python:3.11-slim` production container definition with non-root user, dynamic `$PORT` binding on `0.0.0.0`, and `/api/health` Docker `HEALTHCHECK`.
- `backend/.dockerignore` — Excludes `.env`, `.env.*` (keeping `.env.example`), `.venv/`, `venv/`, `__pycache__/`, `tests/`, `.pytest_cache/`, `local_uploads/`, and `.git/` from Docker build contexts.
- `backend/requirements-dev.txt` — Extends `requirements.txt` with `pytest>=8.0.0,<10.0.0` for local/CI testing.
- `BACKEND_DEPLOYMENT_FIX_REPORT.md` — This deployment audit and configuration report.

### Modified
- `backend/requirements.txt` — Removed development/test-only `pytest`; retained all production FastAPI, Uvicorn, MongoDB/Motor TLS, Pydantic, multipart upload, HTTP client (`httpx`/`requests`), CA bundle (`certifi`), and timezone (`tzdata`) dependencies.
- `backend/server.py` — Added `GET /` (`service_root`) and `GET /health` (`root_health_check`, delegating directly to `health_check()`) while keeping `/api/`, `/api/health`, CORS rules, MongoDB startup index initialization, and all business routes intact.
- `backend/tests/test_database_diagnostics.py` — Added assertions verifying `GET /` (`200`), `GET /health` (`200` healthy / `503` DB error), and `GET /api/health` (`200` / `503`).

---

## 3. Exact Fixes Implemented

1. **Dockerized Python 3.11 Production Runtime (`backend/Dockerfile`):**
   - Uses `FROM python:3.11-slim`.
   - Sets `PYTHONDONTWRITEBYTECODE=1`, `PYTHONUNBUFFERED=1`, `PIP_NO_CACHE_DIR=1`, and default `PORT=8001`.
   - Sets `WORKDIR /app`.
   - Copies and installs `requirements.txt` first for layer caching.
   - Runs under unprivileged user `appuser` (`appgroup`) with writable `/app/local_uploads`.
   - Exposes port `8001` and binds Uvicorn via `exec` to `0.0.0.0:${PORT:-8001}` (`server:app`).
   - Adds a container `HEALTHCHECK` against `http://127.0.0.1:${PORT}/api/health`.
2. **Secret & Dev-Artifact Isolation (`backend/.dockerignore`):**
   - Ensures `.env` credentials, local virtual environments, uploaded files, and test suites are never baked into container images.
3. **Production Dependency Cleanup (`backend/requirements.txt` & `backend/requirements-dev.txt`):**
   - Verified every runtime import across `backend/`; no production module imports `pytest`.
   - Kept `fastapi`, `uvicorn`, `python-dotenv`, `motor`, `pymongo`, `dnspython`, `pydantic`, `python-multipart`, `httpx`, `requests`, `certifi`, and `tzdata` (needed by Razorpay HTTP calls, Twilio HTTP calls, Emergent/OAuth calls, MongoDB Atlas TLS/SRV, `Asia/Kolkata` timezone handling, and file uploads).
4. **Readiness & Health-Check Compatibility (`backend/server.py`):**
   - Added `/health` (live MongoDB `ping` check) and `/` alongside `/api/health` and `/api/`.

---

## 4. Runtime Version

- **Container Runtime (Docker):** `python:3.11-slim` (`Python 3.11.x`)
- **Local Verification Runtime:** `Python 3.10.11` (`backend\.venv`)

---

## 5. Build Configuration (FlareLax)

- **Application Root Directory:** `backend`
- **Dockerfile Path (Docker / Container mode):** `backend/Dockerfile`
- **Install / Build Command (Native Python fallback if host has Python provisioned):** `pip install --no-cache-dir -r requirements.txt`
- **Required Port:** `8001` (or platform-injected `$PORT`)
- **Health-Check Path:** `/api/health` (or `/health`)

### Required Environment Variables (Configure in FlareLax Backend Secrets)
Never commit `.env` or secret values to Git. Ensure these variables are set in FlareLax:
- `MONGO_URL` — MongoDB Atlas `mongodb+srv://...` connection string
- `DB_NAME` — `apex_sports_arena`
- `APP_ENV` — `production`
- `CORS_ORIGINS` — `https://apexsportarena.online,https://www.apexsportarena.online,https://barath-turf.flarelax.space`
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `NOTIFICATION_PROVIDER` (`twilio_whatsapp`), `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `TWILIO_CONTENT_SID`
- `ENABLE_SANDBOX_NOTIFICATION_TEST` (`false` in production)
- `OWNER_BOOTSTRAP_SECRET` (leave empty in production once `OWNER` account exists)

---

## 6. Start Command

- **Container (`backend/Dockerfile`):**
  ```sh
  exec uvicorn server:app --host 0.0.0.0 --port ${PORT:-8001}
  ```
- **Procfile (`backend/Procfile`, when Root Directory is `backend`):**
  ```text
  web: uvicorn server:app --host 0.0.0.0 --port ${PORT:-8001}
  ```
- **Procfile (`/Procfile`, when Root Directory is repository root `.`):**
  ```text
  web: uvicorn --app-dir backend server:app --host 0.0.0.0 --port ${PORT:-8001}
  ```

---

## 7. Tests Performed and Results

| Check | Command / Scope | Status | Result Details |
|---|---|---|---|
| Dependency integrity check | `backend\.venv\Scripts\python.exe -m pip check` | **PASS** | `No broken requirements found.` |
| Production install validation | `pip install --dry-run -r backend/requirements.txt` | **PASS** | All 12 production packages + transitive deps resolved with zero conflicts and zero `pytest` dependency |
| FastAPI module import test | `import server` from `backend/` | **PASS** | `Apex Sports Arena API`, `65` routes registered |
| Uvicorn `0.0.0.0` startup & MongoDB Atlas live check | `uvicorn server:app --host 0.0.0.0 --port 8011` + `httpx` requests | **PASS** | `GET /` (`200`), `GET /health` (`200`, Atlas `connected`), `GET /api/` (`200`), `GET /api/health` (`200`, Atlas `connected`), `GET /api/bookings/availability/2026-12-25` (`200`, `24` slots, `Access-Control-Allow-Origin: https://barath-turf.flarelax.space`), `GET /api/admin/overview` (`401` RBAC guard) |
| Backend unit & integration regression suite | `pytest backend\tests\test_razorpay_payments.py backend\tests\test_twilio_whatsapp.py backend\tests\test_flexible_payments_and_admin.py backend\tests\test_database_diagnostics.py -v` | **PASS** | **38 passed, 0 failed, 0 skipped** in `7.47s` (Razorpay checkout/webhooks mocked; Twilio API calls mocked; MongoDB tested with patched DB for unit isolation and live Atlas tested via Uvicorn startup check) |
| Local Docker image build & run | `docker build` / `docker run` | **NOT TESTED** | Docker CLI/Engine is not installed on this Windows workstation |
| Live FlareLax redeploy verification | FlareLax build & `https://api-barath-turf.flarelax.space` deploy | **BLOCKED** | Not executed from local machine; requires FlareLax platform Docker mode or host Python 3.11 support and live push/redeploy |

*(No real Razorpay charges or real WhatsApp messages were triggered during testing.)*

---

## 8. Remaining Manual Configuration

1. **Choose Container/Docker Runtime on FlareLax (or Provision Host Python 3.11):**
   - **If deploying via Docker / Container / Cloud VPS on FlareLax:** Set the backend app's Root Directory to `backend` and point deployment to `backend/Dockerfile`.
   - **If using FlareLax Managed App Hosting without Docker support:** Standard FlareLax App Hosting notes that host Python versions are server-managed. Ask FlareLax support to enable Python `3.11` on your server node (or move the backend service to a Docker/Cloud VPS node); otherwise, FlareLax's host pre-flight check will continue blocking `runtime.txt` (`python-3.11.11`) / `.python-version` (`3.11.11`) with `python3.11 is not installed on this server`.
2. **Verify MongoDB Atlas Network Access:** Ensure FlareLax's outbound egress IPs (or `0.0.0.0/0` if dynamic) are allowlisted in MongoDB Atlas **Network Access**.
3. **Confirm FlareLax Backend Env Vars & Health Path:** Ensure all variables listed in Section 5 are populated and health checks point to `/api/health` (or `/health`).

---

## 9. Deployment Instructions

1. Review the committed changes (`backend/Dockerfile`, `backend/.dockerignore`, `backend/requirements.txt`, `backend/requirements-dev.txt`, `backend/server.py`, `backend/tests/test_database_diagnostics.py`, `BACKEND_DEPLOYMENT_FIX_REPORT.md`) and push to `origin/main` when ready:
   ```sh
   git push origin main
   ```
2. In FlareLax, configure the **backend** app:
   - **Root Directory:** `backend`
   - **Deployment Mode:** **Docker** (`backend/Dockerfile`) *(recommended to run Python 3.11 cleanly)* — or trigger a Native Python redeploy only after FlareLax support provisions `python3.11` on your host node.
   - **Port:** `8001` (or FlareLax dynamic `$PORT`)
   - **Health Check:** `/api/health`
3. After FlareLax finishes deploying, verify live endpoints:
   - `GET https://api-barath-turf.flarelax.space/api/` -> `200 {"message":"Apex Sports Arena API - Ready"}`
   - `GET https://api-barath-turf.flarelax.space/api/health` -> `200 {"status":"ok","database":"connected"}`
   - `GET https://api-barath-turf.flarelax.space/api/bookings/availability/2026-12-25` -> `200` with 24 slots
4. Confirm in browser DevTools on `https://barath-turf.flarelax.space` and `https://apexsportarena.online` that live slot availability loads with no CORS or 5xx errors.
