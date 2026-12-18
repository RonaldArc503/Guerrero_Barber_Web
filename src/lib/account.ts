import { useSyncExternalStore } from 'react';
import type { User } from 'firebase/auth';
import type { DocumentSnapshot } from 'firebase/firestore';

export interface Profile {
  name: string;
  email: string;
  role: string;
  active: boolean;
  favorites: string[];
}

type Session = { user: User | null; profile: Profile | null; loading: boolean; error: string };

const initialSession: Session = { user: null, profile: null, loading: true, error: '' };
let session = initialSession;
let started = false;
let retryProfile: (() => void) | undefined;
const listeners = new Set<() => void>();

function publish(next: Session) {
  session = next;
  document.documentElement.toggleAttribute('data-active-account', Boolean(next.user));
  listeners.forEach(listener => listener());
}

async function observeSession() {
  const { auth, onAuthStateChanged } = await import('./firebase');
  if (!auth) {
    publish({ ...initialSession, loading: false, error: 'La conexión con Firebase aún no está configurada.' });
    return;
  }
  const firebaseAuth = auth;
  let stopProfile: (() => void) | undefined;
  let generation = 0;

  async function observeProfile(user: User, current: number) {
    const isCurrent = () => current === generation && firebaseAuth.currentUser?.uid === user.uid;
    let refreshedToken = false;
    retryProfile = undefined;
    function onFailure() {
      if (isCurrent()) publish({ user, profile: null, loading: false, error: 'No pudimos leer tu perfil.' });
    }
    try {
      const { db, doc, listenWithRetry, onSnapshot } = await import('./firestore');
      if (!isCurrent()) return;
      if (!db) throw new Error('Firestore no disponible');
      const profileRef = doc(db, 'users', user.uid);
      const watcher = listenWithRetry<DocumentSnapshot>((next, fail) =>
        onSnapshot(profileRef, { includeMetadataChanges: true }, next, fail), snapshot => {
        if (!isCurrent() || snapshot.metadata.hasPendingWrites) return;
        if (!snapshot.metadata.fromCache) refreshedToken = false;
        const row = snapshot.data();
        if (!row && snapshot.metadata.fromCache) {
          if (!session.profile && !session.error) {
            publish({ user, profile: null, loading: false, error: 'Esperando conexión para consultar tu perfil.' });
          }
          return;
        }
        const profile: Profile | null = row ? {
          name: typeof row.name === 'string' && row.name.trim() ? row.name : user.displayName || 'Cliente',
          email: user.email || '',
          role: typeof row.role === 'string' ? row.role.toLowerCase().trim() : '',
          active: row.status === undefined || row.status === 'ACTIVE' || row.status === 'active',
          favorites: Array.isArray(row.favoritePhotoIds) ? row.favoritePhotoIds.filter((id: unknown): id is string => typeof id === 'string') : [],
        } : null;
        publish({ user, profile, loading: false, error: '' });
      }, (error, previousFailures) => {
        if (!isCurrent()) return;
        const accessFailed = error.code === 'permission-denied' || error.code === 'unauthenticated';
        if (accessFailed && !refreshedToken) {
          refreshedToken = true;
          void user.getIdToken(true).catch(() => {});
        }
        if (accessFailed && session.profile) {
          publish({ user, profile: null, loading: true, error: '' });
        }
        if (previousFailures >= 2 && !session.profile) onFailure();
      }, () => isCurrent() && listeners.size > 0 && !document.hidden && navigator.onLine);
      retryProfile = watcher.retry;
      stopProfile = () => { retryProfile = undefined; watcher.stop(); };
    } catch {
      if (isCurrent()) retryProfile = () => { void observeProfile(user, current); };
      onFailure();
    }
  }

  const stopAuth = onAuthStateChanged(firebaseAuth, user => {
    stopProfile?.();
    stopProfile = undefined;
    retryProfile = undefined;
    const current = ++generation;
    publish({ user, profile: null, loading: Boolean(user), error: '' });
    if (user) void observeProfile(user, current);
  }, () => {
    stopProfile?.();
    retryProfile = undefined;
    generation++;
    publish({ ...initialSession, loading: false, error: 'No pudimos comprobar tu sesión.' });
  });

  import.meta.hot?.dispose(() => { generation++; stopAuth(); stopProfile?.(); });
}

