import React, { Suspense, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchTaskById, clearCurrentTask, deleteTask, updateTask } from '../../store/slices/tasksSlice';
import { fetchUsers } from '../../store/slices/usersSlice';
import { fetchEspecialidades } from '../../store/slices/especialidadesSlice';
import { fetchProveedores } from '../../store/slices/proveedoresSlice';
import { toast } from 'react-toastify';
import { showSuccess, showError } from '../../utils/toastUtils';
import { getErrorMessage } from '../../utils/errorMessage';
import { preventEnterSubmit } from '../../utils/formGuards';
import { format } from 'date-fns';
import type { User as UserType } from '../../types';
import { es } from 'date-fns/locale';
import {
  ArrowLeft,
  Calendar,
  MapPin,
  User as UserIcon,
  Users,
  Phone,
  CheckCircle,
  XCircle,
  Edit,
  Trash2,
  MessageSquare,
  Clock,
  Activity,
  FileText,
  Eye,
  Package,
  DollarSign,
  Briefcase,
  ShieldCheck,
} from 'lucide-react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import TaskActivity from './TaskActivity';
import { taskStatusBadgeClass, taskStatusLabel } from '../../utils/taskStatus';
const ObservationsList = lazyWithRetry(() => import('../observations/ObservationsList'));
const TaskMaterials = lazyWithRetry(() => import('./TaskMaterials'));
const TaskLiquidacion = lazyWithRetry(() => import('./TaskLiquidacion'));
const TecnicoTaskView = lazyWithRetry(() => import('./TecnicoTaskView'));
const InformeSeguroModal = lazyWithRetry(() => import('./InformeSeguroModal'));
const InformeSeguroTab = lazyWithRetry(() => import('./InformeSeguroTab'));
const InformeSeguroQuickPanel = lazyWithRetry(() => import('./InformeSeguroQuickPanel'));
const AddressAutocomplete = lazyWithRetry(() => import('../common/AddressAutocomplete'));
const TecnicoMultiSelect = lazyWithRetry(() => import('../common/TecnicoMultiSelect'));

/** Espera de una sección: el resto de la tarea sigue visible mientras se descarga. */
const CargandoSeccion = () => (
  <div className="flex items-center justify-center py-6">
    <div className="animate-spin rounded-full h-6 w-6 border-2 border-blue-500 border-t-transparent" />
  </div>
);
import type { RootState } from '../../store';
import { isAdminRole } from '../../utils/roles';
import { formatTaskToPreciseMapsUrl } from '../../utils/mapsUtils';
import { proveedorNombreOf } from '../../utils/whatsappTasks';

const especialidadIdOf = (esp: unknown): string => {
  if (!esp) return '';
  if (typeof esp === 'string') return esp;
  if (typeof esp === 'object' && esp && '_id' in esp) {
    return String((esp as { _id: string })._id || '');
  }
  return '';
};

const proveedorIdOf = (p: unknown): string => {
  if (!p) return '';
  if (typeof p === 'string') return p;
  if (typeof p === 'object' && p && '_id' in p) {
    return String((p as { _id: string })._id || '');
  }
  return '';
};

const especialidadNombreOf = (esp: unknown): string => {
  if (!esp) return '';
  if (typeof esp === 'string') return esp;
  if (typeof esp === 'object' && esp && 'nombre' in esp) {
    return String((esp as { nombre?: string }).nombre || '');
  }
  return '';
};

type RouteParams = {
  id: string;
  [key: string]: string | undefined;
};

