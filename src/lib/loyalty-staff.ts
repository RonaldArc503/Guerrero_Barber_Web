import type { User } from 'firebase/auth';
import { Timestamp, type DocumentData, type QueryDocumentSnapshot } from 'firebase/firestore';
import { auth } from './firebase';
import { collection, collectionGroup, db, doc, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, where } from './firestore';
import { readClubProgram } from './loyalty';
import { serviceFromDocument } from './catalog';
import { registeredLoyaltyVisitToday } from './loyalty-qr';
import { loyaltyStaffRole } from './loyalty-access';

function readClient(id: string, row: DocumentData) {
  return {
    id,
    name: typeof row.clientName === 'string' && row.clientName.trim() ? row.clientName : 'Cliente',
    progress: Number(row.completedVisits ?? 0),
    required: Number(row.requiredVisits),
    rewardPending: row.availableRewardId != null,
    rewardId: typeof row.availableRewardId === 'string' && /^[^/]+$/.test(row.availableRewardId)
      ? row.availableRewardId : undefined,
    rewardPercent: Number(row.rewardPercent) || null,
    lastVisit: row.lastVisitAt?.toMillis?.() ?? null,
  };
}

export type LoyaltyClient = ReturnType<typeof readClient>;

export class VisitAlreadyRegistered extends Error {
  constructor(readonly lastVisit: number) {
    super('Visita ya registrada hoy.');
  }
}

export async function readVerifiedScans(uid: string, after?: QueryDocumentSnapshot) {
  if (!db || auth?.currentUser?.uid !== uid) throw new Error('La sesión cambió.');
  const pageSize = 25;
  const snapshot = await getDocsFromServer(query(
    collectionGroup(db, 'transactions'),
    where('barberId', '==', uid),
    where('type', 'in', ['EARN', 'REWARD_REDEEMED']),
    where('source', '==', 'QR_SCAN'),
    orderBy('createdAt', 'desc'),
    ...(after ? [startAfter(after)] : []),
    limit(pageSize),
  ));
  if (auth?.currentUser?.uid !== uid) throw new Error('La sesión cambió.');
  return {
    entries: snapshot.docs
      .filter(doc => /^loyaltyAccounts\/[^/]+\/transactions\/[^/]+$/.test(doc.ref.path))
      .map(doc => {
        const row = doc.data();
        return {
          id: doc.ref.path,
          clientName: typeof row.clientName === 'string' && row.clientName.trim() ? row.clientName : 'Cliente',
          serviceName: typeof row.serviceName === 'string' && row.serviceName.trim() ? row.serviceName : undefined,
          redeemed: row.type === 'REWARD_REDEEMED',
          date: row.createdAt instanceof Timestamp ? row.createdAt.toDate() : undefined,
        };
      }),
    next: snapshot.size === pageSize ? snapshot.docs.at(-1) : undefined,
  };
}

function requireStaffRole(uid: string, profile: DocumentData | undefined) {
  const role = loyaltyStaffRole(profile?.role);
  if (auth?.currentUser?.uid !== uid || !role ||
    (profile?.status !== undefined && profile.status !== 'ACTIVE' && profile.status !== 'active')) {
    throw new Error('Se necesita una cuenta activa de barbero o administrador.');
  }
  return role.toUpperCase();
}

export async function lookupLoyaltyClient(token: string) {
  if (!db || !auth?.currentUser) throw new Error('Inicia sesión para escanear el QR.');
  const found = await getDocsFromServer(query(collection(db, 'loyaltyAccounts'), where('qrToken', '==', token), limit(1)));
  const account = found.docs[0];
  if (!account) throw new Error('No encontramos un cliente con ese QR.');
  return readClient(account.id, account.data());
}

