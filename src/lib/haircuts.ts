import type { User } from 'firebase/auth';
import type { Haircut } from './haircut-weeks';

type Receipt = { uploadId: string; publicId: string; version: number; signature: string };
export type PendingHaircut = { id: string; image: Blob; receipt?: Receipt };
type UploadAuthorization = { cloudName: string; apiKey: string; signature: string; params: Record<string, string | number | boolean> };
const local = import.meta.env.DEV && import.meta.env.PUBLIC_USE_EMULATORS === 'true';
const base = local ? 'http://127.0.0.1:4015' : 'https://microservicio-render.onrender.com';

export function parseHaircut(id: string, data: Record<string, unknown>): Haircut | undefined {
  if (typeof data.imageUrl !== 'string') return;
  try {
    const url = new URL(data.imageUrl);
    if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') return;
    const created = data.createdAt as { toMillis?: () => number } | undefined;
    return { id, imageUrl: url.href, createdAt: created?.toMillis?.() ?? 0 };
  } catch {
    return;
  }
}

export async function assertSession(user: User) {
  const { auth } = await import('./firebase');
  if (auth?.currentUser?.uid !== user.uid) throw new Error('Tu sesión cambió. Inicia sesión para continuar.');
}

export async function haircutRequest<T>(user: User, path: string, body: object, signal?: AbortSignal): Promise<T> {
  const token = await user.getIdToken();
  await assertSession(user);
  const timeout = AbortSignal.timeout(90_000);
  const response = await fetch(base + '/api/' + path, {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  }).catch(() => { throw new Error('Se interrumpió la conexión. Inténtalo de nuevo.'); });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'No pudimos completar la solicitud.');
  return result as T;
}

export async function saveHaircut(user: User, photo: PendingHaircut, setProgress: (value: string) => void) {
  if (!photo.receipt) {
    setProgress('Preparando la subida…');
    const authorization = await haircutRequest<UploadAuthorization>(user, 'media/upload-signature', { purpose: 'haircut', uploadId: photo.id });
    const expectedId = `guerrero/users/${user.uid}/haircut/${photo.id}`;
    if (!/^[\w-]+$/.test(authorization.cloudName) || authorization.params?.public_id !== expectedId) {
      throw new Error('No pudimos verificar la autorización de la foto.');
    }
    const body = new FormData();
    body.set('api_key', authorization.apiKey);
    body.set('signature', authorization.signature);
    for (const [key, value] of Object.entries(authorization.params)) body.set(key, String(value));
    body.set('file', photo.image, photo.id + '.jpg');
    await assertSession(user);
    setProgress('Subiendo foto…');
    const upload = await fetch(`https://api.cloudinary.com/v1_1/${authorization.cloudName}/image/upload`, {
      method: 'POST', body, signal: AbortSignal.timeout(90_000),
    }).catch(() => { throw new Error('No pudimos confirmar la subida. Inténtalo de nuevo.'); });
    const result = await upload.json().catch(() => null);
    if (!upload.ok || result?.public_id !== expectedId || !Number.isSafeInteger(result.version) ||
      !/^[a-f0-9]{40}$/i.test(result.signature ?? '')) throw new Error('No pudimos confirmar la subida de la foto.');
    photo.receipt = { uploadId: photo.id, publicId: result.public_id, version: result.version, signature: result.signature };
  }
  setProgress('Guardando en Mis cortes…');
  return haircutRequest<Haircut>(user, 'haircuts', photo.receipt);
}

export async function deleteHaircut(user: User, id: string, clientId?: string) {
  const result = await haircutRequest<{ success: boolean }>(user, 'haircuts/delete', { haircutId: id, clientId });
  if (result.success !== true) throw new Error('No pudimos confirmar el borrado.');
}

export async function setHaircutPublished(user: User, photo: Haircut, name: string, published: boolean) {
  const { db, doc, deleteDoc, getDoc, setDoc, serverTimestamp } = await import('./firestore');
  await assertSession(user);
  if (!db) throw new Error('No pudimos conectar con el historial.');
  const post = doc(db, 'wall_posts', user.uid + '_' + photo.id);
  if (published) {
    if ((await getDoc(post)).exists()) return;
    await assertSession(user);
    await setDoc(post, { userId: user.uid, userName: name.slice(0, 120), haircutId: photo.id, imageUrl: photo.imageUrl, createdAt: serverTimestamp() });
  } else {
    await deleteDoc(post);
  }
}
