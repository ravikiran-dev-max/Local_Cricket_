# LOCAL CRICKET — Production Deployment, OTP & Security Guide

This guide covers end-to-end production deployment on **Render** (Backend + Socket.IO), **Vercel** (React + Vite Frontend), and **MongoDB Atlas** (replica-set database required for atomic virtual-coin auction transactions), plus SMS OTP gateway setup and post-deploy verification.

---

## 1. Architecture Overview

- **Frontend (`frontend/`):** React 18 (JSX), Vite, React Router v6, Axios, Socket.IO Client, Lucide icons, responsive mobile bottom nav (`<= 960px`) + tablet grids (`<= 1024px`) + desktop collapsible sidebar.
- **Backend (`backend/`):** Node.js 20+, Express.js, Mongoose, Socket.IO, `bcryptjs`, JWT cookies + Bearer headers, Helmet security headers, double-submit CSRF tokens (`lc_csrf_token` cookie + `X-CSRF-Token` header with cross-origin fallback), rate limiting, Multer file upload filtering, and ReDoS-safe search queries.
- **Database:** MongoDB Atlas (M0+ supports replica sets for atomic Mongoose sessions/transactions during auction player settlement).

---

## 2. Database Setup (MongoDB Atlas)

1. Create a MongoDB Atlas cluster and database user with read/write permissions on your target database (e.g. `local_cricket`).
2. Under **Network Access**, allow connections from your Render egress IPs (or `0.0.0.0/0` if dynamic Render free-tier IPs are used, paired with strong database credentials).
3. Copy the SRV connection string (`mongodb+srv://<user>:<password>@<cluster>.mongodb.net/local_cricket?retryWrites=true&w=majority`).

---

## 3. Generate Super Admin Credentials

Never hardcode plaintext admin passwords in code or git:

```bash
npm run hash-password --prefix backend -- "YourStrongAdminPasswordHere"
```

Configure these backend environment variables:
- `ADMIN_PHONE=7893124358`
- `ADMIN_DEFAULT_COUNTRY_CODE=+91`
- `ADMIN_PASSWORD_HASH=<paste bcryptjs hash output>`

Notes:
- Bootstrap runs **once** on server startup if the admin account does not yet exist.
- Existing admin passwords are never overwritten on restart.
- Passwords can be rotated securely inside the Admin Settings / Profile page (`POST /api/admin/change-password`), which increments `tokenVersion` and invalidates old sessions.

---

## 4. SMS OTP Configuration (Solving OTP Delivery)

LOCAL CRICKET supports multiple SMS OTP backends checked in this priority order by `backend/services/otpService.js`:

1. **Twilio Verify** (recommended global OTP service)
   - `TWILIO_ACCOUNT_SID`
   - `TWILIO_AUTH_TOKEN`
   - `TWILIO_VERIFY_SERVICE_SID`
2. **Twilio Programmable SMS** (uses server-side HMAC-hashed 6-digit OTPs in `AccountVerification`)
   - `TWILIO_ACCOUNT_SID`
   - `TWILIO_AUTH_TOKEN`
   - `TWILIO_FROM_NUMBER`
3. **Fast2SMS (India)** (recommended for `+91` numbers where Twilio Trial restricts unverified Indian recipients)
   - `FAST2SMS_API_KEY`
   - `FAST2SMS_ROUTE=q` (Quick SMS) or `otp` (DLT-approved OTP route)
4. **Firebase Phone Auth (optional Web token lookup)**
   - `FIREBASE_WEB_API_KEY`
5. **Instant Verification Sandbox Mode (`ALLOW_DEV_OTP=true`)**
   - Active automatically when no external SMS gateway key is configured (e.g. local dev or staging), displaying an instant on-screen verification code so users are never blocked by missing carrier keys.
   - Set `ALLOW_DEV_OTP=false` once a funded SMS gateway is live and tested.
   - Set `ALLOW_OTP_FALLBACK_ON_ERROR=true` only if you want failed carrier dispatches (for example Twilio Trial `21608` unverified number errors) to gracefully fall back to in-app sandbox OTPs rather than failing user onboarding.

