import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCompleteCatalog } from '../src/lib/catalog.ts';

const output = process.env.RESOURCE_DIR || fileURLToPath(new URL('../dist/', import.meta.url));
try {
  const catalog = JSON.parse(readFileSync(resolve(output, 'catalogo.json'), 'utf8'));
  assertCompleteCatalog(catalog);
  console.log('Catálogo de galería completo.');
} catch (error) {
  console.error('Publicación detenida. ' + error.message);
  process.exitCode = 1;
}
