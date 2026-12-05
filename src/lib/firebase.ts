import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';

export const local = import.meta.env.DEV && import.meta.env.PUBLIC_USE_EMULATORS === 'true';
const config = local ? {
  apiKey: 'demo-guerrero-web',
  authDomain: 'demo-guerrero-web.firebaseapp.com',
  projectId: 'demo-guerrero-web',
  appId: '1:123:web:guerrero',
} : {
  apiKey: import.meta.env.PUBLIC_FIREBASE_API_KEY,
  authDomain: import.meta.env.PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.PUBLIC_FIREBASE_PROJECT_ID,
  appId: import.meta.env.PUBLIC_FIREBASE_APP_ID,
};

export const configured = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
export const app = typeof window === 'undefined' || !configured ? null : initializeApp(config);
export const auth = app ? getAuth(app) : null;

if (local && auth) connectAuthEmulator(auth, 'http://127.0.0.1:9259', { disableWarnings: true });

export { createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from 'firebase/auth';
export { GoogleAuthProvider, linkWithPopup, signInWithPopup } from 'firebase/auth';
