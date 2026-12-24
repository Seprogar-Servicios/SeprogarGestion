import { getErrorMessage } from '../../utils/errorMessage';
import React, { useEffect, useState } from 'react';
import api from '../../config/api';
import { compressImageFile } from '../../utils/imageCompression';
import { showSuccess, showError } from '../../utils/toastUtils';
import { confirmAction } from '../../utils/confirmDialog';
import { preventEnterSubmit } from '../../utils/formGuards';
import { Package, Plus, Download, CheckCircle, XCircle, Clock, Eye, X, Trash, Edit2, Save } from 'lucide-react';
import type { MaterialTarea } from '../../types';
import { isAdminRole } from '../../utils/roles';

interface TaskMaterialsProps {
  taskId: string;
  userRole: string;
  userId: string;
  taskTechnicians: any[];
}

const TaskMaterials: React.FC<TaskMaterialsProps> = ({ taskId, userRole, userId, taskTechnicians }) => {
  const isAdmin = isAdminRole(userRole);
  const [materiales, setMateriales] = useState<MaterialTarea[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showComprobanteModal, setShowComprobanteModal] = useState(false);
  const [comprobanteUrl, setComprobanteUrl] = useState('');
  const [comprobanteType, setComprobanteType] = useState<'image' | 'pdf' | 'other'>('other');

  const [form, setForm] = useState({
    monto: '',
    nombre: '',
    observaciones: '',
    comprobante: null as File | null,
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    nombre: '',
    cantidad: '1',
    precio: '0',
    observaciones: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const startEdit = (material: MaterialTarea) => {
    setEditingId(material._id);
    setEditForm({
      nombre: material.nombre || '',
      cantidad: String(material.cantidad ?? 1),
      precio: String(material.precio ?? 0),
      observaciones: material.observaciones || '',
    });
  };

  const handleSaveEdit = async (materialId: string) => {
    const precioNum = parseFloat(editForm.precio);
    const cantidadNum = parseFloat(editForm.cantidad);
    if (Number.isNaN(precioNum) || precioNum < 0 || Number.isNaN(cantidadNum) || cantidadNum <= 0) {
      showError('Ingresá una cantidad y un precio válidos');
      return;
    }
    try {
      setSavingEdit(true);
      await api.put(`/tarea-materiales/tarea/${taskId}/material/${materialId}`, {
        nombre: editForm.nombre.trim() || 'Materiales',
        cantidad: cantidadNum,
        precio: precioNum,
        observaciones: editForm.observaciones,
      });
      showSuccess('Material actualizado y sincronizado con liquidación');
      setEditingId(null);
      fetchMateriales();
    } catch (error) {
      showError(getErrorMessage(error, 'Error al actualizar el material'));
    } finally {
      setSavingEdit(false);
    }
  };

  const isTecnicoAsignado = taskTechnicians?.some(
    (tec) => (typeof tec === 'object' ? tec._id : tec) === userId
  );

  const canAdd = isAdmin || (userRole === 'usuario' && isTecnicoAsignado);

  useEffect(() => {
    fetchMateriales();
  }, [taskId]);

  const fetchMateriales = async () => {
    try {
      setLoading(true);
      const response = await api.get(`/tarea-materiales/tarea/${taskId}`);
      setMateriales(response.data.data || []);
    } catch (error) {
      console.error('Error fetching materiales:', error);
      showError(getErrorMessage(error, 'Error al cargar materiales'));
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setForm({
      monto: '',
      nombre: '',
      observaciones: '',
      comprobante: null,
    });
  };

  const handleAddMaterial = async (e: React.FormEvent) => {
    e.preventDefault();

    const montoNum = parseFloat(form.monto);
    if (form.monto === '' || Number.isNaN(montoNum) || montoNum < 0) {
      showError('Ingresá un monto válido');
      return;
    }

    try {
      setSaving(true);
      const formData = new FormData();
      formData.append('monto', String(montoNum));
      if (form.nombre.trim()) {
        formData.append('nombre', form.nombre.trim());
      }
      if (form.observaciones.trim()) {
        formData.append('observaciones', form.observaciones.trim());
      }
      if (form.comprobante) {
        const optimized = await compressImageFile(form.comprobante);
        formData.append('comprobante', optimized);
      }

      await api.post(`/tarea-materiales/tarea/${taskId}/manual`, formData);

      showSuccess('Material agregado exitosamente');
      setShowAddModal(false);
      resetForm();
      fetchMateriales();
    } catch (error) {
      console.error('Error adding material:', error);
      showError(getErrorMessage(error, 'Error al agregar material'));
    } finally {
      setSaving(false);
    }
  };

  const handleValidarComprobante = async (materialId: string, estado: 'aprobado' | 'rechazado') => {
    try {
      await api.put(`/tarea-materiales/tarea/${taskId}/${materialId}/validar`, {
        estadoValidacion: estado,
      });
      showSuccess(`Comprobante ${estado} exitosamente`);
      fetchMateriales();
    } catch (error) {
      console.error('Error validating comprobante:', error);
      showError(getErrorMessage(error, 'Error al validar comprobante'));
    }
  };

  const handleViewComprobante = async (materialId: string, originalName: string) => {
    try {
      const response = await api.get(`/tarea-materiales/tarea/${taskId}/${materialId}/descargar`, {
        responseType: 'blob',
      });
      const blob = new Blob([response.data]);
      const url = window.URL.createObjectURL(blob);
      const ext = originalName.toLowerCase().split('.').pop();
      if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext || '')) {
        setComprobanteType('image');
      } else if (ext === 'pdf') {
        setComprobanteType('pdf');
      } else {
        setComprobanteType('other');
      }
      setComprobanteUrl(url);
      setShowComprobanteModal(true);
    } catch (error) {
      console.error('Error viewing comprobante:', error);
      showError(getErrorMessage(error, 'Error al visualizar comprobante'));
    }
  };

  const handleDownloadComprobante = async (materialId: string, originalName: string) => {
    try {
      const response = await api.get(`/tarea-materiales/tarea/${taskId}/${materialId}/descargar`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', originalName);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading comprobante:', error);
      showError(getErrorMessage(error, 'Error al descargar comprobante'));
    }
  };

  const handleDeleteMaterial = async (materialId: string, materialNombre: string) => {
    const confirmed = await confirmAction({
      title: 'Eliminar material',
      message: `¿Estás seguro de que querés eliminar "${materialNombre}" de esta tarea?`,
      confirmText: 'Eliminar',
    });
    if (!confirmed) return;

    try {
      await api.delete(`/tarea-materiales/tarea/${taskId}/${materialId}`);
      showSuccess('Material eliminado exitosamente');
      fetchMateriales();
    } catch (error) {
      console.error('Error deleting material:', error);
      showError(getErrorMessage(error, 'Error al eliminar material'));
    }
  };

  const totalMateriales = materiales.reduce(
    (sum, m) => sum + (Number(m.cantidad || 1) * Number(m.precio || 0)),
    0
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center">
            <Package className="h-5 w-5 mr-2 text-blue-600 dark:text-blue-400" />
            Materiales de la Tarea
          </h3>
          {materiales.length > 0 && (
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-0.5">
              Total registrado: <strong className="text-gray-900 dark:text-white">${totalMateriales.toLocaleString('es-AR')}</strong>
            </p>
          )}
        </div>
        {canAdd && (
          <button
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center px-3 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors text-sm"
          >
            <Plus className="h-4 w-4 mr-2" />
            Agregar Material
          </button>
        )}
      </div>

      {/* Materiales List */}
      {materiales.length === 0 ? (
        <div className="text-center py-8 text-gray-500 dark:text-gray-400">
          <Package className="h-12 w-12 mx-auto mb-2 text-gray-300 dark:text-gray-600" />
          <p>No hay materiales cargados en esta tarea</p>
        </div>
      ) : (
        <div className="space-y-3">
          {materiales.map((material) => {
            const montoItem = Number(material.cantidad || 1) * Number(material.precio || 0);
            const canDelete =
              isAdmin ||
              (userRole === 'usuario' &&
                material.agregadoPor === 'tecnico' &&
                (typeof material.tecnico === 'object'
                  ? material.tecnico?._id === userId
                  : material.tecnico === userId));

            return (
              <div
                key={material._id}
                className={`bg-white dark:bg-gray-800 rounded-lg shadow border ${
                  material.agregadoPor === 'admin'
                    ? 'border-blue-200 dark:border-blue-800'
                    : 'border-green-200 dark:border-green-800'
                } p-4`}
              >
                <div className="flex justify-between items-start gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium ${
                          material.agregadoPor === 'admin'
                            ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300'
                            : 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300'
                        }`}
                      >
                        {material.agregadoPor === 'admin' ? 'Admin' : 'Técnico'}
                      </span>
                      {material.agregadoPor === 'tecnico' && material.comprobante && (
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-medium ${
                            material.estadoValidacion === 'aprobado'
                              ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300'
                              : material.estadoValidacion === 'rechazado'
                              ? 'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300'
                              : 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300'
                          }`}
                        >
                          {material.estadoValidacion === 'aprobado' && <CheckCircle className="h-3 w-3 inline mr-1" />}
                          {material.estadoValidacion === 'rechazado' && <XCircle className="h-3 w-3 inline mr-1" />}
                          {material.estadoValidacion === 'pendiente' && <Clock className="h-3 w-3 inline mr-1" />}
                          {material.estadoValidacion}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h4 className="font-medium text-gray-900 dark:text-white">
                        {material.nombre || 'Materiales'}
                      </h4>
                      <span className="text-lg font-bold text-gray-900 dark:text-white">
                        ${montoItem.toLocaleString('es-AR')}
                      </span>
                    </div>

                    {material.descripcion && (
                      <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{material.descripcion}</p>
                    )}
                    {material.observaciones && (
                      <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                        Obs: {material.observaciones}
                      </p>
                    )}

                    {/* Comprobante */}
                    {material.comprobante && (
                      <div className="flex flex-wrap items-center gap-2 mt-3">
                        <button
                          type="button"
                          onClick={() => handleViewComprobante(material._id, material.comprobante!.originalName)}
                          className="inline-flex items-center px-2.5 py-1 text-xs bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded hover:bg-blue-100 dark:hover:bg-blue-900/50"
                        >
                          <Eye className="h-3.5 w-3.5 mr-1" />
                          Ver comprobante
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadComprobante(material._id, material.comprobante!.originalName)}
                          className="inline-flex items-center px-2.5 py-1 text-xs bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded hover:bg-gray-200 dark:hover:bg-gray-600"
                        >
                          <Download className="h-3.5 w-3.5 mr-1" />
                          Descargar
                        </button>
                        {isAdmin && material.estadoValidacion === 'pendiente' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleValidarComprobante(material._id, 'aprobado')}
                              className="inline-flex items-center px-2.5 py-1 text-xs bg-green-600 text-white rounded hover:bg-green-700"
                            >
                              <CheckCircle className="h-3.5 w-3.5 mr-1" />
                              Aprobar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleValidarComprobante(material._id, 'rechazado')}
                              className="inline-flex items-center px-2.5 py-1 text-xs bg-red-600 text-white rounded hover:bg-red-700"
                            >
                              <XCircle className="h-3.5 w-3.5 mr-1" />
                              Rechazar
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {canDelete && (
                    <div className="flex items-center gap-1 shrink-0">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => (editingId === material._id ? setEditingId(null) : startEdit(material))}
                          className="p-2 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-md transition-colors cursor-pointer"
                          title="Editar material"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteMaterial(material._id, material.nombre || 'Materiales')}
                        className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors cursor-pointer"
                        title="Eliminar material"
                      >
                        <Trash className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {isAdmin && editingId === material._id && (
                  <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-700 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <input
                      type="text"
                      value={editForm.nombre}
                      onChange={(e) => setEditForm({ ...editForm, nombre: e.target.value })}
                      placeholder="Nombre del material"
                      className="sm:col-span-2 px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    />
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={editForm.cantidad}
                      onChange={(e) => setEditForm({ ...editForm, cantidad: e.target.value })}
                      placeholder="Cant."
                      className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={editForm.precio}
                      onChange={(e) => setEditForm({ ...editForm, precio: e.target.value })}
                      placeholder="Precio ($)"
                      className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    />
                    <input
                      type="text"
                      value={editForm.observaciones}
                      onChange={(e) => setEditForm({ ...editForm, observaciones: e.target.value })}
                      placeholder="Observaciones (opcional)"
                      className="sm:col-span-2 px-3 py-1.5 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    />
                    <div className="sm:col-span-2 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 text-xs font-medium rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(material._id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60 cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingEdit ? 'Guardando...' : 'Guardar'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Agregar Material (solo monto + concepto opcional) */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4 bg-gray-900/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                Agregar Material
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  resetForm();
                }}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddMaterial} onKeyDown={preventEnterSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Monto ($) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.monto}
                  onChange={(e) => setForm({ ...form, monto: e.target.value })}
                  placeholder="Ej: 60000"
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  ¿Qué es? <span className="text-xs text-gray-400">(opcional)</span>
                </label>
                <input
                  type="text"
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                  placeholder="Ej: Caño termofusión, codos, llave de paso..."
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Comprobante / Factura <span className="text-xs text-gray-400">(opcional)</span>
                </label>
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf"
                  onChange={(e) => setForm({ ...form, comprobante: e.target.files?.[0] || null })}
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Observaciones <span className="text-xs text-gray-400">(opcional)</span>
                </label>
                <textarea
                  rows={2}
                  value={form.observaciones}
                  onChange={(e) => setForm({ ...form, observaciones: e.target.value })}
                  placeholder="Notas adicionales..."
                  className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    resetForm();
                  }}
                  className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 text-sm font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 text-sm font-medium"
                >
                  {saving ? 'Guardando...' : 'Agregar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Ver Comprobante */}
      {showComprobanteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/75 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Comprobante</h3>
              <button
                type="button"
                onClick={() => {
                  setShowComprobanteModal(false);
                  if (comprobanteUrl) window.URL.revokeObjectURL(comprobanteUrl);
                  setComprobanteUrl('');
                }}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-4 flex items-center justify-center">
              {comprobanteType === 'image' && (
                <img src={comprobanteUrl} alt="Comprobante" className="max-w-full max-h-[75vh] object-contain" />
              )}
              {comprobanteType === 'pdf' && (
                <iframe src={comprobanteUrl} title="Comprobante PDF" className="w-full h-[75vh] border-0" />
              )}
              {comprobanteType === 'other' && (
                <p className="text-gray-600 dark:text-gray-300">
                  No se puede previsualizar este tipo de archivo. Usá el botón Descargar.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TaskMaterials;
