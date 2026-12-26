import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import { requireAuth } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Authentic Aviator-style accelerating curve: calm takeoff, thrilling exponential rush!
// M(t) = exp(CURVE_LINEAR * t + CURVE_QUAD * t^2)
const CURVE_LINEAR = 0.08;
const CURVE_QUAD = 0.0045;
const MAX_AUTO_CASHOUT = 150;
const MIN_AUTO_CASHOUT = 1.01;
const MAX_CRASH_MULTIPLIER = 150.00;
const MAX_BET_AMOUNT = 1_000_000_000;
const RTP_FACTOR = 0.97; // Classic Aviator ~97% RTP / 3% house edge

// Global continuous round timings (shared by all users everywhere)
const WAITING_DURATION_MS = 5500;
const CRASHED_DURATION_MS = 3200;

const app = express();
app.set('trust proxy', 1);
app.use(helmet());

const configuredOrigins = String(process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (configuredOrigins.includes('*') || configuredOrigins.includes(normalized)) {
    return true;
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(normalized)) {
    return true;
  }
  if (/^https?:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/i.test(normalized)) {
    return true;
  }
  return false;
}

app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, isAllowedOrigin(origin));
    }
  })
);
app.use(express.json({ limit: '64kb' }));

// Lightweight in-memory rate limiter for auth endpoints.
const authAttempts = new Map();
function authRateLimit(req, res, next) {
  const key = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 40;
  const entry = authAttempts.get(key);
  if (!entry || now - entry.windowStart > windowMs) {
    authAttempts.set(key, { windowStart: now, count: 1 });
    return next();
  }
  entry.count += 1;
  if (entry.count > maxAttempts) {
    return res.status(429).json({ message: 'Too many authentication attempts. Please wait a few minutes.' });
  }
  return next();
}

// Authoritative Aviator math helpers
function calculateMultiplier(elapsedSeconds) {
  const t = Math.max(0, Number(elapsedSeconds) || 0);
  const raw = Math.exp(CURVE_LINEAR * t + CURVE_QUAD * t * t);
  return Math.min(MAX_CRASH_MULTIPLIER, Math.max(1, Number(raw.toFixed(2))));
}

function elapsedForMultiplier(targetMultiplier) {
  const m = Math.max(1, Math.min(MAX_CRASH_MULTIPLIER, Number(targetMultiplier) || 1));
  if (m <= 1) return 0;
  const lnM = Math.log(m);
  const disc = CURVE_LINEAR * CURVE_LINEAR + 4 * CURVE_QUAD * lnM;
  return (-CURVE_LINEAR + Math.sqrt(disc)) / (2 * CURVE_QUAD);
}

// 53-bit unbiased cryptographically secure uniform float in [0, 1)
function cryptoRandomFloat() {
  const buf = crypto.randomBytes(8);
  const int53 = buf.readUIntBE(0, 6) * 32 + (buf[6] >> 3);
  return int53 / 0x20000000000000;
}

// Authentic Aviator heavy-tail crash distribution (~97% RTP):
// ~3% instant 1.00x | ~51% under 2x | ~29% 2x-5x | ~10% 5x-10x | ~10% 10x-150x moonshots!
function generateCrashMultiplier() {
  const r = cryptoRandomFloat();
  if (r < 0.03) return 1.00;
  const raw = RTP_FACTOR / (1 - r);
  const floored = Math.floor(raw * 100) / 100;
  return Math.min(MAX_CRASH_MULTIPLIER, Math.max(1.01, floored));
}

function effectiveRoundStatus(row) {
  if (row.status === 'cashed_out' || row.cashout_multiplier !== null) {
    return 'cashed_out';
  }
  return row.status;
}

function sanitizeAutoCashout(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < MIN_AUTO_CASHOUT || parsed > MAX_AUTO_CASHOUT) {
    return NaN;
  }
  return Number(parsed.toFixed(2));
}

