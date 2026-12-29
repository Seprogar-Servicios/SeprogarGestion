import { getErrorMessage } from '../../utils/errorMessage';
import { showSuccess, showError } from '../../utils/toastUtils';
import { confirmAction } from '../../utils/confirmDialog';
import React, { useEffect, useMemo, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store';
import {
  fetchMotivosPago,
  createMotivoPago,
  updateMotivoPago,
  deleteMotivoPago,
} from '../../store/slices/motivoPagoSlice';
import { Tag, Edit, Plus, Search, Trash2, X } from 'lucide-react';
import type { MotivoPago } from '../../types';
import EmptyCrudState from '../common/EmptyCrudState';
import AdminPageHeader from '../common/AdminPageHeader';
import SessionSortControls from '../common/SessionSortControls';
import { useSessionSort } from '../../hooks/useSessionSort';
import { preventEnterSubmit } from '../../utils/formGuards';
import ListaVistaToggle from '../common/ListaVistaToggle';
import { claseContenedorLista, useListaVista } from '../../hooks/useListaVista';

type MotivoSortKey = 'nombre' | 'activo' | 'createdAt';

type Props = { embedded?: boolean };

const MotivoPagoManagement: React.FC<Props> = ({ embedded = false }) => {
  const dispatch = useAppDispatch();
  const { motivos = [], loading } = useAppSelector((state) => state.motivoPago);

  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingMotivo, setEditingMotivo] = useState<MotivoPago | null>(null);
  const [vistaLista, setVistaLista] = useListaVista('motivos-pago', 'tarjetas');
  const [formData, setFormData] = useState({
    nombre: '',
    descripcion: '',
    activo: true,
  });

  useEffect(() => {
    dispatch(fetchMotivosPago());
  }, [dispatch]);

  const resetForm = () => {
    setFormData({ nombre: '', descripcion: '', activo: true });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await dispatch(createMotivoPago(formData)).unwrap();
      await dispatch(fetchMotivosPago());
      showSuccess('Motivo creado');
      setShowCreateModal(false);
      resetForm();
    } catch (error: any) {
      showError(getErrorMessage(error, 'Error al crear motivo'));
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMotivo) return;
    try {
      await dispatch(updateMotivoPago({ id: editingMotivo._id, data: formData })).unwrap();
      await dispatch(fetchMotivosPago());
      showSuccess('Motivo actualizado');
      setEditingMotivo(null);
      setShowCreateModal(false);
      resetForm();
    } catch (error: any) {
      showError(getErrorMessage(error, 'Error al actualizar motivo'));
    }
  };

  const handleDelete = async (motivoId: string) => {
    if (!(await confirmAction({ title: 'Eliminar motivo', message: '¿Eliminar este motivo de pago?', confirmText: 'Eliminar' }))) return;
    try {
      await dispatch(deleteMotivoPago(motivoId)).unwrap();
      showSuccess('Motivo eliminado');
    } catch (error: any) {
      showError(getErrorMessage(error, 'Error al eliminar motivo'));
    }
  };

  const openEditModal = (motivo: MotivoPago) => {
    setEditingMotivo(motivo);
    setFormData({
      nombre: motivo.nombre,
      descripcion: motivo.descripcion || '',
      activo: motivo.activo,
    });
    setShowCreateModal(true);
  };

  const filteredMotivos = (motivos || []).filter((motivo) => {
    if (!motivo) return false;
    const term = searchTerm.toLowerCase();
    return (
      motivo.nombre?.toLowerCase().includes(term) ||
      motivo.descripcion?.toLowerCase().includes(term)
    );
  });

  const motivoSortGetters = useMemo(
    () => ({
      nombre: (m: MotivoPago) => m.nombre,
      activo: (m: MotivoPago) => m.activo,
      createdAt: (m: MotivoPago) => m.createdAt,
    }),
    []
  );

  const {
    sortKey,
    sortDir,
    setSortKey,
    toggleDir,
    sortedItems: sortedMotivos,
  } = useSessionSort<MotivoPago, MotivoSortKey>({
    storageKey: 'sort.admin.motivosPago',
    defaultKey: 'nombre',
    items: filteredMotivos,
    getters: motivoSortGetters,
  });

  const createBtn = (
    <button
      data-sepi-target="motivos-create"
      onClick={() => {
        setEditingMotivo(null);
        resetForm();
        setShowCreateModal(true);
      }}
      className="inline-flex items-center px-4 py-2.5 text-sm font-medium rounded-lg text-white bg-blue-600 hover:bg-blue-700"
    >
      <Plus className="h-4 w-4 mr-2" />
      Nuevo motivo
    </button>
  );

  return (
    <div className="space-y-6">
      {!embedded ? (
        <AdminPageHeader
          title="Motivos de pago"
          description="Catálogo para clasificar pagos manuales (adelanto, pago extra, etc.)"
          eyebrow="Administración"
          icon={<Tag className="h-5 w-5" />}
          actions={createBtn}
        />
      ) : (
        <div className="flex justify-end">{createBtn}</div>
      )}

      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-none p-6">
        <div className="flex flex-col md:flex-row gap-4 items-end">
          <div className="relative flex-1 w-full max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por nombre o descripción..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="block w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
            />
          </div>
          <SessionSortControls
            options={[
              { value: 'nombre', label: 'Nombre' },
              { value: 'activo', label: 'Activo' },
              { value: 'createdAt', label: 'Fecha alta' },
            ]}
            sortKey={sortKey}
            sortDir={sortDir}
            onSortKeyChange={setSortKey}
            onToggleDir={toggleDir}
          />
          <ListaVistaToggle vista={vistaLista} onChange={setVistaLista} />
        </div>
      </div>

      <div className={claseContenedorLista(vistaLista)}>
        {loading ? (
          [...Array(3)].map((_, i) => (
            <div key={i} className="bg-white dark:bg-gray-800 rounded-xl p-5 animate-pulse h-40" />
          ))
        ) : sortedMotivos.length > 0 ? (
          sortedMotivos.map((motivo) => vistaLista === 'compacta' ? (
            <div key={motivo._id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/40">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{motivo.nombre}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{motivo.descripcion || 'Sin descripción'}</p>
              </div>
              <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${motivo.activo ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}>
                {motivo.activo ? 'Activo' : 'Inactivo'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => openEditModal(motivo)} className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg cursor-pointer" title="Editar">
                  <Edit className="h-4 w-4" />
                </button>
                <button onClick={() => handleDelete(motivo._id)} className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer" title="Eliminar">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div
              key={motivo._id}
              className={`relative overflow-hidden bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${vistaLista === 'tarjetas' ? 'h-full' : ''}`}
            >
              <div className={`h-1 ${motivo.activo ? 'bg-gradient-to-r from-indigo-500 via-blue-500 to-sky-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
              <div className="p-5">
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl flex-shrink-0">
                      <Tag className="h-4 w-4" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">{motivo.nombre}</h3>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => openEditModal(motivo)}
                      className="p-1.5 text-slate-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(motivo._id)}
                      className="p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 mb-3 line-clamp-2">
                  {motivo.descripcion || 'Sin descripción'}
                </p>
                <span
                  className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                    motivo.activo
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800'
                      : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-600'
                  }`}
                >
                  {motivo.activo ? 'Activo' : 'Inactivo'}
                </span>
              </div>
            </div>
          ))
        ) : (
          <EmptyCrudState
            title={searchTerm ? 'No se encontraron motivos' : 'No hay motivos registrados'}
            description={
              searchTerm
                ? 'Probá con otros términos de búsqueda.'
                : 'Todavía no hay motivos. Sepi puede guiarte para crear el primero.'
            }
            tutorialId="motivos"
            showTutorial={!searchTerm && !loading && (motivos || []).length === 0}
            icon={<Tag className="h-8 w-8" />}
            onCreateClick={() => {
              setEditingMotivo(null);
              resetForm();
              setShowCreateModal(true);
            }}
            createLabel="Nuevo motivo"
          />
        )}
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-6 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-2xl lg:max-w-3xl xl:max-w-4xl">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                  {editingMotivo ? 'Editar motivo' : 'Nuevo motivo'}
                </h3>
                <button
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditingMotivo(null);
                    resetForm();
                  }}
                >
                  <X className="h-5 w-5 text-gray-400" />
                </button>
              </div>
              <form onSubmit={editingMotivo ? handleUpdate : handleCreate} onKeyDown={preventEnterSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Nombre *</label>
                  <input
                    data-sepi-target="motivos-nombre"
                    type="text"
                    required
                    value={formData.nombre}
                    onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                    className="block w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    placeholder="ej: Adelanto"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Descripción</label>
                  <textarea
                    data-sepi-target="motivos-descripcion"
                    rows={3}
                    value={formData.descripcion}
                    onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
                    className="block w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>
                <label
                  data-sepi-target="motivos-activo"
                  className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 md:col-span-2"
                >
                  <input
                    type="checkbox"
                    checked={formData.activo}
                    onChange={(e) => setFormData({ ...formData, activo: e.target.checked })}
                    className="rounded border-gray-300"
                  />
                  Activo
                </label>
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateModal(false);
                      setEditingMotivo(null);
                      resetForm();
                    }}
                    className="px-4 py-2 text-sm rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200"
                  >
                    Cancelar
                  </button>
                  <button
                    data-sepi-target="motivos-guardar"
                    type="submit"
                    className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                  >
                    {editingMotivo ? 'Actualizar' : 'Crear'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MotivoPagoManagement;
