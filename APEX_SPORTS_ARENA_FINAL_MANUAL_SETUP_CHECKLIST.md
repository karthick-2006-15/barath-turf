# Apex Sports Arena — Final Production Readiness & Manual Setup Checklist

**Audit Date:** 2026-12-10  
**Audited Targets:**
- **Frontend (FlareLax):** `https://barath-turf.flarelax.space`
- **Backend (FlareLax):** `https://api-barath-turf.flarelax.space`
- **Custom Domain:** `https://apexsportarena.online`
- **GitHub Repository:** `https://github.com/karthick-2006-15/barath-turf` (branch `main`, commit `5bcdc31`)

---

## 1. Overall Production Readiness Percentage & Calculation Method

### **Overall Production Readiness: 46% (11.5 / 25 Checkpoints)**

#### Calculation Method
Evaluated across **25 production checkpoints** covering FlareLax Hosting, MongoDB Atlas, Razorpay, Twilio WhatsApp, Admin/RBAC, Website/Legal, and Security:
- **PASS (`1.0` point each — 8 items = `8.0` pts):** Verified directly against live production endpoints or codebase/Git history.
- **PARTIAL (`0.5` point each — 7 items = `3.5` pts):** Implemented in code or running, but misconfigured externally, pointing to placeholders, or missing production sub-requirements.
- **NOT READY / NOT TESTED (`0.0` points each — 10 items = `0.0` pts):** External accounts, KYC/approvals, live credentials, or live end-to-end production tests not yet performed.

$$\text{Readiness} = \frac{8(1.0) + 7(0.5) + 10(0.0)}{25} \times 100\% = \frac{11.5}{25} \times 100\% = 46\%$$

| Checkpoint Breakdown | Status | Score | Evidence |
|---|---|---|---|
| 1. Backend HTTPS live (`api-barath-turf.flarelax.space/api/`) | **PASS** | 1.0 | `200 {"message":"Apex Sports Arena API - Ready"}` |
| 2. MongoDB Atlas TLS connected (`/api/health`) | **PASS** | 1.0 | `200 {"status":"ok","database":"connected"}` |
| 3. All 49 API routes registered (`/openapi.json`) | **PASS** | 1.0 | `200`, includes bookings, payments, webhook, RBAC, ledger |
| 4. Slot availability & pricing API live | **PASS** | 1.0 | `GET /api/bookings/availability/2026-12-25` → `200` (24 slots, 30% advance) |
| 5. Unverified booking bypasses disabled | **PASS** | 1.0 | `POST /api/bookings` & `/recurring` → `403` |
| 6. Razorpay verify & webhook bad-signature rejection | **PASS** | 1.0 | Both return `400` on forged/missing signature |
| 7. Admin/Staff/Ledger auth gates + clean Git history | **PASS** | 1.0 | `/api/admin/*` & `/api/bookings` → `401`; zero secrets in Git history |
| 8. Frontend FlareLax SPA live (`barath-turf.flarelax.space`) | **PASS** | 1.0 | `200` on `/`, `/book`, `/admin/login` |
| 9. Frontend `REACT_APP_BACKEND_URL` | **PARTIAL** | 0.5 | Bundle `main.ce8dd7d6.js` currently bakes placeholder `https://your-backend-service.flarelax.app` |
| 10. Backend `CORS_ORIGINS` | **PARTIAL** | 0.5 | Allows `http://localhost:3000`; **blocks** `barath-turf.flarelax.space` & `apexsportarena.online` (`400`) |
| 11. Custom domain `apexsportarena.online` | **PARTIAL** | 0.5 | HTTPS live via Cloudflare (`172.66.2.113`), but serves old `Emergent \| Fullstack App` build |
| 12. MongoDB Atlas backups & IP hardening | **PARTIAL** | 0.5 | Connected & working; backup schedule & tight IP access not verified in Atlas UI |
| 13. Admin Auth (Staff login vs Google OAuth) | **PARTIAL** | 0.5 | Email/password RBAC implemented; `AdminLogin.jsx` Google button still points to `auth.emergentagent.com` & `OWNER_BOOTSTRAP_SECRET` unset |
| 14. Contact endpoint security & Razorpay policy pages | **PARTIAL** | 0.5 | `GET/PATCH /api/contact` unauthenticated (`200 []` / `404`); Terms/Privacy/Refund pages missing |
| 15. Razorpay & Twilio code implementation | **PARTIAL** | 0.5 | Implemented & passed 37 local mock tests; untested with live production credentials |
| 16. Razorpay KYC, bank verification & Live activation | **NOT READY** | 0.0 | External Razorpay onboarding required |
| 17. Razorpay Live `KEY_ID` & `KEY_SECRET` on FlareLax | **NOT READY** | 0.0 | Cannot verify live checkout without real keys |
| 18. Razorpay Live Webhook configured & returning `200` | **NOT READY** | 0.0 | Must be registered in Razorpay Live Dashboard |
| 19. Razorpay Auto-Capture verified in Live Mode | **NOT READY** | 0.0 | Must be confirmed in Razorpay Dashboard |
| 20. Twilio Production WhatsApp Sender registered | **NOT READY** | 0.0 | External Meta/Twilio WABA approval required |
| 21. Twilio Approved 7-variable `ContentSid` template | **NOT READY** | 0.0 | External WhatsApp Utility template approval required |
| 22. Live Twilio WhatsApp credentials set on FlareLax | **NOT READY** | 0.0 | Cannot verify live delivery without live send test |
| 23. Initial `OWNER` account created in prod MongoDB | **NOT READY** | 0.0 | `bootstrap-owner` disabled; must create initial `OWNER` |
| 24. `ADMIN` / `STAFF` accounts created & RBAC verified | **NOT READY** | 0.0 | Requires `OWNER` login to `/admin/staff` |
| 25. End-to-end live payment + webhook + WhatsApp test | **NOT READY** | 0.0 | Must be verified after items 9–24 |