function safeToken(user) {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not configured on the server.');
  }
  return jwt.sign(
    { id: user.id, email: user.email, username: user.username },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// ================= GLOBAL CONTINUOUS AVIATOR ENGINE =================
// One shared aircraft loop for every connected user across the country!
// All actual player bets persist to existing MySQL `game_rounds` table (zero schema changes).

let globalHistory = []; // Recent completed flights (newest first, seeded from MySQL)
let activeOnlineUsers = new Map(); // userId -> lastSeenMs (real active users)

// Queued / Armed bets for the NEXT takeoff: userId -> { 0?: PendingBet, 1?: PendingBet }
const pendingBetsByUser = new Map();
// Ephemeral notices when a queued bet couldn't enter (e.g. balance dropped): userId -> [string]
const userNotices = new Map();

// Active round state
const globalRound = {
  roundNumber: 1000,
  phase: 'waiting', // 'waiting' | 'flying' | 'crashed'
  phaseStartedAtMs: Date.now(),
  phaseEndsAtMs: Date.now() + WAITING_DURATION_MS,
  startedAtMs: null,
  crashMultiplier: null, // NEVER sent to clients while phase === 'flying'
  crashTimeSeconds: 0,
  // Participating real bets in the current round:
  // userId -> { [slot]: { roundId, slot, bet, autoCashout, status, cashoutMultiplier, payout } }
  participants: new Map(),
  // roundId -> { userId, slot, autoCashout, autoTimer }
  activeRounds: new Map(),
  phaseTimer: null,
  autoTimers: [],
  settledCrash: false,
  locking: false,
  inflight: []
};

function clearGlobalTimers() {
  if (globalRound.phaseTimer) {
    clearTimeout(globalRound.phaseTimer);
    globalRound.phaseTimer = null;
  }
  for (const timer of globalRound.autoTimers) {
    clearTimeout(timer);
  }
  globalRound.autoTimers = [];
}

function getPendingForUser(userId) {
  const entry = pendingBetsByUser.get(userId);
  return {
    0: entry?.[0] ? { ...entry[0] } : null,
    1: entry?.[1] ? { ...entry[1] } : null
  };
}

function pushUserNotice(userId, message) {
  const existing = userNotices.get(userId) || [];
  existing.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, message });
  userNotices.set(userId, existing.slice(-3));
}

function consumeUserNotices(userId) {
  const list = userNotices.get(userId);
  if (!list || !list.length) return [];
  userNotices.delete(userId);
  return list;
}

function touchActiveUser(userId) {
  if (!userId) return;
  activeOnlineUsers.set(Number(userId), Date.now());
  // Prune idle users older than 45s
  const cutoff = Date.now() - 45000;
  for (const [uid, ts] of activeOnlineUsers.entries()) {
    if (ts < cutoff) activeOnlineUsers.delete(uid);
  }
}

function currentElapsedSeconds() {
  if (globalRound.phase !== 'flying' || !globalRound.startedAtMs) return 0;
  return Math.max(0, (Date.now() - globalRound.startedAtMs) / 1000);
}

function currentLiveMultiplier() {
  if (globalRound.phase === 'waiting') return 1;
  if (globalRound.phase === 'crashed') return globalRound.crashMultiplier || 1;
  const elapsed = currentElapsedSeconds();
  const mult = calculateMultiplier(elapsed);
  if (globalRound.crashMultiplier && mult >= globalRound.crashMultiplier) {
    return Math.max(1, Number((globalRound.crashMultiplier - 0.01).toFixed(2)));
  }
  return mult;
}

async function fetchUserStats(userId) {
  const [[row]] = await pool.execute(
    `SELECT
      COUNT(*) AS total_bets,
      SUM(CASE WHEN status = 'cashed_out' OR cashout_multiplier IS NOT NULL THEN 1 ELSE 0 END) AS wins,
      SUM(CASE WHEN status = 'crashed' AND cashout_multiplier IS NULL THEN 1 ELSE 0 END) AS losses,
      COALESCE(MAX(cashout_multiplier), 0) AS best_multiplier,
      COALESCE(MAX(CASE WHEN status = 'cashed_out' OR cashout_multiplier IS NOT NULL THEN payout ELSE 0 END), 0) AS biggest_win,
      COALESCE(SUM(bet_amount), 0) AS total_wagered,
      COALESCE(SUM(CASE WHEN status = 'cashed_out' OR cashout_multiplier IS NOT NULL THEN payout ELSE 0 END), 0) AS total_payout
     FROM game_rounds
     WHERE user_id = ? AND status IN ('cashed_out', 'crashed')`,
    [userId]
  );

  const totalBets = Number(row.total_bets || 0);
  const wins = Number(row.wins || 0);
  const losses = Number(row.losses || 0);
  const totalWagered = Number(row.total_wagered || 0);
  const totalPayout = Number(row.total_payout || 0);

  return {
    totalBets,
    wins,
    losses,
    winRate: totalBets > 0 ? Number(((wins / totalBets) * 100).toFixed(1)) : 0,
    bestMultiplier: Number(row.best_multiplier || 0),
    biggestWin: Number(row.biggest_win || 0),
    totalWagered,
    totalPayout,
    netProfit: totalPayout - totalWagered
  };
}

