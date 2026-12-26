import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  LogOut,
  Coins,
  UserRound,
  Plane,
  Wifi
} from 'lucide-react';
import { apiCall, calculateMultiplier, formatCoins } from './api';
import AuthScreen from './components/AuthScreen';
import FlightStage from './components/FlightStage';
import BetPanel from './components/BetPanel';
import RoomSidebar from './components/RoomSidebar';
import RoundHistoryBar from './components/RoundHistoryBar';

const DEFAULT_BETS = [50, 50];
const DEFAULT_AUTOS = ['2.00', '3.00'];

function playEffect(name, muted) {
  if (muted) return;
  const audio = new Audio(`/sounds/${name}.mp3`);
  audio.volume = name === 'crash' ? 0.65 : 0.72;
  audio.play().catch(() => {});
}

// Simulated room activity: display only, never stored and never touches coins.
// Numbers 501-1000 keep bot names clear of the first 500 real accounts.
const pilot = (n) => `silkroad${String(n).padStart(4, '0')}`;
const randomInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));

const makeDemoBoard = () =>
  Array.from({ length: 20 }, (_, i) => ({ username: pilot(601 + i), coins: randomInt(2, 100) * 1000 }))
    .sort((a, b) => b.coins - a.coins)
    .map((player, i) => ({ ...player, rank: i + 1 }));

const makeDemoPlayers = () =>
  Array.from({ length: 25 }, (_, i) => ({
    roundId: -(i + 1),
    username: pilot(randomInt(501, 1000)),
    bet: randomInt(1, 50) * 10,
    target: Number((1.2 + Math.random() ** 2 * 6).toFixed(2)),
    startedAtMs: Date.now()
  }));

