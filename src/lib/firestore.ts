import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import type { FirestoreError, SnapshotMetadata, Unsubscribe } from 'firebase/firestore';
import { app, local } from './firebase';

export const db = app ? getFirestore(app) : null;

if (local && db) connectFirestoreEmulator(db, '127.0.0.1', 8280);

export { arrayRemove, arrayUnion, collection, collectionGroup, deleteDoc, doc, endAt, getDoc, getDocs, getDocsFromServer, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter, updateDoc, where } from 'firebase/firestore';

export function listenWithRetry<T extends { metadata: SnapshotMetadata }>(
  listen: (next: (snapshot: T) => void, fail: (error: FirestoreError) => void) => Unsubscribe,
  next: (snapshot: T) => void,
  fail: (error: FirestoreError, previousFailures: number) => void,
  keepTrying?: () => boolean,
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
    }, error => {
      disconnected = true;
      fail(error, failures);
      // Firestore stops delivering updates after it calls the listener's error handler.
      const quickRetry = failures < 3;
      if (quickRetry || keepTrying?.()) {
        const delay = 1000 * 2 ** Math.min(failures, 4);
        failures += 1;
        timer = window.setTimeout(() => {
          if (quickRetry || keepTrying?.()) start();
        }, delay);
      }
    });
  }

  function retry() {
    failures = 0;
    start();
  }

  function reconnect() {
    if (disconnected && !document.hidden && navigator.onLine) retry();
  }

  window.addEventListener('online', reconnect);
  document.addEventListener('visibilitychange', reconnect);
  start();
  return {
    retry,
    stop() {
      window.removeEventListener('online', reconnect);
      document.removeEventListener('visibilitychange', reconnect);
      window.clearTimeout(timer);
      unsubscribe?.();
    },
  };
}
