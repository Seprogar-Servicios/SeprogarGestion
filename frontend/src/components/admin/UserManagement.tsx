import { getErrorMessage } from '../../utils/errorMessage';
import React, { useEffect, useMemo, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchUsers, updateUser, createUser, deleteUser, fetchPendingUsers, approveUser } from '../../store/slices/usersSlice';
import { fetchEspecialidades } from '../../store/slices/especialidadesSlice';
import { 
  Users, 
  Search, 
  Edit, 
  Shield,
  User as UserIcon,
  Plus,
  RefreshCw,
  Key,
  Trash2,
  CheckCircle,
  AlertCircle,
  Clock,
  Phone,
  Edit2
} from 'lucide-react';
import api from '../../config/api';
import type { User } from '../../types';
import { toast } from 'react-toastify';
import { showSuccess, showError, showInfo } from '../../utils/toastUtils';
import EmptyCrudState from '../common/EmptyCrudState';
import AdminPageHeader from '../common/AdminPageHeader';
import SessionSortControls from '../common/SessionSortControls';
import { preventEnterSubmit } from '../../utils/formGuards';
import { sortItemsBy, useSessionSort } from '../../hooks/useSessionSort';
import { isAdminRole, isSuperAdmin, roleLabel } from '../../utils/roles';
import AddressAutocomplete from '../common/AddressAutocomplete';
import ListaVistaToggle from '../common/ListaVistaToggle';
import { claseContenedorLista, useListaVista } from '../../hooks/useListaVista';

type UserSortKey = 'nombre' | 'email' | 'rol' | 'createdAt';

/** UI usa 0–100; API/DB guarda fracción 0–1. */
const fractionToPercentInput = (value?: number | null): number | '' => {
  if (value == null || Number.isNaN(Number(value))) return '';
  const n = Number(value);
  if (n > 1) return Math.min(100, Math.max(0, Math.round(n)));
  return Math.min(100, Math.max(0, Math.round(n * 100)));
};

const percentInputToFraction = (value: number | '' | undefined): number => {
  if (value === '' || value == null) return 0;
  const n = Number(value);
  if (Number.isNaN(n)) return 0;
  return Math.min(1, Math.max(0, n / 100));
};

const parsePercentInput = (raw: string): number | '' => {
  if (raw.trim() === '') return '';
  const n = Number(raw);
  if (Number.isNaN(n)) return '';
  return Math.min(100, Math.max(0, n));
};
import EspecialidadesMultiSelect from '../common/EspecialidadesMultiSelect';
import TecnicoColorPicker from './TecnicoColorPicker';
import { nextAvailableColor } from '../../utils/tecnicoColors';

const especialidadIdsOf = (u: User | null | undefined): string[] => {
  if (!u) return [];
  const fromArr = Array.isArray(u.especialidades)
    ? u.especialidades
        .map((e) => (typeof e === 'string' ? e : e?._id || ''))
        .filter(Boolean)
    : [];
  if (fromArr.length) return [...new Set(fromArr)];
  if (u.especialidad) {
    const one = typeof u.especialidad === 'string' ? u.especialidad : u.especialidad._id;
    return one ? [one] : [];
  }
  return [];
};

