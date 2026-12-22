import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  Phone,
  User,
  Camera,
  ImagePlus,
  Navigation,
  Save,
  DollarSign,
  FileText,
  Package,
  MessageSquare,
  CheckCircle2,
  PlayCircle,
  X,
} from 'lucide-react';
import type { Task } from '../../types';
import api from '../../config/api';
import { showError, showSuccess } from '../../utils/toastUtils';
import { getErrorMessage } from '../../utils/errorMessage';
import InformeSeguroFotoThumb from './InformeSeguroFotoThumb';
import TaskMaterials from './TaskMaterials';
import ObservationsList from '../observations/ObservationsList';

interface TecnicoTaskViewProps {
  task: Task;
  userId: string;
  userRole: string;
  onBack: () => void;
  onTaskUpdated: () => void;
}

const ESTADO_LABELS: Record<string, string> = {
  pendiente: 'Pendiente',
  'en progreso': 'En Progreso',
  completada: 'Completada',
  cancelada: 'Cancelada',
};

const ESTADO_BADGE: Record<string, string> = {
  pendiente: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  'en progreso': 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  completada: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  cancelada: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
};

const TecnicoTaskView: React.FC<TecnicoTaskViewProps> = ({
  task,
  userId,
  userRole,
  onBack,
  onTaskUpdated,
}) => {
  const [descripcionTrabajo, setDescripcionTrabajo] = useState(
    task.informeSeguro?.descripcionTrabajo || ''
  );
  const [manoObra, setManoObra] = useState<string>(
    task.informeSeguro?.manoObra ? String(task.informeSeguro.manoObra) : ''
  );
  const [materiales, setMateriales] = useState<string>(
    task.informeSeguro?.materiales ? String(task.informeSeguro.materiales) : ''
  );
  const [materialReal, setMaterialReal] = useState<string>(
    task.informeSeguro?.materialReal ? String(task.informeSeguro.materialReal) : ''
  );
  const [savingInforme, setSavingInforme] = useState(false);
  const [savingMaterialReal, setSavingMaterialReal] = useState(false);
  const [uploadingFotos, setUploadingFotos] = useState(false);
  const [updatingEstado, setUpdatingEstado] = useState(false);
  const [extraTab, setExtraTab] = useState<'none' | 'observaciones' | 'materiales'>('none');
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    setDescripcionTrabajo(task.informeSeguro?.descripcionTrabajo || '');
    setManoObra(task.informeSeguro?.manoObra ? String(task.informeSeguro.manoObra) : '');
    setMateriales(task.informeSeguro?.materiales ? String(task.informeSeguro.materiales) : '');
    setMaterialReal(task.informeSeguro?.materialReal ? String(task.informeSeguro.materialReal) : '');
  }, [
    task._id,
    task.informeSeguro?.descripcionTrabajo,
    task.informeSeguro?.manoObra,
    task.informeSeguro?.materiales,
    task.informeSeguro?.materialReal,
  ]);

  const fotos = task.informeSeguro?.fotos || [];
  const estadoAprobacion = task.informeSeguro?.estadoAprobacion || '';
  const moNum = manoObra.trim() === '' ? 0 : parseFloat(manoObra) || 0;
  const matNum = materiales.trim() === '' ? 0 : parseFloat(materiales) || 0;
  const totalPresupuesto = moNum + matNum;

  const formatARS = (v: number) =>
    new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(v || 0);

  const handleSaveInforme = async (e: React.FormEvent) => {
    e.preventDefault();
    if (moNum < 0 || matNum < 0) {
      showError('Ingresá montos válidos para mano de obra y materiales');
      return;
    }

    try {
      setSavingInforme(true);
      await api.put(`/tareas/${task._id}/informe-seguro`, {
        descripcionTrabajo,
        manoObra: moNum,
        materiales: matNum,
        presupuesto: totalPresupuesto,
        enviarAAprobacion: true,
      });
      showSuccess('Informe enviado — la tarea quedó en espera de aprobación del seguro');
      onTaskUpdated();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al guardar el informe'));
    } finally {
      setSavingInforme(false);
    }
  };

  const handleSaveMaterialReal = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = materialReal.trim() === '' ? 0 : parseFloat(materialReal);
    if (Number.isNaN(val) || val < 0) {
      showError('Ingresá un monto válido para material real');
      return;
    }
    try {
      setSavingMaterialReal(true);
      await api.put(`/tareas/${task._id}/informe-seguro`, {
        materialReal: val,
      });
      showSuccess('Material real guardado correctamente');
      onTaskUpdated();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al guardar el material real'));
    } finally {
      setSavingMaterialReal(false);
    }
  };

  const handleUploadFotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    try {
      setUploadingFotos(true);
      const fd = new FormData();
      Array.from(files).forEach((file) => fd.append('fotos', file));
      await api.post(`/tareas/${task._id}/informe-seguro/fotos`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      showSuccess('Fotos subidas correctamente');
      onTaskUpdated();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al subir fotos'));
    } finally {
      setUploadingFotos(false);
      e.target.value = '';
    }
  };

  const handleDeleteFoto = async (filename: string) => {
    if (!window.confirm('¿Eliminar esta foto?')) return;
    try {
      await api.delete(`/tareas/${task._id}/informe-seguro/fotos/${encodeURIComponent(filename)}`);
      showSuccess('Foto eliminada');
      onTaskUpdated();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al eliminar foto'));
    }
  };

  const handleQuickEstado = async (nuevoEstado: 'en progreso' | 'completada') => {
    try {
      setUpdatingEstado(true);
      await api.put(`/tareas/${task._id}`, {
        numero: task.numero,
        titulo: task.titulo,
        descripcion: task.descripcion || '',
        estado: nuevoEstado,
        fechaEjecucion: task.fechaEjecucion || '',
      });
      showSuccess(`Tarea marcada como "${ESTADO_LABELS[nuevoEstado]}"`);
      onTaskUpdated();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al cambiar estado'));
    } finally {
      setUpdatingEstado(false);
    }
  };

  const direccionCompleta = [
    task.direccion,
    task.direccionExtra,
    task.entreCalles ? `Entre ${task.entreCalles}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const mapsDestination =
    task.ubicacionDireccion?.lat != null && task.ubicacionDireccion?.lng != null
      ? `${task.ubicacionDireccion.lat},${task.ubicacionDireccion.lng}`
      : task.ubicacionMapa?.lat != null && task.ubicacionMapa?.lng != null
      ? `${task.ubicacionMapa.lat},${task.ubicacionMapa.lng}`
      : task.direccion || '';
  const mapsUrl = mapsDestination
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsDestination)}`
    : '';

  return (
    <div className="max-w-3xl mx-auto space-y-4 sm:space-y-5 pb-6 animate-fadeIn">
      {/* Hero compacto mobile-first alineado al sistema */}
      <div className="relative overflow-hidden rounded-2xl p-4 sm:p-5 bg-gradient-to-r from-blue-600 via-sky-600 to-indigo-600 text-white shadow-md">
        <div className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative flex items-center justify-between gap-3 mb-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-white/15 hover:bg-white/25 text-white border border-white/20 transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Volver
          </button>
          <span className="text-xs font-semibold px-3 py-1 rounded-full bg-white/15 border border-white/20 text-sky-50">
            Orden #{task.numero || '—'}
          </span>
        </div>
        <h1 className="relative text-lg sm:text-xl font-bold text-white leading-snug">
          {task.titulo || 'Tarea'}
        </h1>
      </div>

      {/* Tarjeta resumen de la tarea (sin proveedor ni datos comerciales/financieros) */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                  ESTADO_BADGE[task.estado] || 'bg-gray-100 text-gray-800'
                }`}
              >
                {ESTADO_LABELS[task.estado] || task.estado}
              </span>
              {task.fechaEjecucion && (
                <span className="inline-flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
                  <Calendar className="h-3.5 w-3.5" />
                  {task.fechaEjecucion}
                </span>
              )}
              {task.franja_horaria && (
                <span className="inline-flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
                  <Clock className="h-3.5 w-3.5" />
                  {task.franja_horaria}
                </span>
              )}
            </div>
          </div>

          {/* Acciones rápidas de estado (táctiles y grandes en celular) */}
          {(task.estado === 'pendiente' || task.estado === 'en progreso') && (
            <div className="grid grid-cols-2 sm:flex gap-2 w-full sm:w-auto">
              {task.estado === 'pendiente' && (
                <button
                  type="button"
                  disabled={updatingEstado}
                  onClick={() => handleQuickEstado('en progreso')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 active:scale-[0.99] disabled:opacity-50"
                >
                  <PlayCircle className="h-4 w-4" />
                  Iniciar
                </button>
              )}
              <button
                type="button"
                disabled={updatingEstado}
                onClick={() => handleQuickEstado('completada')}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50 ${
                  task.estado !== 'pendiente' ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                Completar
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm pt-3 border-t border-gray-100 dark:border-gray-700">
          {task.cliente && (
            <div className="flex items-start gap-2 text-gray-700 dark:text-gray-200">
              <User className="h-4 w-4 mt-0.5 text-gray-400 shrink-0" />
              <span className="font-medium">{task.cliente}</span>
            </div>
          )}
          {task.numeroTitular && (
            <div className="flex items-center gap-2 text-gray-700 dark:text-gray-200">
              <Phone className="h-4 w-4 text-gray-400 shrink-0" />
              <a
                href={`tel:${task.numeroTitular}`}
                className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
              >
                {task.numeroTitular}
              </a>
            </div>
          )}
          {direccionCompleta && (
            <div className="sm:col-span-2 flex items-start gap-2 text-gray-700 dark:text-gray-200">
              <MapPin className="h-4 w-4 mt-0.5 text-gray-400 shrink-0" />
              <span>{direccionCompleta}</span>
            </div>
          )}
        </div>

        {/* Accesos directos táctiles de calle: Llamar / Cómo llegar */}
        {(task.numeroTitular || mapsUrl) && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            {task.numeroTitular && (
              <a
                href={`tel:${task.numeroTitular}`}
                className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 text-sm font-semibold active:scale-[0.99] ${
                  !mapsUrl ? 'col-span-2' : ''
                }`}
              >
                <Phone className="h-4 w-4" />
                Llamar
              </a>
            )}
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 text-sm font-semibold active:scale-[0.99] ${
                  !task.numeroTitular ? 'col-span-2' : ''
                }`}
              >
                <Navigation className="h-4 w-4" />
                Cómo llegar
              </a>
            )}
          </div>
        )}

        {task.descripcion && (
          <div className="rounded-lg bg-gray-50 dark:bg-gray-900/50 p-3 text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
            {task.descripcion}
          </div>
        )}
      </div>

      {/* Banner de estado con el seguro */}
      {estadoAprobacion === 'en_espera' && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-700 p-4 text-sm text-amber-900 dark:text-amber-200 flex items-center gap-3">
          <Clock className="h-5 w-5 text-amber-600 shrink-0" />
          <div>
            <p className="font-semibold">En espera de aprobación</p>
            <p className="text-xs opacity-90">
              Se envió el presupuesto y las fotos a administración para pasarlo al seguro.
            </p>
          </div>
        </div>
      )}
      {estadoAprobacion === 'aceptado_seguro' && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-300 dark:border-emerald-700 p-4 text-sm text-emerald-900 dark:text-emerald-200 flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <div>
            <p className="font-semibold">Aceptado por el seguro</p>
            <p className="text-xs opacity-90">
              Podés realizar el trabajo y cargar abajo el Material real gastado.
            </p>
          </div>
        </div>
      )}
      {estadoAprobacion === 'visita' && (
        <div className="rounded-2xl bg-orange-50 dark:bg-orange-900/20 border border-orange-300 dark:border-orange-700 p-4 text-sm text-orange-900 dark:text-orange-200 flex items-center gap-3">
          <FileText className="h-5 w-5 text-orange-600 shrink-0" />
          <div>
            <p className="font-semibold">Resuelto como Visita</p>
            <p className="text-xs opacity-90">
              El trabajo quedó registrado como visita.
            </p>
          </div>
        </div>
      )}

      {/* Bloque Material Real (cuando vuelve aceptado por el seguro) */}
      {estadoAprobacion === 'aceptado_seguro' && (
        <form
          onSubmit={handleSaveMaterialReal}
          className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border-2 border-emerald-300 dark:border-emerald-700 p-4 sm:p-5 space-y-3"
        >
          <div>
            <h2 className="text-base font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <Package className="h-5 w-5 text-emerald-600" />
              Cargar Material Real gastado
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Ingresá el monto real que gastaste en materiales al terminar el trabajo.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <DollarSign className="h-4 w-4 text-gray-400" />
              </div>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={materialReal}
                onChange={(e) => setMaterialReal(e.target.value)}
                placeholder="Ej: 45000"
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <button
              type="submit"
              disabled={savingMaterialReal}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {savingMaterialReal ? 'Guardando...' : 'Guardar Material Real'}
            </button>
          </div>
        </form>
      )}

      {/* Tarjeta principal: Fotos + Descripción del trabajo + Mano de obra y Materiales */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border-2 border-blue-200 dark:border-blue-800 p-4 sm:p-5 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            Informe de Trabajo y Presupuesto
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            Cargá las fotos, la descripción del trabajo, mano de obra y materiales para enviar a aprobación.
          </p>
        </div>

        {/* Fotos */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Fotos de evidencia ({fotos.length})
            </label>
            <div className="grid grid-cols-2 sm:flex gap-2">
              <label className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 active:scale-[0.99] cursor-pointer">
                <Camera className="h-4 w-4" />
                {uploadingFotos ? 'Subiendo...' : 'Sacar foto'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={uploadingFotos}
                  onChange={handleUploadFotos}
                  className="hidden"
                />
              </label>
              <label className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 text-sm font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/30 active:scale-[0.99] cursor-pointer">
                <ImagePlus className="h-4 w-4" />
                Galería
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingFotos}
                  onChange={handleUploadFotos}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {fotos.length === 0 ? (
            <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-xl p-6 text-center text-sm text-gray-500 dark:text-gray-400">
              Todavía no cargaste fotos en esta tarea.
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {fotos.map((f) => (
                <InformeSeguroFotoThumb
                  key={f.filename}
                  taskId={task._id}
                  filename={f.filename}
                  originalName={f.originalName}
                  canDelete
                  onDelete={handleDeleteFoto}
                  onPreview={(url, title) => setPreviewPhoto({ url, title })}
                />
              ))}
            </div>
          )}
        </div>

        {/* Formulario descripción + presupuesto */}
        <form onSubmit={handleSaveInforme} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Descripción de lo que se va a realizar
            </label>
            <textarea
              rows={4}
              value={descripcionTrabajo}
              onChange={(e) => setDescripcionTrabajo(e.target.value)}
              placeholder="Detallá el diagnóstico y el trabajo a realizar..."
              className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Mano de obra ($)
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <DollarSign className="h-4 w-4 text-gray-400" />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={manoObra}
                  onChange={(e) => setManoObra(e.target.value)}
                  placeholder="Ej: 90000"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Materiales ($)
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <DollarSign className="h-4 w-4 text-gray-400" />
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  value={materiales}
                  onChange={(e) => setMateriales(e.target.value)}
                  placeholder="Ej: 60000"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 px-4 py-3 flex items-center justify-between">
            <span className="text-xs font-medium text-blue-800 dark:text-blue-200">
              Presupuesto total (MO + Mat)
            </span>
            <span className="text-base font-bold text-blue-900 dark:text-white">
              {formatARS(totalPresupuesto)}
            </span>
          </div>

          <button
            type="submit"
            disabled={savingInforme}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50 transition-colors"
          >
            <Save className="h-4 w-4" />
            {savingInforme
              ? 'Guardando...'
              : estadoAprobacion === 'en_espera'
              ? 'Actualizar presupuesto enviado'
              : 'Guardar y enviar a aprobación'}
          </button>
        </form>
      </div>

      {/* Accesos secundarios opcionales (Observaciones y Materiales) */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-700 p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setExtraTab(extraTab === 'observaciones' ? 'none' : 'observaciones')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              extraTab === 'observaciones'
                ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-400 text-blue-700 dark:text-blue-300'
                : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            Observaciones
          </button>
          <button
            type="button"
            onClick={() => setExtraTab(extraTab === 'materiales' ? 'none' : 'materiales')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
              extraTab === 'materiales'
                ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-400 text-blue-700 dark:text-blue-300'
                : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'
            }`}
          >
            <Package className="h-4 w-4" />
            Materiales
          </button>
        </div>

        {extraTab === 'observaciones' && (
          <ObservationsList taskId={task._id} currentUserId={userId} />
        )}
        {extraTab === 'materiales' && (
          <TaskMaterials
            taskId={task._id}
            userRole={userRole}
            userId={userId}
            taskTechnicians={task.tecnicos || []}
          />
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

export default TecnicoTaskView;
