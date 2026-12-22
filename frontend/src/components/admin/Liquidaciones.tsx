import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchLiquidaciones, updateLiquidacion } from '../../store/slices/tareaLiquidacionSlice';
import { fetchUsers } from '../../store/slices/usersSlice';
import { Download, DollarSign, Filter, TrendingUp } from 'lucide-react';
import type { TareaLiquidacion } from '../../types';
import api from '../../config/api';
import AdminPageHeader from '../common/AdminPageHeader';
import { showError } from '../../utils/toastUtils';
import InformeFinancieroMaestro from './InformeFinancieroMaestro';

const currencyFormatter = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
});

const formatCurrency = (value: number | undefined | null) =>
  currencyFormatter.format(Number(value) || 0);

type EditableField =
  | 'manoObra'
  | 'materiales'
  | 'cobertura'
  | 'excedente'
  | 'materialReal'
  | 'boletasMateriales';

type TableField =
  | EditableField
  | 'totalPresupuesto'
  | 'gananciaMaterial'
  | 'repartida'
  | 'pagoTecnico'
  | 'futurgas'
  | 'pago15Dias'
  | 'gananciaFuturgas';

const EDITABLE_FIELDS = new Set<TableField>([
  'manoObra',
  'materiales',
  'cobertura',
  'excedente',
  'materialReal',
  'boletasMateriales',
]);

const TABLE_FIELDS: TableField[] = [
  'manoObra',
  'materiales',
  'cobertura',
  'excedente',
  'materialReal',
  'boletasMateriales',
  'totalPresupuesto',
  'gananciaMaterial',
  'repartida',
  'pagoTecnico',
  'futurgas',
  'pago15Dias',
  'gananciaFuturgas',
];

interface EditableCellProps {
  liquidacionId: string;
  field: EditableField;
  value: number;
  onSave: (id: string, field: EditableField, numericValue: number) => Promise<void>;
}

const EditableCell: React.FC<EditableCellProps> = React.memo(
  ({ liquidacionId, field, value, onSave }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [draft, setDraft] = useState('');
    const [saving, setSaving] = useState(false);

    const startEditing = () => {
      if (saving) return;
      setDraft(String(value ?? 0));
      setIsEditing(true);
    };

    const commit = async () => {
      if (!isEditing) return;
      setIsEditing(false);

      const trimmed = draft.trim();
      const numericValue = trimmed === '' ? 0 : parseFloat(trimmed);
      if (Number.isNaN(numericValue) || numericValue < 0) return;
      if (numericValue === (value ?? 0)) return;

      try {
        setSaving(true);
        await onSave(liquidacionId, field, numericValue);
      } finally {
        setSaving(false);
      }
    };

    const cancel = () => {
      setIsEditing(false);
      setDraft('');
    };

    return (
      <td
        className={`px-4 py-3 whitespace-nowrap text-sm text-right text-gray-900 dark:text-white cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-900/20 ${
          saving ? 'opacity-60' : ''
        }`}
        onClick={isEditing ? undefined : startEditing}
        title="Clic para editar"
      >
        {isEditing ? (
          <input
            type="number"
            min="0"
            step="any"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                cancel();
              }
            }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onFocus={(e) => e.target.select()}
            autoFocus
            className="w-24 text-right bg-white dark:bg-gray-600 border border-blue-400 dark:border-blue-500 rounded px-1.5 py-0.5 no-arrows focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        ) : (
          formatCurrency(value)
        )}
      </td>
    );
  }
);

EditableCell.displayName = 'EditableCell';

interface LiquidacionRowProps {
  liquidacion: TareaLiquidacion;
  onSaveCell: (id: string, field: EditableField, numericValue: number) => Promise<void>;
}

const resolveSeguroLabel = (l: TareaLiquidacion): string => {
  if (l.seguro && l.seguro !== 'Sin clasificar') return l.seguro;
  const prov =
    typeof l.tarea?.proveedor === 'object' && l.tarea?.proveedor
      ? l.tarea.proveedor.nombre || ''
      : '';
  const cc = (l.tarea?.cuentaCliente || prov || '').trim();
  return cc || 'Sin clasificar';
};