async function settleCashout(userId, roundId, { requestedAutoTarget = null } = {}) {
  // Frozen at click time, so database latency never changes the result.
  const liveMultiplier = globalRound.phase === 'flying' && globalRound.activeRounds.has(roundId)
    ? calculateMultiplier(currentElapsedSeconds()) : null;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute(
      `SELECT * FROM game_rounds
       WHERE round_id = ? AND user_id = ?
       FOR UPDATE`,
      [roundId, userId]
    );

    if (!rows.length) {
      await conn.rollback();
      return { statusCode: 404, payload: { message: 'Round not found.' } };
    }

    const round = rows[0];
    const crashMultiplier = Number(round.crash_multiplier);
    const done = async (payload) => {
      const [[user]] = await conn.execute('SELECT coins FROM users WHERE user_id = ?', [userId]);
      await conn.commit();
      return { statusCode: 200, payload: { roundId, crashMultiplier, ...payload, coins: Number(user.coins) } };
    };
    if (round.status === 'cashed_out') {
      return done({ result: 'cashed_out', alreadySettled: true, crashMultiplier: undefined, multiplier: Number(round.cashout_multiplier), payout: Number(round.payout) });
    }
    if (round.status === 'crashed') return done({ result: 'crashed', alreadySettled: true });
    const cashoutMultiplier = requestedAutoTarget ?? liveMultiplier;
    if (cashoutMultiplier === null || cashoutMultiplier >= crashMultiplier) {
      await conn.execute("UPDATE game_rounds SET status = 'crashed', ended_at = CURRENT_TIMESTAMP(3) WHERE round_id = ? AND status = 'running'", [roundId]);
      syncParticipantCache(userId, roundId, { status: 'crashed' });
      return done({ result: 'crashed' });
    }
    const betAmount = Number(round.bet_amount);
    const payout = Math.floor(betAmount * cashoutMultiplier);

    const [updated] = await conn.execute(
      `UPDATE game_rounds
       SET status = 'cashed_out',
           cashout_multiplier = ?,
           payout = ?,
           ended_at = CURRENT_TIMESTAMP(3)
       WHERE round_id = ? AND status = 'running' AND cashout_multiplier IS NULL`,
      [cashoutMultiplier, payout, roundId]
    );

    if (!updated.affectedRows) {
      await conn.rollback();
      return { statusCode: 409, payload: { message: 'Round is no longer active.' } };
    }

    await conn.execute('UPDATE users SET coins = coins + ? WHERE user_id = ?', [payout, userId]);
    const [[user]] = await conn.execute('SELECT coins FROM users WHERE user_id = ?', [userId]);
    await conn.commit();

    syncParticipantCache(userId, Number(roundId), {
      status: 'cashed_out',
      cashoutMultiplier,
      payout,
      profit: payout - betAmount
    });

    return {
      statusCode: 200,
      payload: {
        result: 'cashed_out',
        roundId: Number(round.round_id),
        bet: betAmount,
        multiplier: cashoutMultiplier,
        payout,
        profit: payout - betAmount,
        auto: requestedAutoTarget !== null,
        coins: Number(user.coins)
      }
    };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

function syncParticipantCache(userId, roundId, patch) {
  const userSlots = globalRound.participants.get(Number(userId));
  if (!userSlots) return;
  for (const slotKey of [0, 1]) {
    if (userSlots[slotKey]?.roundId === roundId) {
      userSlots[slotKey] = { ...userSlots[slotKey], ...patch };
    }
  }
}

async function lockPendingBetsIntoRound(crashMultiplier) {
  const snapshot = Array.from(pendingBetsByUser.entries());
  pendingBetsByUser.clear();

  globalRound.participants.clear();
  globalRound.activeRounds.clear();

  if (!snapshot.length) return;
  const [[{ startedTs }]] = await pool.query('SELECT CURRENT_TIMESTAMP(3) AS startedTs');
  for (const [userId, userPending] of snapshot) {
    const entries = [0, 1]
      .filter((slot) => userPending?.[slot])
      .map((slot) => ({ slot, ...userPending[slot] }));
    if (!entries.length) continue;

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [users] = await conn.execute('SELECT coins FROM users WHERE user_id = ? FOR UPDATE', [userId]);
      if (!users.length) {
        await conn.rollback();
        continue;
      }

      let remainingCoins = Number(users[0].coins);
      const accepted = [];
      let totalDeducted = 0;

      for (const item of entries) {
        if (item.bet > remainingCoins) {
          pushUserNotice(userId, `Bet ${item.slot + 1} (${item.bet.toLocaleString()} C) skipped — insufficient coins.`);
          continue;
        }
        remainingCoins -= item.bet;
        totalDeducted += item.bet;
        accepted.push(item);
      }

      if (!accepted.length) {
        await conn.rollback();
        continue;
      }

      const userSlotMap = {};
      for (const item of accepted) {
        const [created] = await conn.execute(
          "INSERT INTO game_rounds (user_id, bet_amount, crash_multiplier, status, started_at) VALUES (?, ?, ?, 'running', ?)",
          [userId, item.bet, crashMultiplier, startedTs]
        );
        const rid = Number(created.insertId);
        const record = {
          roundId: rid,
          slot: item.slot,
          bet: item.bet,
          autoCashout: item.autoCashout ?? null,
          status: 'running',
          cashoutMultiplier: null,
          payout: 0,
          profit: 0
        };
        userSlotMap[item.slot] = record;
        globalRound.activeRounds.set(rid, {
          userId: Number(userId),
          slot: item.slot,
          autoCashout: item.autoCashout ?? null
        });
      }

      await conn.execute('UPDATE users SET coins = coins - ? WHERE user_id = ?', [totalDeducted, userId]);
      await conn.commit();
      globalRound.participants.set(Number(userId), userSlotMap);
    } catch (error) {
      await conn.rollback();
      console.error(`Failed to lock queued bets for user ${userId}:`, error);
      pushUserNotice(userId, 'Could not enter this round. Please place your bet again.');
    } finally {
      conn.release();
    }
  }

}

