import type { APIRoute } from 'astro';
import { assertCompleteCatalog } from '../lib/catalog';
import { loadPublicCatalog } from '../lib/catalog-source';

export const GET: APIRoute = async () => {
  const catalog = await loadPublicCatalog();
  if (import.meta.env.PROD) assertCompleteCatalog(catalog);
  return Response.json(catalog);
};
