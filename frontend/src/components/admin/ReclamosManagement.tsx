import { getErrorMessage } from '../../utils/errorMessage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Clock, Pencil, Plus, RefreshCw, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import api from '../../config/api';
import { preventEnterSubmit } from '../../utils/formGuards';
import { showError, showSuccess } from '../../utils/toastUtils';
import { confirmAction } from '../../utils/confirmDialog';
import type { Reclamo, ReclamoEstado, ReclamoMotivo, Task, User } from '../../types';
import {
  CUENTAS_CLIENTE,
  RECLAMO_ESTADO_LABELS,
  RECLAMO_MOTIVO_LABELS,
} from '../../utils/cuentaCliente';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchUsers } from '../../store/slices/usersSlice';
import ListaVistaToggle from '../common/ListaVistaToggle';
import { claseContenedorLista, useListaVista } from '../../hooks/useListaVista';

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const etiquetaTarea = (t: Pick<Task, 'numero' | 'titulo' | 'cliente'>) =>
  `#${t.numero || ''} · ${t.titulo || 'Sin título'} · ${t.cliente || 's/cliente'}`;

const emptyForm = {
  tarea: '',
  cliente: '',
  cuentaCliente: '' as '' | (typeof CUENTAS_CLIENTE)[number],
  tecnicos: [] as string[],
  motivo: 'otro' as ReclamoMotivo,
  estado: 'abierto' as ReclamoEstado,
  descripcion: '',
  fechaReclamo: new Date().toISOString().slice(0, 10),
};

// 'en_analisis' y 'cerrado' se contemplan en pantalla, pero el backend hoy no los usa.
type EstadoPantalla = ReclamoEstado | 'en_analisis' | 'cerrado';