function beginWaitingPhase() {
  clearGlobalTimers();
  globalRound.roundNumber += 1;
  globalRound.phase = 'waiting';
  globalRound.phaseStartedAtMs = Date.now();
  globalRound.phaseEndsAtMs = globalRound.phaseStartedAtMs + WAITING_DURATION_MS;
  globalRound.startedAtMs = null;
  globalRound.crashMultiplier = null;
  globalRound.crashTimeSeconds = 0;
  globalRound.settledCrash = false;
  globalRound.participants.clear();
  globalRound.activeRounds.clear();


  globalRound.phaseTimer = setTimeout(() => {
    beginFlyingPhase().catch((err) => {
      console.error('Error starting global flying phase:', err);
      beginWaitingPhase();
    });
  }, WAITING_DURATION_MS);
  globalRound.phaseTimer.unref?.();
}

async function beginFlyingPhase() {
  clearGlobalTimers();

  const crashMultiplier = generateCrashMultiplier();
  const crashTimeSeconds = elapsedForMultiplier(crashMultiplier);

  // Atomically commit ALL queued bets across ALL connected users at takeoff!
  globalRound.locking = true;
  globalRound.inflight = [];
  try {
    await lockPendingBetsIntoRound(crashMultiplier);
  } finally {
    globalRound.locking = false;
  }
  const startedAtMs = Date.now();

  globalRound.phase = 'flying';
  globalRound.phaseStartedAtMs = startedAtMs;
  globalRound.phaseEndsAtMs = null;
  globalRound.startedAtMs = startedAtMs;
  globalRound.crashMultiplier = crashMultiplier;
  globalRound.crashTimeSeconds = crashTimeSeconds;
  globalRound.settledCrash = false;

  // Schedule instant crash at 1.00x or exact crash time
  const delayToCrash = crashMultiplier <= 1.00 ? 60 : Math.max(60, Math.round(crashTimeSeconds * 1000));

  // Schedule server-authoritative auto-cashouts for every participating slot
  if (crashMultiplier > 1.00) {
    for (const [roundId, meta] of globalRound.activeRounds.entries()) {
      if (meta.autoCashout === null || meta.autoCashout === undefined) continue;
      if (meta.autoCashout >= crashMultiplier) continue;
      const delayToAuto = Math.max(30, Math.round(elapsedForMultiplier(meta.autoCashout) * 1000));
      const timer = setTimeout(() => {
        globalRound.inflight.push(
          settleCashout(meta.userId, roundId, { requestedAutoTarget: meta.autoCashout })
            .catch((err) => console.error(`Auto-cashout failed for round ${roundId}:`, err))
        );
      }, delayToAuto);
      timer.unref?.();
      globalRound.autoTimers.push(timer);
    }
  }

  globalRound.phaseTimer = setTimeout(() => {
    beginCrashedPhase().catch((err) => {
      console.error('Error settling global crash:', err);
      beginWaitingPhase();
    });
  }, delayToCrash);
  globalRound.phaseTimer.unref?.();
}

