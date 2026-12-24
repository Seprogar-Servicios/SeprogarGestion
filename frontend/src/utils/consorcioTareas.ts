import api from '../config/api';
import type { TareaConsorcio } from '../types';

const PAGE_SIZE = 1000;
/** Tope para no saturar el navegador. */
const MAX_TAREAS = 10000;

interface RespuestaListado {
  tareas?: TareaConsorcio[];
  pagination?: { totalPages?: number; totalItems?: number };
}

/**
 * Trae todas las tareas de consorcio que cumplen los filtros, recorriendo las páginas.
 * `truncado` indica que se llegó al tope y puede haber más en la base.
 */
export async function fetchTodasTareasConsorcio(
  filtros: Record<string, string> = {}
): Promise<{ tareas: TareaConsorcio[]; truncado: boolean }> {
  const tareas: TareaConsorcio[] = [];
  let page = 1;
  let totalPages = 1;
  let totalItems = 0;

  do {
    const { data } = await api.get<RespuestaListado>('/tareas-consorcio', {
      params: { ...filtros, detalle: 1, limit: PAGE_SIZE, page },
    });
    const pagina = Array.isArray(data?.tareas) ? data.tareas : [];
    if (pagina.length === 0) break;
    tareas.push(...pagina);
    totalPages = data.pagination?.totalPages ?? 1;
    totalItems = data.pagination?.totalItems ?? tareas.length;
    page += 1;
  } while (page <= totalPages && tareas.length < MAX_TAREAS);

  return { tareas, truncado: tareas.length < totalItems };
}
