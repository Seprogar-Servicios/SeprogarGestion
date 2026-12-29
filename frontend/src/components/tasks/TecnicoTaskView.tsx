import React, { useEffect, useRef, useState } from 'react';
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
  Upload,
  Trash2,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import type { Task } from '../../types';
import api from '../../config/api';
import { showError, showSuccess } from '../../utils/toastUtils';
import { confirmAction } from '../../utils/confirmDialog';
import { getErrorMessage } from '../../utils/errorMessage';
import { compressImageFile, compressImageFiles } from '../../utils/imageCompression';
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
  reprogramada: 'Reprogramada',
  completada: 'Completada',
  cancelada: 'Cancelada',
};

const ESTADO_BADGE: Record<string, string> = {
  pendiente: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  'en progreso': 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  reprogramada: 'bg-orange-100 text-orange-900 dark:bg-orange-900/30 dark:text-orange-200',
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
  const [uploadingComprobante, setUploadingComprobante] = useState(false);
  const [deletingComprobante, setDeletingComprobante] = useState(false);
  const [uploadingFotos, setUploadingFotos] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState<Array<{ tempId: string; previewUrl: string; name: string }>>([]);
  const uploadQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingUrlsRef = useRef<Set<string>>(new Set());
  const [localFotos, setLocalFotos] = useState(task.informeSeguro?.fotos || []);

  useEffect(() => {
    const urls = pendingUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);
  const [updatingEstado, setUpdatingEstado] = useState(false);
  const [extraTab, setExtraTab] = useState<'none' | 'observaciones' | 'materiales'>('none');
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    setDescripcionTrabajo(task.informeSeguro?.descripcionTrabajo || '');
    setManoObra(task.informeSeguro?.manoObra ? String(task.informeSeguro.manoObra) : '');
    setMateriales(task.informeSeguro?.materiales ? String(task.informeSeguro.materiales) : '');
    setMaterialReal(task.informeSeguro?.materialReal ? String(task.informeSeguro.materialReal) : '');
    setLocalFotos(task.informeSeguro?.fotos || []);
  }, [
    task._id,
    task.informeSeguro?.descripcionTrabajo,
    task.informeSeguro?.manoObra,
    task.informeSeguro?.materiales,
    task.informeSeguro?.materialReal,
    task.informeSeguro?.fotos,
  ]);

  const fotos = localFotos;
  const estadoAprobacion = task.informeSeguro?.estadoAprobacion || '';
  const isCompletedLocked =
    task.estado === 'completada' && userRole !== 'admin' && userRole !== 'super_admin';
  const coberturaSeguro = Number(task.informeSeguro?.cobertura || 0);
  const excedenteSeguro = Number(task.informeSeguro?.excedente || 0);
  const comprobanteMat = task.informeSeguro?.comprobanteMaterialReal?.filename
    ? task.informeSeguro.comprobanteMaterialReal
    : null;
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
    if (val > 0 && !comprobanteMat) {
      showError('Cargá primero la factura o PDF del material real; sin comprobante se desestima.');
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

  const handleUploadComprobante = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingComprobante(true);
      const optimized = await compressImageFile(file);
      const fd = new FormData();
      fd.append('comprobante', optimized);
      await api.post(`/tareas/${task._id}/informe-seguro/comprobante-material-real`, fd);
      showSuccess('Factura/PDF cargada correctamente');
      onTaskUpdated();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al subir la factura o PDF'));
    } finally {
      setUploadingComprobante(false);
      e.target.value = '';
    }
  };

  const handleOpenComprobante = async () => {
    try {
      const res = await api.get(`/tareas/${task._id}/informe-seguro/comprobante-material-real`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      showError(getErrorMessage(error, 'No se pudo abrir el comprobante'));
    }
  };

  const handleDeleteComprobante = async () => {
    try {
      setDeletingComprobante(true);
      await api.delete(`/tareas/${task._id}/informe-seguro/comprobante-material-real`);
      setMaterialReal('');
      showSuccess('Comprobante eliminado y material real desestimado ($0)');
      onTaskUpdated();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al eliminar el comprobante'));
    } finally {
      setDeletingComprobante(false);
    }
  };

  const handleUploadFotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    // Limpiar el input enseguida para permitir sacar o agregar otra foto inmediatamente sin esperar
    e.target.value = '';
    if (files.length === 0) return;

    const batchItems = files.map((file, idx) => {
      const previewUrl = URL.createObjectURL(file);
      pendingUrlsRef.current.add(previewUrl);
      return {
        tempId: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
        previewUrl,
        name: file.name || `foto-${idx + 1}.jpg`,
        file,
      };
    });

    // Mostrar previsualización instantánea en la grilla
    setPendingPhotos((prev) => [
      ...prev,
      ...batchItems.map(({ tempId, previewUrl, name }) => ({ tempId, previewUrl, name })),
    ]);
    setUploadingFotos(true);

    // Encolar subida en segundo plano para que el técnico pueda sumar más fotos sin esperar
    uploadQueueRef.current = uploadQueueRef.current
      .then(async () => {
        try {
          const optimized = await compressImageFiles(
            batchItems.map((b) => b.file),
            { maxDimension: 1280, quality: 0.78 }
          );
          const fd = new FormData();
          optimized.forEach((file) => fd.append('fotos', file));
          const res = await api.post(`/tareas/${task._id}/informe-seguro/fotos`, fd);
          const updatedFotos = res.data?.data?.informeSeguro?.fotos;
          if (Array.isArray(updatedFotos)) {
            setLocalFotos(updatedFotos);
          } else {
            onTaskUpdated();
          }
          showSuccess(optimized.length > 1 ? `${optimized.length} fotos subidas` : 'Foto subida');
        } catch (error) {
          showError(getErrorMessage(error, 'Error al subir fotos'));
        } finally {
          const ids = new Set(batchItems.map((b) => b.tempId));
          batchItems.forEach((b) => {
            URL.revokeObjectURL(b.previewUrl);
            pendingUrlsRef.current.delete(b.previewUrl);
          });
          setPendingPhotos((prev) => {
            const next = prev.filter((p) => !ids.has(p.tempId));
            if (next.length === 0) setUploadingFotos(false);
            return next;
          });
        }
      });
  };

  const handleDeleteFoto = async (filename: string) => {
    if (!(await confirmAction({ title: 'Eliminar foto', message: '¿Eliminar esta foto?', confirmText: 'Eliminar' }))) return;
    try {
      const res = await api.delete(`/tareas/${task._id}/informe-seguro/fotos/${encodeURIComponent(filename)}`);
      const updatedFotos = res.data?.data?.informeSeguro?.fotos;
      if (Array.isArray(updatedFotos)) {
        setLocalFotos(updatedFotos);
      } else {
        onTaskUpdated();
      }
      showSuccess('Foto eliminada');
    } catch (error) {
      showError(getErrorMessage(error, 'Error al eliminar foto'));
    }
  };

  const handleQuickEstado = async (nuevoEstado: 'en progreso' | 'completada') => {
    if (nuevoEstado === 'completada') {
      const sinFotos = fotos.length === 0;
      const sinDesc = !descripcionTrabajo.trim();
      const aviso =
        sinFotos || sinDesc
          ? `Todavía no cargaste ${[sinFotos ? 'fotos de evidencia' : '', sinDesc ? 'descripción del trabajo' : ''].filter(Boolean).join(' ni ')}. `
          : '';
      const confirmed = await confirmAction({
        title: '¿Completar tarea?',
        message: `${aviso}Una vez marcada como completada quedará bloqueada y solo podrás cargar o modificar el Material Real.`,
        confirmText: 'Sí, completar',
        cancelText: 'Cancelar',
      });
      if (!confirmed) return;
    }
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
      <div className="relative shrink-0 overflow-hidden rounded-2xl p-4 sm:p-5 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md">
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

      {(task.estado === 'cancelada' || task.estado === 'reprogramada') && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            task.estado === 'cancelada'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-900/25 dark:text-red-200'
              : 'border-orange-200 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-900/25 dark:text-orange-100'
          }`}
        >
          {task.estado === 'cancelada'
            ? 'Esta tarea está cancelada.'
            : 'Esta tarea fue reprogramada: cambió la fecha de ejecución.'}
        </div>
      )}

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

          {/* Acciones rápidas de estado: primero Iniciar; Completar solo cuando ya está en progreso y con confirmación */}
          {(task.estado === 'pendiente' || task.estado === 'reprogramada' || task.estado === 'en progreso') && (
            <div className="flex gap-2 w-full sm:w-auto">
              {task.estado === 'pendiente' || task.estado === 'reprogramada' ? (
                <button
                  type="button"
                  disabled={updatingEstado}
                  onClick={() => handleQuickEstado('en progreso')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-5 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 active:scale-[0.99] disabled:opacity-50"
                >
                  <PlayCircle className="h-4 w-4" />
                  {updatingEstado ? 'Iniciando...' : 'Iniciar tarea'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={updatingEstado}
                  onClick={() => handleQuickEstado('completada')}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {updatingEstado ? 'Completando...' : 'Completar tarea'}
                </button>
              )}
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
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-300 dark:border-emerald-700 p-4 text-sm text-emerald-900 dark:text-emerald-200 space-y-3">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <div>
              <p className="font-semibold">Aceptado por el seguro</p>
              <p className="text-xs opacity-90">
                Podés realizar el trabajo y cargar abajo el Material real gastado con su factura o PDF.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
            <div className="rounded-xl bg-white/80 dark:bg-gray-800/70 border border-emerald-200 dark:border-emerald-800 px-3 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                Cobertura
              </p>
              <p className="text-base sm:text-lg font-bold text-gray-900 dark:text-white mt-0.5">
                {formatARS(coberturaSeguro)}
              </p>
            </div>
            <div className="rounded-xl bg-white/80 dark:bg-gray-800/70 border border-amber-200 dark:border-amber-800 px-3 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-amber-700 dark:text-amber-400">
                Excedente
              </p>
              <p className="text-base sm:text-lg font-bold text-gray-900 dark:text-white mt-0.5">
                {formatARS(excedenteSeguro)}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1 rounded-xl bg-white/80 dark:bg-gray-800/70 border border-blue-200 dark:border-blue-800 px-3 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-blue-700 dark:text-blue-400">
                Total aprobado
              </p>
              <p className="text-base sm:text-lg font-bold text-gray-900 dark:text-white mt-0.5">
                {formatARS(coberturaSeguro + excedenteSeguro)}
              </p>
            </div>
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
          className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border-2 border-emerald-300 dark:border-emerald-700 p-4 sm:p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <Package className="h-5 w-5 text-emerald-600" />
              Cargar Material Real gastado
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Ingresá el monto real que gastaste en materiales y adjuntá la factura (foto o PDF).
            </p>
          </div>

          {/* Comprobante obligatorio (factura o PDF) */}
          <div className="rounded-xl border border-dashed border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-900/10 p-3.5 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-gray-900 dark:text-white">
                  Factura o comprobante (Foto / PDF) <span className="text-red-500">*</span>
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Obligatorio: si no se carga la factura o PDF, el material real se desestima ($0).
                </p>
              </div>
              <label className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 active:scale-[0.99] cursor-pointer shrink-0">
                <Upload className="h-4 w-4" />
                {uploadingComprobante
                  ? 'Subiendo...'
                  : comprobanteMat
                  ? 'Reemplazar factura/PDF'
                  : 'Subir factura o PDF'}
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  disabled={uploadingComprobante}
                  onChange={handleUploadComprobante}
                  className="hidden"
                />
              </label>
            </div>

            {comprobanteMat ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-gray-800 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span className="font-medium text-gray-800 dark:text-gray-200 truncate">
                    {comprobanteMat.originalName || comprobanteMat.filename}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleOpenComprobante}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Ver
                  </button>
                  <button
                    type="button"
                    disabled={deletingComprobante}
                    onClick={handleDeleteComprobante}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 font-semibold hover:bg-red-100 dark:hover:bg-red-900/50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deletingComprobante ? 'Quitando...' : 'Quitar'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Todavía no cargaste factura/PDF. Sin comprobante el material real queda desestimado.</span>
              </div>
            )}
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
              disabled={savingMaterialReal || (parseFloat(materialReal) > 0 && !comprobanteMat)}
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
            {isCompletedLocked
              ? 'La tarea está completada (solo lectura). Únicamente podés cargar o modificar el Material Real arriba.'
              : 'Cargá las fotos, la descripción del trabajo, mano de obra y materiales para enviar a aprobación.'}
          </p>
        </div>

        {/* Fotos */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Fotos de evidencia ({fotos.length}{pendingPhotos.length > 0 ? ` + ${pendingPhotos.length} subiendo` : ''})
            </label>
            {!isCompletedLocked && (
              <div className="grid grid-cols-2 sm:flex gap-2">
                <label className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 active:scale-[0.99] cursor-pointer">
                  <Camera className="h-4 w-4" />
                  {uploadingFotos ? 'Sumar foto' : 'Sacar foto'}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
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
                    onChange={handleUploadFotos}
                    className="hidden"
                  />
                </label>
              </div>
            )}
          </div>

          {fotos.length === 0 && pendingPhotos.length === 0 ? (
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
                  canDelete={!isCompletedLocked}
                  onDelete={handleDeleteFoto}
                  onPreview={(url, title) => setPreviewPhoto({ url, title })}
                />
              ))}
              {pendingPhotos.map((p) => (
                <div
                  key={p.tempId}
                  className="relative aspect-square rounded-lg overflow-hidden border-2 border-blue-400 dark:border-blue-500 bg-gray-100 dark:bg-gray-900"
                >
                  <img
                    src={p.previewUrl}
                    alt={p.name}
                    className="w-full h-full object-cover opacity-75"
                  />
                  <div className="absolute inset-0 bg-gray-900/35 flex items-center justify-center">
                    <span className="px-2 py-1 rounded-md bg-gray-900/80 text-white text-[11px] font-semibold animate-pulse">
                      Subiendo...
                    </span>
                  </div>
                </div>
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
              disabled={isCompletedLocked}
              placeholder="Detallá el diagnóstico y el trabajo a realizar..."
              className="w-full rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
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
                  disabled={isCompletedLocked}
                  placeholder="Ej: 90000"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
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
                  disabled={isCompletedLocked}
                  placeholder="Ej: 60000"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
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

          {!isCompletedLocked && (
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
          )}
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