### Common OTP Pitfalls & How LOCAL CRICKET Solves Them
- **Twilio Trial `21608` (Unverified number) or `21211`:** Select the right country code (`+91`, `+1`, `+44`, etc.) using the UI country selector, verify test numbers in Twilio Console, switch to Fast2SMS for India, or upgrade Twilio.
- **`429 Wait Xs` on Player Verification:** `GET /api/verifications/me` returns `otpState.otpPending` and `cooldownRemainingSeconds`, so the OTP input opens immediately without forcing an unnecessary resend click.
- **Cross-origin CSRF on Vercel -> Render:** Backend returns `csrfToken` in `GET /api/auth/csrf-token` JSON and frontend stores it for `X-CSRF-Token` even when third-party cookies are blocked across domains; `env.cookieSameSite` (`none` in cross-origin prod) aligns cookies and headers.

---

## 5. Deploy Backend on Render

Use the root [`render.yaml`](./render.yaml) blueprint or configure manually:
- **Root Directory:** `.` (repository root)
- **Build Command:** `npm install --prefix backend`
- **Start Command:** `npm start --prefix backend`
- **Health Check Path:** `/api/health`

Set these environment variables on Render:
| Variable | Value / Guidance |
|---|---|
| `NODE_ENV` | `production` |
| `SERVE_FRONTEND` | `false` |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAME_SITE` | `none` |
| `ALLOW_VERCEL_ORIGINS` | `true` |
| `ALLOW_DEV_OTP` | `true` initially (`false` once live SMS is funded) |
| `ALLOW_OTP_FALLBACK_ON_ERROR` | `false` (`true` for graceful fallback during gateway testing) |
| `CLIENT_URL` | `https://your-vercel-domain.vercel.app` |
| `MONGO_URI` | MongoDB Atlas SRV URI |
| `JWT_SECRET` | Random 64+ character secret |
| `ADMIN_PHONE` | `7893124358` |
| `ADMIN_DEFAULT_COUNTRY_CODE` | `+91` |
| `ADMIN_PASSWORD_HASH` | `bcryptjs` hash from `npm run hash-password --prefix backend` |
| SMS Provider Vars | Twilio (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` / `TWILIO_FROM_NUMBER`) or Fast2SMS (`FAST2SMS_API_KEY`, `FAST2SMS_ROUTE`) |

---

## 6. Deploy Frontend on Vercel

1. Import the repository in Vercel and set **Root Directory** to `frontend`.
2. [`frontend/vercel.json`](./frontend/vercel.json) configures Vite build (`npm run build` -> `dist`) and SPA fallback rewrites (`/(.*) -> /index.html`).
3. Add Vercel Environment Variables:
   - `VITE_API_URL=https://your-render-backend.onrender.com/api`
   - `VITE_SOCKET_URL=https://your-render-backend.onrender.com`
4. Redeploy so `VITE_*` variables bake into the static bundle, and update `CLIENT_URL` on Render if you add a custom domain.

---

## 7. Security Checklist

- Passwords and OTP hashes use `bcryptjs` and HMAC-SHA256 (`crypto.timingSafeEqual`) — plaintext OTPs and secrets are never persisted or logged.
- `tokenVersion` invalidates all prior JWTs when passwords change or accounts are suspended/blocked.
- All text search parameters run through `buildSearchRegex` (`backend/utils/sanitize.js`) to prevent ReDoS injection.
- Auth, OTP, and Admin login endpoints are guarded by dedicated `express-rate-limit` middleware.
- Uploads enforce MIME whitelist (`image/png`, `image/jpeg`, `image/webp`) and `MAX_UPLOAD_SIZE_MB` limits.
- `.gitignore` excludes `.env`, `node_modules/`, `dist/`, and uploaded user files in `backend/uploads/*`.

---

## 8. Post-Deploy Verification

1. **Health & OTP Capabilities:** Open `https://your-render-backend.onrender.com/api/health` and `/api/auth/otp-status` to confirm `status: "ok"`, MongoDB connected, and expected `activeProviderName`.
2. **Startup Logo & Responsive UI:** Open the Vercel app URL on a narrow mobile viewport (`375px`) and a laptop viewport (`1280px+`) to verify the startup `LOCAL CRICKET` splash animation, bottom mobile navigation bar, stacked toolbars, zero horizontal scrolling, and clickable desktop sidebar.
3. **Registration & OTP Flow:** Register a test account using the country selector (`+91`), verify Step 2 OTP box opens cleanly, verify OTP succeeds, and confirm mobile verification status unlocks match invitations and team operations.