async function beginCrashedPhase() {
  if (globalRound.settledCrash) return;
  clearGlobalTimers();
  globalRound.settledCrash = true;
  globalRound.phase = 'crashed';
  globalRound.phaseStartedAtMs = Date.now();
  globalRound.phaseEndsAtMs = globalRound.phaseStartedAtMs + CRASHED_DURATION_MS;

  const crashMultiplier = globalRound.crashMultiplier || 1;
  const roundIds = Array.from(globalRound.activeRounds.keys());

  await Promise.all(globalRound.inflight);

  if (roundIds.length > 0) {
    try {
      const placeholders = roundIds.map(() => '?').join(',');
      await pool.execute(
        `UPDATE game_rounds
         SET status = 'crashed', ended_at = CURRENT_TIMESTAMP(3)
         WHERE round_id IN (${placeholders}) AND status = 'running' AND cashout_multiplier IS NULL`,
        roundIds
      );
    } catch (error) {
      console.error('Failed to batch-crash global rounds:', error);
    }

    for (const userSlots of globalRound.participants.values()) {
      for (const slotKey of [0, 1]) {
        const s = userSlots[slotKey];
        if (s && s.status === 'running') {
          s.status = 'crashed';
          s.profit = -s.bet;
        }
      }
    }
  }

  // Record in global live history ribbon (visible identically to all players!)
  globalHistory = [
    {
      roundNumber: globalRound.roundNumber,
      startedAtMs: globalRound.startedAtMs || Date.now(),
      crashMultiplier,
      slotCount: roundIds.length
    },
    ...globalHistory
  ].slice(0, 28);

  globalRound.phaseTimer = setTimeout(() => {
    beginWaitingPhase();
  }, CRASHED_DURATION_MS);
  globalRound.phaseTimer.unref?.();
}

async function bootGlobalEngine() {
  try {
    // Reconcile any interrupted running rounds from before server restart
    const [result] = await pool.execute(
      "UPDATE game_rounds SET status = 'crashed', ended_at = CURRENT_TIMESTAMP(3) WHERE status = 'running' AND cashout_multiplier IS NULL"
    );
    if (result.affectedRows > 0) {
      console.log(`Reconciled ${result.affectedRows} stale running round(s) on startup.`);
    }

    // Seed global history ribbon with real recent MySQL flights
    const [recentFlights] = await pool.query(
      `SELECT
        UNIX_TIMESTAMP(started_at) * 1000 AS started_ms,
        MAX(crash_multiplier) AS crash_multiplier,
        COUNT(*) AS slot_count
       FROM game_rounds
       WHERE status IN ('cashed_out', 'crashed')
       GROUP BY started_at
       ORDER BY started_at DESC
       LIMIT 28`
    );
    globalHistory = recentFlights.map((row, idx) => ({
      roundNumber: Math.max(1, 1000 - idx),
      startedAtMs: Math.round(Number(row.started_ms)),
      crashMultiplier: Number(row.crash_multiplier),
      slotCount: Number(row.slot_count)
    }));
  } catch (error) {
    console.error('Could not seed global history from DB:', error.message);
  }

  beginWaitingPhase();
  console.log('Global continuous Aviator flight engine started.');
}

