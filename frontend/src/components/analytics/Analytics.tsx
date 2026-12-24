import { getErrorMessage } from '../../utils/errorMessage';
import { showError } from '../../utils/toastUtils';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchUsers } from '../../store/slices/usersSlice';
import { fetchPagosManuales } from '../../store/slices/pagoManualSlice';
import { fetchRecibos } from '../../store/slices/recibosSlice';
import TasksByTimeChart from './TasksByTimeChart';
import TasksByStatusChart from './TasksByStatusChart';
import TasksByUserChart from './TasksByUserChart';
import TasksCompletionTimeChart from './TasksCompletionTimeChart';
import SimpleCategoryChart from './SimpleCategoryChart';
import FinancialAnalyticsPanel from './FinancialAnalyticsPanel';
import QualityAnalyticsPanel from './QualityAnalyticsPanel';
import ConsorcioAnalytics from './ConsorcioAnalytics';
import ChartDrilldownPanel, { type ChartDrilldown } from './ChartDrilldownPanel';
import {
  BarChart3,
  Clock,
  CheckCircle,
  AlertCircle,
  Calendar,
  Filter,
  X,
  RefreshCw,
  Check,
  ClipboardList,
  XCircle,
  Wallet,
  Activity,
  Users as UsersIcon,
  Briefcase,
  Tag,
  ShieldAlert,
  Building,
  Download,
} from 'lucide-react';
import { format, subMonths } from 'date-fns';
import { useSearchParams } from 'react-router-dom';
import { isAdminRole } from '../../utils/roles';
import {
  buildDataCoverage,
  buildFinancialSummary,
  buildMonthlyCloseSummary,
  buildOperationalSummary,
  buildQualitySummary,
  especialidadOf,
  filterTasksForAnalytics,
  inDateRange,
} from '../../utils/analyticsHelpers';
import { DATE_PRESETS, formatDelta, previousPeriod } from '../../utils/analyticsPeriod';
import { exportKpisCsv, exportTasksCsv } from '../../utils/analyticsExport';
import type { PagoManual, Reclamo, Recibo, TareaLiquidacion, Task, User } from '../../types';
import api from '../../config/api';

/** Tramo de fechas de tareas y liquidaciones. null = historial completo. */
type Tramo = { desde: string; hasta: string } | null;

const FECHA_YMD = /^\d{4}-\d{2}-\d{2}$/;

const tramoCubre = (cargado: Tramo, necesario: Tramo) =>
  cargado === null ||
  (necesario !== null &&
    cargado.desde <= necesario.desde &&
    cargado.hasta >= necesario.hasta);

const unirTramos = (a: Tramo, b: Tramo): Tramo =>
  a === null || b === null
    ? null
    : {
        desde: a.desde < b.desde ? a.desde : b.desde,
        hasta: a.hasta > b.hasta ? a.hasta : b.hasta,
      };

type TabId = 'operativo' | 'financiero' | 'cierre' | 'consorcio';

const TAB_FROM_QUERY: Record<string, TabId> = {
  operativo: 'operativo',
  financiero: 'financiero',
  cierre: 'cierre',
  calidad: 'cierre',
  consorcio: 'consorcio',
};

const ChartCard: React.FC<{
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, icon, children }) => (
  <div className="rounded-2xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-gray-800 p-5 shadow-sm hover:shadow-md transition-shadow">
    <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-3.5 flex items-center gap-2">
      {icon}
      {title}
    </h2>
    <div className="h-72">{children}</div>
  </div>
);

