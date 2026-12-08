export interface Photo {
  id: string;
  category: string;
  title: string;
  imageUrl: string;
  createdAt: number;
}

export interface Service {
  id: string;
  name: string;
  description: string;
  price: number;
  durationMinutes: number;
  category?: keyof typeof serviceCategories;
}

export const categories: Record<string, string> = {
  hombre: 'Hombre',
  mis_cortes: 'Barbería',
  ninos: 'Niños',
  rayas: 'Diseños',
  mujer: 'Mujer',
  destacados_mundial: 'Destacados',
  mundial: 'Mundial',
  antes_despues: 'Antes/Después',
  el_muro: 'El Muro',
};

const serviceCategories = {
  cortes: 'Cortes',
  barba_rostro: 'Barba y rostro',
  tratamientos: 'Tratamientos',
  otros: 'Otros servicios',
} as const;
export const serviceSections = Object.values(serviceCategories);
export const PUBLISHED_SERVICES = 'https://microservicio-render.onrender.com/api/services';

export const categoryName = (category: string) => Object.hasOwn(categories, category)
  ? categories[category]
  : category.replaceAll('_', ' ');

export const photoKey = (photo: Photo) => photo.category + ':' + photo.id;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function assertCompleteCatalog(value: unknown) {
  const { photos, incomplete } = record(value);
  if (!Array.isArray(photos) || incomplete !== false) {
    throw new Error('El catálogo de galería está incompleto. Reintenta cuando ambas fuentes estén disponibles.');
  }
}

export function parsePhoto(id: string, category: string, value: unknown, cloud = ''): Photo | undefined {
  const row = record(value);
  if (!id || !category || row.active === false || typeof row.imageUrl !== 'string') return;
  try {
    const url = new URL(row.imageUrl);
    if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') return;
    if (cloud && !url.pathname.startsWith('/' + cloud + '/image/upload/')) return;
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const createdAt = typeof row.createdAt === 'number' && Number.isFinite(row.createdAt) ? row.createdAt : 0;
    return { id, category, title: title || categoryName(category), imageUrl: url.href, createdAt };
  } catch {
    return;
  }
}

export const LEGACY_CATALOG = 'https://forgedream-default-rtdb.firebaseio.com/photos.json';
export const PUBLISHED_CATALOG = 'https://microservicio-render.onrender.com/api/gallery';

export function legacyPhotos(json: unknown) {
  return Object.entries(record(json)).filter(([category]) => category !== 'el_muro').flatMap(([category, rows]) =>
    Object.entries(record(rows)).flatMap(([id, row]) => {
      const photo = parsePhoto(id, category, row, 'drz8epbgr');
      return photo ? [photo] : [];
    })
  );
}

const photoId = /^[a-f0-9]{32}$/;

export function publishedPage(json: unknown) {
  const page = record(json);
  if (!Array.isArray(page.rows) || !(page.next === null || (typeof page.next === 'string' && photoId.test(page.next)))) {
    throw new Error('Página de galería inválida');
  }
  const photos = page.rows.flatMap((row: unknown) => {
    const { id, category } = record(row);
    if (typeof id !== 'string' || !photoId.test(id) || typeof category !== 'string' || category === 'el_muro') return [];
    const photo = parsePhoto('gb_' + id, category, row, 'x5mkmw7u');
    return photo ? [photo] : [];
  });
  return { photos, next: page.next };
}

export async function fetchPublishedPhotos(timeout: number) {
  const photos: Photo[] = [];
  const visited = new Set<string>();
  let cursor: string | null = null;
  do {
    const url: string = PUBLISHED_CATALOG + (cursor ? '?after=' + encodeURIComponent(cursor) : '');
    const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const page = publishedPage(await response.json());
    photos.push(...page.photos);
    cursor = page.next;
    if (cursor) {
      if (visited.has(cursor)) throw new Error('Galería devolvió una página repetida');
      visited.add(cursor);
    }
  } while (cursor);
  return photos;
}

export function mergePhotos(...groups: Photo[][]) {
  return Array.from(new Map(groups.flat().map(photo => [photoKey(photo), photo])).values())
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function serviceFromDocument(id: string, value: unknown): Service | undefined {
  const row = record(value);
  if (row.active !== true || typeof row.name !== 'string' || !row.name.trim() ||
    typeof row.price !== 'number' || !Number.isFinite(row.price) || row.price < 0) return;
  return {
    id, name: row.name.trim(), price: row.price,
    ...(isServiceCategory(row.category) && { category: row.category }),
    description: typeof row.description === 'string' ? row.description.trim() : '',
    durationMinutes: typeof row.durationMinutes === 'number' && row.durationMinutes > 0 ? row.durationMinutes : 0,
  };
}

function isServiceCategory(value: unknown): value is keyof typeof serviceCategories {
  return typeof value === 'string' && Object.hasOwn(serviceCategories, value);
}

export function publishedServices(value: unknown): Service[] {
  const { services } = record(value);
  if (!Array.isArray(services)) throw new Error('Catálogo de servicios inválido');
  return services.flatMap((value: unknown) => {
    const row = record(value);
    if (typeof row.id !== 'string' || !row.id) return [];
    return serviceFromDocument(row.id, { ...row, active: true }) ?? [];
  });
}

export function serviceSection(name: string, category?: Service['category']): typeof serviceSections[number] {
  if (category) return serviceCategories[category];
  const words = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[a-z]+/g) ?? [];
  if (words.some(word => /^(barba|cejas|mascarilla|facial|afeitado|rostro)$/.test(word))) return 'Barba y rostro';
  if (words.some(word => /^(risado|rizado|permanente|tratamiento|tinte|alisado|decoloracion)$/.test(word))) return 'Tratamientos';
  if (words.some(word => /^(corte|cortes|lineas|diseno|fade|degradado)$/.test(word))) return 'Cortes';
  return 'Otros servicios';
}
