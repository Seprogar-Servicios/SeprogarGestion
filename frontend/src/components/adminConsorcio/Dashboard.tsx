import api from '../../config/api';
import { getErrorMessage } from '../../utils/errorMessage';
import { showError } from '../../utils/toastUtils';
import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAppSelector } from '../../store';
import AvisosPanel from '../avisos/AvisosPanel';
import {
  Calendar,
  CheckCircle,
  Clock,
  Activity,
  ChevronRight,
  Building,
  DollarSign,
  TrendingUp,
  CheckSquare,
  RefreshCw,
  Bell,
} from 'lucide-react';

const AdminConsorcioDashboard: React.FC = () => {
  const { user } = useAppSelector((state) => state.auth);
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'avisos' ? 'avisos' : 'resumen';
  const setActiveTab = (tab: 'resumen' | 'avisos') => {
    setSearchParams(tab === 'avisos' ? { tab: 'avisos' } : {});
  };

  const [tareas, setTareas] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    total: 0,
    presupuesto: 0,
    pendientesConfirmacion: 0,
    confirmadas: 0,
    enProgreso: 0,
    finalizadas: 0,
    canceladas: 0,
    pendientesPago: 0,
    facturadas: 0,
    pagadas: 0,
  });

  const today = new Date();

  useEffect(() => {
    fetchTareasConsorcio();
  }, []);

  const fetchTareasConsorcio = async () => {
    try {
      setLoading(true);
      const [resumenRes, listRes] = await Promise.all([
        api.get('/tareas-consorcio/resumen').catch(() => null),
        api.get('/tareas-consorcio', { params: { limit: 60 } }),
      ]);

      const tareasData = listRes.data?.tareas || [];
      setTareas(tareasData);

      const byEstado = resumenRes?.data?.data?.byEstado;
      if (byEstado) {
        setStats({
          total: resumenRes.data.data.total || tareasData.length,
          presupuesto: byEstado.presupuesto || 0,
          pendientesConfirmacion: byEstado.pendiente_confirmacion || byEstado.presupuesto || 0,
          confirmadas: byEstado.confirmada || byEstado.confirmado || 0,
          enProgreso: byEstado.en_progreso || 0,
          finalizadas: byEstado.finalizada || byEstado.completada || 0,
          canceladas: byEstado.cancelada || 0,
          pendientesPago: byEstado.pendiente_pago || byEstado.PENDIENTE_PAGO || 0,
          facturadas: byEstado.facturada || byEstado.FACTURADO || 0,
          pagadas: byEstado.pagada || byEstado.PAGADO || 0,
        });
      } else {
        calculateStats(tareasData);
      }
    } catch (error) {
      console.error('Error al cargar tareas:', error);
      showError(getErrorMessage(error, 'Error al cargar las tareas'));
    } finally {
      setLoading(false);
    }
  };

  const calculateStats = (tareasData: any[]) => {
    setStats({
      total: tareasData.length,
      presupuesto: tareasData.filter((t) => t.estado === 'presupuesto').length,
      pendientesConfirmacion: tareasData.filter((t) => t.estado === 'pendiente_confirmacion').length,
      confirmadas: tareasData.filter((t) => t.estado === 'confirmada').length,
      enProgreso: tareasData.filter((t) => t.estado === 'en_progreso').length,
      finalizadas: tareasData.filter((t) => t.estado === 'finalizada').length,
      canceladas: tareasData.filter((t) => t.estado === 'cancelada').length,
      pendientesPago: tareasData.filter((t) => t.estado === 'pendiente_pago').length,
      facturadas: tareasData.filter((t) => t.estado === 'facturada').length,
      pagadas: tareasData.filter((t) => t.estado === 'pagada').length,
    });
  };

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);

  const tareasHoy = tareas.filter((task) => {
    if (!task.fechaEjecucion) return false;
    const taskDate = new Date(task.fechaEjecucion);
    return taskDate.toDateString() === dayStart.toDateString();
  });

  const tareasRecientes = tareas
    .filter((task) => task.estado === 'presupuesto' || task.estado === 'pendiente_confirmacion')
    .slice(0, 5);

  const statCards = [
    {
      name: 'Tareas de consorcio',
      value: stats.total,
      icon: Building,
      tone: { bar: 'bg-blue-500', icon: 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' },
      change: 'Gestionar tareas',
      to: '/adminConsorcio/tareas',
    },
    {
      name: 'En presupuesto',
      value: stats.presupuesto,
      icon: DollarSign,
      tone: { bar: 'bg-orange-500', icon: 'bg-orange-50 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400' },
      change: 'Ver presupuestos',
      to: '/adminConsorcio/tareas?estado=presupuesto',
    },
    {
      name: 'Pendientes de confirmación',
      value: stats.pendientesConfirmacion,
      icon: Clock,
      tone: { bar: 'bg-amber-500', icon: 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400' },
      change: 'Confirmar tareas',
      to: '/adminConsorcio/tareas?estado=pendiente_confirmacion',
    },
    {
      name: 'Confirmadas',
      value: stats.confirmadas,
      icon: CheckCircle,
      tone: { bar: 'bg-emerald-500', icon: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400' },
      change: 'Ver confirmadas',
      to: '/adminConsorcio/tareas?estado=confirmada',
    },
    {
      name: 'En progreso',
      value: stats.enProgreso,
      icon: Activity,
      tone: { bar: 'bg-orange-500', icon: 'bg-orange-50 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400' },
      change: 'Ver progreso',
      to: '/adminConsorcio/tareas?estado=en_progreso',
    },
    {
      name: 'Finalizadas',
      value: stats.finalizadas,
      icon: CheckSquare,
      tone: { bar: 'bg-blue-500', icon: 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400' },
      change: 'Ver finalizadas',
      to: '/adminConsorcio/tareas?estado=finalizada',
    },
    {
      name: 'Pendientes de pago',
      value: stats.pendientesPago,
      icon: DollarSign,
      tone: { bar: 'bg-orange-500', icon: 'bg-orange-50 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400' },
      change: 'Gestionar pagos',
      to: '/adminConsorcio/tareas?estado=pendiente_pago',
    },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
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
            Hola, {user?.nombre?.split(' ')[0] || 'administrador'}
          </h1>
        </div>
      </div>

      {/* Tabs: Resumen | Avisos */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-700 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('resumen')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
            activeTab === 'resumen'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
          }`}
        >
          <Building className="h-4 w-4" />
          Resumen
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
      {/* Hero Banner alineado al Dashboard principal */}
      <div className="relative shrink-0 overflow-hidden rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-700 text-white shadow-md">
        <div className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20">
              <Building className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                Panel de Consorcio
              </h2>
              <p className="text-sm text-white/85">
                Seguimiento en tiempo real de presupuestos, confirmaciones, trabajos y pagos.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={fetchTareasConsorcio}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Actualizar
            </button>
            <Link
              to="/adminConsorcio/tareas"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-900 hover:bg-white/90 shadow-sm"
            >
              Ver tareas <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="relative grid grid-cols-2 lg:grid-cols-5 gap-3 mt-5">
          {[
            { label: 'Total Consorcio', value: stats.total, to: '/adminConsorcio/tareas', highlight: true },
            { label: 'Presupuesto', value: stats.presupuesto, to: '/adminConsorcio/tareas?estado=presupuesto' },
            { label: 'Pend. Confirmar', value: stats.pendientesConfirmacion, to: '/adminConsorcio/tareas?estado=pendiente_confirmacion' },
            { label: 'En Curso', value: stats.confirmadas + stats.enProgreso, to: '/adminConsorcio/tareas?estado=en_progreso' },
            { label: 'Pend. Pago', value: stats.pendientesPago, to: '/adminConsorcio/tareas?estado=pendiente_pago' },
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

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link
              key={stat.name}
              to={stat.to}
              className="group relative overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-sm transition-all hover:shadow-md"
            >
              <div className={`absolute left-0 top-0 right-0 h-1 ${stat.tone.bar}`} />
              <div className="flex items-start justify-between gap-3 pt-1">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{stat.name}</p>
                  <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {stat.value}
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 inline-flex items-center gap-1 group-hover:underline">
                    {stat.change} <ChevronRight className="h-3.5 w-3.5" />
                  </p>
                </div>
                <div className={`p-3 rounded-xl shadow-sm ${stat.tone.icon}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/30">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                <Clock className="h-4 w-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Pendientes de confirmación</h2>
            </div>
            <Link
              to="/adminConsorcio/tareas?estado=pendiente_confirmacion"
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5"
            >
              Ver todos <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="p-5">
            {tareasRecientes.length === 0 ? (
              <div className="text-center py-8">
                <Clock className="h-10 w-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No hay tareas pendientes de confirmación
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {tareasRecientes.map((tarea) => (
                  <Link
                    key={tarea._id}
                    to={`/consorcio/tareas/${tarea._id}`}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-700/30 hover:bg-sky-50/60 dark:hover:bg-slate-700/60 hover:border-blue-300 dark:hover:border-blue-600 transition-all"
                  >
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-sm text-slate-900 dark:text-white truncate">{tarea.titulo}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {tarea.cliente} • {tarea.direccion}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 ml-3">
                      <span className="px-2.5 py-0.5 text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 rounded-full">
                        Pendiente
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200/90 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/30">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                <Calendar className="h-4 w-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Tareas para hoy</h2>
            </div>
            <Link
              to="/adminConsorcio/calendario"
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-0.5"
            >
              Ver calendario <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="p-5">
            {tareasHoy.length === 0 ? (
              <div className="text-center py-8">
                <Calendar className="h-10 w-10 text-slate-400 mx-auto mb-3" />
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No hay tareas programadas para hoy
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {tareasHoy.map((tarea) => (
                  <div
                    key={tarea._id}
                    className="flex items-center justify-between p-4 rounded-xl bg-slate-50 dark:bg-slate-700/40"
                  >
                    <div className="flex-1 min-w-0">
                      <h3 className="font-medium text-slate-900 dark:text-white truncate">{tarea.titulo}</h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {tarea.cliente} • {tarea.franja_horaria}
                      </p>
                    </div>
                    <span
                      className={`ml-3 px-2 py-1 text-xs font-medium rounded-full ${
                        tarea.estado === 'confirmada'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                      }`}
                    >
                      {tarea.estado === 'confirmada' ? 'Confirmada' : 'Pendiente'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">Acciones rápidas</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Link
            to="/adminConsorcio/tareas"
            className="flex items-center p-4 rounded-xl bg-blue-50/80 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors"
          >
            <Building className="h-7 w-7 text-blue-600 dark:text-blue-400 mr-3" />
            <div>
              <h3 className="font-medium text-slate-900 dark:text-white">Gestionar tareas</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">Ver y administrar todas las tareas</p>
            </div>
          </Link>
          <Link
            to="/adminConsorcio/calendario"
            className="flex items-center p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-900/20 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 transition-colors"
          >
            <Calendar className="h-7 w-7 text-emerald-600 dark:text-emerald-400 mr-3" />
            <div>
              <h3 className="font-medium text-slate-900 dark:text-white">Calendario</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">Ver tareas por fecha</p>
            </div>
          </Link>
          <Link
            to="/adminConsorcio/analytics"
            className="flex items-center p-4 rounded-xl bg-orange-50/80 dark:bg-orange-900/20 hover:bg-orange-100 dark:hover:bg-orange-900/30 transition-colors"
          >
            <TrendingUp className="h-7 w-7 text-orange-600 dark:text-orange-400 mr-3" />
            <div>
              <h3 className="font-medium text-slate-900 dark:text-white">Análisis</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">Estadísticas y reportes</p>
            </div>
          </Link>
        </div>
      </div>
        </>
      )}
    </div>
  );
};

export default AdminConsorcioDashboard;
