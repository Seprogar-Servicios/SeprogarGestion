import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Check,
  FileDown,
  FileText,
  Pencil,
  ShieldCheck,
  XCircle,
  X,
} from 'lucide-react';
import type { Task } from '../../types';
import api from '../../config/api';
import { showError, showSuccess } from '../../utils/toastUtils';
import { getErrorMessage } from '../../utils/errorMessage';
import InformeSeguroFotoThumb from './InformeSeguroFotoThumb';

interface InformeSeguroQuickPanelProps {
  task: Task;
  onUpdated: () => void;
  onOpenFullTab?: () => void;
}

const formatARS = (v: number) =>
  new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: 'ARS',
    maximumFractionDigits: 0,
  }).format(Number(v) || 0);

const InformeSeguroQuickPanel: React.FC<InformeSeguroQuickPanelProps> = ({
  task,
  onUpdated,
  onOpenFullTab,
}) => {
  const inf = task.informeSeguro || {};
  const fotos = inf.fotos || [];
  const estadoAprobacion = inf.estadoAprobacion || '';
  const mo = Number(inf.manoObra || 0);
  const mat = Number(inf.materiales || 0);
  const presupuesto = Number(inf.presupuesto || mo + mat || 0);
  const matReal = Number(inf.materialReal || 0);
  const comprobanteMat = inf.comprobanteMaterialReal?.filename ? inf.comprobanteMaterialReal : null;
  const handleOpenComprobanteMat = async () => {
    try {
      const res = await api.get(`/tareas/${task._id}/informe-seguro/comprobante-material-real`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      showError(getErrorMessage(error, 'No se pudo abrir la factura del material real'));
    }
  };

  // Porcentaje del técnico asignado (ej. 0.65 => 65% técnico / 35% empresa)
  const rawPct = task.tecnicos?.[0]?.porcentajeTecnico;
  const pctTecnico =
    rawPct == null || Number.isNaN(Number(rawPct))
      ? 0.7
      : Number(rawPct) > 1
      ? Number(rawPct) / 100
      : Number(rawPct);
  const pctEmpresa = Math.max(0, 1 - pctTecnico);

  // Campo que el modelo no guarda hoy: el texto sale con "Sin observaciones"
  const observacionesInforme = (inf as { observaciones?: string }).observaciones;

  const defaultSeguroText = useMemo(() => {
    const provNombre =
      typeof task.proveedor === 'object' && task.proveedor?.nombre
        ? task.proveedor.nombre.trim()
        : '';
    const cuentaRaw = (provNombre || task.cuentaCliente || '').trim();
    const asistenciaNombre = cuentaRaw
      ? cuentaRaw.toUpperCase() === 'VAITTY'
        ? 'Vaitty'
        : cuentaRaw.toUpperCase() === 'IKE'
        ? 'IKE'
        : cuentaRaw
      : 'Seprogar';

    const direccionCompleta = [task.direccion, task.direccionExtra].filter(Boolean).join(' - ');
    const tareaARealizar = inf.descripcionTrabajo?.trim() || task.titulo?.trim() || '—';
    const observaciones = observacionesInforme?.trim() || 'Sin observaciones';

    return [
      `🛠️ Presupuesto Asistencia ${asistenciaNombre}`,
      '',
      `🔹 Servicio ID: ${task.numero || '—'}`,
      `👤 Cliente: ${task.cliente || '—'}`,
      `🏡 Dirección: ${direccionCompleta || '—'}`,
      `🛠️ Prestador: Seprogar`,
      '--------------------------------------------------------------------------------',
      '🔵Detalle de trabajo',
      '',
      `🔹Tarea a realizar: ${tareaARealizar}`,
      '',
      `🔹Observaciones: ${observaciones}`,
      '',
      '-------------------------------------------------------------------------------------------',
      '',
      `🧱 Materiales: ${formatARS(mat)}`,
      `🔨 Mano de obra: ${formatARS(mo)}`,
      '',
      '-------------------------------------------------------------------------------------------------',
      '',
      `💰 TOTAL: ${formatARS(presupuesto)}`,
      '✅Garantía: 30 días',
    ].join('\n');
  }, [
    task.numero,
    task.cliente,
    task.direccion,
    task.direccionExtra,
    task.titulo,
    task.proveedor,
    task.cuentaCliente,
    inf.descripcionTrabajo,
    observacionesInforme,
    mo,
    mat,
    presupuesto,
  ]);

  const [seguroText, setSeguroText] = useState(defaultSeguroText);
  const [copied, setCopied] = useState(false);
  const [showTextBox, setShowTextBox] = useState(false);

  // Decisión del seguro
  const [mode, setMode] = useState<'none' | 'aceptado_seguro' | 'visita'>('none');
  const [cobertura, setCobertura] = useState<string>('');
  const [excedente, setExcedente] = useState<string>('');
  const [montoVisita, setMontoVisita] = useState<string>(
    inf.montoVisita ? String(inf.montoVisita) : ''
  );
  const [savingDecision, setSavingDecision] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    setSeguroText(defaultSeguroText);
  }, [defaultSeguroText]);

  useEffect(() => {
    // Cargar cobertura/excedente actuales desde liquidación si existen
    let active = true;
    api
      .get(`/liquidaciones/tarea/${task._id}`)
      .then((res) => {
        if (!active) return;
        const liq = res.data?.data;
        if (liq) {
          if (liq.cobertura) setCobertura(String(liq.cobertura));
          if (liq.excedente) setExcedente(String(liq.excedente));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [task._id]);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(seguroText);
      setCopied(true);
      showSuccess('Texto para el seguro copiado al portapapeles');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showError('No se pudo copiar automáticamente; podés copiarlo del cuadro');
      setShowTextBox(true);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      setDownloadingPdf(true);
      const res = await api.get(`/tareas/${task._id}/informe-seguro/pdf`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `informe_seguro_${task.numero || task._id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      showError(getErrorMessage(err, 'Error al descargar el PDF'));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleConfirmAceptado = async (e: React.FormEvent) => {
    e.preventDefault();
    const cob = cobertura.trim() === '' ? 0 : parseFloat(cobertura);
    const exc = excedente.trim() === '' ? 0 : parseFloat(excedente);
    if (Number.isNaN(cob) || cob < 0 || Number.isNaN(exc) || exc < 0) {
      showError('Ingresá montos válidos para cobertura y excedente');
      return;
    }
    try {
      setSavingDecision(true);
      await api.put(`/tareas/${task._id}/resolucion-seguro`, {
        decision: 'aceptado_seguro',
        cobertura: cob,
        excedente: exc,
        manoObra: mo,
        materiales: mat,
      });
      showSuccess('Aceptado por el seguro — liquidación actualizada y habilitado Material real al técnico');
      setMode('none');
      onUpdated();
    } catch (err) {
      showError(getErrorMessage(err, 'Error al guardar aceptación del seguro'));
    } finally {
      setSavingDecision(false);
    }
  };

  const handleConfirmVisita = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = montoVisita.trim() === '' ? 0 : parseFloat(montoVisita);
    if (Number.isNaN(val) || val <= 0) {
      showError('Ingresá un monto de visita mayor a 0');
      return;
    }
    try {
      setSavingDecision(true);
      await api.put(`/tareas/${task._id}/resolucion-seguro`, {
        decision: 'visita',
        montoVisita: val,
      });
      showSuccess('Resuelto como Visita y liquidación calculada');
      setMode('none');
      onUpdated();
    } catch (err) {
      showError(getErrorMessage(err, 'Error al guardar la visita'));
    } finally {
      setSavingDecision(false);
    }
  };

  const cobNum = parseFloat(cobertura) || 0;
  const excNum = parseFloat(excedente) || 0;
  const sumaCobExc = cobNum + excNum;
  const difControl = sumaCobExc - presupuesto;
  const visitaNum = parseFloat(montoVisita) || 0;

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl border-2 border-indigo-200 dark:border-indigo-800 shadow-sm p-4 sm:p-5 space-y-4">
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <FileText className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-base font-bold text-gray-900 dark:text-white">
            Presupuesto e Informe del Técnico
          </h3>
          {estadoAprobacion === 'en_espera' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
              <Clock className="h-3.5 w-3.5" />
              En espera de aprobación
            </span>
          )}
          {estadoAprobacion === 'aceptado_seguro' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Aceptado por seguro
            </span>
          )}
          {estadoAprobacion === 'visita' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300">
              <XCircle className="h-3.5 w-3.5" />
              Visita ({formatARS(inf.montoVisita || 0)})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copiado' : 'Copiar texto para seguro'}
          </button>
          <button
            type="button"
            onClick={() => setShowTextBox((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            {showTextBox ? 'Ocultar texto' : 'Ver / editar texto'}
          </button>
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-300 dark:border-gray-600 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50"
            title="Descargar PDF opcional"
          >
            <FileDown className="h-3.5 w-3.5" />
            PDF
          </button>
          {onOpenFullTab && (
            <button
              type="button"
              onClick={onOpenFullTab}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              Editar informe
            </button>
          )}
        </div>
      </div>

      {/* Montos cargados por el técnico */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-lg bg-gray-50 dark:bg-gray-900/60 p-3 border border-gray-200 dark:border-gray-700">
          <p className="text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Mano de Obra
          </p>
          <p className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">{formatARS(mo)}</p>
        </div>
        <div className="rounded-lg bg-gray-50 dark:bg-gray-900/60 p-3 border border-gray-200 dark:border-gray-700">
          <p className="text-[11px] uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Materiales
          </p>
          <p className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">{formatARS(mat)}</p>
        </div>
        <div className="rounded-lg bg-indigo-50 dark:bg-indigo-900/30 p-3 border border-indigo-200 dark:border-indigo-700">
          <p className="text-[11px] uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
            Total Presupuesto
          </p>
          <p className="text-sm font-bold text-indigo-900 dark:text-white mt-0.5">
            {formatARS(presupuesto)}
          </p>
        </div>
        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 p-3 border border-emerald-200 dark:border-emerald-800">
          <p className="text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            Material Real
          </p>
          <p className="text-sm font-bold text-emerald-900 dark:text-white mt-0.5">
            {formatARS(matReal)}
          </p>
          {comprobanteMat ? (
            <button
              type="button"
              onClick={handleOpenComprobanteMat}
              className="mt-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 underline hover:opacity-80"
            >
              Ver factura / PDF
            </button>
          ) : (
            <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
              Sin factura cargada
            </p>
          )}
        </div>
      </div>

      {/* Descripción y fotos */}
      {inf.descripcionTrabajo?.trim() ? (
        <div className="rounded-lg bg-gray-50 dark:bg-gray-900/50 p-3 text-sm text-gray-700 dark:text-gray-200 whitespace-pre-wrap border border-gray-100 dark:border-gray-700">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">
            Descripción del trabajo
          </p>
          {inf.descripcionTrabajo}
        </div>
      ) : (
        <p className="text-xs text-gray-500 dark:text-gray-400 italic">
          El técnico todavía no cargó la descripción del trabajo.
        </p>
      )}

      {fotos.length > 0 && (
        <div>
          <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-2">
            Fotos cargadas ({fotos.length})
          </p>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {fotos.map((f) => (
              <InformeSeguroFotoThumb
                key={f.filename}
                taskId={task._id}
                filename={f.filename}
                originalName={f.originalName}
                onPreview={(url, title) => setPreviewPhoto({ url, title })}
              />
            ))}
          </div>
        </div>
      )}

      {/* Texto editable listo para enviar al seguro */}
      {showTextBox && (
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            Texto armado para enviar al seguro (WhatsApp / Mail)
          </label>
          <textarea
            rows={8}
            value={seguroText}
            onChange={(e) => setSeguroText(e.target.value)}
            className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-white p-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      )}

      {/* Decisión del Seguro */}
      <div className="pt-3 border-t border-gray-200 dark:border-gray-700 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Resolución del seguro
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMode(mode === 'aceptado_seguro' ? 'none' : 'aceptado_seguro')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'aceptado_seguro' || estadoAprobacion === 'aceptado_seguro'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Aceptado por seguro (Cobertura + Excedente)
            </button>
            <button
              type="button"
              onClick={() => setMode(mode === 'visita' ? 'none' : 'visita')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'visita' || estadoAprobacion === 'visita'
                  ? 'bg-orange-600 text-white'
                  : 'bg-orange-50 dark:bg-orange-900/30 text-orange-700 dark:text-orange-300 border border-orange-300 dark:border-orange-700 hover:bg-orange-100'
              }`}
            >
              <XCircle className="h-4 w-4" />
              No aceptó → Cargar Visita
            </button>
          </div>
        </div>

        {mode === 'aceptado_seguro' && (
          <form
            onSubmit={handleConfirmAceptado}
            className="rounded-xl bg-emerald-50/70 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 p-3.5 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Cobertura del seguro ($)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={cobertura}
                  onChange={(e) => {
                    setCobertura(e.target.value);
                    const c = parseFloat(e.target.value);
                    if (!Number.isNaN(c) && presupuesto > 0 && c <= presupuesto) {
                      setExcedente(String(Math.max(0, presupuesto - c)));
                    }
                  }}
                  placeholder="Ej: 131000"
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Excedente ($)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={excedente}
                  onChange={(e) => setExcedente(e.target.value)}
                  placeholder="Ej: 19000"
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-white"
                />
              </div>
            </div>
            <div
              className={`text-xs px-3 py-2 rounded-lg flex flex-wrap items-center justify-between gap-2 ${
                Math.abs(difControl) < 0.01
                  ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200'
                  : 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-200'
              }`}
            >
              <span>
                Control Excel: Cobertura + Excedente = <strong>{formatARS(sumaCobExc)}</strong> (Presupuesto:{' '}
                <strong>{formatARS(presupuesto)}</strong>)
              </span>
              {Math.abs(difControl) >= 0.01 && (
                <span>Diferencia: {formatARS(difControl)}</span>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMode('none')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingDecision}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {savingDecision ? 'Guardando...' : 'Confirmar aceptación'}
              </button>
            </div>
          </form>
        )}

        {mode === 'visita' && (
          <form
            onSubmit={handleConfirmVisita}
            className="rounded-xl bg-orange-50/70 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 p-3.5 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Monto de Visita ($)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={montoVisita}
                  onChange={(e) => setMontoVisita(e.target.value)}
                  placeholder="Ej: 25000"
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-white"
                />
              </div>
              <div className="text-xs text-gray-700 dark:text-gray-200 bg-white/80 dark:bg-gray-800/80 rounded-lg p-2.5 border border-orange-200 dark:border-orange-700">
                <div>
                  Técnico ({Math.round(pctTecnico * 100)}%):{' '}
                  <strong>{formatARS(visitaNum * pctTecnico)}</strong>
                </div>
                <div>
                  Futurgas ({Math.round(pctEmpresa * 100)}%):{' '}
                  <strong>{formatARS(visitaNum * pctEmpresa)}</strong>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMode('none')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingDecision}
                className="px-4 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {savingDecision ? 'Guardando...' : 'Confirmar Visita'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Modal vista previa foto */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setPreviewPhoto(null)}
              className="absolute -top-10 right-0 text-white hover:text-gray-300"
            >
              <X className="h-7 w-7" />
            </button>
            <img
              src={previewPhoto.url}
              alt={previewPhoto.title}
              className="max-w-full max-h-[85vh] rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default InformeSeguroQuickPanel;