const TaskDetails: React.FC = () => {
  const { id } = useParams<RouteParams>();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();

  // Memoized selectors
  const currentTask = useAppSelector((state: RootState) => state.tasks.currentTask);
  const loading = useAppSelector((state: RootState) => state.tasks.loadingDetail);
  const error = useAppSelector((state: RootState) => state.tasks.detailError);
  const users = useAppSelector((state: RootState) => state.users.users);
  const especialidades = useAppSelector((state: RootState) => state.especialidades.especialidades);
  const proveedores = useAppSelector((state: RootState) => state.proveedores.proveedores);
  const user = useAppSelector((state: RootState) => state.auth.user);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showInformeSeguroModal, setShowInformeSeguroModal] = useState(false);
  const [activeTab, setActiveTab] = useState('detalles');
  const [formData, setFormData] = useState({
    numero: '',
    titulo: '',
    descripcion: '',
    cliente: '',
    numeroTitular: '',
    direccion: '',
    direccionExtra: '',
    entreCalles: '',
    especialidad: '',
    proveedor: '',
    vip: false,
    fechaEjecucion: '',
    horaInicio: '',
    horaFin: '',
    franja_horaria: '',
    tecnicos: [] as UserType[],
    estado: 'pendiente' as 'pendiente' | 'en progreso' | 'reprogramada' | 'completada' | 'cancelada',
    origen: 'manual' as 'manual' | 'whatsapp' | string,
    ubicacionMapa: null as null | { lat: number; lng: number; fuente?: string },
  });

  useEffect(() => {
    if (id) {
      dispatch(fetchTaskById(id));
    }
    return () => {
      dispatch(clearCurrentTask());
    };
  }, [dispatch, id]);

  useEffect(() => {
    if (!isAdminRole(user)) return;
    if (users.length === 0) dispatch(fetchUsers());
    if (especialidades.length === 0) dispatch(fetchEspecialidades());
    if (proveedores.length === 0) dispatch(fetchProveedores());
  }, [dispatch, user?.rol, users.length, especialidades.length, proveedores.length]);

  // Update form data when currentTask changes
  useEffect(() => {
    if (currentTask) {
      // Parse the date string manually to avoid timezone issues
      let fechaEjecucion = '';
      if (currentTask.fechaEjecucion) {
        try {
          const [year, month, day] = currentTask.fechaEjecucion.split('-').map(Number);
          const date = new Date(year, month - 1, day);
          if (!isNaN(date.getTime())) {
            fechaEjecucion = format(date, 'yyyy-MM-dd');
          }
        } catch (error) {
          console.error('Error al formatear fecha de ejecución:', error);
        }
      }

      setFormData(prev => ({
        ...prev,
        numero: currentTask.numero || '',
        titulo: currentTask.titulo || '',
        descripcion: currentTask.descripcion || '',
        cliente: currentTask.cliente || '',
        numeroTitular: currentTask.numeroTitular || '',
        direccion: currentTask.direccion || '',
        direccionExtra: currentTask.direccionExtra || '',
        entreCalles: currentTask.entreCalles || '',
        especialidad: especialidadIdOf(currentTask.especialidad),
        proveedor: proveedorIdOf(currentTask.proveedor),
        vip: Boolean(currentTask.vip),
        fechaEjecucion,
        horaInicio: currentTask.franja_horaria?.split('-')[0]?.trim() || '',
        horaFin: currentTask.franja_horaria?.split('-')[1]?.trim() || '',
        franja_horaria: currentTask.franja_horaria || '',
        tecnicos: Array.isArray(currentTask.tecnicos) 
          ? currentTask.tecnicos.filter((t): t is UserType => t !== null && typeof t === 'object' && '_id' in t)
          : [],
        estado: currentTask.estado || 'pendiente',
        origen: currentTask.origen || 'manual',
        ubicacionMapa:
          currentTask.ubicacionDireccion?.lat != null &&
          currentTask.ubicacionDireccion?.lng != null
            ? {
                lat: currentTask.ubicacionDireccion.lat,
                lng: currentTask.ubicacionDireccion.lng,
                fuente: 'direccion' as const,
              }
            : currentTask.ubicacionMapa?.lat != null &&
                currentTask.ubicacionMapa?.lng != null &&
                (currentTask.ubicacionMapa.fuente === 'direccion' ||
                  !currentTask.ubicacionMapa.fuente)
              ? {
                  lat: currentTask.ubicacionMapa.lat,
                  lng: currentTask.ubicacionMapa.lng,
                  fuente: 'direccion' as const,
                }
              : null,
      }));
    }
  }, [currentTask]);

  const handleUpdateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTask) return;
    
    try {
      // Format the time range if both start and end times are provided
      let franjaHoraria = '';
      if (formData.horaInicio && formData.horaFin) {
        franjaHoraria = `${formData.horaInicio} - ${formData.horaFin}`;
      }
      
      // Convert tecnicos array from objects to just the _id strings
      const tecnicosIds = formData.tecnicos.map(tecnico => 
        typeof tecnico === 'string' ? tecnico : tecnico._id
      );
      
      // No enviamos cuentaCliente: se conserva el valor histórico en DB
      const taskUpdate = {
        numero: formData.numero,
        titulo: formData.titulo,
        cliente: formData.cliente,
        descripcion: formData.descripcion,
        direccion: formData.direccion,
        direccionExtra: formData.direccionExtra,
        entreCalles: formData.entreCalles,
        especialidad: formData.especialidad || null,
        proveedor: formData.proveedor || null,
        vip: Boolean(formData.vip),
        numeroTitular: formData.numeroTitular,
        fechaEjecucion: formData.fechaEjecucion,
        franja_horaria: franjaHoraria,
        estado: formData.estado,
        tecnicos: tecnicosIds, // Use the array of IDs instead of objects
        ...(formData.ubicacionMapa
          ? {
              ubicacionMapa: {
                lat: formData.ubicacionMapa.lat,
                lng: formData.ubicacionMapa.lng,
                fuente: 'direccion' as const,
              },
              ubicacionDireccion: {
                lat: formData.ubicacionMapa.lat,
                lng: formData.ubicacionMapa.lng,
              },
            }
          : { ubicacionDireccion: null }),
      };
      
      await dispatch(updateTask({ 
        id: currentTask._id, 
        data: taskUpdate
      })).unwrap();
      
      setShowEditModal(false);
      showSuccess('Tarea actualizada correctamente');
      dispatch(fetchTaskById(currentTask._id)); // Refresh task data
    } catch (error) {
      console.error('Error updating task:', error);
      showError(getErrorMessage(error, 'Error al actualizar la tarea'));
    }
  };

  const renderStatusBadge = (estado?: string): JSX.Element | null => {
    if (!estado) return null;
    const baseClasses = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium shadow-sm';
    return (
      <span className={`${baseClasses} ${taskStatusBadgeClass(estado)}`}>
        {estado === 'completada' && <CheckCircle className="h-3 w-3 mr-1" />}
        {estado === 'cancelada' && <XCircle className="h-3 w-3 mr-1" />}
        {taskStatusLabel(estado)}
      </span>
    );
  };

  const formatDate = (dateString: string | undefined): string => {
    if (!dateString) return 'No programada';
    try {
      // Parse the date string manually to avoid timezone issues
      const [year, month, day] = dateString.split('-').map(Number);
      // Create a date in local time (months are 0-indexed in JS)
      const date = new Date(year, month - 1, day);
      
      // Verify the date is valid
      if (isNaN(date.getTime())) {
        throw new Error('Fecha inválida');
      }
      
      // Format as "Día DD de Mes de AAAA" (e.g., "Viernes 5 de Septiembre de 2025")
      return format(date, "EEEE d 'de' MMMM 'de' yyyy", { locale: es });
    } catch (error) {
      console.error('Error al formatear fecha:', error);
      return 'Fecha inválida';
    }
  };

  const handleDelete = () => {
    if (!currentTask) return;
    
    const CustomToast: React.FC<{closeToast?: () => void}> = ({ closeToast }) => (
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden w-full">
          <div className="p-6">
            <div className="flex items-start">
              <div className="flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400">
                <Trash2 className="h-6 w-6" />
              </div>
              <div className="ml-4">
                <h3 className="text-lg font-medium text-gray-900 dark:text-white">Eliminar tarea</h3>
                <div className="mt-2">
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    ¿Estás seguro de que deseas eliminar esta tarea? Esta acción no se puede deshacer.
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
                    await dispatch(deleteTask(currentTask._id)).unwrap();
                    showSuccess('Tarea eliminada correctamente');
                    navigate('/tasks');
                  } catch (error) {
                    console.error('Error deleting task:', error);
                    showError(getErrorMessage(error, 'Error al eliminar la tarea'));
                  }
                }}
                className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 transition-colors duration-150"
              >
                <Trash2 className="-ml-1 mr-2 h-4 w-4" />
                Eliminar
              </button>
            </div>
          </div>
        </div>
      );

    toast(<CustomToast />, {
      position: "top-center",
      autoClose: false,
      closeOnClick: false,
      draggable: false,
      closeButton: false,
      className: '!bg-transparent !p-0 !shadow-none',
      bodyClassName: '!p-0',
    });
  };

  const isDifferentTask = Boolean(id && currentTask && currentTask._id !== id);

  if (error) {
    return (
      <div className="space-y-6 h-full flex flex-col animate-fadeIn" style={{ minHeight: '85vh' }}>
        {/* Header */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg border-t-4 border-red-500 p-4 mb-4 animate-fadeIn">
          <div className="flex items-center">
            <div className="bg-red-100 dark:bg-red-900/30 p-3 rounded-full mr-4">
              <XCircle className="h-8 w-8 text-red-600 dark:text-red-400" />
            </div>
            <div>
              <h1 className="text-3xl font-bold bg-gradient-to-r from-red-600 to-red-800 bg-clip-text text-transparent">
                Error al cargar la tarea
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                {error || 'No se pudo cargar la tarea solicitada'}
              </p>
            </div>
          </div>
        </div>
        
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 flex gap-3">
          {id && (
            <button
              onClick={() => dispatch(fetchTaskById(id))}
              className="inline-flex items-center px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
            >
              Reintentar
            </button>
          )}
          <button
            onClick={() => navigate('/tasks')}
            className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Volver al listado
          </button>
        </div>
      </div>
    );
  }

  if (loading || !currentTask || isDifferentTask) {
    return (
      <div className="space-y-6 h-full flex flex-col animate-fadeIn" style={{ minHeight: '85vh' }}>
        {/* Header Skeleton */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg border-t-4 border-blue-500 p-4 mb-4 animate-fadeIn">
          <div className="animate-pulse">
            <div className="flex items-center">
              <div className="bg-gray-200 dark:bg-gray-700 p-3 rounded-full mr-4 w-14 h-14"></div>
              <div>
                <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-64 mb-2"></div>
                <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-48"></div>
              </div>
            </div>
          </div>
        </div>
        
        {/* Content Skeleton */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6 animate-pulse">
          <div className="space-y-4">
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4"></div>
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2"></div>
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-5/6"></div>
          </div>
        </div>
      </div>
    );
  }

  // Vista simplificada exclusiva para técnicos (sin proveedor, sin finanzas ni datos internos)
  if (user?.rol === 'usuario') {
    return (
      <Suspense
        fallback={
          <div className="flex items-center justify-center min-h-[40vh]">
            <div className="animate-spin rounded-full h-9 w-9 border-2 border-blue-500 border-t-transparent" />
          </div>
        }
      >
        <TecnicoTaskView
          task={currentTask}
          userId={user._id}
          userRole={user.rol}
          onBack={() => navigate(-1)}
          onTaskUpdated={() => {
            if (id) dispatch(fetchTaskById(id));
          }}
        />
      </Suspense>
    );
  }

  const tieneInformeTecnico = Boolean(
    currentTask.informeSeguro?.descripcionTrabajo?.trim() ||
      (currentTask.informeSeguro?.presupuesto || 0) > 0 ||
      (currentTask.informeSeguro?.fotos?.length || 0) > 0
  );

  return (
      <div className="space-y-6 flex flex-col animate-fadeIn" style={{ minHeight: '85vh' }}>
      {/* Hero Banner moderno alineado al sistema */}
      <div className="relative shrink-0 overflow-hidden rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 text-white shadow-md animate-fadeIn">
        <div className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="flex-shrink-0 h-11 w-11 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20 text-white flex items-center justify-center shadow-sm">
              <Eye className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-white/15 text-sky-50 border border-white/20">
                  Tarea #{currentTask.numero || 'N/A'}
                </span>
                {currentTask.vip ? (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-900">
                    VIP
                  </span>
                ) : null}
                {isAdminRole(user) && proveedorNombreOf(currentTask.proveedor) ? (
                  <span className="text-xs font-medium text-sky-100">
                    · {proveedorNombreOf(currentTask.proveedor)}
                  </span>
                ) : null}
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white truncate">
                {currentTask.titulo || 'Detalles de la Tarea'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-center bg-white/95 dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 p-1.5 rounded-xl shadow-sm border border-white/30">
            <button
              onClick={() => navigate(-1)}
              className="px-3.5 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors text-sm font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Volver
            </button>
            
            {isAdminRole(user) && (
              <>
                <button
                  onClick={() => setShowInformeSeguroModal(true)}
                  className="px-3.5 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm font-medium flex items-center gap-1.5 cursor-pointer"
                  title="Ver/editar informe del técnico y generar PDF para el seguro"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Informe Seguro
                  {tieneInformeTecnico && (
                    <span className="ml-0.5 inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/20 text-white">
                      {currentTask.informeSeguro?.fotos?.length || 0}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setShowEditModal(true)}
                  className="px-3.5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit className="h-4 w-4" />
                  Editar
                </button>
                <button
                  onClick={handleDelete}
                  className="px-3.5 py-2 bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 rounded-lg hover:bg-rose-200 dark:hover:bg-rose-800/50 transition-colors text-sm font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                  Eliminar
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-5 sm:p-6 animate-fadeIn" style={{ animationDelay: '60ms' }}>
        {(currentTask.estado === 'cancelada' || currentTask.estado === 'reprogramada') && (
          <div
            className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium ${
              currentTask.estado === 'cancelada'
                ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-900/25 dark:text-red-200'
                : 'border-orange-200 bg-orange-50 text-orange-900 dark:border-orange-800 dark:bg-orange-900/25 dark:text-orange-100'
            }`}
          >
            {currentTask.estado === 'cancelada'
              ? 'Esta tarea está cancelada.'
              : 'Esta tarea fue reprogramada: cambió la fecha de ejecución.'}
          </div>
        )}

        {/* Task Header */}
        <div className="flex justify-between items-start mb-5">
          <div className="flex items-center gap-2.5 flex-wrap">
            {renderStatusBadge(currentTask.estado)}
            {isAdminRole(user) && currentTask.tipoResolucion ? (
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                  currentTask.tipoResolucion === 'por_seguro'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/30 dark:text-emerald-200 dark:border-emerald-700'
                    : 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/30 dark:text-amber-200 dark:border-amber-700'
                }`}
              >
                {currentTask.tipoResolucion === 'por_seguro' ? 'Por seguro' : 'Visita'}
              </span>
            ) : null}
          </div>
        </div>

        {/* Tabs Navigation */}
        <div className="border-b border-gray-200 dark:border-gray-700 mb-6">
          <nav className="flex space-x-8">
            <button
              onClick={() => setActiveTab('detalles')}
              className={`flex items-center px-1 py-4 border-b-2 font-medium text-sm transition-colors ${
                activeTab === 'detalles'
                  ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
              }`}
            >
              <FileText className="h-4 w-4 mr-2" />
              Detalles
            </button>
            <button
              onClick={() => setActiveTab('materiales')}
              className={`flex items-center px-1 py-4 border-b-2 font-medium text-sm transition-colors ${
                activeTab === 'materiales'
                  ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
              }`}
            >
              <Package className="h-4 w-4 mr-2" />
              Materiales
            </button>
            {isAdminRole(user) && (
              <>
                <button
                  onClick={() => setActiveTab('seguro')}
                  className={`flex items-center px-1 py-4 border-b-2 font-medium text-sm transition-colors ${
                    activeTab === 'seguro'
                      ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400'
                      : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4 mr-2" />
                  Informe Seguro
                  {tieneInformeTecnico && (
                    <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                      {currentTask.informeSeguro?.fotos?.length || 0}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setActiveTab('liquidacion')}
                  className={`flex items-center px-1 py-4 border-b-2 font-medium text-sm transition-colors ${
                    activeTab === 'liquidacion'
                      ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                  }`}
                >
                  <DollarSign className="h-4 w-4 mr-2" />
                  Liquidación
                </button>
                <button
                  onClick={() => setActiveTab('actividad')}
                  className={`my-2 inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold transition-colors ${
                    activeTab === 'actividad'
                      ? 'bg-amber-500 text-white shadow-sm'
                      : 'bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/60'
                  }`}
                >
                  <Activity className="h-4 w-4" />
                  Actividad
                </button>
              </>
            )}
          </nav>
        </div>

        {/* Tab Content */}
        <Suspense fallback={<CargandoSeccion />}>
        {activeTab === 'materiales' ? (
          <TaskMaterials
            taskId={currentTask._id}
            userRole={user?.rol || ''}
            userId={user?._id || ''}
            taskTechnicians={currentTask.tecnicos || []}
          />
        ) : activeTab === 'seguro' && isAdminRole(user) ? (
          <InformeSeguroTab
            task={currentTask}
            onUpdated={() => {
              if (id) dispatch(fetchTaskById(id));
            }}
          />
        ) : activeTab === 'liquidacion' ? (
          <TaskLiquidacion
            taskId={currentTask._id}
            userRole={user?.rol || ''}
          />
        ) : activeTab === 'actividad' && isAdminRole(user) ? (
          <TaskActivity taskId={currentTask._id} />
        ) : (
          <>
            {/* Acceso rápido para Admin/Super Admin: Presupuesto del técnico, texto para seguro y resolución */}
            {isAdminRole(user) && (
              <Suspense fallback={<CargandoSeccion />}>
              <InformeSeguroQuickPanel
                task={currentTask}
                onUpdated={() => {
                  if (id) dispatch(fetchTaskById(id));
                }}
                onOpenFullTab={() => setActiveTab('seguro')}
              />
              </Suspense>
            )}

            {/* Content Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left Column */}
              <div className="space-y-6">
                {/* Client Info */}
                <div className="bg-white dark:bg-gray-800 shadow-lg rounded-xl overflow-hidden border border-gray-100 dark:border-gray-700 transition-all duration-300 hover:shadow-xl">
                  <div className="px-6 py-4 bg-gradient-to-r from-blue-500/10 to-orange-500/10 dark:from-blue-900/30 dark:to-orange-900/20">
                    <div className="flex items-center">
                      <div className="flex-shrink-0 mr-4">
                        <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                          <UserIcon className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                        </div>
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                          Información del Cliente
                        </h3>
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-gray-200 dark:border-gray-700">
                    <dl className="divide-y divide-gray-200 dark:divide-gray-700">
                      <div className="px-6 py-4 flex items-center transition-all duration-300 hover:bg-blue-50/50 dark:hover:bg-blue-900/10">
                        <dt className="w-10 flex-shrink-0">
                          <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center">
                            <UserIcon className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                          </div>
                        </dt>
                        <div className="ml-4 flex-1">
                          <dt className="text-sm font-medium text-gray-500 dark:text-gray-400">
                            Nombre
                          </dt>
                          <dd className="mt-1 text-base font-medium text-gray-900 dark:text-white">
                            {currentTask.cliente || 'No especificado'}
                          </dd>
                        </div>
                      </div>

                      <div className="px-6 py-4 flex items-center transition-all duration-300 hover:bg-blue-50/50 dark:hover:bg-blue-900/10">
                        <dt className="w-10 flex-shrink-0">
                          <div className="h-10 w-10 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                            <Phone className="h-5 w-5 text-green-600 dark:text-green-400" />
                          </div>
                        </dt>
                        <div className="ml-4 flex-1">
                          <dt className="text-sm font-medium text-gray-500 dark:text-gray-400">
                            Teléfono
                          </dt>
                          <dd className="mt-1 text-base font-medium text-gray-900 dark:text-white">
                            {currentTask.numeroTitular || 'Sin teléfono'}
                          </dd>
                        </div>
                      </div>

                      <div className="px-6 py-4 flex items-center transition-all duration-300 hover:bg-blue-50/50 dark:hover:bg-blue-900/10">
                        <dt className="w-10 flex-shrink-0">
                          <div className="h-10 w-10 rounded-full bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center">
                            <MapPin className="h-5 w-5 text-orange-600 dark:text-orange-400" />
                          </div>
                        </dt>
                        <div className="ml-4 flex-1">
                          <dt className="text-sm font-medium text-gray-500 dark:text-gray-400">
                            Dirección
                          </dt>
                          <dd className="mt-1 text-base font-medium text-gray-900 dark:text-white">
                            {currentTask.direccion || 'Sin dirección'}
                          </dd>
                          {currentTask.direccionExtra && (
                            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                              {currentTask.direccionExtra}
                            </p>
                          )}
                          {currentTask.entreCalles && (
                            <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
                              Entre calles: {currentTask.entreCalles}
                            </p>
                          )}
                          {formatTaskToPreciseMapsUrl(currentTask) && (
                            <a
                              href={formatTaskToPreciseMapsUrl(currentTask)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block mt-1 text-sm text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              Abrir en Google Maps
                            </a>
                          )}
                        </div>
                      </div>

                      {especialidadNombreOf(currentTask.especialidad) && (
                        <div className="px-6 py-4 flex items-center transition-all duration-300 hover:bg-blue-50/50 dark:hover:bg-blue-900/10">
                          <dt className="w-10 flex-shrink-0">
                            <div className="h-10 w-10 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center">
                              <Briefcase className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                            </div>
                          </dt>
                          <div className="ml-4 flex-1">
                            <dt className="text-sm font-medium text-gray-500 dark:text-gray-400">
                              Especialidad
                            </dt>
                            <dd className="mt-1 text-base font-medium text-gray-900 dark:text-white">
                              {especialidadNombreOf(currentTask.especialidad)}
                            </dd>
                          </div>
                        </div>
                      )}
                    </dl>
                  </div>
                </div>

                {/* Schedule Info */}
                <div className="bg-white dark:bg-gray-800 shadow-lg rounded-xl overflow-hidden border border-gray-100 dark:border-gray-700 transition-all duration-300 hover:shadow-xl">
                  <div className="px-6 py-4 bg-gradient-to-r from-blue-500/10 to-orange-500/10 dark:from-blue-900/30 dark:to-orange-900/20">
                    <div className="flex items-center">
                      <div className="flex-shrink-0 mr-4">
                        <div className="h-10 w-10 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center">
                          <Calendar className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                        </div>
                      </div>
                      <div>
                        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
                          Programación
                        </h3>
                      </div>
                    </div>
                  </div>
                  <div className="border-t border-gray-200 dark:border-gray-700">
                    <dl className="divide-y divide-gray-200 dark:divide-gray-700">
                      <div className="px-6 py-4 flex items-center transition-all duration-300 hover:bg-blue-50/50 dark:hover:bg-blue-900/10">
                        <dt className="w-10 flex-shrink-0">
                          <div className="h-10 w-10 rounded-full bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center">
                            <Calendar className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                          </div>
                        </dt>
                        <div className="ml-4 flex-1">
                          <dt className="text-sm font-medium text-gray-500 dark:text-gray-400">
                            Fecha de Ejecución
                          </dt>
                          <dd className="mt-1 text-base font-medium text-gray-900 dark:text-white">
                            {formatDate(currentTask.fechaEjecucion)}
                          </dd>
                        </div>
                      </div>

                      {currentTask.franja_horaria && (
                        <div className="px-6 py-4 flex items-center transition-all duration-300 hover:bg-blue-50/50 dark:hover:bg-blue-900/10">
                          <dt className="w-10 flex-shrink-0">
                            <div className="h-10 w-10 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                              <Clock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                            </div>
                          </dt>
                          <div className="ml-4 flex-1">
                            <dt className="text-sm font-medium text-gray-500 dark:text-gray-400">
                              Horario
                            </dt>
                            <dd className="mt-1 text-base font-medium text-gray-900 dark:text-white">
                              {currentTask.franja_horaria}
                            </dd>
                          </div>
                        </div>
                      )}
                    </dl>
                  </div>
                </div>

                {/* Technicians */}
                {currentTask.tecnicos && currentTask.tecnicos.length > 0 && (
                  <div className="bg-white dark:bg-gray-800 shadow-lg rounded-xl overflow-hidden border border-gray-100 dark:border-gray-700 transition-all duration-300 hover:shadow-xl">
                    <div className="px-6 py-4 bg-gradient-to-r from-blue-500/10 to-orange-500/10 dark:from-blue-900/30 dark:to-orange-900/20">
                      <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center">
                        <div className="bg-blue-100 dark:bg-blue-900/30 p-2 rounded-lg mr-3">
                          <Users className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                        </div>
                        Técnicos Asignados
                      </h3>
                    </div>
                    <div className="p-6 space-y-3">
                      {currentTask.tecnicos.map((tecnico: UserType, index: number) => (
                        <div key={index} className="flex items-center">
                          <div className="flex-shrink-0 h-8 w-8 rounded-full bg-gradient-to-r from-blue-100 to-orange-100 dark:from-blue-900/50 dark:to-orange-900/40 flex items-center justify-center mr-3">
                            <UserIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                          </div>
                          <div>
                            <p className="text-gray-900 dark:text-white font-medium">{tecnico.nombre || `Técnico ${index + 1}`}</p>
                            {tecnico.telefono && (
                              <p className="text-sm text-gray-500 dark:text-gray-400">{tecnico.telefono}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column */}
              <div className="space-y-6">
                {/* Description */}
                <div className="bg-white dark:bg-gray-800 shadow-lg rounded-xl overflow-hidden border border-gray-100 dark:border-gray-700 transition-all duration-300 hover:shadow-xl">
                  <div className="px-6 py-4 bg-gradient-to-r from-blue-500/10 to-orange-500/10 dark:from-blue-900/30 dark:to-orange-900/20">
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center">
                      <div className="bg-blue-100 dark:bg-blue-900/30 p-2 rounded-lg mr-3">
                        <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                      </div>
                      Descripción
                    </h3>
                  </div>
                  <div className="p-6">
                    <div className="prose dark:prose-invert max-w-none">
                      <p className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
                        {currentTask.descripcion || 'No hay descripción disponible para esta tarea.'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Observations */}
                <div className="bg-white dark:bg-gray-800 shadow-lg rounded-xl overflow-hidden border border-gray-100 dark:border-gray-700 transition-all duration-300 hover:shadow-xl">
                  <div className="px-6 py-4 bg-gradient-to-r from-blue-500/10 to-orange-500/10 dark:from-blue-900/30 dark:to-orange-900/20">
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center">
                      <div className="bg-blue-100 dark:bg-blue-900/30 p-2 rounded-lg mr-3">
                        <MessageSquare className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                      </div>
                      Observaciones
                    </h3>
                  </div>
                  <div className="p-6">
                    <Suspense fallback={<CargandoSeccion />}>
                      <ObservationsList
                        taskId={currentTask._id}
                        currentUserId={user?._id || ''}
                      />
                    </Suspense>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
        </Suspense>
      </div>

      {/* Modal de edición — ancho adaptable a pantallas grandes */}
      {showEditModal && (
        <div className="fixed inset-0 bg-gray-900/70 backdrop-blur-sm z-50 flex items-start justify-center p-3 sm:p-6 overflow-y-auto pt-10 sm:pt-14">
          <div className="relative w-full max-w-3xl lg:max-w-5xl xl:max-w-6xl 2xl:max-w-7xl bg-white dark:bg-gray-800 rounded-2xl shadow-2xl overflow-hidden my-4">
            <div className="px-6 py-5 bg-gradient-to-r from-blue-600 to-blue-800">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-white">Editar Tarea #{currentTask?.numero || ''}</h3>
                <button
                  onClick={() => setShowEditModal(false)}
                  className="text-white hover:text-gray-200"
                >
                  <XCircle className="h-6 w-6" />
                </button>
              </div>
            </div>
            
            <form onSubmit={handleUpdateTask} onKeyDown={preventEnterSubmit} className="p-5 sm:p-6 max-h-[85vh] overflow-y-auto">
              <div className="space-y-5">
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Número de Tarea <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.numero || ''}
                      onChange={(e) => setFormData({...formData, numero: e.target.value})}
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      required
                    />
                  </div>
                  
                  <div className="space-y-1 sm:col-span-1 xl:col-span-2">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Título <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.titulo}
                      onChange={(e) => setFormData({...formData, titulo: e.target.value})}
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      required
                    />
                  </div>
                  
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Cliente
                    </label>
                    <input
                      type="text"
                      value={formData.cliente || ''}
                      onChange={(e) => setFormData({...formData, cliente: e.target.value})}
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Proveedor <span className="text-slate-400 font-normal">(opcional)</span>
                    </label>
                    <select
                      value={formData.proveedor || ''}
                      onChange={(e) =>
                        setFormData({ ...formData, proveedor: e.target.value })
                      }
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">Sin proveedor</option>
                      {proveedores
                        .filter((p) => p.activo !== false || p._id === formData.proveedor)
                        .map((p) => (
                          <option key={p._id} value={p._id}>
                            {p.nombre}
                          </option>
                        ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, vip: !formData.vip })}
                    className={`sm:col-span-2 xl:col-span-1 flex items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors cursor-pointer ${
                      formData.vip
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-900/30 shadow-sm shadow-amber-500/20'
                        : 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-700/40 hover:border-amber-400'
                    }`}
                  >
                    <span>
                      <span
                        className={`block text-sm font-bold tracking-wide ${
                          formData.vip
                            ? 'text-amber-800 dark:text-amber-200'
                            : 'text-gray-700 dark:text-gray-200'
                        }`}
                      >
                        VIP
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Cliente prioritario · se muestra junto al número
                      </span>
                    </span>
                    <span
                      className={`shrink-0 inline-flex h-7 w-12 items-center rounded-full p-0.5 transition-colors ${
                        formData.vip ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'
                      }`}
                    >
                      <span
                        className={`h-6 w-6 rounded-full bg-white shadow transition-transform ${
                          formData.vip ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>
                  
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Teléfono del Titular
                    </label>
                    <input
                      type="text"
                      value={formData.numeroTitular || ''}
                      onChange={(e) => setFormData({...formData, numeroTitular: e.target.value})}
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Fecha de Ejecución
                    </label>
                    <input
                      type="date"
                      value={formData.fechaEjecucion || ''}
                      onChange={(e) => setFormData({...formData, fechaEjecucion: e.target.value})}
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  
                  <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Hora de inicio
                      </label>
                      <input
                        type="time"
                        value={formData.horaInicio}
                        onChange={(e) => setFormData({...formData, horaInicio: e.target.value})}
                        className="w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                        Hora de fin
                      </label>
                      <input
                        type="time"
                        value={formData.horaFin}
                        onChange={(e) => setFormData({...formData, horaFin: e.target.value})}
                        className="w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Estado
                    </label>
                    <select
                      value={formData.estado}
                      onChange={(e) => setFormData({...formData, estado: e.target.value as any})}
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="pendiente">Pendiente</option>
                      <option value="en progreso">En Progreso</option>
                      <option value="reprogramada">Reprogramada</option>
                      <option value="completada">Completada</option>
                      <option value="cancelada">Cancelada</option>
                    </select>
                  </div>
                  
                  <div className="space-y-1 sm:col-span-2 xl:col-span-3">
                    <Suspense fallback={<CargandoSeccion />}>
                    <AddressAutocomplete
                      label="Dirección"
                      value={formData.direccion || ''}
                      recommendSelect
                      confirmed={Boolean(formData.ubicacionMapa)}
                      onChange={(direccion) =>
                        setFormData({
                          ...formData,
                          direccion,
                          ubicacionMapa: null,
                        })
                      }
                      onSelect={(s) =>
                        setFormData({
                          ...formData,
                          direccion: s.label,
                          ubicacionMapa: {
                            lat: s.lat,
                            lng: s.lng,
                            fuente: 'direccion',
                          } as any,
                        })
                      }
                    />
                    </Suspense>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Datos extras (piso, depto…)
                    </label>
                    <input
                      type="text"
                      value={formData.direccionExtra}
                      onChange={(e) => setFormData({ ...formData, direccionExtra: e.target.value })}
                      placeholder="Ej. Piso 2D, timbre B"
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Entre calles
                    </label>
                    <input
                      type="text"
                      value={formData.entreCalles}
                      onChange={(e) => setFormData({ ...formData, entreCalles: e.target.value })}
                      placeholder="Ej. entre San Martín y Belgrano"
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2 xl:col-span-3">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                      Especialidad de la tarea
                    </label>
                    <select
                      value={formData.especialidad}
                      onChange={(e) => setFormData({ ...formData, especialidad: e.target.value })}
                      className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-2"
                    >
                      <option value="">Sin especialidad</option>
                      {especialidades.map((esp) => (
                        <option key={esp._id} value={esp._id}>
                          {esp.nombre}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1 sm:col-span-2 xl:col-span-3">
                    <Suspense fallback={<CargandoSeccion />}>
                    <TecnicoMultiSelect
                      users={users || []}
                      value={
                        Array.isArray(formData.tecnicos)
                          ? formData.tecnicos.map((t) => (typeof t === 'string' ? t : t._id))
                          : []
                      }
                      onChange={(ids) => {
                        const selectedUsers = ids
                          .map((id) => users.find((u) => u._id === id))
                          .filter((u): u is UserType => u !== undefined);
                        setFormData((prev) => ({ ...prev, tecnicos: selectedUsers }));
                      }}
                      hint="Opcional: sin técnico, uno o varios."
                    />
                    </Suspense>
                  </div>
                  
                  <div className="space-y-1 sm:col-span-2 xl:col-span-3">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Descripción
                    </label>
                    <textarea
                      value={formData.descripcion || ''}
                      onChange={(e) => setFormData({...formData, descripcion: e.target.value})}
                      rows={8}
                      className="w-full min-h-[180px] rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white px-3 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-y"
                    />
                  </div>
                  </div>
                </div>
                
                <div className="mt-6 flex justify-end space-x-3">
                  <button
                    type="button"
                    onClick={() => setShowEditModal(false)}
                    className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex justify-center py-2 px-4 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                  >
                    <CheckCircle className="h-4 w-4 mr-2" />
                    Guardar cambios
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showInformeSeguroModal && isAdminRole(user) && (
          <Suspense fallback={null}>
          <InformeSeguroModal
            task={currentTask}
            onClose={() => setShowInformeSeguroModal(false)}
            onUpdated={() => {
              if (id) dispatch(fetchTaskById(id));
            }}
          />
          </Suspense>
        )}
      </div>
  );
};

export default TaskDetails;
