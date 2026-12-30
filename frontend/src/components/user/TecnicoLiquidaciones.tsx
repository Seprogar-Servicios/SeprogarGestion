import React, { useEffect, useState } from 'react';
import { useAppSelector, useAppDispatch } from '../../store';
import { DollarSign, Filter, Download } from 'lucide-react';
import { fetchLiquidacionesByTecnico } from '../../store/slices/tareaLiquidacionSlice';
import api from '../../config/api';
import AdminPageHeader from '../common/AdminPageHeader';
import { descargarReciboTecnicoExcel } from '../../utils/reciboTecnicoDownload';
import { showError, showSuccess } from '../../utils/toastUtils';

type Props = { embedded?: boolean };

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

const TecnicoLiquidaciones: React.FC<Props> = ({ embedded = false }) => {
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  const { liquidaciones = [] } = useAppSelector((state) => state.tareaLiquidacion);

  const [filterMes, setFilterMes] = useState('');
  const [quincena, setQuincena] = useState<'q1' | 'q2' | 'ambas'>('ambas');

  useEffect(() => {
    if (user?._id) {
      dispatch(fetchLiquidacionesByTecnico(user._id));
    }
    const now = new Date();
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    setFilterMes(currentMonth);
  }, [dispatch, user?._id]);

  // Filtrar liquidaciones por técnico actual y mes
  const filteredLiquidaciones = liquidaciones.filter((liquidacion) => {
    const tecnicos = liquidacion.tarea?.tecnicos || [];
    const matchesTecnico = tecnicos.some(
      (tecnico: any) => tecnico._id === user?._id || tecnico.nombre === user?.nombre
    );
    const matchesMes =
      !filterMes ||
      (liquidacion.tarea?.fechaEjecucion &&
        liquidacion.tarea.fechaEjecucion.startsWith(filterMes));
    return matchesTecnico && matchesMes;
  });

  // Totales del técnico (100% Excel sin márgenes internos de la empresa)
  const totals = filteredLiquidaciones.reduce(
    (acc, l) => ({
      manoObra: acc.manoObra + (l.manoObra || 0),
      materiales: acc.materiales + (l.materiales || 0),
      excedente: acc.excedente + (l.excedente || 0),
      materialReal: acc.materialReal + (l.materialReal || 0),
      pagoTecnico: acc.pagoTecnico + (l.pagoTecnico || 0),
      pago15Dias: acc.pago15Dias + (l.pago15Dias || 0),
    }),
    {
      manoObra: 0,
      materiales: 0,
      excedente: 0,
      materialReal: 0,
      pagoTecnico: 0,
      pago15Dias: 0,
    }
  );

  const handleExportPdf = async () => {
    if (!user?._id) return;
    try {
      const response = await api.get(`/liquidaciones/tecnico/${user._id}/export`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(
        new Blob([response.data], { type: 'application/pdf' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute(
        'download',
        `liquidaciones_${new Date().toISOString().split('T')[0]}.pdf`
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

  const handleExportRecibo = async () => {
    if (!user?._id) return;
    if (!filterMes) {
      showError('Elegí el mes del recibo.');
      return;
    }
    try {
      await descargarReciboTecnicoExcel({
        tecnicoId: user._id,
        mes: filterMes,
        quincena,
        nombreArchivo: `recibo_${filterMes}_${quincena}.xlsx`,
      });
      showSuccess('Recibo de sueldo descargado');
    } catch (error) {
      console.error('Error al descargar el recibo de sueldo:', error);
      showError(error instanceof Error ? error.message : 'Error al descargar el recibo de sueldo');
    }
  };

  const exportBtn = (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={quincena}
        onChange={(e) => setQuincena(e.target.value as 'q1' | 'q2' | 'ambas')}
        className="px-2.5 py-2 text-xs sm:text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
        title="Quincena del recibo"
      >
        <option value="q1">1ª Quincena (1 al 15)</option>
        <option value="q2">2ª Quincena (16 al 30/31)</option>
        <option value="ambas">Ambas quincenas</option>
      </select>
      <button
        type="button"
        onClick={handleExportRecibo}
        className="inline-flex items-center px-4 py-2.5 text-sm font-medium rounded-xl text-white bg-violet-600 hover:bg-violet-700"
      >
        <Download className="h-4 w-4 mr-2" />
        Recibo de sueldo
      </button>
      <button
        onClick={handleExportPdf}
        className="inline-flex items-center px-4 py-2.5 text-sm font-medium rounded-xl text-white bg-orange-500 hover:bg-orange-600"
      >
        <Download className="h-4 w-4 mr-2" />
        Exportar PDF
      </button>
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {!embedded ? (
        <AdminPageHeader
          title="Mis Liquidaciones"
          description="Detalle de pagos según planilla de liquidación"
          eyebrow="Técnico"
          icon={<DollarSign className="h-5 w-5" />}
          actions={exportBtn}
        />
      ) : (
        <div className="flex justify-end">{exportBtn}</div>
      )}

      {/* Filtro de mes */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 sm:p-5">
        <div className="flex items-end gap-4 max-w-md">
          <div className="flex-1">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Filtrar por Mes
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Filter className="h-4 w-4 text-gray-400" />
              </div>
              <input
                type="month"
                value={filterMes}
                onChange={(e) => setFilterMes(e.target.value)}
                className="block w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-xl bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Tarjetas resumen del período (100% Excel del técnico) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Mano de Obra
          </p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(totals.manoObra)}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Materiales
          </p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(totals.materiales)}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Excedente
          </p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(totals.excedente)}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Material Real
          </p>
          <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            {formatCurrency(totals.materialReal)}
          </p>
        </div>
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            Pago Técnico
          </p>
          <p className="text-base font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
            {formatCurrency(totals.pagoTecnico)}
          </p>
        </div>
        <div className="rounded-2xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-blue-700 dark:text-blue-300">
            Pago 15 Días
          </p>
          <p className="text-base font-bold text-blue-700 dark:text-blue-300 mt-0.5">
            {formatCurrency(totals.pago15Dias)}
          </p>
        </div>
      </div>

      {/* Vista móvil en tarjetas */}
      <div className="md:hidden space-y-3">
        {filteredLiquidaciones.length > 0 ? (
          filteredLiquidaciones.map((l) => (
            <div
              key={l._id}
              className="rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    #{l.tarea?.numero} · {l.tarea?.fechaEjecucion}
                  </p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {l.tarea?.cliente}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                    Pago Técnico
                  </p>
                  <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                    {formatCurrency(l.pagoTecnico || 0)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-700 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Mano Obra:</span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {formatCurrency(l.manoObra || 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Materiales:</span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {formatCurrency(l.materiales || 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Excedente:</span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {formatCurrency(l.excedente || 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Mat. Real:</span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {formatCurrency(l.materialReal || 0)}
                  </span>
                </div>
                <div className="col-span-2 flex justify-between pt-1 border-t border-slate-100 dark:border-slate-700">
                  <span className="text-blue-600 dark:text-blue-400 font-medium">Pago 15 Días:</span>
                  <span className="font-bold text-blue-700 dark:text-blue-300">
                    {formatCurrency(l.pago15Dias || 0)}
                  </span>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 p-8 text-center text-sm text-gray-500 dark:text-gray-400">
            No hay liquidaciones para el período seleccionado
          </div>
        )}
      </div>

      {/* Vista desktop en tabla (100% Excel del técnico) */}
      <div className="hidden md:block bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead className="bg-gray-50 dark:bg-gray-900 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Número
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Cliente
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Fecha
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Mano de Obra
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Materiales
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Excedente
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Material Real
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Pago Técnico
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Pago 15 Días
                </th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-gray-800 divide-y divide-gray-200 dark:divide-gray-700">
              {filteredLiquidaciones.length > 0 ? (
                filteredLiquidaciones.map((liquidacion) => (
                  <tr
                    key={liquidacion._id}
                    className="hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                      {liquidacion.tarea?.numero}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                      {liquidacion.tarea?.cliente}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                      {liquidacion.tarea?.fechaEjecucion}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-right text-gray-900 dark:text-white">
                      {formatCurrency(liquidacion.manoObra || 0)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-right text-gray-900 dark:text-white">
                      {formatCurrency(liquidacion.materiales || 0)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-right text-gray-900 dark:text-white">
                      {formatCurrency(liquidacion.excedente || 0)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-right text-gray-900 dark:text-white">
                      {formatCurrency(liquidacion.materialReal || 0)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-right font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(liquidacion.pagoTecnico || 0)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-sm text-right font-semibold text-blue-600 dark:text-blue-400">
                      {formatCurrency(liquidacion.pago15Dias || 0)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-8 text-center text-sm text-gray-500 dark:text-gray-400"
                  >
                    No hay liquidaciones para el período seleccionado
                  </td>
                </tr>
              )}
            </tbody>
            {filteredLiquidaciones.length > 0 && (
              <tfoot className="bg-slate-50 dark:bg-slate-900/60 border-t border-slate-200 dark:border-slate-700">
                <tr>
                  <td
                    colSpan={3}
                    className="px-6 py-4 text-left text-sm font-semibold text-slate-900 dark:text-white uppercase tracking-wider"
                  >
                    <div className="flex items-center gap-2">
                      <DollarSign className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      Total {filterMes ? `— ${filterMes}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-slate-900 dark:text-white">
                    {formatCurrency(totals.manoObra)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-slate-900 dark:text-white">
                    {formatCurrency(totals.materiales)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-slate-900 dark:text-white">
                    {formatCurrency(totals.excedente)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-slate-900 dark:text-white">
                    {formatCurrency(totals.materialReal)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(totals.pagoTecnico)}
                  </td>
                  <td className="px-4 py-4 text-right text-sm font-bold text-blue-600 dark:text-blue-400">
                    {formatCurrency(totals.pago15Dias)}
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

export default TecnicoLiquidaciones;
