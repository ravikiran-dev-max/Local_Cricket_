# LOCAL CRICKET — Full-Stack MERN Cricket Management Platform (CricHeroes-Style)

A complete full-stack **MERN (MongoDB, Express.js, React + Vite, Node.js)** + **Socket.IO** cricket platform with CricHeroes-style mobile & laptop live scoring, automatic single/over-end strike rotation, 8-player minimum team enforcement, individual player matches, mobile-OTP verified squad invitations, customized OTP providers (Twilio Verify, Twilio SMS, Fast2SMS, Firebase Phone Auth & Sandbox mode), stats-by-image verification, complaint tickets, customizable virtual coin auctions, animated startup emblem, and a full governance operations console.

## Tech Stack
- **Backend:** Node.js 20+, Express.js, Mongoose, Socket.IO, JWT (`jsonwebtoken`), `bcryptjs`, `helmet`, `express-rate-limit`, `express-validator`, `multer`, `twilio`
- **Frontend:** React 18 (JavaScript + JSX), Vite, React Router v6, Axios, Socket.IO Client, Lucide Icons, Responsive Mobile Bottom Nav & Desktop Sidebar CSS (`theme.css`)

## Local Development Setup

1. Copy environment templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
2. Generate a `bcryptjs` password hash for `ADMIN_PASSWORD_HASH`:
   ```bash
   npm run hash-password --prefix backend -- "YourStrongAdminPassword"
   ```
   Set `ADMIN_PHONE=7893124358` and `ADMIN_PASSWORD_HASH=<generated_hash>` in `backend/.env`.
3. Configure an SMS OTP provider in `backend/.env`:
   - **Twilio Verify** (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`), OR
   - **Twilio Programmable SMS** (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`), OR
   - **Fast2SMS (India)** (`FAST2SMS_API_KEY`, `FAST2SMS_ROUTE=q` or `otp`), OR
   - Leave SMS keys empty with `ALLOW_DEV_OTP=true` for instant in-app verification codes during testing.
4. Set `MONGO_URI` and a strong random `JWT_SECRET`. See [DEPLOYMENT.md](./DEPLOYMENT.md) for the complete Render + Vercel + Security production checklist.

## Commands

```bash
# Install all dependencies (backend + frontend)
npm run install:all

# Start backend API + Socket.IO server (http://localhost:5000)
npm run dev:backend

# Start frontend Vite dev server (http://localhost:5173)
npm run dev:frontend

# Run automated backend integration tests
npm run test:backend

# Run automated frontend workflow tests
npm run test:frontend

# Production build (installs & builds frontend/dist)
npm run build

# Start production server (serves API, Socket.IO & frontend/dist when SERVE_FRONTEND=true)
npm start
```

## Deployment Guide

### Option A: Single-Service Cloud Deployment (Render / Railway / VPS)
`render.yaml` is included at the repository root.
- **Build Command:** `npm run build`
- **Start Command:** `npm start`
- **Health Check:** `/api/health`
- **Required Env Vars:**
  - `NODE_ENV=production`
  - `SERVE_FRONTEND=true`
  - `COOKIE_SECURE=true` (when served over HTTPS)
  - `MONGO_URI=<MongoDB Atlas URI>`
  - `JWT_SECRET=<64+ char secret>`
  - `CLIENT_URL=<https://your-app-domain.com>`
  - `ADMIN_PHONE=7893124358`
  - `ADMIN_PASSWORD_HASH=<bcryptjs hash>`
  - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`

### Option B: Docker Container Deployment
```bash
docker build -t local-cricket .
docker run -p 5000:5000 --env-file backend/.env local-cricket
```

### Option C: Split Frontend (Vercel) + Backend (Render) — Recommended Production Setup
1. **Deploy Backend on Render:**
   - Connect repo using `render.yaml` (`Build Command: npm install --prefix backend`, `Start Command: npm start --prefix backend`).
   - Required Render Environment Variables:
     - `NODE_ENV=production`
     - `SERVE_FRONTEND=false`
     - `COOKIE_SECURE=true`
     - `COOKIE_SAME_SITE=none`
     - `ALLOW_VERCEL_ORIGINS=true`
     - `ALLOW_DEV_OTP=true` (or set to `false` once Twilio SMS is funded)
     - `CLIENT_URL=https://your-frontend.vercel.app`
     - `MONGO_URI=<MongoDB Atlas URI>`
     - `JWT_SECRET=<64+ char secret>`
     - `ADMIN_PHONE=7893124358`
     - `ADMIN_DEFAULT_COUNTRY_CODE=+91`
     - `ADMIN_PASSWORD_HASH=<bcryptjs hash>`
     - Optional Live SMS: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` (or `TWILIO_FROM_NUMBER`), or `FAST2SMS_API_KEY` + `FAST2SMS_ROUTE=q` (`ALLOW_OTP_FALLBACK_ON_ERROR=false` optional)
2. **Deploy Frontend on Vercel:**
   - Set **Root Directory** in Vercel to `frontend` (`frontend/vercel.json` handles SPA routing automatically).
   - Set Vercel Environment Variables:
     - `VITE_API_URL=https://your-render-backend.onrender.com/api`
     - `VITE_SOCKET_URL=https://your-render-backend.onrender.com`

See [DEPLOYMENT.md](./DEPLOYMENT.md) for detailed production setup, OTP carrier troubleshooting, security architecture, and post-deploy verification steps.
