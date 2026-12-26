import React, { useState } from 'react';
import { Users, History, Trophy, ShieldCheck, Coins, Radio } from 'lucide-react';
import { formatCoins, formatTimeAgo } from '../api';

export default function RoomSidebar({
  liveBets,
  myBets,
  leaderboard,
  totalPlayers,
  currentUsername,
  userStats,
  coins
}) {
  const [tab, setTab] = useState('top');

  // Ensure leaderboard is strictly sorted highest -> lowest coins on the client too.
  const sortedLeaderboard = [...(leaderboard || [])]
    .sort((a, b) => Number(b.coins) - Number(a.coins))
    .map((p, idx) => ({ ...p, rank: idx + 1 }));

  const maxCoins = sortedLeaderboard.length > 0 ? Math.max(1, Number(sortedLeaderboard[0].coins)) : 1;

  return (
    <aside className="players-panel">
      <div className="panel-heading">
        <div>
          <span className="panel-kicker">FLIGHT ROOM</span>
          <h2>
            {tab === 'top' && <><Trophy size={14} className="gold-icon" /> TOP COINS</>}
            {tab === 'live' && <><Radio size={14} className="live-icon" /> LIVE FEED</>}
            {tab === 'mine' && <><History size={14} /> MY BETS</>}
          </h2>
        </div>
        <span className="live-count">
          <i /> {totalPlayers || sortedLeaderboard.length} ONLINE
        </span>
      </div>

      {/* Tabs */}
      <div className="room-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'top'}
          className={tab === 'top' ? 'active' : ''}
          onClick={() => setTab('top')}
        >
          <Trophy size={12} /> Top
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'live'}
          className={tab === 'live' ? 'active' : ''}
          onClick={() => setTab('live')}
        >
          <Users size={12} /> Live
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'mine'}
          className={tab === 'mine' ? 'active' : ''}
          onClick={() => setTab('mine')}
        >
          <History size={12} /> Mine
        </button>
      </div>

      {/* Compact personal summary */}
      <div className="players-summary">
        <div>
          <strong className="text-gold">{formatCoins(coins)}</strong>
          <span>MY COINS</span>
        </div>
        <div>
          <strong className={userStats?.netProfit >= 0 ? 'text-win' : 'text-loss'}>
            {userStats ? `${userStats.netProfit >= 0 ? '+' : ''}${formatCoins(userStats.netProfit)}` : '0'}
          </strong>
          <span>NET ({userStats ? userStats.totalBets : myBets.length})</span>
        </div>
      </div>

      {/* Default Dashboard: Continuously varying usernames sorted highest -> lowest COINS */}
      {tab === 'top' && (
        <>
          <div className="room-col-head room-cols-coins">
            <span>RANK / PILOT</span>
            <span>COINS</span>
          </div>
          <div className="room-scroll-list">
            {sortedLeaderboard.length === 0 ? (
              <div className="room-empty">Loading leaderboard…</div>
            ) : (
              sortedLeaderboard.map((player) => {
                const barPct = Math.max(8, Math.round((Number(player.coins) / maxCoins) * 100));
                return (
                  <div key={`${player.rank}-${player.username}`} className={`room-row room-cols-coins ${player.rank <= 3 ? 'row-top' : ''}`}>
                    <div className="coin-bar-bg" style={{ width: `${barPct}%` }} aria-hidden="true" />
                    <div className="room-pilot-cell">
                      <span className={`rank-badge rank-${player.rank <= 3 ? player.rank : 'other'}`}>
                        {player.rank}
                      </span>
                      <span className="player-name">{player.username}</span>
                    </div>
                    <strong className="room-coins-lg">
                      <Coins size={11} />
                      <span>{formatCoins(player.coins)}</span>
                    </strong>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Live MySQL Feed */}
      {tab === 'live' && (
        <>
          <div className="room-col-head room-cols-live">
            <span>PILOT</span>
            <span>STAKE</span>
            <span>PAYOUT</span>
          </div>
          <div className="room-scroll-list">
            {liveBets.length === 0 ? (
              <div className="room-empty">No flights recorded yet.</div>
            ) : (
              liveBets.map((bet) => {
                const isMe = bet.username === currentUsername;
                const won = bet.status === 'cashed_out';
                const running = bet.status === 'running';
                return (
                  <div
                    key={bet.roundId}
                    className={`room-row room-cols-live ${isMe ? 'is-me' : ''} ${won ? 'row-won' : running ? 'row-live' : ''}`}
                  >
                    <div className="room-pilot-cell">
                      <span className="player-avatar">{bet.username.slice(0, 1).toUpperCase()}</span>
                      <span className="player-name">{bet.username}</span>
                    </div>
                    <span className="room-stake">{formatCoins(bet.bet)}</span>
                    <strong className={running ? 'text-sky' : won ? 'text-win' : 'text-loss'}>
                      {running ? 'LIVE' : won ? `+${formatCoins(bet.payout)}` : `−${formatCoins(bet.bet)}`}
                    </strong>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Personal History */}
      {tab === 'mine' && (
        <>
          <div className="room-col-head room-cols-mine">
            <span>STAKE</span>
            <span>OUT</span>
            <span>PROFIT</span>
          </div>
          <div className="room-scroll-list">
            {myBets.length === 0 ? (
              <div className="room-empty">Launch a flight to see your log.</div>
            ) : (
              myBets.map((bet) => {
                const won = bet.status === 'cashed_out';
                return (
                  <div key={bet.roundId} className={`room-row room-cols-mine ${won ? 'row-won' : ''}`}>
                    <div className="room-time-cell">
                      <strong>{formatCoins(bet.bet)} C</strong>
                      <small>{formatTimeAgo(bet.startedAtMs)}</small>
                    </div>
                    <span className={`pill pill-${won ? 'win' : 'loss'}`}>
                      {won ? `${Number(bet.cashoutMultiplier).toFixed(2)}x` : `${Number(bet.crashMultiplier).toFixed(2)}x`}
                    </span>
                    <strong className={won ? 'text-win' : 'text-loss'}>
                      {won ? `+${formatCoins(bet.profit)}` : `−${formatCoins(bet.bet)}`}
                    </strong>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      <div className="room-foot">
        <ShieldCheck size={12} className={tab === 'top' ? 'text-gold' : 'text-win'} />
        <span>{tab === 'top' ? 'DEMO ROOM · HIGHEST TO LOWEST COINS' : 'LIVE MYSQL DATA · VERIFIED'}</span>
      </div>
    </aside>
  );
}
