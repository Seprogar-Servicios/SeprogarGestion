import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../config/api';
import { useAppSelector } from '../../store';
import { isAdminRole } from '../../utils/roles';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  FileText,
  Megaphone,
  XCircle,
} from 'lucide-react';

interface AvisoItem {
  _id: string;
  titulo: string;
  mensaje: string;
  tipo?: string;
  prioridad?: string;
  url?: string;
  leido?: boolean;
  createdAt: string;
}

const getTipoIcon = (tipo?: string) => {
  switch (tipo) {
    case 'presupuesto_cargado':
      return { icon: <FileText className="h-4 w-4" />, cls: 'bg-blue-500 text-white' };
    case 'seguro_aprobado':
      return { icon: <CheckCircle2 className="h-4 w-4" />, cls: 'bg-emerald-500 text-white' };
    case 'seguro_visita':
      return { icon: <AlertTriangle className="h-4 w-4" />, cls: 'bg-amber-500 text-white' };
    case 'tarea_cancelada':
      return { icon: <XCircle className="h-4 w-4" />, cls: 'bg-red-500 text-white' };
    default:
      return { icon: <Megaphone className="h-4 w-4" />, cls: 'bg-orange-500 text-white' };
  }
};

const formatRel = (iso: string) => {
  try {
    return new Date(iso).toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

const AvisosBell: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAppSelector((state) => state.auth);
  const [open, setOpen] = useState(false);
  const [avisos, setAvisos] = useState<AvisoItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const fetchAvisos = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await api.get('/avisos/mis-avisos', { params: { limit: 15 } });
      setAvisos(data?.data || []);
      setUnreadCount(Number(data?.unreadCount || 0));
    } catch {
      // Silencioso para no molestar en el header
    }
  }, [user]);

  useEffect(() => {
    fetchAvisos();
    let lastVisibleFetch = Date.now();
    const onRead = () => {
      setAvisos((prev) => prev.map((a) => ({ ...a, leido: true })));
      setUnreadCount(0);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastVisibleFetch > 20000) {
        lastVisibleFetch = Date.now();
        fetchAvisos();
      }
    };
    window.addEventListener('avisos:read', onRead);
    document.addEventListener('visibilitychange', onVisibilityChange);
    // Polling suave cada 2 min (pausado en segundo plano) para no saturar Atlas M0 ni batería del técnico
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        lastVisibleFetch = Date.now();
        fetchAvisos();
      }
    }, 120000);
    return () => {
      window.removeEventListener('avisos:read', onRead);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(id);
    };
  }, [fetchAvisos]);

  useEffect(() => {
    if (open && unreadCount > 0) {
      // Al abrir el desplegable de la campanita, marcar automáticamente como leídos
      api.put('/avisos/leer-todos').catch(() => undefined);
      setAvisos((prev) => prev.map((a) => ({ ...a, leido: true })));
      setUnreadCount(0);
    }
  }, [open, unreadCount]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    try {
      setBusy(true);
      await api.put('/avisos/leer-todos');
      setAvisos((prev) => prev.map((a) => ({ ...a, leido: true })));
      setUnreadCount(0);
    } finally {
      setBusy(false);
    }
  };

  const handleOpenItem = async (item: AvisoItem) => {
    if (!item.leido) {
      api.put(`/avisos/${item._id}/leer`).catch(() => undefined);
      setAvisos((prev) => prev.map((a) => (a._id === item._id ? { ...a, leido: true } : a)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setOpen(false);
    if (item.url) {
      navigate(item.url);
    }
  };

  const goToAllAvisos = () => {
    setOpen(false);
    if (isAdminRole(user)) {
      navigate('/dashboard?tab=avisos');
    } else if (user?.rol === 'adminConsorcio') {
      navigate('/adminConsorcio/dashboard?tab=avisos');
    } else {
      navigate('/tecnico/dashboard?tab=avisos');
    }
  };

  if (!user) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) fetchAvisos();
        }}
        className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer"
        title="Avisos y notificaciones"
        aria-label="Avisos y notificaciones"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-gray-800 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden z-50">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between bg-slate-50/80 dark:bg-slate-900/40">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-orange-500" />
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Avisos
              </span>
              {unreadCount > 0 && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">
                  {unreadCount} nuevos
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Marcar leídos
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/60">
            {avisos.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No tenés avisos pendientes.
              </div>
            ) : (
              avisos.slice(0, 6).map((item) => {
                const meta = getTipoIcon(item.tipo);
                return (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => handleOpenItem(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                      !item.leido
                        ? 'bg-blue-50/50 dark:bg-blue-900/15 hover:bg-blue-50 dark:hover:bg-blue-900/25'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'
                    }`}
                  >
                    <div className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${meta.cls}`}>
                      {meta.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className={`text-xs truncate ${!item.leido ? 'font-bold text-slate-900 dark:text-white' : 'font-medium text-slate-700 dark:text-slate-200'}`}>
                          {item.titulo}
                        </p>
                        {!item.leido && <span className="h-2 w-2 rounded-full bg-blue-500 shrink-0" />}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                        {item.mensaje}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-1">{formatRel(item.createdAt)}</p>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/40 text-center">
            <button
              type="button"
              onClick={goToAllAvisos}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Ir a la pantalla de Avisos →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AvisosBell;
