export const TASK_STATUS_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  'en progreso': 'En progreso',
  reprogramada: 'Reprogramada',
  completada: 'Completada',
  cancelada: 'Cancelada',
};

export const taskStatusLabel = (estado?: string) =>
  TASK_STATUS_LABEL[String(estado || '').toLowerCase()] || estado || '';

export const taskStatusBadgeClass = (estado?: string) => {
  switch (String(estado || '').toLowerCase()) {
    case 'pendiente':
      return 'bg-gradient-to-r from-yellow-100 to-yellow-200 text-yellow-800 dark:from-yellow-900/70 dark:to-yellow-800/70 dark:text-yellow-200';
    case 'en progreso':
      return 'bg-gradient-to-r from-blue-100 to-blue-200 text-blue-800 dark:from-blue-900/70 dark:to-blue-800/70 dark:text-blue-200';
    case 'reprogramada':
      return 'bg-gradient-to-r from-orange-100 to-orange-200 text-orange-900 dark:from-orange-900/70 dark:to-orange-800/70 dark:text-orange-100';
    case 'completada':
      return 'bg-gradient-to-r from-green-100 to-green-200 text-green-800 dark:from-green-900/70 dark:to-green-800/70 dark:text-green-200';
    case 'cancelada':
      return 'bg-gradient-to-r from-red-100 to-red-200 text-red-800 dark:from-red-900/70 dark:to-red-800/70 dark:text-red-200';
    default:
      return 'bg-gray-100 text-gray-800 dark:bg-gray-700/50 dark:text-gray-300';
  }
};

export const taskStatusBorder = (estado?: string) => {
  switch (String(estado || '').toLowerCase()) {
    case 'completada':
      return '4px solid #22c55e';
    case 'en progreso':
      return '4px solid #3b82f6';
    case 'reprogramada':
      return '4px solid #f97316';
    case 'cancelada':
      return '4px solid #ef4444';
    default:
      return '4px solid #f59e0b';
  }
};

export const isTaskStartable = (estado?: string) =>
  estado === 'pendiente' || estado === 'reprogramada';