const Analytics: React.FC = () => {
  const dispatch = useAppDispatch();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAppSelector((state) => state.auth);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [liquidaciones, setLiquidaciones] = useState<TareaLiquidacion[]>([]);
  const [pagos, setPagos] = useState<PagoManual[]>([]);
  const [recibos, setRecibos] = useState<Recibo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const hasLoadedRef = useRef(false);
  const catalogosCargadosRef = useRef('');
  const [errorCarga, setErrorCarga] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const initialTab = TAB_FROM_QUERY[searchParams.get('tab') || ''] || 'operativo';
  const [tab, setTab] = useState<TabId>(initialTab);
  const [detail, setDetail] = useState<ChartDrilldown | null>(null);
  const [reclamos, setReclamos] = useState<Reclamo[]>([]);
  const [reclamosError, setReclamosError] = useState<string | null>(null);

  useEffect(() => {
    const q = searchParams.get('tab') || '';
    if (TAB_FROM_QUERY[q] && TAB_FROM_QUERY[q] !== tab) {
      setTab(TAB_FROM_QUERY[q]);
    }
  }, [searchParams, tab]);

  const selectTab = (id: TabId) => {
    setTab(id);
    setDetail(null);
    setSearchParams(id === 'operativo' ? {} : { tab: id }, { replace: true });
  };

  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: format(subMonths(new Date(), 12), 'yyyy-MM-dd'),
    end: format(new Date(), 'yyyy-MM-dd'),
  });
  const [statusFilter, setStatusFilter] = useState<string[]>([
    'pendiente',
    'en progreso',
    'completada',
    'cancelada',
  ]);
  const [userFilter, setUserFilter] = useState<string[]>([]);

  const prevRange = useMemo(() => previousPeriod(dateRange), [dateRange]);

  // Se necesita el período elegido más el anterior (para las comparaciones)
  const tramoNecesario = useMemo<Tramo>(
    () =>
      FECHA_YMD.test(dateRange.start) && FECHA_YMD.test(dateRange.end)
        ? { desde: prevRange.start, hasta: dateRange.end }
        : null,
    [dateRange, prevRange]
  );
  const [tramoPedido, setTramoPedido] = useState<Tramo>(tramoNecesario);
  const [tramoCargado, setTramoCargado] = useState<Tramo | undefined>(undefined);
  const datosDelPeriodo = tramoCargado !== undefined && tramoCubre(tramoCargado, tramoNecesario);

  // Ampliar lo cargado solo si las fechas elegidas quedan afuera. La espera evita pedir
  // datos por cada valor intermedio mientras se escribe la fecha.
  useEffect(() => {
    if (tramoCubre(tramoPedido, tramoNecesario)) return;
    const id = window.setTimeout(
      () => setTramoPedido((actual) => unirTramos(actual, tramoNecesario)),
      500
    );
    return () => window.clearTimeout(id);
  }, [tramoPedido, tramoNecesario]);

  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      if (!hasLoadedRef.current) setIsLoading(true);
      else setIsRefreshing(true);
      setErrorCarga(false);

      const paramsPeriodo = tramoPedido
        ? { periodoDesde: tramoPedido.desde, periodoHasta: tramoPedido.hasta }
        : {};
      // Usuarios, pagos, recibos y reclamos no dependen del período: no se repiten al ampliar fechas
      const claveCatalogos = `${user?.rol}|${refreshToken}`;
      const faltanCatalogos = catalogosCargadosRef.current !== claveCatalogos;

      try {
        // Cargar tareas + catálogos admin en PARALELO para reducir casi a la mitad el tiempo de carga
        const fetchAllTasks = async (): Promise<Task[]> => {
          const pageSize = 1000;
          const maxPages = 50;
          let page = 1;
          let allTasks: Task[] = [];
          while (page <= maxPages) {
            const res = await api.get<{
              success: boolean;
              data: Task[];
              meta?: { hasMore?: boolean };
            }>('/tareas', {
              params: { ventana: 'none', limit: pageSize, page, ...paramsPeriodo },
            });
            if (cancelled) return [];
            const chunk = Array.isArray(res.data?.data) ? res.data.data : [];
            allTasks = allTasks.concat(chunk);
            if (chunk.length < pageSize || res.data?.meta?.hasMore === false) break;
            page += 1;
          }
          return allTasks;
        };

        const liquidacionesPromise = isAdminRole(user)
          ? api
              .get<{ data: TareaLiquidacion[] }>('/liquidaciones', { params: paramsPeriodo })
              .then((r) => (Array.isArray(r.data?.data) ? r.data.data : []))
          : Promise.resolve(null);

        const adminPromise = isAdminRole(user) && faltanCatalogos
          ? Promise.all([
              dispatch(fetchUsers({ force: true })).unwrap(),
              dispatch(fetchPagosManuales()).unwrap(),
              dispatch(fetchRecibos()).unwrap(),
              api
                .get<{ success: boolean; data: Reclamo[] }>('/reclamos')
                .then((r) => ({ ok: true as const, data: r.data.data || [] }))
                .catch((err: unknown) => ({
                  ok: false as const,
                  error: getErrorMessage(err, 'No se pudieron cargar los reclamos'),
                })),
            ])
          : Promise.resolve(null);

        const [allTasks, loadedLiq, adminResults] = await Promise.all([
          fetchAllTasks(),
          liquidacionesPromise,
          adminPromise,
        ]);
        if (cancelled) return;
        setTasks(allTasks);
        if (loadedLiq) setLiquidaciones(loadedLiq);
        setTramoCargado(tramoPedido);

        if (adminResults) {
          const [loadedUsers, loadedPagos, loadedRecibos, reclamosRes] = adminResults;
          setUsers(Array.isArray(loadedUsers) ? loadedUsers : []);
          setPagos(Array.isArray(loadedPagos) ? loadedPagos : []);
          setRecibos(Array.isArray(loadedRecibos) ? loadedRecibos : []);
          if (reclamosRes.ok) {
            setReclamos(reclamosRes.data);
            setReclamosError(null);
          } else {
            setReclamos([]);
            setReclamosError(reclamosRes.error);
          }
        }
        catalogosCargadosRef.current = claveCatalogos;
        hasLoadedRef.current = true;
      } catch (error) {
        if (!cancelled) {
          console.error('Error al cargar los datos:', error);
          setErrorCarga(true);
          showError(getErrorMessage(error, 'Error al cargar los datos del análisis'));
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    };

    loadData();
    return () => {
      cancelled = true;
    };
    // user se lee para isAdminRole; solo re-cargar si cambia el rol, el tramo o Actualizar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, user?.rol, refreshToken, tramoPedido]);

  const tecnicos = useMemo(
    () => (Array.isArray(users) ? users.filter((u) => u.rol === 'usuario') : []),
    [users]
  );

  const filteredTasks = useMemo(
    () =>
      filterTasksForAnalytics(Array.isArray(tasks) ? tasks : [], {
        start: dateRange.start,
        end: dateRange.end,
        statuses: statusFilter,
        tecnicoIds: userFilter,
      }),
    [tasks, dateRange, statusFilter, userFilter]
  );

  const ops = useMemo(
    () => buildOperationalSummary(filteredTasks, Array.isArray(users) ? users : []),
    [filteredTasks, users]
  );

  const prevTasks = useMemo(
    () =>
      filterTasksForAnalytics(Array.isArray(tasks) ? tasks : [], {
        start: prevRange.start,
        end: prevRange.end,
        statuses: statusFilter,
        tecnicoIds: userFilter,
      }),
    [tasks, prevRange, statusFilter, userFilter]
  );

  const finance = useMemo(
    () =>
      buildFinancialSummary(
        Array.isArray(liquidaciones) ? liquidaciones : [],
        Array.isArray(pagos) ? pagos : [],
        Array.isArray(recibos) ? recibos : [],
        {
          start: dateRange.start,
          end: dateRange.end,
          statuses: statusFilter,
          tecnicoIds: userFilter,
        }
      ),
    [liquidaciones, pagos, recibos, dateRange, statusFilter, userFilter]
  );

  const reclamosFiltrados = useMemo(
    () =>
      reclamos.filter((r) => {
        const d = r.fechaReclamo ? new Date(r.fechaReclamo) : null;
        return inDateRange(d && !isNaN(d.getTime()) ? d : null, dateRange.start, dateRange.end);
      }),
    [reclamos, dateRange]
  );

  const monthlyClose = useMemo(
    () =>
      buildMonthlyCloseSummary(
        filteredTasks,
        Array.isArray(users) ? users : [],
        Array.isArray(liquidaciones) ? liquidaciones : []
      ),
    [filteredTasks, users, liquidaciones]
  );

  const prevOps = useMemo(
    () => buildOperationalSummary(prevTasks, Array.isArray(users) ? users : []),
    [prevTasks, users]
  );

  const quality = useMemo(
    () =>
      buildQualitySummary(
        filteredTasks,
        Array.isArray(users) ? users : [],
        reclamosFiltrados
      ),
    [filteredTasks, users, reclamosFiltrados]
  );

  const coverage = useMemo(() => buildDataCoverage(filteredTasks), [filteredTasks]);

  const prevFinance = useMemo(
    () =>
      buildFinancialSummary(
        Array.isArray(liquidaciones) ? liquidaciones : [],
        Array.isArray(pagos) ? pagos : [],
        Array.isArray(recibos) ? recibos : [],
        {
          start: prevRange.start,
          end: prevRange.end,
          statuses: statusFilter,
          tecnicoIds: userFilter,
        }
      ),
    [liquidaciones, pagos, recibos, prevRange, statusFilter, userFilter]
  );

  const filtersActive =
    statusFilter.length !== 4 ||
    userFilter.length > 0 ||
    dateRange.start !== format(subMonths(new Date(), 12), 'yyyy-MM-dd');

  const exportCurrent = () => {
    exportTasksCsv(filteredTasks, `analisis-tareas-${dateRange.start}_${dateRange.end}.csv`);
    exportKpisCsv(
      [
        { metrica: 'Tareas', valor: ops.total, nota: `vs ant ${formatDelta(ops.total, prevOps.total)}` },
        { metrica: 'Completadas', valor: ops.completadas },
        { metrica: 'Tasa cierre %', valor: ops.completionRate },
        { metrica: 'Avg completado h', valor: ops.avgCompletionHours },
        { metrica: 'Mediana completado h', valor: ops.medianCompletionHours },
        { metrica: 'Presupuesto liq.', valor: Math.round(finance.totalPresupuesto) },
        { metrica: 'Ganancia', valor: Math.round(finance.gananciaTotal) },
        { metrica: 'Deuda técnicos', valor: Math.round(finance.deudaTecnicos) },
        { metrica: 'Margen cierre', valor: Math.round(monthlyClose.margenOperativo) },
        { metrica: 'Reclamos', valor: quality.reclamos },
        { metrica: 'MTTR h', valor: quality.mttrHoras },
      ],
      `analisis-kpis-${dateRange.start}_${dateRange.end}.csv`
    );
  };

  const resetFilters = () => {
    setDateRange({
      start: format(subMonths(new Date(), 12), 'yyyy-MM-dd'),
      end: format(new Date(), 'yyyy-MM-dd'),
    });
    setStatusFilter(['pendiente', 'en progreso', 'completada', 'cancelada']);
    setUserFilter([]);
    setDetail(null);
  };

  const openTasks = (title: string, list: Task[], subtitle?: string) => {
    setDetail({ title, subtitle, tasks: list });
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500" />
      </div>
    );
  }

  const kpis = [
    {
      title: 'Tareas',
      value: ops.total,
      hint: formatDelta(ops.total, prevOps.total),
      icon: ClipboardList,
      color: 'bg-blue-500',
    },
    {
      title: 'Completadas',
      value: ops.completadas,
      hint: `${ops.completionRate}% · ${formatDelta(ops.completadas, prevOps.completadas)}`,
      icon: CheckCircle,
      color: 'bg-green-500',
      list: filteredTasks.filter((t) => t.estado === 'completada'),
    },
    {
      title: 'En progreso',
      value: ops.enProgreso,
      hint: formatDelta(ops.enProgreso, prevOps.enProgreso),
      icon: Clock,
      color: 'bg-yellow-500',
      list: filteredTasks.filter((t) => t.estado === 'en progreso'),
    },
    {
      title: 'Pendientes',
      value: ops.pendientes,
      icon: AlertCircle,
      color: 'bg-orange-500',
      list: filteredTasks.filter((t) => t.estado === 'pendiente'),
    },
    {
      title: 'Canceladas',
      value: ops.canceladas,
      hint: `${ops.cancelRate}%`,
      icon: XCircle,
      color: 'bg-red-500',
      list: filteredTasks.filter((t) => t.estado === 'cancelada'),
    },
    {
      title: 'SLA (mediana)',
      value: ops.medianCompletionHours > 0 ? `${ops.medianCompletionHours}h` : '—',
      hint: `avg ${ops.avgCompletionHours}h · p90 ${ops.p90CompletionHours}h`,
      icon: Clock,
      color: 'bg-violet-500',
      list: filteredTasks.filter((t) => t.estado === 'completada'),
    },
  ];

  return (
    <div className="pb-6 animate-fadeIn">
      <div className="space-y-5">
        {/* Hero Banner moderno para Panel de Análisis */}
        <div className="relative shrink-0 overflow-hidden rounded-2xl bg-gradient-to-r from-cyan-600 via-teal-600 to-emerald-600 p-5 sm:p-6 text-white shadow-md">
          <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/10 blur-2xl pointer-events-none" />
          <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20">
                <BarChart3 className="h-6 w-6 text-white" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-100/90">
                    Inteligencia Operativa
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/15 border border-white/20 text-white">
                    <Calendar className="h-3 w-3" />
                    {dateRange.start} → {dateRange.end}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight mt-0.5">Panel de Análisis</h1>
                <p className="text-xs sm:text-sm text-sky-100/90 mt-0.5">
                  Métricas operativas, financieras, consorcios y cierre de calidad en un solo lugar.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setRefreshToken((n) => n + 1)}
                disabled={isRefreshing}
                className="inline-flex items-center px-3.5 py-2 text-sm font-medium rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors disabled:opacity-60"
                title="Recargar datos del análisis"
              >
                <RefreshCw className={`h-4 w-4 mr-1.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
              {tab !== 'consorcio' && (
                <button
                  type="button"
                  onClick={exportCurrent}
                  disabled={!datosDelPeriodo}
                  className="inline-flex items-center px-3.5 py-2 text-sm font-medium rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors disabled:opacity-60"
                >
                  <Download className="h-4 w-4 mr-1.5" />
                  Exportar CSV
                </button>
              )}
              {tab !== 'consorcio' && (
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className={`inline-flex items-center px-4 py-2 text-sm font-semibold rounded-xl shadow-sm transition-colors ${
                    filtersActive
                      ? 'bg-amber-400 text-slate-900 hover:bg-amber-300'
                      : 'bg-white text-[#0056a2] hover:bg-sky-50'
                  }`}
                >
                  <Filter className="h-4 w-4 mr-1.5" />
                  Filtros{filtersActive ? ' · activos' : ''}
                </button>
              )}
            </div>
          </div>

          {/* Solapas integradas en el hero */}
          <div className="relative flex gap-1.5 p-1.5 rounded-xl bg-slate-900/20 backdrop-blur-sm w-fit flex-wrap mt-5 border border-white/10">
            {(
              [
                ['operativo', 'Operativo', Activity],
                ['financiero', 'Financiero', Wallet],
                ['consorcio', 'Consorcio', Building],
                ['cierre', 'Cierre / Calidad', ShieldAlert],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => selectTab(id)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
                  tab === id
                    ? 'bg-white text-[#0056a2] shadow-sm'
                    : 'text-sky-100 hover:text-white hover:bg-white/10'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {showFilters && tab !== 'consorcio' && (
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">Filtros</span>
              <div className="flex gap-2">
                <button
                  onClick={resetFilters}
                  className="text-xs text-blue-600 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 inline-flex items-center gap-1"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Restablecer
                </button>
                <button
                  onClick={() => setShowFilters(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-xs text-slate-500">Desde / hasta</label>
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={dateRange.start}
                    onChange={(e) => setDateRange((p) => ({ ...p, start: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 text-sm py-2 px-2"
                  />
                  <input
                    type="date"
                    value={dateRange.end}
                    onChange={(e) => setDateRange((p) => ({ ...p, end: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 text-sm py-2 px-2"
                  />
                </div>
                <div className="flex flex-wrap gap-1">
                  {DATE_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setDateRange(p.range())}
                      className="px-2 py-0.5 text-[11px] rounded-full border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-400">
                  Comparación vs período anterior: {prevRange.start} → {prevRange.end}
                </p>
              </div>
              <div>
                <label className="text-xs text-slate-500 mb-2 block">Estados</label>
                <div className="flex flex-wrap gap-1.5">
                  {['pendiente', 'en progreso', 'completada', 'cancelada'].map((value) => {
                    const selected = statusFilter.includes(value);
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          if (selected && statusFilter.length > 1) {
                            setStatusFilter(statusFilter.filter((s) => s !== value));
                          } else if (!selected) {
                            setStatusFilter([...statusFilter, value]);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-full text-xs border ${
                          selected
                            ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300'
                            : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {selected && <Check className="inline h-3 w-3 mr-1" />}
                        {value}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-500 mb-2 block">Técnicos</label>
                <select
                  multiple
                  value={userFilter}
                  onChange={(e) =>
                    setUserFilter(Array.from(e.target.selectedOptions, (o) => o.value))
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 text-sm py-1.5 min-h-[72px]"
                >
                  {tecnicos.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Sin los datos completos del período no se muestran números, para no exhibir totales parciales */}
        {tab !== 'consorcio' && !datosDelPeriodo && (
          <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 h-64 text-sm text-slate-600 dark:text-slate-300">
            {errorCarga && !isRefreshing ? (
              <>
                <p>No se pudieron cargar los datos de este período.</p>
                <button
                  type="button"
                  onClick={() => setRefreshToken((n) => n + 1)}
                  className="px-3.5 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
                >
                  Reintentar
                </button>
              </>
            ) : (
              <>
                <RefreshCw className="h-6 w-6 animate-spin text-blue-600" />
                <p>Cargando datos del período…</p>
              </>
            )}
          </div>
        )}

        {tab === 'operativo' && datosDelPeriodo && (
          <>
            {coverage.gaps.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 px-4 py-3">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                  Cobertura de datos (mejora sola a medida que completan campos)
                </p>
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="px-2 py-1 rounded-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                    Técnico {coverage.conTecnicoPct}%
                  </span>
                  <span className="px-2 py-1 rounded-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                    Fecha ejec. {coverage.conFechaEjecucionPct}%
                  </span>
                  <span className="px-2 py-1 rounded-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                    Completado {coverage.conFechaCompletadoPct}%
                  </span>
                  <span className="px-2 py-1 rounded-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                    Cuenta {coverage.conCuentaPct}%
                  </span>
                  <span className="px-2 py-1 rounded-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                    Franja {coverage.conFranjaPct}%
                  </span>
                  {coverage.gaps.slice(0, 3).map((g) => (
                    <span
                      key={g.label}
                      className="px-2 py-1 rounded-full bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200"
                    >
                      {g.label}: {g.count} ({g.pct}%)
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              {kpis.map((kpi) => {
                const Icon = kpi.icon;
                return (
                  <button
                    key={kpi.title}
                    type="button"
                    onClick={() =>
                      kpi.list
                        ? openTasks(kpi.title, kpi.list)
                        : openTasks(kpi.title, filteredTasks)
                    }
                    className="text-left rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 p-4 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-slate-500">{kpi.title}</span>
                      <div className={`${kpi.color} rounded-lg p-2`}>
                        <Icon className="h-4 w-4 text-white" />
                      </div>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                        {kpi.value}
                      </span>
                      {kpi.hint && (
                        <span className="text-xs text-slate-400">{kpi.hint}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <ChartCard
                title="Tareas por período"
                icon={<Calendar className="h-4 w-4 text-blue-500" />}
              >
                <TasksByTimeChart
                  tasks={filteredTasks}
                  dateRange={dateRange}
                  onSegmentClick={setDetail}
                />
              </ChartCard>
              <ChartCard
                title="Distribución por estado"
                icon={<CheckCircle className="h-4 w-4 text-emerald-500" />}
              >
                <TasksByStatusChart tasks={filteredTasks} onSegmentClick={setDetail} />
              </ChartCard>
              <ChartCard
                title="Carga por técnico"
                icon={<UsersIcon className="h-4 w-4 text-orange-500" />}
              >
                <TasksByUserChart
                  tasks={filteredTasks}
                  users={users}
                  onSegmentClick={setDetail}
                />
              </ChartCard>
              <ChartCard
                title="Tiempo promedio de completado"
                icon={<Clock className="h-4 w-4 text-rose-500" />}
              >
                <TasksCompletionTimeChart tasks={filteredTasks} />
              </ChartCard>
              <ChartCard
                title="Por especialidad"
                icon={<Briefcase className="h-4 w-4 text-indigo-500" />}
              >
                <SimpleCategoryChart
                  items={ops.byEspecialidad}
                  color="#6366f1"
                  onBarClick={(label) =>
                    openTasks(
                      `Especialidad: ${label}`,
                      filteredTasks.filter((task) => {
                        const tecnicosTask = Array.isArray(task.tecnicos) ? task.tecnicos : [];
                        if (tecnicosTask.length === 0) return label === 'Sin asignar';
                        return tecnicosTask.some(
                          (tec) => especialidadOf(tec as any, users) === label
                        );
                      })
                    )
                  }
                />
              </ChartCard>
              <ChartCard
                title="Top clientes"
                icon={<Tag className="h-4 w-4 text-teal-500" />}
              >
                <SimpleCategoryChart
                  items={ops.topClientes}
                  color="#14b8a6"
                  onBarClick={(label) =>
                    openTasks(
                      `Cliente: ${label}`,
                      filteredTasks.filter(
                        (t) => ((t.cliente || '').trim() || 'Sin cliente') === label
                      )
                    )
                  }
                />
              </ChartCard>
              <ChartCard
                title="Franjas horarias"
                icon={<Clock className="h-4 w-4 text-amber-500" />}
              >
                <SimpleCategoryChart
                  items={ops.byFranja}
                  color="#f59e0b"
                  onBarClick={(label) =>
                    openTasks(
                      `Franja: ${label}`,
                      filteredTasks.filter(
                        (t) => ((t.franja_horaria || '').trim() || 'Sin franja') === label
                      )
                    )
                  }
                />
              </ChartCard>
              <ChartCard
                title="Origen de tareas"
                icon={<Activity className="h-4 w-4 text-sky-500" />}
              >
                <SimpleCategoryChart
                  items={ops.byOrigen}
                  color="#0ea5e9"
                  onBarClick={(label) =>
                    openTasks(
                      `Origen: ${label}`,
                      filteredTasks.filter((t) => {
                        const origen =
                          t.origen === 'whatsapp'
                            ? 'WhatsApp'
                            : t.origen
                              ? String(t.origen)
                              : 'Sistema';
                        return origen === label;
                      })
                    )
                  }
                />
              </ChartCard>
            </div>

            {detail && (
              <ChartDrilldownPanel drilldown={detail} onClose={() => setDetail(null)} />
            )}
          </>
        )}

        {tab === 'financiero' && datosDelPeriodo && (
          <>
            <p className="text-xs text-slate-500">
              Respeta fecha, estado y técnico. Canceladas excluidas del presupuesto activo.
              Deuda = pago liquidado − pagos manuales. Deltas vs{' '}
              {prevRange.start} → {prevRange.end}.
            </p>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 px-3 py-2">
                <p className="text-[11px] text-slate-500">Presupuesto vs ant.</p>
                <p className="text-sm font-semibold tabular-nums">
                  {formatDelta(finance.totalPresupuesto, prevFinance.totalPresupuesto)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 px-3 py-2">
                <p className="text-[11px] text-slate-500">Ganancia vs ant.</p>
                <p className="text-sm font-semibold tabular-nums">
                  {formatDelta(finance.gananciaTotal, prevFinance.gananciaTotal)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 px-3 py-2">
                <p className="text-[11px] text-slate-500">Deuda vs ant.</p>
                <p className="text-sm font-semibold tabular-nums">
                  {formatDelta(finance.deudaTecnicos, prevFinance.deudaTecnicos)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 px-3 py-2">
                <p className="text-[11px] text-slate-500">Firma recibos vs ant.</p>
                <p className="text-sm font-semibold tabular-nums">
                  {formatDelta(finance.firmaRate, prevFinance.firmaRate)}
                </p>
              </div>
            </div>
            <FinancialAnalyticsPanel summary={finance} />
          </>
        )}

        {tab === 'consorcio' && (
          <ConsorcioAnalytics embedded refreshToken={refreshToken} />
        )}

        {tab === 'cierre' && datosDelPeriodo && (
          <>
            {reclamosError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/20 dark:border-rose-800 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
                {reclamosError}. Los KPIs de calidad pueden quedar incompletos.
              </div>
            )}
            {ops.sinFechaCompletado > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 px-4 py-3 text-sm text-amber-900 dark:text-amber-100">
                {ops.sinFechaCompletado} completadas sin <code>fechaCompletado</code>. Al
                cerrar tareas de ahora en más, el SLA y el gráfico de tiempos mejoran solos.
              </div>
            )}
            <QualityAnalyticsPanel close={monthlyClose} quality={quality} />
          </>
        )}
      </div>
    </div>
  );
};

export default Analytics;
