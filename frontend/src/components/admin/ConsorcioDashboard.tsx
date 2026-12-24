import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchTodasTareasConsorcio } from '../../utils/consorcioTareas';
import { showError } from '../../utils/toastUtils';
import { getErrorMessage } from '../../utils/errorMessage';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Building,
  DollarSign,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';

interface TareaConsorcioItem {
  _id: string;
  numero?: string;
  titulo: string;
  direccion?: string;
  estado: string;
  fechaEjecucion?: string;
  precio?: number;
  administradorConsorcio?: { _id: string; nombre: string; email?: string } | string;
  tecnicos?: Array<{ _id: string; nombre: string } | string>;
  createdAt?: string;
}

const ESTADO_LABELS: Record<string, { label: string; cls: string }> = {
  presupuesto: { label: 'Pend. confirmación', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' },
  confirmado: { label: 'Confirmada', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200' },
  pendiente: { label: 'Pendiente', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  en_progreso: { label: 'En progreso', cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200' },
  completada: { label: 'Finalizada', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
  PENDIENTE_PAGO: { label: 'Pend. pago', cls: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200' },
  FACTURADO: { label: 'Facturada', cls: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200' },
  PAGADO: { label: 'Pagada', cls: 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200' },
  cancelada: { label: 'Cancelada', cls: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200' },
};

// Estados reales de TareaConsorcio agrupados como los muestra el tablero
const PEND_CONFIRMACION = ['presupuesto'];
const ACTIVAS = ['confirmado', 'pendiente', 'en_progreso'];
const FINALIZADAS = ['completada'];
const PEND_PAGO = ['PENDIENTE_PAGO', 'FACTURADO'];
const PAGADAS = ['PAGADO'];

const formatARS = (n: number) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(n || 0);

const getMonto = (t: TareaConsorcioItem): number =>
  Number(t.precio) || 0;

const ConsorcioDashboard: React.FC = () => {
  const [tareas, setTareas] = useState<TareaConsorcioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAdminId, setSelectedAdminId] = useState<string>('');

  const fetchTareas = async () => {
    try {
      setLoading(true);
      const { tareas: todas } = await fetchTodasTareasConsorcio();
      setTareas(todas);
    } catch (err) {
      showError(getErrorMessage(err, 'Error al cargar el dashboard de consorcio'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTareas();
  }, []);

  // Resumen agrupado por Administrador de Consorcio
  const porAdmin = useMemo(() => {
    const map = new Map<
      string,
      { id: string; nombre: string; total: number; pendConf: number; activas: number; pendPago: number }
    >();
    for (const t of tareas) {
      const id =
        typeof t.administradorConsorcio === 'object' && t.administradorConsorcio
          ? t.administradorConsorcio._id
          : typeof t.administradorConsorcio === 'string'
          ? t.administradorConsorcio
          : 'sin_asignar';
      const nombre =
        typeof t.administradorConsorcio === 'object' && t.administradorConsorcio
          ? t.administradorConsorcio.nombre
          : 'Sin admin consorcio';
      const entry = map.get(id) || { id, nombre, total: 0, pendConf: 0, activas: 0, pendPago: 0 };
      entry.total += 1;
      if (PEND_CONFIRMACION.includes(t.estado)) entry.pendConf += 1;
      if (ACTIVAS.includes(t.estado)) entry.activas += 1;
      if (PEND_PAGO.includes(t.estado)) entry.pendPago += 1;
      map.set(id, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [tareas]);

  const filtered = useMemo(() => {
    if (!selectedAdminId) return tareas;
    return tareas.filter((t) => {
      const id =
        typeof t.administradorConsorcio === 'object' && t.administradorConsorcio
          ? t.administradorConsorcio._id
          : typeof t.administradorConsorcio === 'string'
          ? t.administradorConsorcio
          : 'sin_asignar';
      return id === selectedAdminId;
    });
  }, [tareas, selectedAdminId]);

  const stats = useMemo(() => {
    const count = (estados: string[]) => filtered.filter((t) => estados.includes(t.estado)).length;
    const sum = (estados: string[]) =>
      filtered.filter((t) => estados.includes(t.estado)).reduce((acc, t) => acc + getMonto(t), 0);
    return {
      total: filtered.length,
      pendConf: count(PEND_CONFIRMACION),
      activas: count(ACTIVAS),
      finalizadas: count(FINALIZADAS),
      pendPago: count(PEND_PAGO),
      pagadas: count(PAGADAS),
      montoPendPago: sum(PEND_PAGO),
      montoPagado: sum(PAGADAS),
    };
  }, [filtered]);

  const urgentesConfirmacion = useMemo(
    () => filtered.filter((t) => PEND_CONFIRMACION.includes(t.estado)).slice(0, 6),
    [filtered]
  );

  const enCurso = useMemo(
    () => filtered.filter((t) => ACTIVAS.includes(t.estado)).slice(0, 6),
    [filtered]
  );

  const pendientesCobro = useMemo(
    () => filtered.filter((t) => PEND_PAGO.includes(t.estado)).slice(0, 6),
    [filtered]
  );

  const renderTaskRow = (t: TareaConsorcioItem) => {
    const st = ESTADO_LABELS[t.estado] || { label: t.estado, cls: 'bg-gray-100 text-gray-700' };
    const adminName =
      typeof t.administradorConsorcio === 'object' && t.administradorConsorcio ? t.administradorConsorcio.nombre : '';
    return (
      <li
        key={t._id}
        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {t.titulo}
            </span>
            <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${st.cls}`}>
              {st.label}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {[adminName, t.direccion].filter(Boolean).join(' · ') || 'Sin dirección'}
          </p>
        </div>
        <Link
          to={`/admin/tareas-consorcio/${t._id}`}
          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50"
        >
          Ver <ExternalLink className="h-3 w-3" />
        </Link>
      </li>
    );
  };

  return (
    <div className="space-y-6">
      {/* Hero */}
      <div className="rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-xl bg-white/15 backdrop-blur-sm">
              <Building className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Dashboard de Consorcios</h1>
              <p className="text-sm text-white/85">
                Vista general de todas las tareas de consorcio, confirmaciones y cobranzas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedAdminId}
              onChange={(e) => setSelectedAdminId(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs font-semibold bg-white text-slate-900 shadow-sm"
            >
              <option value="">Todos los consorcios ({porAdmin.length})</option>
              {porAdmin.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre} ({a.total})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={fetchTareas}
              title="Actualizar"
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <Link
              to="/admin/tareas-consorcio"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-900 hover:bg-white/90 shadow-sm"
            >
              Ver todas <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* KPIs principales */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mt-5">
          <div className="rounded-xl bg-white/15 backdrop-blur-sm px-4 py-3">
            <p className="text-xs text-white/80">Total tareas</p>
            <p className="text-2xl font-extrabold mt-0.5">{stats.total}</p>
          </div>
          <div className="rounded-xl bg-amber-400/90 text-slate-900 px-4 py-3">
            <p className="text-xs font-semibold text-slate-800">Pend. confirmación</p>
            <p className="text-2xl font-extrabold mt-0.5">{stats.pendConf}</p>
          </div>
          <div className="rounded-xl bg-white/15 backdrop-blur-sm px-4 py-3">
            <p className="text-xs text-white/80">Confirmadas / En curso</p>
            <p className="text-2xl font-extrabold mt-0.5">{stats.activas}</p>
          </div>
          <div className="rounded-xl bg-white/15 backdrop-blur-sm px-4 py-3">
            <p className="text-xs text-white/80">Pend. pago / Facturadas</p>
            <p className="text-2xl font-extrabold mt-0.5">{stats.pendPago}</p>
            {stats.montoPendPago > 0 && (
              <p className="text-[11px] text-white/90 mt-0.5">{formatARS(stats.montoPendPago)}</p>
            )}
          </div>
          <div className="rounded-xl bg-emerald-400/90 text-slate-900 px-4 py-3">
            <p className="text-xs font-semibold text-slate-800">Pagadas</p>
            <p className="text-2xl font-extrabold mt-0.5">{stats.pagadas}</p>
            {stats.montoPagado > 0 && (
              <p className="text-[11px] font-semibold text-slate-800 mt-0.5">{formatARS(stats.montoPagado)}</p>
            )}
          </div>
        </div>
      </div>

      {/* Tarjetas por Administrador de Consorcio */}
      {porAdmin.length > 0 && (
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
            Resumen por Administrador de Consorcio (clic para filtrar)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {porAdmin.map((a) => {
              const selected = selectedAdminId === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedAdminId(selected ? '' : a.id)}
                  className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                    selected
                      ? 'bg-indigo-50 dark:bg-indigo-900/25 border-indigo-500 shadow-sm'
                      : 'bg-white dark:bg-gray-800 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {a.nombre}
                    </span>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300">
                      {a.total} tareas
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                    {a.pendConf > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-semibold">
                        {a.pendConf} pend. conf.
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium">
                      {a.activas} activas
                    </span>
                    {a.pendPago > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-orange-100 dark:bg-orange-900/40 text-orange-800 dark:text-orange-200 font-medium">
                        {a.pendPago} pend. pago
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 3 paneles operativos */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-500" />
              Pendientes de confirmación
            </h3>
            <span className="text-xs font-bold text-amber-600">{stats.pendConf}</span>
          </div>
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Cargando...</div>
          ) : urgentesConfirmacion.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">Sin tareas pendientes de confirmación</div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {urgentesConfirmacion.map(renderTaskRow)}
            </ul>
          )}
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-indigo-500" />
              Confirmadas y en progreso
            </h3>
            <span className="text-xs font-bold text-indigo-600">{stats.activas}</span>
          </div>
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Cargando...</div>
          ) : enCurso.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">Sin tareas activas</div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {enCurso.map(renderTaskRow)}
            </ul>
          )}
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-orange-500" />
              Pendientes de pago / Facturadas
            </h3>
            <span className="text-xs font-bold text-orange-600">{stats.pendPago}</span>
          </div>
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Cargando...</div>
          ) : pendientesCobro.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">Sin cobranzas pendientes</div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {pendientesCobro.map(renderTaskRow)}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

export default ConsorcioDashboard;