// ================= API ROUTES =================

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    const [[dbRow]] = await pool.query('SELECT DATABASE() AS db');
    res.json({
      ok: true,
      database: 'connected',
      databaseName: dbRow?.db || null,
      mode: 'global-live',
      phase: globalRound.phase,
      roundNumber: globalRound.roundNumber,
      serverTime: Date.now()
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ ok: false, database: 'disconnected' });
  }
});

// Authentication
app.post('/api/auth/signup', authRateLimit, async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ message: 'Enter a valid email address.' });
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ message: 'Password must be between 8 and 128 characters.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [existing] = await conn.execute('SELECT user_id FROM users WHERE email = ?', [email]);
    if (existing.length) {
      await conn.rollback();
      return res.status(409).json({ message: 'Email is already registered.' });
    }
    const [slots] = await conn.query(
      'SELECT username_id, username FROM username_pool WHERE user_id IS NULL ORDER BY username_id LIMIT 1 FOR UPDATE'
    );
    if (!slots.length) {
      await conn.rollback();
      return res.status(409).json({ message: 'All 1,000 usernames are currently assigned.' });
    }
    const slot = slots[0];
    const hash = await bcrypt.hash(password, 12);
    const [created] = await conn.execute(
      'INSERT INTO users (email, username, password_hash, coins) VALUES (?, ?, ?, 500)',
      [email, slot.username, hash]
    );
    await conn.execute('UPDATE username_pool SET user_id = ? WHERE username_id = ?', [
      created.insertId,
      slot.username_id
    ]);
    await conn.commit();

    const user = { id: created.insertId, email, username: slot.username, coins: 500 };
    const token = safeToken(user);
    res.status(201).json({ token, user });
  } catch (error) {
    await conn.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Email or username already exists.' });
    }
    console.error(error);
    res.status(500).json({ message: 'Could not create account.' });
  } finally {
    conn.release();
  }
});

app.post('/api/auth/login', authRateLimit, async (req, res) => {
  const identifier = String(req.body.identifier || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!identifier || !password) {
    return res.status(400).json({ message: 'Enter your email/username and password.' });
  }

  try {
    const [rows] = await pool.execute(
      'SELECT user_id, email, username, password_hash, coins FROM users WHERE email = ? OR username = ? LIMIT 1',
      [identifier, identifier]
    );
    if (!rows.length || !(await bcrypt.compare(password, rows[0].password_hash))) {
      return res.status(401).json({ message: 'Incorrect login details.' });
    }
    const row = rows[0];
    const user = {
      id: row.user_id,
      email: row.email,
      username: row.username,
      coins: Number(row.coins)
    };
    const token = safeToken(user);
    res.json({ token, user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Login failed.' });
  }
});

app.get('/api/me', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT user_id, email, username, coins, created_at FROM users WHERE user_id = ?',
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ message: 'Account not found.' });
    const row = rows[0];
    const stats = await fetchUserStats(row.user_id);
    touchActiveUser(row.user_id);
    res.json({
      user: {
        id: row.user_id,
        email: row.email,
        username: row.username,
        coins: Number(row.coins),
        createdAt: row.created_at
      },
      stats
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Could not load account.' });
  }
});

