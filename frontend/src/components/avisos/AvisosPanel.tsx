import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { confirmAction } from '../../utils/confirmDialog';
import { Link } from 'react-router-dom';
import api from '../../config/api';
import { useAppSelector } from '../../store';
import { isAdminRole } from '../../utils/roles';
import { showError, showSuccess } from '../../utils/toastUtils';
import { getErrorMessage } from '../../utils/errorMessage';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  FileText,
  Megaphone,
  Plus,
  RefreshCw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import ListaVistaToggle from '../common/ListaVistaToggle';
import { claseContenedorLista, useListaVista } from '../../hooks/useListaVista';

interface AvisoRecord {
  _id: string;
  titulo: string;
  mensaje: string;
  tipo?: string;
  prioridad?: 'normal' | 'alta' | 'urgente';
  url?: string;
  leido?: boolean;
  venceAt?: string;
  createdAt: string;
  creadoPor?: { _id: string; nombre: string } | null;
}

const TIPO_META: Record<string, { label: string; badge: string; iconBg: string; icon: React.ReactNode }> = {
  presupuesto_cargado: {
    label: 'Presupuesto listo',
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
    iconBg: 'bg-blue-500 text-white',
    icon: <FileText className="h-4 w-4" />,
  },
  seguro_aprobado: {
    label: 'Aprobado seguro',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
    iconBg: 'bg-emerald-500 text-white',
    icon: <CheckCircle2 className="h-4 w-4" />,
  },
  seguro_visita: {
    label: 'Visita',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
    iconBg: 'bg-amber-500 text-white',
    icon: <AlertTriangle className="h-4 w-4" />,
  },
  tarea_cancelada: {
    label: 'Cancelada',
    badge: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200',
    iconBg: 'bg-red-500 text-white',
    icon: <XCircle className="h-4 w-4" />,
  },
  manual: {
    label: 'Aviso interno',
    badge: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
    iconBg: 'bg-orange-500 text-white',
    icon: <Megaphone className="h-4 w-4" />,
  },
};

const formatDate = (iso?: string) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
};