function subscribe(listener: () => void) {
  const wasUnused = listeners.size === 0;
  listeners.add(listener);
  if (!started) {
    started = true;
    void observeSession().catch(() => publish({ ...initialSession, loading: false, error: 'No pudimos comprobar tu sesión.' }));
  } else if (wasUnused && session.error) {
    retryProfile?.();
  }
  return () => { listeners.delete(listener); };
}

const getSession = () => session;
const getServerSession = () => initialSession;

export function useAccount() {
  return useSyncExternalStore(subscribe, getSession, getServerSession);
}

export function retryAccountProfile() {
  retryProfile?.();
}

export async function saveFavorite(uid: string, key: string, selected: boolean) {
  const [{ auth }, { db, arrayRemove, arrayUnion, doc, updateDoc }] = await Promise.all([import('./firebase'), import('./firestore')]);
  if (!db || auth?.currentUser?.uid !== uid) throw new Error('Sesión cerrada');
  await updateDoc(doc(db, 'users', uid), { favoritePhotoIds: selected ? arrayUnion(key) : arrayRemove(key) });
}

export async function createProfile(user: User, name: string) {
  const [{ auth }, { db, doc, runTransaction, serverTimestamp }] = await Promise.all([import('./firebase'), import('./firestore')]);
  if (!db || auth?.currentUser?.uid !== user.uid) throw new Error('Sesión cerrada');
  const target = doc(db, 'users', user.uid);
  await runTransaction(db, async transaction => {
    if ((await transaction.get(target)).exists()) return;
    transaction.set(target, { uid: user.uid, email: user.email || '', name, role: 'client', status: 'ACTIVE', createdAt: serverTimestamp() });
  });
}

export function authError(error: unknown, fallback: string) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password': return 'El correo o la contraseña no coinciden.';
    case 'auth/email-already-in-use': return 'Ya existe una cuenta con este correo.';
    case 'auth/account-exists-with-different-credential': return 'Ya tienes una cuenta con este correo. Entra con tu método habitual y elige Vincular Google en Mi cuenta.';
    case 'auth/credential-already-in-use': return 'Esta cuenta de Google ya está vinculada a otra cuenta de Guerrero.';
    case 'auth/provider-already-linked': return 'Tu cuenta ya tiene Google vinculado.';
    case 'auth/popup-blocked': return 'Permite las ventanas emergentes de este sitio para continuar con Google.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request': return 'El acceso con Google se interrumpió. Vuelve a pulsar Continuar con Google.';
    case 'auth/unauthorized-domain': return 'Google aún no está habilitado para esta dirección web.';
    case 'auth/weak-password': return 'Usa una contraseña de al menos seis caracteres.';
    case 'auth/invalid-email': return 'Escribe un correo válido.';
    case 'auth/user-disabled': return 'Esta cuenta está desactivada.';
    case 'auth/too-many-requests': return 'Has hecho varios intentos. Intenta de nuevo más tarde.';
    case 'auth/network-request-failed': return 'Revisa tu conexión e inténtalo de nuevo.';
    default: return fallback;
  }
}

export function returnPath(value: string | null) {
  try {
    const path = new URL(value || '/cuenta/', window.location.origin);
    if (path.origin === window.location.origin &&
      ['/galeria/', '/servicios/', '/lealtad/', '/cuenta/', '/mis-cortes/', '/expedientes/', '/games/ruleta/', '/games/sorteos/'].includes(path.pathname)) {
      return path.pathname + path.search + path.hash;
    }
  } catch {
    // An invalid URL falls back to the account page.
  }
  return '/cuenta/';
}

export function accountHref(path: string) {
  return '/cuenta/?volver=' + encodeURIComponent(path);
}
