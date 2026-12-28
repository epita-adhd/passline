export const TTL_PATTERN = /^[1-9]\d*(s|m|h|d)$/;

const SECONDS_PER_UNIT = { s: 1, m: 60, h: 3600, d: 86_400 } as const;

function seconds(ttl: string): number {
  const unit = ttl.slice(-1) as keyof typeof SECONDS_PER_UNIT;
  return Number(ttl.slice(0, -1)) * SECONDS_PER_UNIT[unit];
}

export const DEFAULT_ACCESS_TOKEN_TTL = '15m';

export const REFRESH_TOKEN_TTL = '30d';
export const REFRESH_TOKEN_ABSOLUTE_TTL = '90d';

export const REFRESH_TOKEN_TTL_SECONDS = seconds(REFRESH_TOKEN_TTL);