export async function registerLoyaltyVisit(staff: User, staffName: string, clientId: string, token: string, serviceId: string) {
  if (!db || auth?.currentUser?.uid !== staff.uid) throw new Error('Tu sesión cambió. Inicia sesión para continuar.');
  const accountRef = doc(db, 'loyaltyAccounts', clientId);
  const serviceRef = doc(db, 'services', serviceId);
  const programRef = doc(db, 'loyaltyPrograms', 'default');
  const staffRef = doc(db, 'users', staff.uid);
  const earn = doc(collection(accountRef, 'transactions'));
  const unlock = doc(collection(accountRef, 'transactions'));
  const reward = doc(collection(accountRef, 'rewards'));

  return runTransaction(db, async tx => {
    const [accountDoc, serviceDoc, programDoc, staffDoc] = await Promise.all([
      tx.get(accountRef), tx.get(serviceRef), tx.get(programRef), tx.get(staffRef),
    ]);
    const role = requireStaffRole(staff.uid, staffDoc.data());
    const account = accountDoc.data();
    if (!account || account.qrToken !== token) throw new Error('El QR del cliente cambió. Vuelve a escanearlo.');
    const service = serviceFromDocument(serviceId, serviceDoc.data());
    if (!service) throw new Error('El servicio ya no está disponible. Selecciona otro.');
    const program = programDoc.data();
    const settings = readClubProgram(program);
    if (program?.active !== true || !settings) throw new Error('El programa de Lealtad no está disponible.');

    const client = readClient(clientId, account);
    if (client.rewardPending || client.progress >= settings.requiredVisits) throw new Error('El cliente tiene una recompensa pendiente.');
    if (client.lastVisit !== null && registeredLoyaltyVisitToday(client.lastVisit)) {
      throw new VisitAlreadyRegistered(client.lastVisit);
    }
    const cycleId = account.activeCycleId;
    if (!Number.isSafeInteger(client.progress) || client.progress < 0 || typeof cycleId !== 'string' || !cycleId) {
      throw new Error('No pudimos comprobar el ciclo de Lealtad del cliente.');
    }

    const next = client.progress + 1;
    const unlocked = next === settings.requiredVisits;
    const now = serverTimestamp();
    const audit = { clientId, clientName: client.name, loyaltyCycleId: cycleId, createdAt: now };
    tx.set(earn, {
      ...audit, transactionId: earn.id, barberId: staff.uid, barberName: staffName, barberRole: role,
      serviceId, serviceName: service.name, type: 'EARN', visits: 1, source: 'QR_SCAN',
    });
    tx.update(doc(accountRef, 'cycles', cycleId), {
      completedVisits: next, updatedAt: now,
      ...(unlocked ? { status: 'COMPLETED', completedAt: now } : {}),
    });
    if (unlocked) {
      const title = settings.rewardPercent === 100 ? 'Corte Gratis' : `${settings.rewardPercent}% de descuento`;
      tx.set(reward, {
        rewardId: reward.id, clientId, status: 'AVAILABLE', discountPercent: settings.rewardPercent,
        title, loyaltyCycleId: cycleId, unlockedByTransactionId: earn.id, createdAt: now, updatedAt: now,
      });
      tx.set(unlock, {
        ...audit, transactionId: unlock.id, rewardId: reward.id, type: 'REWARD_UNLOCKED',
        visits: 0, serviceName: title, source: 'SYSTEM',
      });
    }
    tx.update(accountRef, {
      completedVisits: next, requiredVisits: settings.requiredVisits, rewardPercent: settings.rewardPercent,
      lastVisitAt: now, lastVisitBy: staff.uid, lastTransactionId: earn.id, updatedAt: now,
      ...(unlocked ? { availableRewardId: reward.id, activeCycleId: null } : {}),
    });
    return { ...client, progress: next, required: settings.requiredVisits, rewardPending: unlocked };
  });
}

export async function redeemLoyaltyReward(staff: User, staffName: string, clientId: string, token: string, rewardId: string) {
  if (!db || auth?.currentUser?.uid !== staff.uid) throw new Error('Tu sesión cambió. Inicia sesión para continuar.');
  const account = doc(db, 'loyaltyAccounts', clientId);
  const reward = doc(account, 'rewards', rewardId);
  const program = doc(db, 'loyaltyPrograms', 'default');
  const staffProfile = doc(db, 'users', staff.uid);
  const movement = doc(collection(account, 'transactions'));
  const cycle = doc(collection(account, 'cycles'));

  return runTransaction(db, async tx => {
    const [accountDoc, rewardDoc, programDoc, staffDoc] = await Promise.all([
      tx.get(account), tx.get(reward), tx.get(program), tx.get(staffProfile),
    ]);
    const role = requireStaffRole(staff.uid, staffDoc.data());
    const customer = accountDoc.data();
    const prize = rewardDoc.data();
    if (!customer || customer.qrToken !== token) throw new Error('El QR del cliente cambió. Vuelve a escanearlo.');
    if (customer.availableRewardId !== rewardId || prize?.status !== 'AVAILABLE') {
      throw new Error('El premio ya no está disponible. Vuelve a escanear el QR.');
    }
    const settings = readClubProgram(programDoc.data());
    if (!settings) throw new Error('No pudimos preparar la tarjeta nueva. Intenta de nuevo.');

    const client = readClient(clientId, customer);
    const now = serverTimestamp();
    tx.update(reward, { status: 'REDEEMED', redeemedBy: staff.uid, redeemedAt: now, updatedAt: now });
    tx.set(movement, {
      transactionId: movement.id, clientId, clientName: client.name,
      barberId: staff.uid, barberName: staffName, barberRole: role,
      type: 'REWARD_REDEEMED', visits: 0, serviceName: prize.title || 'Recompensa de Lealtad',
      loyaltyCycleId: prize.loyaltyCycleId ?? null, rewardId, source: 'QR_SCAN', createdAt: now,
    });
    tx.set(cycle, {
      cycleId: cycle.id, clientId, status: 'ACTIVE', completedVisits: 0,
      requiredVisits: settings.requiredVisits, createdAt: now, updatedAt: now,
    });
    tx.update(account, {
      completedVisits: 0, requiredVisits: settings.requiredVisits, rewardPercent: settings.rewardPercent,
      activeCycleId: cycle.id, availableRewardId: null, lastRedemptionId: movement.id, updatedAt: now,
    });
    return { ...client, progress: 0, required: settings.requiredVisits, rewardPending: false, rewardId: undefined };
  });
}
