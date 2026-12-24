import api from '../config/api';

/**
 * Caché LRU en memoria de Blob URLs para imágenes/archivos protegidos por JWT.
 * - Evita re-descargar la misma foto al navegar entre tareas o pestañas.
 * - Deduplica peticiones concurrentes al mismo apiPath.
 * - Usa contador de referencias (refCount) para nunca revocar una URL que sigue montada en pantalla.
 */

interface CacheEntry {
  url: string;
  refs: number;
  lastUsed: number;
}

const MAX_ENTRIES = 80;
const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<string>>();

function evictIfNeeded() {
  if (cache.size <= MAX_ENTRIES) return;
  const candidates = Array.from(cache.entries())
    .filter(([, entry]) => entry.refs <= 0)
    .sort((a, b) => a[1].lastUsed - b[1].lastUsed);

  for (const [key, entry] of candidates) {
    if (cache.size <= MAX_ENTRIES) break;
    window.URL.revokeObjectURL(entry.url);
    cache.delete(key);
  }
}

export async function acquireAuthBlobUrl(apiPath: string): Promise<string> {
  const existing = cache.get(apiPath);
  if (existing) {
    existing.refs += 1;
    existing.lastUsed = Date.now();
    return existing.url;
  }

  let promise = inFlight.get(apiPath);
  if (!promise) {
    promise = api
      .get(apiPath, { responseType: 'blob' })
      .then((res) => {
        const url = window.URL.createObjectURL(res.data);
        cache.set(apiPath, { url, refs: 0, lastUsed: Date.now() });
        evictIfNeeded();
        return url;
      })
      .finally(() => {
        inFlight.delete(apiPath);
      });
    inFlight.set(apiPath, promise);
  }

  const url = await promise;
  const entry = cache.get(apiPath);
  if (entry) {
    entry.refs += 1;
    entry.lastUsed = Date.now();
  }
  return url;
}

export function releaseAuthBlobUrl(apiPath: string): void {
  const entry = cache.get(apiPath);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  entry.lastUsed = Date.now();
  evictIfNeeded();
}

export function clearAuthBlobCache(): void {
  for (const entry of cache.values()) {
    window.URL.revokeObjectURL(entry.url);
  }
  cache.clear();
  inFlight.clear();
}

/** Agrega `?thumb=1` (o `&thumb=1`) a un apiPath si todavía no lo tiene. */
export function withThumbParam(apiPath: string): string {
  if (!apiPath) return apiPath;
  if (apiPath.includes('thumb=')) return apiPath;
  return `${apiPath}${apiPath.includes('?') ? '&' : '?'}thumb=1`;
}
