import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, TrendingUp, Wallet, Users, RefreshCw } from 'lucide-react';
import api from '../../config/api';
import { showError, showSuccess } from '../../utils/toastUtils';
import { getErrorMessage } from '../../utils/errorMessage';
import { confirmAction } from '../../utils/confirmDialog';

interface MesResumen {
  mes: string;
  gananciaFuturgas: number;
  gastos: number;
  gananciaNeta: number;
  empresa50: number;
  facu25: number;
  pablo25: number;
  cantidadTareas: number;
}

interface TecnicoResumen {
  tecnico: string;
  cantidadTareas: number;
  gananciaBruta: number;
  parteSeguroTecnicos: number;
  gananciaFuturgas: number;
}

interface GastoItem {
  _id: string;
  mes: string;
  concepto: string;
  categoria: string;
  monto: number;
  observaciones?: string;
}

const CATEGORIAS = [
  'General',
  'Alquiler',
  'Sueldos / Admin',
  'Servicios',
  'Publicidad',
  'Herramientas',
  'Impuestos',
  'Otro',
];

const formatARS = (v: number) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(Number(v) || 0);

const InformeFinancieroMaestro: React.FC = () => {
  const now = new Date();
  const defaultMes = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [mesActivo, setMesActivo] = useState<string>(defaultMes);
  const [meses, setMeses] = useState<MesResumen[]>([]);
  const [resumenTecnicos, setResumenTecnicos] = useState<TecnicoResumen[]>([]);
  const [gastos, setGastos] = useState<GastoItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Form nuevo gasto
  const [concepto, setConcepto] = useState('');
  const [categoria, setCategoria] = useState('General');
  const [monto, setMonto] = useState('');
  const [savingGasto, setSavingGasto] = useState(false);

  const loadData = useCallback(async (mes: string) => {
    try {
      setLoading(true);
      const [resResumen, resGastos] = await Promise.all([
        api.get('/informe-maestro/resumen', { params: { mes } }),
        api.get('/informe-maestro/gastos', { params: { mes } }),
      ]);
      setMeses(resResumen.data?.data?.meses || []);
      setResumenTecnicos(resResumen.data?.data?.resumenTecnicos || []);
      setGastos(resGastos.data?.data || []);
    } catch (err) {
      showError(getErrorMessage(err, 'Error al cargar el informe financiero maestro'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(mesActivo);
  }, [mesActivo, loadData]);

  const handleAddGasto = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(monto);
    if (!concepto.trim() || Number.isNaN(num) || num < 0) {
      showError('Completá concepto y un monto válido');
      return;
    }
    try {
      setSavingGasto(true);
      await api.post('/informe-maestro/gastos', {
        mes: mesActivo,
        concepto: concepto.trim(),
        categoria,
        monto: num,
      });
      setConcepto('');
      setMonto('');
      showSuccess('Gasto registrado');
      loadData(mesActivo);
    } catch (err) {
      showError(getErrorMessage(err, 'Error al guardar el gasto'));
    } finally {
      setSavingGasto(false);
    }
  };

  const handleDeleteGasto = async (id: string) => {
    if (!(await confirmAction({ title: 'Eliminar gasto', message: '¿Eliminar este gasto?', confirmText: 'Eliminar' }))) return;
    try {
      await api.delete(`/informe-maestro/gastos/${id}`);
      showSuccess('Gasto eliminado');
      loadData(mesActivo);
    } catch (err) {
      showError(getErrorMessage(err, 'Error al eliminar el gasto'));
    }
  };

  const mesActualData = meses.find((m) => m.mes === mesActivo) || {
    mes: mesActivo,
    gananciaFuturgas: 0,
    gastos: 0,
    gananciaNeta: 0,
    empresa50: 0,
    facu25: 0,
    pablo25: 0,
    cantidadTareas: 0,
  };

  const totalesAnuales = meses.reduce(
    (acc, m) => ({
      gananciaFuturgas: acc.gananciaFuturgas + m.gananciaFuturgas,
      gastos: acc.gastos + m.gastos,
      gananciaNeta: acc.gananciaNeta + m.gananciaNeta,
      empresa50: acc.empresa50 + m.empresa50,
      facu25: acc.facu25 + m.facu25,
      pablo25: acc.pablo25 + m.pablo25,
    }),
    {
      gananciaFuturgas: 0,
      gastos: 0,
      gananciaNeta: 0,
      empresa50: 0,
      facu25: 0,
      pablo25: 0,
    }
  );

  return (
    <div className="space-y-6">
      {/* Selector de mes y KPIs del mes seleccionado */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-blue-600" />
              Informe Financiero Maestro — {mesActivo}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ganancia Futurgas − Gastos Operativos = Ganancia Neta (50% Empresa / 25% Facu / 25% Pablo)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={mesActivo}
              onChange={(e) => setMesActivo(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700 text-sm text-slate-900 dark:text-white"
            />
            <button
              type="button"
              onClick={() => loadData(mesActivo)}
              className="p-2 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-gray-700"
              title="Actualizar"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="rounded-xl bg-slate-50 dark:bg-gray-900/50 border border-slate-200 dark:border-slate-700 p-3">
            <p className="text-[11px] uppercase text-slate-500">Ganancia Futurgas</p>
            <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
              {formatARS(mesActualData.gananciaFuturgas)}
            </p>
          </div>
          <div className="rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 p-3">
            <p className="text-[11px] uppercase text-red-700 dark:text-red-300">Gastos Mes</p>
            <p className="text-base font-bold text-red-700 dark:text-red-300 mt-0.5">
              {formatARS(mesActualData.gastos)}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 p-3">
            <p className="text-[11px] uppercase text-emerald-700 dark:text-emerald-300">
              Ganancia Neta
            </p>
            <p className="text-base font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
              {formatARS(mesActualData.gananciaNeta)}
            </p>
          </div>
          <div className="rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-3">
            <p className="text-[11px] uppercase text-blue-700 dark:text-blue-300">50% Empresa</p>
            <p className="text-base font-bold text-blue-700 dark:text-blue-300 mt-0.5">
              {formatARS(mesActualData.empresa50)}
            </p>
          </div>
          <div className="rounded-xl bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 p-3">
            <p className="text-[11px] uppercase text-indigo-700 dark:text-indigo-300">25% Facu</p>
            <p className="text-base font-bold text-indigo-700 dark:text-indigo-300 mt-0.5">
              {formatARS(mesActualData.facu25)}
            </p>
          </div>
          <div className="rounded-xl bg-purple-50 dark:bg-purple-900/20 border border-purple-200 dark:border-purple-800 p-3">
            <p className="text-[11px] uppercase text-purple-700 dark:text-purple-300">25% Pablo</p>
            <p className="text-base font-bold text-purple-700 dark:text-purple-300 mt-0.5">
              {formatARS(mesActualData.pablo25)}
            </p>
          </div>
        </div>
      </div>

      {/* Carga de Gastos Operativos del Mes + Resumen por Técnico (3 columnas del Maestro) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gastos operativos */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Wallet className="h-4 w-4 text-red-500" />
            Gastos operativos de {mesActivo}
          </h3>
          <form onSubmit={handleAddGasto} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <input
              type="text"
              placeholder="Concepto (ej. Alquiler, Admin...)"
              value={concepto}
              onChange={(e) => setConcepto(e.target.value)}
              className="sm:col-span-5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700 text-sm text-slate-900 dark:text-white"
            />
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              className="sm:col-span-3 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700 text-sm text-slate-900 dark:text-white"
            >
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Monto $"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700 text-sm text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={savingGasto}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Cargar
            </button>
          </form>

          {gastos.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 italic">
              No hay gastos cargados en {mesActivo}.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-700 max-h-64 overflow-y-auto">
              {gastos.map((g) => (
                <div key={g._id} className="py-2 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-white truncate">
                      {g.concepto}
                    </p>
                    <p className="text-xs text-slate-500">{g.categoria}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-semibold text-red-600 dark:text-red-400">
                      {formatARS(g.monto)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteGasto(g._id)}
                      className="text-slate-400 hover:text-red-600"
                      title="Eliminar gasto"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Resumen por Técnico tipo Maestro (3 columnas) */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="h-4 w-4 text-indigo-500" />
            Resumen por Técnico — {mesActivo} (formato Maestro)
          </h3>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 uppercase">
                  <th className="py-2 text-left">Técnico</th>
                  <th className="py-2 text-right">Tareas</th>
                  <th className="py-2 text-right">Bruta (Cob.)</th>
                  <th className="py-2 text-right">Parte Técnico</th>
                  <th className="py-2 text-right">Gan. Futurgas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                {resumenTecnicos.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      Sin liquidaciones en {mesActivo}
                    </td>
                  </tr>
                ) : (
                  resumenTecnicos.map((t) => (
                    <tr key={t.tecnico}>
                      <td className="py-2 font-medium text-slate-900 dark:text-white">
                        {t.tecnico}
                      </td>
                      <td className="py-2 text-right text-slate-600 dark:text-slate-300">
                        {t.cantidadTareas}
                      </td>
                      <td className="py-2 text-right text-slate-700 dark:text-slate-200">
                        {formatARS(t.gananciaBruta)}
                      </td>
                      <td
                        className={`py-2 text-right font-semibold ${
                          t.parteSeguroTecnicos < 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {formatARS(t.parteSeguroTecnicos)}
                      </td>
                      <td className="py-2 text-right font-bold text-indigo-700 dark:text-indigo-300">
                        {formatARS(t.gananciaFuturgas)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Tabla Histórica Mensual (Hoja INFORME FINANCIERO del Excel Maestro) */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-700">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Histórico Mensual — Hoja Informe Financiero
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700 text-sm">
            <thead className="bg-slate-50 dark:bg-gray-900 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 text-left">Mes</th>
                <th className="px-4 py-3 text-right">Ganancia Futurgas</th>
                <th className="px-4 py-3 text-right">Gastos</th>
                <th className="px-4 py-3 text-right">Ganancia Neta</th>
                <th className="px-4 py-3 text-right">50% Empresa</th>
                <th className="px-4 py-3 text-right">25% Facu</th>
                <th className="px-4 py-3 text-right">25% Pablo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
              {meses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Todavía no hay datos consolidados.
                  </td>
                </tr>
              ) : (
                meses.map((m) => (
                  <tr
                    key={m.mes}
                    onClick={() => setMesActivo(m.mes)}
                    className={`cursor-pointer hover:bg-blue-50/50 dark:hover:bg-blue-900/20 ${
                      m.mes === mesActivo ? 'bg-blue-50/70 dark:bg-blue-900/30 font-semibold' : ''
                    }`}
                  >
                    <td className="px-4 py-3 text-slate-900 dark:text-white">{m.mes}</td>
                    <td className="px-4 py-3 text-right text-slate-900 dark:text-white">
                      {formatARS(m.gananciaFuturgas)}
                    </td>
                    <td className="px-4 py-3 text-right text-red-600 dark:text-red-400">
                      {formatARS(m.gastos)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700 dark:text-emerald-400">
                      {formatARS(m.gananciaNeta)}
                    </td>
                    <td className="px-4 py-3 text-right text-blue-700 dark:text-blue-300">
                      {formatARS(m.empresa50)}
                    </td>
                    <td className="px-4 py-3 text-right text-indigo-700 dark:text-indigo-300">
                      {formatARS(m.facu25)}
                    </td>
                    <td className="px-4 py-3 text-right text-purple-700 dark:text-purple-300">
                      {formatARS(m.pablo25)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {meses.length > 0 && (
              <tfoot className="bg-slate-100 dark:bg-gray-900 font-bold text-sm">
                <tr>
                  <td className="px-4 py-3 text-slate-900 dark:text-white">TOTAL</td>
                  <td className="px-4 py-3 text-right text-slate-900 dark:text-white">
                    {formatARS(totalesAnuales.gananciaFuturgas)}
                  </td>
                  <td className="px-4 py-3 text-right text-red-600 dark:text-red-400">
                    {formatARS(totalesAnuales.gastos)}
                  </td>
                  <td className="px-4 py-3 text-right text-emerald-700 dark:text-emerald-400">
                    {formatARS(totalesAnuales.gananciaNeta)}
                  </td>
                  <td className="px-4 py-3 text-right text-blue-700 dark:text-blue-300">
                    {formatARS(totalesAnuales.empresa50)}
                  </td>
                  <td className="px-4 py-3 text-right text-indigo-700 dark:text-indigo-300">
                    {formatARS(totalesAnuales.facu25)}
                  </td>
                  <td className="px-4 py-3 text-right text-purple-700 dark:text-purple-300">
                    {formatARS(totalesAnuales.pablo25)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};

export default InformeFinancieroMaestro;
