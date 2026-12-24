import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useParams } from 'react-router-dom';
import { openAuthenticatedFile } from '../common/AuthFileImage';
import {
  ArrowLeft,
  CheckCircle,
  Edit,
  FileText,
  ListChecks,
  MessageSquare,
  Save,
  Upload,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import api, { API_BASE_URL } from '../../config/api';
import { compressImageFile } from '../../utils/imageCompression';
import { useAppDispatch, useAppSelector } from '../../store';
import { fetchUsers } from '../../store/slices/usersSlice';
import type { TareaConsorcio } from '../../types';
import AdminPageHeader from '../common/AdminPageHeader';
import AddressAutocomplete from '../common/AddressAutocomplete';
import TecnicoMultiSelect from '../common/TecnicoMultiSelect';
import TareaConsorcioDesgloseTab from './TareaConsorcioDesgloseTab';
import TareaConsorcioCobranzasTab from './TareaConsorcioCobranzasTab';
import { isAdminRole } from '../../utils/roles';
import {
  calcGanancia,
  calcSaldoPorCobrar,
  CONSORCIO_ESTADO_LABELS,
  formatPresupuesto,
  sumAdelantos,
  sumDesglose,
} from '../../utils/consorcioBudget';
import { getErrorMessage } from '../../utils/errorMessage';
import { confirmAction } from '../../utils/confirmDialog';
import { showError, showSuccess } from '../../utils/toastUtils';
import { preventEnterSubmit } from '../../utils/formGuards';

type TabKey = 'detalles' | 'desglose' | 'cobranzas' | 'observaciones';

const adminIdOf = (admin: TareaConsorcio['administradorConsorcio'] | string | undefined) => {
  if (!admin) return '';
  if (typeof admin === 'string') return admin;
  return admin._id || '';
};

const TareaConsorcioDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((s) => s.auth);
  const { users } = useAppSelector((s) => s.users);

  const isAdmin = isAdminRole(user);
  const isAdminConsorcio = user?.rol === 'adminConsorcio';

  const [task, setTask] = useState<TareaConsorcio | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('detalles');
  const [showEditModal, setShowEditModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingObs, setSavingObs] = useState(false);
  const [observacionesInternas, setObservacionesInternas] = useState('');
  const [uploadingComprobante, setUploadingComprobante] = useState(false);
  const [formData, setFormData] = useState({
    titulo: '',
    descripcion: '',
    precio: '',
    cliente: '',
    direccion: '',
    fechaEjecucion: '',
    franja_horaria: '',
    administradorConsorcio: '',
    estado: '',
    tecnicos: [] as string[],
  });

  const technicians = useMemo(
    () => (users || []).filter((u) => u.rol === 'usuario'),
    [users]
  );
  const adminsConsorcio = useMemo(
    () => (users || []).filter((u) => u.rol === 'adminConsorcio'),
    [users]
  );

  const listPath = isAdminConsorcio ? '/adminConsorcio/tareas' : '/admin/tareas-consorcio';

  const loadTask = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await api.get(`/tareas-consorcio/${id}`);
      const tarea = (res.data?.tarea || res.data) as TareaConsorcio;
      setTask(tarea);
    } catch (err) {
      showError(getErrorMessage(err, 'No se pudo cargar la tarea'));
      navigate(listPath);
    } finally {
      setLoading(false);
    }
  }, [id, navigate, listPath]);

  useEffect(() => {
    void loadTask();
  }, [loadTask]);

  useEffect(() => {
    if (isAdmin || isAdminConsorcio) {
      dispatch(fetchUsers());
    }
  }, [dispatch, isAdmin, isAdminConsorcio]);

  useEffect(() => {
    if (!task) return;
    setFormData({
      titulo: task.titulo || '',
      descripcion: task.descripcion || '',
      precio: task.precio != null ? String(task.precio) : '',
      cliente: task.cliente || '',
      direccion: task.direccion || '',
      fechaEjecucion: task.fechaEjecucion || '',
      franja_horaria: task.franja_horaria || '',
      administradorConsorcio: adminIdOf(task.administradorConsorcio),
      estado: task.estado || '',
      tecnicos: (task.tecnicos || []).map((t) => t._id),
    });
    setObservacionesInternas(task.observacionesInternas || '');
  }, [task]);

  const openEdit = () => {
    if (!isAdmin) return;
    setShowEditModal(true);
  };

  // Bloquear scroll del fondo mientras el modal está abierto
  useEffect(() => {
    if (!showEditModal) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [showEditModal]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !isAdmin) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        titulo: formData.titulo.trim(),
        descripcion: formData.descripcion,
        cliente: formData.cliente,
        direccion: formData.direccion,
        fechaEjecucion: formData.fechaEjecucion,
        franja_horaria: formData.franja_horaria,
        estado: formData.estado,
        tecnicos: formData.tecnicos,
        administradorConsorcio: formData.administradorConsorcio || undefined,
      };
      if (formData.precio !== '') {
        payload.precio = parseFloat(formData.precio) || 0;
      } else {
        payload.precio = 0;
      }
      const res = await api.put(`/tareas-consorcio/${task._id}`, payload);
      setTask(res.data.tarea);
      setShowEditModal(false);
      showSuccess('Tarea actualizada');
    } catch (err) {
      showError(getErrorMessage(err, 'No se pudo actualizar la tarea'));
    } finally {
      setSaving(false);
    }
  };

  const patchEstado = async (estado: TareaConsorcio['estado'], okMsg: string) => {
    if (!task) return;
    try {
      const res = await api.put(`/tareas-consorcio/${task._id}`, { estado });
      setTask(res.data.tarea);
      showSuccess(okMsg);
    } catch (err) {
      showError(getErrorMessage(err, 'No se pudo actualizar el estado'));
    }
  };

  const handleUploadComprobante = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!task || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    setUploadingComprobante(true);
    try {
      const optimized = await compressImageFile(file);
      const body = new FormData();
      body.append('comprobante', optimized);
      await api.post(`/tareas-consorcio/${task._id}/comprobante`, body);
      showSuccess('Comprobante subido');
      await loadTask();
    } catch (err) {
      showError(getErrorMessage(err, 'No se pudo subir el comprobante'));
    } finally {
      setUploadingComprobante(false);
      e.target.value = '';
    }
  };

  const sumaDesgloseActual = sumDesglose(task?.desgloseTrabajos || [], task?.desgloseGastos || []);
  const totalAdelantos = sumAdelantos(task?.adelantos || []);
  const gananciaActual = calcGanancia(task?.precio, sumaDesgloseActual);
  const saldoActual = calcSaldoPorCobrar(task?.precio, totalAdelantos);

  useEffect(() => {
    // AdminConsorcio no tiene solapas internas
    if (
      !isAdmin &&
      (activeTab === 'desglose' || activeTab === 'cobranzas' || activeTab === 'observaciones')
    ) {
      setActiveTab('detalles');
    }
  }, [isAdmin, activeTab]);

  const handleSaveObservaciones = async () => {
    if (!task || !isAdmin) return;
    setSavingObs(true);
    try {
      const res = await api.put(`/tareas-consorcio/${task._id}`, {
        observacionesInternas: observacionesInternas.trim(),
      });
      setTask(res.data.tarea);
      showSuccess('Observaciones guardadas');
    } catch (err) {
      showError(getErrorMessage(err, 'No se pudieron guardar las observaciones'));
    } finally {
      setSavingObs(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 text-sm text-slate-500 dark:text-slate-400">Cargando tarea…</div>
    );
  }

  if (!task) {
    return (
      <div className="p-6 text-sm text-slate-500 dark:text-slate-400">Tarea no encontrada</div>
    );
  }

  const precio = Number(task.precio) || 0;
  const canAccept =
    isAdminConsorcio && task.estado === 'presupuesto' && precio > 0;
  const canUploadComprobante =
    isAdminConsorcio && ['PENDIENTE_PAGO', 'confirmado', 'completada'].includes(task.estado);

  return (
    <div className="space-y-6 animate-fadeIn">
      <AdminPageHeader
        title={`#${task.numero} · ${task.titulo}`}
        description="Detalle de tarea de consorcio"
        eyebrow="Consorcio"
        icon={<FileText className="h-5 w-5" />}
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate(listPath)}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              Volver
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={openEdit}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-sm"
              >
                <Edit className="h-4 w-4" />
                Editar
              </button>
            )}
            {canAccept && (
              <>
                <button
                  type="button"
                  onClick={() => void patchEstado('confirmado', 'Presupuesto aceptado')}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-green-600 text-white text-sm"
                >
                  <CheckCircle className="h-4 w-4" />
                  Aceptar presupuesto
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (await confirmAction({ title: 'Rechazar presupuesto', message: '¿Rechazar / cancelar este presupuesto?', confirmText: 'Rechazar' })) {
                      void patchEstado('cancelada', 'Presupuesto rechazado');
                    }
                  }}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-red-600 text-white text-sm"
                >
                  <XCircle className="h-4 w-4" />
                  Rechazar
                </button>
              </>
            )}
            {canUploadComprobante && (
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 text-white text-sm cursor-pointer">
                <Upload className="h-4 w-4" />
                {uploadingComprobante ? 'Subiendo…' : 'Cargar comprobante'}
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  disabled={uploadingComprobante}
                  onChange={(e) => void handleUploadComprobante(e)}
                />
              </label>
            )}
          </div>
        }
      />

      <div className="bg-white dark:bg-gray-800 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-700 flex flex-wrap gap-3 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100">
              {CONSORCIO_ESTADO_LABELS[task.estado] || task.estado}
            </span>
            {(isAdmin || isAdminConsorcio) && (
              <span className="text-sm text-slate-600 dark:text-slate-300">
                Presupuesto: <strong>{formatPresupuesto(precio)}</strong>
                {precio <= 0 && isAdmin && (
                  <span className="ml-2 text-amber-600 dark:text-amber-300 text-xs">
                    (sin proceso)
                  </span>
                )}
              </span>
            )}
            {isAdmin && (
              <>
                <span className="text-sm text-slate-600 dark:text-slate-300">
                  Gastos: <strong>{formatPresupuesto(sumaDesgloseActual)}</strong>
                </span>
                <span className="text-sm text-slate-600 dark:text-slate-300">
                  Ganancia:{' '}
                  <strong className={gananciaActual < 0 ? 'text-red-600' : 'text-green-700 dark:text-green-400'}>
                    {formatPresupuesto(gananciaActual)}
                  </strong>
                </span>
                <span className="text-sm text-slate-600 dark:text-slate-300">
                  Por cobrar: <strong>{formatPresupuesto(saldoActual)}</strong>
                </span>
              </>
            )}
          </div>
        </div>

        <div className="border-b border-slate-200 dark:border-slate-700 px-5">
          <nav className="flex gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('detalles')}
              className={`flex items-center gap-2 py-3 border-b-2 text-sm font-medium ${
                activeTab === 'detalles'
                  ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500'
              }`}
            >
              <FileText className="h-4 w-4" />
              Detalles
            </button>
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('desglose')}
                  className={`flex items-center gap-2 py-3 border-b-2 text-sm font-medium ${
                    activeTab === 'desglose'
                      ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  <ListChecks className="h-4 w-4" />
                  Gastos
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('cobranzas')}
                  className={`flex items-center gap-2 py-3 border-b-2 text-sm font-medium ${
                    activeTab === 'cobranzas'
                      ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  <Wallet className="h-4 w-4" />
                  Cobranzas
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('observaciones')}
                  className={`flex items-center gap-2 py-3 border-b-2 text-sm font-medium ${
                    activeTab === 'observaciones'
                      ? 'border-blue-500 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-slate-500'
                  }`}
                >
                  <MessageSquare className="h-4 w-4" />
                  Observaciones
                </button>
              </>
            )}
          </nav>
        </div>

        <div className="p-5">
          {activeTab === 'detalles' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
              <div>
                <p className="text-xs uppercase text-slate-500 mb-1">Descripción</p>
                <p className="text-slate-900 dark:text-white whitespace-pre-wrap">
                  {task.descripcion || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500 mb-1">Cliente</p>
                <p className="text-slate-900 dark:text-white">{task.cliente || '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500 mb-1">Dirección</p>
                <p className="text-slate-900 dark:text-white">{task.direccion || '—'}</p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500 mb-1">Fecha / franja</p>
                <p className="text-slate-900 dark:text-white">
                  {task.fechaEjecucion || 'Sin fecha'}
                  {task.franja_horaria ? ` · ${task.franja_horaria}` : ''}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500 mb-1">Admin. consorcio</p>
                <p className="text-slate-900 dark:text-white">
                  {typeof task.administradorConsorcio === 'object'
                    ? task.administradorConsorcio?.nombre
                    : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-500 mb-1">Técnicos</p>
                <p className="text-slate-900 dark:text-white">
                  {(task.tecnicos || []).map((t) => t.nombre).join(', ') || 'Sin asignar'}
                </p>
              </div>
              {task.fotos?.length > 0 && (
                <div className="md:col-span-2">
                  <p className="text-xs uppercase text-slate-500 mb-2">Fotos</p>
                  <div className="flex flex-wrap gap-2">
                    {task.fotos.map((f) => (
                      <button
                        key={f.filename}
                        type="button"
                        onClick={() =>
                          openAuthenticatedFile(
                            `/tareas-consorcio/${task._id}/fotos/${encodeURIComponent(f.filename)}`
                          )
                        }
                        className="text-xs text-blue-600 underline"
                      >
                        {f.originalName || f.filename}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {task.comprobantePago?.filename && (
                <div className="md:col-span-2">
                  <p className="text-xs uppercase text-slate-500 mb-1">Comprobante</p>
                  <p className="text-slate-900 dark:text-white">
                    {task.comprobantePago.originalName || task.comprobantePago.filename}
                    {' · '}
                    {task.comprobantePago.estadoValidacion}
                  </p>
                </div>
              )}
              {task.historialEstados && task.historialEstados.length > 0 && (
                <div className="md:col-span-2">
                  <p className="text-xs uppercase text-slate-500 mb-2">Historial de estados</p>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                    {task.historialEstados.slice(-8).map((h, idx) => (
                      <li key={`${h.fecha}-${idx}`}>
                        {h.estado}
                        {h.fecha ? ` · ${new Date(h.fecha).toLocaleString('es-AR')}` : ''}
                        {h.observaciones ? ` — ${h.observaciones}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : activeTab === 'desglose' && isAdmin ? (
            <TareaConsorcioDesgloseTab
              task={task}
              canEdit={isAdmin}
              technicians={technicians}
              onUpdated={setTask}
            />
          ) : activeTab === 'cobranzas' && isAdmin ? (
            <TareaConsorcioCobranzasTab
              task={task}
              canEdit={isAdmin}
              onUpdated={setTask}
            />
          ) : activeTab === 'observaciones' && isAdmin ? (
            <div className="space-y-4 max-w-3xl">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Observaciones internas
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  Solo visibles para admin y super admin. El admin de consorcio no las ve.
                </p>
              </div>
              <textarea
                rows={10}
                value={observacionesInternas}
                onChange={(e) => setObservacionesInternas(e.target.value)}
                placeholder="Notas internas, acuerdos, terciarizaciones, seguimiento…"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-4 py-3 text-sm"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleSaveObservaciones()}
                  disabled={savingObs}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {savingObs ? 'Guardando…' : 'Guardar observaciones'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {showEditModal &&
        isAdmin &&
        createPortal(
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="consorcio-edit-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowEditModal(false);
          }}
        >
          <div className="flex w-[min(92vw,1400px)] max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl bg-white dark:bg-gray-800 shadow-2xl">
            <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-700">
              <h2 id="consorcio-edit-title" className="text-lg font-semibold text-slate-900 dark:text-white">
                Editar tarea
              </h2>
              <button type="button" onClick={() => setShowEditModal(false)} className="p-1">
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <form
              onSubmit={handleSaveEdit}
              onKeyDown={preventEnterSubmit}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="min-h-0 flex-1 overflow-y-auto p-5">
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                <div className="md:col-span-2 xl:col-span-3">
                  <label className="block text-sm font-medium mb-1">Título</label>
                  <input
                    required
                    value={formData.titulo}
                    onChange={(e) => setFormData({ ...formData, titulo: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Presupuesto</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={formData.precio}
                    onChange={(e) => setFormData({ ...formData, precio: e.target.value })}
                    placeholder="Opcional"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2"
                  />
                  <p className="text-xs text-slate-500 mt-1">
                    Sin presupuesto la tarea no entra al proceso del admin de consorcio.
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Estado</label>
                  <select
                    value={formData.estado}
                    onChange={(e) => setFormData({ ...formData, estado: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2"
                  >
                    {Object.entries(CONSORCIO_ESTADO_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Cliente</label>
                  <input
                    value={formData.cliente}
                    onChange={(e) => setFormData({ ...formData, cliente: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Admin. consorcio</label>
                  <select
                    required
                    value={formData.administradorConsorcio}
                    onChange={(e) =>
                      setFormData({ ...formData, administradorConsorcio: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2"
                  >
                    <option value="">Seleccionar…</option>
                    {adminsConsorcio.map((a) => (
                      <option key={a._id} value={a._id}>
                        {a.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2 xl:col-span-3">
                  <label className="block text-sm font-medium mb-1">Dirección</label>
                  <AddressAutocomplete
                    label="Dirección"
                    value={formData.direccion}
                    onChange={(direccion) => setFormData({ ...formData, direccion })}
                    onSelect={(s) => setFormData({ ...formData, direccion: s.label })}
                    placeholder="Dirección del cliente"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Fecha ejecución</label>
                  <input
                    type="date"
                    value={formData.fechaEjecucion}
                    onChange={(e) => setFormData({ ...formData, fechaEjecucion: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Franja horaria</label>
                  <input
                    value={formData.franja_horaria}
                    onChange={(e) => setFormData({ ...formData, franja_horaria: e.target.value })}
                    placeholder="09:00-12:00"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2"
                  />
                </div>
                <div className="md:col-span-2 xl:col-span-3">
                  <label className="block text-sm font-medium mb-1">Descripción</label>
                  <textarea
                    rows={4}
                    value={formData.descripcion}
                    onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2"
                  />
                </div>
                <div className="md:col-span-2 xl:col-span-3">
                  <TecnicoMultiSelect
                    users={technicians}
                    value={formData.tecnicos}
                    onChange={(ids) => setFormData({ ...formData, tecnicos: ids })}
                    label="Técnicos"
                    hint="Opcional. Buscá por nombre y asigná uno o varios. Al guardar se crean como mano de obra sin costo."
                  />
                </div>
              </div>
              </div>
              <div className="shrink-0 flex justify-end gap-2 border-t border-slate-200 dark:border-slate-700 px-5 py-3 bg-white dark:bg-gray-800">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm disabled:opacity-60"
                >
                  {saving ? 'Guardando…' : 'Guardar'}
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

export default TareaConsorcioDetails;
