import { API_BASE_URL } from '../../config/api';
import { getResponseErrorMessage, getErrorMessage } from '../../utils/errorMessage';
import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  CheckSquare,
  CheckCircle,
  Clock,
  Activity,
  Building,
  ChevronRight,
  RefreshCw,
  Wrench,
  Play,
  Bell,
} from 'lucide-react';
import { showError, showSuccess } from '../../utils/toastUtils';
import api from '../../config/api';
import { useAppSelector } from '../../store';
import AvisosPanel from '../avisos/AvisosPanel';

// Caché corto en memoria (45s) para que volver a Inicio desde la barra inferior sea instantáneo
interface TecnicoDashboardCache {
  userId: string;
  ts: number;
  tareas: any[];
  tareasNormales: any[];
}
let dashboardCache: TecnicoDashboardCache | null = null;
const DASHBOARD_CACHE_TTL_MS = 45_000;

const TecnicoDashboard: React.FC = () => {
  const { user } = useAppSelector((state) => state.auth);
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'avisos' ? 'avisos' : 'resumen';
  const setActiveTab = (tab: 'resumen' | 'avisos') => {
    setSearchParams(tab === 'avisos' ? { tab: 'avisos' } : {});
  };

  const hasWarmCache =
    Boolean(user?._id) &&
    dashboardCache?.userId === user?._id &&
    Date.now() - (dashboardCache?.ts || 0) < DASHBOARD_CACHE_TTL_MS;

  const [tareas, setTareas] = useState<any[]>(() => (hasWarmCache ? dashboardCache!.tareas : []));
  const [tareasNormales, setTareasNormales] = useState<any[]>(() =>
    hasWarmCache ? dashboardCache!.tareasNormales : []
  );
  const [loading, setLoading] = useState(!hasWarmCache);
  const [startingTaskId, setStartingTaskId] = useState<string | null>(null);

  const handleQuickStartTask = async (e: React.MouseEvent, t: any) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      setStartingTaskId(t._id);
      await api.put(`/tareas/${t._id}`, {
        numero: t.numero,
        titulo: t.titulo,
        descripcion: t.descripcion || '',
        estado: 'en progreso',
        fechaEjecucion: t.fechaEjecucion || '',
      });
      showSuccess(`Tarea "${t.titulo || t.numero}" iniciada`);
      fetchTareasNormales();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al iniciar la tarea'));
    } finally {
      setStartingTaskId(null);
    }
  };
  const [stats, setStats] = useState({
    total: 0,
    pendientes: 0,
    enProgreso: 0,
    completadas: 0,
    hoy: 0,
  });
  const [statsNormales, setStatsNormales] = useState({
    total: 0,
    completadas: 0,
    enProgreso: 0,
    pendientes: 0,
    canceladas: 0,
    hoy: 0,
  });

  const today = new Date();

  useEffect(() => {
    if (!user?._id) return;
    if (hasWarmCache && dashboardCache) {
      calcularEstadisticas(dashboardCache.tareas);
      calcularEstadisticasNormales(dashboardCache.tareasNormales);
      setLoading(false);
    } else {
      setLoading(true);
    }
    // Mostrar apenas carguen las tareas principales del técnico (sin bloquear esperando consorcio)
    fetchTareasNormales().finally(() => setLoading(false));
    fetchMisTareas();
  }, [user?._id]);

  const fetchMisTareas = async () => {
    try {
      const { data } = await api.get('/tareas-consorcio/mis-tareas', { params: { limit: 60 } });
      const tareasData = data.tasks || data || [];
      setTareas(tareasData);
      calcularEstadisticas(tareasData);
      if (user?._id) {
        dashboardCache = {
          userId: user._id,
          ts: Date.now(),
          tareas: tareasData,
          tareasNormales: dashboardCache?.userId === user._id ? dashboardCache.tareasNormales : [],
        };
      }
    } catch (error) {
      console.error('Error:', error);
      showError(getErrorMessage(error, 'Error al cargar las tareas de consorcio'));
    }
  };

  const fetchTareasNormales = async () => {
    if (!user?._id) return;
    try {
      const { data } = await api.get('/tareas', {
        params: { usuario: user._id, limit: 120 },
      });
      const tareasData = data.data || [];
      setTareasNormales(tareasData);
      calcularEstadisticasNormales(tareasData);
      dashboardCache = {
        userId: user._id,
        ts: Date.now(),
        tareas: dashboardCache?.userId === user._id ? dashboardCache.tareas : [],
        tareasNormales: tareasData,
      };
    } catch (error) {
      console.error('Error:', error);
      setTareasNormales([]);
      setStatsNormales({
        total: 0,
        completadas: 0,
        enProgreso: 0,
        pendientes: 0,
        canceladas: 0,
        hoy: 0,
      });
    }
  };

  const calcularEstadisticas = (tareasData: any[]) => {
    const ahora = new Date();
    const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());

    const estadisticas = tareasData.reduce(
      (acc, tarea) => {
        acc.total++;

        switch (tarea.estado) {
          case 'pendiente':
            acc.pendientes++;
            break;
          case 'en_progreso':
            acc.enProgreso++;
            break;
          case 'completada':
            acc.completadas++;
            break;
        }

        const fechaTarea = new Date(tarea.fechaEjecucion);
        if (fechaTarea >= hoy && fechaTarea < new Date(hoy.getTime() + 24 * 60 * 60 * 1000)) {
          acc.hoy++;
        }

        return acc;
      },
      {
        total: 0,
        pendientes: 0,
        enProgreso: 0,
        completadas: 0,
        hoy: 0,
      }
    );

    setStats(estadisticas);
  };

  const calcularEstadisticasNormales = (tareasData: any[]) => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);

    const todayStr = [
      day.getFullYear(),
      String(day.getMonth() + 1).padStart(2, '0'),
      String(day.getDate()).padStart(2, '0'),
    ].join('-');

    const todayTasks =
      tareasData?.filter((task) => {
        if (!task.fechaEjecucion) return false;

        const taskDate = new Date(task.fechaEjecucion);
        taskDate.setDate(taskDate.getDate() + 1);

        const taskDateStr = [
          taskDate.getFullYear(),
          String(taskDate.getMonth() + 1).padStart(2, '0'),
          String(taskDate.getDate()).padStart(2, '0'),
        ].join('-');

        return taskDateStr === todayStr;
      }) || [];

    setStatsNormales({
      total: tareasData?.length || 0,
      completadas: tareasData?.filter((task) => task.estado === 'completada').length || 0,
      enProgreso: tareasData?.filter((task) => task.estado === 'en progreso').length || 0,
      pendientes: tareasData?.filter((task) => task.estado === 'pendiente').length || 0,
      canceladas: tareasData?.filter((task) => task.estado === 'cancelada').length || 0,
      hoy: todayTasks.length,
    });
  };

  const getEstadoColor = (estado: string) => {
    switch (estado) {
      case 'pendiente':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300';
      case 'en_progreso':
      case 'en progreso':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300';
      case 'completada':
        return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-300';
    }
  };

  const getEstadoTexto = (estado: string) => {
    switch (estado) {
      case 'pendiente':
        return 'Pendiente';
      case 'en_progreso':
      case 'en progreso':
        return 'En Progreso';
      case 'completada':
        return 'Completada';
      default:
        return estado;
    }
  };

  const formatDate = (fecha: string) => {
    return new Date(fecha).toLocaleDateString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const StatCard = ({
    name,
    value,
    icon: Icon,
    tone,
    hint,
  }: {
    name: string;
    value: number;
    icon: React.ElementType;
    tone: { bar: string; icon: string };
    hint?: string;
  }) => (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm hover:shadow-md transition-all">
      <div className={`absolute left-0 top-0 right-0 h-1 ${tone.bar}`} />
      <div className="flex items-start justify-between gap-3 pt-1">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{name}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">{value}</p>
          {hint && <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
        </div>
        <div className={`p-3 rounded-xl shadow-sm ${tone.icon}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[16rem]">
        <RefreshCw className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            {today.toLocaleDateString('es-AR', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Hola, {user?.nombre?.split(' ')[0] || 'técnico'}
          </h1>
        </div>
      </div>

      {/* Tabs: Mis Tareas | Avisos */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-700 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('resumen')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'resumen'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
          }`}
        >
          <Wrench className="h-4 w-4" />
          Mis Tareas
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('avisos')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'avisos'
              ? 'bg-orange-500 text-white shadow-sm'
              : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
          }`}
        >
          <Bell className="h-4 w-4" />
          Avisos
        </button>
      </div>

      {activeTab === 'avisos' ? (
        <AvisosPanel />
      ) : (
        <>
      {/* Hero Banner alineado al Dashboard principal con 5 KPIs integrados */}
      <div className="relative shrink-0 overflow-hidden rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md">
        <div className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20">
              <Wrench className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                Panel del Técnico
              </h2>
              <p className="text-sm text-white/85">
                Resumen en tiempo real de tus tareas generales y de consorcio.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                fetchMisTareas();
                fetchTareasNormales();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Actualizar
            </button>
            <Link
              to="/tasks"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-900 hover:bg-white/90 shadow-sm"
            >
              Mis tareas <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="relative grid grid-cols-2 lg:grid-cols-5 gap-3 mt-5">
          {[
            { label: 'Para Hoy', value: statsNormales.hoy + stats.hoy, to: '/tasks', highlight: true },
            { label: 'En Progreso', value: statsNormales.enProgreso + stats.enProgreso, to: '/tasks' },
            { label: 'Pendientes', value: statsNormales.pendientes + stats.pendientes, to: '/tasks' },
            { label: 'Completadas', value: statsNormales.completadas + stats.completadas, to: '/tasks' },
            { label: 'Consorcio', value: stats.total, to: '/tecnico/tareas-consorcio' },
          ].map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className={`rounded-xl p-3.5 border transition-all hover:scale-[1.01] ${
                item.highlight
                  ? 'bg-white text-slate-900 border-white shadow-sm'
                  : 'bg-white/12 hover:bg-white/20 text-white border-white/15'
              }`}
            >
              <p className={`text-xs font-medium ${item.highlight ? 'text-slate-500' : 'text-sky-100'}`}>
                {item.label}
              </p>
              <p className="text-2xl sm:text-3xl font-bold mt-1">{item.value}</p>
            </Link>
          ))}
        </div>
      </div>

      {/* Acceso directo a las tareas de hoy (optimizado para abrir con 1 toque en celular) */}
      {(() => {
        const ymdHoy = [
          today.getFullYear(),
          String(today.getMonth() + 1).padStart(2, '0'),
          String(today.getDate()).padStart(2, '0'),
        ].join('-');
        const hoyList = tareasNormales
          .filter((t) => typeof t.fechaEjecucion === 'string' && t.fechaEjecucion.slice(0, 10) === ymdHoy)
          .sort((a, b) => {
            const rank = (e: string) => (e === 'en progreso' ? 0 : e === 'pendiente' ? 1 : 2);
            return rank(a.estado) - rank(b.estado);
          });
        if (hoyList.length === 0) return null;
        return (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Tus tareas de hoy ({hoyList.length})
              </h2>
              <Link
                to="/tasks"
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Ver todas
              </Link>
            </div>
            <div className="space-y-2.5">
              {hoyList.map((t) => (
                <Link
                  key={t._id}
                  to={`/tasks/${t._id}`}
                  className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm active:scale-[0.99] transition-transform"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          t.estado === 'completada'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                            : t.estado === 'en progreso'
                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
                        }`}
                      >
                        {t.estado}
                      </span>
                      {t.franja_horaria && (
                        <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {t.franja_horaria}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {t.titulo || `Orden #${t.numero}`}
                    </p>
                    {t.direccion && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {t.direccion}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {t.estado === 'pendiente' && (
                      <button
                        type="button"
                        disabled={startingTaskId === t._id}
                        onClick={(e) => handleQuickStartTask(e, t)}
                        title="Iniciar tarea rápido"
                        className="inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm active:scale-95 disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        {startingTaskId === t._id ? '...' : 'Iniciar'}
                      </button>
                    )}
                    <ChevronRight className="h-5 w-5 text-slate-400" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        );
      })()}

      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
          Tareas normales
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
          <StatCard
            name="Total"
            value={statsNormales.total}
            icon={CheckSquare}
            tone={{ bar: 'bg-blue-500', icon: 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' }}
          />
          <StatCard
            name="Completadas"
            value={statsNormales.completadas}
            icon={CheckCircle}
            tone={{ bar: 'bg-emerald-500', icon: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400' }}
          />
          <StatCard
            name="En progreso"
            value={statsNormales.enProgreso}
            icon={Clock}
            tone={{ bar: 'bg-amber-500', icon: 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400' }}
          />
          <StatCard
            name="Pendientes"
            value={statsNormales.pendientes}
            icon={Calendar}
            tone={{ bar: 'bg-orange-500', icon: 'bg-orange-50 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400' }}
          />
          <StatCard
            name="Para hoy"
            value={statsNormales.hoy}
            icon={Calendar}
            tone={{ bar: 'bg-blue-500', icon: 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' }}
          />
        </div>
      </div>

      <div>
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
          Tareas de consorcio
        </h2>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            name="Total"
            value={stats.total}
            icon={Building}
            tone={{ bar: 'bg-blue-500', icon: 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' }}
          />
          <StatCard
            name="Pendientes"
            value={stats.pendientes}
            icon={Clock}
            tone={{ bar: 'bg-amber-500', icon: 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400' }}
          />
          <StatCard
            name="En progreso"
            value={stats.enProgreso}
            icon={Activity}
            tone={{ bar: 'bg-orange-500', icon: 'bg-orange-50 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400' }}
          />
          <StatCard
            name="Completadas"
            value={stats.completadas}
            icon={CheckCircle}
            tone={{ bar: 'bg-emerald-500', icon: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400' }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Tareas normales</h2>
          <div className="space-y-3">
            <Link
              to="/tasks"
              className="flex items-center justify-between p-4 rounded-xl bg-blue-50/80 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <Calendar className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                <span className="text-sm font-medium text-blue-700 dark:text-blue-300">Ver tareas normales</span>
              </div>
              <ChevronRight className="h-4 w-4 text-blue-600 dark:text-blue-400 group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link
              to="/calendar"
              className="flex items-center justify-between p-4 rounded-xl bg-slate-50 dark:bg-slate-700/50 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <Calendar className="h-5 w-5 text-slate-600 dark:text-slate-400" />
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Calendario</span>
              </div>
              <ChevronRight className="h-4 w-4 text-slate-500 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Tareas de consorcio</h2>
          <div className="space-y-3">
            <Link
              to="/tecnico/tareas-consorcio"
              className="flex items-center justify-between p-4 rounded-xl bg-orange-50/80 dark:bg-orange-900/20 hover:bg-orange-100 dark:hover:bg-orange-900/30 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <Wrench className="h-5 w-5 text-orange-600 dark:text-orange-400" />
                <span className="text-sm font-medium text-orange-700 dark:text-orange-300">Ver tareas de consorcio</span>
              </div>
              <ChevronRight className="h-4 w-4 text-orange-600 dark:text-orange-400 group-hover:translate-x-1 transition-transform" />
            </Link>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Próximas tareas normales</h2>
          <Link to="/tasks" className="text-sm text-blue-600 dark:text-blue-400 hover:text-blue-700">
            Ver todas
          </Link>
        </div>
        {tareasNormales.length > 0 ? (
          <div className="space-y-3">
            {tareasNormales.slice(0, 5).map((tarea) => (
              <div
                key={tarea._id}
                className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-700/40"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{tarea.titulo}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tarea.cliente || 'Sin cliente'} • {formatDate(tarea.fechaEjecucion)}
                  </p>
                </div>
                <span className={`ml-3 px-2 py-1 text-xs font-medium rounded-full ${getEstadoColor(tarea.estado)}`}>
                  {getEstadoTexto(tarea.estado)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8">
            <Calendar className="mx-auto h-10 w-10 text-slate-400" />
            <h3 className="mt-2 text-sm font-medium text-slate-900 dark:text-white">No tienes tareas normales</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Las tareas normales asignadas aparecerán aquí
            </p>
          </div>
        )}
      </div>

      {tareas.length > 0 && (
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Próximas tareas de consorcio</h2>
            <Link
              to="/tecnico/tareas-consorcio"
              className="text-sm text-orange-600 dark:text-orange-400 hover:text-orange-700"
            >
              Ver todas
            </Link>
          </div>
          <div className="space-y-3">
            {tareas.slice(0, 5).map((tarea) => (
              <div
                key={tarea._id}
                className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-700/40"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{tarea.titulo}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {tarea.cliente} • {formatDate(tarea.fechaEjecucion)}
                  </p>
                </div>
                <span className={`ml-3 px-2 py-1 text-xs font-medium rounded-full ${getEstadoColor(tarea.estado)}`}>
                  {getEstadoTexto(tarea.estado)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};

export default TecnicoDashboard;
