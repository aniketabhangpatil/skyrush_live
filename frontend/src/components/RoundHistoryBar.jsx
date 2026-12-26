import React, { useState } from 'react';
import { History, ChevronDown, ChevronUp } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { getMultiplierTier } from '../api';

export default function RoundHistoryBar({ history }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="round-strip-wrapper">
      <div className="round-strip">
        <div className="strip-title">
          <span className="strip-live" />
          <History size={13} />
          <span>HISTORY</span>
        </div>

        <div className="round-chips-scroll">
          {history.length === 0 ? (
            <span className="round-empty-hint">Complete a flight to see verified crash multipliers</span>
          ) : (
            history.slice(0, 18).map((item) => {
              const val = Number(item.crashMultiplier);
              const tier = getMultiplierTier(val);
              return (
                <span
                  key={`${item.startedAtMs}-${val}`}
                  className={`round-chip tier-chip-${tier}`}
                  title={`Flight crash: ${val.toFixed(2)}x (${item.slotCount || 1} bet${item.slotCount > 1 ? 's' : ''})`}
                >
                  {val.toFixed(2)}x
                </span>
              );
            })
          )}
        </div>

        <button
          type="button"
          className="history-expand-btn"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          title="Toggle full flight history"
        >
          <span>{expanded ? 'Hide' : 'All'}</span>
          {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div
            className="history-drawer"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
          >
            <div className="history-drawer-head">
              <strong>RECENT VERIFIED FLIGHTS</strong>
              <span>{history.length} flights loaded from MySQL</span>
            </div>
            <div className="history-drawer-grid">
              {history.length === 0 ? (
                <span className="round-empty-hint">No completed flights yet.</span>
              ) : (
                history.map((item) => {
                  const val = Number(item.crashMultiplier);
                  const tier = getMultiplierTier(val);
                  return (
                    <span key={`drawer-${item.startedAtMs}-${val}`} className={`round-chip tier-chip-${tier}`}>
                      {val.toFixed(2)}x
                    </span>
                  );
                })
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
