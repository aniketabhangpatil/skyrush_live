# SKYRUSH — virtual flight game

This is the standalone copied SKYRUSH project. The original live deployment is not modified by this package.

## Requirements
- Node.js 20+
- MySQL 8+
- npm

## 1. Set up the database
1. Open MySQL Workbench and run the complete `database/schema.sql` script.
2. Confirm that the `skyrush_local_db` database and its tables were created.

## 2. Configure the backend
In PowerShell:
```powershell
cd backend
Copy-Item .env.example .env
notepad .env
```
Set your local MySQL username/password and replace `JWT_SECRET` with a long random secret. For a normal local MySQL server, leave `DB_SSL=false`. Keep `.env` private; it is intentionally not included in this ZIP.

## 3. Start the backend
Open a PowerShell terminal in `backend`:
```powershell
npm install
npm run dev
```
The API runs on `http://localhost:5000`.

## 4. Start the frontend
Open a second PowerShell terminal in `frontend`:
```powershell
npm install
npm run dev
```
Open the Vite URL, normally `http://localhost:5173`. The included Vite proxy forwards `/api` requests to the backend on port 5000.

## What's changed in this visual refresh
- Aviator-inspired dark burgundy/black flight stage styling.
- Side-profile aircraft illustration with `HEROINE` fuselage lettering.
- Aircraft position follows the displayed multiplier while remaining within the flight-stage bounds on desktop and mobile.
- Continuous footer ticker:
  `Built AND Developed By | AKcess.Logic | <CODE FOR FREEDOM-BUILD FEARLESSLY> FOUNDER AND VISIONARY ANIKET ABHANG PATIL`

## Game logic
The existing backend endpoints, database schema, account flow, virtual-coin betting, cashout, crash checks, and multiplier calculation are retained. The aircraft and footer changes are frontend presentation changes only.

## Notes
- This project uses virtual coins only; it has no real-money deposits or withdrawals.
- The leaderboard is simulated.
- The uploaded local `.env` and `.git` history are excluded from the delivered ZIP for credential and repository safety.
