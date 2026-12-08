export function loyaltyQrToken(value: string) {
  return /^GBL1:([A-Za-z0-9_-]{43})$/.exec(value.trim())?.[1];
}

export const visitIntervalMs = 24 * 60 * 60 * 1000;
