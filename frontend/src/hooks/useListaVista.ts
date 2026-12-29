import { useState } from 'react';

export type ListaVista = 'lista' | 'tarjetas' | 'compacta';

export type ListaVistaId =
  | 'tareas'
  | 'consorcio-admin'
  | 'consorcio-admin-consorcio'
  | 'consorcio-tecnico'
  | 'usuarios'
  | 'especialidades'
  | 'materiales'
  | 'categorias-materiales'
  | 'proveedores'
  | 'motivos-pago'
  | 'pagos-manuales'
  | 'reclamos'
  | 'recibos-admin'
  | 'avisos'
  | 'tecnico-pagos'
  | 'tecnico-recibos';

const esVista = (value: string | null): value is ListaVista =>
  value === 'lista' || value === 'tarjetas' || value === 'compacta';

const storageKey = (lista: ListaVistaId) => `seprogar-lista-vista:${lista}`;

export const claseContenedorLista = (vista: ListaVista) => {
  if (vista === 'tarjetas') return 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3';
  if (vista === 'compacta') {
    return 'bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-700 overflow-hidden';
  }
  return 'space-y-3';
};

export const clasePaginacionLista = (vista: ListaVista) =>
  vista === 'tarjetas' ? 'md:col-span-2 xl:col-span-3' : '';

export function useListaVista(lista: ListaVistaId, porDefecto: ListaVista = 'lista') {
  const [vista, setVista] = useState<ListaVista>(() => {
    try {
      const saved = localStorage.getItem(storageKey(lista));
      return esVista(saved) ? saved : porDefecto;
    } catch {
      return porDefecto;
    }
  });

  const cambiarVista = (siguiente: ListaVista) => {
    setVista(siguiente);
    try {
      localStorage.setItem(storageKey(lista), siguiente);
    } catch {
      // El navegador puede bloquear el almacenamiento; la vista igual cambia en esta sesión.
    }
  };

  return [vista, cambiarVista] as const;
}
