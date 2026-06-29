// Centralized, validated env config (imported by server + routes).
export const VERSION = '1.0.0';
export const PORT = Number(process.env.PORT) || 8080;     // Railway injects PORT; never hardcode in code paths

export const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',').map(s => s.trim()).filter(Boolean);

export const GEAR_MINT = process.env.GEAR_MINT || '';      // empty pre-launch → demo open to all
export const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL || '';
export const HOLDER_MIN = Number(process.env.HOLDER_MIN || '0');

export const CLAIMS_ENABLED = (process.env.CLAIMS_ENABLED || 'false') === 'true';
export const STATE_MAX_BYTES = Number(process.env.STATE_MAX_BYTES || '300000');
export const EARN_MAX_PER_ITEM = Number(process.env.EARN_MAX_PER_ITEM || '50');

// $GEAR per Vault item on claim (final curve is a launch-time decision; override via env if desired).
export const CLAIM_RATES: Record<string, number> = {
  Blueprint: 250, Gear: 100, Circuit: 80, Crate: 60, Ingot: 40,
};

export function originAllowed(origin?: string): boolean {
  return !origin || ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(origin);
}
