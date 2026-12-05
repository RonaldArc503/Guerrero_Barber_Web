import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { app, local } from './firebase';

export const db = app ? getFirestore(app) : null;

if (local && db) connectFirestoreEmulator(db, '127.0.0.1', 8280);

export { arrayRemove, arrayUnion, collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, startAfter, updateDoc, where } from 'firebase/firestore';
