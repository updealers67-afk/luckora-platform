# LUCKORA — Permanent Cloud Deployment Guide

LUCKORA combines a persistent SQLite ledger (`node:sqlite`), Server-Sent Events (`/api/stream/counter`), WebSockets (`/ws`), and the compiled React frontend (`web/dist`).

## Pre-configured Deployment Files
- [Dockerfile](Dockerfile) — Builds `web/` and runs `backend/src/server.js` on Node 26 (`LUCKORA_DB_PATH=/app/data/luckora.db`).
- [railway.json](railway.json) — Ready for Railway Dockerfile deployment with `/api/health` check.
- [render.yaml](render.yaml) — Ready for Render Blueprint deployment.
- [.env.example](.env.example) — Required production environment variables (`LUCKORA_JWT_SECRET`, `ALLOWED_ORIGINS`, `LUCKORA_DB_PATH`, optional `VITE_API_BASE_URL`).

## Option A: Unified Full-Stack Container (Railway — Recommended)
1. Install & connect the **Railway** plugin (or connect GitHub to Railway).
2. Add a persistent **Volume** mounted at `/app/data`.
3. Configure environment variables:
   - `NODE_ENV=production`
   - `LUCKORA_JWT_SECRET=<generate 32+ char CSPRNG hex string>`
   - `LUCKORA_DB_PATH=/app/data/luckora.db`
   - `LUCKORA_PUBLIC_URL=https://<your-railway-domain>`
   - `ALLOWED_ORIGINS=https://<your-railway-domain>`
   - `RESEND_API_KEY=<Resend API key>`
   - `LUCKORA_EMAIL_FROM=LUCKORA <accounts@your-verified-domain>`
   - `LUCKORA_INITIAL_ADMIN_EMAIL=<your-admin-email>`
   - `LUCKORA_INITIAL_ADMIN_PASSWORD=<random secret, at least 16 characters>`
4. Verify your sender domain in Resend before enabling account registration. Resend sends one-hour email-verification links and 30-minute password-reset links.
5. On first production boot, the configured initial admin is created and seeded demo accounts are disabled. Remove the two `LUCKORA_INITIAL_ADMIN_*` secrets after confirming the new admin can sign in.
6. Production does not seed sample draws, tickets, results, or wallet activity. Existing prototype fixtures are hidden from production APIs. Customer registration, profile settings, support requests, and the admin support inbox remain available.
7. Draws, ticket reservations, ticket issuance, KYC preview, bank-detail collection, payments, and prize claims remain unavailable in production until the required Sri Lankan licence, operating approvals, and approved provider integrations are in place.
8. Railway provisions HTTPS automatically and exposes `/`, `/admin`, `/api/*`, `/api/stream/counter`, and `/ws`.

## Browser Authentication Deployment Note
The browser app uses an HttpOnly session cookie. Keep the browser frontend and API on the same origin (the unified container above). The Android app can continue using bearer tokens against the API.

## Database Backups & Recovery
- Admins with `MANAGE_SECURITY` can trigger an online snapshot (`VACUUM INTO`) via **Admin Dashboard -> Security Settings -> Create Backup Snapshot** (`POST /api/admin/backup`).
- Store backups on a persistent cloud volume (`/app/data` and `/app/backend/backups`) or replicate to object storage.

## Connecting the Android App to Production
In `android/app/build.gradle.kts`, update `API_BASE_URL` from `"http://10.0.2.2:4000"` to `"https://<your-production-domain>"`.
