export function loyaltyQrToken(value: string) {
  return /^GBL1:([A-Za-z0-9_-]{43})$/.exec(value.trim())?.[1];
}

export const loyaltyTimeZone = 'America/El_Salvador';
const visitDay = new Intl.DateTimeFormat('es-SV', { dateStyle: 'short', timeZone: loyaltyTimeZone });

export function registeredLoyaltyVisitToday(lastVisit: number | null, now = Date.now()) {
  return lastVisit !== null && (lastVisit > now || visitDay.format(lastVisit) === visitDay.format(now));
}
