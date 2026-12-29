import { getErrorMessage } from '../../utils/errorMessage';
import React, { useEffect, useMemo, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchMaterials, createMaterial, updateMaterial, deleteMaterial } from '../../store/slices/materialsSlice';
import { fetchCategoriasMateriales, createCategoriaMaterial } from '../../store/slices/categoriaMaterialSlice';
import {
  Package,
  Plus,
  Search,
  Edit,
  Trash2,
  DollarSign,
  Hash,
  X,
  FolderOpen,
  Download,
  Upload,
} from 'lucide-react';
import type { Material } from '../../types';
import { toast } from 'react-toastify';
import EmptyCrudState from '../common/EmptyCrudState';
import AdminPageHeader from '../common/AdminPageHeader';
import SessionSortControls from '../common/SessionSortControls';
import { useSessionSort } from '../../hooks/useSessionSort';
import { preventEnterSubmit } from '../../utils/formGuards';
import { showSuccess, showError } from '../../utils/toastUtils';
import ListaVistaToggle from '../common/ListaVistaToggle';
import { claseContenedorLista, useListaVista } from '../../hooks/useListaVista';

type MaterialSortKey = 'nombre' | 'codigo' | 'precio' | 'categoria' | 'createdAt';

type Props = { embedded?: boolean };