---

## 2. Current Deployment & Implementation Audit Status

### A. FlareLax Deployment
| Item | Status | Observed Evidence |
|---|---|---|
| Backend service (`api-barath-turf.flarelax.space`) | **Completed & Verified** | `GET /api/` → `200`; `GET /api/health` → `200 {"status":"ok","database":"connected"}` |
| Frontend service (`barath-turf.flarelax.space`) | **Implemented; Manual Config Broken** | `200 OK` serving `Apex Sports Arena`, but `main.ce8dd7d6.js` has `https://your-backend-service.flarelax.app` baked in instead of `https://api-barath-turf.flarelax.space` |
| Backend `CORS_ORIGINS` | **Implemented; Manual Config Broken** | `OPTIONS` rejects `https://barath-turf.flarelax.space` and `https://apexsportarena.online` with `400 Disallowed CORS origin` |
| Custom domain (`apexsportarena.online`) | **Manual Config Broken** | DNS resolves to Cloudflare (`172.66.2.113`, `162.159.142.117`) and serves an **old** `Emergent \| Fullstack App` build instead of FlareLax (`103.118.182.21`) |
| HTTPS | **Completed & Verified** | Valid HTTPS on `barath-turf.flarelax.space`, `api-barath-turf.flarelax.space`, and `apexsportarena.online` |
| Build & runtime files | **Completed & Verified** | `backend/requirements.txt` (`motor==3.7.1`, `pymongo>=4.9.0`), `frontend/package.json` + `package-lock.json` (`npm ci` + `npm run build` pass) |

### B. MongoDB Atlas
| Item | Status | Observed Evidence |
|---|---|---|
| Production DB connectivity & TLS | **Completed & Verified** | `/api/health` returns `{"status":"ok","database":"connected"}`; `certifi` TLS enforced in `backend/database.py` |
| Required indexes (`bookings`, `slot_locks`, `payment_events`, `payments`, `customers`, `audit_logs`, `admin_users`, `admin_sessions`, `bootstrap_locks`) | **Implemented; Requires Atlas UI Spot-Check** | `ensure_indexes()` ran cleanly on startup; direct Atlas index list not visible over HTTP |
| Network Access (IP Allowlist) | **Completed & Verified (for FlareLax)** | FlareLax backend successfully reaches Atlas |
| Database Backups / Snapshots | **Not Verified** | Must enable/verify backup policy in MongoDB Atlas (M0 free tier has no automated snapshots; M10+ or manual `mongodump` required) |

