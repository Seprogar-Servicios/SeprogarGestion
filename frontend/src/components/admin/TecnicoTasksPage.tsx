import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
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
  List,
  LayoutList,
  AlertTriangle,
  Play,
  Loader2,
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchUsers } from '../../store/slices/usersSlice';
import { fetchTasks, updateTask } from '../../store/slices/tasksSlice';
import AdminPageHeader from '../common/AdminPageHeader';
import { getErrorMessage } from '../../utils/errorMessage';
import { showError, showSuccess } from '../../utils/toastUtils';
import { normalizeColor, textColorForBg } from '../../utils/tecnicoColors';
import { parseFranjaHoraria, toFechaEjecucionYmd } from '../../utils/franjaHoraria';
import type { Task, TaskFilters, User } from '../../types';

type TaskEstado = Task['estado'];

type DatePreset = 'yesterday' | 'day' | 'tomorrow' | 'opsWindow';
type ViewMode = 'list' | 'agenda';

const TECHS_PAGE_SIZE_OPTIONS = [20, 50, 100] as const;
const DEFAULT_TECHS_PAGE_SIZE = 20;
const GAP_MINUTES = 30;

const DATE_PRESETS: { value: DatePreset; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'yesterday', label: 'Ayer', icon: Sunset },
  { value: 'day', label: 'Hoy', icon: Sun },
  { value: 'tomorrow', label: 'Mañana', icon: Sunrise },
  { value: 'opsWindow', label: 'Semana (±1)', icon: Zap },
];

const pad2 = (n: number) => String(n).padStart(2, '0');

const todayYmdLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

const hmToMinutes = (hm: string) => {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
};