const AvisosPanel: React.FC = () => {
  const { user } = useAppSelector((state) => state.auth);
  const canCreate = isAdminRole(user);

  const [avisos, setAvisos] = useState<AvisoRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'todos' | 'no_leidos' | 'presupuestos' | 'manuales'>('todos');
  const [vistaLista, setVistaLista] = useListaVista('avisos', 'lista');

  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    titulo: '',
    mensaje: '',
    prioridad: 'normal' as 'normal' | 'alta' | 'urgente',
    duracionValor: '3',
    duracionUnidad: 'dias' as 'horas' | 'dias',
  });

  const fetchAvisos = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get('/avisos/mis-avisos', { params: { limit: 60 } });
      const list: AvisoRecord[] = data?.data || [];
      const unread = Number(data?.unreadCount || 0);
      if (unread > 0) {
        // Al entrar a la solapa de Avisos, marcar automáticamente como leídos y sincronizar la campana
        api.put('/avisos/leer-todos').catch(() => undefined);
        setAvisos(list.map((a) => ({ ...a, leido: true })));
        setUnreadCount(0);
        window.dispatchEvent(new CustomEvent('avisos:read'));
      } else {
        setAvisos(list);
        setUnreadCount(0);
      }
    } catch (err) {
      if (!silent) showError(getErrorMessage(err, 'No se pudieron cargar los avisos'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAvisos(false);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') fetchAvisos(true);
    }, 90000);
    return () => window.clearInterval(id);
  }, [fetchAvisos]);

  const filtered = useMemo(() => {
    return avisos.filter((a) => {
      if (filter === 'no_leidos') return !a.leido;
      if (filter === 'presupuestos') return a.tipo === 'presupuesto_cargado';
      if (filter === 'manuales') return !a.tipo || a.tipo === 'manual';
      return true;
    });
  }, [avisos, filter]);

  const handleMarkRead = async (id: string) => {
    await api.put(`/avisos/${id}/leer`).catch(() => undefined);
    setAvisos((prev) => prev.map((a) => (a._id === id ? { ...a, leido: true } : a)));
    setUnreadCount((c) => Math.max(0, c - 1));
  };

  const handleMarkAllRead = async () => {
    try {
      await api.put('/avisos/leer-todos');
      setAvisos((prev) => prev.map((a) => ({ ...a, leido: true })));
      setUnreadCount(0);
      showSuccess('Todos los avisos marcados como leídos');
    } catch (err) {
      showError(getErrorMessage(err, 'Error al marcar avisos'));
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await confirmAction({ title: 'Eliminar aviso', message: '¿Eliminar este aviso?', confirmText: 'Eliminar' }))) return;
    try {
      await api.delete(`/avisos/${id}`);
      showSuccess('Aviso eliminado');
      fetchAvisos(false);
    } catch (err) {
      showError(getErrorMessage(err, 'No se pudo eliminar el aviso'));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.titulo.trim() || !form.mensaje.trim()) {
      showError('Completá título y mensaje');
      return;
    }
    try {
      setSaving(true);
      await api.post('/avisos', {
        titulo: form.titulo.trim(),
        mensaje: form.mensaje.trim(),
        prioridad: form.prioridad,
        duracionValor: Number(form.duracionValor) || 1,
        duracionUnidad: form.duracionUnidad,
      });
      showSuccess('Aviso publicado');
      setShowCreate(false);
      setForm({ titulo: '', mensaje: '', prioridad: 'normal', duracionValor: '3', duracionUnidad: 'dias' });
      fetchAvisos(false);
    } catch (err) {
      showError(getErrorMessage(err, 'No se pudo crear el aviso'));
    } finally {
      setSaving(false);
    }
  };

  const presupuestosCount = avisos.filter((a) => a.tipo === 'presupuesto_cargado').length;

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <div className="rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-orange-500 via-amber-500 to-rose-500 text-white shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-xl bg-white/15 backdrop-blur-sm">
              <Bell className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Centro de Avisos</h2>
              <p className="text-sm text-white/90">
                {canCreate
                  ? 'Notificaciones de presupuestos listos para seguro y avisos internos del equipo.'
                  : 'Novedades y avisos sobre tus tareas asignadas.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
              >
                <CheckCheck className="h-4 w-4" />
                Marcar leídos ({unreadCount})
              </button>
            )}
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white/15 border border-white/25"
              title="Se actualiza automáticamente cada 30 segundos"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-300 animate-pulse" />
              En vivo
            </span>
            <button
              type="button"
              onClick={() => fetchAvisos(false)}
              title="Actualizar manualmente"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white/15 hover:bg-white/25 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-slate-900 hover:bg-white/90 shadow-sm cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Nuevo aviso
              </button>
            )}
          </div>
        </div>

        {/* KPIs rápidos */}
        <div className="grid grid-cols-3 gap-3 mt-5">
          <div className="rounded-xl bg-white/15 backdrop-blur-sm px-4 py-3">
            <p className="text-xs text-white/85">Vigentes</p>
            <p className="text-2xl font-extrabold mt-0.5">{avisos.length}</p>
          </div>
          <div className="rounded-xl bg-white text-slate-900 px-4 py-3 shadow-sm">
            <p className="text-xs font-semibold text-slate-600">No leídos</p>
            <p className="text-2xl font-extrabold text-orange-600 mt-0.5">{unreadCount}</p>
          </div>
          <div className="rounded-xl bg-white/15 backdrop-blur-sm px-4 py-3">
            <p className="text-xs text-white/85">
              {canCreate ? 'Presupuestos listos' : 'De tus tareas'}
            </p>
            <p className="text-2xl font-extrabold mt-0.5">
              {canCreate ? presupuestosCount : avisos.length}
            </p>
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'todos', label: `Todos (${avisos.length})` },
            { id: 'no_leidos', label: `No leídos (${unreadCount})` },
            ...(canCreate
              ? [
                  { id: 'presupuestos', label: `Presupuestos (${presupuestosCount})` },
                  { id: 'manuales', label: 'Manuales' },
                ]
              : []),
          ] as Array<{ id: typeof filter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              filter === tab.id
                ? 'bg-orange-500 text-white shadow-sm'
                : 'bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-gray-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
        <ListaVistaToggle vista={vistaLista} onChange={setVistaLista} />
      </div>

      {/* Lista de avisos */}
      {loading ? (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Cargando avisos...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No hay avisos para mostrar en esta vista.
        </div>
      ) : vistaLista === 'compacta' ? (
        <div className={claseContenedorLista('compacta')}>
          {filtered.map((a) => (
            <div key={a._id} className={`flex flex-col sm:flex-row sm:items-center gap-2 px-3 py-2 ${!a.leido ? 'bg-blue-50/40 dark:bg-blue-900/15' : 'hover:bg-slate-50 dark:hover:bg-slate-700/40'}`}>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{a.titulo}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{a.mensaje}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!a.leido && (
                  <button type="button" onClick={() => handleMarkRead(a._id)} className="px-2 py-1 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-700">
                    Marcar leído
                  </button>
                )}
                {a.url && (
                  <Link to={a.url} onClick={() => { if (!a.leido) handleMarkRead(a._id); }} className="text-xs font-semibold text-blue-600">
                    Ver tarea
                  </Link>
                )}
                {canCreate && (
                  <button type="button" onClick={() => handleDelete(a._id)} className="p-1.5 text-red-500" title="Eliminar aviso">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
      <div className={vistaLista === 'tarjetas' ? claseContenedorLista('tarjetas') : 'bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden'}>
          <ul className={vistaLista === 'tarjetas' ? 'contents' : 'divide-y divide-slate-100 dark:divide-slate-700/60'}>
            {filtered.map((a) => {
              const meta = TIPO_META[a.tipo || 'manual'] || TIPO_META.manual;
              return (
                <li
                  key={a._id}
                  className={`px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors ${
                    vistaLista === 'tarjetas' ? 'rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 h-full' : ''
                  } ${
                    !a.leido
                      ? 'bg-blue-50/40 dark:bg-blue-900/15'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 shadow-sm ${meta.iconBg}`}>
                      {meta.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {!a.leido && <span className="h-2 w-2 rounded-full bg-blue-500 shrink-0" />}
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {a.titulo}
                        </span>
                        <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${meta.badge}`}>
                          {meta.label}
                        </span>
                        {a.prioridad === 'urgente' && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200 font-bold">
                            Urgente
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 break-words">
                        {a.mensaje}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1">
                        {formatDate(a.createdAt)}
                        {a.creadoPor?.nombre ? ` · por ${a.creadoPor.nombre}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!a.leido && (
                      <button
                        type="button"
                        onClick={() => handleMarkRead(a._id)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors cursor-pointer"
                      >
                        Marcar leído
                      </button>
                    )}
                    {a.url && (
                      <Link
                        to={a.url}
                        onClick={() => {
                          if (!a.leido) handleMarkRead(a._id);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                      >
                        Ver tarea <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                    {canCreate && (
                      <button
                        type="button"
                        onClick={() => handleDelete(a._id)}
                        title="Eliminar aviso"
                        className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
      </div>
      )}

      {/* Modal crear aviso (solo admin/super_admin) */}
      {showCreate && canCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm overflow-y-auto flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Nuevo aviso</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Título *
                </label>
                <input
                  type="text"
                  required
                  value={form.titulo}
                  onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                  placeholder="Ej: Técnico Juan no trabaja mañana"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Mensaje *
                </label>
                <textarea
                  rows={3}
                  required
                  value={form.mensaje}
                  onChange={(e) => setForm({ ...form, mensaje: e.target.value })}
                  placeholder="Detalle del aviso..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Prioridad
                  </label>
                  <select
                    value={form.prioridad}
                    onChange={(e) => setForm({ ...form, prioridad: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="alta">Alta</option>
                    <option value="urgente">Urgente</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Duración
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={form.duracionValor}
                    onChange={(e) => setForm({ ...form, duracionValor: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Unidad
                  </label>
                  <select
                    value={form.duracionUnidad}
                    onChange={(e) => setForm({ ...form, duracionUnidad: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="horas">Horas</option>
                    <option value="dias">Días</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Publicando...' : 'Publicar aviso'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AvisosPanel;
