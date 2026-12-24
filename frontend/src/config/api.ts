import axios from 'axios';

/** Base de la API (incluye /api). Usar también en fetch() de consorcio. */
export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://localhost:4000/api'
).replace(/\/$/, '');

// Create axios instance
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken');
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    // Para subidas de archivos (FormData): dejar que el navegador ponga el boundary y dar más margen en 4G
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
      if (config.headers) {
        delete config.headers['Content-Type'];
      }
      if (!config.timeout || config.timeout < 60000) {
        config.timeout = 60000;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Extender la interfaz de AxiosRequestConfig para incluir _retry y _netRetry
declare module 'axios' {
  export interface AxiosRequestConfig {
    _retry?: boolean;
    _netRetry?: boolean;
  }
}

const clearSessionAndRedirect = () => {
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
  localStorage.removeItem('user');
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
};

/**
 * Cola única (single-flight) para refrescar el JWT:
 * Si varias peticiones (fotos, tareas, avisos) reciben 401 al mismo tiempo tras 15 min,
 * se ejecuta UN SOLO POST /auth/refresh y todas esperan ese token nuevo sin pisarse ni tildar la app.
 */
let refreshPromise: Promise<string> | null = null;

const refreshAccessTokenSingleFlight = async (): Promise<string> => {
  if (refreshPromise) return refreshPromise;

  const refreshToken = localStorage.getItem('refreshToken');
  if (!refreshToken) {
    throw new Error('No refresh token available');
  }

  refreshPromise = axios
    .post(`${API_BASE_URL}/auth/refresh`, { refreshToken }, { timeout: 15000 })
    .then((response) => {
      const accessToken =
        response.data?.data?.accessToken || response.data?.accessToken;
      if (!accessToken) {
        throw new Error('Refresh sin accessToken');
      }
      localStorage.setItem('accessToken', accessToken);
      return accessToken;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
};

// Response interceptor for token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    // No tratar cancelaciones intencionales (AbortController) como fallo de sesión
    if (axios.isCancel(error) || error?.code === 'ERR_CANCELED') {
      return Promise.reject(error);
    }

    const originalRequest = error.config;
    if (!originalRequest) return Promise.reject(error);

    // Reintento silencioso (1 vez) para lecturas GET que fallaron por microcorte de red 4G
    const isGet = String(originalRequest.method || 'get').toLowerCase() === 'get';
    const isTransientNetworkError =
      !error.response && (error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED');
    if (isGet && isTransientNetworkError && !originalRequest._netRetry) {
      originalRequest._netRetry = true;
      await new Promise((r) => setTimeout(r, 800));
      return api(originalRequest);
    }

    // Si el error es 401 y no es una solicitud de refresh/login
    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('auth/refresh') &&
      !originalRequest.url?.includes('auth/login')
    ) {
      originalRequest._retry = true;

      try {
        const accessToken = await refreshAccessTokenSingleFlight();
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch (refreshError: any) {
        // Solo desloguear si el refresh falló por auth inválida (400/401/403) o falta de token;
        // si fue un microcorte de señal 4G (sin response), no expulsar al técnico al login.
        const status = refreshError?.response?.status;
        if (!refreshError?.response && refreshError?.message !== 'No refresh token available') {
          return Promise.reject(refreshError);
        }
        if (status === 400 || status === 401 || status === 403 || refreshError?.message === 'No refresh token available') {
          clearSessionAndRedirect();
        }
        return Promise.reject(refreshError);
      }
    }

    // 401 en refresh/login o reintento fallido
    if (error.response?.status === 401 && originalRequest._retry) {
      clearSessionAndRedirect();
    }

    return Promise.reject(error);
  }
);

export default api;
