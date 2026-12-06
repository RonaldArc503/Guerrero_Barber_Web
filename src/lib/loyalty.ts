import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth } from './firebase';
import { db } from './firestore';

export function newQrToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export const qrPayload = (token: string) => 'GBL1:' + token;

export const CLUB_PROGRAM_UNAVAILABLE = 'El Club no está disponible en este momento.';
export const CLUB_PROGRAM_PAUSED = 'El Club está pausado.';

export function readClubProgram(data: { requiredVisits?: unknown; rewardPercent?: unknown } | undefined) {
  const { requiredVisits, rewardPercent } = data ?? {};
  if (typeof requiredVisits !== 'number' || !Number.isInteger(requiredVisits) || requiredVisits < 1 ||
    typeof rewardPercent !== 'number' || !Number.isInteger(rewardPercent) || rewardPercent < 1 || rewardPercent > 100) return null;
  return { requiredVisits, rewardPercent };
}

export async function joinClub(uid: string, name: string) {
  if (!db || auth?.currentUser?.uid !== uid) throw new Error('Sesión cerrada');
  const account = doc(db, 'loyaltyAccounts', uid);
  const program = doc(db, 'loyaltyPrograms', 'default');
  const cycleId = 'cycle_' + crypto.randomUUID();
  const token = newQrToken();
  return runTransaction(db, async transaction => {
    if ((await transaction.get(account)).exists()) return false;
    const settings = (await transaction.get(program)).data();
    if (settings?.active === false) throw new Error(CLUB_PROGRAM_PAUSED);
    const currentProgram = readClubProgram(settings);
    if (!currentProgram) throw new Error(CLUB_PROGRAM_UNAVAILABLE);
    const { requiredVisits, rewardPercent } = currentProgram;
    const now = serverTimestamp();
    transaction.set(account, {
      clientId: uid, clientName: name, qrToken: token, completedVisits: 0, requiredVisits, rewardPercent,
      activeCycleId: cycleId, availableRewardId: null, lastVisitAt: null, lastVisitBy: null,
      lastTransactionId: null, lastRedemptionId: null, createdAt: now, updatedAt: now,
    });
    transaction.set(doc(account, 'cycles', cycleId), {
      cycleId, clientId: uid, status: 'ACTIVE', completedVisits: 0, requiredVisits, createdAt: now, updatedAt: now,
    });
    return true;
  });
}
