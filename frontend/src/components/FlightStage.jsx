import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Zap, ShieldCheck, FastForward, PlaneTakeoff, Flame } from 'lucide-react';
import Aircraft3D from './Aircraft3D';
import { formatCoins, getMultiplierTier } from '../api';

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function getPlaneNormalizedPos(multiplier, phase) {
  if (phase === 'waiting') {
    return { nx: 0.16, ny: 0.72, angle: -2 };
  }
  const progress = Math.min(1, Math.log(Math.max(1, multiplier)) / Math.log(40));
  const easedX = 1 - Math.pow(1 - progress, 1.45);
  const easedY = Math.pow(progress, 0.82);
  const nx = lerp(0.14, 0.79, easedX);
  const ny = lerp(0.75, 0.22, easedY);
  const angle = lerp(-6, -24, Math.min(1, progress * 1.2));
  return { nx, ny, angle };
}

export default function FlightStage({
  phase,
  multiplier,
  crashMultiplier,
  flightKey,
  elapsedSeconds,
  canSkip,
  onSkip,
  countdown,

  toasts,
  cashoutBurstSeq,
  lastCrashMultiplier,
  winRate,
  activeStakeTotal
}) {
  const canvasRef = useRef(null);
  const stateRef = useRef({
    phase,
    multiplier,
    elapsedSeconds,
    crashFlash: 0,
    shake: 0,
    prevPhase: phase,
    particles: [],
    clouds: [],
    stars: [],
    streaks: []
  });

  // Sync latest React props into animation ref so the canvas loop stays pure 60fps.
  useEffect(() => {
    const st = stateRef.current;
    if (st.prevPhase !== 'crashed' && phase === 'crashed') {
      st.crashFlash = 1;
      st.shake = 12;
      // Spawn crash debris & shockwave burst at last plane position
      const canvas = canvasRef.current;
      if (canvas) {
        const w = canvas.clientWidth || 800;
        const h = canvas.clientHeight || 420;
        const { nx, ny } = getPlaneNormalizedPos(st.multiplier, 'flying');
        const px = nx * w;
        const py = ny * h;
        for (let i = 0; i < 42; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 60 + Math.random() * 240;
          st.particles.push({
            kind: 'crash',
            x: px,
            y: py,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 35,
            size: 2.5 + Math.random() * 5,
            life: 1,
            decay: 0.75 + Math.random() * 0.75,
            color: i % 3 === 0 ? '#fde047' : i % 2 === 0 ? '#fb7185' : '#f97316'
          });
        }
        st.particles.push({
          kind: 'ring',
          x: px,
          y: py,
          radius: 12,
          life: 1,
          decay: 1.35,
          color: '#ff4d6d'
        });
      }
    }
    st.prevPhase = phase;
    st.phase = phase;
    st.multiplier = multiplier;
    st.elapsedSeconds = elapsedSeconds;
  }, [phase, multiplier, elapsedSeconds]);

  // Spawn celebratory burst whenever a bet cashes out.
  useEffect(() => {
    if (!cashoutBurstSeq) return;
    const st = stateRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 420;
    const { nx, ny } = getPlaneNormalizedPos(st.multiplier, 'flying');
    const px = nx * w;
    const py = ny * h;
    for (let i = 0; i < 28; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 170;
      st.particles.push({
        kind: 'win',
        x: px,
        y: py,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        size: 2.2 + Math.random() * 3.8,
        life: 1,
        decay: 0.9 + Math.random() * 0.7,
        color: i % 3 === 0 ? '#fde047' : '#34d399'
      });
    }
    st.particles.push({
      kind: 'ring',
      x: px,
      y: py,
      radius: 10,
      life: 1,
      decay: 1.6,
      color: '#34d399'
    });
  }, [cashoutBurstSeq]);

  // Initialize environment + 60fps canvas loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const st = stateRef.current;

    st.stars = Array.from({ length: 65 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.85,
      r: 0.6 + Math.random() * 1.6,
      twinkle: Math.random() * Math.PI * 2,
      speed: 0.01 + Math.random() * 0.025
    }));

    st.clouds = Array.from({ length: 9 }, (_, i) => ({
      x: (i / 9) + Math.random() * 0.1,
      y: 0.18 + Math.random() * 0.62,
      scale: 0.65 + Math.random() * 0.95,
      speed: 0.025 + Math.random() * 0.045,
      alpha: 0.045 + Math.random() * 0.06
    }));

    st.streaks = Array.from({ length: 14 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.9,
      len: 40 + Math.random() * 90,
      speed: 0.55 + Math.random() * 0.75,
      alpha: 0.04 + Math.random() * 0.1
    }));

    let rafId = 0;
    let lastTs = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const draw = (now) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const w = canvas.clientWidth || 800;
      const h = canvas.clientHeight || 420;
      const isFlying = st.phase === 'flying';
      const isCrashed = st.phase === 'crashed';
      const mult = Math.max(1, st.multiplier || 1);
      const altitude = Math.min(1, Math.log(mult) / Math.log(15));
      const speedFactor = isFlying ? 1 + altitude * 2.8 : isCrashed ? 0.12 : 0.28;

      ctx.save();
      if (st.shake > 0.1) {
        const sx = (Math.random() - 0.5) * st.shake * 2;
        const sy = (Math.random() - 0.5) * st.shake * 2;
        ctx.translate(sx, sy);
        st.shake *= Math.pow(0.008, dt);
      } else {
        st.shake = 0;
      }

      // 1. Dynamic atmospheric sky gradient
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      if (isCrashed) {
        bg.addColorStop(0, '#1f0b12');
        bg.addColorStop(0.55, '#3b1019');
        bg.addColorStop(1, '#12080d');
      } else if (mult >= 10) {
        bg.addColorStop(0, '#160d34');
        bg.addColorStop(0.45, '#36124d');
        bg.addColorStop(1, '#130c1f');
      } else if (mult >= 5) {
        bg.addColorStop(0, '#190f32');
        bg.addColorStop(0.5, '#3b163c');
        bg.addColorStop(1, '#140b18');
      } else if (mult >= 2) {
        bg.addColorStop(0, '#111026');
        bg.addColorStop(0.5, '#2b132b');
        bg.addColorStop(1, '#0d0c14');
      } else {
        bg.addColorStop(0, '#0a0f1f');
        bg.addColorStop(0.55, '#191224');
        bg.addColorStop(1, '#0b0c12');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Ambient radial sun/aurora glow
      const glow = ctx.createRadialGradient(w * 0.78, h * 0.22, 10, w * 0.78, h * 0.22, w * 0.65);
      if (isCrashed) {
        glow.addColorStop(0, 'rgba(255, 62, 85, 0.28)');
        glow.addColorStop(1, 'rgba(255, 62, 85, 0)');
      } else if (mult >= 5) {
        glow.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
        glow.addColorStop(0.45, 'rgba(236, 72, 153, 0.14)');
        glow.addColorStop(1, 'rgba(236, 72, 153, 0)');
      } else {
        glow.addColorStop(0, 'rgba(244, 63, 94, 0.22)');
        glow.addColorStop(0.45, 'rgba(99, 102, 241, 0.12)');
        glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
      }
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // 1b. Iconic rotating Aviator sunbeam / radar rays (addictive depth!)
      ctx.save();
      const rayOriginX = w * 0.08;
      const rayOriginY = h * 0.96;
      const rayCount = 16;
      const rayRadius = Math.max(w, h) * 1.35;
      const raySpeed = isFlying ? (mult >= 10 ? 0.34 : mult >= 2 ? 0.2 : 0.11) : 0.04;
      const baseAngle = now * 0.001 * raySpeed;
      for (let i = 0; i < rayCount; i++) {
        if (i % 2 !== 0) continue;
        const a0 = baseAngle + (i / rayCount) * Math.PI * 2;
        const a1 = a0 + (Math.PI * 2) / rayCount;
        ctx.beginPath();
        ctx.moveTo(rayOriginX, rayOriginY);
        ctx.arc(rayOriginX, rayOriginY, rayRadius, a0, a1);
        ctx.closePath();
        ctx.fillStyle = isCrashed
          ? 'rgba(255, 59, 92, 0.032)'
          : mult >= 10
            ? 'rgba(250, 204, 21, 0.055)'
            : mult >= 2
              ? 'rgba(192, 132, 252, 0.048)'
              : 'rgba(56, 189, 248, 0.035)';
        ctx.fill();
      }
      ctx.restore();

      // 2. Twinkling stars
      for (const star of st.stars) {
        star.x -= star.speed * speedFactor * dt;
        if (star.x < -0.02) star.x = 1.02;
        const alpha = (0.25 + 0.55 * (0.5 + 0.5 * Math.sin(now * 0.002 + star.twinkle))) * (0.45 + altitude * 0.55);
        ctx.fillStyle = `rgba(241, 245, 249, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(star.x * w, star.y * h, star.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Soft drifting volumetric clouds
      for (const cloud of st.clouds) {
        cloud.x -= cloud.speed * speedFactor * dt;
        if (cloud.x < -0.25) {
          cloud.x = 1.22;
          cloud.y = 0.15 + Math.random() * 0.65;
        }
        const cx = cloud.x * w;
        const cy = cloud.y * h;
        const rw = 110 * cloud.scale;
        const rh = 32 * cloud.scale;
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
        cg.addColorStop(0, `rgba(255, 255, 255, ${(cloud.alpha * (isCrashed ? 0.45 : 1)).toFixed(3)})`);
        cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, rh / rw);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, rw, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 4. Radar horizon grid & axis ticks
      const padLeft = 42;
      const padBottom = 38;
      const gridColor = 'rgba(255, 255, 255, 0.055)';
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;

      const ySteps = 5;
      const maxAxisMult = Math.max(2, Math.ceil(mult * 1.18));
      ctx.font = '700 10px Inter, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(203, 213, 225, 0.42)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      for (let i = 1; i <= ySteps; i++) {
        const ratio = i / ySteps;
        const y = lerp(h - padBottom, 48, ratio);
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(w - 16, y);
        ctx.stroke();

        const labelVal = lerp(1, maxAxisMult, ratio);
        ctx.fillText(`${labelVal.toFixed(1)}x`, padLeft - 8, y);
      }

      // Vertical subtle gridlines (scrolling during flight)
      const colSpacing = 76;
      const scrollX = isFlying ? ((st.elapsedSeconds || 0) * 58) % colSpacing : 0;
      for (let x = padLeft + colSpacing - scrollX; x < w; x += colSpacing) {
        if (x < padLeft) continue;
        ctx.beginPath();
        ctx.moveTo(x, 42);
        ctx.lineTo(x, h - padBottom);
        ctx.stroke();
      }

      // Axis baselines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.beginPath();
      ctx.moveTo(padLeft, 42);
      ctx.lineTo(padLeft, h - padBottom);
      ctx.lineTo(w - 16, h - padBottom);
      ctx.stroke();

      // 5. High-speed wind streaks during flight
      if (isFlying) {
        for (const s of st.streaks) {
          s.x -= s.speed * (0.4 + altitude * 1.2) * dt;
          if (s.x < -0.2) {
            s.x = 1.15;
            s.y = Math.random() * 0.85;
          }
          const x1 = s.x * w;
          const y1 = s.y * h;
          ctx.strokeStyle = `rgba(255, 255, 255, ${(s.alpha * (0.5 + altitude * 0.9)).toFixed(3)})`;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 + s.len * (0.6 + altitude), y1 + s.len * 0.14);
          ctx.stroke();
        }
      }

      // 6. Glowing Bézier flight curve + filled gradient area
      const { nx, ny } = getPlaneNormalizedPos(mult, st.phase);
      const hover = isFlying ? Math.sin(now * 0.0045) * 4.5 : Math.sin(now * 0.0022) * 3;
      const startX = padLeft;
      const startY = h - padBottom;
      const endX = nx * w;
      const endY = ny * h + hover;

      if (isFlying || isCrashed) {
        const cp1x = startX + (endX - startX) * 0.56;
        const cp1y = startY;
        const cp2x = startX + (endX - startX) * 0.82;
        const cp2y = endY + (startY - endY) * 0.16;

        const accent = isCrashed
          ? { top: 'rgba(255, 77, 109, 0.36)', bottom: 'rgba(255, 77, 109, 0.02)', line: '#ff4d6d', glow: '#ff2b55' }
          : mult >= 10
            ? { top: 'rgba(250, 204, 21, 0.4)', bottom: 'rgba(168, 85, 247, 0.02)', line: '#fde047', glow: '#f59e0b' }
            : mult >= 5
              ? { top: 'rgba(251, 146, 60, 0.38)', bottom: 'rgba(236, 72, 153, 0.02)', line: '#fb923c', glow: '#f97316' }
              : { top: 'rgba(244, 63, 94, 0.36)', bottom: 'rgba(244, 63, 94, 0.02)', line: '#fb3f6e', glow: '#f43f5e' };

        // Under-curve luminous fill
        const areaGrad = ctx.createLinearGradient(0, endY, 0, startY);
        areaGrad.addColorStop(0, accent.top);
        areaGrad.addColorStop(1, accent.bottom);
        ctx.fillStyle = areaGrad;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endX, endY);
        ctx.lineTo(endX, startY);
        ctx.closePath();
        ctx.fill();

        // Outer neon stroke
        ctx.save();
        ctx.strokeStyle = accent.glow;
        ctx.lineWidth = 7;
        ctx.globalAlpha = 0.32;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endX, endY);
        ctx.stroke();
        ctx.restore();

        // Crisp glowing core curve
        ctx.strokeStyle = accent.line;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endX, endY);
        ctx.stroke();

        // Leading beacon node under plane tail
        if (isFlying) {
          const pulse = 5 + Math.sin(now * 0.01) * 2.2;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(endX, endY, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = accent.line;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(endX, endY, pulse + 4, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 7. Continuous exhaust ember particles while flying
      if (isFlying && Math.random() < 0.72) {
        st.particles.push({
          kind: 'trail',
          x: endX - 24,
          y: endY + 4 + (Math.random() - 0.5) * 6,
          vx: -(65 + Math.random() * 85),
          vy: 8 + (Math.random() - 0.5) * 22,
          size: 1.8 + Math.random() * 3.4,
          life: 0.9,
          decay: 1.45 + Math.random() * 0.7,
          color: mult >= 5 ? '#fde047' : mult >= 2 ? '#fb7185' : '#ff9f6d'
        });
      }

      // Update & render particles
      const alive = [];
      for (const p of st.particles) {
        p.life -= p.decay * dt;
        if (p.life <= 0) continue;
        if (p.kind === 'ring') {
          p.radius += 260 * dt;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3.5 * p.life;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.kind === 'crash' || p.kind === 'win') p.vy += 190 * dt;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        alive.push(p);
      }
      st.particles = alive;

      // 8. Brief crash impact radial flash
      if (st.crashFlash > 0.01) {
        ctx.fillStyle = `rgba(255, 45, 85, ${(st.crashFlash * 0.28).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
        st.crashFlash *= Math.pow(0.015, dt);
      } else {
        st.crashFlash = 0;
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const tier = getMultiplierTier(multiplier);
  const { nx, ny, angle } = getPlaneNormalizedPos(multiplier, phase);
  const displayedMultiplier = phase === 'crashed' && crashMultiplier ? crashMultiplier : multiplier;
  const speedKnots = phase === 'flying' ? Math.round(145 + Math.log(Math.max(1, multiplier)) * 290) : phase === 'crashed' ? 0 : 120;
  const altitudeFt = phase === 'flying' ? Math.round((multiplier - 1) * 4800) : 0;

  return (
    <div className={`flight-stage phase-${phase} tier-${tier}`}>
      <canvas ref={canvasRef} className="flight-canvas" aria-hidden="true" />

      {/* Top HUD */}
      <div className="stage-topline">
        <span className={`stage-badge badge-${phase}`}>
          <i className="stage-live-dot" />
          {phase === 'flying'
            ? 'AIRBORNE · LIVE'
            : phase === 'crashed'
              ? 'FLEW AWAY'
              : countdown !== null
                ? `BOARDING · ${countdown}s`
                : 'READY FOR TAKEOFF'}
        </span>
        <div className="stage-telemetry">
          <span>ALT <b>{altitudeFt.toLocaleString()} FT</b></span>
          <span>SPD <b>{speedKnots} KT</b></span>
          <span className="flight-id">{flightKey ? `SKY-${flightKey.slice(-6)}` : 'SKY-STANDBY'}</span>
        </div>
      </div>

      {/* Central Hero Multiplier */}
      <div className="stage-multiplier-wrap">
        <AnimatePresence mode="wait">
          {countdown !== null && phase === 'waiting' ? (
            <motion.div
              key="countdown"
              className="boarding-hud"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.2 }}
            >
              <div className="countdown-ring">
                <span>{countdown}</span>
              </div>
              <div className="countdown-copy">
                <strong>TAKING OFF SHORTLY</strong>
                <span>Place your bets now</span>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={phase === 'crashed' ? 'crashed' : 'live'}
              initial={phase === 'crashed' ? { scale: 1.2, opacity: 0.85 } : { opacity: 1 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className="multiplier-stack"
            >
              <div className="stage-center-label">
                {phase === 'flying' ? (
                  <><Flame size={12} /> LIVE MULTIPLIER</>
                ) : phase === 'crashed' ? (
                  'FLEW AWAY AT'
                ) : (
                  'READY FOR NEXT FLIGHT'
                )}
              </div>
              <div className={`multiplier ${phase === 'crashed' ? 'multiplier-crashed' : `multiplier-${tier}`}`}>
                {displayedMultiplier.toFixed(2)}<span>x</span>
              </div>
              {phase === 'waiting' && (
                <div className="stage-waiting-sub">
                  Place Bet 1, Bet 2, or both to launch your flight
                </div>
              )}
              {phase === 'crashed' && (
                <div className="stage-crashed-sub">
                  Server-verified round result · Ready for takeoff
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Animated HEROINE Aircraft */}
      <motion.div
        className="plane-actor"
        animate={
          phase === 'crashed'
            ? {
                left: `${Math.min(115, nx * 100 + 26)}%`,
                top: `${Math.max(-22, ny * 100 - 24)}%`,
                x: '-55%',
                y: '-55%',
                rotate: -36,
                opacity: 0,
                scale: 0.72
              }
            : {
                left: `${nx * 100}%`,
                top: `${ny * 100}%`,
                x: '-55%',
                y: '-55%',
                rotate: angle,
                opacity: 1,
                scale: phase === 'flying' ? 1 : 0.94
              }
        }
        transition={
          phase === 'crashed'
            ? { duration: 0.65, ease: 'easeIn' }
            : { duration: 0.14, ease: 'linear' }
        }
      >
        <Aircraft3D phase={phase} multiplier={multiplier} />
      </motion.div>

      {/* Cashout celebration toasts */}
      <div className="stage-toasts">
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              className="cashout-toast"
              initial={{ opacity: 0, y: 18, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.94 }}
              transition={{ duration: 0.22 }}
            >
              <ShieldCheck size={16} />
              <div>
                <strong>BET {toast.slot + 1} · {toast.multiplier.toFixed(2)}x</strong>
                <span>+{formatCoins(toast.payout)} COINS</span>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Skip watch button if all active bets already cashed out */}
      {canSkip && phase === 'flying' && (
        <button type="button" className="skip-watch-btn" onClick={onSkip}>
          <FastForward size={14} /> ALL BETS SECURED · NEW FLIGHT
        </button>
      )}

      {/* Stage footer telemetry (replaces extra horizontal bar outside stage!) */}
      <div className="stage-corner stage-corner-left">
        <Zap size={11} />
        <span>{phase === 'flying' ? 'LIVE CURVE' : '97% RTP CURVE'}</span>
        {activeStakeTotal > 0 && (
          <span className="hud-chip-inline">STAKE <b>{formatCoins(activeStakeTotal)}</b></span>
        )}
      </div>
      <div className="stage-corner stage-corner-right">
        {lastCrashMultiplier > 0 && (
          <span className="hud-chip-inline">LAST <b>{Number(lastCrashMultiplier).toFixed(2)}x</b></span>
        )}
        {winRate > 0 && (
          <span className="hud-chip-inline hud-win">WIN <b>{winRate}%</b></span>
        )}
        <span className="hud-brand-tag">HEROINE · SKYRUSH</span>
      </div>
    </div>
  );
}
