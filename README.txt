SKYRUSH DUAL-BET UI + BACKEND PATCH

Files in this patch:
  frontend/src/App.jsx
  frontend/src/style.css
  backend/src/server.js

Apply to your existing project:
1. Make a backup of those three existing files.
2. Extract this ZIP into your existing skyrush_update project folder and allow the three matching files to be replaced.
3. Keep main.jsx, Aircraft3D.jsx, db.js, auth.js, .env, and database/schema.sql unchanged.
4. No database schema migration is required: the existing game_rounds table already supports multiple rows per user. The new endpoint creates two rows with the same crash multiplier and shared start timestamp.
5. Ensure backend/.env still has your own DB_NAME and JWT_SECRET. Do not share the JWT secret or DB password.
6. Start backend from the backend folder: npm run dev
7. Start frontend from the frontend folder: npm run dev
8. Hard-refresh the browser with Ctrl+Shift+R.

New dual-bet behavior:
- Two stakes are submitted together to /api/game/start-dual.
- Both bet rows belong to one shared flight and share one server crash point.
- Each slot has its own cashout action and payout.
- Cashing out one slot does not stop the other slot or the aircraft.
- The server remains authoritative for cashout and crash validation.

Important:
- This is a virtual-coin demo UI. It does not add deposits, withdrawals, or real-money wagering.
- The leaderboard endpoint in this project is simulated, so the panel is labeled as simulated data.
- The original /api/game/start endpoint remains available for older clients.
