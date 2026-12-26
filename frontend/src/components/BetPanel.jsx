
import React from 'react';
import { X, Clock3, Target, TrendingUp } from 'lucide-react';
import { formatCoins } from '../api';

const QUICK_STAKES = [10, 50, 100, 250];
const AUTO_PRESETS = [1.5, 2, 3, 5];

export default function BetPanel({
  index,
  betAmount,
  onBetAmountChange,
  autoEnabled,
  onAutoToggle,
  autoTarget,
  onAutoTargetChange,
  armed,
  queued,
  pendingBet,
  onToggleBet,
  onCashout,
  round,
  liveMultiplier,
  phase,
  coins,
  otherStake,
  loading,
  crashMultiplier
}) {
  const numericBet = Math.max(1, Math.floor(Number(betAmount) || 1));

  const safeCoins = Math.max(0, Number(coins) || 0);
  const safeOtherStake = Math.max(0, Number(otherStake) || 0);
  const availableCoins = Math.max(0, safeCoins - safeOtherStake);

  const isFlightActive = phase === 'flying';
  const hasRound = Boolean(round);

  const slotStatus = hasRound ? round.status : null;

  const isSlotFlying = isFlightActive && slotStatus === 'running';
  const isSlotWon = hasRound && slotStatus === 'cashed_out';
  const isSlotCrashed = hasRound && slotStatus === 'crashed';

  const editLocked = isSlotFlying || Boolean(pendingBet);

  const canAfford = numericBet <= availableCoins;

  const parsedAuto = Number(autoTarget);
  const validAuto =
    !autoEnabled ||
    (
      Number.isFinite(parsedAuto) &&
      parsedAuto >= 1.01 &&
      parsedAuto <= 150
    );

  let badgeLabel = 'READY';
  let badgeClass = 'state-ready';

  if (isSlotWon) {
    badgeLabel = 'CASHED OUT';
    badgeClass = 'state-won';
  } else if (isSlotCrashed) {
    badgeLabel = 'CRASHED';
    badgeClass = 'state-lost';
  } else if (isSlotFlying) {
    badgeLabel = 'IN FLIGHT';
    badgeClass = 'state-live';
  } else if (queued) {
    badgeLabel = 'QUEUED';
    badgeClass = 'state-queued';
  } else if (armed) {
    badgeLabel = 'ARMED';
    badgeClass = 'state-armed';
  }

  const resultAmount = isSlotWon
    ? `+${formatCoins(Number(round?.payout) || 0)}`
    : isSlotCrashed
      ? `−${formatCoins(Number(round?.bet) || numericBet)}`
      : null;

  const resultClass = isSlotWon ? 'won' : 'lost';

  return (
    <section
      className={[
        'bet-card',
        index === 1 ? 'bet-card-slot2' : 'bet-card-slot1',
        isSlotWon ? 'bet-card-won' : '',
        isSlotCrashed ? 'bet-card-lost' : '',
        isSlotFlying ? 'bet-card-live' : ''
      ].filter(Boolean).join(' ')}
    >
      {/* Card header */}
      <div className="bet-card-head">
        <div className="bet-title-group">
          <span className="bet-slot-label">
            BET 0{index + 1}
          </span>

          <h3>
            {index === 0 ? 'PRIMARY FLIGHT' : 'SECONDARY FLIGHT'}
          </h3>
        </div>

        <div className="bet-head-badges">
          {autoEnabled && validAuto && (
            <span className="auto-chip">
              <Target size={11} />
              {parsedAuto.toFixed(2)}x
            </span>
          )}

          {resultAmount !== null && (
            <span className={`bet-result-chip ${resultClass}`}>
              {resultAmount}
            </span>
          )}

          <span className={`slot-state ${badgeClass}`}>
            {badgeLabel}
          </span>
        </div>
      </div>

      {/* Betting controls */}
      <div className="bet-controls-grid">

        {/* Stake controls */}
        <div className="bet-control-col">
          <div className="control-label">
            <span>STAKE</span>

            <div className="stake-math-btns">
              <button
                type="button"
                disabled={editLocked}
                onClick={() =>
                  onBetAmountChange(
                    Math.max(1, Math.floor(numericBet / 2))
                  )
                }
                title="Half stake"
              >
                ½
              </button>

              <button
                type="button"
                disabled={editLocked}
                onClick={() =>
                  onBetAmountChange(
                    Math.max(1, Math.min(safeCoins || 1, numericBet * 2))
                  )
                }
                title="Double stake"
              >
                2×
              </button>

              <button
                type="button"
                disabled={editLocked || safeCoins < 1}
                onClick={() =>
                  onBetAmountChange(
                    Math.max(1, availableCoins || safeCoins)
                  )
                }
                title="Max available"
              >
                MAX
              </button>
            </div>
          </div>

          <div className="stake-control">
            <button
              type="button"
              disabled={editLocked}
              aria-label={`Decrease Bet ${index + 1}`}
              onClick={() =>
                onBetAmountChange(Math.max(1, numericBet - 10))
              }
            >
              −
            </button>

            <input
              aria-label={`Bet ${index + 1} amount`}
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              disabled={editLocked}
              value={betAmount}
              onChange={(e) => {
                const raw = e.target.value;

                if (raw === '') {
                  onBetAmountChange('');
                  return;
                }

                const next = Math.max(
                  1,
                  Math.floor(Number(raw) || 1)
                );

                onBetAmountChange(next);
              }}
            />

            <button
              type="button"
              disabled={editLocked}
              aria-label={`Increase Bet ${index + 1}`}
              onClick={() =>
                onBetAmountChange(numericBet + 10)
              }
            >
              +
            </button>
          </div>

          <div className="quick-stakes">
            {QUICK_STAKES.map((value) => (
              <button
                key={value}
                type="button"
                disabled={editLocked}
                className={numericBet === value ? 'selected' : ''}
                onClick={() => onBetAmountChange(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </div>

        {/* Auto cashout controls */}
        <div className="bet-control-col">
          <div className="control-label">
            <span>AUTO CASHOUT</span>

            <button
              type="button"
              role="switch"
              aria-checked={autoEnabled}
              aria-label={`Toggle auto cashout for Bet ${index + 1}`}
              disabled={editLocked}
              className={`toggle-switch ${autoEnabled ? 'on' : ''}`}
              onClick={onAutoToggle}
            >
              <span />
            </button>
          </div>

          <div className={`auto-input-wrap ${autoEnabled ? 'active' : 'muted'}`}>
            <input
              aria-label={`Bet ${index + 1} auto cashout multiplier`}
              type="number"
              inputMode="decimal"
              min="1.01"
              max="150"
              step="0.1"
              disabled={editLocked || !autoEnabled}
              value={autoTarget}
              onChange={(e) => onAutoTargetChange(e.target.value)}
            />

            <span className="auto-suffix">x</span>
          </div>

          <div className="quick-stakes">
            {AUTO_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={editLocked || !autoEnabled}
                className={
                  autoEnabled && Number(autoTarget) === preset
                    ? 'selected auto-sel'
                    : ''
                }
                onClick={() =>
                  onAutoTargetChange(preset.toFixed(2))
                }
              >
                {preset}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main betting action */}
      {isSlotFlying ? (
        <button
          type="button"
          className="bet-action-btn cash-action"
          onClick={onCashout}
          disabled={loading}
        >
          <div className="action-left">
            <TrendingUp size={17} />
            <span>{loading ? 'CASHING OUT…' : 'CASH OUT'}</span>
          </div>

          <strong>
            {formatCoins(
              Math.floor(
                (Number(round?.bet) || 0) *
                (Number(liveMultiplier) || 1)
              )
            )}
            {' '}
            <small>COINS</small>
          </strong>
        </button>
      ) : pendingBet ? (
        <button
          type="button"
          className="bet-action-btn cancel-action"
          onClick={onToggleBet}
          disabled={loading}
        >
          <div className="action-left">
            {queued ? <Clock3 size={16} /> : <X size={16} />}
            <span>
              {queued
                ? 'WAITING FOR NEXT ROUND · CANCEL'
                : 'CANCEL BET'}
            </span>
          </div>

          <strong>
            {formatCoins(pendingBet)}
            {' '}
            <small>COINS</small>
          </strong>
        </button>
      ) : (
        <button
          type="button"
          className="bet-action-btn place-action"
          onClick={onToggleBet}
          disabled={!canAfford || !validAuto || loading}
        >
          <div className="action-left">
            <span>
              {!canAfford
                ? 'INSUFFICIENT COINS'
                : !validAuto
                  ? 'INVALID AUTO (1.01–150x)'
                  : phase === 'waiting'
                    ? 'PLACE BET'
                    : 'BET NEXT ROUND'}
            </span>
          </div>

          <strong>
            {formatCoins(numericBet)}
            {' '}
            <small>COINS</small>
          </strong>
        </button>
      )}

      {/* Compact contextual footer */}
      <div className="bet-card-foot">
        <span>
          {isSlotFlying
            ? round.autoCashout
              ? `Auto cashout armed at ${Number(round.autoCashout).toFixed(2)}x`
              : 'Tap CASH OUT before the plane flies away'
            : isSlotWon && isFlightActive
              ? 'Winnings secured · Flight continues'
              : queued
                ? 'Automatically ready for next takeoff'
                : armed
                  ? 'Locked for next takeoff · Cancel anytime before launch'
                  : 'Independent stake & auto-cashout'}
        </span>

        <span className="slot-tag">
          #{index + 1}
        </span>
      </div>
    </section>
  );
}
