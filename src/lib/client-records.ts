import type { User } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { collection, db, getDocsFromServer, limit, orderBy, query, startAfter } from './firestore';
import { assertSession, haircutRequest, parseHaircut } from './haircuts';

export type RecordClient = { id: string; name: string };
type DirectoryPage = { clients: RecordClient[]; next: string | null; canDelete: boolean };
export type RecordDirectory = { clients: RecordClient[]; canDelete: boolean };
export type RecordCursor = QueryDocumentSnapshot<DocumentData>;

export async function readRecordDirectory(user: User, signal: AbortSignal): Promise<RecordDirectory> {
  const clients = new Map<string, RecordClient>();
  const seen = new Set<string>();
  let after: string | undefined;
  let canDelete = true;
  do {
    signal.throwIfAborted();
    const page: DirectoryPage = await haircutRequest(user, 'expedientes/clients', { after }, signal);
    canDelete = canDelete && page.canDelete === true;
    for (const client of page.clients) {
      clients.set(client.id, { id: client.id, name: client.name.trim() || 'Cliente sin nombre' });
    }
    after = page.next ?? undefined;
    if (after) {
      if (seen.has(after)) throw new Error('No pudimos completar el directorio de clientes.');
      seen.add(after);
    }
  } while (after);
  return { clients: [...clients.values()].sort((a, b) => a.name.localeCompare(b.name, 'es')), canDelete };
}

const pageSize = 30;

export async function readRecordPhotos(user: User, clientId: string, after?: RecordCursor) {
  await assertSession(user);
  if (!db) throw new Error('No pudimos conectar con el historial.');
  const history = query(collection(db, 'users', clientId, 'haircuts'), orderBy('createdAt', 'desc'), limit(pageSize));
  const snapshot = await getDocsFromServer(after ? query(history, startAfter(after)) : history);
  await assertSession(user);
  return {
    photos: snapshot.docs.flatMap(row => parseHaircut(row.id, row.data()) ?? []),
    cursor: snapshot.size === pageSize ? snapshot.docs.at(-1) : undefined,
  };
}
