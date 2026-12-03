import React, { useState, useEffect } from 'react';
import { useAppSelector } from '../../store';
import type { TaskFilters, User } from '../../types';
import { isAdminRole } from '../../utils/roles';

interface TasksFilterProps {
  filters: TaskFilters;
  onFiltersChange: (filters: TaskFilters) => void;
}

const TasksFilter: React.FC<TasksFilterProps> = ({ filters, onFiltersChange }) => {
  const { users } = useAppSelector((state) => state.users);
  const [tecnico, setTecnico] = useState<string>(filters.tecnico || '');
  const [estado, setEstado] = useState<string>(filters.estado || '');
  const [fechaDesde, setFechaDesde] = useState<string>('');
  const [fechaEjecucion, setFechaEjecucion] = useState<string>('');

  // Filtrar usuarios que son técnicos (rol 'usuario')
  const tecnicos = users?.filter((user: User) => user.rol === 'usuario' && user.aprobado) || [];

  // Set initial filters on mount
  useEffect(() => {
    // Don't set any date filter by default to show all tasks
    if (Object.keys(filters).length === 0) {
      onFiltersChange({});
    }
  }, []);

  const handleApplyFilters = () => {
    const newFilters: TaskFilters = { ...filters };

    if (tecnico) {
      newFilters.tecnico = tecnico;
      newFilters.ventana = 'none';
      delete newFilters.upcomingFilter;
      delete newFilters.fechaDesde;
      delete newFilters.fechaHasta;
    } else {
      delete newFilters.tecnico;
      delete newFilters.ventana;
      if (!fechaDesde && !fechaEjecucion) {
        newFilters.upcomingFilter = filters.upcomingFilter || 'opsWindow';
      }
    }

    if (estado) {
      newFilters.estado = estado;
    } else {
      delete newFilters.estado;
    }

    if (fechaDesde) {
      newFilters.fechaDesde = fechaDesde;
      delete newFilters.upcomingFilter;
      delete newFilters.ventana;
    }

    if (fechaEjecucion) {
      newFilters.fechaEjecucion = fechaEjecucion;
      newFilters.fechaDesde = fechaEjecucion;
      newFilters.fechaHasta = fechaEjecucion;
      delete newFilters.upcomingFilter;
      delete newFilters.ventana;
    }

    onFiltersChange(newFilters);
  };

  const handleClearFilters = () => {
    setTecnico('');
    setEstado('');
    setFechaDesde('');
    setFechaEjecucion('');
    onFiltersChange({ upcomingFilter: 'opsWindow' });
  };

  const { user } = useAppSelector((state) => state.auth);
  const isAdmin = isAdminRole(user);

  return (
    <div className="bg-white dark:bg-gray-800 p-4 rounded-lg shadow mb-6">
      <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-4">Filtros</h3>
      
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {isAdmin && (
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Técnico asignado
              </label>
              <select
                value={tecnico}
                onChange={(e) => {
                  setTecnico(e.target.value);
                  // Técnico elegido → histórico de ese técnico (sin ventana de 3 semanas)
                  const newFilters: TaskFilters = { ...filters };
                  if (e.target.value) {
                    newFilters.tecnico = e.target.value;
                    newFilters.ventana = 'none';
                    delete newFilters.fechaDesde;
                    delete newFilters.fechaHasta;
                    delete newFilters.upcomingFilter;
                  } else {
                    delete newFilters.tecnico;
                    delete newFilters.ventana;
                    newFilters.upcomingFilter = 'opsWindow';
                  }

                  if (fechaDesde && !e.target.value) {
                    newFilters.fechaDesde = fechaDesde;
                  }

                  onFiltersChange(newFilters);
                }}
                className="w-full border border-gray-300 dark:border-gray-600 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              >
                <option value="">Todos los técnicos</option>
                {tecnicos.map((tecnico) => (
                  <option key={tecnico._id} value={tecnico._id}>
                    {tecnico.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Filtro por Estado */}
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Estado
            </label>
            <select
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
              className="w-full border border-gray-300 dark:border-gray-600 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
            >
              <option value="">Todos los estados</option>
              <option value="pendiente">Pendiente</option>
              <option value="en progreso">En progreso</option>
              <option value="completada">Completada</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </div>
        </div>

        {(
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Fecha desde
            </label>
            <input
              type="date"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              className="w-full border border-gray-300 dark:border-gray-600 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
            />
          </div>
        )}

        {(
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Fecha de Ejecución
            </label>
            <input
              type="date"
              value={fechaEjecucion}
              onChange={(e) => setFechaEjecucion(e.target.value)}
              className="w-full border border-gray-300 dark:border-gray-600 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
            />
          </div>
        )}

        <div className="flex space-x-2 pt-2">
          <button
            onClick={handleApplyFilters}
            className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 px-4 rounded-md text-sm font-medium cursor-pointer"
          >
            Aplicar filtros
          </button>
          <button
            onClick={handleClearFilters}
            className="flex-1 bg-gray-200 dark:bg-gray-600 hover:bg-gray-300 dark:hover:bg-gray-500 text-gray-800 dark:text-white py-2 px-4 rounded-md text-sm font-medium cursor-pointer"
          >
            Limpiar filtros
          </button>
        </div>
      </div>
    </div>
  );
};

export default TasksFilter;
