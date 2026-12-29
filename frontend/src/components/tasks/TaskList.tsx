import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchTasks, createTask, updateTask, deleteTask, deleteMultipleTasks, setFilters } from '../../store/slices/tasksSlice';
import { fetchUsers } from '../../store/slices/usersSlice';
import { fetchEspecialidades } from '../../store/slices/especialidadesSlice';
import { fetchProveedores } from '../../store/slices/proveedoresSlice';
import UpcomingTasksFilter from '../filters/UpcomingTasksFilter';
import TasksFilter from '../filters/TasksFilter';
import TaskTextExportModal from './TaskTextExportModal';
import { Plus, Search, Filter, X, Calendar, Trash2, FileText, User, Phone, MapPin, CheckCircle, Hash, CheckSquare, Square, Send, Download, XCircle, Edit, Clock, ChevronDown, RefreshCw, Briefcase } from 'lucide-react';
import type { User as UserType } from '../../types';
import type { Task, TaskFilters } from '../../types';
import { downloadICSFile } from '../../utils/calendarUtils';
import { toast } from 'react-toastify';
import { showSuccess, showError } from '../../utils/toastUtils';
import { getErrorMessage } from '../../utils/errorMessage';
import { preventEnterSubmit } from '../../utils/formGuards';
import AdminPageHeader from '../common/AdminPageHeader';
import ListaVistaToggle from '../common/ListaVistaToggle';
import { claseContenedorLista, clasePaginacionLista, useListaVista } from '../../hooks/useListaVista';
import AddressAutocomplete from '../common/AddressAutocomplete';
import TecnicoMultiSelect from '../common/TecnicoMultiSelect';
import { isAdminRole } from '../../utils/roles';
import { taskStatusBadgeClass, taskStatusBorder, taskStatusLabel } from '../../utils/taskStatus';
import { compareTasksBySchedule, parseFranjaHoraria } from '../../utils/franjaHoraria';
import {
  formatTaskLocationWhatsApp,
  formatTaskNumeroWhatsApp,
} from '../../utils/whatsappTasks';
import type { RecommendCreatePrefill } from '../../types/recommendPrefill';

const especialidadIdOf = (esp: Task['especialidad']) => {
  if (!esp) return '';
  if (typeof esp === 'string') return esp;
  return esp._id || '';
};

const proveedorIdOf = (p: Task['proveedor']) => {
  if (!p) return '';
  if (typeof p === 'string') return p;
  return p._id || '';
};

// Las clases de botones se definen directamente en los componentes