const ReclamosManagement: React.FC = () => {
  const dispatch = useAppDispatch();
  const { users } = useAppSelector((s) => s.users);

  const [reclamos, setReclamos] = useState<Reclamo[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [estadoFilter, setEstadoFilter] = useState<'todos' | EstadoPantalla>('todos');
  const [vistaLista, setVistaLista] = useListaVista('reclamos', 'compacta');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Reclamo | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [tareaQuery, setTareaQuery] = useState('');
  const [tareaResults, setTareaResults] = useState<Task[]>([]);
  const [tareaSearching, setTareaSearching] = useState(false);
  const [tareaLabel, setTareaLabel] = useState('');
  const [tecnicoQuery, setTecnicoQuery] = useState('');
  const busquedaTareaRef = useRef(0);

  const tecnicos = useMemo(
    () =>
      (Array.isArray(users) ? users : []).filter(
        (u) => u.rol === 'usuario' || u.rol === 'tecnico'
      ),
    [users]
  );

  const tecnicosVisibles = useMemo(() => {
    const q = tecnicoQuery.trim().toLowerCase();
    if (!q) return tecnicos;
    return tecnicos.filter(
      (u) => form.tecnicos.includes(u._id) || (u.nombre || '').toLowerCase().includes(q)
    );
  }, [tecnicos, tecnicoQuery, form.tecnicos]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ success: boolean; data: Reclamo[] }>('/reclamos');
      setReclamos(res.data.data || []);
    } catch (err: any) {
      showError(getErrorMessage(err, 'Error al cargar reclamos'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    if (users.length === 0) dispatch(fetchUsers());
  }, [dispatch, users.length]);

  useEffect(() => {
    if (!showModal || form.tarea) return;
    const term = tareaQuery.trim().replace(/^#+/, '').trim();
    if (term.length < 1) {
      setTareaResults([]);
      setTareaSearching(false);
      return;
    }
    const pedido = ++busquedaTareaRef.current;
    setTareaSearching(true);
    const timer = window.setTimeout(async () => {
      const escaped = escapeRegex(term);
      try {
        const params: Record<string, string | number> = { limit: 12, page: 1 };
        if (term.length >= 2) params.q = escaped;
        else params.numero = escaped;
        const res = await api.get<{ data: Task[] }>('/tareas', { params });
        if (pedido !== busquedaTareaRef.current) return;
        setTareaResults(Array.isArray(res.data?.data) ? res.data.data : []);
      } catch {
        if (pedido !== busquedaTareaRef.current) return;
        setTareaResults([]);
      } finally {
        if (pedido === busquedaTareaRef.current) setTareaSearching(false);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [tareaQuery, showModal, form.tarea]);

  const resetTareaBusqueda = () => {
    setTareaQuery('');
    setTareaResults([]);
    setTareaSearching(false);
    setTareaLabel('');
    setTecnicoQuery('');
  };

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    resetTareaBusqueda();
    setShowModal(true);
  };

  const openEdit = (r: Reclamo) => {
    setEditing(r);
    const tareaId =
      typeof r.tarea === 'object' && r.tarea ? r.tarea._id : (r.tarea as string) || '';
    resetTareaBusqueda();
    if (typeof r.tarea === 'object' && r.tarea) {
      setTareaLabel(etiquetaTarea(r.tarea));
    } else if (tareaId) {
      setTareaLabel('Tarea vinculada');
    }
    setForm({
      tarea: tareaId,
      cliente: r.cliente || '',
      cuentaCliente: (r.cuentaCliente as any) || '',
      tecnicos: (r.tecnicos || []).map((t) => (typeof t === 'object' ? t._id : String(t))),
      motivo: r.motivo,
      estado: r.estado,
      descripcion: r.descripcion || '',
      fechaReclamo: r.fechaReclamo
        ? new Date(r.fechaReclamo).toISOString().slice(0, 10)
        : emptyForm.fechaReclamo,
    });
    setShowModal(true);
  };

  const onSelectTarea = (task: Task) => {
    setForm((prev) => ({
      ...prev,
      tarea: task._id,
      cliente: task.cliente || prev.cliente,
      cuentaCliente: (task.cuentaCliente as any) || prev.cuentaCliente,
      tecnicos: task.tecnicos?.map((t) => (typeof t === 'object' ? t._id : String(t))) || prev.tecnicos,
    }));
    setTareaLabel(etiquetaTarea(task));
    setTareaQuery('');
    setTareaResults([]);
  };

  const quitarTarea = () => {
    setForm((prev) => ({ ...prev, tarea: '' }));
    setTareaLabel('');
    setTareaQuery('');
    setTareaResults([]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      tarea: form.tarea || null,
      cliente: form.cliente,
      cuentaCliente: form.cuentaCliente || '',
      tecnicos: form.tecnicos,
      motivo: form.motivo,
      estado: form.estado,
      descripcion: form.descripcion,
      fechaReclamo: form.fechaReclamo,
    };
    try {
      if (editing) {
        await api.put(`/reclamos/${editing._id}`, payload);
        showSuccess('Reclamo actualizado');
      } else {
        await api.post('/reclamos', payload);
        showSuccess('Reclamo registrado');
      }
      setShowModal(false);
      setEditing(null);
      setForm(emptyForm);
      await load();
    } catch (err: any) {
      showError(getErrorMessage(err, 'No se pudo guardar'));
    }
  };

  const handleDelete = async (id: string) => {
    if (!(await confirmAction({ title: 'Eliminar reclamo', message: '¿Eliminar este reclamo?', confirmText: 'Eliminar' }))) return;
    try {
      await api.delete(`/reclamos/${id}`);
      showSuccess('Reclamo eliminado');
      await load();
    } catch (err: any) {
      showError(getErrorMessage(err, 'No se pudo eliminar'));
    }
  };

  const kpis = useMemo(() => {
    const total = reclamos.length;
    const abiertos = reclamos.filter((r) => r.estado === 'abierto').length;
    const contar = (...estados: EstadoPantalla[]) =>
      reclamos.filter((r) => estados.includes(r.estado)).length;
    const enAnalisis = contar('en_analisis');
    const resueltos = contar('resuelto', 'cerrado');
    return { total, abiertos, enAnalisis, resueltos };
  }, [reclamos]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return reclamos.filter((r) => {
      if (estadoFilter !== 'todos' && r.estado !== estadoFilter) return false;
      if (!term) return true;
      const tareaLabel =
        typeof r.tarea === 'object' && r.tarea
          ? `${r.tarea.numero || ''} ${r.tarea.titulo || ''}`
          : '';
      return (
        (r.cliente || '').toLowerCase().includes(term) ||
        (r.descripcion || '').toLowerCase().includes(term) ||
        tareaLabel.toLowerCase().includes(term) ||
        (RECLAMO_MOTIVO_LABELS[r.motivo] || '').toLowerCase().includes(term)
      );
    });
  }, [reclamos, search, estadoFilter]);

  const estadoBadgeClass = (estado: EstadoPantalla) => {
    switch (estado) {
      case 'abierto':
        return 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800';
      case 'en_analisis':
        return 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800';
      case 'resuelto':
        return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800';
      default:
        return 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600';
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Hero Banner moderno */}
      <div className="relative shrink-0 overflow-hidden rounded-2xl bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 p-5 sm:p-6 text-white shadow-md">
        <div className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-white/10 blur-2xl pointer-events-none" />
        <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-white/15 backdrop-blur-sm border border-white/20">
              <ShieldAlert className="h-6 w-6 text-white" />
            </div>
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-100/95">
                Control de Calidad
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Reclamos y Calidad</h1>
              <p className="text-xs sm:text-sm text-white/85 mt-0.5 max-w-xl">
                Seguimiento de reclamos por motivo, cuenta y técnico. Alimenta el panel de Cierre / Calidad en Análisis.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={load}
              className="inline-flex items-center px-3.5 py-2 text-sm font-medium rounded-xl bg-white/15 hover:bg-white/30 text-white border border-white/25 transition-all cursor-pointer active:scale-[0.98]"
            >
              <RefreshCw className={`h-4 w-4 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center px-4 py-2 text-sm font-semibold rounded-xl bg-white text-orange-700 hover:bg-amber-50 hover:shadow-md shadow-sm transition-all cursor-pointer active:scale-[0.98]"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Nuevo reclamo
            </button>
          </div>
        </div>

        {/* KPIs clickeables */}
        <div className="relative grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          {[
            { key: 'todos' as const, label: 'Total reclamos', value: kpis.total, icon: AlertTriangle, accent: 'bg-white/15' },
            { key: 'abierto' as const, label: 'Abiertos', value: kpis.abiertos, icon: ShieldAlert, accent: 'bg-rose-400/25' },
            { key: 'en_analisis' as const, label: 'En análisis', value: kpis.enAnalisis, icon: Clock, accent: 'bg-amber-400/25' },
            { key: 'resuelto' as const, label: 'Resueltos', value: kpis.resueltos, icon: CheckCircle2, accent: 'bg-emerald-400/25' },
          ].map((k) => {
            const Icon = k.icon;
            const active = estadoFilter === k.key;
            return (
              <button
                key={k.key}
                type="button"
                onClick={() => setEstadoFilter(k.key)}
                className={`text-left rounded-xl p-3.5 border transition-all ${
                  active
                    ? 'bg-white text-slate-900 border-white shadow-md scale-[1.01]'
                    : 'bg-white/10 hover:bg-white/20 text-white border-white/15'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-medium ${active ? 'text-slate-600' : 'text-sky-100'}`}>
                    {k.label}
                  </span>
                  <span className={`p-1.5 rounded-lg ${active ? 'bg-sky-100 text-[#0056a2]' : k.accent}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <div className="text-2xl font-bold mt-1.5">{k.value}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Barra de búsqueda y filtro rápido */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por cliente, motivo, tarea o descripción…"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-gray-800 text-sm shadow-sm focus:ring-2 focus:ring-[#00a4eb]/30 focus:border-[#00a4eb] outline-none"
          />
        </div>
        <div className="flex items-center gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Mostrando <span className="text-slate-900 dark:text-white font-semibold">{filtered.length}</span> de {reclamos.length} reclamos
          </div>
          <ListaVistaToggle vista={vistaLista} onChange={setVistaLista} />
        </div>
      </div>

      {vistaLista !== 'compacta' && !loading && filtered.length > 0 ? (
        <div className={claseContenedorLista(vistaLista)}>
          {filtered.map((r) => (
            <div key={r._id} className={`bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 ${vistaLista === 'tarjetas' ? 'h-full' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{r.cliente || 'Sin cliente'}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{r.cuentaCliente || 'Sin cuenta'} · {new Date(r.fechaReclamo).toLocaleDateString()}</p>
                  <p className="text-sm text-slate-700 dark:text-slate-200 mt-2">{RECLAMO_MOTIVO_LABELS[r.motivo] || r.motivo}</p>
                  {r.descripcion && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{r.descripcion}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${estadoBadgeClass(r.estado)}`}>
                      {RECLAMO_ESTADO_LABELS[r.estado] || r.estado}
                    </span>
                    {typeof r.tarea === 'object' && r.tarea && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-xs font-medium">
                        #{r.tarea.numero || ''} {r.tarea.titulo || ''}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button type="button" onClick={() => openEdit(r)} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200/80 cursor-pointer">
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </button>
                  <button type="button" onClick={() => handleDelete(r._id)} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/80 cursor-pointer">
                    <Trash2 className="h-3.5 w-3.5" />
                    Borrar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
      <div className="bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
            <RefreshCw className="h-4 w-4 animate-spin text-[#00a4eb]" />
            Cargando reclamos…
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <div className="mx-auto h-12 w-12 rounded-2xl bg-slate-100 dark:bg-slate-700/60 flex items-center justify-center text-slate-400 mb-3">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {reclamos.length === 0 ? 'Todavía no hay reclamos cargados' : 'Sin resultados con los filtros actuales'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              El alta es opcional y no afecta tareas existentes.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50/90 dark:bg-slate-900/50 text-left text-[11px] uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3.5">Fecha</th>
                  <th className="px-4 py-3.5">Cliente / Cuenta</th>
                  <th className="px-4 py-3.5">Motivo</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-4 py-3.5">Tarea asociada</th>
                  <th className="px-4 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                {filtered.map((r) => (
                  <tr key={r._id} className="hover:bg-sky-50/40 dark:hover:bg-slate-700/40 transition-colors">
                    <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-300 font-medium">
                      {new Date(r.fechaReclamo).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {r.cliente || '—'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{r.cuentaCliente || 'Sin cuenta'}</div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="font-medium text-slate-700 dark:text-slate-200">
                        {RECLAMO_MOTIVO_LABELS[r.motivo] || r.motivo}
                      </span>
                      {r.descripcion && (
                        <p className="text-xs text-slate-400 truncate max-w-xs mt-0.5">{r.descripcion}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${estadoBadgeClass(r.estado)}`}>
                        {RECLAMO_ESTADO_LABELS[r.estado] || r.estado}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">
                      {typeof r.tarea === 'object' && r.tarea
                        ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700 text-xs font-medium">#{r.tarea.numero || ''} {r.tarea.titulo || ''}</span>
                        : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200/80 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800/60 dark:hover:bg-blue-900/50 transition-all cursor-pointer active:scale-[0.98]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r._id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200/80 hover:bg-rose-100 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-800/60 dark:hover:bg-rose-900/50 transition-all cursor-pointer active:scale-[0.98]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Borrar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {showModal && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col overflow-hidden bg-white dark:bg-gray-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-700 shrink-0">
              <h3 className="font-semibold text-slate-900 dark:text-white">
                {editing ? 'Editar reclamo' : 'Nuevo reclamo'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} aria-label="Cerrar">
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSubmit} onKeyDown={preventEnterSubmit} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto p-5 space-y-3">
              <div>
                <label className="text-xs text-slate-500">Tarea (opcional)</label>
                {form.tarea ? (
                  <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-gray-700/60 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-slate-100">{tareaLabel}</span>
                    <button
                      type="button"
                      onClick={quitarTarea}
                      className="shrink-0 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-white"
                    >
                      Quitar
                    </button>
                  </div>
                ) : (
                  <div className="relative mt-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      value={tareaQuery}
                      onChange={(e) => setTareaQuery(e.target.value)}
                      placeholder="Buscar por número o título. Ej: 364707 o #364707"
                      autoComplete="off"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 py-2 pl-9 pr-3 text-sm"
                    />
                    {tareaQuery.trim().replace(/^#+/, '').trim().length > 0 && (
                      <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-gray-800 shadow-sm">
                        {tareaSearching ? (
                          <p className="px-3 py-2 text-xs text-slate-500">Buscando…</p>
                        ) : tareaResults.length === 0 ? (
                          <p className="px-3 py-2 text-xs text-slate-500">No hay tareas con ese número o título.</p>
                        ) : (
                          tareaResults.map((t) => (
                            <button
                              key={t._id}
                              type="button"
                              onClick={() => onSelectTarea(t)}
                              className="block w-full px-3 py-2 text-left text-sm text-slate-800 hover:bg-sky-50 dark:text-slate-100 dark:hover:bg-slate-700"
                            >
                              {etiquetaTarea(t)}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500">Cliente</label>
                  <input
                    value={form.cliente}
                    onChange={(e) => setForm({ ...form, cliente: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 text-sm py-2 px-2"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500">Cuenta (opcional)</label>
                  <select
                    value={form.cuentaCliente}
                    onChange={(e) =>
                      setForm({ ...form, cuentaCliente: e.target.value as any })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 text-sm py-2 px-2"
                  >
                    <option value="">Inferir / sin clasificar</option>
                    {CUENTAS_CLIENTE.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500">Motivo *</label>
                  <select
                    required
                    value={form.motivo}
                    onChange={(e) =>
                      setForm({ ...form, motivo: e.target.value as ReclamoMotivo })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 text-sm py-2 px-2"
                  >
                    {Object.entries(RECLAMO_MOTIVO_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-500">Estado</label>
                  <select
                    value={form.estado}
                    onChange={(e) =>
                      setForm({ ...form, estado: e.target.value as ReclamoEstado })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 text-sm py-2 px-2"
                  >
                    {Object.entries(RECLAMO_ESTADO_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-500">Técnicos (opcional)</label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={tecnicoQuery}
                    onChange={(e) => setTecnicoQuery(e.target.value)}
                    placeholder="Buscar técnico por nombre"
                    autoComplete="off"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 py-2 pl-9 pr-3 text-sm"
                  />
                </div>
                <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-gray-700/40">
                  {tecnicosVisibles.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-slate-500">
                      {tecnicos.length === 0 ? 'No hay técnicos cargados.' : 'No hay técnicos con ese nombre.'}
                    </p>
                  ) : (
                    tecnicosVisibles.map((u: User) => {
                      const marcado = form.tecnicos.includes(u._id);
                      return (
                        <label
                          key={u._id}
                          className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm ${
                            marcado
                              ? 'bg-sky-50 text-sky-900 dark:bg-sky-900/30 dark:text-sky-100'
                              : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={() =>
                              setForm((prev) => ({
                                ...prev,
                                tecnicos: marcado
                                  ? prev.tecnicos.filter((id) => id !== u._id)
                                  : [...prev.tecnicos, u._id],
                              }))
                            }
                            className="h-4 w-4 shrink-0 rounded border-slate-300 text-blue-600"
                          />
                          <span className="min-w-0 truncate">{u.nombre}</span>
                        </label>
                      );
                    })
                  )}
                </div>
                {form.tecnicos.length > 0 && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {form.tecnicos.length} seleccionado{form.tecnicos.length === 1 ? '' : 's'}
                  </p>
                )}
              </div>
              <div>
                <label className="text-xs text-slate-500">Fecha</label>
                <input
                  type="date"
                  value={form.fechaReclamo}
                  onChange={(e) => setForm({ ...form, fechaReclamo: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 text-sm py-2 px-2"
                />
              </div>
              <div>
                <label className="text-xs text-slate-500">Descripción</label>
                <textarea
                  rows={3}
                  value={form.descripcion}
                  onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-gray-700 text-sm py-2 px-2"
                />
              </div>
              </div>
              <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200 dark:border-slate-700 px-5 py-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-sm font-medium rounded-lg text-white bg-blue-600 hover:bg-blue-700"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default ReclamosManagement;
