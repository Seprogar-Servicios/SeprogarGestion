import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Search,
  Sun,
  Sunrise,
  Sunset,
  Zap,
  MapPin,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Phone,
  Calendar,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchUsers } from '../../store/slices/usersSlice';
import { fetchTasks } from '../../store/slices/tasksSlice';
import AdminPageHeader from '../common/AdminPageHeader';
import { getErrorMessage } from '../../utils/errorMessage';
import { showError } from '../../utils/toastUtils';
import { normalizeColor, textColorForBg } from '../../utils/tecnicoColors';
import type { Task, TaskFilters, User } from '../../types';

type DatePreset = 'yesterday' | 'day' | 'tomorrow' | 'opsWindow';

const TECHS_PAGE_SIZE_OPTIONS = [20, 50, 100] as const;
const DEFAULT_TECHS_PAGE_SIZE = 20;

const DATE_PRESETS: { value: DatePreset; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'yesterday', label: 'Ayer', icon: Sunset },
  { value: 'day', label: 'Hoy', icon: Sun },
  { value: 'tomorrow', label: 'Mañana', icon: Sunrise },
  { value: 'opsWindow', label: 'Semana (±1)', icon: Zap },
];

const statusChip = (estado: string) => {
  if (estado === 'completada') {
    return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200';
  }
  if (estado === 'en progreso') {
    return 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200';
  }
  if (estado === 'cancelada') {
    return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200';
  }
  return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200';
};