const minutesToHm = (mins: number) => {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${pad2(h)}:${pad2(m)}`;
};

const isTaskOverdue = (task: Task, now = new Date()): boolean => {
  if (task.estado === 'completada' || task.estado === 'cancelada') return false;
  const ymd = toFechaEjecucionYmd(task.fechaEjecucion);
  if (!ymd) return false;
  const today = todayYmdLocal();
  if (ymd > today) return false;
  if (ymd < today) return true;

  const franja = parseFranjaHoraria(task.franja_horaria);
  if (!franja) return false; // hoy sin horario: no marcar atrasada por reloj
  if (franja.crossesMidnight) return false;

  const nowMins = now.getHours() * 60 + now.getMinutes();
  return nowMins > hmToMinutes(franja.endTime);
};

const statusChip = (estado: string) => {
  if (estado === 'completada') {
    return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200';
  }
  if (estado === 'en progreso') {
    return 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200';
  }
  if (estado === 'reprogramada') {
    return 'bg-orange-100 text-orange-900 dark:bg-orange-900/40 dark:text-orange-200';
  }
  if (estado === 'cancelada') {
    return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200';
  }
  return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200';
};

const borderColorForEstado = (estado: string) => {
  if (estado === 'completada') return '#22c55e';
  if (estado === 'en progreso') return '#3b82f6';
  if (estado === 'reprogramada') return '#f97316';
  if (estado === 'cancelada') return '#ef4444';
  return '#f59e0b';
};

type TimedItem = {
  task: Task;
  startMin: number;
  endMin: number;
  label: string;
};

type AgendaBlock =
  | { kind: 'task'; item: TimedItem }
  | { kind: 'gap'; from: string; to: string; minutes: number }
  | { kind: 'unscheduled'; task: Task };

const buildAgendaBlocks = (tasks: Task[]): AgendaBlock[] => {
  const timed: TimedItem[] = [];
  const unscheduled: Task[] = [];

  for (const task of tasks) {
    const franja = parseFranjaHoraria(task.franja_horaria);
    if (!franja || franja.crossesMidnight) {
      unscheduled.push(task);
      continue;
    }
    const startMin = hmToMinutes(franja.startTime);
    let endMin = hmToMinutes(franja.endTime);
    if (endMin <= startMin) endMin = startMin + 60;
    timed.push({
      task,
      startMin,
      endMin,
      label: `${franja.startTime} – ${franja.endTime}`,
    });
  }

  timed.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const blocks: AgendaBlock[] = [];
  for (const task of unscheduled) {
    blocks.push({ kind: 'unscheduled', task });
  }

  let cursor = -1;
  for (const item of timed) {
    if (cursor >= 0 && item.startMin - cursor >= GAP_MINUTES) {
      blocks.push({
        kind: 'gap',
        from: minutesToHm(cursor),
        to: minutesToHm(item.startMin),
        minutes: item.startMin - cursor,
      });
    }
    blocks.push({ kind: 'task', item });
    cursor = Math.max(cursor, item.endMin);
  }
  return blocks;
};

const TaskCard: React.FC<{
  task: Task;
  overdue?: boolean;
  timeLabel?: string;
  savingEstado?: TaskEstado | null;
  onChangeEstado?: (task: Task, estado: TaskEstado) => void;
  onCancelar?: (task: Task) => void;
}> = ({ task, overdue, timeLabel, savingEstado, onChangeEstado, onCancelar }) => {
  const busy = Boolean(savingEstado);
  const savingThis = savingEstado;

  return (
    <div
      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 p-3.5 hover:border-blue-400 dark:hover:border-blue-500 hover:shadow-sm transition-all"
      style={{
        borderLeftWidth: 4,
        borderLeftColor: overdue ? '#dc2626' : borderColorForEstado(task.estado),
      }}
    >
      <div className="flex flex-col sm:flex-row sm:items-start gap-3 justify-between">
        <Link to={`/tasks/${task._id}`} className="min-w-0 flex-1 group">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700">
              #{task.numero}
            </span>
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
              {task.titulo}
            </h3>
            {task.vip ? (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                VIP
              </span>
            ) : null}
            {overdue ? (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200">
                Atrasada
              </span>
            ) : null}
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${statusChip(
                task.estado
              )}`}
            >
              {task.estado === 'completada' ? <CheckCircle className="h-3 w-3" /> : null}
              {task.estado === 'cancelada' ? <XCircle className="h-3 w-3" /> : null}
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
            {timeLabel || task.franja_horaria ? (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3.5 w-3.5" />
                {timeLabel || task.franja_horaria}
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
        </Link>

        {onChangeEstado ? (
          <div
            className="flex flex-wrap gap-1.5 sm:justify-end sm:max-w-[14rem] shrink-0"
            onClick={(e) => e.preventDefault()}
          >
            {task.estado === 'pendiente' || task.estado === 'reprogramada' ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onChangeEstado(task, 'en progreso')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-amber-500 hover:bg-amber-600 disabled:opacity-60"
                >
                  {savingThis === 'en progreso' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  Iniciar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onCancelar?.(task)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-60"
                >
                  Cancelar
                </button>
              </>
            ) : null}
            {task.estado === 'en progreso' ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onChangeEstado(task, 'completada')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-green-600 hover:bg-green-700 disabled:opacity-60"
                >
                  {savingThis === 'completada' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle className="h-3.5 w-3.5" />
                  )}
                  Completar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onChangeEstado(task, 'pendiente')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60"
                >
                  {savingThis === 'pendiente' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  Pendiente
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onCancelar?.(task)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-red-300 dark:border-red-700 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-60"
                >
                  Cancelar
                </button>
              </>
            ) : null}
            {task.estado === 'completada' || task.estado === 'cancelada' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onChangeEstado(task, 'pendiente')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60"
              >
                {savingThis === 'pendiente' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                Reabrir
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const TecnicoTasksPage: React.FC = () => {
  const dispatch = useAppDispatch();
  const { users, loading: usersLoading } = useAppSelector((s) => s.users);

  const [tecnicoId, setTecnicoId] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('day');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [estado, setEstado] = useState('');
  const [search, setSearch] = useState('');
  const [techQuery, setTechQuery] = useState('');
  const [techPage, setTechPage] = useState(1);
  const [techsPageSize, setTechsPageSize] = useState<number>(DEFAULT_TECHS_PAGE_SIZE);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [savingEstado, setSavingEstado] = useState<TaskEstado | null>(null);

  useEffect(() => {
    dispatch(fetchUsers({ force: true }));
  }, [dispatch]);

  const changeEstado = useCallback(
    async (task: Task, nuevoEstado: TaskEstado) => {
      if (nuevoEstado === task.estado || savingTaskId) return;
      setSavingTaskId(task._id);
      setSavingEstado(nuevoEstado);
      try {
        const tecnicos = Array.isArray(task.tecnicos) ? task.tecnicos : [];
        const updated = await dispatch(
          updateTask({
            id: task._id,
            data: {
              numero: task.numero,
              titulo: task.titulo,
              cliente: task.cliente || '',
              direccion: task.direccion || '',
              direccionExtra: task.direccionExtra || '',
              entreCalles: task.entreCalles || '',
              descripcion: task.descripcion || '',
              numeroTitular: task.numeroTitular || '',
              fechaEjecucion: task.fechaEjecucion || '',
              franja_horaria: task.franja_horaria || '',
              estado: nuevoEstado,
              tecnicos: tecnicos.map((t) => (typeof t === 'string' ? t : t._id)),
              vip: Boolean(task.vip),
            },
          })
        ).unwrap();
        setTasks((prev) => prev.map((t) => (t._id === updated._id ? updated : t)));
        showSuccess(
          nuevoEstado === 'en progreso'
            ? 'Tarea iniciada'
            : nuevoEstado === 'completada'
              ? 'Tarea completada'
              : `Estado: ${nuevoEstado}`
        );
      } catch (error) {
        showError(getErrorMessage(error, 'No se pudo cambiar el estado'));
      } finally {
        setSavingTaskId(null);
        setSavingEstado(null);
      }
    },
    [dispatch, savingTaskId]
  );

  const confirmCancelar = useCallback(
    (task: Task) => {
      if (savingTaskId) return;
      const CustomToast = ({ closeToast }: { closeToast?: () => void }) => (
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden w-full">
          <div className="p-5">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 flex items-center justify-center h-10 w-10 rounded-full bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400">
                <XCircle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-medium text-gray-900 dark:text-white">
                  Cancelar tarea
                </h3>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                  ¿Confirmás cancelar {task.numero ? `#${task.numero}` : 'esta tarea'}
                  {task.titulo ? ` · ${task.titulo}` : ''}?
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeToast}
                className="px-3 py-1.5 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={() => {
                  closeToast?.();
                  void changeEstado(task, 'cancelada');
                }}
                className="px-3 py-1.5 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-md"
              >
                Sí, cancelar
              </button>
            </div>
          </div>
        </div>
      );

      toast(<CustomToast />, {
        position: 'top-center',
        autoClose: false,
        closeButton: false,
        closeOnClick: false,
        draggable: false,
        className: '!bg-transparent !shadow-none !p-0 !m-0 !w-auto',
        bodyClassName: '!p-0 !m-0',
      });
    },
    [changeEstado, savingTaskId]
  );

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

  useEffect(() => {
    setTechPage(1);
  }, [techQuery, techsPageSize]);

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
        } else {
          filters.upcomingFilter = datePreset;
          if (estado) filters.estado = estado;
        }

        const loaded = await dispatch(fetchTasks(filters)).unwrap();
        if (cancelled) return;
        let rows = Array.isArray(loaded) ? loaded : [];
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

  const followUp = useMemo(() => {
    const base = {
      total: tasks.length,
      pendiente: 0,
      'en progreso': 0,
      reprogramada: 0,
      completada: 0,
      cancelada: 0,
      atrasadas: 0,
      vipAbiertas: 0,
    };
    for (const t of tasks) {
      const key = t.estado as keyof typeof base;
      if (key in base && typeof base[key] === 'number' && key !== 'total') {
        (base as Record<string, number>)[key] += 1;
      }
      if (isTaskOverdue(t)) base.atrasadas += 1;
      if (t.vip && t.estado !== 'completada' && t.estado !== 'cancelada') {
        base.vipAbiertas += 1;
      }
    }

    let semaforo: 'verde' | 'amarillo' | 'rojo' = 'verde';
    if (base.atrasadas > 0 || base.vipAbiertas > 0) semaforo = 'rojo';
    else if (base.pendiente > 0 || base['en progreso'] > 0) semaforo = 'amarillo';
    else if (base.total === 0) semaforo = 'amarillo';

    return { ...base, semaforo };
  }, [tasks]);

  const agendaByDay = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      const ymd = toFechaEjecucionYmd(t.fechaEjecucion) || 'sin-fecha';
      if (!map.has(ymd)) map.set(ymd, []);
      map.get(ymd)!.push(t);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [tasks]);

  const techColor = normalizeColor(selectedTecnico?.color);
  const techText = techColor ? textColorForBg(techColor) : undefined;

  const semaforoStyles = {
    verde: 'bg-green-500',
    amarillo: 'bg-amber-400',
    rojo: 'bg-red-500',
  } as const;

  const semaforoLabel = {
    verde: 'Al día',
    amarillo: 'Con carga',
    rojo: 'Requiere atención',
  } as const;

  return (
    <div className="pb-6 animate-fadeIn space-y-4">
      <AdminPageHeader
        title="Técnicos"
        description="Seguimiento por técnico: día, semana, lista o agenda con huecos"
        eyebrow="Operación"
        icon={<Users className="h-5 w-5" />}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[60vh]">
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
                className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3"
                style={
                  techColor
                    ? {
                        background: `linear-gradient(135deg, ${techColor}22, transparent)`,
                        borderColor: `${techColor}55`,
                      }
                    : undefined
                }
              >
                <div className="flex flex-wrap items-center gap-3 justify-between">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${semaforoStyles[followUp.semaforo]}`}
                        title={semaforoLabel[followUp.semaforo]}
                      />
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
                        {selectedTecnico?.nombre || 'Técnico'}
                      </h2>
                      <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        {semaforoLabel[followUp.semaforo]}
                      </span>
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
                </div>

                {/* Tablero de seguimiento con barra superior de acento */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="relative overflow-hidden rounded-xl bg-white/90 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700 px-3.5 py-2.5 shadow-sm">
                    <div className="absolute top-0 left-0 right-0 h-1 bg-slate-400 dark:bg-slate-500" />
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 pt-0.5">Total</p>
                    <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">{followUp.total}</p>
                  </div>
                  <div className="relative overflow-hidden rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/70 px-3.5 py-2.5 shadow-sm">
                    <div className="absolute top-0 left-0 right-0 h-1 bg-amber-500" />
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300 pt-0.5">
                      Pendientes
                    </p>
                    <p className="text-xl font-bold text-amber-800 dark:text-amber-200 mt-0.5">
                      {followUp.pendiente}
                    </p>
                  </div>
                  <div className="relative overflow-hidden rounded-xl bg-blue-50/90 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/70 px-3.5 py-2.5 shadow-sm">
                    <div className="absolute top-0 left-0 right-0 h-1 bg-blue-500" />
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300 pt-0.5">
                      En progreso
                    </p>
                    <p className="text-xl font-bold text-blue-800 dark:text-blue-200 mt-0.5">
                      {followUp['en progreso']}
                    </p>
                  </div>
                  <div className="relative overflow-hidden rounded-xl bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/70 px-3.5 py-2.5 shadow-sm">
                    <div className="absolute top-0 left-0 right-0 h-1 bg-emerald-500" />
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 pt-0.5">
                      Completadas
                    </p>
                    <p className="text-xl font-bold text-emerald-800 dark:text-emerald-200 mt-0.5">
                      {followUp.completada}
                    </p>
                  </div>
                  <div className="relative overflow-hidden rounded-xl bg-rose-50/90 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/70 px-3.5 py-2.5 shadow-sm">
                    <div className="absolute top-0 left-0 right-0 h-1 bg-rose-500" />
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-300 flex items-center gap-1 pt-0.5">
                      <AlertTriangle className="h-3 w-3" /> Atrasadas
                    </p>
                    <p className="text-xl font-bold text-rose-800 dark:text-rose-200 mt-0.5">
                      {followUp.atrasadas}
                    </p>
                  </div>
                  <div className="relative overflow-hidden rounded-xl bg-violet-50/90 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-800/70 px-3.5 py-2.5 shadow-sm">
                    <div className="absolute top-0 left-0 right-0 h-1 bg-violet-500" />
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-violet-700 dark:text-violet-300 pt-0.5">
                      VIP abiertas
                    </p>
                    <p className="text-xl font-bold text-violet-800 dark:text-violet-200 mt-0.5">
                      {followUp.vipAbiertas}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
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

                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-600 p-0.5 bg-slate-50 dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md ${
                        viewMode === 'list'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <List className="h-3.5 w-3.5" />
                      Lista
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('agenda')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md ${
                        viewMode === 'agenda'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <LayoutList className="h-3.5 w-3.5" />
                      Agenda
                    </button>
                  </div>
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
                    <option value="reprogramada">Reprogramada</option>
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
              ) : viewMode === 'list' ? (
                <ul className="space-y-2">
                  {tasks.map((task) => (
                    <li key={task._id}>
                      <TaskCard
                        task={task}
                        overdue={isTaskOverdue(task)}
                        savingEstado={savingTaskId === task._id ? savingEstado : null}
                        onChangeEstado={changeEstado}
                        onCancelar={confirmCancelar}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="space-y-4">
                  {agendaByDay.map(([ymd, dayTasks]) => {
                    const blocks = buildAgendaBlocks(dayTasks);
                    return (
                      <div
                        key={ymd}
                        className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 overflow-hidden"
                      >
                        <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 flex items-center gap-2">
                          <Calendar className="h-4 w-4 text-blue-600" />
                          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {ymd === 'sin-fecha' ? 'Sin fecha' : ymd}
                          </span>
                          <span className="text-xs text-slate-500">
                            {dayTasks.length} tarea{dayTasks.length === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="p-3 space-y-2">
                          {blocks.map((block, idx) => {
                            if (block.kind === 'gap') {
                              return (
                                <div
                                  key={`gap-${ymd}-${idx}`}
                                  className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 px-3 py-2 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2"
                                >
                                  <Clock className="h-3.5 w-3.5" />
                                  Hueco libre {block.from} – {block.to}
                                  <span className="text-slate-400">({block.minutes} min)</span>
                                </div>
                              );
                            }
                            if (block.kind === 'unscheduled') {
                              return (
                                <TaskCard
                                  key={block.task._id}
                                  task={block.task}
                                  overdue={isTaskOverdue(block.task)}
                                  timeLabel="Sin horario"
                                  savingEstado={
                                    savingTaskId === block.task._id ? savingEstado : null
                                  }
                                  onChangeEstado={changeEstado}
                                  onCancelar={confirmCancelar}
                                />
                              );
                            }
                            return (
                              <TaskCard
                                key={block.item.task._id}
                                task={block.item.task}
                                overdue={isTaskOverdue(block.item.task)}
                                timeLabel={block.item.label}
                                savingEstado={
                                  savingTaskId === block.item.task._id ? savingEstado : null
                                }
                                onChangeEstado={changeEstado}
                                onCancelar={confirmCancelar}
                              />
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};

export default TecnicoTasksPage;
