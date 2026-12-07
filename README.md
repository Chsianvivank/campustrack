# CampusTrack — AI-Powered 3D Campus Lost & Found Platform

CampusTrack is a full-stack web application designed to help students, faculty, parents, and campus visitors report lost items, register found belongings, discover AI-assisted matches, verify ownership claims, and explore reported campus locations on an interactive 3D campus map.

> **Important Transparency Note:** CampusTrack displays **reported item locations** on a clearly labeled **Sample Demonstration Campus Model**. It does not claim live physical GPS tracking of lost items.

---

## Core Features

1. **Interactive 3D Campus Intelligence Map (Three.js + React Three Fiber + Drei)**
   - Realistic 3D campus environment with entrance gate, roads, parking area, lawns, central courtyard fountain, basketball court, academic blocks, library, canteen, auditorium, sports complex, street lamps, and trees.
   - Real-time report markers (`Lost` / `Found` / `Potential Match`), activity heatmap toggle, category/type/date filters, camera presets, and automatic **2D fallback view** if WebGL is unavailable.
   - **Smart Route Finder**: Dijkstra shortest walking route over the campus pathway graph with approximate distance and walking time.
2. **Lost & Found Management + AI Duplicate Detection**
   - Separate Lost and Found reporting workflows with image upload (5 MB max, PNG/JPG/WEBP), building & floor/zone selection, and status lifecycle (`Lost`, `Found`, `Potential Match`, `Under Verification`, `Returned`, `Closed`).
   - Pre-submit duplicate check (`POST /api/reports/check-duplicates`) warns users before creating duplicate reports without auto-deleting anything.
3. **Authentication & Guest Mode**
   - Student registration/login, bcrypt password hashing, JWT auth, and backend-enforced Administrator RBAC.
   - Prominent **Continue as Guest** mode for parents, visitors, and delivery personnel with anti-spam verification and private contact masking.
4. **CampusTrack AI Command Centre**
   - **AI Discovery**: Natural-language Smart Search, Visual Image Matching (Gemini Vision with perceptual-hash & color metadata fallback), and AI Match Pairs feed.
   - **3D Intelligence**: Interactive 3D campus with heatmap and route finder.
   - **Smart Verification**: Duplicate & report quality analyzer.
   - **Campus Analytics**: Real-time statistics computed directly from the SQL database.
5. **Multilingual Voice & Text Assistant**
   - Understands **English**, **Hindi (हिन्दी)**, and **Kannada (ಕನ್ನಡ)** via Web Speech API microphone input or text fallback.
6. **Smart Claim Verification, Notifications & Good Samaritan Score**
   - Private ownership verification proof (masked publicly, reviewed by original finder or admin).
   - Predictive match in-app notifications when new Found items match existing Lost reports.
   - Good Samaritan points, leaderboard (privacy-safe initials), and badges (`Community Contributor`, `Helpful Finder`, `Campus Hero`).

---

## Quick Local Setup

### Backend (FastAPI + SQLite)
```powershell
cd backend
copy .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
API docs: `http://127.0.0.1:8000/docs`

### Frontend (React + Vite + TypeScript)
```powershell
cd frontend
copy .env.example .env
npm.cmd install
npm.cmd run dev
```
Open: `http://localhost:5173`

### Demo Accounts (Seeded Automatically)
- **Student:** `aarav.sharma@campustrack.edu` / `Student@2026`
- **Administrator:** `admin@campustrack.edu` / `AdminTrack@2026`
- **Guest:** Click **Continue as Guest** on the sign-in screen or home page.
