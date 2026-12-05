import type { APIRoute } from 'astro';
import { loadPublicCatalog } from '../lib/catalog-source';

export const GET: APIRoute = async () => Response.json(await loadPublicCatalog());
