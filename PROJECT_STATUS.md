# CampusTrack — Project Status

**Project:** AI-Powered 3D Campus Lost & Found System
**Workspace:** `C:\Users\ASUS\.gemini\antigravity\scratch\campustrack`
**Last Updated:** 2026-12-07

---

## Completed Features

### Backend (FastAPI + SQLAlchemy + Alembic + SQLite/PostgreSQL)
- Relational database schema (`alembic/versions/60a176eef27c_initial_schema.py` & `app/models.py`):
  - `roles`, `users`, `item_categories`, `campus_buildings`, `campus_locations`, `pathway_nodes`, `pathway_edges`, `lost_reports`, `found_reports`, `claims`, `notifications`, `ai_match_records`, `user_contributions`, `badges`, `user_badges`.
- Authentication & RBAC (`app/routers/auth.py`, `app/security.py`):
  - Student registration, login, bcrypt password hashing, JWT tokens, profile endpoint, rate limiting, and backend `require_admin` enforcement.
- Lost & Found Reporting (`app/routers/reports.py`, `app/services/storage.py`):
  - Dual Lost/Found reporting with image upload validation (5MB limit, local + optional Cloudinary persistence, perceptual `ahash` extraction).
  - Guest report submission with human-check anti-spam challenge, honeypot, and private contact masking.
  - Pre-submit AI duplicate report detection (`/api/reports/check-duplicates`).
  - Automatic predictive match notifications when new Found items are approved.
- Interactive 3D Campus Data & Routing (`app/routers/campus.py`, `app/services/routing.py`):
  - Sample demonstration campus model (8 clearly labeled buildings, sub-locations, pathway nodes/edges) and Dijkstra shortest walking path computation.
- AI Engine (`app/routers/ai.py`, `app/services/ai_engine.py`):
  - Gemini (`gemini-4-hydrogen` via `google-genai` Interactions API) with transparent deterministic rule-based & image-metadata fallbacks when `GEMINI_API_KEY` is unset:
    - Natural-language Smart Search (`/api/ai/smart-search`)
    - Visual Image Matching (`/api/ai/visual-match`)
    - Multilingual Voice/Text Assistant (`/api/ai/assistant` — English, Hindi, Kannada)
    - Report Quality Check (`/api/ai/quality-check`)
    - Stored AI Match records (`/api/ai/matches`)
- Smart Claim Verification (`app/routers/claims.py`):
  - Private ownership proof fields masked from public endpoints; AI similarity hint; strict human review by original finder or admin.
- Community & Live Analytics (`app/routers/community.py`):
  - Good Samaritan Score, badges (`Community Contributor`, `Helpful Finder`, `Campus Hero`), privacy-preserving leaderboard, notifications, and live database analytics.
- Administration API (`app/routers/admin.py`):
  - Report moderation, status management, claim review, user management, and campus building creation.

### Frontend (`frontend/src/`)
- React + Vite + TypeScript + Tailwind CSS + Three.js / React Three Fiber / Drei.
- `App.tsx` & `main.tsx`: Clean startup-grade navigation, Home view with 4 primary actions, live database stats, 3D Campus view, Browse Reports view, AI Command Centre, Profile & Community view, and Admin view.
- `components/Campus3DMap.tsx`: Interactive 3D sample campus with buildings, roads, parking, courtyard fountain, basketball court, trees, street lamps, activity heatmap, report markers, camera presets, 2D fallback, and 3D walking route overlay.
- `components/AuthModal.tsx`: Student login, registration, prominent Guest Mode, and demo quick-fill accounts.
- `components/ReportFormModal.tsx`: Dual Lost/Found reporting, photo upload, guest anti-spam check, quality check, and pre-submit AI duplicate warning dialog.
- `components/ReportDetailModal.tsx` & `components/ReportCard.tsx`.
- `components/ClaimModal.tsx`: Private ownership proof submission with human-review requirement.
- `components/VoiceAssistantModal.tsx`: Multilingual EN/HI/KN Web Speech + text fallback assistant with spoken replies toggle.
- `components/AICommandCentre.tsx`: AI Discovery (Smart Search + Visual Matching + AI Matches), 3D Intelligence, Smart Verification, and Live Campus Analytics.
- `components/ProfileView.tsx`: Profile, Good Samaritan Score, badges, notifications, personal reports, claims review, and leaderboard.
- `components/AdminPanel.tsx`: Report moderation, claim review, user management, and campus location creation.

### Deployment Configurations
- `frontend/vercel.json`: SPA rewrite rules for clean refreshes on Vercel.
- `render.yaml`: Render Blueprint for FastAPI web service + PostgreSQL database + `alembic upgrade head`.
- `.gitignore`, `README.md`, and `DEPLOYMENT_GUIDE.md`.

---

## Pending Steps (Requires User Accounts / Credentials)

- Push repository to GitHub (`CampusTrack`).
- Connect GitHub repo to Render (Backend + PostgreSQL) and optionally configure `GEMINI_API_KEY` & `CLOUDINARY_*` keys.
- Connect `frontend/` to Vercel (suggested available project name: `campustrack-app` -> `https://campustrack-app.vercel.app`) and set `VITE_API_BASE_URL`.
- Verify live public URL from an external device/network.

---

## Known Issues & Checks

- **Vercel Project URL Check (2026-12-07):**
  - `https://campustrack.vercel.app` is **already taken** (HTTP 200).
  - `https://campus-track.vercel.app` is **already taken** (HTTP 200).
  - `https://campustrack-app.vercel.app` and `https://campustrack-platform.vercel.app` returned 404 (available at time of check).
- **PowerShell `npm` execution policy:** On Windows PowerShell, use `npm.cmd` (with `C:\Program Files\nodejs` on `PATH`) because `npm.ps1` is blocked by local script execution policy.

---

## Setup Instructions (Local Development)

### 1. Backend
```powershell
cd C:\Users\ASUS\.gemini\antigravity\scratch\campustrack\backend
copy .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend
```powershell
cd C:\Users\ASUS\.gemini\antigravity\scratch\campustrack\frontend
copy .env.example .env
npm.cmd run dev
```

---

## Environment Variables Required

### Backend (`backend/.env`)
- `DATABASE_URL` (`sqlite:///./campustrack.db` locally; PostgreSQL URL in production)
- `JWT_SECRET` (strong random secret for production)
- `CORS_ORIGINS` (comma-separated frontend URLs, e.g., `https://campustrack-app.vercel.app`)
- `GEMINI_API_KEY` (optional — enables live Gemini 4 Hydrogen search, vision, and multilingual assistant; deterministic fallbacks work without it)
- `GEMINI_MODEL` (default `gemini-4-hydrogen`)
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (optional — recommended for persistent cloud image storage on Render)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (optional — enables email notifications alongside in-app notifications)

### Frontend (`frontend/.env`)
- `VITE_API_BASE_URL` (empty locally to use Vite proxy; set to deployed Render backend URL in production)

---

## Deployment Status
- Local Backend: Tested (`5/5` pytest passing).
- Local Frontend: Built cleanly (`tsc -b && vite build`) and verified end-to-end in browser.
- Public Deployment (Vercel + Render + PostgreSQL): Ready for user GitHub/Render/Vercel connection (see `DEPLOYMENT_GUIDE.md`).