const LiquidacionRow: React.FC<LiquidacionRowProps> = React.memo(({ liquidacion, onSaveCell }) => {
  const seguroLabel = resolveSeguroLabel(liquidacion);
  const seguroBadge =
    seguroLabel === 'IKE'
      ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300'
      : seguroLabel === 'VAITTY'
      ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300'
      : 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200';
  return (
    <tr className="hover:bg-gray-50 dark:hover:bg-gray-700/60 transition-colors">
      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-white">
        {liquidacion.tarea?.numero}
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-xs">
        <span className={`px-2 py-0.5 rounded-full font-semibold ${seguroBadge}`}>
          {seguroLabel}
        </span>
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-white">
        {liquidacion.tarea?.cliente}
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-white">
        {liquidacion.tarea?.tecnicos?.[0]?.nombre}
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-white">
        {liquidacion.tarea?.fechaEjecucion}
      </td>
      {TABLE_FIELDS.map((field) => {
        const val = (liquidacion[field as keyof TareaLiquidacion] as number) || 0;
        if (EDITABLE_FIELDS.has(field)) {
          return (
            <EditableCell
              key={field}
              liquidacionId={liquidacion._id}
              field={field as EditableField}
              value={val}
              onSave={onSaveCell}
            />
          );
        }
        return (
          <td
            key={field}
            className="px-4 py-3 whitespace-nowrap text-sm text-right text-gray-700 dark:text-gray-200 bg-gray-50/40 dark:bg-gray-900/20"
          >
            {formatCurrency(val)}
          </td>
        );
      })}
    </tr>
  );
});

LiquidacionRow.displayName = 'LiquidacionRow';

