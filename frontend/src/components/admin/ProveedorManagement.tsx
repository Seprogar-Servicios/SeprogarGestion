import { getErrorMessage } from '../../utils/errorMessage';
import { confirmAction } from '../../utils/confirmDialog';
import React, { useEffect, useMemo, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store';
import {
  fetchProveedores,
  createProveedor,
  updateProveedor,
  deleteProveedor,
} from '../../store/slices/proveedoresSlice';
import { Building2, Edit, Plus, Search, Trash2, X } from 'lucide-react';
import { showSuccess, showError } from '../../utils/toastUtils';
import type { Proveedor } from '../../types';
import AdminPageHeader from '../common/AdminPageHeader';
import SessionSortControls from '../common/SessionSortControls';
import { useSessionSort } from '../../hooks/useSessionSort';
import { preventEnterSubmit } from '../../utils/formGuards';
import ListaVistaToggle from '../common/ListaVistaToggle';
import { claseContenedorLista, useListaVista } from '../../hooks/useListaVista';

type ProveedorSortKey = 'nombre' | 'activo' | 'createdAt';

const ProveedorManagement: React.FC = () => {
  const dispatch = useAppDispatch();
  const { proveedores, loading } = useAppSelector((state) => state.proveedores);

  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editing, setEditing] = useState<Proveedor | null>(null);
  const [vistaLista, setVistaLista] = useListaVista('proveedores', 'tarjetas');
  const [formData, setFormData] = useState({
    nombre: '',
    descripcion: '',
    activo: true,
  });

  useEffect(() => {
    dispatch(fetchProveedores());
  }, [dispatch]);

  const resetForm = () => {
    setFormData({ nombre: '', descripcion: '', activo: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await dispatch(updateProveedor({ id: editing._id, data: formData })).unwrap();
        showSuccess('Proveedor actualizado');
      } else {
        await dispatch(createProveedor(formData)).unwrap();
        showSuccess('Proveedor creado');
      }
      await dispatch(fetchProveedores());
      setShowCreateModal(false);
      setEditing(null);
      resetForm();
    } catch (error) {
      console.error(error);
      showError(editing ? 'Error al actualizar proveedor' : 'Error al crear proveedor');
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await confirmAction({ title: 'Eliminar proveedor', message: '¿Eliminar este proveedor?', confirmText: 'Eliminar' }))) return;
    try {
      await dispatch(deleteProveedor(id)).unwrap();
      showSuccess('Proveedor eliminado');
    } catch (error) {
      console.error(error);
      showError(getErrorMessage(error, 'Error al eliminar proveedor'));
    }
  };

  const openEdit = (p: Proveedor) => {
    setEditing(p);
    setFormData({
      nombre: p.nombre,
      descripcion: p.descripcion || '',
      activo: p.activo !== false,
    });
    setShowCreateModal(true);
  };

  const filtered =
    proveedores?.filter(
      (p) =>
        p.nombre?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.descripcion?.toLowerCase().includes(searchTerm.toLowerCase())
    ) || [];

  const proveedorSortGetters = useMemo(
    () => ({
      nombre: (p: Proveedor) => p.nombre,
      activo: (p: Proveedor) => p.activo !== false,
      createdAt: (p: Proveedor) => p.createdAt,
    }),
    []
  );

  const {
    sortKey,
    sortDir,
    setSortKey,
    toggleDir,
    sortedItems: sortedProveedores,
  } = useSessionSort<Proveedor, ProveedorSortKey>({
    storageKey: 'sort.admin.proveedores',
    defaultKey: 'nombre',
    items: filtered,
    getters: proveedorSortGetters,
  });

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Gestión de Proveedores"
        description="Catálogo de proveedores para asignar en tareas"
        eyebrow="Administración"
        icon={<Building2 className="h-5 w-5" />}
        actions={
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              resetForm();
              setShowCreateModal(true);
            }}
            className="inline-flex items-center px-4 py-2.5 border border-transparent text-sm font-medium rounded-lg shadow-sm text-white bg-blue-600 hover:bg-blue-700 cursor-pointer"
          >
            <Plus className="h-4 w-4 mr-2" />
            Nuevo Proveedor
          </button>
        }
      />

      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-6">
        <div className="flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-1 w-full">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Buscar proveedores
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar por nombre..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="block w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              />
            </div>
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
        {loading
          ? [...Array(3)].map((_, i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-700"
              />
            ))
          : sortedProveedores.map((p) => vistaLista === 'compacta' ? (
              <div key={p._id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/40">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{p.nombre}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{p.descripcion || 'Sin descripción'}</p>
                </div>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${p.activo !== false ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}>
                  {p.activo !== false ? 'Activo' : 'Inactivo'}
                </span>
                <div className="flex gap-1 shrink-0">
                  <button type="button" onClick={() => openEdit(p)} className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg cursor-pointer" title="Editar">
                    <Edit className="h-4 w-4" />
                  </button>
                  <button type="button" onClick={() => handleDelete(p._id)} className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer" title="Eliminar">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div
                key={p._id}
                className={`relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${vistaLista === 'tarjetas' ? 'h-full' : ''}`}
              >
                <div className={`h-1 ${p.activo !== false ? 'bg-gradient-to-r from-emerald-500 to-teal-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">{p.nombre}</h3>
                      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 line-clamp-2">
                        {p.descripcion || 'Sin descripción'}
                      </p>
                      <span
                        className={`mt-3 inline-flex text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                          p.activo !== false
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {p.activo !== false ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>
                    <div className="flex gap-1 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="p-1.5 text-slate-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                        title="Editar"
                      >
                        <Edit className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p._id)}
                        className="p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                        title="Eliminar"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
      </div>

      {!loading && sortedProveedores.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 p-10 text-center">
          <Building2 className="mx-auto h-8 w-8 text-slate-400 mb-3" />
          <h3 className="text-lg font-medium text-slate-900 dark:text-white">
            {searchTerm ? 'No se encontraron proveedores' : 'No hay proveedores'}
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {searchTerm
              ? 'Probá con otro término de búsqueda.'
              : 'Creá el primero para usarlo en el alta de tareas.'}
          </p>
          <button
            type="button"
            onClick={() => {
              if (searchTerm) setSearchTerm('');
              else {
                setEditing(null);
                resetForm();
                setShowCreateModal(true);
              }
            }}
            className="mt-4 inline-flex items-center px-4 py-2 rounded-lg bg-blue-600 text-white text-sm cursor-pointer"
          >
            {searchTerm ? 'Limpiar búsqueda' : 'Nuevo proveedor'}
          </button>
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-6 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-2xl lg:max-w-3xl xl:max-w-4xl">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6 bg-gradient-to-r from-blue-600 to-blue-800 p-4 -mx-6 -mt-6 rounded-t-xl">
                <h3 className="text-xl font-bold text-white">
                  {editing ? 'Editar Proveedor' : 'Nuevo Proveedor'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditing(null);
                    resetForm();
                  }}
                  className="text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} onKeyDown={preventEnterSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Nombre *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.nombre}
                    onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                    placeholder="Texto libre (ej: IKE, VAITTY, Proveedor 24...)"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Descripción
                  </label>
                  <textarea
                    rows={3}
                    value={formData.descripcion}
                    onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer md:col-span-2">
                  <input
                    type="checkbox"
                    checked={formData.activo}
                    onChange={(e) => setFormData({ ...formData, activo: e.target.checked })}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  Activo (visible en el select de tareas)
                </label>
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateModal(false);
                      setEditing(null);
                      resetForm();
                    }}
                    className="px-4 py-2.5 text-sm rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2.5 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer"
                  >
                    {editing ? 'Actualizar' : 'Crear'}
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

export default ProveedorManagement;