// Real leaderboard of registered players.
app.get('/api/leaderboard', async (_req, res) => {
  try {
    const [players] = await pool.query('SELECT username, coins FROM users ORDER BY coins DESC LIMIT 40');
    res.json({ players: players.map((p, i) => ({ rank: i + 1, username: p.username, coins: Number(p.coins) })) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Could not load leaderboard.' });
  }
});

// Real recent bets feed (public usernames only — no emails, no live crash points).
app.get('/api/game/live-bets', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
        gr.round_id,
        u.username,
        gr.bet_amount,
        gr.status,
        gr.cashout_multiplier,
        gr.crash_multiplier,
        gr.payout,
        UNIX_TIMESTAMP(gr.started_at) * 1000 AS started_ms,
        UNIX_TIMESTAMP(gr.ended_at) * 1000 AS ended_ms
       FROM game_rounds gr
       JOIN users u ON u.user_id = gr.user_id
       ORDER BY gr.started_at DESC, gr.round_id DESC
       LIMIT 35`
    );

    const bets = rows.map((row) => {
      const status = effectiveRoundStatus(row);
      const bet = Number(row.bet_amount);
      const payout = Number(row.payout || 0);
      const cashoutMultiplier = row.cashout_multiplier !== null ? Number(row.cashout_multiplier) : null;
      return {
        roundId: Number(row.round_id),
        username: row.username,
        bet,
        status,
        cashoutMultiplier,
        crashMultiplier: status === 'running' ? null : Number(row.crash_multiplier),
        payout,
        profit: status === 'cashed_out' ? payout - bet : status === 'crashed' ? -bet : 0,
        startedAtMs: Math.round(Number(row.started_ms)),
        endedAtMs: row.ended_ms ? Math.round(Number(row.ended_ms)) : null
      };
    });

    res.json({ bets });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Could not load live bets.' });
  }
});

// Real history + user personal bet log + stats.
app.get('/api/game/history', requireAuth, async (req, res) => {
  try {
    const [myRows] = await pool.execute(
      `SELECT
        round_id,
        bet_amount,
        crash_multiplier,
        status,
        cashout_multiplier,
        payout,
        UNIX_TIMESTAMP(started_at) * 1000 AS started_ms,
        UNIX_TIMESTAMP(ended_at) * 1000 AS ended_ms
       FROM game_rounds
       WHERE user_id = ? AND status IN ('cashed_out', 'crashed')
       ORDER BY started_at DESC, round_id DESC
       LIMIT 40`,
      [req.user.id]
    );

    const stats = await fetchUserStats(req.user.id);
    touchActiveUser(req.user.id);

    res.json({
      recentMultipliers: globalHistory.slice(0, 24),
      myBets: myRows.map((row) => {
        const status = effectiveRoundStatus(row);
        const bet = Number(row.bet_amount);
        const payout = Number(row.payout || 0);
        return {
          roundId: Number(row.round_id),
          bet,
          status,
          cashoutMultiplier: row.cashout_multiplier !== null ? Number(row.cashout_multiplier) : null,
          crashMultiplier: Number(row.crash_multiplier),
          payout,
          profit: status === 'cashed_out' ? payout - bet : -bet,
          startedAtMs: Math.round(Number(row.started_ms)),
          endedAtMs: row.ended_ms ? Math.round(Number(row.ended_ms)) : null
        };
      }),
      stats
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Could not load game history.' });
  }
});

// Authoritative global live flight state for the authenticated player!
app.get('/api/game/state', requireAuth, async (req, res) => {
  try {
    const userId = Number(req.user.id);
    touchActiveUser(userId);

    const [[userRow]] = await pool.execute('SELECT coins FROM users WHERE user_id = ?', [userId]);
    if (!userRow) return res.status(404).json({ message: 'Account not found.' });

    const now = Date.now();
    const userSlotsMap = globalRound.participants.get(userId) || {};
    const slots = [0, 1].map((idx) => (userSlotsMap[idx] ? { ...userSlotsMap[idx] } : null));
    const pending = getPendingForUser(userId);
    const notices = consumeUserNotices(userId);

    // CRITICAL: Never expose crashMultiplier while phase === 'flying'
    const isCrashed = globalRound.phase === 'crashed';
    const isFlying = globalRound.phase === 'flying';

    res.json({
      mode: 'global',
      roundNumber: globalRound.roundNumber,
      flightKey: `G-${globalRound.roundNumber}`,
      phase: globalRound.phase,
      serverTime: now,
      phaseStartedAtMs: globalRound.phaseStartedAtMs,
      phaseEndsAtMs: globalRound.phaseEndsAtMs,
      countdownMs: globalRound.phaseEndsAtMs ? Math.max(0, globalRound.phaseEndsAtMs - now) : 0,
      waitingDurationMs: WAITING_DURATION_MS,
      startedAtMs: isFlying || isCrashed ? globalRound.startedAtMs : null,
      elapsedSeconds: isFlying ? Number(currentElapsedSeconds().toFixed(3)) : isCrashed ? Number(globalRound.crashTimeSeconds.toFixed(3)) : 0,
      multiplier: currentLiveMultiplier(),
      crashMultiplier: isCrashed ? globalRound.crashMultiplier : null,
      history: globalHistory.slice(0, 24),
      slots,
      pending,
      notices,
      coins: Number(userRow.coins),
      onlinePlayers: activeOnlineUsers.size
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Could not read live game state.' });
  }
});

// Place or queue a single independent bet slot (0 or 1) for the current countdown or NEXT round.
app.post('/api/game/bet', requireAuth, async (req, res) => {
  const userId = Number(req.user.id);
  const slot = Number(req.body.slot);
  const bet = Math.floor(Number(req.body.bet));
  const autoCashout = sanitizeAutoCashout(req.body.autoCashout);

  if (![0, 1].includes(slot)) {
    return res.status(400).json({ message: 'Invalid bet slot.' });
  }
  if (!Number.isSafeInteger(bet) || bet < 1 || bet > MAX_BET_AMOUNT) {
    return res.status(400).json({ message: 'Bet amount must be a whole number of at least 1 coin.' });
  }
  if (Number.isNaN(autoCashout)) {
    return res.status(400).json({
      message: `Auto cashout must be between ${MIN_AUTO_CASHOUT.toFixed(2)}x and ${MAX_AUTO_CASHOUT.toFixed(2)}x.`
    });
  }

  try {
    const [[userRow]] = await pool.execute('SELECT coins FROM users WHERE user_id = ?', [userId]);
    if (!userRow) return res.status(404).json({ message: 'Account not found.' });

    const existingMap = pendingBetsByUser.get(userId) || {};
    const otherSlot = slot === 0 ? 1 : 0;
    const otherPendingStake = existingMap[otherSlot]?.bet || 0;

    if (Number(userRow.coins) < bet + otherPendingStake) {
      return res.status(400).json({ message: 'Insufficient virtual coins for your queued bet(s).' });
    }

    existingMap[slot] = {
      slot,
      bet,
      autoCashout,
      status: globalRound.phase === 'waiting' && !globalRound.locking ? 'armed' : 'queued',
      queuedAtMs: Date.now()
    };
    pendingBetsByUser.set(userId, existingMap);

    res.status(201).json({
      ok: true,
      slot,
      phase: globalRound.phase,
      pending: getPendingForUser(userId),
      coins: Number(userRow.coins),
      message:
        globalRound.phase === 'waiting'
          ? `Bet ${slot + 1} placed for Round #${globalRound.roundNumber}.`
          : `Bet ${slot + 1} queued — waiting for next round.`
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Could not place bet.' });
  }
});