const Liquidaciones: React.FC = () => {
  const dispatch = useAppDispatch();
  const { liquidaciones = [], loading } = useAppSelector((state) => state.tareaLiquidacion);
  const { users = [] } = useAppSelector((state) => state.users);

  const [filterTecnico, setFilterTecnico] = useState('');
  const [filterMes, setFilterMes] = useState('');
  const [filterSeguro, setFilterSeguro] = useState('');
  const [showCalculoMensual, setShowCalculoMensual] = useState(false);
  const [activeView, setActiveView] = useState<'liquidaciones' | 'maestro'>('liquidaciones');

  useEffect(() => {
    dispatch(fetchLiquidaciones());
    dispatch(fetchUsers());
  }, [dispatch]);

  const tecnicos = useMemo(
    () =>
      users
        .filter((user) => user.rol === 'usuario')
        .map((user) => user.nombre)
        .filter(Boolean),
    [users]
  );

  useEffect(() => {
    if (!filterTecnico && tecnicos.length > 0) {
      setFilterTecnico(tecnicos[0]);
    }
  }, [tecnicos, filterTecnico]);

  const handleResetFilters = () => {
    setFilterMes('');
    setFilterSeguro('');
    setShowCalculoMensual(false);
    if (tecnicos.length > 0) {
      setFilterTecnico(tecnicos[0]);
    }
  };

  const segurosDisponibles = useMemo(() => {
    const set = new Set<string>();
    liquidaciones.forEach((l) => set.add(resolveSeguroLabel(l)));
    return Array.from(set).sort();
  }, [liquidaciones]);

  const filteredByTecnicoYMes = useMemo(
    () =>
      liquidaciones.filter((liquidacion) => {
        const matchesTecnico =
          !filterTecnico || liquidacion.tarea?.tecnicos?.[0]?.nombre === filterTecnico;
        const matchesMes =
          !filterMes ||
          (liquidacion.tarea?.fechaEjecucion &&
            liquidacion.tarea.fechaEjecucion.startsWith(filterMes));
        return matchesTecnico && matchesMes;
      }),
    [liquidaciones, filterTecnico, filterMes]
  );

  // Totales discriminados por seguro (IKE vs otro seguro)
  const totalsBySeguro = useMemo(() => {
    const map: Record<
      string,
      {
        seguro: string;
        count: number;
        totalPresupuesto: number;
        cobertura: number;
        excedente: number;
        pagoTecnico: number;
        futurgas: number;
        gananciaFuturgas: number;
      }
    > = {};
    filteredByTecnicoYMes.forEach((l) => {
      const seg = resolveSeguroLabel(l);
      if (!map[seg]) {
        map[seg] = {
          seguro: seg,
          count: 0,
          totalPresupuesto: 0,
          cobertura: 0,
          excedente: 0,
          pagoTecnico: 0,
          futurgas: 0,
          gananciaFuturgas: 0,
        };
      }
      map[seg].count += 1;
      map[seg].totalPresupuesto += l.totalPresupuesto || 0;
      map[seg].cobertura += l.cobertura || 0;
      map[seg].excedente += l.excedente || 0;
      map[seg].pagoTecnico += l.pagoTecnico || 0;
      map[seg].futurgas += l.futurgas || 0;
      map[seg].gananciaFuturgas += l.gananciaFuturgas || 0;
    });
    return Object.values(map).sort((a, b) => b.cobertura - a.cobertura);
  }, [filteredByTecnicoYMes]);

  const filteredLiquidaciones = useMemo(
    () =>
      filteredByTecnicoYMes.filter((liquidacion) => {
        if (!filterSeguro) return true;
        return resolveSeguroLabel(liquidacion) === filterSeguro;
      }),
    [filteredByTecnicoYMes, filterSeguro]
  );

  const groupedByTecnico = useMemo(
    () =>
      filteredLiquidaciones.reduce((acc, liquidacion) => {
        const tecnico = liquidacion.tarea?.tecnicos?.[0]?.nombre || 'Sin técnico';
        if (!acc[tecnico]) {
          acc[tecnico] = [];
        }
        acc[tecnico].push(liquidacion);
        return acc;
      }, {} as Record<string, TareaLiquidacion[]>),
    [filteredLiquidaciones]
  );

  const totals = useMemo(
    () =>
      filteredLiquidaciones.reduce(
        (acc, l) => ({
          manoObra: acc.manoObra + (l.manoObra || 0),
          materiales: acc.materiales + (l.materiales || 0),
          cobertura: acc.cobertura + (l.cobertura || 0),
          excedente: acc.excedente + (l.excedente || 0),
          materialReal: acc.materialReal + (l.materialReal || 0),
          boletasMateriales: acc.boletasMateriales + (l.boletasMateriales || 0),
          totalPresupuesto: acc.totalPresupuesto + (l.totalPresupuesto || 0),
          gananciaMaterial: acc.gananciaMaterial + (l.gananciaMaterial || 0),
          gananciaTotal: acc.gananciaTotal + (l.gananciaTotal || 0),
          repartida: acc.repartida + (l.repartida || 0),
          pagoTecnico: acc.pagoTecnico + (l.pagoTecnico || 0),
          futurgas: acc.futurgas + (l.futurgas || 0),
          pago15Dias: acc.pago15Dias + (l.pago15Dias || 0),
          gananciaFuturgas: acc.gananciaFuturgas + (l.gananciaFuturgas || 0),
        }),
        {
          manoObra: 0,
          materiales: 0,
          cobertura: 0,
          excedente: 0,
          materialReal: 0,
          boletasMateriales: 0,
          totalPresupuesto: 0,
          gananciaMaterial: 0,
          gananciaTotal: 0,
          repartida: 0,
          pagoTecnico: 0,
          futurgas: 0,
          pago15Dias: 0,
          gananciaFuturgas: 0,
        }
      ),
    [filteredLiquidaciones]
  );

  const handleSaveCell = useCallback(
    async (id: string, field: EditableField, numericValue: number) => {
      try {
        await dispatch(
          updateLiquidacion({
            id,
            data: { [field]: numericValue },
          })
        ).unwrap();
      } catch (error) {
        console.error('Error updating liquidacion:', error);
        showError('Error al guardar el valor');
      }
    },
    [dispatch]
  );

  const handleExportExcel = async () => {
    try {
      const response = await api.get('/liquidaciones/export', {
        responseType: 'blob',
      });

      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: 'application/pdf' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute(
        'download',
        `liquidaciones_admin_${new Date().toISOString().split('T')[0]}.pdf`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error al exportar liquidaciones:', error);
      alert('Error al exportar liquidaciones');
    }
  };

  const handleExportCalculoMensual = async () => {
    try {
      const response = await api.get('/liquidaciones/export/calculo-mensual', {
        params: {
          tecnico: filterTecnico,
          mes: filterMes,
        },
        responseType: 'blob',
      });

      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: 'application/pdf' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute(
        'download',
        `calculo-mensual-${filterMes}-${filterTecnico || 'todos'}.pdf`
      );
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error al exportar cálculo mensual:', error);
      alert('Error al exportar cálculo mensual');
    }
  };

  if (loading && liquidaciones.length === 0) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Liquidaciones Financieras"
        description="Gestión de liquidaciones por técnico"
        eyebrow="Administración"
        icon={<DollarSign className="h-5 w-5" />}
        actions={
          <button
            onClick={handleExportExcel}
            className="inline-flex items-center px-4 py-2.5 border border-gray-300 dark:border-gray-600 text-sm font-medium rounded-lg shadow-sm text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors duration-200 cursor-pointer"
            title="Exportar a PDF"
          >
            <Download className="h-4 w-4 mr-2" />
            Exportar
          </button>
        }
      />

      {/* Selector de vista alineado a los tabs del Dashboard */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-700 pb-3">
        <button
          type="button"
          onClick={() => setActiveView('liquidaciones')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
            activeView === 'liquidaciones'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
          }`}
        >
          <DollarSign className="h-4 w-4" />
          Liquidaciones por Tarea
        </button>
        <button
          type="button"
          onClick={() => setActiveView('maestro')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
            activeView === 'maestro'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
          }`}
        >
          <TrendingUp className="h-4 w-4" />
          Informe Maestro (Gastos y 50/25/25)
        </button>
      </div>

      {activeView === 'maestro' ? (
        <InformeFinancieroMaestro />
      ) : (
      <>
      {/* Filters */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6">
        <div className="flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-1 w-full">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Técnico
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Filter className="h-4 w-4 text-gray-400" />
              </div>
              <select
                value={filterTecnico}
                onChange={(e) => setFilterTecnico(e.target.value)}
                className="block w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200"
              >
                <option value="">Todos los técnicos</option>
                {tecnicos.map((tecnico) => (
                  <option key={tecnico} value={tecnico}>
                    {tecnico}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Seguro / Cuenta
            </label>
            <select
              value={filterSeguro}
              onChange={(e) => setFilterSeguro(e.target.value)}
              className="block w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200"
            >
              <option value="">Todos los seguros</option>
              {segurosDisponibles.map((seg) => (
                <option key={seg} value={seg}>
                  {seg}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 w-full">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Filtrar por Mes
            </label>
            <input
              type="month"
              value={filterMes}
              onChange={(e) => setFilterMes(e.target.value)}
              className="block w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200"
            />
          </div>
          <button
            onClick={handleResetFilters}
            className="inline-flex items-center px-4 py-2.5 border border-gray-300 dark:border-gray-600 text-sm font-medium rounded-lg shadow-sm text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors duration-200 cursor-pointer"
          >
            <Filter className="h-4 w-4 mr-2" />
            Resetear Filtros
          </button>
          {filterTecnico && filterMes && (
            <button
              onClick={() => setShowCalculoMensual(!showCalculoMensual)}
              className="inline-flex items-center px-4 py-2.5 border border-gray-300 dark:border-gray-600 text-sm font-medium rounded-lg shadow-sm text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors duration-200 cursor-pointer"
            >
              <DollarSign className="h-4 w-4 mr-2" />
              {showCalculoMensual ? 'Ocultar Cálculo' : 'Cálculo Liquidación Mensual'}
            </button>
          )}
        </div>
      </div>

      {/* Resumen discriminado por Seguro (IKE vs otros seguros) */}
      {totalsBySeguro.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Cálculo discriminado por Seguro / Cuenta
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {totalsBySeguro.map((item) => {
              const selected = filterSeguro === item.seguro;
              return (
                <button
                  key={item.seguro}
                  type="button"
                  onClick={() => setFilterSeguro(selected ? '' : item.seguro)}
                  className={`relative overflow-hidden text-left rounded-2xl border p-5 transition-all cursor-pointer ${
                    selected
                      ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/60 dark:bg-blue-900/25 shadow-md'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 hover:border-blue-300 dark:hover:border-blue-700 shadow-sm'
                  }`}
                >
                  <div className={`absolute top-0 left-0 right-0 h-1 ${selected ? 'bg-blue-600' : 'bg-gradient-to-r from-blue-500 via-sky-500 to-indigo-500'}`} />
                  <div className="flex items-center justify-between gap-2 mb-3.5 pt-0.5">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {item.seguro}
                    </span>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800">
                      {item.count} {item.count === 1 ? 'tarea' : 'tareas'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-900/40 px-2.5 py-2">
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">Cobertura</span>
                      <span className="font-bold text-blue-700 dark:text-blue-300">{formatCurrency(item.cobertura)}</span>
                    </div>
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-900/40 px-2.5 py-2">
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">Excedente</span>
                      <span className="font-bold text-slate-900 dark:text-white">{formatCurrency(item.excedente)}</span>
                    </div>
                    <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-900/20 px-2.5 py-2">
                      <span className="block text-[11px] text-emerald-700/80 dark:text-emerald-300/80">Pago Técnico</span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">{formatCurrency(item.pagoTecnico)}</span>
                    </div>
                    <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-900/20 px-2.5 py-2">
                      <span className="block text-[11px] text-indigo-700/80 dark:text-indigo-300/80">Ganancia Futurgas</span>
                      <span className="font-bold text-indigo-700 dark:text-indigo-300">{formatCurrency(item.gananciaFuturgas)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg overflow-hidden">
        <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead className="bg-gray-50 dark:bg-gray-900 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Número
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Seguro
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Cliente
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Técnico
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Fecha Ejecución
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Mano Obra
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Materiales
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Cobertura
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Excedente
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Material Real
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Boletas
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Total Presupuesto
                  <span className="ml-1 px-1.5 py-0.5 bg-orange-200 dark:bg-orange-800 text-orange-800 dark:text-orange-200 text-xs rounded">
                    Calc
                  </span>
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Ganancia Material
                  <span className="ml-1 px-1.5 py-0.5 bg-pink-200 dark:bg-pink-800 text-pink-800 dark:text-pink-200 text-xs rounded">
                    Calc
                  </span>
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Repartida
                  <span className="ml-1 px-1.5 py-0.5 bg-teal-200 dark:bg-teal-800 text-teal-800 dark:text-teal-200 text-xs rounded">
                    Calc
                  </span>
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Pago Técnico
                  <span className="ml-1 px-1.5 py-0.5 bg-yellow-200 dark:bg-yellow-800 text-yellow-800 dark:text-yellow-200 text-xs rounded">
                    Calc
                  </span>
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Seprogar
                  <span className="ml-1 px-1.5 py-0.5 bg-red-200 dark:bg-red-800 text-red-800 dark:text-red-200 text-xs rounded">
                    Calc
                  </span>
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Pago 15 Días
                  <span className="ml-1 px-1.5 py-0.5 bg-gray-200 dark:bg-gray-800 text-gray-800 dark:text-gray-200 text-xs rounded">
                    Calc
                  </span>
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Ganancia Futurgas
                  <span className="ml-1 px-1.5 py-0.5 bg-emerald-200 dark:bg-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs rounded">
                    Calc
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
              {Object.entries(groupedByTecnico).map(([tecnico, list]) => (
                <React.Fragment key={tecnico}>
                  {/* Técnico Header */}
                  <tr className="bg-gray-100 dark:bg-gray-900">
                    <td
                      colSpan={18}
                      className="px-4 py-2 text-sm font-semibold text-gray-900 dark:text-white"
                    >
                      {tecnico} ({list.length} tareas)
                    </td>
                  </tr>
                  {list.map((liquidacion) => (
                    <LiquidacionRow
                      key={liquidacion._id}
                      liquidacion={liquidacion}
                      onSaveCell={handleSaveCell}
                    />
                  ))}
                </React.Fragment>
              ))}
            </tbody>
            <tfoot className="bg-gray-100 dark:bg-gray-900 font-semibold">
              {showCalculoMensual && (
                <tr className="bg-gradient-to-r from-green-500 to-emerald-600 dark:from-green-600 dark:to-emerald-700 border-t-4 border-green-700 dark:border-green-800 shadow-lg">
                  <td
                    colSpan={5}
                    className="px-6 py-4 text-left text-sm font-extrabold text-white uppercase tracking-wider"
                  >
                    <div className="flex items-center gap-2">
                      <DollarSign className="h-5 w-5" />
                      CÁLCULO MENSUAL - {filterTecnico} - {filterMes}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.manoObra)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.materiales)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.cobertura)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.excedente)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.materialReal)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.boletasMateriales)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.totalPresupuesto)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.gananciaMaterial)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.repartida)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.pagoTecnico)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.futurgas)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white">
                    {formatCurrency(totals.pago15Dias)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-white flex items-center justify-end gap-2">
                    {formatCurrency(totals.gananciaFuturgas)}
                    <button
                      onClick={handleExportCalculoMensual}
                      className="ml-2 p-2 bg-white hover:bg-gray-100 text-green-600 rounded-full shadow-md transition-all hover:scale-110"
                      title="Exportar cálculo mensual a PDF"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      </div>
      </>
      )}
    </div>
  );
};

export default Liquidaciones;
