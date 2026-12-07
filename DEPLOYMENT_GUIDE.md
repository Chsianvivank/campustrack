# CampusTrack Public Deployment Guide (Step-by-Step for Beginners)

This guide deploys **CampusTrack** publicly with HTTPS so anyone on any device or network can use it without running `localhost`.

## Vercel Public URL Availability Check (Checked 2026-12-07)
- `https://campustrack.vercel.app` — **Unavailable** (already claimed on Vercel, HTTP 200)
- `https://campus-track.vercel.app` — **Unavailable** (already claimed on Vercel, HTTP 200)
- `https://campustrack-app.vercel.app` — **Available** (HTTP 404 unclaimed)
- `https://campustrack-platform.vercel.app` — **Available** (HTTP 404 unclaimed)

Recommended Vercel project name: **`campustrack-app`** (which produces `https://campustrack-app.vercel.app`).

---

## Step 1: Create a GitHub Repository Named `CampusTrack`
1. Sign in to [https://github.com](https://github.com) (create a free account if needed).
2. Click **+** → **New repository**.
3. Name it `CampusTrack`, set visibility to **Public** (or Private), and click **Create repository**.
4. Open PowerShell in `C:\Users\ASUS\.gemini\antigravity\scratch\campustrack` and push your code:
   ```powershell
   $env:Path += ";C:\Users\ASUS\AppData\Local\GitHubDesktop\app-3.5.8\resources\app\git\cmd"
   git init
   git add .
   git commit -m "Initial CampusTrack full-stack release"
   git branch -M main
   git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/CampusTrack.git
   git push -u origin main
   ```

---

## Step 2: Deploy Backend + Hosted PostgreSQL on Render
1. Sign in to [https://render.com](https://render.com) using your GitHub account.
2. Click **New +** → **Blueprint** (or **Web Service** + **PostgreSQL**).
3. Select your `CampusTrack` repository — Render will automatically read `render.yaml`, which configures:
   - Hosted PostgreSQL database (`campustrack-db`)
   - FastAPI web service (`campustrack-api`) in `backend/`
   - Automatic `alembic upgrade head` migrations
   - Health check at `/api/health`
4. Add optional API keys in Render → **Environment**:
   - `GEMINI_API_KEY`: Your Google AI Studio key (optional; rule-based fallback works if empty)
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`: Free Cloudinary account credentials so uploaded photos persist across Render restarts
   - `CORS_ORIGINS`: `https://campustrack-app.vercel.app` (or your chosen Vercel URL)
5. Deploy and copy your live backend URL (for example: `https://campustrack-api.onrender.com`).
6. Verify it works by opening `https://<your-render-url>/api/health`.

---

## Step 3: Deploy Frontend on Vercel
1. Sign in to [https://vercel.com](https://vercel.com) using your GitHub account.
2. Click **Add New...** → **Project** and import your `CampusTrack` repository.
3. Configure Project Settings:
   - **Project Name:** `campustrack-app`
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Under **Environment Variables**, add:
   - `VITE_API_BASE_URL` = `https://<your-render-url>` (no trailing slash)
5. Click **Deploy**.
   - `frontend/vercel.json` is already included so refreshing any route serves `index.html` cleanly without 404 errors.

---

## Step 4: Connect CORS & Test Public Website
1. Once Vercel gives you your live URL (e.g., `https://campustrack-app.vercel.app`), confirm `CORS_ORIGINS` in Render includes that exact `https://...` URL (without a trailing slash).
2. Open your public URL on a phone (mobile data) or another laptop and test:
   - Continuing as Guest & exploring the 3D campus
   - Submitting a Lost/Found report and checking duplicate detection
   - Running AI Smart Search and the Multilingual Assistant
   - Signing in as Demo Student / Demo Admin
