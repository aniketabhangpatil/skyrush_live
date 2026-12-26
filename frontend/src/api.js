const API_BASE = '/api';

// Matches backend authoritative Aviator curve exactly:
// M(t) = exp(0.08 * t + 0.0045 * t^2)
export const CURVE_LINEAR = 0.08;
export const CURVE_QUAD = 0.0045;
export const MAX_MULTIPLIER = 150;

export function calculateMultiplier(elapsedSeconds) {
  const t = Math.max(0, Number(elapsedSeconds) || 0);
  const raw = Math.exp(CURVE_LINEAR * t + CURVE_QUAD * t * t);
  return Math.min(MAX_MULTIPLIER, Math.max(1, Number(raw.toFixed(2))));
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function apiCall(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(data.message || 'Request failed', response.status, data);
  }
  return data;
}

export function formatCoins(value) {
  const n = Number(value) || 0;
  return Math.floor(n).toLocaleString();
}

export function formatMult(value) {
  const n = Number(value) || 1;
  return `${n.toFixed(2)}x`;
}

// Authentic Aviator tier colors:
// low (<2x): electric cyan/blue | mid (2x-9.99x): royal purple | legend (10x+): molten gold/pink
export function getMultiplierTier(value) {
  const n = Number(value) || 1;
  if (n >= 10) return 'legend';
  if (n >= 5) return 'high';
  if (n >= 2) return 'mid';
  return 'low';
}

export function formatTimeAgo(timestampMs) {
  if (!timestampMs) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestampMs).toLocaleDateString();
}
