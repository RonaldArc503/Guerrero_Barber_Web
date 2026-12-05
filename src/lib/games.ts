const useEmulators = import.meta.env?.DEV && import.meta.env.PUBLIC_USE_EMULATORS === 'true';
const base = (import.meta.env?.PUBLIC_GAMES_API_URL ||
  (useEmulators ? 'http://127.0.0.1:4015' : import.meta.env?.DEV ? '' : 'https://microservicio-render.onrender.com')).replace(/\/$/, '');
export const wheelSectors = 6;
export const participationPaused = 'La participación en Games está pausada.';

export function wheelAngle(prize: number, sectors = wheelSectors) {
  return (360 - prize * (360 / sectors)) % 360;
}

export function monthLabel(month: string) {
  return new Intl.DateTimeFormat('es-SV', { timeZone: 'UTC', year: 'numeric', month: 'long' })
    .format(new Date(month + '-01T00:00:00Z'));
}

export interface RouletteSettings {
  active: boolean;
  day: string;
  revision: string | null;
  prizes: { short: string; label: string }[];
  round?: ListWheel | null;
  participationEnabled?: boolean;
  dailyLimit: number;
}

export interface ListWheel {
  roundId: string;
  participants: string[];
  winningSpins: number[];
  draws: { index: number; rank: number }[];
}

export interface Spin {
  index: number;
  label: string;
  revision: string;
}

export interface RouletteSpinState {
  day: string;
  dailyLimit: number;
  remaining: number;
  result: Spin | null;
  results: Spin[];
}

export interface RaffleSettings {
  active: boolean;
  title: string;
  prize: string;
  revision: string | null;
  month: string;
  currentMonth: string;
  winner: string | null;
  participationEnabled?: boolean;
}

export class GameRequestError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function gameRequest<T>(path: string, data?: object): Promise<T> {
  const init: RequestInit = { signal: AbortSignal.timeout(12000) };
  if (data) {
    const { auth } = await import('./firebase');
    const token = await auth?.currentUser?.getIdToken();
    if (!token) throw new GameRequestError('Inicia sesión para continuar.', 401);
    Object.assign(init, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(data)
    });
  }
  // The same-origin proxy passes through Astro's trailing slash check.
  const endpoint = base ? path : path.replace(/\/?(\?|$)/, '/$1');
  const response = await fetch(base + '/api/games/' + endpoint, init).catch(() => {
    throw new Error('No pudimos conectar con Games. Inténtalo de nuevo.');
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const unavailable = !data || response.status >= 500 || !result;
    throw new GameRequestError(unavailable ? 'Games no está disponible en este momento.' :
      result.error || 'No se pudo completar la operación.', response.status);
  }
  return result as T;
}

export async function watchGameSession(
  root: HTMLElement,
  update: (uid: string | null) => void
) {
  const { auth, onAuthStateChanged } = await import('./firebase');
  if (!root.isConnected) return;
  if (!auth) { update(null); return; }
  const stop = onAuthStateChanged(auth, user => { if (root.isConnected) update(user?.uid ?? null); }, () => update(null));
  document.addEventListener('astro:before-swap', stop, { once: true });
}
