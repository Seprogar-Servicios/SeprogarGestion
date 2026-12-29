import { createSlice, createAsyncThunk, type PayloadAction } from '@reduxjs/toolkit';
import api from '../../config/api';
import type { Task, TaskFilters } from '../../types';

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

interface TasksState {
  tasks: Task[];
  currentTask: Task | null;
  loading: boolean;
  error: string | null;
  loadingDetail: boolean;
  detailError: string | null;
  filters: TaskFilters;
}

const initialState: TasksState = {
  tasks: [],
  currentTask: null,
  loading: false,
  error: null,
  loadingDetail: false,
  detailError: null,
  filters: {},
};

// Helper function to get local date string in YYYY-MM-DD format
const getLocalDateString = (date: Date) => {
  // Use local timezone for date parts
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getUpcomingDateRange = (filter: string) => {
  const now = new Date();
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);

  if (!filter) return {};

  switch (filter) {
    case 'day': {
      // Tareas con ejecución hoy (carga mínima del día a día)
      const ymd = getLocalDateString(today);
      return {
        fechaDesde: ymd,
        fechaHasta: ymd,
      };
    }

    case 'yesterday': {
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      const ymd = getLocalDateString(yesterday);
      return {
        fechaDesde: ymd,
        fechaHasta: ymd,
      };
    }

    case 'tomorrow': {
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);
      const ymd = getLocalDateString(tomorrow);
      return {
        fechaDesde: ymd,
        fechaHasta: ymd,
      };
    }

    case 'today': {
      // Tareas creadas hoy
      const createdToday = new Date();
      createdToday.setHours(0, 0, 0, 0);
      const tomorrow = new Date(createdToday);
      tomorrow.setDate(createdToday.getDate() + 1);

      return {
        fechaDesde: getLocalDateString(createdToday),
        fechaHasta: getLocalDateString(tomorrow),
        field: 'fechaCreacion',
        useCreatedAt: 'true',
      };
    }

    case 'opsWindow': {
      // Semana anterior + actual + siguiente (lun–dom)
      const dayOfWeek = today.getDay();
      const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      const mondayThis = new Date(today);
      mondayThis.setDate(today.getDate() + diffToMon);
      const mondayPrev = new Date(mondayThis);
      mondayPrev.setDate(mondayThis.getDate() - 7);
      const sundayNext = new Date(mondayThis);
      sundayNext.setDate(mondayThis.getDate() + 13);
      return {
        fechaDesde: getLocalDateString(mondayPrev),
        fechaHasta: getLocalDateString(sundayNext),
      };
    }

    case 'past': {
      // Tareas hasta ayer (inclusive)
      const yesterday = new Date(today);
      yesterday.setDate(today.getDate() - 1);
      return { 
        fechaHasta: getLocalDateString(yesterday)
      };
    }

    case 'current':
      // Desde hoy en adelante
      return { 
        fechaDesde: getLocalDateString(today)
      };

    case 'next24h': {
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);
      return {
        fechaDesde: getLocalDateString(today),
        fechaHasta: getLocalDateString(tomorrow),
      };
    }

    case 'next48h': {
      const dayAfterTomorrow = new Date(today);
      dayAfterTomorrow.setDate(today.getDate() + 2);
      return {
        fechaDesde: getLocalDateString(today),
        fechaHasta: getLocalDateString(dayAfterTomorrow),
      };
    }

    case 'nextWeek': {
      const nextMonday = new Date(today);
      let offset = (1 + 7 - today.getDay()) % 7;
      if (offset === 0) offset = 7;
      nextMonday.setDate(today.getDate() + offset);

      const nextSunday = new Date(nextMonday);
      nextSunday.setDate(nextMonday.getDate() + 6);

      return {
        fechaDesde: getLocalDateString(nextMonday),
        fechaHasta: getLocalDateString(nextSunday),
      };
    }

    case 'nextMonth': {
      const firstDayNextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1);
      const lastDayNextMonth = new Date(today.getFullYear(), today.getMonth() + 2, 0);

      return {
        fechaDesde: getLocalDateString(firstDayNextMonth),
        fechaHasta: getLocalDateString(lastDayNextMonth),
      };
    }

    default:
      return {};
  }
};


// Async thunks
export const fetchTaskById = createAsyncThunk(
  'tasks/fetchTaskById',
  async (taskId: string, { rejectWithValue }) => {
    try {
      const response = await api.get<ApiResponse<Task>>(`/tareas/${taskId}`);
      return response.data.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Error al cargar la tarea');
    }
  }
);

