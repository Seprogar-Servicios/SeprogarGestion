import React, { useEffect, useState } from 'react';
import api from '../../config/api';
import { Activity, ArrowRight } from 'lucide-react';
import { roleLabel } from '../../utils/roles';

interface Cambio {
  campo: string;
  antes: unknown;
  despues: unknown;
}

interface ActividadItem {
  _id: string;
  actorNombre: string;
  actorRol: string;
  accion: string;
  resumen: string;
  sensible: boolean;
  cambios?: Cambio[];
  createdAt: string;
}

const CAMPO_LABEL: Record<string, string> = {
  estado: 'Estado',
  fechaEjecucion: 'Fecha de ejecución',
  tecnicos: 'Técnicos',
};

const ACCION: Record<string, { label: string; card: string; badge: string; bar: string; text: string }> = {
  crear: {
    label: 'Tarea creada',
    card: 'border-sky-300 bg-sky-50 shadow-sm dark:border-sky-500/70 dark:bg-sky-950',
    badge: 'bg-sky-600 text-white',
    bar: 'bg-sky-500',
    text: 'text-sky-950 dark:text-sky-50',
  },
  reprogramar: {
    label: 'Tarea reprogramada',
    card: 'border-orange-400 bg-orange-50 shadow-md dark:border-orange-400/80 dark:bg-orange-950',
    badge: 'bg-orange-500 text-white',
    bar: 'bg-orange-500',
    text: 'text-orange-950 dark:text-orange-50',
  },
  cancelar: {
    label: 'Tarea cancelada',
    card: 'border-red-400 bg-red-50 shadow-md dark:border-red-500/80 dark:bg-red-950',
    badge: 'bg-red-600 text-white',
    bar: 'bg-red-500',
    text: 'text-red-950 dark:text-red-50',
  },
  cambio_estado: {
    label: 'Cambió el estado',
    card: 'border-indigo-300 bg-indigo-50 shadow-sm dark:border-indigo-400/70 dark:bg-indigo-950',
    badge: 'bg-indigo-600 text-white',
    bar: 'bg-indigo-500',
    text: 'text-indigo-950 dark:text-indigo-50',
  },
  asignar_tecnico: {
    label: 'Cambió los técnicos',
    card: 'border-violet-300 bg-violet-50 shadow-sm dark:border-violet-400/70 dark:bg-violet-950',
    badge: 'bg-violet-600 text-white',
    bar: 'bg-violet-500',
    text: 'text-violet-950 dark:text-violet-50',
  },
  editar: {
    label: 'Tarea editada',
    card: 'border-slate-300 bg-white shadow-sm dark:border-slate-500 dark:bg-slate-800',
    badge: 'bg-slate-700 text-white dark:bg-slate-500',
    bar: 'bg-slate-400',
    text: 'text-slate-900 dark:text-white',
  },
};

const accionVisual = (accion: string) => ACCION[accion] || ACCION.editar;

const formatWhen = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatValue = (value: unknown) => {
  if (value == null || value === '') return 'Sin dato';
  return String(value);
};

const TaskActivity: React.FC<{ taskId: string }> = ({ taskId }) => {
  const [items, setItems] = useState<ActividadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .get(`/tareas/${taskId}/actividad`)
      .then(({ data }) => {
        if (!cancelled) setItems(Array.isArray(data?.data) ? data.data : []);
      })
      .catch(() => {
        if (!cancelled) setError('No se pudo cargar la actividad de esta tarea.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [taskId]);

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
          <Activity className="h-4 w-4" />
        </span>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Actividad</h3>
      </div>
      <p className="text-base font-medium text-slate-800 dark:text-slate-100">
        Qué pasó en esta tarea: quién la creó, si se reprogramó, se canceló o se editó.
      </p>
      {loading ? (
        <p className="text-sm text-slate-500">Cargando actividad...</p>
      ) : error ? (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Todavía no hay actividad registrada.</p>
      ) : (
        <ol className="grid grid-cols-1 gap-4">
          {items.map((item) => {
            const visual = accionVisual(item.accion);
            return (
              <li
                key={item._id}
                className={`relative overflow-hidden rounded-2xl border-2 p-4 ${visual.card}`}
              >
                <span className={`absolute inset-y-0 left-0 w-2 ${visual.bar}`} />
                <div className="flex flex-wrap items-start justify-between gap-3 pl-3">
                  <div className="min-w-0">
                    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wide ${visual.badge}`}>
                      {visual.label}
                    </span>
                    <p className={`mt-3 text-lg font-bold leading-snug ${visual.text}`}>
                      {item.resumen}
                    </p>
                  </div>
                  <time className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-black/30 dark:text-slate-100 whitespace-nowrap">
                    {formatWhen(item.createdAt)}
                  </time>
                </div>
                <p className="mt-2 pl-3 text-sm font-semibold text-slate-700 dark:text-slate-100">
                  {item.actorNombre || 'Usuario'}
                  {item.actorRol ? ` · ${roleLabel(item.actorRol)}` : ''}
                </p>
                {item.cambios && item.cambios.length > 0 && (
                  <ul className="mt-3 space-y-2 pl-3">
                    {item.cambios.map((cambio, index) => (
                      <li
                        key={`${item._id}-${cambio.campo}-${index}`}
                        className="flex flex-wrap items-center gap-2 rounded-xl border border-black/5 bg-white px-3 py-2.5 text-sm shadow-sm dark:border-white/10 dark:bg-black/35"
                      >
                        <span className="font-bold text-slate-800 dark:text-white">
                          {CAMPO_LABEL[cambio.campo] || cambio.campo}
                        </span>
                        <span className="rounded-md bg-slate-200 px-2 py-0.5 font-semibold text-slate-700 line-through decoration-2 decoration-slate-500 dark:bg-slate-700 dark:text-slate-200">
                          {formatValue(cambio.antes)}
                        </span>
                        <ArrowRight className="h-4 w-4 text-amber-600 dark:text-amber-300" />
                        <span className="rounded-md bg-amber-300 px-2.5 py-0.5 text-sm font-extrabold text-amber-950 dark:bg-amber-400 dark:text-amber-950">
                          {formatValue(cambio.despues)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};

export default TaskActivity;