const TecnicoTasksPage: React.FC = () => {
  const dispatch = useAppDispatch();
  const { users, loading: usersLoading } = useAppSelector((s) => s.users);

  const [tecnicoId, setTecnicoId] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('day');
  const [estado, setEstado] = useState('');
  const [search, setSearch] = useState('');
  const [techQuery, setTechQuery] = useState('');
  const [techPage, setTechPage] = useState(1);
  const [techsPageSize, setTechsPageSize] = useState<number>(DEFAULT_TECHS_PAGE_SIZE);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    dispatch(fetchUsers({ force: true }));
  }, [dispatch]);

  const tecnicos = useMemo(() => {
    const list = Array.isArray(users)
      ? users.filter((u) => u.rol === 'usuario' && u.aprobado !== false)
      : [];
    return [...list].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
  }, [users]);

  const filteredTecnicos = useMemo(() => {
    const q = techQuery.trim().toLowerCase();
    if (!q) return tecnicos;
    return tecnicos.filter(
      (t) =>
        (t.nombre || '').toLowerCase().includes(q) ||
        (t.email || '').toLowerCase().includes(q) ||
        (t.telefono || '').toLowerCase().includes(q)
    );
  }, [tecnicos, techQuery]);

  const techTotalPages = Math.max(1, Math.ceil(filteredTecnicos.length / techsPageSize));

  const pagedTecnicos = useMemo(() => {
    const page = Math.min(Math.max(1, techPage), techTotalPages);
    const start = (page - 1) * techsPageSize;
    return filteredTecnicos.slice(start, start + techsPageSize);
  }, [filteredTecnicos, techPage, techsPageSize, techTotalPages]);

  // Al buscar o cambiar tamaño de página, volver a la 1
  useEffect(() => {
    setTechPage(1);
  }, [techQuery, techsPageSize]);

  // Si el filtro achica resultados, no quedar en una página vacía
  useEffect(() => {
    if (techPage > techTotalPages) setTechPage(techTotalPages);
  }, [techPage, techTotalPages]);

  const selectTecnico = (id: string) => {
    setTecnicoId(id);
    const idx = filteredTecnicos.findIndex((t) => t._id === id);
    if (idx >= 0) {
      setTechPage(Math.floor(idx / techsPageSize) + 1);
    }
  };

  const selectedTecnico: User | undefined = useMemo(
    () => tecnicos.find((t) => t._id === tecnicoId),
    [tecnicos, tecnicoId]
  );

  useEffect(() => {
    if (!tecnicoId) {
      setTasks([]);
      return;
    }

    let cancelled = false;
    const run = async () => {
      setLoading(true);
      try {
        const q = search.trim();
        const filters: TaskFilters = {
          tecnico: tecnicoId,
          limit: 500,
        };
        if (q.length >= 2) {
          filters.q = q;
          // Búsqueda: histórico de ese técnico (sin ventana de fechas)
        } else {
          filters.upcomingFilter = datePreset;
          if (estado) filters.estado = estado;
        }

        const loaded = await dispatch(fetchTasks(filters)).unwrap();
        if (cancelled) return;
        let rows = Array.isArray(loaded) ? loaded : [];
        // Si hay búsqueda + estado, filtrar en cliente (la API con q no siempre combina estado)
        if (q.length >= 2 && estado) {
          rows = rows.filter((t) => t.estado === estado);
        }
        setTasks(rows);
      } catch (err) {
        if (!cancelled) {
          setTasks([]);
          showError(getErrorMessage(err, 'No se pudieron cargar las tareas del técnico'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    const handle = window.setTimeout(run, search.trim().length >= 2 ? 350 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [dispatch, tecnicoId, datePreset, estado, search]);

  const counts = useMemo(() => {
    const base = { total: tasks.length, pendiente: 0, 'en progreso': 0, completada: 0, cancelada: 0 };
    for (const t of tasks) {
      const key = t.estado as keyof typeof base;
      if (key in base && key !== 'total') base[key] += 1;
    }
    return base;
  }, [tasks]);

  const techColor = normalizeColor(selectedTecnico?.color);
  const techText = techColor ? textColorForBg(techColor) : undefined;

  return (
    <div className="pb-6 animate-fadeIn space-y-4">
      <AdminPageHeader
        title="Técnicos"
        description="Elegí un técnico y mirá sus tareas del día, otros días o la semana"
        eyebrow="Operación"
        icon={<Users className="h-5 w-5" />}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[60vh]">
        {/* Lista de técnicos */}
        <aside className="lg:col-span-4 xl:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 overflow-hidden flex flex-col max-h-[70vh] lg:max-h-none">
          <div className="p-3 border-b border-slate-200 dark:border-slate-700 space-y-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={techQuery}
                onChange={(e) => setTechQuery(e.target.value)}
                placeholder="Buscar técnico…"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-gray-900 text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {usersLoading
                  ? 'Cargando…'
                  : `${filteredTecnicos.length} técnico${filteredTecnicos.length === 1 ? '' : 's'}`}
              </p>
              <label className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                Por pág.
                <select
                  value={techsPageSize}
                  onChange={(e) => setTechsPageSize(Number(e.target.value))}
                  className="rounded-md border border-slate-200 dark:border-slate-600 bg-white dark:bg-gray-900 px-1.5 py-0.5 text-[11px] text-slate-800 dark:text-slate-100"
                >
                  {TECHS_PAGE_SIZE_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1 min-h-0">
            {pagedTecnicos.map((t) => {
              const active = t._id === tecnicoId;
              const c = normalizeColor(t.color);
              return (
                <button
                  key={t._id}
                  type="button"
                  onClick={() => selectTecnico(t._id)}
                  className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors flex items-center gap-2.5 ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <span
                    className="h-8 w-8 rounded-full flex-shrink-0 flex items-center justify-center text-xs font-bold border border-black/10"
                    style={{
                      background: c || (active ? '#93c5fd' : '#e2e8f0'),
                      color: c ? textColorForBg(c) : active ? '#1e3a8a' : '#334155',
                    }}
                  >
                    {(t.nombre || '?').slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold truncate">{t.nombre}</span>
                    {t.telefono ? (
                      <span
                        className={`block text-[11px] truncate ${
                          active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {t.telefono}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
            {!usersLoading && filteredTecnicos.length === 0 ? (
              <p className="text-sm text-slate-500 p-3">No hay técnicos con ese filtro.</p>
            ) : null}
          </div>
          {filteredTecnicos.length > 0 ? (
            <div className="p-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={techPage <= 1}
                onClick={() => setTechPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-0.5 px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Ant.
              </button>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {Math.min(techPage, techTotalPages)} / {techTotalPages}
              </span>
              <button
                type="button"
                disabled={techPage >= techTotalPages}
                onClick={() => setTechPage((p) => Math.min(techTotalPages, p + 1))}
                className="inline-flex items-center gap-0.5 px-2 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-600 text-slate-700 dark:text-slate-200 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                Sig.
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </aside>

        {/* Panel de tareas */}
        <section className="lg:col-span-8 xl:col-span-9 space-y-3">
          {!tecnicoId ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 bg-white/60 dark:bg-gray-800/60 p-10 text-center">
              <Users className="h-10 w-10 mx-auto text-slate-400 mb-3" />
              <p className="text-slate-700 dark:text-slate-200 font-medium">
                Seleccioná un técnico para ver sus tareas
              </p>
              <p className="text-sm text-slate-500 mt-1">
                Por defecto se muestran las del día de hoy
              </p>
            </div>
          ) : (
            <>
              <div
                className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center gap-3 justify-between"
                style={
                  techColor
                    ? {
                        background: `linear-gradient(135deg, ${techColor}22, transparent)`,
                        borderColor: `${techColor}55`,
                      }
                    : undefined
                }
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                      {selectedTecnico?.nombre || 'Técnico'}
                    </h2>
                    {techColor ? (
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                        style={{ background: techColor, color: techText }}
                      >
                        Color agenda
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-600 dark:text-slate-300">
                    {selectedTecnico?.telefono ? (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5" />
                        {selectedTecnico.telefono}
                      </span>
                    ) : null}
                    {selectedTecnico?.localidad ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {selectedTecnico.localidad}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 font-medium">
                    {counts.total} tareas
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200">
                    {counts.pendiente} pend.
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-200">
                    {counts['en progreso']} prog.
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-green-100 dark:bg-green-900/40 text-green-800 dark:text-green-200">
                    {counts.completada} ok
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 p-3 space-y-3">
                <div className="flex flex-wrap gap-2">
                  {DATE_PRESETS.map((p) => {
                    const Icon = p.icon;
                    const active = datePreset === p.value && search.trim().length < 2;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        disabled={search.trim().length >= 2}
                        onClick={() => setDatePreset(p.value)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg transition-colors disabled:opacity-40 ${
                          active
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-50 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        {p.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar en histórico (nº, cliente, dirección)…"
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-gray-900 text-slate-900 dark:text-white"
                    />
                  </div>
                  <select
                    value={estado}
                    onChange={(e) => setEstado(e.target.value)}
                    className="sm:w-44 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-gray-900 text-slate-900 dark:text-white"
                  >
                    <option value="">Todos los estados</option>
                    <option value="pendiente">Pendiente</option>
                    <option value="en progreso">En progreso</option>
                    <option value="completada">Completada</option>
                    <option value="cancelada">Cancelada</option>
                  </select>
                </div>
                {search.trim().length >= 2 ? (
                  <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Búsqueda en histórico del técnico (sin límite de día/semana)
                  </p>
                ) : null}
              </div>

              {loading ? (
                <div className="flex justify-center py-16">
                  <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-blue-500" />
                </div>
              ) : tasks.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 p-10 text-center text-slate-500">
                  <Calendar className="h-8 w-8 mx-auto mb-2 opacity-60" />
                  No hay tareas para este filtro
                </div>
              ) : (
                <ul className="space-y-2">
                  {tasks.map((task) => (
                    <li key={task._id}>
                      <Link
                        to={`/tasks/${task._id}`}
                        className="block rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 p-3.5 hover:border-blue-400 dark:hover:border-blue-500 hover:shadow-sm transition-all"
                        style={{
                          borderLeftWidth: 4,
                          borderLeftColor:
                            task.estado === 'completada'
                              ? '#22c55e'
                              : task.estado === 'en progreso'
                                ? '#3b82f6'
                                : task.estado === 'cancelada'
                                  ? '#ef4444'
                                  : '#f59e0b',
                        }}
                      >
                        <div className="flex flex-wrap items-start gap-2 justify-between">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 mb-1">
                              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700">
                                #{task.numero}
                              </span>
                              <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                                {task.titulo}
                              </h3>
                              {task.vip ? (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                  VIP
                                </span>
                              ) : null}
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${statusChip(
                                  task.estado
                                )}`}
                              >
                                {task.estado === 'completada' ? (
                                  <CheckCircle className="h-3 w-3" />
                                ) : null}
                                {task.estado === 'cancelada' ? (
                                  <XCircle className="h-3 w-3" />
                                ) : null}
                                {task.estado}
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                              {task.fechaEjecucion ? (
                                <span className="inline-flex items-center gap-1">
                                  <Calendar className="h-3.5 w-3.5" />
                                  {String(task.fechaEjecucion).slice(0, 10)}
                                </span>
                              ) : null}
                              {task.franja_horaria ? (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5" />
                                  {task.franja_horaria}
                                </span>
                              ) : null}
                              {task.cliente ? <span>{task.cliente}</span> : null}
                              {task.direccion ? (
                                <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                                  <MapPin className="h-3.5 w-3.5 flex-shrink-0" />
                                  {task.direccion}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default TecnicoTasksPage;
