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
   - `ALLOWED_ORIGINS=https://<your-domain>`
4. Railway provisions HTTPS automatically and exposes `/`, `/admin`, `/api/*`, `/api/stream/counter`, and `/ws`.

## Option B: Separate Frontend (Netlify/Cloudflare Pages) + Backend (Railway/Render)
1. Deploy `backend/` using the Dockerfile to Railway or Render with `ALLOWED_ORIGINS=https://<your-frontend-domain>`.
2. Build `web/` with `VITE_API_BASE_URL=https://<your-backend-domain>` and deploy `web/dist` to Netlify or Cloudflare Pages.

## Database Backups & Recovery
- Admins with `MANAGE_SECURITY` can trigger an online snapshot (`VACUUM INTO`) via **Admin Dashboard -> Security Settings -> Create Backup Snapshot** (`POST /api/admin/backup`).
- Store backups on a persistent cloud volume (`/app/data` and `/app/backend/backups`) or replicate to object storage.

## Connecting the Android App to Production
In `android/app/build.gradle.kts`, update `API_BASE_URL` from `"http://10.0.2.2:4000"` to `"https://<your-production-domain>"`.
