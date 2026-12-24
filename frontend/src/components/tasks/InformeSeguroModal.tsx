import React, { useEffect, useState } from 'react';
import { X, Save, FileDown, Camera, ShieldCheck, DollarSign } from 'lucide-react';
import type { Task } from '../../types';
import api from '../../config/api';
import { showError, showSuccess } from '../../utils/toastUtils';
import { confirmAction } from '../../utils/confirmDialog';
import { getErrorMessage } from '../../utils/errorMessage';
import InformeSeguroFotoThumb from './InformeSeguroFotoThumb';
import { compressImageFiles } from '../../utils/imageCompression';

interface InformeSeguroModalProps {
  task: Task;
  onClose: () => void;
  onUpdated: () => void;
}

const InformeSeguroModal: React.FC<InformeSeguroModalProps> = ({ task, onClose, onUpdated }) => {
  const [descripcionTrabajo, setDescripcionTrabajo] = useState(
    task.informeSeguro?.descripcionTrabajo || ''
  );
  const [presupuesto, setPresupuesto] = useState<string>(
    task.informeSeguro?.presupuesto ? String(task.informeSeguro.presupuesto) : ''
  );
  const [observacionesSeguro, setObservacionesSeguro] = useState(
    task.informeSeguro?.observacionesSeguro || ''
  );
  const [tipoResolucion, setTipoResolucion] = useState<'' | 'por_seguro' | 'visita'>(
    task.tipoResolucion || ''
  );
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [uploadingFotos, setUploadingFotos] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    setDescripcionTrabajo(task.informeSeguro?.descripcionTrabajo || '');
    setPresupuesto(task.informeSeguro?.presupuesto ? String(task.informeSeguro.presupuesto) : '');
    setObservacionesSeguro(task.informeSeguro?.observacionesSeguro || '');
    setTipoResolucion(task.tipoResolucion || '');
  }, [task]);

  const fotos = task.informeSeguro?.fotos || [];

  const saveChanges = async (): Promise<boolean> => {
    const monto = presupuesto.trim() === '' ? 0 : parseFloat(presupuesto);
    if (Number.isNaN(monto) || monto < 0) {
      showError('Ingresá un presupuesto válido');
      return false;
    }

    try {
      setSaving(true);
      await api.put(`/tareas/${task._id}/informe-seguro`, {
        descripcionTrabajo,
        presupuesto: monto,
        observacionesSeguro,
        tipoResolucion,
      });
      onUpdated();
      return true;
    } catch (error) {
      showError(getErrorMessage(error, 'Error al guardar cambios'));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    const ok = await saveChanges();
    if (ok) showSuccess('Informe para seguro actualizado');
  };

  const handleDownloadPdf = async () => {
    const ok = await saveChanges();
    if (!ok) return;

    try {
      setDownloading(true);
      const res = await api.get(`/tareas/${task._id}/informe-seguro/pdf`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `informe_seguro_${task.numero || task._id}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      showSuccess('PDF generado para enviar al seguro');
    } catch (error) {
      showError(getErrorMessage(error, 'Error al generar el PDF para el seguro'));
    } finally {
      setDownloading(false);
    }
  };

  const handleUploadFotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    try {
      setUploadingFotos(true);
      const optimized = await compressImageFiles(files);
      const fd = new FormData();
      optimized.forEach((file) => fd.append('fotos', file));
      await api.post(`/tareas/${task._id}/informe-seguro/fotos`, fd);
      showSuccess('Foto(s) agregada(s)');
      onUpdated();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al subir fotos'));
    } finally {
      setUploadingFotos(false);
      e.target.value = '';
    }
  };

  const handleDeleteFoto = async (filename: string) => {
    if (!(await confirmAction({ title: 'Eliminar foto', message: '¿Eliminar esta foto del informe?', confirmText: 'Eliminar' }))) return;
    try {
      await api.delete(`/tareas/${task._id}/informe-seguro/fotos/${encodeURIComponent(filename)}`);
      showSuccess('Foto eliminada');
      onUpdated();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al eliminar foto'));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/70 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              Informe y Presupuesto para el Seguro
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              Orden #{task.numero} · Revisá o modificá lo cargado por el técnico antes de generar el PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Resolución: Por seguro / Visita */}
          <div className="rounded-xl bg-gray-50 dark:bg-gray-900/40 border border-gray-200 dark:border-gray-700 p-4">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Resolución del seguro
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { value: '', label: 'Sin definir' },
                { value: 'por_seguro', label: 'Por seguro' },
                { value: 'visita', label: 'Visita' },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setTipoResolucion(opt.value as '' | 'por_seguro' | 'visita')}
                  className={`px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    tipoResolucion === opt.value
                      ? opt.value === 'por_seguro'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : opt.value === 'visita'
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
              Marcá <strong>Por seguro</strong> si el seguro aprueba el presupuesto, o <strong>Visita</strong> si no lo aprueba.
            </p>
          </div>

          {/* Presupuesto */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Presupuesto a enviar ($)
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <DollarSign className="h-4 w-4 text-gray-400" />
              </div>
              <input
                type="number"
                min="0"
                step="any"
                value={presupuesto}
                onChange={(e) => setPresupuesto(e.target.value)}
                placeholder="0"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm"
              />
            </div>
          </div>

          {/* Descripción */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Descripción de lo que se va a realizar
            </label>
            <textarea
              rows={4}
              value={descripcionTrabajo}
              onChange={(e) => setDescripcionTrabajo(e.target.value)}
              placeholder="Descripción del trabajo cargado por el técnico..."
              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 text-sm"
            />
          </div>

          {/* Observaciones adicionales */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Observaciones adicionales para el seguro <span className="text-xs text-gray-400">(opcional)</span>
            </label>
            <textarea
              rows={2}
              value={observacionesSeguro}
              onChange={(e) => setObservacionesSeguro(e.target.value)}
              placeholder="Aclaraciones extra que quieras incluir en el PDF..."
              className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 text-sm"
            />
          </div>

          {/* Fotos de evidencia */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Fotos de evidencia ({fotos.length})
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 text-xs font-medium hover:bg-gray-200 dark:hover:bg-gray-600 cursor-pointer">
                <Camera className="h-3.5 w-3.5" />
                {uploadingFotos ? 'Subiendo...' : 'Agregar fotos'}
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

            {fotos.length === 0 ? (
              <p className="text-xs text-gray-500 dark:text-gray-400 italic">
                El técnico aún no subió fotos de evidencia.
              </p>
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
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-end gap-3 bg-gray-50 dark:bg-gray-900/30">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            Cerrar
          </button>
          <button
            type="button"
            disabled={saving || downloading}
            onClick={handleSave}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
          <button
            type="button"
            disabled={saving || downloading}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
          >
            <FileDown className="h-4 w-4" />
            {downloading ? 'Generando PDF...' : 'Descargar PDF para Seguro'}
          </button>
        </div>
      </div>

      {previewPhoto && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 flex items-center justify-center p-4"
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

export default InformeSeguroModal;
