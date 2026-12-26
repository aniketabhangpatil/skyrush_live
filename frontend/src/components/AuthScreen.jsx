import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Plane, Eye, EyeOff, ShieldCheck, Zap, Layers } from 'lucide-react';
import { apiCall } from '../api';
import Aircraft3D from './Aircraft3D';

export default function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data =
        mode === 'signup'
          ? await apiCall('/auth/signup', { method: 'POST', body: { email, password } })
          : await apiCall('/auth/login', { method: 'POST', body: { identifier, password } });
      onAuth(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-ambient-glow" aria-hidden="true" />
      <div className="auth-plane-ghost" aria-hidden="true">
        <Aircraft3D phase="flying" multiplier={3.5} />
      </div>

      <motion.div
        className="auth-card"
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
      >
        <div className="brand auth-brand">
          <span className="brand-mark">
            <Plane size={19} />
          </span>
          <span>SKYRUSH</span>
          <span className="brand-divider">/</span>
          <span className="brand-sub">AVIATOR</span>
        </div>

        <p className="eyebrow">NEXT-GEN VIRTUAL FLIGHT GAME</p>
        <h1>{mode === 'signup' ? 'Create your pilot account' : 'Welcome back, pilot'}</h1>
        <p className="auth-note">
          Server-authoritative crash engine · Virtual coins only · No real money
        </p>

        <div className="auth-features">
          <span><Layers size={12} /> Dual Bets</span>
          <span><Zap size={12} /> Auto Cashout</span>
          <span><ShieldCheck size={12} /> Fair Server Engine</span>
        </div>

        <form onSubmit={submit}>
          {mode === 'signup' ? (
            <label className="auth-field">
              <span>EMAIL ADDRESS</span>
              <input
                type="email"
                placeholder="pilot@example.com"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
          ) : (
            <label className="auth-field">
              <span>EMAIL OR USERNAME</span>
              <input
                placeholder="silkroad0001 or email"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </label>
          )}

          <label className="auth-field">
            <span>PASSWORD</span>
            <div className="auth-password-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="Minimum 8 characters"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
              <button
                type="button"
                className="eye-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <button type="submit" className="primary wide" disabled={busy}>
            {busy
              ? 'AUTHENTICATING…'
              : mode === 'signup'
                ? 'CREATE ACCOUNT · GET 500 COINS'
                : 'ENTER COCKPIT'}
          </button>
        </form>

        {error && <p className="error auth-error">{error}</p>}

        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setMode(mode === 'signup' ? 'login' : 'signup');
            setError('');
          }}
        >
          {mode === 'signup' ? 'Already have a pilot account? Login' : 'New pilot? Create an account'}
        </button>
      </motion.div>
    </div>
  );
}