// Cancel a queued/pending bet slot before takeoff.
app.post('/api/game/cancel', requireAuth, async (req, res) => {
  const userId = Number(req.user.id);
  const slot = Number(req.body.slot);
  if (![0, 1].includes(slot)) {
    return res.status(400).json({ message: 'Invalid bet slot.' });
  }

  const existingMap = pendingBetsByUser.get(userId);
  if (globalRound.locking && !existingMap?.[slot]) {
    return res.status(409).json({ message: 'Too late to cancel, the round is taking off.' });
  }
  if (existingMap && existingMap[slot]) {
    delete existingMap[slot];
    if (!existingMap[0] && !existingMap[1]) {
      pendingBetsByUser.delete(userId);
    }
  }

  res.json({ ok: true, slot, pending: getPendingForUser(userId) });
});

// Independent cashout for an active bet slot.
app.post('/api/game/cashout', requireAuth, async (req, res) => {
  const roundId = Number(req.body.roundId);
  if (!Number.isSafeInteger(roundId) || roundId < 1) {
    return res.status(400).json({ message: 'Invalid round identifier.' });
  }
  try {
    const result = await settleCashout(Number(req.user.id), roundId);
    res.status(result.statusCode).json(result.payload);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Cashout failed.' });
  }
});

app.use((err, _req, res, _next) => {
  console.error('Unhandled API error:', err);
  res.status(500).json({ message: 'Unexpected server error.' });
});

const PORT = Number(process.env.PORT || 5000);
const server = app.listen(PORT, async () => {
  console.log(`SKYRUSH Backend running at http://localhost:${PORT}`);
  if (!process.env.JWT_SECRET) {
    console.warn('WARNING: JWT_SECRET is not set in backend/.env!');
  }
  await bootGlobalEngine();
});

function shutdown() {
  clearGlobalTimers();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

export default app;
