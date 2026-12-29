import api from '../../config/api';
import React, { useEffect, useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchTasks, fetchTasksResumen, setFilters } from '../../store/slices/tasksSlice';
import { fetchUsers } from '../../store/slices/usersSlice';
import { fetchEspecialidades } from '../../store/slices/especialidadesSlice';
import UpcomingTasksFilter from '../filters/UpcomingTasksFilter';
import type { TaskFilters } from '../../types';
import { isAdminRole, isSuperAdmin } from '../../utils/roles';
import SuperAdminSupervision from './SuperAdminSupervision';
import ConsorcioDashboard from '../admin/ConsorcioDashboard';
import AvisosPanel from '../avisos/AvisosPanel';
import { 
  Calendar, 
  CheckCircle, 
  CheckCircle2,
  Clock, 
  Users, 
  AlertCircle,
  Activity,
  ChevronRight,
  BarChart2,
  Settings,
  ArrowRight,
  XCircle,
  Tag,
  Shield,
  Wrench,
  Building,
  Bell
} from 'lucide-react';

type TasksResumen = {
  total: number;
  pendiente: number;
  'en progreso': number;
  reprogramada: number;
  completada: number;
  cancelada: number;
  hoy: number;
};

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  const { tasks, loading: tasksLoading } = useAppSelector((state) => state.tasks);
  const { users } = useAppSelector((state) => state.users);
  const { especialidades } = useAppSelector((state) => state.especialidades);
  
  // KPIs de consorcio (conteos, sin listado completo)
  const [consorcioResumen, setConsorcioResumen] = useState<{
    total: number;
    pendiente_confirmacion: number;
  } | null>(null);
  const [resumen, setResumen] = useState<TasksResumen | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTabState] = useState<'resumen' | 'consorcios' | 'avisos' | 'supervision_admins' | 'supervision_tecnicos'>(
    initialTab === 'avisos' || initialTab === 'consorcios' ? initialTab : 'resumen'
  );
  const setActiveTab = (tab: 'resumen' | 'consorcios' | 'avisos' | 'supervision_admins' | 'supervision_tecnicos') => {
    setActiveTabState(tab);
    if (tab === 'resumen') setSearchParams({});
    else setSearchParams({ tab });
  };
  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'avisos' || t === 'consorcios' || t === 'supervision_admins' || t === 'supervision_tecnicos') {
      setActiveTabState(t);
    } else if (!t) {
      setActiveTabState('resumen');
    }
  }, [searchParams]);
  const viewerIsSuper = isSuperAdmin(user);
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const todayStr = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, '0'),
    String(today.getDate()).padStart(2, '0')
  ].join('-')

  const todayTasks = tasks?.filter(task => {
    if (!task.fechaEjecucion) return false;

    const taskDate = new Date(task.fechaEjecucion);
    taskDate.setDate(taskDate.getDate() + 1);
    
    const taskDateStr = [
      taskDate.getFullYear(),
      String(taskDate.getMonth() + 1).padStart(2, '0'),
      String(taskDate.getDate()).padStart(2, '0')
    ].join('-')
    
    return taskDateStr === todayStr;
  }) || [];
  
  const [currentFilters, setCurrentFilters] = useState<TaskFilters>({
    upcomingFilter: 'day',
  });

  const fetchConsorcioResumen = async () => {
    if (!isAdminRole(user)) {
      return;
    }

    try {
      const { data } = await api.get('/tareas-consorcio/resumen');
      const payload = data?.data || {};
      setConsorcioResumen({
        total: Number(payload.total) || 0,
        pendiente_confirmacion: Number(payload.pendiente_confirmacion) || 0,
      });
    } catch (error) {
      console.error('Error al cargar resumen de consorcio:', error);
      setConsorcioResumen(null);
    }
  };

  useEffect(() => {
    dispatch(fetchTasks(currentFilters));
    dispatch(fetchTasksResumen({}))
      .unwrap()
      .then((data) => setResumen(data))
      .catch(() => setResumen(null));
    if (isAdminRole(user)) {
      dispatch(fetchUsers());
      dispatch(fetchEspecialidades());
      fetchConsorcioResumen();
    }
  }, [dispatch, user?.rol, currentFilters]);

  const handleFiltersChange = (updatedFilters: TaskFilters) => {
    const mergedFilters = {
      ...currentFilters,
      ...updatedFilters,
      ...Object.fromEntries(
        Object.entries(updatedFilters).filter(([_, v]) => v !== undefined)
      )
    };
    
    setCurrentFilters(mergedFilters);
    dispatch(setFilters(mergedFilters));
  };

  const completedTasks = resumen?.completada ?? (tasks?.filter(task => task.estado === 'completada').length || 0);
  const pendingTasks = resumen?.pendiente ?? (tasks?.filter(task => task.estado === 'pendiente').length || 0);
  const inProgressTasks = resumen?.['en progreso'] ?? (tasks?.filter(task => task.estado === 'en progreso').length || 0);
  const canceledTasks = resumen?.cancelada ?? (tasks?.filter(task => task.estado === 'cancelada').length || 0);
  const rescheduledTasks = resumen?.reprogramada ?? (tasks?.filter(task => task.estado === 'reprogramada').length || 0);
  const myTasks = tasks?.filter(task => 
    task.creadoPor?._id === user?._id || 
    task.tecnicos?.some(tecnico => tecnico._id === user?._id)
  ) || [];

  // KPIs globales desde /tareas/resumen (no dependen de la ventana cargada)
  const totalTasks = resumen?.total ?? (tasks?.length || 0);
  const todayCount = resumen?.hoy ?? todayTasks.length;
  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
  const progressRate = totalTasks > 0 ? Math.round((inProgressTasks / totalTasks) * 100) : 0;
  const pendingRate = totalTasks > 0 ? Math.round((pendingTasks / totalTasks) * 100) : 0;
  const canceledRate = totalTasks > 0 ? Math.round((canceledTasks / totalTasks) * 100) : 0;
  const rescheduledRate = totalTasks > 0 ? Math.round((rescheduledTasks / totalTasks) * 100) : 0;

  const totalConsorcioTasks = consorcioResumen?.total ?? 0;
  const consorcioPendientesConfirmacion = consorcioResumen?.pendiente_confirmacion ?? 0;

  const stats = [
    {
      name: 'Tareas Totales',
      value: totalTasks,
      icon: Activity,
      color: 'bg-blue-500',
      change: 'Administrar tareas',
      changeType: 'neutral',
      hideChange: false,
      description: 'Gestiona todas las tareas del sistema',
      showDescription: true
    },
    {
      name: 'Completadas',
      value: completedTasks,
      icon: CheckCircle,
      color: 'bg-green-500',
      change: `${completionRate}% del total`,
      changeType: completionRate > 50 ? 'positive' : 'neutral'
    },
    {
      name: 'En Progreso',
      value: inProgressTasks,
      icon: Clock,
      color: 'bg-yellow-500',
      change: `${progressRate}% del total`,
      changeType: 'neutral'
    },
    {
      name: 'Pendientes',
      value: pendingTasks,
      icon: AlertCircle,
      color: 'bg-amber-500',
      change: `${pendingRate}% del total`,
      changeType: pendingRate > 70 ? 'negative' : 'neutral'
    },
    {
      name: 'Canceladas',
      value: canceledTasks,
      icon: XCircle,
      color: 'bg-red-500',
      change: `${canceledRate}% del total`,
      changeType: 'neutral',
      description: 'Tareas que han sido canceladas',
      showDescription: false
    },
    {
      name: 'Reprogramadas',
      value: rescheduledTasks,
      icon: Clock,
      color: 'bg-orange-500',
      change: `${rescheduledRate}% del total`,
      changeType: 'neutral',
      description: 'Tareas cuya fecha de ejecución cambió',
      showDescription: false
    }
  ];

  // Add today's tasks card for all users
  stats.push({
    name: 'Tareas del Día',
    value: todayCount,
    icon: Calendar,
    color: 'bg-cyan-500',
    change: 'Ver tareas de hoy',
    changeType: 'neutral',
    hideChange: false,
    description: 'Tareas programadas para hoy',
    showDescription: true
  });

  if (isAdminRole(user)) {
    stats.push(
      {
        name: 'Usuarios',
        value: users?.length || 0,
        icon: Users,
        color: 'bg-orange-500',
        change: 'Gestionar usuarios',
        changeType: 'neutral',
        hideChange: false,
        description: 'Administra los usuarios del sistema',
        showDescription: true
      },
      {
        name: 'Especialidades',
        value: especialidades?.length || 0,
        icon: Tag,
        color: 'bg-teal-500',
        change: 'Gestionar especialidades',
        changeType: 'neutral',
        hideChange: false,
        description: 'Administra las especialidades',
        showDescription: true
      },
      {
        name: 'Tareas de Consorcio',
        value: totalConsorcioTasks,
        icon: BarChart2,
        color: 'bg-orange-500',
        change: 'Gestionar tareas de consorcio',
        changeType: 'neutral',
        hideChange: false,
        description: 'Todas las tareas de consorcio del sistema',
        showDescription: true
      },
      {
        name: 'Pendientes de Confirmación',
        value: consorcioPendientesConfirmacion,
        icon: Clock,
        color: 'bg-yellow-500',
        change: 'Confirmar tareas',
        changeType: 'neutral',
        hideChange: false,
        description: 'Tareas esperando confirmación de admin de consorcio',
        showDescription: true
      }
    );
  }

  const recentTasks = tasks
    ? [...tasks] // Create a new array to avoid modifying the original
      .sort((a, b) => new Date(b.fechaCreacion).getTime() - new Date(a.fechaCreacion).getTime())
      .slice(0, 5)
    : [];

  // Función para formatear fechas en la zona horaria de Argentina
  const formatDateToArgentina = (dateString: string) => {
    if (!dateString) return '';
    
    // Crear la fecha y ajustar a la zona horaria de Argentina (UTC-3)
    const date = new Date(dateString);
    
    // Ajustar la fecha sumando 3 horas para compensar la diferencia con UTC
    const adjustedDate = new Date(date.getTime() + (3 * 60 * 60 * 1000));
    
    const options: Intl.DateTimeFormatOptions = {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'America/Argentina/Buenos_Aires'
    };
    
    return adjustedDate.toLocaleDateString('es-AR', options);
  };

  return (
    <div className="space-y-8">
      {/* Header compacto */}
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
            Hola, {user?.nombre?.split(' ')[0] || 'equipo'}
          </h1>
        </div>
      </div>

      {/* Tabs de nivel superior del Dashboard (Admin y Super Admin) */}
      {isAdminRole(user) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-700 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('resumen')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'resumen'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
            }`}
          >
            <BarChart2 className="h-4 w-4" />
            Tareas Generales
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('consorcios')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
              activeTab === 'consorcios'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
            }`}
          >
            <Building className="h-4 w-4" />
            Consorcios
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
          {viewerIsSuper && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('supervision_admins')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  activeTab === 'supervision_admins'
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
                }`}
              >
                <Shield className="h-4 w-4" />
                Supervisión Admins
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('supervision_tecnicos')}
                className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  activeTab === 'supervision_tecnicos'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
                }`}
              >
                <Wrench className="h-4 w-4" />
                Supervisión Técnicos
              </button>
            </>
          )}
        </div>
      )}

      {isAdminRole(user) && activeTab === 'consorcios' ? (
        <ConsorcioDashboard />
      ) : isAdminRole(user) && activeTab === 'avisos' ? (
        <AvisosPanel />
      ) : viewerIsSuper && activeTab === 'supervision_admins' ? (
        <SuperAdminSupervision categoria="admin" />
      ) : viewerIsSuper && activeTab === 'supervision_tecnicos' ? (
        <SuperAdminSupervision categoria="tecnico" />
      ) : (
        <>
      {/* Hero estilo moderno con KPIs principales integrados */}
      <div className="shrink-0 rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-xl bg-white/15 backdrop-blur-sm">
              <BarChart2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                Panel de Tareas Generales
              </h2>
              <p className="text-sm text-white/85">
                Vista operativa en tiempo real de todas las tareas, estados y equipo.
              </p>
            </div>
          </div>

          {isAdminRole(user) && (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to="/admin/analytics"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/15 hover:bg-white/25 text-white transition-colors"
              >
                <Activity className="h-3.5 w-3.5" />
                Análisis
              </Link>
              <Link
                to="/tasks"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-900 hover:bg-white/90 shadow-sm"
              >
                Ver todas <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>

        {/* 5 KPIs principales integrados en el hero (clickeables) */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mt-5">
          {['Tareas Totales', 'Tareas del Día', 'Pendientes', 'En Progreso', 'Completadas'].map((key) => {
            const st = stats.find((s) => s.name === key);
            if (!st) return null;
            const isToday = key === 'Tareas del Día';
            const isDone = key === 'Completadas';
            const handleHeroClick = () => {
              if (key === 'Tareas Totales') navigate('/tasks');
              else if (key === 'Tareas del Día') navigate('/tasks?fecha=' + today.toISOString().split('T')[0]);
              else if (isAdminRole(user)) navigate('/admin/analytics');
            };
            return (
              <button
                key={key}
                type="button"
                onClick={handleHeroClick}
                className={`text-left rounded-xl px-4 py-3 transition-all cursor-pointer ${
                  isToday
                    ? 'bg-amber-400/95 text-slate-900 hover:bg-amber-300 shadow-sm'
                    : isDone
                    ? 'bg-emerald-400/95 text-slate-900 hover:bg-emerald-300 shadow-sm'
                    : 'bg-white/15 hover:bg-white/25 backdrop-blur-sm text-white'
                }`}
              >
                <p className={`text-xs ${isToday || isDone ? 'font-semibold text-slate-800' : 'text-white/80'}`}>
                  {st.name}
                </p>
                <p className="text-2xl font-extrabold mt-0.5">{st.value}</p>
                {!st.hideChange && st.change && (
                  <p className={`text-[11px] mt-0.5 truncate ${isToday || isDone ? 'text-slate-800/90 font-medium' : 'text-white/80'}`}>
                    {st.change}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {isAdminRole(user) && (
        <UpcomingTasksFilter
          filters={currentFilters}
          onFiltersChange={handleFiltersChange}
        />
      )}

      {/* KPIs secundarios en una sola fila simétrica */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {stats
          .filter(
            (s) =>
              !['Tareas Totales', 'Tareas del Día', 'Pendientes', 'En Progreso', 'Completadas'].includes(
                s.name
              )
          )
          .map((stat) => {
          const Icon = stat.icon;
          const clickable =
            stat.name === 'Usuarios' ||
            stat.name === 'Especialidades' ||
            stat.name === 'Tareas de Consorcio' ||
            stat.name === 'Pendientes de Confirmación' ||
            (isAdminRole(user) && stat.name === 'Canceladas');

          const tone =
            stat.name === 'Canceladas'
              ? { icon: 'bg-red-500/15 text-red-500 dark:text-red-400', hover: 'hover:border-red-400/60' }
              : stat.name === 'Pendientes de Confirmación'
                ? { icon: 'bg-amber-500/15 text-amber-500 dark:text-amber-400', hover: 'hover:border-amber-400/60' }
                : stat.name === 'Tareas de Consorcio'
                  ? { icon: 'bg-indigo-500/15 text-indigo-500 dark:text-indigo-400', hover: 'hover:border-indigo-400/60' }
                  : stat.name === 'Usuarios'
                    ? { icon: 'bg-purple-500/15 text-purple-500 dark:text-purple-400', hover: 'hover:border-purple-400/60' }
                    : { icon: 'bg-sky-500/15 text-sky-500 dark:text-sky-400', hover: 'hover:border-sky-400/60' };

          return (
            <button
              key={stat.name}
              type="button"
              onClick={() => {
                if (stat.name === 'Usuarios') navigate('/admin/users');
                else if (stat.name === 'Especialidades') navigate('/admin/especialidades');
                else if (
                  stat.name === 'Tareas de Consorcio' ||
                  stat.name === 'Pendientes de Confirmación'
                ) {
                  setActiveTab('consorcios');
                } else if (isAdminRole(user) && stat.name === 'Canceladas') {
                  navigate('/admin/analytics');
                }
              }}
              className={`text-left rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 p-4 shadow-sm transition-all ${
                clickable ? `cursor-pointer ${tone.hover}` : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {stat.name}
                </p>
                <div className={`rounded-lg p-1.5 shrink-0 ${tone.icon}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {stat.value}
              </p>
              {!stat.hideChange && (
                <p className="mt-0.5 text-[11px] text-slate-400 truncate">
                  {stat.change}
                </p>
              )}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Tasks */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Tareas recientes
              </h2>
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
              {recentTasks.length}
            </span>
          </div>
          <div className="p-4">
            {tasksLoading ? (
              <div className="space-y-3">
                {[...Array(3)].map((_, i) => (
                  <div
                    key={i}
                    className="animate-pulse flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-700/40"
                  >
                    <div className="h-10 w-10 rounded-xl bg-slate-200 dark:bg-slate-600" />
                    <div className="flex-1 space-y-2">
                      <div className="h-4 bg-slate-200 dark:bg-slate-600 rounded w-3/4" />
                      <div className="h-3 bg-slate-200 dark:bg-slate-600 rounded w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : recentTasks.length > 0 ? (
              <div className="space-y-2">
                {recentTasks.map((task) => (
                  <button
                    key={task._id}
                    type="button"
                    onClick={() => navigate(`/tasks/${task._id}`)}
                    className="w-full text-left group flex items-center gap-3 p-3 rounded-xl border border-transparent hover:border-slate-200 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors"
                  >
                    <div
                      className={`flex-shrink-0 h-10 w-10 rounded-xl flex items-center justify-center ${
                        task.estado === 'completada'
                          ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'
                          : task.estado === 'en progreso'
                            ? 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400'
                            : 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400'
                      }`}
                    >
                      <Calendar className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2">
                        <h3 className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {task.titulo}
                        </h3>
                        {task.fechaEjecucion && (
                          <span className="text-xs text-slate-400 whitespace-nowrap">
                            {formatDateToArgentina(task.fechaEjecucion)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                            task.estado === 'completada'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                              : task.estado === 'en progreso'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                                : 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                          }`}
                        >
                          {task.estado.charAt(0).toUpperCase() + task.estado.slice(1)}
                        </span>
                        {task.cliente && (
                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {task.cliente}
                          </span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-blue-500 transition-colors" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-center py-10">
                <Clock className="mx-auto h-10 w-10 text-slate-300" />
                <h3 className="mt-3 text-sm font-medium text-slate-900 dark:text-white">
                  No hay tareas recientes
                </h3>
                <p className="mt-1 text-sm text-slate-500">Las tareas recientes aparecerán acá</p>
              </div>
            )}
          </div>
        </section>

        {/* Quick Actions / My Tasks */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-4 w-4 text-indigo-500" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {isAdminRole(user) ? 'Acciones rápidas' : 'Mis tareas'}
              </h2>
            </div>
            {!isAdminRole(user) && (
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300">
                {myTasks.length}
              </span>
            )}
          </div>
          <div className="p-4">
            {isAdminRole(user) ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    to: '/tasks',
                    title: 'Gestionar tareas',
                    desc: 'Ver y administrar el trabajo',
                    icon: Calendar,
                    tone: 'blue',
                  },
                  {
                    to: '/admin/users',
                    title: 'Usuarios',
                    desc: 'Cuentas y aprobaciones',
                    icon: Users,
                    tone: 'orange',
                  },
                  {
                    to: '/admin/analytics',
                    title: 'Reportes',
                    desc: 'Estadísticas y análisis',
                    icon: BarChart2,
                    tone: 'blue',
                  },
                  {
                    to: '/admin/pagos-manuales',
                    title: 'Pagos',
                    desc: 'Pagos manuales y PDF',
                    icon: Settings,
                    tone: 'orange',
                  },
                ].map((action) => {
                  const Icon = action.icon;
                  const isOrange = action.tone === 'orange';
                  return (
                    <Link
                      key={action.to}
                      to={action.to}
                      className={`group flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 transition-colors ${
                        isOrange
                          ? 'hover:border-orange-300 dark:hover:border-orange-500'
                          : 'hover:border-blue-300 dark:hover:border-blue-500'
                      }`}
                    >
                      <div
                        className={`p-2.5 rounded-xl ${
                          isOrange
                            ? 'bg-orange-50 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400'
                            : 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-medium text-slate-900 dark:text-white text-sm">
                          {action.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {action.desc}
                        </p>
                      </div>
                      <ChevronRight
                        className={`h-4 w-4 mt-1 text-slate-300 ${
                          isOrange ? 'group-hover:text-orange-500' : 'group-hover:text-blue-500'
                        }`}
                      />
                    </Link>
                  );
                })}
              </div>
            ) : myTasks.length > 0 ? (
              <div className="space-y-2">
                {myTasks.slice(0, 5).map((task) => (
                  <button
                    key={task._id}
                    type="button"
                    onClick={() => navigate(`/tasks/${task._id}`)}
                    className="w-full text-left group flex items-center gap-3 p-3 rounded-xl border border-transparent hover:border-slate-200 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700/40 transition-colors"
                  >
                    <div
                      className={`flex-shrink-0 h-10 w-10 rounded-xl flex items-center justify-center font-semibold ${
                        task.estado === 'completada'
                          ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400'
                          : task.estado === 'en progreso'
                            ? 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400'
                            : 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400'
                      }`}
                    >
                      {task.titulo.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2">
                        <h3 className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {task.titulo}
                        </h3>
                        {task.fechaEjecucion && (
                          <span className="text-xs text-slate-400 whitespace-nowrap">
                            {new Date(task.fechaEjecucion).toLocaleDateString('es-AR', {
                              day: '2-digit',
                              month: 'short',
                            })}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium ${
                            task.estado === 'completada'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                              : task.estado === 'en progreso'
                                ? 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                                : 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                          }`}
                        >
                          {task.estado.charAt(0).toUpperCase() + task.estado.slice(1)}
                        </span>
                        {task.cliente && (
                          <span className="text-xs text-slate-500 truncate">• {task.cliente}</span>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-blue-500" />
                  </button>
                ))}
                {myTasks.length > 5 && (
                  <div className="text-center pt-2">
                    <Link
                      to="/tasks"
                      className="inline-flex items-center text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                    >
                      Ver todas mis tareas
                      <ArrowRight className="ml-1 h-4 w-4" />
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-10">
                <CheckCircle2 className="mx-auto h-10 w-10 text-slate-300" />
                <h3 className="mt-3 text-sm font-medium text-slate-900 dark:text-white">
                  No tenés tareas asignadas
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Las que te asignen van a aparecer acá
                </p>
                <Link
                  to="/tasks"
                  className="mt-4 inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700"
                >
                  Ver todas las tareas
                </Link>
              </div>
            )}
          </div>
        </section>
      </div>
        </>
      )}
    </div>
  );
};

export default Dashboard;
