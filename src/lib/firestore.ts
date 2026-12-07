import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import type { SnapshotMetadata, Unsubscribe } from 'firebase/firestore';
import { app, local } from './firebase';

export const db = app ? getFirestore(app) : null;

if (local && db) connectFirestoreEmulator(db, '127.0.0.1', 8280);

export { arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, updateDoc, where } from 'firebase/firestore';

export function listenWithRetry<T extends { metadata: SnapshotMetadata }>(
  listen: (next: (snapshot: T) => void, fail: () => void) => Unsubscribe,
  next: (snapshot: T) => void,
  fail: () => void,
) {
  let unsubscribe: Unsubscribe | undefined;
  let timer: number | undefined;
  let failures = 0;
  let disconnected = false;

  function start() {
    window.clearTimeout(timer);
    unsubscribe?.();
    unsubscribe = listen(snapshot => {
      if (disconnected && snapshot.metadata.fromCache) return;
      if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) {
        failures = 0;
        disconnected = false;
      }
      next(snapshot);
    }, () => {
      disconnected = true;
      fail();
      // Firestore stops delivering updates after it calls the listener's error handler.
      if (failures < 3) {
        timer = window.setTimeout(start, 1000 * 2 ** failures);
        failures++;
      }
    });
  }

  function retry() {
    failures = 0;
    start();
  }

  function reconnect() {
    if (disconnected) retry();
  }

  window.addEventListener('online', reconnect);
  start();
  return {
    retry,
    stop() {
      window.removeEventListener('online', reconnect);
      window.clearTimeout(timer);
      unsubscribe?.();
    },
  };
}