export const fetchTasks = createAsyncThunk(
  'tasks/fetchTasks',
  async (filters: TaskFilters = {}, { rejectWithValue, signal }) => {
    try {
      const params = new URLSearchParams();
      const searching = Boolean(filters.q && String(filters.q).trim().length >= 2);
      // Histórico amplio: búsqueda o ventana=none (filtro técnico admin lo setea en UI)
      const expandHistory = searching || filters.ventana === 'none';

      if (
        !expandHistory &&
        filters.upcomingFilter &&
        filters.upcomingFilter !== 'custom'
      ) {
        const dateRange = getUpcomingDateRange(filters.upcomingFilter);
        if (!filters.fechaDesde && !filters.fechaHasta) {
          Object.entries(dateRange).forEach(([key, value]) => {
            if (value !== undefined && value !== null) {
              if (key === 'useCreatedAt') {
                params.set(key, 'true');
              } else if (key !== 'field') {
                params.set(key, String(value));
              }
            }
          });
        }
      }

      if (expandHistory && !searching && !filters.fechaDesde && !filters.fechaHasta) {
        params.set('ventana', 'none');
      }

      Object.entries(filters).forEach(([key, value]) => {
        if (value === undefined || value === null || key === 'upcomingFilter') return;
        if (searching && (key === 'fechaDesde' || key === 'fechaHasta')) return;
        if (key === 'ventana' && params.has('ventana')) return;

        if (key === 'tecnico') {
          params.append('usuario', String(value));
          return;
        }

        if (key === 'fechaDesde' || key === 'fechaHasta') {
          if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
            params.append(key, value);
          } else {
            try {
              const date = new Date(value);
              if (!isNaN(date.getTime())) {
                params.append(key, getLocalDateString(date));
              }
            } catch (e) {
              console.error(`Error processing date ${key}:`, e);
            }
          }
          return;
        }

        params.append(key, String(value));
      });

      const response = await api.get<ApiResponse<Task[]>>(`/tareas?${params.toString()}`, {
        signal,
      });
      return response.data.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Error al cargar tareas');
    }
  }
);

export const fetchTasksResumen = createAsyncThunk(
  'tasks/fetchTasksResumen',
  async (filters: { usuario?: string } = {}, { rejectWithValue }) => {
    try {
      const params = new URLSearchParams();
      if (filters.usuario) params.set('usuario', filters.usuario);
      const response = await api.get<
        ApiResponse<{
          total: number;
          pendiente: number;
          'en progreso': number;
          reprogramada: number;
          completada: number;
          cancelada: number;
          hoy: number;
        }>
      >(`/tareas/resumen?${params.toString()}`);
      return response.data.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Error al cargar resumen');
    }
  }
);

export const createTask = createAsyncThunk(
  'tasks/createTask',
  async (taskData: Partial<Task>, { rejectWithValue }) => {
    try {
      const { sanitizeTaskPayload } = await import('../../utils/errorMessage');
      const payload = sanitizeTaskPayload(taskData as Record<string, any>);
      const response = await api.post<ApiResponse<Task>>('/tareas', payload);
      return response.data.data;
    } catch (error: any) {
      const { getErrorMessage } = await import('../../utils/errorMessage');
      return rejectWithValue(getErrorMessage(error, 'Error al crear la tarea'));
    }
  }
);

export const updateTask = createAsyncThunk(
  'tasks/updateTask',
  async ({ id, data }: { id: string; data: any }, { rejectWithValue }) => {
    try {
      const { sanitizeTaskPayload } = await import('../../utils/errorMessage');
      // Ensure tecnicos is an array of strings (user IDs) — 0, 1 o N
      const taskData = sanitizeTaskPayload({ ...data });

      // Si pasa a "en progreso", intentar GPS del dispositivo
      if (taskData.estado === 'en progreso' && !taskData.ubicacionMapa) {
        try {
          const { getCurrentPosition } = await import('../../utils/geolocation');
          const coords = await getCurrentPosition(6000);
          if (coords) {
            taskData.ubicacionMapa = {
              lat: coords.lat,
              lng: coords.lng,
              fuente: 'gps',
            };
          }
        } catch {
          // sin GPS: el backend geocodifica dirección del técnico/tarea
        }
      }
      
      const response = await api.put<ApiResponse<Task>>(`/tareas/${id}`, taskData);
      return response.data.data;
    } catch (error: any) {
      const { getErrorMessage } = await import('../../utils/errorMessage');
      return rejectWithValue(getErrorMessage(error, 'Error al actualizar la tarea'));
    }
  }
);

export const deleteTask = createAsyncThunk(
  'tasks/deleteTask',
  async (id: string, { rejectWithValue }) => {
    try {
      await api.delete(`/tareas/${id}`);
      return id;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Error al eliminar tarea');
    }
  }
);

export const deleteMultipleTasks = createAsyncThunk(
  'tasks/deleteMultipleTasks',
  async (ids: string[], { rejectWithValue }) => {
    try {
      const response = await api.post('/tareas/delete-multiple', { ids });
      return { ids, response: response.data };
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Error al eliminar tareas');
    }
  }
);