const UserManagement: React.FC = () => {
  const { user } = useAppSelector((state) => state.auth);
  
  if (!isAdminRole(user)) {
    return (
      <div className="p-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg border-t-4 border-red-500 p-6">
          <div className="flex items-center gap-4">
            <div className="bg-red-100 dark:bg-red-900/30 p-3 rounded-full">
              <Shield className="h-6 w-6 text-red-600 dark:text-red-400" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-red-600 dark:text-red-400">Acceso denegado</h2>
              <p className="text-gray-600 dark:text-gray-300">No tienes permisos de administrador para acceder a esta sección.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }
  const dispatch = useAppDispatch();
  const { users, pendingUsers, loading } = useAppSelector((state) => state.users);
  const { especialidades } = useAppSelector((state) => state.especialidades);
  const viewerIsSuper = isSuperAdmin(user);
  const canAddSuperAdmin = viewerIsSuper;
  const isProtectedSuperAdmin = (target: User | null | undefined) => {
    if (!target || target.rol !== 'super_admin') return false;
    if ((target as any).esSuperAdminPrincipal) return true;
    const email = String(target.email || '').trim().toLowerCase();
    return email === 'superadmin@seprogar.com' || email === 'admin@futurgas.com';
  };

  const canManageUser = (target: User) => {
    if (isSuperAdmin(target) && !viewerIsSuper) return false;
    return true;
  };
  
  const [searchTerm, setSearchTerm] = useState('');
  const [filterRole, setFilterRole] = useState<'all' | 'super_admin' | 'admin' | 'usuario' | 'adminConsorcio'>('all');
  const [activeTab, setActiveTab] = useState<'approved' | 'pending'>('approved');
  const [vistaLista, setVistaLista] = useListaVista('usuarios', 'tarjetas');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showRoleChanger, setShowRoleChanger] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showResetPasswordModal, setShowResetPasswordModal] = useState(false);
  const [resetPasswordUserId, setResetPasswordUserId] = useState<string>('');
  const [resetPasswordResult, setResetPasswordResult] = useState<{success: boolean, message: string, newPassword?: string}>({ success: false, message: '' });

  interface FormData {
    nombre: string;
    email: string;
    telefono: string;
    direccion?: string;
    localidad?: string;
    rol: 'super_admin' | 'admin' | 'usuario' | 'tecnico' | 'adminConsorcio';
    password?: string;
    confirmPassword?: string;
    /** Porcentaje en UI (0–100). Vacío mientras se edita. */
    porcentajeTecnico?: number | '';
    color?: string | null;
    especialidades: string[];
  }

  const takenColors = users
    .filter((u) => u.rol === 'usuario' && u.color)
    .map((u) => u.color as string);

  const [formData, setFormData] = useState<FormData>({
    nombre: '',
    email: '',
    telefono: '',
    direccion: '',
    localidad: '',
    rol: 'usuario',
    password: '',
    confirmPassword: '',
    porcentajeTecnico: 70 as number | '',
    color: null,
    especialidades: [],
  });
  const [editAddressCoords, setEditAddressCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const [showPassword, setShowPassword] = useState(false);
  const [createFormData, setCreateFormData] = useState({
    nombre: '',
    email: '',
    telefono: '',
    direccion: '',
    localidad: '',
    password: '',
    confirmPassword: '',
    rol: 'usuario' as 'super_admin' | 'admin' | 'usuario' | 'adminConsorcio',
    especialidades: [] as string[],
    porcentajeTecnico: 70 as number | '',
    color: '' as string,
  });
  const [createAddressCoords, setCreateAddressCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  useEffect(() => {
    if (isAdminRole(user)) {
      dispatch(fetchUsers());
      dispatch(fetchPendingUsers());
      dispatch(fetchEspecialidades());
    }
  }, [dispatch, user?.rol]);

  const handleResetPassword = async (userId: string) => {
    try {
      // Llamar al endpoint para resetear la contraseña usando la instancia de api
      const response = await api.post(`/usuarios/${userId}/reset-password`, {});
      // Mostrar la nueva contraseña en un toast
      const newPassword = response.data.data.newPassword;
      const message = `
        Contraseña restablecida correctamente
        
        Nueva contraseña: ${newPassword}
        
        Por favor, comparte esta contraseña con el usuario de manera segura.
      `;
      
      showSuccess(message, {
        position: "top-center",
        autoClose: 10000,
        closeOnClick: false,
        draggable: false,
        closeButton: true,
        className: '!max-w-md',
      });
    } catch (error) {
      console.error('Error al restablecer la contraseña:', error);
      showError(getErrorMessage(error, 'Error al restablecer la contraseña'));
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    
    try {
      // Validación de contraseñas si se ingresaron
      if (formData.password && formData.password !== '') {
        if (formData.password.length < 6) {
          showError('La contraseña debe tener al menos 6 caracteres');
          return;
        }
        
        if (formData.password !== formData.confirmPassword) {
          showError('Las contraseñas no coinciden');
          return;
        }
      }

      // Only send the fields that have changed
      const updatedFields: Record<string, unknown> = {};
      Object.entries(formData).forEach(([key, value]) => {
        // Excluir campos de contraseña si están vacíos (no se deben enviar al backend)
        if ((key === 'password' || key === 'confirmPassword') && (!value || value === '')) {
          return;
        }
        if (key === 'especialidades') return;

        if (key === 'porcentajeTecnico') {
          if (formData.rol !== 'usuario') return;
          const next = percentInputToFraction(value as number | '');
          const prev = Number(editingUser.porcentajeTecnico ?? 0);
          if (Math.abs(prev - next) > 1e-9) {
            updatedFields.porcentajeTecnico = next;
          }
          return;
        }

        if (editingUser[key as keyof User] !== value) {
          updatedFields[key] = value;
        }
      });

      const prevEsp = especialidadIdsOf(editingUser).slice().sort().join(',');
      const nextEsp = [...formData.especialidades].slice().sort().join(',');
      if (prevEsp !== nextEsp) {
        updatedFields.especialidades = formData.especialidades;
      }

      if (
        editAddressCoords &&
        (updatedFields.localidad !== undefined || updatedFields.direccion !== undefined)
      ) {
        updatedFields.ubicacionBase = {
          lat: editAddressCoords.lat,
          lng: editAddressCoords.lng,
        };
      }
      
      if (Object.keys(updatedFields).length === 0) {
        showInfo('No se realizaron cambios en el usuario');
        return;
      }

      const resultAction = await dispatch(updateUser({ 
        id: editingUser._id, 
        data: updatedFields as any
      }));
      
      if (updateUser.fulfilled.match(resultAction)) {
        await dispatch(fetchUsers({ force: true }));
        setShowEditModal(false);
        setEditingUser(null);
        resetForm();
        
        showSuccess('Usuario actualizado correctamente');
      } else if (resultAction.payload) {
        // Handle API error with message
        showError(`Error al actualizar: ${resultAction.payload}`);
      }
    } catch (error) {
      console.error('Error updating user:', error);
      showError(getErrorMessage(error, 'Error inesperado al actualizar el usuario'));
    }
  };

  const resetForm = () => {
    setFormData({
      nombre: '',
      email: '',
      telefono: '',
      direccion: '',
      localidad: '',
      rol: 'usuario',
      password: '',
      confirmPassword: '',
      porcentajeTecnico: 70,
      color: null,
      especialidades: [],
    });
    setEditAddressCoords(null);
  };

  const resetCreateForm = () => {
    setCreateFormData({
      nombre: '',
      email: '',
      telefono: '',
      direccion: '',
      localidad: '',
      password: '',
      confirmPassword: '',
      rol: 'usuario' as 'admin' | 'usuario' | 'adminConsorcio',
      especialidades: [],
      porcentajeTecnico: 70,
      color: nextAvailableColor(takenColors) || '',
    });
    setCreateAddressCoords(null);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      // Validate passwords match
      if (createFormData.password !== createFormData.confirmPassword) {
        showError('Las contraseñas no coinciden');
        return;
      }

      // Crear objeto con solo los campos necesarios para la API
      if (createFormData.rol === 'usuario' && !createFormData.color) {
        showError('Elegí un color para el técnico (se usa en el calendario)');
        return;
      }

      const userToCreate = {
        nombre: createFormData.nombre,
        email: createFormData.email,
        telefono: createFormData.telefono,
        direccion: createFormData.direccion || undefined,
        localidad: createFormData.localidad || undefined,
        password: createFormData.password,
        rol: createFormData.rol,
        especialidades:
          createFormData.rol === 'usuario' ? createFormData.especialidades : [],
        porcentajeTecnico:
          createFormData.rol === 'usuario'
            ? percentInputToFraction(createFormData.porcentajeTecnico)
            : undefined,
        color: createFormData.rol === 'usuario' ? createFormData.color : undefined,
        ...(createAddressCoords
          ? {
              ubicacionBase: {
                lat: createAddressCoords.lat,
                lng: createAddressCoords.lng,
              },
            }
          : {}),
      };
      
      await dispatch(createUser(userToCreate)).unwrap();
      await dispatch(fetchUsers({ force: true }));
      setShowCreateModal(false);
      resetCreateForm();
      showSuccess('Usuario creado correctamente');
    } catch (error: any) {
      console.error('Error creating user:', error);
      showError(getErrorMessage(error, 'Error al crear el usuario'));
    }
  };

  const openEditModal = (target: User) => {
    if (!canManageUser(target)) {
      showError('No podés modificar un Super Admin');
      return;
    }
    setEditingUser(target);
    setFormData({
      nombre: target.nombre,
      email: target.email,
      telefono: target.telefono || '',
      direccion: target.direccion || '',
      localidad: target.localidad || '',
      rol: target.rol as FormData['rol'],
      password: '',
      confirmPassword: '',
      porcentajeTecnico: fractionToPercentInput(target.porcentajeTecnico ?? 0.7),
      color: target.color || nextAvailableColor(takenColors) || '',
      especialidades: especialidadIdsOf(target),
    });
    setEditAddressCoords(
      target.ubicacionBase?.lat != null && target.ubicacionBase?.lng != null
        ? { lat: target.ubicacionBase.lat, lng: target.ubicacionBase.lng }
        : null
    );
    setShowRoleChanger(false);
    setShowEditModal(true);
  };

  const handleDeleteUser = async (userId: string, userName: string) => {
    const ConfirmToast = ({ closeToast }: { closeToast?: () => void }) => (
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 overflow-hidden w-full">
        <div className="p-6">
          <div className="flex items-start">
            <div className="flex-shrink-0 flex items-center justify-center h-12 w-12 rounded-full bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400">
              <Trash2 className="h-6 w-6" />
            </div>
            <div className="ml-4">
              <h3 className="text-lg font-medium text-gray-900 dark:text-white">
                Eliminar usuario
              </h3>
              <div className="mt-2">
                <p className="text-sm text-gray-600 dark:text-gray-300">
                  ¿Estás seguro de que deseas eliminar al usuario{" "}
                  <strong>{userName}</strong>? Esta acción no se puede deshacer.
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
                  const resultAction = await dispatch(deleteUser(userId));
                  if (deleteUser.fulfilled.match(resultAction)) {
                    showSuccess('Usuario eliminado correctamente');
                    await dispatch(fetchUsers({ force: true }));
                  } else if (resultAction.payload) {
                    showError(`Error al eliminar: ${resultAction.payload}`);
                  }
                } catch (error) {
                  console.error('Error deleting user:', error);
                  showError(getErrorMessage(error, 'Error inesperado al eliminar el usuario'));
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
  
    toast(<ConfirmToast />, {
      position: "top-center",
      autoClose: false,
      closeOnClick: false,
      draggable: false,
      closeButton: false,
      className: '!bg-transparent !p-0 !shadow-none', // hace transparente el toast container
      bodyClassName: '!p-0',                          // elimina padding extra
    });
  };
  
  
  // Asegurar que solo se muestren usuarios aprobados en la lista de usuarios filtrados
  const filteredUsers = users?.filter(user => {
    // Verificar que el usuario no esté en la lista de pendientes
    const isPending = pendingUsers?.some(pendingUser => pendingUser._id === user._id);
    if (isPending) return false;
    
    const matchesSearch = user.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         user.email.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = filterRole === 'all' || user.rol === filterRole;
    return matchesSearch && matchesRole;
  }) || [];

  const userSortGetters = useMemo(
    () => ({
      nombre: (u: User) => u.nombre,
      email: (u: User) => u.email,
      rol: (u: User) => u.rol,
      createdAt: (u: User) => u.createdAt,
    }),
    []
  );

  const {
    sortKey,
    sortDir,
    setSortKey,
    toggleDir,
    sortedItems: sortedUsers,
  } = useSessionSort<User, UserSortKey>({
    storageKey: 'sort.admin.users',
    defaultKey: 'nombre',
    items: filteredUsers,
    getters: userSortGetters,
  });

  const sortedPendingUsers = useMemo(
    () => sortItemsBy(pendingUsers || [], sortKey, sortDir, userSortGetters),
    [pendingUsers, sortKey, sortDir, userSortGetters]
  );

  return (
    <div className="space-y-6">
      <div data-sepi-target="usuarios-header">
        <AdminPageHeader
          title="Gestión de Usuarios"
          description="Administra usuarios del sistema y aprueba nuevos registros"
          eyebrow="Administración"
          icon={<Users className="h-5 w-5" />}
          actions={
            <button
              data-sepi-target="usuarios-create"
              onClick={() => {
                setActiveTab('approved');
                resetCreateForm();
                setShowCreateModal(true);
              }}
              className="inline-flex items-center px-4 py-2.5 border border-transparent text-sm font-medium rounded-lg shadow-sm text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all duration-200 cursor-pointer"
            >
              <Plus className="h-4 w-4 mr-2" />
              Nuevo Usuario
            </button>
          }
        />
        {pendingUsers && pendingUsers.length > 0 && (
          <div className="mt-3 inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300">
            <AlertCircle className="h-3 w-3 mr-1" />
            {pendingUsers.length} {pendingUsers.length === 1 ? 'usuario pendiente' : 'usuarios pendientes'} de aprobación
          </div>
        )}
      </div>

      {/* KPI Cards por rol (clickeables para filtrar) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            key: 'all' as const,
            label: 'Total aprobados',
            value: users?.length || 0,
            bar: 'bg-blue-500',
            badge: 'bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400',
          },
          {
            key: 'usuario' as const,
            label: 'Técnicos',
            value: (users || []).filter((u) => u.rol === 'usuario' || u.rol === 'tecnico').length,
            bar: 'bg-emerald-500',
            badge: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400',
          },
          {
            key: 'admin' as const,
            label: 'Administradores',
            value: (users || []).filter((u) => u.rol === 'admin' || u.rol === 'super_admin').length,
            bar: 'bg-indigo-500',
            badge: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400',
          },
          {
            key: 'adminConsorcio' as const,
            label: 'Admin Consorcio',
            value: (users || []).filter((u) => u.rol === 'adminConsorcio').length,
            bar: 'bg-amber-500',
            badge: 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400',
          },
        ].map((card) => {
          const isSelected = activeTab === 'approved' && filterRole === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setActiveTab('approved');
                setFilterRole(card.key);
              }}
              className={`relative overflow-hidden text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                isSelected
                  ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/50 dark:bg-blue-900/20'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800'
              }`}
            >
              <div className={`absolute top-0 left-0 right-0 h-1 ${card.bar}`} />
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <span className={`p-2 rounded-xl ${card.badge}`}>
                  <Users className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                {card.value}
              </p>
            </button>
          );
        })}
      </div>
      
      {/* Tabs */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="border-b border-gray-200 dark:border-gray-700">
          <nav className="flex -mb-px">
            <button
              onClick={() => setActiveTab('approved')}
              className={`${activeTab === 'approved' 
                ? 'border-blue-500 text-blue-600 dark:text-blue-400' 
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-200'} 
                whitespace-nowrap py-4 px-6 border-b-2 font-medium text-sm flex items-center transition-colors duration-200`}
            >
              <Users className="h-5 w-5 mr-2" />
              Usuarios Aprobados
            </button>
            <button
              data-sepi-target="usuarios-pendientes"
              onClick={() => setActiveTab('pending')}
              className={`${activeTab === 'pending' 
                ? 'border-yellow-500 text-yellow-600 dark:text-yellow-400' 
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300 dark:text-gray-400 dark:hover:text-gray-200'} 
                whitespace-nowrap py-4 px-6 border-b-2 font-medium text-sm flex items-center transition-colors duration-200 group relative`}
            >
              <Clock className="h-5 w-5 mr-2" />
              Usuarios Pendientes
              {pendingUsers && pendingUsers.length > 0 && (
                <span className="ml-2 inline-flex items-center justify-center h-5 min-w-5 px-1.5 text-xs font-medium text-white bg-yellow-500 rounded-full">
                  {pendingUsers.length}
                </span>
              )}
            </button>
          </nav>
        </div>
        
        {/* Header de usuarios */}
        <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center">
            <h2 className="text-lg font-medium text-gray-900 dark:text-white">
              {activeTab === 'approved' 
                ? `Usuarios del Sistema (${users?.length || 0})` 
                : `Solicitudes Pendientes (${pendingUsers?.length || 0})`}
            </h2>
          </div>
        </div>
      </div>

      {/* Filtros de búsqueda */}
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 mb-6">
        <div className="flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-1 w-full">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Buscar usuarios
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Search className="h-4 w-4 text-gray-400" />
              </div>
              <input
                type="text"
                placeholder="Buscar por nombre o email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 pr-4 py-2 w-full border border-gray-300 dark:border-gray-600 rounded-md bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors duration-200"
              />
            </div>
          </div>
          
          <div className="w-full md:w-auto">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Filtrar por rol
            </label>
            <select
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value as 'all' | 'admin' | 'usuario' | 'adminConsorcio')}
              className="w-full md:w-48 border border-gray-300 dark:border-gray-600 rounded-md px-3 py-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors duration-200"
            >
              <option value="all">Todos los roles</option>
              <option value="adminConsorcio">Admin. Consorcio</option>
              {viewerIsSuper && <option value="super_admin">Super Admins</option>}
              <option value="admin">Administradores</option>
              <option value="usuario">Usuarios</option>
            </select>
          </div>

          <SessionSortControls
            options={[
              { value: 'nombre', label: 'Nombre' },
              { value: 'email', label: 'Email' },
              { value: 'rol', label: 'Rol' },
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

      {/* Content */}
      {/* Pending Users Tab */}
      {activeTab === 'pending' && (
        <div className="space-y-4">
          {pendingUsers && pendingUsers.length > 0 ? (
            <div className={claseContenedorLista(vistaLista)}>
              {sortedPendingUsers.map((pendingUser) => vistaLista === 'compacta' ? (
                <div key={pendingUser._id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/40">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{pendingUser.nombre}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{pendingUser.email}</p>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300">Pendiente</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={async () => {
                        try {
                          await dispatch(approveUser(pendingUser._id)).unwrap();
                          showSuccess('Usuario aprobado exitosamente');
                        } catch (error) {
                          showError(getErrorMessage(error, 'Error al aprobar el usuario'));
                        }
                      }}
                      className="p-1.5 text-slate-400 hover:text-green-500 cursor-pointer"
                      title="Aprobar usuario"
                    >
                      <CheckCircle className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteUser(pendingUser._id, pendingUser.nombre)}
                      className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer"
                      title="Rechazar usuario"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div key={pendingUser._id} className={`bg-white dark:bg-gray-800 rounded-xl shadow-md overflow-hidden border border-gray-200 dark:border-gray-700 hover:shadow-lg hover:scale-[1.02] transition-all duration-300 transform ${vistaLista === 'tarjetas' ? 'h-full' : ''}`}>
                  <div className="bg-yellow-50 dark:bg-yellow-900/20 px-4 py-3 border-b border-yellow-100 dark:border-yellow-900/30">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-medium text-yellow-800 dark:text-yellow-300">Solicitud Pendiente</h3>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300">
                        <Clock className="h-3 w-3 mr-1" />
                        Pendiente
                      </span>
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="flex items-start">
                      <div className="flex-shrink-0">
                        <div className="h-12 w-12 rounded-full bg-yellow-100 dark:bg-yellow-900/30 flex items-center justify-center">
                          <UserIcon className="h-6 w-6 text-yellow-600 dark:text-yellow-400" />
                        </div>
                      </div>
                      <div className="ml-4 flex-1">
                        <h4 className="text-lg font-semibold text-gray-900 dark:text-white">{pendingUser.nombre}</h4>
                        <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">{pendingUser.email}</p>
                        
                        {pendingUser.telefono && (
                          <div className="mt-2 flex items-center text-sm text-gray-500 dark:text-gray-400">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1.5 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                            </svg>
                            {pendingUser.telefono}
                          </div>
                        )}
                        
                        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between">
                          <span className="text-xs text-gray-500 dark:text-gray-400">
                            Registrado: {new Date(pendingUser.createdAt).toLocaleDateString()}
                          </span>
                          <div className="flex space-x-2">
                            <button
                              onClick={async () => {
                                try {
                                  await dispatch(approveUser(pendingUser._id)).unwrap();
                                  showSuccess('Usuario aprobado exitosamente');
                                } catch (error) {
                                  showError(getErrorMessage(error, 'Error al aprobar el usuario'));
                                }
                              }}
                              className="p-2 text-gray-400 hover:text-green-500 transition-colors duration-200 cursor-pointer"
                              title="Aprobar usuario"
                            >
                              <CheckCircle className="h-5 w-5" />
                            </button>
                            <button
                              onClick={() => handleDeleteUser(pendingUser._id, pendingUser.nombre)}
                              className="p-2 text-gray-400 hover:text-red-500 transition-colors duration-200 cursor-pointer"
                              title="Rechazar usuario"
                            >
                              <Trash2 className="h-5 w-5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white dark:bg-gray-800 rounded-xl shadow-md overflow-hidden border border-gray-200 dark:border-gray-700 p-8 text-center">
              <div className="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-yellow-50 dark:bg-yellow-900/20 mb-4">
                <Clock className="h-8 w-8 text-yellow-500 dark:text-yellow-400" />
              </div>
              <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-1">No hay usuarios pendientes</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Todos los usuarios han sido aprobados o no hay nuevos registros pendientes.
              </p>
            </div>
          )}
        </div>
      )}
      
      {/* Approved Users Tab */}
      {activeTab === 'approved' && (
        <div className="space-y-4">
          {loading ? (
            <div className={claseContenedorLista(vistaLista)}>
              {[...Array(6)].map((_, i) => (
                <div key={i} className="bg-white dark:bg-gray-800 rounded-xl shadow-md overflow-hidden border border-gray-200 dark:border-gray-700">
                  <div className="bg-gray-50 dark:bg-gray-700/30 px-4 py-3 border-b border-gray-100 dark:border-gray-700">
                    <div className="animate-pulse h-4 w-32 bg-gray-200 dark:bg-gray-600 rounded"></div>
                  </div>
                  <div className="p-5">
                    <div className="flex items-start">
                      <div className="animate-pulse h-12 w-12 rounded-full bg-gray-200 dark:bg-gray-700 mr-4"></div>
                      <div className="flex-1 space-y-2">
                        <div className="animate-pulse h-5 w-3/4 bg-gray-200 dark:bg-gray-600 rounded"></div>
                        <div className="animate-pulse h-4 w-1/2 bg-gray-200 dark:bg-gray-600 rounded"></div>
                        <div className="animate-pulse h-4 w-2/3 bg-gray-200 dark:bg-gray-600 rounded"></div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : sortedUsers && sortedUsers.length > 0 ? (
            <div className={claseContenedorLista(vistaLista)}>
              {sortedUsers.map((user) => vistaLista === 'compacta' ? (
                <div key={user._id} className="flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2 hover:bg-slate-50 dark:hover:bg-slate-700/40">
                  <div className="flex-1 min-w-0 flex items-center gap-2">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{user.nombre}</p>
                    {user.rol === 'usuario' && user.color && (
                      <span className="inline-block h-3 w-3 rounded-full border border-white shadow ring-1 ring-black/10 shrink-0" style={{ backgroundColor: user.color }} title={`Color calendario: ${user.color}`} />
                    )}
                    <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</span>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200 whitespace-nowrap">{roleLabel(user.rol)}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {canManageUser(user) ? (
                      <>
                        <button
                          onClick={() => {
                            setResetPasswordUserId(user._id);
                            setShowResetPasswordModal(true);
                          }}
                          className="p-1.5 text-slate-400 hover:text-orange-500 cursor-pointer"
                          title="Blanquear contraseña"
                        >
                          <Key className="h-4 w-4" />
                        </button>
                        <button onClick={() => openEditModal(user)} className="p-1.5 text-slate-400 hover:text-blue-500 cursor-pointer" title="Editar usuario">
                          <Edit className="h-4 w-4" />
                        </button>
                        {!isProtectedSuperAdmin(user) && (
                          <button onClick={() => handleDeleteUser(user._id, user.nombre)} className="p-1.5 text-slate-400 hover:text-red-500 cursor-pointer" title="Eliminar usuario">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-purple-600 dark:text-purple-300 font-medium">Protegido</span>
                    )}
                  </div>
                </div>
              ) : (
                <div key={user._id} className={`bg-white dark:bg-gray-800 rounded-xl shadow-md overflow-hidden border border-gray-200 dark:border-gray-700 hover:shadow-lg hover:scale-[1.02] transition-all duration-300 transform ${vistaLista === 'tarjetas' ? 'h-full' : ''}`}>
                  <div className={`px-4 py-3 border-b ${
                    user.rol === 'super_admin'
                      ? 'bg-purple-50 dark:bg-purple-900/20 border-purple-100 dark:border-purple-900/30'
                      : user.rol === 'admin' 
                      ? 'bg-orange-50 dark:bg-orange-900/20 border-orange-100 dark:border-orange-900/30' 
                      : user.rol === 'adminConsorcio'
                      ? 'bg-green-50 dark:bg-green-900/20 border-green-100 dark:border-green-900/30'
                      : 'bg-blue-50 dark:bg-blue-900/20 border-blue-100 dark:border-blue-900/30'
                  }`}>
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-medium">
                        {roleLabel(user.rol)}
                      </h3>
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                        user.rol === 'super_admin'
                          ? 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300'
                          : user.rol === 'admin'
                          ? 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300'
                          : user.rol === 'adminConsorcio'
                          ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
                          : 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                      }`}>
                        <Shield className="h-3 w-3 mr-1" />
                        {roleLabel(user.rol)}
                      </span>
                    </div>
                  </div>
                  <div className="p-5">
                    <div className="flex items-start">
                      <div className="flex-shrink-0">
                        <div className={`h-12 w-12 rounded-full flex items-center justify-center ${
                          user.rol === 'super_admin'
                            ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400'
                            : user.rol === 'admin'
                            ? 'bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400'
                            : user.rol === 'adminConsorcio'
                            ? 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400'
                            : 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400'
                        }`}>
                          {user.rol === 'usuario' ? (
                            <UserIcon className="h-6 w-6" />
                          ) : (
                            <Shield className="h-6 w-6" />
                          )}
                        </div>
                      </div>
                      <div className="ml-4 flex-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-lg font-semibold text-gray-900 dark:text-white">{user.nombre}</h4>
                          {user.rol === 'usuario' && user.color && (
                            <span
                              className="inline-block h-3.5 w-3.5 rounded-full border border-white shadow ring-1 ring-black/10"
                              style={{ backgroundColor: user.color }}
                              title={`Color calendario: ${user.color}`}
                            />
                          )}
                        </div>
                        <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">{user.email}</p>
                        
                        {user.telefono && (
                          <div className="mt-2 flex items-center text-sm text-gray-500 dark:text-gray-400">
                            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1.5 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                            </svg>
                            {user.telefono}
                          </div>
                        )}
                        
                        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between">
                          <span className="text-xs text-gray-500 dark:text-gray-400">
                            Registrado: {new Date(user.createdAt).toLocaleDateString()}
                          </span>
                          <div className="flex items-center space-x-2">
                            {canManageUser(user) ? (
                              <>
                                <button
                                  onClick={() => {
                                    setResetPasswordUserId(user._id);
                                    setShowResetPasswordModal(true);
                                  }}
                                  className="p-2 text-gray-400 hover:text-orange-500 transition-colors duration-200 cursor-pointer"
                                  title="Blanquear contraseña"
                                >
                                  <Key className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={() => openEditModal(user)}
                                  className="p-2 text-gray-400 hover:text-blue-500 transition-colors duration-200 cursor-pointer"
                                  title="Editar usuario"
                                >
                                  <Edit className="h-4 w-4" />
                                </button>
                                {!isProtectedSuperAdmin(user) && (
                                  <button
                                    onClick={() => handleDeleteUser(user._id, user.nombre)}
                                    className="p-2 text-gray-400 hover:text-red-500 transition-colors duration-200 cursor-pointer"
                                    title="Eliminar usuario"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
                              </>
                            ) : (
                              <span className="text-xs text-purple-600 dark:text-purple-300 font-medium">
                                Protegido
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyCrudState
              title="No se encontraron usuarios"
              description="No hay usuarios que coincidan con los filtros actuales, o todavía no hay registros."
              tutorialId="usuarios"
              showTutorial={(users || []).length === 0}
              icon={<Users className="h-8 w-8" />}
            />
          )}
        </div>
      )}

      {/* Reset Password Modal */}
      {showResetPasswordModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm overflow-y-auto h-full w-full z-50 flex items-center justify-center p-3 sm:p-6">
          <div className="relative mx-auto p-6 border w-full max-w-md lg:max-w-lg xl:max-w-xl shadow-xl rounded-lg bg-white dark:bg-gray-800 transition-all">
            <div className="absolute top-4 right-4">
              <button
                onClick={() => {
                  setShowResetPasswordModal(false);
                  setResetPasswordResult({ success: false, message: '' });
                }}
                className="text-gray-400 hover:text-gray-600 dark:text-gray-300 dark:hover:text-white transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            
            <div className="mt-2">
              <div className="flex items-center mb-6">
                <div className="bg-orange-100 dark:bg-orange-900 p-2 rounded-full mr-3">
                  <Key className="h-6 w-6 text-orange-600 dark:text-orange-400" />
                </div>
                <h3 className="text-xl font-semibold text-gray-900 dark:text-white">
                  Blanquear Contraseña
                </h3>
              </div>
              
              {resetPasswordResult.message ? (
                <div className={`p-4 mb-4 rounded-md ${
                  resetPasswordResult.success 
                    ? 'bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800' 
                    : 'bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800'
                }`}>
                  <div className="flex">
                    <div className="flex-shrink-0">
                      {resetPasswordResult.success ? (
                        <svg className="h-5 w-5 text-green-400" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                      ) : (
                        <svg className="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                        </svg>
                      )}
                    </div>
                    <div className="ml-3">
                      <h3 className={`text-sm font-medium ${
                        resetPasswordResult.success ? 'text-green-800 dark:text-green-400' : 'text-red-800 dark:text-red-400'
                      }`}>
                        {resetPasswordResult.message}
                      </h3>
                      {resetPasswordResult.success && resetPasswordResult.newPassword && (
                        <div className="mt-2 text-sm">
                          <p className="text-gray-700 dark:text-gray-300 mb-1">Nueva contraseña generada:</p>
                          <div className="flex items-center">
                            <code className="bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded font-mono text-sm">
                              {resetPasswordResult.newPassword}
                            </code>
                            <button 
                              onClick={() => {
                                navigator.clipboard.writeText(resetPasswordResult.newPassword || '');
                                alert('Contraseña copiada al portapapeles');
                              }}
                              className="ml-2 text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300"
                              title="Copiar al portapapeles"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                              </svg>
                            </button>
                          </div>
                          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
                            Comparta esta contraseña con el usuario de forma segura. El usuario deberá cambiarla en su próximo inicio de sesión.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center py-6">
                  <p className="text-gray-700 dark:text-gray-300 mb-6">
                    ¿Está seguro que desea blanquear la contraseña de este usuario? 
                    <br />
                    <span className="text-sm text-gray-500 dark:text-gray-400 mt-1 block">
                      Se generará una nueva contraseña aleatoria que deberá compartir con el usuario.
                    </span>
                  </p>
                  <div className="flex justify-center space-x-3">
                    <button
                      onClick={() => setShowResetPasswordModal(false)}
                      className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 dark:text-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 rounded-md focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={() => handleResetPassword(resetPasswordUserId)}
                      className="px-4 py-2 text-sm font-medium text-white bg-orange-500 hover:bg-orange-600 rounded-md focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500 flex items-center"
                    >
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Blanquear Contraseña
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      
      {/* Edit User Modal */}
      {showEditModal && editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-6 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-2xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6 bg-gradient-to-r from-blue-600 to-blue-800 p-4 -mx-6 -mt-6 rounded-t-xl">
                <div className="flex items-center space-x-3">
                  <div className="p-2 rounded-full bg-white/20 backdrop-blur-sm">
                    <Edit2 className="h-5 w-5 text-white" />
                  </div>
                  <h3 className="text-xl font-bold text-white">
                    Editar Usuario
                  </h3>
                </div>
                <button
                  onClick={() => {
                    setShowEditModal(false);
                    setEditingUser(null);
                    resetForm();
                  }}
                  className="text-white/70 hover:text-white transition-colors"
                >
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              
              <form onSubmit={handleUpdateUser} onKeyDown={preventEnterSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Nombre
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <UserIcon className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="text"
                      required
                      value={formData.nombre}
                      onChange={(e) => setFormData({ ...formData, nombre: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="Nombre completo"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Email
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="correo@ejemplo.com"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Teléfono
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Phone className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="tel"
                      value={formData.telefono || ''}
                      onChange={(e) => {
                        // Solo permitir números, signo + y espacios
                        const value = e.target.value.replace(/[^0-9+\s]/g, '');
                        setFormData({...formData, telefono: value});
                      }}
                      onKeyPress={(e) => {
                        // Prevenir escribir caracteres no numéricos
                        if (!/[0-9+\s]/.test(e.key)) {
                          e.preventDefault();
                        }
                      }}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="+54 9 11 12345678"
                      pattern="[0-9+\s]+"
                      title="Solo se permiten números, el signo + y espacios"
                    />
                  </div>
                </div>

                <div className="md:col-span-2 xl:col-span-3">
                {(formData.rol === 'usuario' || formData.rol === 'tecnico') ? (
                  <AddressAutocomplete
                    label="Localidad (base del técnico)"
                    mode="localidad"
                    value={formData.localidad || ''}
                    requireSelect
                    confirmed={Boolean(editAddressCoords)}
                    onChange={(localidad) => {
                      setFormData({ ...formData, localidad });
                      setEditAddressCoords(null);
                    }}
                    onSelect={(s) => {
                      setFormData({ ...formData, localidad: s.label });
                      setEditAddressCoords({ lat: s.lat, lng: s.lng });
                    }}
                    inputClassName="!py-3 !bg-gray-50 dark:!bg-gray-700 !border-0"
                  />
                ) : (
                  <AddressAutocomplete
                    label="Dirección"
                    value={formData.direccion || ''}
                    requireSelect
                    confirmed={Boolean(editAddressCoords)}
                    onChange={(direccion) => {
                      setFormData({ ...formData, direccion });
                      setEditAddressCoords(null);
                    }}
                    onSelect={(s) => {
                      setFormData({ ...formData, direccion: s.label });
                      setEditAddressCoords({ lat: s.lat, lng: s.lng });
                    }}
                    placeholder="Dirección del usuario"
                    inputClassName="!py-3 !bg-gray-50 dark:!bg-gray-700 !border-0"
                  />
                )}
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Rol
                  </label>
                  <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50">
                    <div className="flex items-center gap-2 min-w-0">
                      <Shield className="h-4 w-4 text-gray-500 dark:text-gray-400 shrink-0" />
                      <span className="text-sm font-medium text-gray-900 dark:text-white truncate">
                        {roleLabel(formData.rol)}
                      </span>
                      {formData.rol !== editingUser.rol && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200 font-medium">
                          Modificado
                        </span>
                      )}
                    </div>
                    {isProtectedSuperAdmin(editingUser) ? (
                      <span className="shrink-0 text-xs px-2.5 py-1 rounded-full bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200 font-semibold">
                        Protegido
                      </span>
                    ) : viewerIsSuper ? (
                      <button
                        type="button"
                        onClick={() => setShowRoleChanger((prev) => !prev)}
                        className="shrink-0 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors cursor-pointer"
                      >
                        {showRoleChanger ? 'Ocultar' : 'Cambiar rol'}
                      </button>
                    ) : null}
                  </div>

                  {viewerIsSuper && showRoleChanger && !isProtectedSuperAdmin(editingUser) && (
                    <div className="mt-2 p-3 rounded-lg border border-blue-200 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-900/15 space-y-2.5">
                      {editingUser.rol === 'admin' && formData.rol !== 'super_admin' && canAddSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, rol: 'super_admin' })}
                          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                        >
                          <Shield className="h-4 w-4" />
                          Promover a Super Admin
                        </button>
                      )}
                      <div className="relative">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <Shield className="h-4 w-4 text-gray-400 dark:text-gray-500" />
                        </div>
                        <select
                          value={formData.rol}
                          onChange={(e) => setFormData({ ...formData, rol: e.target.value as any })}
                          className="w-full px-3 py-2 pl-9 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 dark:text-white text-sm"
                          required
                        >
                          <option value="usuario">Técnico</option>
                          <option value="admin">Administrador</option>
                          <option value="adminConsorcio">Administrador de Consorcio</option>
                          <option value="super_admin">
                            Super Admin
                          </option>
                        </select>
                      </div>
                      {formData.rol !== editingUser.rol && (
                        <p className="text-xs text-amber-700 dark:text-amber-300">
                          Al guardar, el rol cambiará de <strong>{roleLabel(editingUser.rol)}</strong> a <strong>{roleLabel(formData.rol)}</strong>.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {formData.rol === 'usuario' && (
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Porcentaje Técnico
                    </label>
                    <div className="relative rounded-lg shadow-sm">
                      <input
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min="0"
                        max="100"
                        value={formData.porcentajeTecnico === '' || formData.porcentajeTecnico == null ? '' : formData.porcentajeTecnico}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            porcentajeTecnico: parsePercentInput(e.target.value),
                          })
                        }
                        className="block w-full px-3 py-3 pr-10 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                        placeholder="Ej: 70"
                      />
                      <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                        <span className="text-gray-400 text-sm">%</span>
                      </div>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      Porcentaje del pago que recibe el técnico (0 a 100)
                    </p>
                  </div>
                )}

                {formData.rol === 'usuario' && (
                  <div className="space-y-1 md:col-span-2 xl:col-span-3">
                    <EspecialidadesMultiSelect
                      options={especialidades || []}
                      value={formData.especialidades}
                      onChange={(especialidades) =>
                        setFormData({ ...formData, especialidades })
                      }
                      hint="El técnico aparece en recomendaciones de cualquiera de estas especialidades."
                    />
                  </div>
                )}

                {formData.rol === 'usuario' && (
                  <div className="space-y-1 md:col-span-2 xl:col-span-3">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Color en calendario
                    </label>
                    <TecnicoColorPicker
                      value={formData.color}
                      allowColor={editingUser?.color}
                      takenColors={takenColors}
                      onChange={(color) => setFormData({ ...formData, color })}
                    />
                  </div>
                )}
                </div>

                {/* Campos de contraseña opcionales */}
                <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
                  <div className="mb-3">
                    <p className="text-sm text-gray-600 dark:text-gray-400 font-medium">
                      <Key className="inline h-4 w-4 mr-1" />
                      Cambiar Contraseña (Opcional)
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                      Deja estos campos en blanco si no deseas cambiar la contraseña
                    </p>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Nueva Contraseña
                      </label>
                      <div className="relative rounded-lg shadow-sm">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <Key className="h-4 w-4 text-gray-400" />
                        </div>
                        <input
                          type={showPassword ? "text" : "password"}
                          value={formData.password}
                          onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                          className="block w-full pl-10 pr-10 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                          placeholder="Nueva contraseña (mínimo 6 caracteres)"
                          minLength={6}
                          autoComplete="new-password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center"
                        >
                          {showPassword ? (
                            <svg className="h-4 w-4 text-gray-400 hover:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                            </svg>
                          ) : (
                            <svg className="h-4 w-4 text-gray-400 hover:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                            </svg>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                        Confirmar Contraseña
                      </label>
                      <div className="relative rounded-lg shadow-sm">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <Key className="h-4 w-4 text-gray-400" />
                        </div>
                        <input
                          type={showPassword ? "text" : "password"}
                          value={formData.confirmPassword}
                          onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                          className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                          placeholder="Confirmar nueva contraseña"
                          minLength={6}
                          autoComplete="new-password"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end space-x-3 pt-5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEditModal(false);
                      setEditingUser(null);
                      resetForm();
                    }}
                    className="px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 flex items-center"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    Actualizar
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-3 sm:p-6 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-2xl lg:max-w-4xl xl:max-w-5xl 2xl:max-w-6xl max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <div className="flex items-center justify-between mb-6 bg-gradient-to-r from-blue-600 to-blue-800 p-4 -mx-6 -mt-6 rounded-t-xl">
                <div className="flex items-center space-x-3">
                  <div className="p-2 rounded-full bg-white/20 backdrop-blur-sm">
                    <Plus className="h-5 w-5 text-white" />
                  </div>
                  <h3 className="text-xl font-bold text-white">
                    Nuevo Usuario
                  </h3>
                </div>
                <button
                  onClick={() => {
                    setShowCreateModal(false);
                    resetCreateForm();
                  }}
                  className="text-white/70 hover:text-white transition-colors"
                >
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              
              <form onSubmit={handleCreateUser} onKeyDown={preventEnterSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Nombre
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <UserIcon className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="text"
                      required
                      value={createFormData.nombre}
                      onChange={(e) => setCreateFormData({ ...createFormData, nombre: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="Nombre completo"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Email
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <svg className="h-4 w-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <input
                      type="email"
                      required
                      value={createFormData.email}
                      onChange={(e) => setCreateFormData({ ...createFormData, email: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="correo@ejemplo.com"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Teléfono
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Phone className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type="tel"
                      value={createFormData.telefono}
                      onChange={(e) => {
                        // Solo permitir números, signo + y espacios
                        const value = e.target.value.replace(/[^0-9+\s]/g, '');
                        setCreateFormData({...createFormData, telefono: value});
                      }}
                      onKeyPress={(e) => {
                        // Prevenir escribir caracteres no numéricos
                        if (!/[0-9+\s]/.test(e.key)) {
                          e.preventDefault();
                        }
                      }}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="+54 9 11 12345678"
                      pattern="[0-9+\s]+"
                      title="Solo se permiten números, el signo + y espacios"
                    />
                  </div>
                </div>

                <div className="md:col-span-2 xl:col-span-3">
                {createFormData.rol === 'usuario' ? (
                  <AddressAutocomplete
                    label="Localidad (base del técnico)"
                    mode="localidad"
                    value={createFormData.localidad}
                    requireSelect
                    confirmed={Boolean(createAddressCoords)}
                    onChange={(localidad) => {
                      setCreateFormData({ ...createFormData, localidad });
                      setCreateAddressCoords(null);
                    }}
                    onSelect={(s) => {
                      setCreateFormData({ ...createFormData, localidad: s.label });
                      setCreateAddressCoords({ lat: s.lat, lng: s.lng });
                    }}
                    inputClassName="!py-3 !bg-gray-50 dark:!bg-gray-700 !border-0"
                  />
                ) : (
                  <AddressAutocomplete
                    label="Dirección"
                    value={createFormData.direccion}
                    requireSelect
                    confirmed={Boolean(createAddressCoords)}
                    onChange={(direccion) => {
                      setCreateFormData({ ...createFormData, direccion });
                      setCreateAddressCoords(null);
                    }}
                    onSelect={(s) => {
                      setCreateFormData({ ...createFormData, direccion: s.label });
                      setCreateAddressCoords({ lat: s.lat, lng: s.lng });
                    }}
                    placeholder="Dirección del usuario"
                    inputClassName="!py-3 !bg-gray-50 dark:!bg-gray-700 !border-0"
                  />
                )}
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Contraseña
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Key className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={createFormData.password}
                      onChange={(e) => setCreateFormData({ ...createFormData, password: e.target.value })}
                      className="block w-full pl-10 pr-10 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-500 dark:hover:text-gray-300"
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? (
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Confirmar Contraseña
                  </label>
                  <div className="relative rounded-lg shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <Key className="h-4 w-4 text-gray-400" />
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={createFormData.confirmPassword}
                      onChange={(e) => setCreateFormData({ ...createFormData, confirmPassword: e.target.value })}
                      className="block w-full pl-10 pr-3 py-3 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                      placeholder="••••••••"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Rol
                  </label>
                  <div className="relative">
                    <select
                      value={createFormData.rol}
                      onChange={(e) => setCreateFormData({ ...createFormData, rol: e.target.value as 'super_admin' | 'admin' | 'usuario' | 'adminConsorcio' })}
                      className="appearance-none block w-full pl-3 pr-10 py-3 text-base border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                    >
                      <option value="usuario">Tecnico</option>
                      <option value="admin">Administrador</option>
                      <option value="adminConsorcio">Admin. de Consorcio</option>
                      {viewerIsSuper && canAddSuperAdmin && (
                        <option value="super_admin">Super Admin</option>
                      )}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-2 text-gray-400">
                      <svg className="fill-current h-4 w-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">
                        <path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" />
                      </svg>
                    </div>
                  </div>
                </div>

                {createFormData.rol === 'usuario' && (
                  <div className="space-y-1">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Porcentaje Técnico
                    </label>
                    <div className="relative rounded-lg shadow-sm">
                      <input
                        type="number"
                        inputMode="numeric"
                        step="1"
                        min="0"
                        max="100"
                        value={
                          createFormData.porcentajeTecnico === '' ||
                          createFormData.porcentajeTecnico == null
                            ? ''
                            : createFormData.porcentajeTecnico
                        }
                        onChange={(e) =>
                          setCreateFormData({
                            ...createFormData,
                            porcentajeTecnico: parsePercentInput(e.target.value),
                          })
                        }
                        className="block w-full px-3 py-3 pr-10 border-0 bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
                        placeholder="Ej: 70"
                      />
                      <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                        <span className="text-gray-400 text-sm">%</span>
                      </div>
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      Porcentaje del pago (0 a 100)
                    </p>
                  </div>
                )}

                {createFormData.rol === 'usuario' && (
                  <div className="space-y-1 md:col-span-2 xl:col-span-3">
                    <EspecialidadesMultiSelect
                      options={especialidades || []}
                      value={createFormData.especialidades}
                      onChange={(especialidades) =>
                        setCreateFormData({ ...createFormData, especialidades })
                      }
                      hint="Podés asignar varias; el técnico entra en recomendaciones de todas."
                    />
                  </div>
                )}

                {createFormData.rol === 'usuario' && (
                  <div className="space-y-1 md:col-span-2 xl:col-span-3">
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                      Color en calendario
                    </label>
                    <TecnicoColorPicker
                      value={createFormData.color}
                      takenColors={takenColors}
                      onChange={(color) => setCreateFormData({ ...createFormData, color })}
                    />
                  </div>
                )}
                </div>


                <div className="mt-6 flex justify-end space-x-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateModal(false);
                      resetCreateForm();
                    }}
                    className="px-4 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white dark:hover:bg-gray-600 transition-colors duration-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2.5 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-lg shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors duration-200 flex items-center cursor-pointer"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Crear Usuario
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

export default UserManagement;
