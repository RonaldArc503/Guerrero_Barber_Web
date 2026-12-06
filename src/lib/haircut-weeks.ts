export const HAIRCUTS_PER_WEEK = 3;
const day = 86_400_000;
const week = day * 7;
// Monday at midnight in El Salvador, matching the Render quota.
const referenceMonday = Date.UTC(1970, 0, 5, 6);
const shortDate = new Intl.DateTimeFormat('es-SV', { timeZone: 'America/El_Salvador', day: 'numeric', month: 'short' });
export const haircutDate = new Intl.DateTimeFormat('es-SV', { timeZone: 'America/El_Salvador', day: 'numeric', month: 'long', year: 'numeric' });

export interface Haircut {
  id: string;
  imageUrl: string;
  createdAt: number;
}

export function haircutWeek(timestamp: number) {
  return referenceMonday + Math.floor((timestamp - referenceMonday) / week) * week;
}

export function haircutWeekLabel(start: number) {
  return `${shortDate.format(start)} – ${haircutDate.format(start + 6 * day)}`;
}

export function groupHaircuts(photos: Haircut[], currentWeek: number) {
  const groups = new Map<number, Haircut[]>();
  for (const photo of photos) {
    const start = photo.createdAt > 0 ? haircutWeek(photo.createdAt) : currentWeek;
    const group = groups.get(start);
    if (group) group.push(photo);
    else groups.set(start, [photo]);
  }
  return [...groups].sort(([a], [b]) => b - a);
}
