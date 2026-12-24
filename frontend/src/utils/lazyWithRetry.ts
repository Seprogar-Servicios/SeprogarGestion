import React, { lazy, type ComponentType } from 'react';

const RELOAD_STORAGE_KEY = 'seprogar:chunk-reload-ts';
const RELOAD_COOLDOWN_MS = 15_000;

function isChunkLoadError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || err || '');
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Loading chunk [\d]+ failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /Unable to preload CSS/i.test(msg)
  );
}

/**
 * Recarga la página una sola vez (con cooldown en sessionStorage) cuando Vercel desplegó
 * nuevos hashes de Vite y el celular todavía tiene abierto el HTML anterior.
 */
export function triggerSingleChunkReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_STORAGE_KEY) || '0');
    if (Date.now() - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(RELOAD_STORAGE_KEY, String(Date.now()));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/**
 * Reemplazo drop-in de React.lazy:
 * 1) Reintenta 1 vez si hubo un microcorte de señal 4G al bajar el chunk.
 * 2) Si es un 404 por deploy nuevo en Vercel, recarga limpio automáticamente en lugar de tildar la app.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstErr) {
      // Micro-espera y 1 reintento por si fue microcorte de señal móvil
      await new Promise((r) => setTimeout(r, 600));
      try {
        return await factory();
      } catch (secondErr) {
        if (isChunkLoadError(secondErr) || isChunkLoadError(firstErr)) {
          const reloaded = triggerSingleChunkReload();
          if (reloaded) {
            // Mantener Suspense pendiente mientras recarga para no flashear error
            return new Promise<never>(() => {});
          }
        }
        throw secondErr;
      }
    }
  });
}
