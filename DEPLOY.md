# LUCKORA — Permanent Cloud Deployment Guide

Because LUCKORA combines a persistent SQLite ledger (`node:sqlite`), Server-Sent Events (`/api/stream/counter`), WebSockets (`/ws`), and the compiled React frontend (`web/dist`), the cleanest 24/7 permanent deployment is a Docker/Node container service with a persistent disk volume.

## Pre-configured Deployment Files
- [Dockerfile](Dockerfile) — Builds `web/` and runs `backend/src/server.js` on Node 26 (`LUCKORA_DB_PATH=/app/data/luckora.db`).
- [railway.json](railway.json) — Ready for Railway Dockerfile deployment with `/api/health` check.
- [render.yaml](render.yaml) — Ready for Render Blueprint deployment.

## Option A: Deploy with Railway (Recommended)
1. Install & connect the **Railway** plugin in Antigravity (or push this repository to GitHub and connect it at https://railway.app).
2. Add a **Volume** mounted at `/app/data` so your SQLite database persists across redeploys.
3. Set environment variables:
   - `LUCKORA_JWT_SECRET` = strong random secret
   - `LUCKORA_DB_PATH` = `/app/data/luckora.db`
4. Railway generates a permanent HTTPS URL (e.g. `https://luckora-platform.up.railway.app`) that supports WebSockets, SSE, the Customer Website (`/`), and the Admin Dashboard (`/admin`).

## Option B: Deploy with Render
1. Push this repository to GitHub.
2. In Render, choose **New -> Blueprint** and select this repository (`render.yaml` is auto-detected).
3. Attach a persistent disk at `/app/data` (or use ephemeral demo storage for legal review).

## Connecting the Android App to Your Permanent URL
In `android/app/build.gradle.kts`, update `API_BASE_URL` from `"http://10.0.2.2:4000"` to your permanent HTTPS domain (e.g. `"https://your-app.up.railway.app"`).
