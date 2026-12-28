import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../../config/api';
import {
  Activity,
  AlertTriangle,
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  PlusCircle,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import { showError } from '../../utils/toastUtils';
import ListaBusqueda from '../common/ListaBusqueda';

interface ActividadItem {
  _id: string;
  actor: string;
  actorNombre: string;
  actorRol: string;
  categoria: 'admin' | 'tecnico';
  modulo: string;
  accion: string;
  sensible: boolean;
  entidadId: string;
  entidadLabel: string;
  resumen: string;
  createdAt: string;
}

interface ActorResumen {
  _id: string;
  nombre: string;
  rol: string;
  totalAcciones: number;
  sensibles: number;
  creadas: number;
  cambiosEstado: number;
  resolucionesSeguro: number;
  informesCargados: number;
  avisosCreados: number;
  ultimaActividad: string;
}

interface ActorOption {
  _id: string;
  nombre: string;
  email: string;
  rol: string;
}

interface Props {
  categoria: 'admin' | 'tecnico';
}

const ACCION_META: Record<
  string,
  { label: string; badge: string; iconBg: string; icon: React.ReactNode }
> = {
  crear: {
    label: 'Nueva tarea',
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
    iconBg: 'bg-blue-500 text-white',
    icon: <PlusCircle className="h-4 w-4" />,
  },
  editar: {
    label: 'Edición',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
    iconBg: 'bg-slate-500 text-white',
    icon: <Pencil className="h-4 w-4" />,
  },
  cambio_estado: {
    label: 'Estado',
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200',
    iconBg: 'bg-indigo-500 text-white',
    icon: <CheckCircle2 className="h-4 w-4" />,
  },
  asignar_tecnico: {
    label: 'Asignación',
    badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/40 dark:text-cyan-200',
    iconBg: 'bg-cyan-500 text-white',
    icon: <Users className="h-4 w-4" />,
  },
  resolver_seguro: {
    label: 'Seguro',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
    iconBg: 'bg-emerald-500 text-white',
    icon: <Shield className="h-4 w-4" />,
  },
  cargar_informe: {
    label: 'Presupuesto',
    badge: 'bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-200',
    iconBg: 'bg-teal-500 text-white',
    icon: <FileText className="h-4 w-4" />,
  },
  cargar_material_real: {
    label: 'Material real',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
    iconBg: 'bg-emerald-600 text-white',
    icon: <Wrench className="h-4 w-4" />,
  },
  eliminar: {
    label: 'Eliminado',
    badge: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
    iconBg: 'bg-red-500 text-white',
    icon: <Trash2 className="h-4 w-4" />,
  },
  crear_aviso: {
    label: 'Aviso',
    badge: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200',
    iconBg: 'bg-purple-500 text-white',
    icon: <Bell className="h-4 w-4" />,
  },
  cambiar_rol: {
    label: 'Cambio de rol',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
    iconBg: 'bg-amber-500 text-white',
    icon: <Shield className="h-4 w-4" />,
  },
  crear_gasto: {
    label: 'Gasto',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
    iconBg: 'bg-amber-500 text-white',
    icon: <AlertTriangle className="h-4 w-4" />,
  },
};

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getInitials(name: string): string {
  const parts = String(name || 'U').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'U';
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

const SuperAdminSupervision: React.FC<Props> = ({ categoria }) => {
  const [rango, setRango] = useState<'hoy' | '7d' | '30d' | 'todo'>('7d');
  const [actorId, setActorId] = useState<string>('');
  const [modulo, setModulo] = useState<string>('all');
  const [soloSensibles, setSoloSensibles] = useState<boolean>(false);
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [loading, setLoading] = useState<boolean>(true);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);
  const [items, setItems] = useState<ActividadItem[]>([]);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [totales, setTotales] = useState({ total: 0, sensibles: 0, actoresActivos: 0 });
  const [resumenPorActor, setResumenPorActor] = useState<ActorResumen[]>([]);
  const [actores, setActores] = useState<ActorOption[]>([]);

  useEffect(() => {
    setActorId('');
    setModulo('all');
    setSoloSensibles(false);
    setSearch('');
    setPage(1);
  }, [categoria]);

  const buildParams = useCallback(() => {
    const params: Record<string, string> = {
      categoria,
      page: String(page),
      limit: '25',
    };
    if (actorId) params.actorId = actorId;
    if (modulo !== 'all') params.modulo = modulo;
    if (soloSensibles) params.soloSensibles = 'true';
    if (search.trim()) params.q = search.trim();

    const now = new Date();
    if (rango === 'hoy') {
      params.desde = toYmd(now);
      params.hasta = toYmd(now);
    } else if (rango === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      params.desde = toYmd(d);
      params.hasta = toYmd(now);
    } else if (rango === '30d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 29);
      params.desde = toYmd(d);
      params.hasta = toYmd(now);
    }
    return params;
  }, [categoria, page, actorId, modulo, soloSensibles, search, rango]);

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get('/actividad', { params: buildParams() });
      setItems(data.items || []);
      setTotalPages(data.totalPages || 1);
      setTotales(data.totales || { total: 0, sensibles: 0, actoresActivos: 0 });
      setResumenPorActor(data.resumenPorActor || []);
      setActores(data.actores || []);
      setLastUpdated(new Date());
    } catch (err: any) {
      if (!silent) {
        showError(err?.response?.data?.message || 'No se pudo cargar la supervisión');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  // Auto-refresh silencioso cada 20s mientras la pestaña esté visible
  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchData(true);
      }
    }, 20000);
    return () => window.clearInterval(id);
  }, [autoRefresh, fetchData]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const params = buildParams();
      delete params.page;
      delete params.limit;
      const resp = await api.get('/actividad/export', { params, responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([resp.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `supervision-${categoria}-${toYmd(new Date())}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      showError('No se pudo exportar el Excel');
    } finally {
      setExporting(false);
    }
  };

  const isAdminView = categoria === 'admin';
  const maxActorTotal = Math.max(1, ...resumenPorActor.map((r) => r.totalAcciones || 0));

  return (
    <div className="space-y-6">
      {/* Banner superior llamativo con rango de fechas y exportar */}
      <div
        className={`rounded-2xl p-5 sm:p-6 text-white shadow-md ${
          isAdminView
            ? 'bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600'
            : 'bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-xl bg-white/15 backdrop-blur-sm">
              {isAdminView ? <Shield className="h-6 w-6" /> : <Wrench className="h-6 w-6" />}
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight">
                {isAdminView ? 'Supervisión de Administradores' : 'Supervisión de Técnicos'}
              </h2>
              <p className="text-sm text-white/85">
                {isAdminView
                  ? 'Control rápido de tareas cargadas, estados, seguros, avisos y movimientos sensibles.'
                  : 'Seguimiento en un vistazo de inicios, cierres, presupuestos y material real.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-black/20 p-1 rounded-xl">
              {(['hoy', '7d', '30d', 'todo'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setRango(r);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    rango === r ? 'bg-white text-slate-900 shadow-sm' : 'text-white/85 hover:text-white'
                  }`}
                >
                  {r === 'hoy' ? 'Hoy' : r === '7d' ? '7 días' : r === '30d' ? '30 días' : 'Todo'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              title={
                lastUpdated
                  ? `Última actualización: ${lastUpdated.toLocaleTimeString('es-AR')}`
                  : 'Auto-actualización cada 20 segundos'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                autoRefresh
                  ? 'bg-emerald-400/25 text-white border border-emerald-300/40'
                  : 'bg-black/20 text-white/70 border border-white/15'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  autoRefresh ? 'bg-emerald-300 animate-pulse' : 'bg-white/40'
                }`}
              />
              {autoRefresh ? 'En vivo' : 'Pausado'}
            </button>

            <button
              type="button"
              onClick={() => fetchData(false)}
              title="Actualizar ahora"
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-900 hover:bg-white/90 shadow-sm disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {exporting ? 'Exportando...' : 'Excel'}
            </button>
          </div>
        </div>

        {/* 3 KPIs integrados en el hero */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          <div className="rounded-xl bg-white/15 backdrop-blur-sm px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-xs text-white/80">Total movimientos</p>
              <p className="text-2xl font-extrabold mt-0.5">{totales.total}</p>
            </div>
            <Activity className="h-6 w-6 text-white/80" />
          </div>

          <div className="rounded-xl bg-white/15 backdrop-blur-sm px-4 py-3 flex items-center justify-between">
            <div>
              <p className="text-xs text-white/80">
                {isAdminView ? 'Admins activos' : 'Técnicos activos'}
              </p>
              <p className="text-2xl font-extrabold mt-0.5">{totales.actoresActivos}</p>
            </div>
            {isAdminView ? <Users className="h-6 w-6 text-white/80" /> : <Wrench className="h-6 w-6 text-white/80" />}
          </div>

          <button
            type="button"
            onClick={() => {
              setSoloSensibles((v) => !v);
              setPage(1);
            }}
            className={`text-left rounded-xl px-4 py-3 flex items-center justify-between transition-all cursor-pointer ${
              soloSensibles
                ? 'bg-amber-400 text-slate-900 shadow-md ring-2 ring-white'
                : 'bg-white/15 hover:bg-white/25 backdrop-blur-sm text-white'
            }`}
          >
            <div>
              <p className={`text-xs ${soloSensibles ? 'text-slate-800 font-semibold' : 'text-white/80'}`}>
                Movimientos sensibles {soloSensibles ? '· ACTIVO' : ''}
              </p>
              <p className="text-2xl font-extrabold mt-0.5">{totales.sensibles}</p>
            </div>
            <AlertTriangle className={`h-6 w-6 ${soloSensibles ? 'text-slate-900' : 'text-amber-300'}`} />
          </button>
        </div>
      </div>

      {/* Tarjetas visuales por persona (lo justo y necesario) */}
      {resumenPorActor.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {resumenPorActor.map((r) => {
            const selected = actorId === String(r._id);
            const pct = Math.max(12, Math.round((r.totalAcciones / maxActorTotal) * 100));
            return (
              <button
                key={String(r._id)}
                type="button"
                onClick={() => {
                  setActorId(selected ? '' : String(r._id));
                  setPage(1);
                }}
                className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer shadow-sm ${
                  selected
                    ? isAdminView
                      ? 'bg-purple-50 dark:bg-purple-900/25 border-purple-500 shadow-purple-500/15'
                      : 'bg-emerald-50 dark:bg-emerald-900/25 border-emerald-500 shadow-emerald-500/15'
                    : 'bg-white dark:bg-gray-800 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`h-10 w-10 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0 ${
                        isAdminView
                          ? 'bg-gradient-to-br from-purple-500 to-indigo-600'
                          : 'bg-gradient-to-br from-emerald-500 to-teal-600'
                      }`}
                    >
                      {getInitials(r.nombre)}
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {r.nombre}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Último: {formatShortTime(r.ultimaActividad)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xl font-extrabold text-slate-900 dark:text-white leading-none">
                      {r.totalAcciones}
                    </p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">
                      acciones
                    </p>
                  </div>
                </div>

                {/* Barra visual de actividad */}
                <div className="mt-3 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      isAdminView ? 'bg-purple-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Solo 3 métricas clave */}
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  {isAdminView ? (
                    <>
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium">
                        {r.creadas} creadas
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-medium">
                        {r.cambiosEstado} estados
                      </span>
                      {r.resolucionesSeguro > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 font-medium">
                          {r.resolucionesSeguro} seguro
                        </span>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 font-medium">
                        {r.cambiosEstado} estados
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 font-medium">
                        {r.informesCargados} informes/mat.
                      </span>
                    </>
                  )}
                  {r.sensibles > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-semibold">
                      {r.sensibles} sensibles
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Barra de filtros limpia */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <ListaBusqueda
          compact
          value={actorId}
          onChange={(id) => {
            setActorId(id);
            setPage(1);
          }}
          placeholder={isAdminView ? 'Buscar admin por nombre' : 'Buscar técnico por nombre'}
          emptyLabel={isAdminView ? 'Todos los admins' : 'Todos los técnicos'}
          inputClassName="rounded-xl py-2.5 shadow-sm border-slate-200 dark:border-slate-700"
          options={actores.map((a) => ({
            value: a._id,
            label: a.nombre,
          }))}
        />

        <select
          value={modulo}
          onChange={(e) => {
            setModulo(e.target.value);
            setPage(1);
          }}
          className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-sm text-slate-900 dark:text-white shadow-sm"
        >
          <option value="all">Todos los módulos</option>
          <option value="tarea">Tareas</option>
          <option value="seguro">Seguro / Informes</option>
          {isAdminView && <option value="aviso">Avisos</option>}
          {isAdminView && <option value="usuario">Usuarios / Roles</option>}
          {isAdminView && <option value="gasto">Gastos</option>}
        </select>

        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Buscar tarea o acción..."
            className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-sm text-slate-900 dark:text-white shadow-sm"
          />
        </div>
      </div>

      {/* Línea de tiempo visual */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            Cargando movimientos...
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No hay movimientos con estos filtros.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-700/60">
            {items.map((item) => {
              const meta = ACCION_META[item.accion] || {
                label: item.accion,
                badge: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
                iconBg: 'bg-slate-500 text-white',
                icon: <Activity className="h-4 w-4" />,
              };
              const isTaskLink =
                (item.modulo === 'tarea' || item.modulo === 'seguro') &&
                Boolean(item.entidadId) &&
                item.accion !== 'eliminar';

              return (
                <li
                  key={item._id}
                  className={`px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 transition-colors ${
                    item.sensible
                      ? 'bg-amber-50/40 dark:bg-amber-900/10 hover:bg-amber-50/80 dark:hover:bg-amber-900/20'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 shadow-sm ${
                        item.sensible ? 'bg-amber-500 text-white' : meta.iconBg
                      }`}
                    >
                      {item.sensible ? <AlertTriangle className="h-4 w-4" /> : meta.icon}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {item.actorNombre}
                        </span>
                        <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${meta.badge}`}>
                          {meta.label}
                        </span>
                        {item.sensible && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200 font-bold">
                            Sensible
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                        {item.resumen}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap">
                      {formatShortTime(item.createdAt)}
                    </span>
                    {isTaskLink && (
                      <Link
                        to={`/tasks/${item.entidadId}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors whitespace-nowrap"
                      >
                        Ver tarea <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg font-semibold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Anterior
            </button>
            <span className="text-slate-500 dark:text-slate-400">
              Página {page} de {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded-lg font-semibold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              Siguiente
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default SuperAdminSupervision;