export default function App() {
  const [auth, setAuth] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sky-auth')); } catch { return null; }
  });
  const [game, setGame] = useState(null);
  const [feeds, setFeeds] = useState({ history: [], myBets: [], liveBets: [], stats: null });
  const [bets, setBets] = useState(DEFAULT_BETS);
  const [autoEnabled, setAutoEnabled] = useState([false, false]);
  const [autoTargets, setAutoTargets] = useState(DEFAULT_AUTOS);
  const [busy, setBusy] = useState([false, false]);
  const [elapsed, setElapsed] = useState(0);
  const [muted, setMuted] = useState(() => localStorage.getItem('sky-muted') === '1');
  const [error, setError] = useState('');
  const [toasts, setToasts] = useState([]);
  const [burst, setBurst] = useState(0);
  const [serverOnline, setServerOnline] = useState(true);
  const [demoBoard, setDemoBoard] = useState(makeDemoBoard);
  const [demoOnline, setDemoOnline] = useState(240);
  const offsetRef = useRef(0);
  const announced = useRef(new Set());
  const audioRef = useRef(null);
  const token = auth?.token;
  const user = auth?.user;
  const phase = game?.phase || 'waiting';
  const coins = game?.coins ?? user?.coins ?? 0;

  const logout = useCallback(() => {
    localStorage.removeItem('sky-auth');
    setAuth(null);
    setGame(null);
    setError('');
  }, []);

  const call = useCallback(async (path, options) => {
    try {
      return await apiCall(path, { token, ...options });
    } catch (err) {
      if (err.status === 401) logout();
      throw err;
    }
  }, [token, logout]);

  // One non-overlapping poll loop in every phase: the server owns the round.
  useEffect(() => {
    if (!token) return;
    let timer;
    let stopped = false;
    const poll = async () => {
      let next = 1500;
      try {
        const state = await call('/game/state');
        if (stopped) return;
        offsetRef.current = state.serverTime - Date.now();
        setGame(state);
        setServerOnline(true);
        if (state.notices?.length) setError(state.notices.at(-1).message);
        next = state.phase === 'flying' ? 200 : 400;
      } catch {
        setServerOnline(false);
      }
      if (!stopped) timer = setTimeout(poll, next);
    };
    poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [token, call]);

  // Feeds change only at takeoff and crash.
  useEffect(() => {
    if (!token) return;
    Promise.all([call('/game/live-bets'), call('/game/history')])
      .then(([live, hist]) => setFeeds({
        liveBets: live.bets, history: hist.recentMultipliers,
        myBets: hist.myBets, stats: hist.stats
      }))
      .catch(() => {});
  }, [token, call, phase, game?.roundNumber]);

  useEffect(() => {
    const id = setInterval(() => {
      setDemoBoard(makeDemoBoard());
      setDemoOnline((n) => Math.min(390, Math.max(125, n + randomInt(-8, 8))));
    }, 3500);
    return () => clearInterval(id);
  }, []);

  const demoPlayers = useMemo(makeDemoPlayers, [game?.roundNumber]);

  useEffect(() => {
    if (phase !== 'flying') return;
    let frame;
    const loop = () => {
      setElapsed(Math.max(0, (Date.now() + offsetRef.current - game.startedAtMs) / 1000));
      frame = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(frame);
  }, [phase, game?.startedAtMs]);

  useEffect(() => {
    localStorage.setItem('sky-muted', muted ? '1' : '0');
    if (phase !== 'flying' || muted || !token) return;
    const audio = audioRef.current || (audioRef.current = new Audio('/sounds/win.mp3'));
    audio.loop = true;
    audio.volume = 0.28;
    audio.currentTime = 0;
    audio.play().catch(() => {});
    return () => audio.pause();
  }, [phase, muted, token]);

  useEffect(() => {
    if (phase === 'crashed') playEffect('crash', muted);
  }, [phase]);

  useEffect(() => {
    for (const s of game?.slots || []) {
      if (s?.status !== 'cashed_out' || announced.current.has(s.roundId)) continue;
      announced.current.add(s.roundId);
      const id = s.roundId;
      setToasts((t) => [...t.slice(-1), { id, slot: s.slot, multiplier: s.cashoutMultiplier, payout: s.payout }]);
      setBurst((n) => n + 1);
      playEffect('cashout', muted);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
    }
  }, [game?.slots]);

  const slots = game?.slots || [null, null];
  const pending = game?.pending || {};

  // Bet, cancel or cash out; the next poll brings back the authoritative result.
  async function act(index, path, body) {
    setBusy((b) => b.map((v, i) => (i === index ? true : v)));
    setError('');
    try {
      const data = await call(path, { method: 'POST', body });
      if (data.pending) setGame((g) => ({ ...g, pending: data.pending }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy((b) => b.map((v, i) => (i === index ? false : v)));
    }
  }

  const toggleBet = (slot) => pending[slot]
    ? act(slot, '/game/cancel', { slot })
    : act(slot, '/game/bet', { slot, bet: Number(bets[slot]), autoCashout: autoEnabled[slot] ? autoTargets[slot] : null });
  const cashout = (slot) => act(slot, '/game/cashout', { roundId: slots[slot].roundId });

  function handleAuthSuccess(data) {
    localStorage.setItem('sky-auth', JSON.stringify(data));
    setAuth(data);
  }

  const { history, myBets, liveBets, stats: userStats } = feeds;
  const totalPlayers = demoOnline + (game?.onlinePlayers || 0);
  const crashMultiplier = game?.crashMultiplier ?? null;
  const mult = phase === 'flying' ? calculateMultiplier(elapsed) : phase === 'crashed' ? crashMultiplier : 1;
  const countdown = phase === 'waiting' && game
    ? Math.max(0, Math.ceil((game.phaseEndsAtMs - Date.now() - offsetRef.current) / 1000))
    : null;

  const demoBets = demoPlayers.map((p) => {
    const won = phase !== 'waiting' && mult >= p.target;
    const status = won ? 'cashed_out' : phase === 'crashed' ? 'crashed' : 'running';
    const payout = won ? Math.floor(p.bet * p.target) : 0;
    return {
      ...p,
      status,
      payout,
      cashoutMultiplier: won ? p.target : null,
      crashMultiplier: status === 'running' ? null : crashMultiplier,
      profit: won ? payout - p.bet : status === 'crashed' ? -p.bet : 0
    };
  });
  const roomBets = [...liveBets.filter((b) => b.status === 'running'), ...demoBets];

  if (!user) {
    return <AuthScreen onAuth={handleAuthSuccess} />;
  }

  const activeStakeTotal = slots.reduce((sum, s) => sum + (s?.bet || 0), 0);

  return (
    <div className="app-shell">
      {/* Top navigation */}
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <Plane size={19} />
          </span>
          <span>SKYRUSH</span>
          <span className="brand-divider">/</span>
          <span className="brand-sub">AVIATOR</span>
        </div>

        <div className="top-center">
          <span className={`server-pulse ${serverOnline ? '' : 'offline'}`} />
          <Wifi size={12} />
          <span>{serverOnline ? 'SERVER AUTHORITATIVE' : 'RECONNECTING…'}</span>
          <span className="top-separator">·</span>
          <span>VIRTUAL COINS · ROOM INCLUDES BOTS</span>
        </div>

        <div className="top-actions">
          <span className="pilot" title={`Pilot ID: ${user.username}`}>
            <UserRound size={15} />
            <span>{user.username}</span>
          </span>
          <span className="wallet" title="Available virtual coins">
            <Coins size={17} />
            <strong>{formatCoins(coins)}</strong>
            <small>COINS</small>
          </span>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMuted((v) => !v)}
            title={muted ? 'Unmute audio' : 'Mute audio'}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={logout}
            title="Logout"
            aria-label="Logout"
          >
            <LogOut size={17} />
          </button>
        </div>
      </header>

      <main className="main-content">
        {/* Real MySQL Round Multiplier History */}
        <RoundHistoryBar history={history} />

        <div className="game-layout">
          {/* Tabbed Live Room Sidebar */}
          <RoomSidebar
            liveBets={roomBets}
            myBets={myBets}
            leaderboard={demoBoard}
            totalPlayers={totalPlayers}
            currentUsername={user.username}
            userStats={userStats}
            coins={coins}
          />

          {/* Main Flight & Dual-Betting Column */}
          <section className="game-column">
            <FlightStage
              phase={phase}
              multiplier={mult}
              crashMultiplier={crashMultiplier}
              flightKey={game?.flightKey}
              elapsedSeconds={phase === 'flying' ? elapsed : game?.elapsedSeconds || 0}
              countdown={countdown}
              toasts={toasts}
              cashoutBurstSeq={burst}
              lastCrashMultiplier={history[0]?.crashMultiplier || 0}
              winRate={userStats?.winRate || 0}
              activeStakeTotal={activeStakeTotal}
            />

            {/* Two Independent Betting Cards directly under the stage (zero wasted vertical space!) */}
            <div className="bet-grid">
              {[0, 1].map((idx) => {
                const otherIdx = idx === 0 ? 1 : 0;
                const otherStake = pending[otherIdx]?.bet || 0;
                return (
                  <BetPanel
                    key={idx}
                    index={idx}
                    betAmount={bets[idx]}
                    onBetAmountChange={(val) =>
                      setBets((current) => current.map((item, i) => (i === idx ? val : item)))
                    }
                    autoEnabled={autoEnabled[idx]}
                    onAutoToggle={() =>
                      setAutoEnabled((current) => current.map((v, i) => (i === idx ? !v : v)))
                    }
                    autoTarget={autoTargets[idx]}
                    onAutoTargetChange={(val) =>
                      setAutoTargets((current) => current.map((item, i) => (i === idx ? val : item)))
                    }
                    armed={Boolean(pending[idx]) && phase === 'waiting'}
                    queued={Boolean(pending[idx]) && phase !== 'waiting'}
                    pendingBet={pending[idx]?.bet}
                    onToggleBet={() => toggleBet(idx)}
                    onCashout={() => cashout(idx)}
                    round={slots[idx]}
                    liveMultiplier={mult}
                    phase={phase}
                    coins={coins}
                    otherStake={otherStake}
                    loading={busy[idx]}
                    crashMultiplier={crashMultiplier}
                  />
                );
              })}
            </div>

            {error && (
              <div className="error-banner" role="alert">
                <span>{error}</span>
                <button type="button" onClick={() => setError('')} aria-label="Dismiss error">
                  ×
                </button>
              </div>
            )}
          </section>
        </div>
      </main>

      <footer className="footer">
        <div className="footer-track">
          <div className="footer-content">
            BUILT AND DEVELOPED BY <b>AKcess.Logic</b>
            <span>·</span>
            &lt;CODE FOR FREEDOM · BUILD FEARLESSLY&gt;
            <strong>FOUNDER AND VISIONARY ANIKET ABHANG PATIL</strong>
          </div>
          <div className="footer-content" aria-hidden="true">
            BUILT AND DEVELOPED BY <b>AKcess.Logic</b>
            <span>·</span>
            &lt;CODE FOR FREEDOM · BUILD FEARLESSLY&gt;
            <strong>FOUNDER AND VISIONARY ANIKET ABHANG PATIL</strong>
          </div>
        </div>
      </footer>
    </div>
  );
}