### C. Razorpay
| Item | Status | Observed Evidence |
|---|---|---|
| Backend order, signature verify, API fetch, webhook, polling, idempotency | **Implemented; Requires Manual Keys & Live Test** | Code live on `api-barath-turf.flarelax.space`; `verify` & `webhook` reject invalid signatures (`400`) |
| Live API Key ID, Secret, Webhook URL/Secret, Auto-Capture | **Requires Manual Configuration** | Must generate in Razorpay Live Dashboard and configure in FlareLax |
| KYC, Bank Settlement Account (`bharathuvaraj85@okicici`'s ICICI bank account), Website Approval | **Blocked by External Provider / Requires Manual Action** | Requires Razorpay Merchant KYC + live policy pages on `https://apexsportarena.online` |

### D. Twilio WhatsApp
| Item | Status | Observed Evidence |
|---|---|---|
| Backend Twilio WhatsApp sender (`Body` for sandbox, `ContentSid` + `ContentVariables` for prod), duplicate prevention, retry | **Implemented; Requires Manual Config & Test** | Code live in `backend/services/notifications.py`; `/api/admin/notifications/*` routes registered & protected (`401`) |
| Account SID, Auth Token, Sandbox Testing | **Requires Manual Configuration** | Must configure in FlareLax backend env vars (`backend/.env` has local sandbox creds, never committed) |
| Production WhatsApp Business Sender & Approved 7-variable `ContentSid` Template | **Blocked by External Provider / Requires Manual Action** | Meta WABA registration & Twilio Content Template approval required for messaging customers without sandbox join |

### E. Admin System
| Item | Status | Observed Evidence |
|---|---|---|
| Role-Based Access (`OWNER`, `ADMIN`, `STAFF`), password login (`/api/auth/staff-login`), ledger, audit logs | **Implemented; Requires Initial OWNER Setup & Test** | Routes live & protected (`401` unauth); `OWNER_BOOTSTRAP_SECRET` currently unset (`403` on `/api/auth/bootstrap-owner`) |
| Google OAuth button in `AdminLogin.jsx` | **Partially Implemented (Emergent-coupled)** | Redirects to `https://auth.emergentagent.com/` — staff should use **Sign In with Credentials** (`/api/auth/staff-login`) unless Google OAuth is migrated to direct Google OAuth |

### F. Website & Legal Compliance
| Item | Status | Observed Evidence |
|---|---|---|
| Mobile responsiveness, booking availability, weekday/weekend pricing, contact form | **Completed & Verified** | Verified in live browser & production build |
| Terms & Conditions, Privacy Policy, Cancellation/Refund Policy pages | **Not Implemented** | `frontend/src/App.js` & `Footer.jsx` do not have `/terms`, `/privacy-policy`, or `/refund-policy` routes (required for Razorpay Live website approval) |
| Legacy `<script src="https://assets.emergent.sh/scripts/emergent-main.js">` in `frontend/public/index.html` | **Minor Cleanup Candidate** | Still present in `index.html` line 26 |

### G. Security
| Item | Status | Observed Evidence |
|---|---|---|
| GitHub secret exposure | **Completed & Verified** | Zero `.env` secrets or live keys in Git history |
| Booking/payment/admin/ledger/webhook signature security | **Completed & Verified** | Direct booking blocked (`403`), admin/ledger routes require auth (`401`), bad signatures rejected (`400`) |
| Contact endpoints (`GET /api/contact`, `PATCH /api/contact/{id}/status`) | **Partially Secured (Bug Found)** | `GET /api/contact` returned `200 []` and `PATCH` returned `404` **without authentication** (`backend/routes/contact.py`) |

---

## 3. Separate AI Work vs. Your Manual Work

### LIST A — Tasks I Can Complete in Code (Ask Me to Apply Before Launch)
1. **Protect `GET /api/contact` and `PATCH /api/contact/{contact_id}/status`** in `backend/routes/contact.py` with `require_roles(request, "OWNER", "ADMIN", "STAFF")` so customer contact inquiries cannot be read or altered publicly.
2. **Add Razorpay-Compliant Legal Pages** (`/terms`, `/privacy-policy`, `/refund-policy`) in `frontend/src/pages/` and link them in `Footer.jsx` (using Apex Sports Arena's exact 30% advance / venue balance / cancellation rules, Chennai jurisdiction, and `+91 93619 32501`).
3. **Clean up `frontend/public/index.html` & Google OAuth UX:** Remove `emergent-main.js` script tag and optionally hide/replace the Emergent Google OAuth button in `AdminLogin.jsx` (or keep credentials login primary) so staff never hit `auth.emergentagent.com`.
4. **Update automated tests** to cover `/api/contact` auth protection and policy routes, then push to GitHub.

### LIST B — Tasks YOU Must Complete Manually (External Platforms & Secrets)
1. Update **FlareLax Frontend** `REACT_APP_BACKEND_URL` to `https://api-barath-turf.flarelax.space` and redeploy.
2. Update **FlareLax Backend** `CORS_ORIGINS` (and `APP_ENV=production`, Razorpay, Twilio, `OWNER_BOOTSTRAP_SECRET`) and redeploy.
3. Point **Custom Domain DNS (`apexsportarena.online`)** in Cloudflare to your FlareLax frontend service (`barath-turf.flarelax.space`) and attach the custom domain in FlareLax so `apexsportarena.online` serves the new build instead of the old Emergent site.
4. Complete **MongoDB Atlas** database user password verification, IP Access List review, and backup configuration.
5. Complete **Razorpay** KYC, ICICI bank account verification, website review, Auto-Capture setting, Live API Keys, and Live Webhook (`payment.captured`, `order.paid`, `payment.failed`).
6. Complete **Twilio** account upgrade, WhatsApp Business Sender registration (Meta WABA), 7-variable Utility Content Template submission/approval, and `TWILIO_CONTENT_SID` configuration.
7. Create your initial production **`OWNER`** user (via `/api/auth/bootstrap-owner` or `create_initial_owner.py`), immediately clear `OWNER_BOOTSTRAP_SECRET`, and create **`ADMIN`** / **`STAFF`** accounts inside `/admin/staff`.
8. Execute **live end-to-end tests** (Test Mode checkout + Sandbox WhatsApp, then Live ₹1/slot payment + webhook + production WhatsApp).

---

## 4. Complete Manual Action Table

| No. | Task | Platform | Exact Steps | Required Value | Status |
|---|---|---|---|---|---|
| 1 | Fix Backend `CORS_ORIGINS` & `APP_ENV` | FlareLax (Backend) | Backend Service → **Environment** → Edit `CORS_ORIGINS` & `APP_ENV` → **Save & Redeploy** | `CORS_ORIGINS=https://apexsportarena.online,https://barath-turf.flarelax.space`<br>`APP_ENV=production` | **Pending (CRITICAL)** |
| 2 | Fix Frontend `REACT_APP_BACKEND_URL` | FlareLax (Frontend) | Frontend Service → **Environment** → Edit `REACT_APP_BACKEND_URL` → **Clear Cache & Redeploy** | `REACT_APP_BACKEND_URL=https://api-barath-turf.flarelax.space` | **Pending (CRITICAL)** |
| 3 | Attach Custom Domain in FlareLax | FlareLax (Frontend) | Frontend Service → **Settings → Domains** → **Add Custom Domain** → Copy CNAME/A target shown by FlareLax | `apexsportarena.online` (and `www.apexsportarena.online`) | **Pending (CRITICAL)** |
| 4 | Point Domain DNS to FlareLax | Cloudflare (DNS for `apexsportarena.online`) | Cloudflare → `apexsportarena.online` → **DNS → Records** → Update `@` and `www` from old Emergent target to FlareLax target | CNAME/A target provided by FlareLax (`SSL/TLS: Full (strict)`) | **Pending (CRITICAL)** |
| 5 | Verify MongoDB Atlas Backups & Network Access | MongoDB Atlas | Project → **Database → Clusters → Backup** (verify snapshots or schedule `mongodump`); **Security → Network Access** (confirm FlareLax access active) | Active cluster + backup plan + DB user `readWrite` on `apex_sports_arena` | **Pending (HIGH)** |
| 6 | Set One-Time `OWNER_BOOTSTRAP_SECRET` | FlareLax (Backend) | Backend Service → **Environment** → Add `OWNER_BOOTSTRAP_SECRET` → Redeploy | Random `>= 16` char secret (e.g. `openssl rand -hex 24`) | **Pending (CRITICAL)** |
| 7 | Bootstrap Initial `OWNER` Account | Your Terminal (`curl` / PowerShell) | `POST https://api-barath-turf.flarelax.space/api/auth/bootstrap-owner` with header `X-Bootstrap-Secret` and JSON `{name, email, password}` | Your owner name, email, strong password (`>= 8` chars) | **Pending (CRITICAL)** |
| 8 | Remove `OWNER_BOOTSTRAP_SECRET` | FlareLax (Backend) | Backend Service → **Environment** → Delete/blank `OWNER_BOOTSTRAP_SECRET` → Redeploy | `OWNER_BOOTSTRAP_SECRET=` (empty) | **Pending (HIGH)** |
| 9 | Complete Razorpay KYC & Bank Verification | Razorpay Dashboard | **Account & Settings → Business / Activation** → Submit KYC docs + link ICICI settlement bank account (same bank behind `bharathuvaraj85@okicici`) | PAN, bank account/IFSC, business & website details (`https://apexsportarena.online`) | **Pending (CRITICAL)** |
| 10 | Enable Razorpay Auto-Capture | Razorpay Dashboard | **Account & Settings → Payment Capture Settings** → Select **Automatic capture for all payments** → Save | Automatic capture (`100%` of payments) | **Pending (CRITICAL)** |
| 11 | Generate Razorpay Test & Live API Keys | Razorpay Dashboard | Switch **Test Mode** (for testing) / **Live Mode** (for go-live) → **Account & Settings → API Keys → Generate Key** | `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` | **Pending (CRITICAL)** |
| 12 | Configure Razorpay Webhook | Razorpay Dashboard | **Account & Settings → Webhooks → + Add New Webhook** → Enter URL, Secret, check `payment.captured`, `order.paid`, `payment.failed` → **Create** | URL: `https://api-barath-turf.flarelax.space/api/payments/razorpay/webhook`<br>Secret matching `RAZORPAY_WEBHOOK_SECRET` | **Pending (CRITICAL)** |
| 13 | Enter Razorpay Keys in FlareLax Backend | FlareLax (Backend) | Backend Service → **Environment** → Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PAYMENT_RESERVATION_MINUTES=15` → Redeploy | Keys from Steps 11–12 | **Pending (CRITICAL)** |
| 14 | Register Twilio Production WhatsApp Sender | Twilio Console + Meta Business | Twilio → **Messaging → Senders → WhatsApp Senders → New Sender** → Complete Meta Embedded Signup & Business Verification | Live business phone number (`whatsapp:+91...`) | **Pending (CRITICAL for prod WhatsApp)** |
| 15 | Create & Approve 7-Variable WhatsApp Template | Twilio Console | **Messaging → Content Template Builder → Create New** → Category: `Utility`, Language: `English` (`en`), 7 positional variables `{{1}}`–`{{7}}` → Submit for WhatsApp approval | Approved `ContentSid` (`HX...`) | **Pending (CRITICAL for prod WhatsApp)** |
| 16 | Enter Twilio Credentials in FlareLax Backend | FlareLax (Backend) | Backend Service → **Environment** → Set `NOTIFICATION_PROVIDER`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `TWILIO_CONTENT_SID` → Redeploy | `NOTIFICATION_PROVIDER=twilio_whatsapp` + live Twilio creds & `HX...` | **Pending (CRITICAL for prod WhatsApp)** |
| 17 | Create `ADMIN` & `STAFF` Accounts | Apex Admin Portal (`https://apexsportarena.online/admin/login`) | Sign in as `OWNER` → **Staff Management (`/admin/staff`)** → **Add Staff** → Create `ADMIN` / `STAFF` users | Name, email, temp password, role (`ADMIN` or `STAFF`) | **Pending (HIGH)** |
| 18 | Run End-to-End Live Payment & WhatsApp Test | Live Site + Dashboards | Book 1 slot → Pay via Razorpay → Verify `/booking-confirmation/<id>` shows `CONFIRMED`, webhook log shows `200`, and customer receives WhatsApp once | Real Razorpay transaction + WhatsApp delivery confirmed | **Pending (CRITICAL)** |

---

## 5. Step-by-Step Platform Navigation & Exact Values

### Task 1 & 6 & 8 & 13 & 16 — FlareLax Backend Environment Variables
1. **Where to go:** Log in to **FlareLax Dashboard** → select your **Backend** service (`api-barath-turf.flarelax.space`).
2. **What to click:** Open **Settings / Environment Variables**.
3. **What to enter:**

| Variable | Where | Exact Value / Format |
|---|---|---|
| `MONGO_URL` | FlareLax Backend | Your MongoDB Atlas `mongodb+srv://...` URI (already working; no quotes) |
| `DB_NAME` | FlareLax Backend | `apex_sports_arena` |
| `APP_ENV` | FlareLax Backend | `production` |
| `ENABLE_SANDBOX_NOTIFICATION_TEST` | FlareLax Backend | `false` |
| `CORS_ORIGINS` | FlareLax Backend | `https://apexsportarena.online,https://barath-turf.flarelax.space` *(add `,http://localhost:3000` only if testing locally against prod)* |
| `ADMIN_EMAILS` | FlareLax Backend | Your owner email (e.g. `owner@apexsportarena.online`) |
| `OWNER_BOOTSTRAP_SECRET` | FlareLax Backend | Temporary `>= 16` char secret for Step 7; **delete/clear after OWNER is created** |
| `RAZORPAY_KEY_ID` | FlareLax Backend | `rzp_test_...` (during test phase) → `rzp_live_...` (for go-live) |
| `RAZORPAY_KEY_SECRET` | FlareLax Backend | Matching Razorpay Key Secret |
| `RAZORPAY_WEBHOOK_SECRET` | FlareLax Backend | Strong random string matching Razorpay Webhook Secret |
| `PAYMENT_RESERVATION_MINUTES` | FlareLax Backend | `15` |
| `NOTIFICATION_PROVIDER` | FlareLax Backend | `twilio_whatsapp` |
| `TWILIO_ACCOUNT_SID` | FlareLax Backend | Your Twilio `AC...` SID |
| `TWILIO_AUTH_TOKEN` | FlareLax Backend | Your Twilio Auth Token |
| `TWILIO_WHATSAPP_FROM` | FlareLax Backend | `whatsapp:+14155238886` (sandbox) or `whatsapp:+91...` (approved live sender) |
| `TWILIO_CONTENT_SID` | FlareLax Backend | Empty during sandbox freeform testing; `HX...` (approved template SID) for production |

4. **What to save:** Click **Save** and trigger **Redeploy**.
5. **How to verify:**
   - `GET https://api-barath-turf.flarelax.space/api/health` returns `200 {"status":"ok","database":"connected"}`.
   - `OPTIONS` preflight from `https://apexsportarena.online` returns `200` with `Access-Control-Allow-Origin: https://apexsportarena.online`.

---

### Task 2 — FlareLax Frontend Environment Variables
1. **Where to go:** FlareLax Dashboard → select your **Frontend** service (`barath-turf.flarelax.space`).
2. **What to click:** **Environment Variables**.
3. **What to enter:**
   - Key: `REACT_APP_BACKEND_URL`
   - Value: `https://api-barath-turf.flarelax.space` *(exact, no trailing `/`, no `/api`)*
   - *(Do NOT put any Razorpay Secret, Twilio Token, or MongoDB URI in Frontend env vars.)*
4. **What to save:** Save → click **Clear Build Cache & Redeploy** (mandatory because Create React App / CRACO bakes `REACT_APP_BACKEND_URL` into the JS bundle at build time).
5. **How to verify:** Open `https://barath-turf.flarelax.space/book` → DevTools **Network** tab must show requests going to `https://api-barath-turf.flarelax.space/api/bookings/availability/...` with HTTP `200` (not `your-backend-service.flarelax.app`).

---

### Task 3 & 4 — Custom Domain (`apexsportarena.online`) & Cloudflare DNS
1. **Where to go:**
   - First in **FlareLax Dashboard** → Frontend service → **Settings → Domains** → **Add Domain** → enter `apexsportarena.online` (and `www.apexsportarena.online`) → copy the exact **CNAME** or **A record IP** provided by FlareLax.
   - Then in **Cloudflare Dashboard** → select `apexsportarena.online` → **DNS → Records**.
2. **What to click / enter:**
   - Edit the existing `@` (root) and `www` records that currently serve the old Emergent site, and replace them with the FlareLax CNAME/A target from above.
   - Ensure **SSL/TLS → Overview** in Cloudflare is set to **Full (strict)**.
3. **What to save:** Save DNS records (usually propagates within 1–5 minutes on Cloudflare).
4. **How to verify:** Visit `https://apexsportarena.online` → page `<title>` must read `Apex Sports Arena — 24/7 Football Turf & Cricket Nets | Chennai` (not `Emergent | Fullstack App`) and `/book` must load live slots from `https://api-barath-turf.flarelax.space`.

---

### Task 5 — MongoDB Atlas Verification
1. **Where to go:** [MongoDB Atlas](https://cloud.mongodb.com) → your project → Cluster `cluster0`.
2. **What to check:**
   - **Security → Database Access:** Confirm the database user has `readWrite` access specifically on `apex_sports_arena` (or `readWriteAnyDatabase`), using a strong unique password.
   - **Security → Network Access:** Confirm FlareLax egress IP(s) or `0.0.0.0/0` is `Active`.
   - **Deployment → Database → Backup:** Enable Continuous Backup / Cloud Snapshots (if on M10+ tier) or set up a scheduled `mongodump` backup job (if on M0 Free Tier).
   - **Deployment → Database → Browse Collections → `apex_sports_arena` → Indexes:** Confirm indexes exist on `bookings`, `slot_locks` (`booking_date_1_slot_id_1` unique), `payment_events` (`event_key_1` unique), `payments`, `customers`, `audit_logs`, `admin_users`, `admin_sessions`, `bootstrap_locks`.

---

### Task 7 & 8 — Create Initial `OWNER` Account & Lock Bootstrap
1. **Where to go:** Run once from PowerShell or `curl` after setting `OWNER_BOOTSTRAP_SECRET` on FlareLax Backend:
   ```powershell
   $headers = @{ "X-Bootstrap-Secret" = "<YOUR_OWNER_BOOTSTRAP_SECRET>"; "Content-Type" = "application/json" }
   $body = @{ name = "Barath"; email = "owner@apexsportarena.online"; password = "<STRONG_PASSWORD>"; phone = "+919361932501" } | ConvertTo-Json
   Invoke-RestMethod -Method Post -Uri "https://api-barath-turf.flarelax.space/api/auth/bootstrap-owner" -Headers $headers -Body $body
   ```
2. **What to verify:** Response returns `"bootstrapped": true` with `"role": "OWNER"`.
3. **Immediately afterward:** Go to FlareLax Backend → **Environment Variables** → delete `OWNER_BOOTSTRAP_SECRET` → Redeploy. Confirm `https://apexsportarena.online/admin/login` lets you sign in with **Sign In with Credentials**.

---

### Task 9–13 — Razorpay Setup (Test Mode First, Then Live Mode)
1. **Where to go:** [Razorpay Dashboard](https://dashboard.razorpay.com).
2. **KYC & Bank Activation (Live Mode):**
   - Click **Complete KYC / Activate Account** on the top banner → upload business/proprietor KYC documents → link the ICICI settlement bank account (associated with `bharathuvaraj85@okicici`) → enter website URL `https://apexsportarena.online` (ensure Terms, Privacy, Refund, Pricing, and Contact pages are live first!).
3. **Auto-Capture:**
   - **Account & Settings → Payment Capture Settings** → select **Automatic capture for all payments** → **Save**.
4. **API Keys:**
   - **Account & Settings → API Keys** → click **Generate Key** (do this in **Test Mode** first for testing, then switch toggle to **Live Mode** and generate Live Keys for launch) → copy `Key Id` (`RAZORPAY_KEY_ID`) and `Key Secret` (`RAZORPAY_KEY_SECRET`).
5. **Webhook:**
   - **Account & Settings → Webhooks → + Add New Webhook**:
     - **Webhook URL:** `https://api-barath-turf.flarelax.space/api/payments/razorpay/webhook`
     - **Secret:** `<strong random string matching RAZORPAY_WEBHOOK_SECRET>`
     - **Alert Email:** your owner email
     - **Active Events:** check **`payment.captured`**, **`order.paid`**, and **`payment.failed`**
     - Click **Create Webhook**.
   - *(Note: Razorpay maintains separate webhooks for Test Mode and Live Mode—configure the webhook in Test Mode for testing, and again in Live Mode before go-live!)*

---

### Task 14–16 — Twilio WhatsApp Setup (Sandbox First, Then Production)
1. **Sandbox Testing (Test Mode):**
   - Go to [Twilio Console](https://console.twilio.com) → **Messaging → Try it out → Send a WhatsApp message**.
   - From your personal test WhatsApp phone, send the `join <sandbox-phrase>` message to `+1 415 523 8886`.
   - Set `NOTIFICATION_PROVIDER=twilio_whatsapp`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM=whatsapp:+14155238886`, and leave `TWILIO_CONTENT_SID=` blank in FlareLax Backend.
2. **Production WhatsApp Business Sender & Template Approval:**
   - Go to **Messaging → Senders → WhatsApp Senders → New WhatsApp Sender** → complete Meta Business Verification & link your dedicated WhatsApp Business phone number (note: a number already active on personal/WhatsApp Business App must be disconnected from the app before registering on Twilio API).
   - Go to **Messaging → Content Template Builder → Create New**:
     - **Template Name:** `apex_booking_confirmation`
     - **Category:** `Utility`
     - **Language:** `English (en)`
     - **Body (exact 7 variables expected by `backend/services/notifications.py`):**
       ```text
       APEX SPORTS ARENA

       Booking Confirmed Successfully!

       Customer Name: {{1}}
       Booking ID: {{2}}
       Booking Date: {{3}}
       Booked Slot: {{4}}

       Total Amount: ₹{{5}}
       Advance Paid: ₹{{6}}
       Balance at Venue: ₹{{7}}

       Thank you for booking with Apex Sports Arena!
       See you on the pitch!
       ```
     - **Submit for WhatsApp Approval** → once `Approved`, copy the `HX...` **Content SID** into `TWILIO_CONTENT_SID` and update `TWILIO_WHATSAPP_FROM` to your approved `whatsapp:+91...` sender in FlareLax Backend.

---

## 6. Remaining Launch Blockers (Prioritized)

### CRITICAL (Prevents Production Launch)
1. **Frontend baked with placeholder URL:** `barath-turf.flarelax.space` calls `https://your-backend-service.flarelax.app`.
2. **Backend CORS blocks live frontends:** `api-barath-turf.flarelax.space` rejects `barath-turf.flarelax.space` and `apexsportarena.online` (`400`).
3. **Custom domain serves stale app:** `apexsportarena.online` points to old Emergent deployment instead of FlareLax.
4. **Razorpay Live Account, Keys & Webhook unconfigured/untested:** Live KYC, Auto-Capture, Live Keys, and Live Webhook required before collecting real payments.
5. **Initial production `OWNER` account not yet created:** Required to access `/admin/dashboard`, `/admin/staff`, `/admin/payments`.
6. **Production WhatsApp Sender & Template (`TWILIO_CONTENT_SID`):** Required to message arbitrary customers automatically without sandbox opt-in.

### HIGH (Important for Secure Operation)
7. **`GET /api/contact` & `PATCH /api/contact/{id}/status` unauthenticated:** Publicly readable contact submissions (`backend/routes/contact.py`) — fix in code (LIST A).
8. **Razorpay Website Review Policy Pages missing:** `/terms`, `/privacy-policy`, `/refund-policy` not yet present on frontend — implement in code (LIST A).
9. **Remove `OWNER_BOOTSTRAP_SECRET` immediately after bootstrapping `OWNER`.**
10. **Verify MongoDB Atlas Backup Policy.**

### MEDIUM (Important, Does Not Block Initial Setup)
11. **Admin Google OAuth button (`AdminLogin.jsx`)** still routes through `auth.emergentagent.com` (staff credentials login works independently; replace or hide Emergent OAuth in LIST A).
12. **Remove `emergent-main.js` script** from `frontend/public/index.html`.

### LOW (Optional Improvements)
13. Migrate Pydantic v1 `class Config` / `.dict()` & FastAPI `@app.on_event` to Pydantic v2 `ConfigDict` / `model_dump()` and FastAPI `lifespan` to eliminate deprecation warnings.

---

## 7. End-to-End Testing Instructions

### Phase A: Razorpay Test Mode + Twilio Sandbox
1. Complete Tasks **1, 2, 3, 4, 6, 7, 8**, set **Test Mode** Razorpay keys (`rzp_test_...`) + Test Webhook in Razorpay, and set **Sandbox** Twilio credentials (`TWILIO_CONTENT_SID=` blank).
2. Send the Twilio Sandbox `join` message from your test phone.
3. Open `https://apexsportarena.online/book`, select a future slot, enter your name & sandbox-joined phone number, and pay using Razorpay Test UPI (`success@razorpay`).
4. **Verify:**
   - Redirects to `/booking-confirmation/<booking_id>` showing `PAYMENT SUCCESSFUL` / `BOOKING CONFIRMED` with `pay_...` reference.
   - Razorpay Test Dashboard → Webhooks shows `200 OK` on `payment.captured`.
   - Customer WhatsApp receives **exactly one** formatted confirmation message.
   - Admin Portal (`/admin/bookings` & `/admin/payments`) shows the booking, `CONFIRMED` + `PAID`, and immutable payment ledger entry.
5. **Test Venue Balance Collection:** In `/admin/bookings`, click **Collect Balance** (`CASH` or `UPI`), verify remaining balance drops to `₹0` and `settlement_status` becomes `SETTLED`.
6. **Test Failed & Dismissed Checkout:** Cancel/fail a second booking and verify the slot immediately returns to `AVAILABLE`.

### Phase B: Production Live Cutover Verification
1. Switch FlareLax Backend env vars to **Live** Razorpay keys (`rzp_live_...`), **Live** Razorpay Webhook secret, and **Production** Twilio WhatsApp sender + approved `TWILIO_CONTENT_SID`.
2. Perform **one real low-value booking** (e.g. a single weekday morning ₹700 slot → ₹210 advance) from `https://apexsportarena.online/book` using real UPI/Card.
3. Verify:
   - Real payment captured in Razorpay Live Dashboard & webhook delivered (`200 OK`).
   - Booking auto-confirmed in `/booking-confirmation/<booking_id>`.
   - Customer mobile receives production WhatsApp confirmation **once**.
   - Cancel/refund that test booking afterward if desired via Razorpay Dashboard + Admin Cancel.

---

## 8. Final Go-Live Checklist
- [ ] `GET /api/contact` & `PATCH /api/contact/{id}/status` secured (LIST A) and `/terms`, `/privacy-policy`, `/refund-policy` deployed (LIST A)
- [ ] FlareLax Backend `CORS_ORIGINS` includes `https://apexsportarena.online` and `APP_ENV=production`
- [ ] FlareLax Frontend rebuilt with `REACT_APP_BACKEND_URL=https://api-barath-turf.flarelax.space`
- [ ] `https://apexsportarena.online` points to FlareLax Frontend with valid HTTPS
- [ ] MongoDB Atlas backup policy verified
- [ ] Production `OWNER` created & `OWNER_BOOTSTRAP_SECRET` removed
- [ ] `ADMIN` / `STAFF` accounts created & tested in `/admin/staff`
- [ ] Razorpay KYC approved, Auto-Capture enabled, Live Keys & Live Webhook (`payment.captured`, `order.paid`, `payment.failed`) active
- [ ] Twilio Production WhatsApp Sender & 7-variable `ContentSid` template approved and configured
- [ ] Live end-to-end ₹210 test booking + webhook + WhatsApp receipt verified successfully