export const fetchCalendarTasks = createAsyncThunk(
  'tasks/fetchCalendarTasks',
  async (filters: TaskFilters = {}, { rejectWithValue }) => {
    try {
      const params = new URLSearchParams();

      if (filters.upcomingFilter && filters.upcomingFilter !== 'custom') {
        const dateRange = getUpcomingDateRange(filters.upcomingFilter);
        Object.entries(dateRange).forEach(([key, value]) => {
          if (!value || key === 'field' || key === 'useCreatedAt') return;
          if (key === 'fechaDesde') params.append('desde', String(value));
          else if (key === 'fechaHasta') params.append('hasta', String(value));
        });
      }

      Object.entries(filters).forEach(([key, value]) => {
        if (value && key !== 'upcomingFilter' && key !== 'q') {
          let paramKey = key;
          if (key === 'fechaDesde' || key === 'fechaInicio') paramKey = 'desde';
          if (key === 'fechaHasta' || key === 'fechaFin') paramKey = 'hasta';
          if (key === 'tecnico') paramKey = 'usuario';
          params.append(paramKey, String(value));
        }
      });

      const response = await api.get<ApiResponse<Task[]>>(`/tareas/calendario?${params.toString()}`);
      return response.data.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Error al cargar calendario');
    }
  }
);

const tasksSlice = createSlice({
  name: 'tasks',
  initialState,
  reducers: {
    clearError: (state) => {
      state.error = null;
    },
    setFilters: (state, action: PayloadAction<TaskFilters>) => {
      // Reemplazo completo: permite limpiar q / fechas / upcomingFilter
      const next: TaskFilters = {};
      Object.entries(action.payload || {}).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          (next as Record<string, unknown>)[key] = value;
        }
      });
      state.filters = next;
    },
    clearCurrentTask: (state) => {
      state.currentTask = null;
      state.detailError = null;
      state.loadingDetail = false;
    },
    setCurrentTask: (state, action: PayloadAction<Task | null>) => {
      state.currentTask = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      // Fetch tasks
      .addCase(fetchTasks.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchTasks.fulfilled, (state, action) => {
        state.loading = false;
        state.tasks = action.payload;
      })
      .addCase(fetchTasks.rejected, (state, action) => {
        if (action.meta.aborted || action.error?.name === 'AbortError') {
          return;
        }
        state.loading = false;
        state.error = action.payload as string;
      })
      // Fetch task by ID (estado independiente para no chocar con fetchTasks/calendario)
      .addCase(fetchTaskById.pending, (state) => {
        state.loadingDetail = true;
        state.detailError = null;
      })
      .addCase(fetchTaskById.fulfilled, (state, action) => {
        state.loadingDetail = false;
        state.detailError = null;
        state.currentTask = action.payload;
      })
      .addCase(fetchTaskById.rejected, (state, action) => {
        state.loadingDetail = false;
        state.detailError = action.payload as string;
      })
      // Create task
      .addCase(createTask.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(createTask.fulfilled, (state, action) => {
        state.loading = false;
        state.tasks.push(action.payload);
      })
      .addCase(createTask.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      // Update task
      .addCase(updateTask.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(updateTask.fulfilled, (state, action) => {
        state.loading = false;
        const index = state.tasks.findIndex(task => task._id === action.payload._id);
        if (index !== -1) {
          state.tasks[index] = action.payload;
        }
        if (state.currentTask?._id === action.payload._id) {
          state.currentTask = action.payload;
        }
      })
      .addCase(updateTask.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      // Delete task
      .addCase(deleteTask.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(deleteTask.fulfilled, (state, action) => {
        state.loading = false;
        const deletedId = action.payload;
        state.tasks = state.tasks.filter(task => task._id !== deletedId);
        if (state.currentTask?._id === deletedId) {
          state.currentTask = null;
        }
      })
      .addCase(deleteTask.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      // Delete multiple tasks
      .addCase(deleteMultipleTasks.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(deleteMultipleTasks.fulfilled, (state, action) => {
        state.loading = false;
        const deletedIds = action.payload.ids;
        state.tasks = state.tasks.filter(task => !deletedIds.includes(task._id));
        if (state.currentTask && deletedIds.includes(state.currentTask._id)) {
          state.currentTask = null;
        }
      })
      .addCase(deleteMultipleTasks.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      // Calendar tasks
      .addCase(fetchCalendarTasks.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchCalendarTasks.fulfilled, (state, action) => {
        state.loading = false;
        state.tasks = action.payload;
      })
      .addCase(fetchCalendarTasks.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      });
  },
});

export const { clearError, setFilters, clearCurrentTask, setCurrentTask } = tasksSlice.actions;
export default tasksSlice.reducer;
