import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth } from './firebase';
import { db } from './firestore';

export function newQrToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export const qrPayload = (token: string) => 'GBL1:' + token;

export async function joinClub(uid: string, name: string) {
  if (!db || auth?.currentUser?.uid !== uid) throw new Error('Sesión cerrada');
  const account = doc(db, 'loyaltyAccounts', uid);
  const program = doc(db, 'loyaltyPrograms', 'default');
  const cycleId = 'cycle_' + crypto.randomUUID();
  const token = newQrToken();
  return runTransaction(db, async transaction => {
    if ((await transaction.get(account)).exists()) return;
    const settings = (await transaction.get(program)).data();
    if (settings?.active === false) throw new Error('El Club está pausado.');
    const requiredVisits = settings?.requiredVisits ?? 7;
    const rewardPercent = settings?.rewardPercent ?? 100;
    const now = serverTimestamp();
    if (!settings) {
      transaction.set(program, {
        id: 'default', active: true, requiredVisits, rewardPercent, rewardType: 'PERCENT_DISCOUNT',
        maxEarnsPerDay: 1, createdAt: now, updatedAt: now,
      });
    }
    transaction.set(account, {
      clientId: uid, clientName: name, qrToken: token, completedVisits: 0, requiredVisits, rewardPercent,
      activeCycleId: cycleId, availableRewardId: null, lastVisitAt: null, lastVisitBy: null,
      lastTransactionId: null, lastRedemptionId: null, createdAt: now, updatedAt: now,
    });
    transaction.set(doc(account, 'cycles', cycleId), {
      cycleId, clientId: uid, status: 'ACTIVE', completedVisits: 0, requiredVisits, createdAt: now, updatedAt: now,
    });
  });
}