const TaskList: React.FC = () => {
  const dispatch = useAppDispatch();
  const location = useLocation();
  const navigate = useNavigate();
  const { tasks, loading, filters } = useAppSelector((state) => state.tasks);
  const { users } = useAppSelector((state) => state.users);
  const { especialidades } = useAppSelector((state) => state.especialidades);
  const { proveedores } = useAppSelector((state) => state.proveedores);
  const { user } = useAppSelector((state) => state.auth);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [selectedTasks, setSelectedTasks] = useState<string[]>([]);
  const [showStatusChangeModal, setShowStatusChangeModal] = useState(false);
  const [showWhatsAppPanel, setShowWhatsAppPanel] = useState(false);
  // Define the Status type for better type safety
  type Status = 'pendiente' | 'en progreso' | 'reprogramada' | 'completada' | 'cancelada';
  
  // State for the new status with explicit type
  const [newStatus, setNewStatus] = useState<Status>('pendiente');
  const [selectedTecnico, setSelectedTecnico] = useState<string | null>(null);
  const [expandedWhatsAppTecnico, setExpandedWhatsAppTecnico] = useState<string | null>(null);
  const [whatsAppTechQuery, setWhatsAppTechQuery] = useState('');
  const [initialFiltersLoaded, setInitialFiltersLoaded] = useState(false);
  const [showTextExportModal, setShowTextExportModal] = useState(false);
  const [vistaLista, setVistaLista] = useListaVista('tareas');
  
  // Estados para paginación
  const [currentPage, setCurrentPage] = useState(1);
  const [tasksPerPage] = useState(10);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Helper function to ensure status is in the correct format
  const formatStatusForBackend = (status: string): Status => {
    const lowerStatus = status.toLowerCase();
    if (['pendiente', 'en progreso', 'reprogramada', 'completada', 'cancelada'].includes(lowerStatus)) {
      return lowerStatus as Status;
    }
    return 'pendiente'; // Default fallback
  };

  const handleStatusChange = async () => {
    if (selectedTasks.length === 0) return;
    
    setIsUpdatingStatus(true);
    try {
      // Format the status to ensure it matches backend expectations
      const formattedStatus = formatStatusForBackend(newStatus);
      
      // Get the full task data for each selected task
      const tasksToUpdate = selectedTasks.map(taskId => {
        const task = tasks.find(t => t._id === taskId);
        if (!task) return null;
        
        // Create an update object with all required fields from the original task
        return {
          id: taskId,
          data: {
            numero: task.numero,
            titulo: task.titulo,
            cliente: task.cliente || '',
            direccion: task.direccion || '',
            descripcion: task.descripcion || '',
            numeroTitular: task.numeroTitular || '',
            fechaEjecucion: task.fechaEjecucion || '',
            franja_horaria: task.franja_horaria || '',
            estado: formattedStatus, // Use the formatted status
            tecnicos: task.tecnicos ? task.tecnicos.map((t: any) => t._id || t) : []
          }
        };
      }).filter(Boolean); // Remove any null entries
      
      // Update each selected task with the required fields
      const updatePromises = tasksToUpdate.map(task => 
        task ? dispatch(updateTask(task)).unwrap() : Promise.resolve()
      );
      
      await Promise.all(updatePromises);
      
      showSuccess(`Estado de ${selectedTasks.length} tarea(s) actualizado a "${newStatus}"`);
      setShowStatusChangeModal(false);
      setSelectedTasks([]);
      dispatch(fetchTasks(filters)); // Refresh the task list
    } catch (error) {
      console.error('Error updating task statuses:', error);
      showError(getErrorMessage(error, 'Error al actualizar el estado de las tareas'));
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleFiltersChange = (newFilters: TaskFilters) => {
    dispatch(setFilters(newFilters));
  };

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
    tecnicos: [] as string[],
    estado: 'pendiente' as 'pendiente' | 'en progreso' | 'reprogramada' | 'completada' | 'cancelada'
  });
  const [ubicacionCoords, setUbicacionCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  
  // Función para actualizar la franja horaria cuando cambian las horas
  const actualizarFranjaHoraria = (inicio: string, fin: string) => {
    if (inicio && fin) {
      return `${inicio}-${fin}`;
    } else if (inicio) {
      return `${inicio}-`;
    } else if (fin) {
      return `-${fin}`;
    }
    return '';
  };

  // Initialize filters on component mount — Hoy por defecto (rápido al entrar)
  useEffect(() => {
    if (!initialFiltersLoaded) {
      const initialFilters: TaskFilters = {
        upcomingFilter: 'day',
      };

      if (user && !isAdminRole(user)) {
        initialFilters.tecnico = user._id;
      }

      dispatch(setFilters(initialFilters));
      setInitialFiltersLoaded(true);
    }
  }, [dispatch, user?._id, user?.rol, initialFiltersLoaded]);

  // Cargar catálogos admin solo si aún no están en Redux (diferido brevemente para priorizar /tareas)
  useEffect(() => {
    if (!isAdminRole(user)) return;
    if (users.length > 0 && especialidades.length > 0 && proveedores.length > 0) return;
    const timer = window.setTimeout(() => {
      if (users.length === 0) dispatch(fetchUsers());
      if (especialidades.length === 0) dispatch(fetchEspecialidades());
      if (proveedores.length === 0) dispatch(fetchProveedores());
    }, 150);
    return () => window.clearTimeout(timer);
  }, [dispatch, user?.rol, users.length, especialidades.length, proveedores.length]);

  const filtersRef = React.useRef(filters);
  filtersRef.current = filters;

  // Búsqueda: a partir de 2 chars consulta API (histórico sin ventana de fechas)
  useEffect(() => {
    if (!initialFiltersLoaded) return;
    const handle = window.setTimeout(() => {
      const nextQ = searchTerm.trim().length >= 2 ? searchTerm.trim() : '';
      const prevQ = (filtersRef.current.q || '').trim();
      if (prevQ === nextQ) return;
      const nextFilters: TaskFilters = { ...filtersRef.current };
      if (nextQ) nextFilters.q = nextQ;
      else delete nextFilters.q;
      dispatch(setFilters(nextFilters));
    }, 400);
    return () => window.clearTimeout(handle);
  }, [searchTerm, initialFiltersLoaded, dispatch]);

  // Prefill desde Recomendación de técnico (modo crear tarea nueva)
  useEffect(() => {
    const prefill = (location.state as { createFromRecommend?: RecommendCreatePrefill } | null)
      ?.createFromRecommend;
    if (!prefill || !isAdminRole(user)) return;

    const horaInicio = prefill.horaInicio || '';
    const horaFin = prefill.horaFin || '';
    setEditingTask(null);
    setFormData({
      numero: '',
      titulo: '',
      descripcion: '',
      cliente: '',
      numeroTitular: '',
      direccion: prefill.direccion || '',
      direccionExtra: '',
      entreCalles: '',
      especialidad: prefill.especialidadId || '',
      proveedor: '',
      vip: false,
      fechaEjecucion: prefill.fechaEjecucion || '',
      horaInicio,
      horaFin,
      franja_horaria:
        horaInicio && horaFin ? `${horaInicio}-${horaFin}` : '',
      tecnicos: prefill.tecnicoId ? [prefill.tecnicoId] : [],
      estado: 'pendiente',
    });
    setUbicacionCoords(prefill.coords || null);
    setShowCreateModal(true);
    navigate(location.pathname, { replace: true, state: {} });
  }, [location.state, location.pathname, navigate, user]);
  
  // Handle filter changes (único fetch de tareas, cancelable si cambian rápido los filtros)
  useEffect(() => {
    if (!initialFiltersLoaded) return;
    const taskFilters = { ...filters };

    // Ensure non-admin users can only see their tasks
    if (user && !isAdminRole(user)) {
      taskFilters.tecnico = user._id;
    }

    const promise = dispatch(fetchTasks(taskFilters));
    return () => {
      promise.abort();
    };
  }, [dispatch, filters, user?._id, user?.rol, initialFiltersLoaded]);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      // Concatenar horaInicio y horaFin para crear franja_horaria
      const franja_horaria = actualizarFranjaHoraria(formData.horaInicio, formData.horaFin);
      
      // Crear objeto con los datos del formulario incluyendo franja_horaria pero excluyendo horaInicio y horaFin
      const { horaInicio, horaFin, ...restFormData } = formData;
      
      const taskData = {
        ...restFormData,
        franja_horaria,
        ...(ubicacionCoords
          ? {
              ubicacionMapa: {
                lat: ubicacionCoords.lat,
                lng: ubicacionCoords.lng,
                fuente: 'direccion' as const,
              },
              ubicacionDireccion: {
                lat: ubicacionCoords.lat,
                lng: ubicacionCoords.lng,
              },
            }
          : {}),
      };
      
      await dispatch(createTask(taskData as any)).unwrap();
      resetForm();
      setShowCreateModal(false);
      showSuccess('Tarea creada correctamente', { autoClose: 3000 });
      dispatch(fetchTasks(filters));
    } catch (error: any) {
      showError(getErrorMessage(error, 'Error al crear la tarea'));
    }
  };

  const handleUpdateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;
    
    try {
      // Concatenar horaInicio y horaFin para crear franja_horaria
      const franja_horaria = actualizarFranjaHoraria(formData.horaInicio, formData.horaFin);
      
      // Crear objeto con los datos del formulario incluyendo franja_horaria pero excluyendo horaInicio y horaFin
      const { horaInicio, horaFin, ...restFormData } = formData;
      const taskData = {
        ...restFormData,
        franja_horaria,
        ...(ubicacionCoords
          ? {
              ubicacionMapa: {
                lat: ubicacionCoords.lat,
                lng: ubicacionCoords.lng,
                fuente: 'direccion' as const,
              },
              ubicacionDireccion: {
                lat: ubicacionCoords.lat,
                lng: ubicacionCoords.lng,
              },
            }
          : { ubicacionDireccion: null }),
      };
      
      await dispatch(updateTask({ id: editingTask._id, data: taskData as any })).unwrap();
      
      // Mostrar mensaje de éxito con toast
      showSuccess('Tarea actualizada correctamente', { autoClose: 3000 });
      
      // Cerrar el modal y resetear
      setShowCreateModal(false);
      setEditingTask(null);
      resetForm();
      
      // Recargar las tareas
      dispatch(fetchTasks(filters));
    } catch (error: any) {
      showError(getErrorMessage(error, 'Error al actualizar la tarea'));
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    const CustomToast = ({ closeToast }: { closeToast?: () => void }) => (
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden w-full">
        <div className="p-6">
          <div className="flex items-start">
            <div className="flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400">
              <Trash2 className="h-6 w-6" />
            </div>
            <div className="ml-4">
              <h3 className="text-lg font-medium text-gray-900 dark:text-white">
                Eliminar tarea
              </h3>
              <div className="mt-2">
                <p className="text-sm text-gray-600 dark:text-gray-300">
                  ¿Estás seguro de que deseas eliminar esta tarea? Esta acción no
                  se puede deshacer.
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
                  await dispatch(deleteTask(taskId)).unwrap();
                  showSuccess('Tarea eliminada correctamente', { autoClose: 3000 });
                  dispatch(fetchTasks(filters));
                } catch (error) {
                  console.error('Error deleting task:', error);
                  showError(getErrorMessage(error, 'Error al eliminar la tarea'));
                }
              }}
              className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 transition-colors duration-150"
            >
              <Trash2 className="-ml-1 mr-2 h-4 w-4 inline" />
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
      className: '!bg-transparent !shadow-none !p-0 !m-0 !w-auto',
      bodyClassName: '!p-0 !m-0',
    });
  };
  

  const resetForm = () => {
    setFormData({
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
      tecnicos: [],
      estado: 'pendiente'
    });
    setUbicacionCoords(null);
  };

  const openEditModal = (task: Task) => {
    setEditingTask(task);
    
    const parsed = parseFranjaHoraria(task.franja_horaria);
    const horaInicio = parsed?.startTime || '';
    const horaFin = parsed?.endTime || '';
    
    setFormData({
      numero: task.numero,
      titulo: task.titulo,
      descripcion: task.descripcion || '',
      cliente: task.cliente || '',
      numeroTitular: task.numeroTitular || '',
      direccion: task.direccion || '',
      direccionExtra: task.direccionExtra || '',
      entreCalles: task.entreCalles || '',
      especialidad: especialidadIdOf(task.especialidad),
      proveedor: proveedorIdOf(task.proveedor),
      vip: Boolean(task.vip),
      fechaEjecucion: task.fechaEjecucion ? new Date(task.fechaEjecucion).toISOString().split('T')[0] : '',
      horaInicio,
      horaFin,
      franja_horaria: task.franja_horaria || '',
      tecnicos: task.tecnicos ? task.tecnicos.map(t => t._id) : [],
      estado: task.estado
    });
    setUbicacionCoords(
      task.ubicacionDireccion?.lat != null && task.ubicacionDireccion?.lng != null
        ? { lat: task.ubicacionDireccion.lat, lng: task.ubicacionDireccion.lng }
        : task.ubicacionMapa?.lat != null &&
            task.ubicacionMapa?.lng != null &&
            (task.ubicacionMapa.fuente === 'direccion' || !task.ubicacionMapa.fuente)
          ? { lat: task.ubicacionMapa.lat, lng: task.ubicacionMapa.lng }
          : null
    );
    setShowCreateModal(true);
  };

  // Aplicar filtros locales (búsqueda por texto)  // Filtrar tareas según el término de búsqueda
  const filteredTasks = tasks.filter(task => {
    const searchLower = searchTerm.toLowerCase();
    return (
      task.titulo.toLowerCase().includes(searchLower) ||
      task.descripcion?.toLowerCase().includes(searchLower) ||
      task.cliente?.toLowerCase().includes(searchLower) ||
      task.direccion?.toLowerCase().includes(searchLower) ||
      task.numero.toLowerCase().includes(searchLower)
    );
  });
  
  // Obtener tareas para la página actual
  const indexOfLastTask = currentPage * tasksPerPage;
  const indexOfFirstTask = indexOfLastTask - tasksPerPage;
  const currentTasks = filteredTasks.slice(indexOfFirstTask, indexOfLastTask);
  
  // Ir a la página anterior
  const goToPreviousPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };
  
  // Ir a la página siguiente
  const goToNextPage = () => {
    if (currentPage < Math.ceil(filteredTasks.length / tasksPerPage)) {
      setCurrentPage(currentPage + 1);
    }
  };
  
  // Manejar selección/deselección de una tarea individual
  const handleSelectTask = (taskId: string) => {
    
    // Crear una nueva copia del array para evitar problemas de referencia
    let newSelectedTasks;
    
    if (selectedTasks.includes(taskId)) {
      newSelectedTasks = selectedTasks.filter(id => id !== taskId);
    } else {
      newSelectedTasks = [...selectedTasks, taskId];
    }
    setSelectedTasks(newSelectedTasks);
  };
  
  // Agrupar tareas por técnico para WhatsApp (respeta filtro de técnico + búsqueda local)
  const groupedTasks = React.useMemo(() => {
    const grouped: Record<string, { tecnico: UserType; tasks: Task[] }> = {};
    const onlyTecnicoId = filters.tecnico || null;

    filteredTasks.forEach((task) => {
      if (!task.tecnicos || task.tecnicos.length === 0) return;

      task.tecnicos.forEach((tecnico) => {
        if (!tecnico || !tecnico._id) return;
        // Si hay filtro de técnico, no mostrar otras tarjetas (tareas multi-asignadas)
        if (onlyTecnicoId && tecnico._id !== onlyTecnicoId) return;

        if (!grouped[tecnico._id]) {
          grouped[tecnico._id] = {
            tecnico: { ...tecnico },
            tasks: [],
          };
        }
        if (!grouped[tecnico._id].tasks.some((t) => t._id === task._id)) {
          grouped[tecnico._id].tasks.push(task);
        }
      });
    });

    // Ordenar por fecha y hora de inicio de franja (ej. 10:00 antes que 13:00)
    Object.values(grouped).forEach((g) => {
      g.tasks.sort(compareTasksBySchedule);
    });

    return grouped;
  }, [filteredTasks, filters.tecnico]);

  const whatsAppGroupedEntries = React.useMemo(() => {
    const q = whatsAppTechQuery.trim().toLowerCase();
    return Object.entries(groupedTasks)
      .filter(([, { tecnico }]) =>
        !q ? true : (tecnico.nombre || '').toLowerCase().includes(q)
      )
      .sort((a, b) =>
        (a[1].tecnico.nombre || '').localeCompare(b[1].tecnico.nombre || '', 'es')
      );
  }, [groupedTasks, whatsAppTechQuery]);

  // Al abrir WhatsApp, enfocar el técnico del filtro (o el único disponible)
  React.useEffect(() => {
    if (!showWhatsAppPanel) return;

    const focusId =
      (filters.tecnico && groupedTasks[filters.tecnico] && filters.tecnico) ||
      (Object.keys(groupedTasks).length === 1 ? Object.keys(groupedTasks)[0] : null);

    if (!focusId) return;
    setSelectedTecnico(focusId);
    setExpandedWhatsAppTecnico(focusId);
  }, [showWhatsAppPanel, filters.tecnico]); // eslint-disable-line react-hooks/exhaustive-deps
  
  // Eliminar múltiples tareas seleccionadas
  const handleDeleteMultipleTasks = async () => {
    if (selectedTasks.length === 0) return;
    const count = selectedTasks.length;

    const CustomToast = ({ closeToast }: { closeToast?: () => void }) => (
      <div>
        <p>¿Estás seguro de que quieres eliminar {count} tareas?</p>
        <div className="flex justify-end mt-2 space-x-2">
          <button
            onClick={async () => {
              try {
                await dispatch(deleteMultipleTasks(selectedTasks)).unwrap();
                setSelectedTasks([]);
                showSuccess(`${count} tareas eliminadas correctamente`);
              } catch (error) {
                console.error('Error deleting tasks:', error);
                showError(getErrorMessage(error, 'Error al eliminar las tareas'));
              }
              closeToast?.();
            }}
            className="px-3 py-1 text-sm text-white bg-red-500 rounded hover:bg-red-600 cursor-pointer"
          >
            Eliminar
          </button>
          <button
            onClick={() => closeToast?.()}
            className="px-3 py-1 text-sm text-gray-700 bg-gray-200 rounded hover:bg-gray-300 cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    );

    toast(<CustomToast />, {
      position: "top-center",
      autoClose: false,
      closeButton: false,
      closeOnClick: false,
      draggable: true,
      className: 'w-full max-w-md',
    });
  };
  
  // Seleccionar/deseleccionar todas las tareas visibles
  const handleSelectAllTasks = () => {
    if (selectedTasks.length === filteredTasks.length) {
      // Si todas están seleccionadas, deseleccionar todas
      setSelectedTasks([]);
    } else {
      // Seleccionar todas las tareas visibles
      setSelectedTasks(filteredTasks.map(task => task._id));
    }
  };
  
  // Selección de tareas de un técnico (exclusiva: un técnico a la vez)
  const handleSelectAllForTecnico = (tecnicoId: string, onlyActive = false) => {
    const tecnicoTasks = groupedTasks[tecnicoId]?.tasks || [];
    const tecnicoTaskIds = tecnicoTasks
      .filter((t) =>
        onlyActive ? t.estado !== 'completada' && t.estado !== 'cancelada' : true
      )
      .map((task) => task._id);

    const allSelected =
      tecnicoTaskIds.length > 0 &&
      tecnicoTaskIds.every((id) => selectedTasks.includes(id)) &&
      selectedTecnico === tecnicoId;

    if (allSelected) {
      setSelectedTasks([]);
      setSelectedTecnico(null);
    } else {
      setSelectedTasks(tecnicoTaskIds);
      setSelectedTecnico(tecnicoId);
      setExpandedWhatsAppTecnico(tecnicoId);
    }
  };

  const handleToggleTaskForTecnico = (tecnicoId: string, taskId: string) => {
    // Cambiar de técnico limpia la selección previa
    if (selectedTecnico && selectedTecnico !== tecnicoId) {
      setSelectedTasks([taskId]);
      setSelectedTecnico(tecnicoId);
      return;
    }
    setSelectedTecnico(tecnicoId);
    setSelectedTasks((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId]
    );
  };
  
  // Generar mensaje de WhatsApp y archivo .ics para el técnico seleccionado
  const generateWhatsAppMessage = (tecnicoId: string) => {
    const tecnico = groupedTasks[tecnicoId]?.tecnico;
    // Verificar si el técnico existe y tiene un teléfono válido (no vacío)
    if (!tecnico || !tecnico.telefono || tecnico.telefono.trim() === '') {
      alert('El técnico no tiene un número de teléfono registrado');
      return;
    }

    // Obtener las tareas del técnico que están seleccionadas
    const tecnicoTasks = groupedTasks[tecnicoId]?.tasks || [];
    // Orden = orden de selección en la lista (no el de carga / franja)
    const orderIndex = new Map(selectedTasks.map((id, i) => [id, i]));
    const selectedTasksForTecnico = tecnicoTasks
      .filter((task) => orderIndex.has(task._id))
      .sort((a, b) => (orderIndex.get(a._id) ?? 0) - (orderIndex.get(b._id) ?? 0));
    
    if (selectedTasksForTecnico.length === 0) {
      alert('No hay tareas seleccionadas para este técnico');
      return;
    }
    
    // Construir el mensaje con formato mejorado
    let message = `*=== TAREAS ASIGNADAS ===*\n\n`;
    
    selectedTasksForTecnico.forEach((task, index) => {
      message += `*TAREA ${index + 1}: ${task.titulo.toUpperCase()}*\n`;
      message += `--------------------------------\n`;
      message += `• *Numero:* ${formatTaskNumeroWhatsApp(task)}\n`;
      if (task.descripcion) message += `• *Descripcion:* ${task.descripcion}\n`;
      if (task.cliente) message += `• *Cliente:* ${task.cliente}\n`;
      if (task.numeroTitular) message += `• *Teléfono del Titular:* ${task.numeroTitular}\n`;
      message += formatTaskLocationWhatsApp(task);
      // Siempre mostrar información sobre la fecha de ejecución
      if (task.fechaEjecucion) {
        // Obtener la fecha original
        const fecha = new Date(task.fechaEjecucion);
        // Ajustar para la zona horaria de Argentina (UTC-3)
        // Añadir un día completo para compensar el problema
        const fechaAjustada = new Date(fecha);
        fechaAjustada.setDate(fecha.getDate() + 1);
        
        message += `• *Fecha de Ejecución:* ${fechaAjustada.toLocaleDateString('es-AR', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric'
        })}`;
        
        // Agregar franja horaria si existe
        if (task.franja_horaria) {
          message += ` - *Horario:* ${task.franja_horaria}`;
        }
        
        message += '\n';
      } else {
        message += `• *Fecha de Ejecución:* No programada\n`;
      }
      message += '\n';
    });
    
    message += '*Tareas listadas correctamente*\n';
    // Codificar el mensaje para URL
    const encodedMessage = encodeURIComponent(message);
    
    // Abrir WhatsApp con el mensaje predefinido
    const whatsappUrl = `https://wa.me/${tecnico.telefono?.replace(/\D/g, '')}?text=${encodedMessage}`;
    window.open(whatsappUrl, '_blank');
    
    return selectedTasksForTecnico;
  };
  
  // Generar y descargar archivo .ics para las tareas seleccionadas (para administradores)
  const handleDownloadCalendar = (tecnicoId: string) => {
    const tecnico = groupedTasks[tecnicoId]?.tecnico;
    if (!tecnico) {
      alert('No se encontró el técnico seleccionado');
      return;
    }
    
    // Obtener las tareas del técnico que están seleccionadas (orden de click)
    const tecnicoTasks = groupedTasks[tecnicoId]?.tasks || [];
    const orderIndex = new Map(selectedTasks.map((id, i) => [id, i]));
    const selectedTasksForTecnico = tecnicoTasks
      .filter((task) => orderIndex.has(task._id))
      .sort((a, b) => (orderIndex.get(a._id) ?? 0) - (orderIndex.get(b._id) ?? 0));
    
    if (selectedTasksForTecnico.length === 0) {
      alert('No hay tareas seleccionadas para este técnico');
      return;
    }
    
    // Generar nombre base del archivo con el nombre del técnico
    const baseFileName = `tareas-${tecnico.nombre.toLowerCase().replace(/\s+/g, '-')}`;
    
    // Descargar el archivo .ics (la fecha actual se añadirá automáticamente)
    downloadICSFile(selectedTasksForTecnico, baseFileName);
  };

  // Generar y descargar archivo .ics para las tareas seleccionadas (para usuarios normales)
  const handleDownloadCalendarForUser = () => {
    if (selectedTasks.length === 0) {
      alert('No hay tareas seleccionadas');
      return;
    }
    
    // Obtener las tareas seleccionadas del usuario actual
    const userSelectedTasks = filteredTasks.filter(task => selectedTasks.includes(task._id));
    
    if (userSelectedTasks.length === 0) {
      alert('No hay tareas seleccionadas');
      return;
    }
    
    // Generar nombre base del archivo con el nombre del usuario
    const baseFileName = `mis-tareas-${user?.nombre?.toLowerCase().replace(/\s+/g, '-') || 'usuario'}`;
    
    // Descargar el archivo .ics (la fecha actual se añadirá automáticamente)
    downloadICSFile(userSelectedTasks, baseFileName);
  };

  // Generar mensaje de WhatsApp para usuario normal
  const generateWhatsAppMessageForUser = () => {
    if (!user || !user.telefono || user.telefono.trim() === '') {
      alert('No tienes un número de teléfono registrado');
      return;
    }
    
    if (selectedTasks.length === 0) {
      alert('No hay tareas seleccionadas');
      return;
    }
    
    // Orden = orden de selección en la lista
    const orderIndex = new Map(selectedTasks.map((id, i) => [id, i]));
    const userSelectedTasks = filteredTasks
      .filter((task) => orderIndex.has(task._id))
      .sort((a, b) => (orderIndex.get(a._id) ?? 0) - (orderIndex.get(b._id) ?? 0));
    
    if (userSelectedTasks.length === 0) {
      alert('No hay tareas seleccionadas');
      return;
    }
    
    // Generar el mensaje para WhatsApp
    let message = `*Recordatorio de Tareas Pendientes*\n\n`;
    message += `Hola ${user.nombre},\n\n`;
    message += `Aquí tienes un resumen de tus tareas pendientes:\n\n`;
    
    userSelectedTasks.forEach((task, index) => {
      message += `*Tarea ${index + 1}: ${task.titulo}*\n`;
      message += `• *Numero:* ${formatTaskNumeroWhatsApp(task)}\n`;
      if (task.descripcion) {
        message += `• *Descripción:* ${task.descripcion}\n`;
      }
      if (task.cliente) {
        message += `• *Cliente:* ${task.cliente}\n`;
      }
      if (task.numeroTitular) {
        message += `• *Teléfono:* ${task.numeroTitular}\n`;
      }
      message += formatTaskLocationWhatsApp(task);
      
      if (task.fechaEjecucion) {
        // Obtener la fecha original
        const fecha = new Date(task.fechaEjecucion);
        // Ajustar para la zona horaria de Argentina (UTC-3)
        // Añadir un día completo para compensar el problema
        const fechaAjustada = new Date(fecha);
        fechaAjustada.setDate(fecha.getDate() + 1);
        
        message += `• *Fecha de Ejecución:* ${fechaAjustada.toLocaleDateString('es-AR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric'
        })}`;
        
        if (task.franja_horaria) {
          message += ` - ${task.franja_horaria}`;
        }
        
        message += '\n';
      } else {
        message += `• *Fecha de Ejecución:* No programada\n`;
      }
      message += '\n';
    });
    
    message += '*Tareas listadas correctamente*\n';
    message += '*Recorda:* Puedes usar este mensaje como recordatorio de tus tareas pendientes.';
    message += '\n\n*Nota:* También puedes descargar estas tareas como eventos para tu calendario.';
    
    // Codificar el mensaje para URL
    const encodedMessage = encodeURIComponent(message);
    
    // Abrir WhatsApp con el mensaje predefinido
    const whatsappUrl = `https://wa.me/${user.telefono?.replace(/\D/g, '')}?text=${encodedMessage}`;
    window.open(whatsappUrl, '_blank');
    
    return userSelectedTasks;
  };

  // Estas funciones se han eliminado porque ya no se utilizan

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Gestión de Tareas"
        description="Administra y organiza todas las tareas del sistema"
        eyebrow="Administración"
        icon={<CheckSquare className="h-5 w-5" />}
        actions={
          <button
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center px-4 py-2.5 border border-transparent text-sm font-medium rounded-lg shadow-sm text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4 mr-2" />
            Nueva Tarea
          </button>
        }
      />

      {/* Upcoming Tasks Filter - Only for Admin */}
      {isAdminRole(user) && (
        <UpcomingTasksFilter
          filters={filters}
          onFiltersChange={handleFiltersChange}
        />
      )}

      {/* Search and Filters */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative mb-3 sm:mb-0">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-blue-500 dark:text-blue-400" />
            <input
              type="text"
              placeholder="Buscar por número, título, cliente o dirección (histórico)..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-10 pr-3 h-10 border border-gray-300 dark:border-gray-600 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-800 text-gray-900 dark:text-white transition-colors"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
            {/* Selección múltiple y eliminación */}
            <div className="flex items-center">
              {selectedTasks.length > 0 ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm bg-blue-50 dark:bg-blue-900/40 text-blue-800 dark:text-blue-100 px-4 py-2 rounded-lg h-10 flex items-center font-medium border border-blue-200 dark:border-blue-800">
                    {selectedTasks.length} {selectedTasks.length === 1 ? 'tarea seleccionada' : 'tareas seleccionadas'}
                  </span>
                  <button
                    onClick={() => setShowStatusChangeModal(true)}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm font-medium flex items-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Cambiar estado
                  </button>
                  <button
                    onClick={handleDeleteMultipleTasks}
                    disabled={selectedTasks.length === 0}
                    className={`px-4 py-2 bg-red-600 text-white rounded-lg ${selectedTasks.length > 0 ? 'opacity-100 hover:bg-red-700' : 'opacity-50 cursor-not-allowed'} transition-colors text-sm font-medium flex items-center gap-2`}
                  >
                    <Trash2 className="h-4 w-4" />
                    Eliminar
                  </button>
                  <button
                    onClick={() => setSelectedTasks([])}
                    className="h-10 px-3 bg-white dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors cursor-pointer border border-gray-300 dark:border-gray-600 flex items-center justify-center"
                    title="Deseleccionar todo"
                  >
                    <X className="h-5 w-5 font-bold" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={handleSelectAllTasks}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors text-sm font-medium flex items-center gap-2 cursor-pointer"
                >
                  <CheckSquare className="h-4 w-4" />
                  Seleccionar tareas
                </button>
              )}
            </div>
            
            {/* Filters Button */}
            <button
              onClick={() => setShowFilters(!showFilters)}
              className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-600 transition-colors flex items-center gap-2 border border-gray-300 dark:border-gray-600 cursor-pointer"
            >
              <Filter className="h-4 w-4" />
              {showFilters ? 'Ocultar filtros' : 'Mostrar filtros'}
              <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${showFilters ? 'transform rotate-180' : ''}`} />
            </button>
            
            {/* Export Text Button */}
            <button
              onClick={() => setShowTextExportModal(true)}
              disabled={selectedTasks.length === 0}
              className={`px-4 py-2 bg-orange-500 text-white rounded-lg ${
                selectedTasks.length > 0 
                  ? 'opacity-100 hover:bg-orange-600' 
                  : 'opacity-50 cursor-not-allowed'
              } transition-colors text-sm font-medium flex items-center gap-2`}
            >
              <FileText className="h-4 w-4" />
              Exportar texto
              {selectedTasks.length > 0 && (
                <span className="ml-1 px-2 py-0.5 bg-white/20 text-white text-xs rounded-full font-bold">
                  {selectedTasks.length}
                </span>
              )}
            </button>

            {/* WhatsApp Button */}
            <button
              onClick={() => setShowWhatsAppPanel(!showWhatsAppPanel)}
              className={`px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors text-sm font-medium flex items-center gap-2 cursor-pointer ${
                selectedTasks.length > 0 ? 'ring-2 ring-offset-2 ring-green-400 dark:ring-green-500' : ''
              }`}
            >
              <Send className="h-4 w-4" />
              {showWhatsAppPanel ? 'Ocultar WhatsApp' : 'Enviar WhatsApp'}
              {selectedTasks.length > 0 && (
                <span className="ml-1 px-2 py-0.5 bg-white/20 text-white text-xs rounded-full font-bold">
                  {selectedTasks.length}
                </span>
              )}
            </button>
            <ListaVistaToggle vista={vistaLista} onChange={setVistaLista} />
          </div>
        </div>
      </div>

      {/* Filtros avanzados */}
      {showFilters && (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-4">
          <div className="flex items-center mb-2">
            <Filter className="h-5 w-5 mr-2 text-orange-500" />
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
              Filtros avanzados
            </h3>
          </div>
          <TasksFilter
            filters={filters}
            onFiltersChange={handleFiltersChange}
          />
        </div>
      )}
      
      {/* Status Change Modal */}
      {showStatusChangeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-6 bg-gray-900/70 backdrop-blur-sm">
          <div className="relative w-full max-w-md lg:max-w-lg xl:max-w-xl bg-white dark:bg-gray-800 rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-6 py-5 bg-gradient-to-r from-blue-600 to-blue-800">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-white">
                  Cambiar estado de {selectedTasks.length} tarea{selectedTasks.length !== 1 ? 's' : ''}
                </h3>
                <button
                  onClick={() => setShowStatusChangeModal(false)}
                  className="text-white/80 hover:text-white transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            
            <div className="p-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Nuevo estado
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as Status)}
                    className="mt-1 block w-full pl-3 pr-10 py-2 text-base border border-gray-300 dark:border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 sm:text-sm rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  >
                    <option value="pendiente">Pendiente</option>
                    <option value="en progreso">En progreso</option>
                    <option value="reprogramada">Reprogramada</option>
                    <option value="completada">Completada</option>
                    <option value="cancelada">Cancelada</option>
                  </select>
                </div>
                
                <div className="flex justify-end space-x-3 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowStatusChangeModal(false)}
                    className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-700 hover:bg-gray-50 dark:hover:bg-gray-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleStatusChange}
                    disabled={isUpdatingStatus}
                    className="inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isUpdatingStatus ? (
                      <>
                        <RefreshCw className="animate-spin -ml-1 mr-2 h-4 w-4" />
                        Actualizando...
                      </>
                    ) : (
                      'Actualizar estado'
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Panel de WhatsApp */}
      {showWhatsAppPanel && (
        <div className="my-4 bg-white dark:bg-gray-800 rounded-lg shadow-md border-t-4 border-green-500 animate-fadeIn transition-all duration-300 ease-in-out" style={{ animationDelay: '200ms' }}>
          <div className="p-4">
            <div className="flex items-center mb-2">
              <Send className="h-5 w-5 mr-2 text-green-500" />
              <h3 className="text-lg font-medium bg-gradient-to-r from-green-500 to-blue-500 bg-clip-text text-transparent">
                Enviar tareas por WhatsApp
              </h3>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
              {isAdminRole(user)
                ? filters.tecnico
                  ? 'Filtro de técnico activo: solo ves ese técnico. Podés marcar tareas abajo y enviar.'
                  : 'Elegí un técnico, marcá las tareas a enviar (un técnico a la vez) y abrí WhatsApp.'
                : 'Envía un recordatorio de tus tareas a tu WhatsApp o descárgalas como eventos para tu calendario.'}
            </p>
          
            <div>
              <div className="space-y-4 py-2">
                {isAdminRole(user) ? (
                  // Panel para administradores
                  Object.keys(groupedTasks).length > 0 ? (
                    <div className="space-y-3">
                      {!filters.tecnico && Object.keys(groupedTasks).length > 4 && (
                        <div className="relative max-w-md">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                          <input
                            type="search"
                            value={whatsAppTechQuery}
                            onChange={(e) => setWhatsAppTechQuery(e.target.value)}
                            placeholder="Buscar técnico…"
                            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                          />
                        </div>
                      )}
                      {filters.tecnico && (
                        <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                          Mostrando solo el técnico del filtro actual.
                        </div>
                      )}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {whatsAppGroupedEntries.map(([tecnicoId, { tecnico, tasks: techTasks }]) => {
                        const selectedCount = techTasks.filter((task) =>
                          selectedTasks.includes(task._id)
                        ).length;
                        const expanded = expandedWhatsAppTecnico === tecnicoId;
                        const activeTasks = techTasks.filter(
                          (t) => t.estado !== 'completada' && t.estado !== 'cancelada'
                        );
                        return (
                        <div key={tecnicoId} className={`border ${selectedTecnico === tecnicoId ? 'border-[#f7941d] bg-orange-50 dark:bg-gray-700/50' : 'border-gray-200 dark:border-gray-700'} rounded-lg p-4 hover:shadow-md transition-shadow`}>
                          <div className="flex flex-col space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center min-w-0">
                                <button 
                                  type="button"
                                  onClick={() => handleSelectAllForTecnico(tecnicoId)}
                                  className="text-gray-500 hover:text-blue-600 dark:text-gray-400 dark:hover:text-blue-400 mr-2 cursor-pointer"
                                  title="Seleccionar todas"
                                >
                                  {selectedCount === techTasks.length && techTasks.length > 0 ? (
                                    <CheckSquare className="h-5 w-5" />
                                  ) : (
                                    <Square className="h-5 w-5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedWhatsAppTecnico(expanded ? null : tecnicoId)
                                  }
                                  className="font-medium text-gray-900 dark:text-white truncate text-left hover:text-blue-600"
                                >
                                  {tecnico.nombre}
                                </button>
                              </div>
                              <div className="text-sm text-gray-500 dark:text-gray-400 whitespace-nowrap">
                                {selectedCount}/{techTasks.length}
                              </div>
                            </div>
                            
                            <div className="flex items-center text-sm text-gray-600 dark:text-gray-300">
                              <Phone className="h-4 w-4 mr-1" />
                              <span className="truncate">{tecnico.telefono || 'Sin teléfono'}</span>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => handleSelectAllForTecnico(tecnicoId, true)}
                                className="text-xs px-2 py-1 rounded-md border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                              >
                                Activas ({activeTasks.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSelectAllForTecnico(tecnicoId, false)}
                                className="text-xs px-2 py-1 rounded-md border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                              >
                                Todas
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedWhatsAppTecnico(expanded ? null : tecnicoId)
                                }
                                className="text-xs px-2 py-1 rounded-md border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                              >
                                {expanded ? 'Ocultar lista' : 'Ver / elegir tareas'}
                              </button>
                            </div>

                            {expanded && (
                              <ul className="max-h-48 overflow-y-auto rounded-md border border-slate-200 dark:border-slate-600 divide-y divide-slate-100 dark:divide-slate-700 bg-white dark:bg-gray-800">
                                {techTasks.map((task) => {
                                  const checked = selectedTasks.includes(task._id);
                                  return (
                                    <li key={task._id}>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleTaskForTecnico(tecnicoId, task._id)
                                        }
                                        className="w-full flex items-start gap-2 px-2.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-700/50"
                                      >
                                        {checked ? (
                                          <CheckSquare className="h-4 w-4 mt-0.5 text-green-600 shrink-0" />
                                        ) : (
                                          <Square className="h-4 w-4 mt-0.5 text-slate-400 shrink-0" />
                                        )}
                                        <span className="min-w-0">
                                          <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                                            {task.vip ? (
                                              <span className="text-amber-700 dark:text-amber-300 mr-1">
                                                VIP
                                              </span>
                                            ) : null}
                                            #{task.numero} · {task.titulo}
                                          </span>
                                          <span className="block text-[11px] text-slate-500 truncate">
                                            {task.fechaEjecucion || 'Sin fecha'}
                                            {task.franja_horaria
                                              ? ` · ${task.franja_horaria}`
                                              : ''}
                                            {task.estado ? ` · ${task.estado}` : ''}
                                          </span>
                                        </span>
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                            
                            <div className="flex flex-col sm:flex-row gap-2">
                              <button
                                onClick={() => {
                                  generateWhatsAppMessage(tecnicoId);
                                }}
                                disabled={!tecnico.telefono || tecnico.telefono.trim() === '' || selectedCount === 0}
                                className={`inline-flex items-center justify-center px-3 py-2 text-sm rounded-md w-full ${
                                  !tecnico.telefono || tecnico.telefono.trim() === '' || selectedCount === 0
                                    ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                    : 'bg-green-600 text-white hover:bg-green-700 cursor-pointer'
                                }`}
                              >
                                <Send className="h-4 w-4 mr-1" />
                                Enviar por WhatsApp
                              </button>
                              <button
                                onClick={() => handleDownloadCalendar(tecnicoId)}
                                disabled={selectedCount === 0}
                                className={`inline-flex items-center justify-center px-3 py-2 text-sm rounded-md w-full ${
                                  selectedCount === 0
                                    ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                                    : 'bg-blue-600 text-white hover:bg-blue-700 cursor-pointer'
                                }`}
                              >
                                <Download className="h-4 w-4 mr-1" />
                                Descargar Calendario
                              </button>
                            </div>
                          </div>
                        </div>
                        );
                      })}
                      </div>
                      {whatsAppGroupedEntries.length === 0 && (
                        <p className="text-gray-500 dark:text-gray-400 py-2 text-center text-sm">
                          Ningún técnico coincide con la búsqueda
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-gray-500 dark:text-gray-400 py-4 text-center">
                      No hay tareas asignadas a técnicos
                      {filters.tecnico ? ' con el filtro actual' : ''}
                    </p>
                  )
                ) : (
                  // Panel para usuarios normales
                  <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-4">
                    <div className="flex flex-col space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center">
                          <span className="font-medium text-gray-900 dark:text-white">
                            Mis tareas seleccionadas
                          </span>
                        </div>
                        <div className="text-sm text-gray-500 dark:text-gray-400">
                          {selectedTasks.length} tareas seleccionadas
                        </div>
                      </div>
                      
                      {user?.telefono ? (
                        <div className="flex items-center text-sm text-gray-600 dark:text-gray-300">
                          <Phone className="h-4 w-4 mr-1" />
                          <span className="truncate">{user.telefono || 'Sin teléfono'}</span>
                        </div>
                      ) : (
                        <div className="text-sm text-yellow-600 dark:text-yellow-400">
                          No tienes un número de teléfono registrado. Contacta al administrador para actualizar tu perfil.
                        </div>
                      )}
                      
                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          onClick={generateWhatsAppMessageForUser}
                          disabled={!user?.telefono || user.telefono.trim() === '' || selectedTasks.length === 0}
                          className={`inline-flex items-center justify-center px-3 py-2 text-sm rounded-md w-full ${
                            !user?.telefono || user.telefono.trim() === '' || selectedTasks.length === 0
                              ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                              : 'bg-green-600 text-white hover:bg-green-700 cursor-pointer'
                          }`}
                        >
                          <Send className="h-4 w-4 mr-1" />
                          Enviar a mi WhatsApp
                        </button>
                        <button
                          onClick={handleDownloadCalendarForUser}
                          disabled={selectedTasks.length === 0}
                          className={`inline-flex items-center justify-center px-3 py-2 text-sm rounded-md w-full ${
                            selectedTasks.length === 0
                              ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
                              : 'bg-blue-600 text-white hover:bg-blue-700 cursor-pointer'
                          }`}
                        >
                          <Download className="h-4 w-4 mr-1" />
                          Descargar Calendario
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tasks List View */}
      {loading ? (
        // List loading skeleton
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="animate-pulse border-b border-gray-200 dark:border-gray-700 p-4">
              <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4 mb-2"></div>
              <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-1/2 mb-4"></div>
              <div className="flex space-x-4">
                <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-1/4"></div>
                <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-1/4"></div>
              </div>
            </div>
          ))}
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="text-center py-10">
          <h3 className="text-lg font-medium">No se encontraron tareas</h3>
          <p>Intenta ajustar los filtros o crear una nueva tarea.</p>
        </div>
      ) : (
        // List View — Cards individuales elevadas alineadas al nuevo sistema visual
        <div className={claseContenedorLista(vistaLista)}>
          {currentTasks.map((task) => vistaLista === 'compacta' ? (
            <div
              key={task._id}
              className="flex items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/40"
              style={{
                borderLeft: taskStatusBorder(task.estado),
                opacity: task.estado === 'cancelada' ? 0.78 : 1
              }}
            >
              <button
                type="button"
                onClick={() => handleSelectTask(task._id)}
                className="text-slate-400 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 p-1 rounded-md cursor-pointer shrink-0"
                aria-label="Seleccionar tarea"
              >
                {selectedTasks.includes(task._id) ? (
                  <CheckSquare className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                ) : (
                  <Square className="h-4 w-4" />
                )}
              </button>
              <Link to={`/tasks/${task._id}`} className="flex-1 min-w-0 flex items-center gap-2 sm:gap-3">
                <span className="text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 whitespace-nowrap">
                  #{task.numero}
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">{task.titulo}</span>
                {task.vip ? (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">VIP</span>
                ) : null}
                <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 truncate max-w-[140px]">{task.cliente || 'Sin cliente'}</span>
                <span className="hidden lg:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {task.fechaEjecucion
                    ? (() => {
                        const fecha = new Date(task.fechaEjecucion);
                        const fechaAjustada = new Date(fecha);
                        fechaAjustada.setDate(fecha.getDate() + 1);
                        return fechaAjustada.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
                      })()
                    : 'Sin fecha'}
                </span>
                <span className={`ml-auto inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${taskStatusBadgeClass(task.estado)}`}>
                  {taskStatusLabel(task.estado)}
                </span>
              </Link>
              {isAdminRole(user) && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(task)}
                    className="p-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 rounded-md"
                    aria-label="Editar tarea"
                  >
                    <Edit className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTask(task._id)}
                    className="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 rounded-md"
                    aria-label="Eliminar tarea"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div 
              key={task._id} 
              className={`group bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 sm:p-5 hover:-translate-y-0.5 hover:border-sky-400/50 transition-all duration-200 relative animate-fadeIn overflow-hidden ${vistaLista === 'tarjetas' ? 'h-full flex flex-col' : ''}`}
              id={`task-${task._id}`}
              style={{
                animationDelay: `${Math.min(currentTasks.indexOf(task) * 30, 240)}ms`,
                borderLeft: taskStatusBorder(task.estado),
                opacity: task.estado === 'cancelada' ? 0.78 : 1
              }}
            >
              {/* Checkbox para seleccionar tarea */}
              <div className="absolute top-3.5 right-3.5 z-10">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSelectTask(task._id);
                  }}
                  className="text-slate-400 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 bg-slate-100/80 dark:bg-slate-700/70 p-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  {selectedTasks.includes(task._id) ? (
                    <CheckSquare className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </button>
              </div>
              <Link 
                to={`/tasks/${task._id}`} 
                className={`flex-1 min-w-0 mb-2 md:mb-0 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors cursor-pointer block ${vistaLista === 'tarjetas' ? 'flex flex-col flex-1' : ''}`}
              >
                <div className="flex flex-col w-full">
                  <div className={`flex w-full ${vistaLista === 'tarjetas' ? 'flex-col items-stretch' : 'items-start'}`}>
                    {/* Left side - Task info */}
                    <div className="flex-1 min-w-0 pr-8">
                      <div className="flex flex-wrap items-center gap-2 mb-2.5">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-md bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800 whitespace-nowrap">
                            #{task.numero}
                          </span>
                          {task.vip ? (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 whitespace-nowrap border border-amber-300 dark:border-amber-700">
                              VIP
                            </span>
                          ) : null}
                        </span>
                        <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors truncate">
                          {task.titulo}
                        </h3>
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium shadow-sm whitespace-nowrap ${taskStatusBadgeClass(task.estado)}`}
                        >
                          {task.estado === 'completada' && <CheckCircle className="h-3 w-3 mr-1" />}
                          {task.estado === 'cancelada' && <XCircle className="h-3 w-3 mr-1" />}
                          {taskStatusLabel(task.estado)}
                        </span>
                      </div>
                      
                      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                        {task.cliente && (
                          <div className="flex items-center px-2 py-1 bg-gray-50 dark:bg-gray-700/50 rounded-md shadow-sm">
                            <User className="h-3 w-3 mr-1.5 text-blue-500 dark:text-blue-400" />
                            <span className="font-medium truncate max-w-[120px]">{task.cliente}</span>
                          </div>
                        )}
                        
                        {task.numeroTitular && (
                          <div className="flex items-center px-2 py-1 bg-gray-50 dark:bg-gray-700/50 rounded-md shadow-sm">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3 mr-1.5 text-green-500 dark:text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                            </svg>
                            <span className="truncate max-w-[100px]">{task.numeroTitular}</span>
                          </div>
                        )}
                        
                        {task.direccion && (
                          <div className="flex items-center px-2 py-1 bg-gray-50 dark:bg-gray-700/50 rounded-md shadow-sm">
                            <MapPin className="h-3 w-3 mr-1.5 text-red-500 dark:text-red-400" />
                            <span className="truncate max-w-[150px]">{task.direccion}</span>
                          </div>
                        )}
                        
                        <div className="flex items-center px-2 py-1 bg-gray-50 dark:bg-gray-700/50 rounded-md shadow-sm">
                          <Calendar className="h-3 w-3 mr-1.5 text-orange-500 dark:text-orange-400" />
                          <span className="whitespace-nowrap">
                            {task.fechaEjecucion 
                              ? (() => {
                                  const fecha = new Date(task.fechaEjecucion);
                                  const fechaAjustada = new Date(fecha);
                                  fechaAjustada.setDate(fecha.getDate() + 1);
                                  return fechaAjustada.toLocaleDateString('es-AR', {
                                    day: '2-digit',
                                    month: '2-digit',
                                    year: 'numeric'
                                  });
                                })()
                              : "Sin fecha"}
                          </span>
                          {task.franja_horaria && (
                            <span className="ml-2 text-xs font-medium bg-gradient-to-r from-blue-100 to-orange-100 text-blue-800 dark:from-blue-900/70 dark:to-orange-900/50 dark:text-blue-200 py-0.5 px-1.5 rounded shadow-sm whitespace-nowrap">
                              {task.franja_horaria}
                            </span>
                          )}
                        </div>
                        
                        {task.tecnicos.length > 0 && (
                          <div className="flex items-center px-2 py-1 bg-gray-50 dark:bg-gray-700/50 rounded-md shadow-sm">
                            <span className="text-xs text-gray-500 dark:text-gray-400 font-medium mr-1">Técnicos:</span>
                            <div className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate max-w-[150px]">
                              {task.tecnicos.map((t: any) => t.nombre).join(', ')}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    {/* Right side - Action buttons */}
                    {isAdminRole(user) && (
                      <div className={`flex items-start space-x-2 flex-shrink-0 ${vistaLista === 'tarjetas' ? 'mt-3 ml-0 pt-0' : 'ml-4 pt-9'}`}>
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openEditModal(task);
                          }}
                          className="p-2 bg-blue-50 hover:bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:hover:bg-blue-800/50 dark:text-blue-400 rounded-md transition-colors duration-200 shadow-sm"
                          aria-label="Editar tarea"
                        >
                          <Edit className="h-4 w-4" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleDeleteTask(task._id);
                          }}
                          className="p-2 bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-900/30 dark:hover:bg-red-800/50 dark:text-red-400 rounded-md transition-colors duration-200 shadow-sm"
                          aria-label="Eliminar tarea"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                  )}
                </div>
              </div>
            </Link>
            </div>
          ))}
          {/* Controles de paginación */}
          <div className={`flex justify-between items-center p-4 border-t border-gray-200 dark:border-gray-700 ${clasePaginacionLista(vistaLista)}`}>
            <div className="flex items-center space-x-2">
              <span className="text-sm text-gray-600 dark:text-gray-400">
                Página {currentPage} de {Math.max(1, Math.ceil(filteredTasks.length / tasksPerPage))}
              </span>
              <div className="flex space-x-2">
                <button
                  onClick={goToPreviousPage}
                  disabled={currentPage === 1}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 ${currentPage === 1 ? 'bg-gray-200 text-gray-500 cursor-not-allowed dark:bg-gray-700 dark:text-gray-400' : 'bg-gray-200 hover:bg-gray-300 text-gray-700 dark:bg-gray-700 dark:hover:bg-gray-600 dark:text-gray-300'}`}
                >
                  <div className="flex items-center">
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                    Anterior
                  </div>
                </button>
                <button
                  onClick={goToNextPage}
                  disabled={currentPage >= Math.ceil(filteredTasks.length / tasksPerPage)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 ${currentPage >= Math.ceil(filteredTasks.length / tasksPerPage) ? 'bg-gray-200 text-gray-500 cursor-not-allowed dark:bg-gray-700 dark:text-gray-400' : 'bg-gray-200 hover:bg-gray-300 text-gray-700 dark:bg-gray-700 dark:hover:bg-gray-600 dark:text-gray-300'}`}
                >
                  <div className="flex items-center">
                    Siguiente
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 ml-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create/Edit Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-gray-900/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="relative w-full max-w-3xl lg:max-w-5xl xl:max-w-6xl 2xl:max-w-7xl bg-white dark:bg-gray-800 rounded-2xl shadow-2xl overflow-hidden my-4">
            <div className="px-6 py-5 bg-gradient-to-r from-blue-600 to-blue-800">
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  {editingTask ? (
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 mr-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  ) : (
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 mr-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                    </svg>
                  )}
                  <h3 className="text-xl font-bold text-white">
                    {editingTask ? 'Editar Tarea' : 'Nueva Tarea'}
                  </h3>
                </div>
                <button
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditingTask(null);
                    resetForm();
                  }}
                  className="p-1.5 rounded-full hover:bg-white/10 transition-colors"
                  aria-label="Cerrar"
                >
                  <X className="h-5 w-5 text-white" />
                </button>
              </div>
            </div>
            
            <div className="p-5 sm:p-6 max-h-[85vh] overflow-y-auto">
              <form onSubmit={editingTask ? handleUpdateTask : handleCreateTask} onKeyDown={preventEnterSubmit} className="space-y-5">
                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Número de Tarea <span className="text-red-500">*</span>
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Hash className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="text"
                      required
                      value={formData.numero}
                      onChange={(e) => setFormData({ ...formData, numero: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="Ej: T-001, 2024-001, etc."
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Título <span className="text-red-500">*</span>
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <FileText className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="text"
                      required
                      value={formData.titulo}
                      onChange={(e) => setFormData({ ...formData, titulo: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="Título de la tarea"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                    Descripción
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute top-3 left-3 text-gray-400">
                      <FileText className="h-4 w-4" />
                    </div>
                    <textarea
                      value={formData.descripcion}
                      onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
                      rows={8}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 min-h-[180px] resize-y"
                      placeholder="Descripción detallada de la tarea"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Cliente
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <User className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="text"
                      value={formData.cliente}
                      onChange={(e) => setFormData({ ...formData, cliente: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="Nombre del cliente"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Proveedor
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <select
                      value={formData.proveedor || ''}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          proveedor: e.target.value,
                        })
                      }
                      className="block w-full pl-3 pr-10 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 appearance-none"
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
                    <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                      <ChevronDown className="h-4 w-4 text-gray-400" />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, vip: !formData.vip })}
                  className={`w-full flex items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors cursor-pointer ${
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
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Phone className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="tel"
                      value={formData.numeroTitular}
                      onChange={(e) => {
                        // Only allow numbers, plus sign, and spaces
                        const value = e.target.value.replace(/[^0-9+\s]/g, '');
                        setFormData({ ...formData, numeroTitular: value });
                      }}
                      onKeyPress={(e) => {
                        // Prevent typing non-numeric characters
                        if (!/[0-9+\s]/.test(e.key)) {
                          e.preventDefault();
                        }
                      }}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="Ej: +54 9 11 12345678"
                      pattern="[0-9+\s]+"
                      title="Solo se permiten números, el signo + y espacios"
                    />
                  </div>
                </div>

                  <AddressAutocomplete
                    label="Dirección"
                    value={formData.direccion}
                    recommendSelect
                    confirmed={Boolean(ubicacionCoords)}
                    onChange={(direccion) => {
                      setFormData({ ...formData, direccion });
                      setUbicacionCoords(null);
                    }}
                    onSelect={(s) => {
                      setFormData((prev) => ({ ...prev, direccion: s.label }));
                      setUbicacionCoords({
                        lat: s.lat,
                        lng: s.lng,
                      });
                    }}
                    inputClassName="!py-3 !bg-gray-50 dark:!bg-gray-700 !border-0"
                  />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Datos extras (piso, depto…)
                    </label>
                    <input
                      type="text"
                      value={formData.direccionExtra}
                      onChange={(e) => setFormData({ ...formData, direccionExtra: e.target.value })}
                      placeholder="Ej. Piso 2D, timbre B"
                      className="block w-full px-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Entre calles
                    </label>
                    <input
                      type="text"
                      value={formData.entreCalles}
                      onChange={(e) => setFormData({ ...formData, entreCalles: e.target.value })}
                      placeholder="Ej. entre San Martín y Belgrano"
                      className="block w-full px-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Especialidad de la tarea
                  </label>
                  <div className="relative">
                    <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <select
                      value={formData.especialidad}
                      onChange={(e) => setFormData({ ...formData, especialidad: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Sin especialidad</option>
                      {especialidades.map((esp) => (
                        <option key={esp._id} value={esp._id}>
                          {esp.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Fecha de Ejecución
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Calendar className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="date"
                      value={formData.fechaEjecucion}
                      onChange={(e) => setFormData({ ...formData, fechaEjecucion: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                      Franja Horaria - Desde
                    </label>
                    <div className="relative">
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 pl-3 flex items-center pointer-events-none">
                        <svg className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </div>
                      <input
                        type="time"
                        value={formData.horaInicio}
                        onChange={(e) => {
                          const newHoraInicio = e.target.value;
                          const newFranjaHoraria = actualizarFranjaHoraria(newHoraInicio, formData.horaFin);
                          setFormData({ 
                            ...formData, 
                            horaInicio: newHoraInicio,
                            franja_horaria: newFranjaHoraria
                          });
                        }}
                        className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Hasta
                    </label>
                    <div className="relative rounded-lg shadow-sm">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <Clock className="h-4 w-4 text-gray-400" />
                      </div>
                      <input
                        type="time"
                        value={formData.horaFin}
                        onChange={(e) => {
                          const newHoraFin = e.target.value;
                          const newFranjaHoraria = actualizarFranjaHoraria(formData.horaInicio, newHoraFin);
                          setFormData({ 
                            ...formData, 
                            horaFin: newHoraFin,
                            franja_horaria: newFranjaHoraria
                          });
                        }}
                        className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                    Estado
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <CheckCircle className="h-4 w-4 text-gray-400" />
                    </div>
                    <select
                      value={formData.estado}
                      onChange={(e) => setFormData({ ...formData, estado: e.target.value as any })}
                      className="block w-full pl-10 pr-10 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 appearance-none"
                    >
                      <option value="pendiente">Pendiente</option>
                      <option value="en progreso">En Progreso</option>
                      <option value="reprogramada">Reprogramada</option>
                      <option value="completada">Completada</option>
                      <option value="cancelada">Cancelada</option>
                    </select>
                    <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                      <ChevronDown className="h-4 w-4 text-gray-400" />
                    </div>
                  </div>
                </div>

                <TecnicoMultiSelect
                  users={users || []}
                  value={formData.tecnicos}
                  onChange={(tecnicos) => setFormData({ ...formData, tecnicos })}
                  hint="Opcional: sin técnico, uno o varios. Sin técnico = beige en el calendario."
                />

                <div className="flex justify-end space-x-3 pt-5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateModal(false);
                      setEditingTask(null);
                      resetForm();
                    }}
                    className="px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 flex items-center cursor-pointer"
                  >
                    {editingTask ? (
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
                        Crear Tarea
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Text Export Modal */}
      {showTextExportModal && (
        <TaskTextExportModal
          tasks={tasks.filter(task => selectedTasks.includes(task._id))}
          onClose={() => setShowTextExportModal(false)}
        />
      )}
    </div>
  );
};

export default TaskList;