const MaterialManagement: React.FC<Props> = ({ embedded = false }) => {
  const dispatch = useAppDispatch();
  const { materials = [], loading } = useAppSelector((state) => state.materials);
  const { categorias } = useAppSelector((state) => state.categoriaMaterial);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [vistaLista, setVistaLista] = useListaVista('materiales', 'tarjetas');

  const [formData, setFormData] = useState({
    nombre: '',
    descripcion: '',
    cantidad: '',
    unidad: '',
    precio: 0,
    categoria: '',
    codigo: ''
  });

  useEffect(() => {
    dispatch(fetchMaterials());
    dispatch(fetchCategoriasMateriales());
  }, [dispatch]);

  const handleCreateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const materialData = {
        ...formData,
        categoria: formData.categoria || undefined
      };
      await dispatch(createMaterial(materialData)).unwrap();
      setShowCreateModal(false);
      resetForm();
    } catch (error) {
      console.error('Error creating material:', error);
      showError(getErrorMessage(error, 'Error al crear el material'));
      showError(getErrorMessage(error, 'Error al crear el material'));
    }
  };

  const handleUpdateMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaterial) return;

    try {
      const materialData = {
        ...formData,
        categoria: formData.categoria || undefined
      };
      await dispatch(updateMaterial({ id: editingMaterial._id, data: materialData })).unwrap();
      setEditingMaterial(null);
      setShowCreateModal(false);
      resetForm();

      showSuccess('Material actualizado correctamente');
    } catch (error) {
      console.error('Error updating material:', error);
      showError(getErrorMessage(error, 'Error al actualizar el material'));
    }
  };

  const handleExportMaterials = () => {
    const headers = ['Nombre', 'Descripción', 'Cantidad', 'Unidad', 'Precio', 'Código', 'Categoría'];
    const rows = materials.map(material => [
      material.nombre,
      material.descripcion || '',
      material.cantidad,
      material.unidad,
      material.precio || 0,
      material.codigo || '',
      typeof material.categoria === 'string' ? '' : material.categoria?.nombre || ''
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'materiales.csv');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadTemplate = async () => {
    const { default: ExcelJS } = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Plantilla');
    
    const headers = ['Nombre', 'Descripción', 'Cantidad', 'Unidad', 'Precio', 'Código', 'Categoría'];
    
    // Agregar encabezados
    const headerRow = worksheet.addRow(headers);
    
    // Configurar ancho de columnas
    worksheet.getColumn(1).width = 20; // Nombre
    worksheet.getColumn(2).width = 30; // Descripción
    worksheet.getColumn(3).width = 10; // Cantidad
    worksheet.getColumn(4).width = 10; // Unidad
    worksheet.getColumn(5).width = 10; // Precio
    worksheet.getColumn(6).width = 15; // Código
    worksheet.getColumn(7).width = 20; // Categoría
    
    // Aplicar estilos a la fila de encabezados
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFF9500' }
      };
      cell.font = {
        bold: true,
        color: { argb: 'FFFFFFFF' }
      };
      cell.alignment = {
        horizontal: 'center'
      };
    });
    
    // Generar buffer y descargar
    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'plantilla_materiales.xlsx');
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleImportMaterials = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const data = event.target?.result;
        let rows: any[] = [];

        // Detectar si es Excel o CSV
        if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
          const { default: ExcelJS } = await import('exceljs');
          const workbook = new ExcelJS.Workbook();
          await workbook.xlsx.load(data as ArrayBuffer);
          const worksheet = workbook.worksheets[0];
          rows = [];
          worksheet.eachRow((row) => {
            const values = row.values as any[];
            rows.push(values.slice(1)); // ExcelJS incluye índice de fila como primer elemento
          });
        } else {
          // CSV
          const text = data as string;
          rows = text.split('\n').map(line => line.split(',').map(v => v.trim().replace(/"/g, '')));
        }

        let successCount = 0;
        let updateCount = 0;
        let errorCount = 0;
        let categoriaCreadaCount = 0;

        // Procesar cada fila (saltando el encabezado)
        for (let i = 1; i < rows.length; i++) {
          const row = rows[i];
          if (!row || row.length === 0 || (row.length === 1 && row[0] === '')) continue;

          const materialData: Partial<Material> = {
            nombre: row[0] || '',
            descripcion: row[1] || '',
            cantidad: String(row[2] || ''),
            unidad: row[3] || '',
            precio: parseFloat(row[4]) || 0,
            codigo: row[5] || '',
          };

          // Validar campos obligatorios
          if (!materialData.nombre || !materialData.cantidad || !materialData.unidad) {
            errorCount++;
            continue;
          }

          // Buscar o crear categoría
          if (row[6]) {
            let categoria = categorias.find(cat => cat.nombre.toLowerCase() === row[6].toLowerCase());
            if (!categoria) {
              // Crear categoría automáticamente
              try {
                const nuevaCategoria = await dispatch(createCategoriaMaterial({
                  nombre: row[6],
                  descripcion: `Categoría creada automáticamente al importar materiales`
                })).unwrap();
                categoria = nuevaCategoria;
                categoriaCreadaCount++;
                // Actualizar la lista de categorías
                await dispatch(fetchCategoriasMateriales());
              } catch (error) {
                console.error('Error creating categoria:', error);
      showError(getErrorMessage(error, 'Error al crear la categoría'));
      showError(getErrorMessage(error, 'Error al crear la categoría'));
              }
            }
            if (categoria) {
              materialData.categoria = categoria._id;
            }
          }

          // Verificar si el material ya existe (por código o nombre)
          const existingMaterial = materials.find(m => 
            (m.codigo && m.codigo === materialData.codigo) || 
            m.nombre.toLowerCase() === materialData.nombre?.toLowerCase()
          );

          try {
            if (existingMaterial) {
              // Actualizar material existente
              await dispatch(updateMaterial({ 
                id: existingMaterial._id, 
                data: materialData 
              })).unwrap();
              updateCount++;
            } else {
              // Crear nuevo material
              await dispatch(createMaterial(materialData)).unwrap();
              successCount++;
            }
          } catch (error) {
            errorCount++;
          }
        }

        showSuccess(
          `Importación: ${successCount} creados, ${updateCount} actualizados, ${categoriaCreadaCount} categorías, ${errorCount} errores`
        );

        await dispatch(fetchMaterials());
      } catch (error) {
        console.error('Error processing file:', error);
        showError(getErrorMessage(error, 'Error al procesar el archivo. Por favor, verifica el formato.'));
      }
    };

    if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file);
    }
  };

  const handleDeleteMaterial = async (materialId: string) => {
    const CustomToast = ({ closeToast }: { closeToast?: () => void }) => (
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden w-full">
        <div className="p-6">
          <div className="flex items-start">
            <div className="flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400">
              <Trash2 className="h-6 w-6" />
            </div>
            <div className="ml-4">
              <h3 className="text-lg font-medium text-gray-900 dark:text-white">
                Eliminar material
              </h3>
              <div className="mt-2">
                <p className="text-sm text-gray-600 dark:text-gray-300">
                  ¿Estás seguro de que deseas eliminar este material? Esta
                  acción no se puede deshacer.
                </p>
              </div>
            </div>
          </div>
          <div className="mt-6 flex justify-end space-x-3">
            <button
              type="button"
              onClick={closeToast}
              className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm hover:bg-gray-50 dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors duration-150"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={async () => {
                closeToast?.();
                try {
                  await dispatch(deleteMaterial(materialId)).unwrap();
                  await dispatch(fetchMaterials());
                } catch (error) {
                  console.error('Error deleting material:', error);
      showError(getErrorMessage(error, 'Error al eliminar el material'));
      showError(getErrorMessage(error, 'Error al eliminar el material'));
                }
              }}
              className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 transition-colors duration-150"
            >
              Eliminar
            </button>
          </div>
        </div>
      </div>
    );

    toast(<CustomToast />, {
      position: "top-center",
      autoClose: false,
      closeButton: false,
      closeOnClick: false,
      draggable: false,
      className: '!bg-transparent !p-0 !shadow-none',
      bodyClassName: '!p-0',
    });
  };

  const resetForm = () => {
    setFormData({
      nombre: '',
      descripcion: '',
      cantidad: '',
      unidad: '',
      precio: 0,
      categoria: '',
      codigo: ''
    });
  };

  const openEditModal = (material: Material) => {
    setEditingMaterial(material);
    setFormData({
      nombre: material.nombre,
      descripcion: material.descripcion || '',
      cantidad: material.cantidad || '',
      unidad: material.unidad,
      precio: material.precio || 0,
      categoria: typeof material.categoria === 'string' ? material.categoria : material.categoria?._id || '',
      codigo: material.codigo || ''
    });
    setShowCreateModal(true);
  };

  const filteredMaterials = materials.filter(material =>
    material.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
    material.descripcion?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    material.unidad.toLowerCase().includes(searchTerm.toLowerCase()) ||
    material.codigo?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const materialSortGetters = useMemo(
    () => ({
      nombre: (m: Material) => m.nombre,
      codigo: (m: Material) => m.codigo || '',
      precio: (m: Material) => m.precio ?? 0,
      categoria: (m: Material) =>
        typeof m.categoria === 'string' ? m.categoria : m.categoria?.nombre || '',
      createdAt: (m: Material) => m.createdAt,
    }),
    []
  );

  const {
    sortKey,
    sortDir,
    setSortKey,
    toggleDir,
    sortedItems: sortedMaterials,
  } = useSessionSort<Material, MaterialSortKey>({
    storageKey: 'sort.admin.materials',
    defaultKey: 'nombre',
    items: filteredMaterials,
    getters: materialSortGetters,
  });

  const headerActions = (
          <>
            <button
              onClick={handleDownloadTemplate}
              className="inline-flex items-center px-4 py-2.5 border border-gray-300 dark:border-gray-600 text-sm font-medium rounded-lg shadow-sm text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all duration-200 cursor-pointer"
              title="Descargar plantilla"
            >
              <Download className="h-4 w-4 mr-2" />
              Plantilla
            </button>
            <button
              onClick={handleExportMaterials}
              className="inline-flex items-center px-4 py-2.5 border border-gray-300 dark:border-gray-600 text-sm font-medium rounded-lg shadow-sm text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all duration-200 cursor-pointer"
              title="Exportar materiales"
            >
              <Download className="h-4 w-4 mr-2" />
              Exportar
            </button>
            <label
              className="inline-flex items-center px-4 py-2.5 border border-gray-300 dark:border-gray-600 text-sm font-medium rounded-lg shadow-sm text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all duration-200 cursor-pointer"
              title="Importar materiales"
            >
              <Upload className="h-4 w-4 mr-2" />
              Importar
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleImportMaterials}
                className="hidden"
              />
            </label>
            <button
              data-sepi-target="materiales-create"
              onClick={() => {
                setEditingMaterial(null);
                resetForm();
                setShowCreateModal(true);
              }}
              className="inline-flex items-center px-4 py-2.5 border border-transparent text-sm font-medium rounded-lg shadow-sm text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all duration-200 cursor-pointer"
            >
              <Plus className="h-4 w-4 mr-2" />
              Nuevo Material
            </button>
          </>
  );

  return (
    <div className="space-y-6">
      {!embedded ? (
        <AdminPageHeader
          title="Gestión de Materiales"
          description="Administra el inventario de materiales del sistema"
          eyebrow="Administración"
          icon={<Package className="h-5 w-5" />}
          actions={headerActions}
        />
      ) : (
        <div className="flex flex-wrap justify-end gap-2">{headerActions}</div>
      )}

      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-none p-6">
        <div className="flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-1 w-full">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Buscar materiales
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-gray-400" />
              </div>
              <input
                type="text"
                placeholder="Buscar por nombre, descripción o unidad..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="block w-full pl-10 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200"
              />
            </div>
          </div>
          <SessionSortControls
            options={[
              { value: 'nombre', label: 'Nombre' },
              { value: 'codigo', label: 'Código' },
              { value: 'precio', label: 'Precio' },
              { value: 'categoria', label: 'Categoría' },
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

      {/* Materials Grid */}
      <div className={claseContenedorLista(vistaLista)}>
        {loading ? (
          [...Array(6)].map((_, i) => (
            <div key={i} className="bg-white dark:bg-gray-800 rounded-xl shadow-md overflow-hidden border border-gray-200 dark:border-gray-700">
              <div className="px-5 py-4 border-b border-gray-100 dark:border-gray-700 bg-blue-50 dark:bg-blue-900/20">
                <div className="animate-pulse h-6 w-3/4 bg-gray-200 dark:bg-gray-600 rounded"></div>
              </div>
              <div className="p-5">
                <div className="animate-pulse h-4 w-full bg-gray-200 dark:bg-gray-700 rounded mb-3"></div>
                <div className="animate-pulse h-3 w-2/3 bg-gray-200 dark:bg-gray-700 rounded"></div>
              </div>
            </div>
          ))
        ) : sortedMaterials.length > 0 ? (
          sortedMaterials.map((material) => vistaLista === 'compacta' ? (
            <div key={material._id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/40">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{material.nombre}</p>
                  {material.codigo && (
                    <span className="text-[11px] font-mono font-semibold text-blue-700 dark:text-blue-300 whitespace-nowrap">{material.codigo}</span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {material.cantidad} {material.unidad}
                  {material.precio && material.precio > 0 ? ` · $${material.precio.toFixed(2)}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => openEditModal(material)} className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg cursor-pointer" title="Editar material">
                  <Edit className="h-4 w-4" />
                </button>
                <button onClick={() => handleDeleteMaterial(material._id)} className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer" title="Eliminar material">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : (
            <div
              key={material._id}
              className={`relative overflow-hidden bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${vistaLista === 'tarjetas' ? 'h-full' : ''}`}
            >
              <div className="h-1 bg-gradient-to-r from-blue-500 via-sky-500 to-indigo-500" />
              <div className="p-5">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl flex-shrink-0">
                      <Package className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                        {material.nombre}
                      </h3>
                      {material.codigo && (
                        <span className="inline-block mt-0.5 text-[11px] font-mono font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 px-2 py-0.5 rounded-md">
                          {material.codigo}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      onClick={() => openEditModal(material)}
                      className="p-1.5 text-slate-400 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-lg hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                      title="Editar material"
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteMaterial(material._id)}
                      className="p-1.5 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 rounded-lg hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                      title="Eliminar material"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {material.descripcion ? (
                  <p className="text-slate-600 dark:text-slate-300 text-sm mb-4 line-clamp-2">
                    {material.descripcion}
                  </p>
                ) : (
                  <p className="text-slate-400 dark:text-slate-500 text-sm italic mb-4">
                    Sin descripción
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2 text-xs mb-4">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-900/40 px-3 py-2">
                    <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <Hash className="h-3.5 w-3.5" /> Cantidad
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white mt-0.5 block">
                      {material.cantidad} {material.unidad}
                    </span>
                  </div>

                  {material.precio && material.precio > 0 ? (
                    <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-900/20 px-3 py-2">
                      <span className="flex items-center gap-1 text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
                        <DollarSign className="h-3.5 w-3.5" /> Precio
                      </span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 block">
                        ${material.precio.toFixed(2)}
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-900/40 px-3 py-2">
                      <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <DollarSign className="h-3.5 w-3.5" /> Precio
                      </span>
                      <span className="font-medium text-slate-400 mt-0.5 block">—</span>
                    </div>
                  )}
                </div>
                
                <div className="pt-3 mt-4 border-t border-gray-100 dark:border-gray-700">
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    <span className="font-medium">Actualizado:</span>{' '}
                    {new Date(material.updatedAt).toLocaleDateString('es-AR', {
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })}
                  </p>
                </div>
              </div>
            </div>
          ))
        ) : null}
      </div>

      {sortedMaterials.length === 0 && !loading && (
        <EmptyCrudState
          title={searchTerm ? 'No se encontraron materiales' : 'No hay materiales registrados'}
          description={
            searchTerm
              ? 'No hay materiales que coincidan con tu búsqueda.'
              : 'Creá el primer material o pedile a Sepi un tutorial del catálogo.'
          }
          tutorialId="materiales"
          showTutorial={!searchTerm && (materials || []).length === 0}
          icon={<Package className="h-8 w-8" />}
          onCreateClick={() => {
            if (searchTerm) setSearchTerm('');
            else {
              setEditingMaterial(null);
              setShowCreateModal(true);
            }
          }}
          createLabel={searchTerm ? 'Limpiar búsqueda' : 'Nuevo material'}
        />
      )}

      {/* Create/Edit Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-6 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-2xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6 bg-gradient-to-r from-blue-600 to-blue-800 p-4 -mx-6 -mt-6 rounded-t-xl">
                <div className="flex items-center space-x-3">
                  <div className="p-2 rounded-full bg-white/20 backdrop-blur-sm">
                    {editingMaterial ? (
                      <Edit className="h-5 w-5 text-white" />
                    ) : (
                      <Plus className="h-5 w-5 text-white" />
                    )}
                  </div>
                  <h3 className="text-xl font-bold text-white">
                    {editingMaterial ? 'Editar Material' : 'Nuevo Material'}
                  </h3>
                </div>
                <button
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditingMaterial(null);
                    resetForm();
                  }}
                  className="text-white hover:text-gray-200 focus:outline-none"
                  aria-label="Cerrar"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              
              <form onSubmit={editingMaterial ? handleUpdateMaterial : handleCreateMaterial} onKeyDown={preventEnterSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                <div className="relative">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Nombre *
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <input
                      data-sepi-target="materiales-nombre"
                      type="text"
                      required
                      placeholder="ej: Cemento, Arena, Ladrillos"
                      value={formData.nombre}
                      onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                      className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white transition-colors"
                    />
                  </div>
                </div>

                <div className="relative">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Código (opcional)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Hash className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="text"
                      placeholder="ej: #CEM-001"
                      value={formData.codigo}
                      onChange={(e) => setFormData({ ...formData, codigo: e.target.value })}
                      className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white transition-colors"
                    />
                  </div>
                </div>

                <div className="relative md:col-span-2 xl:col-span-3">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Descripción
                  </label>
                  <div className="relative">
                    <div className="absolute top-3 left-0 pl-3 flex items-start pointer-events-none">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                      </svg>
                    </div>
                    <textarea
                      value={formData.descripcion}
                      onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
                      rows={4}
                      placeholder="Describe el material y sus características..."
                      className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white transition-colors"
                    />
                  </div>
                </div>

                  <div className="relative">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Cantidad *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <Hash className="h-4 w-4 text-gray-400" />
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="ej: 100, 50 kg, 2 cajas"
                        value={formData.cantidad}
                        onChange={(e) => setFormData({ ...formData, cantidad: e.target.value })}
                        className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white transition-colors"
                      />
                    </div>
                  </div>

                  <div className="relative">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Unidad *
                    </label>
                    <div className="relative">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                        </svg>
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="kg, m, unidades"
                        value={formData.unidad}
                        onChange={(e) => setFormData({ ...formData, unidad: e.target.value })}
                        className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white transition-colors"
                      />
                    </div>
                  </div>

                <div className="relative">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Categoría (opcional)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <FolderOpen className="h-4 w-4 text-gray-400" />
                    </div>
                    <select
                      value={formData.categoria}
                      onChange={(e) => setFormData({ ...formData, categoria: e.target.value })}
                      className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white transition-colors"
                    >
                      <option value="">Sin categoría</option>
                      {categorias.map((cat) => (
                        <option key={cat._id} value={cat._id}>
                          {cat.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="relative">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Precio (opcional)
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <DollarSign className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      data-sepi-target="materiales-precio"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder=""
                      value={formData.precio === 0 ? '' : formData.precio}
                      onChange={(e) => setFormData({ ...formData, precio: parseFloat(e.target.value) || 0 })}
                      className="block w-full pl-10 pr-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white transition-colors"
                    />
                  </div>
                </div>
                </div>

                <div className="flex justify-end space-x-3 pt-5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateModal(false);
                      setEditingMaterial(null);
                      resetForm();
                    }}
                    className="px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    data-sepi-target="materiales-guardar"
                    type="submit"
                    className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 flex items-center cursor-pointer"
                  >
                    {editingMaterial ? (
                      <>
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                        Actualizar
                      </>
                    ) : (
                      <>
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                        </svg>
                        Crear Material
                      </>
                    )}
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

export default MaterialManagement;
