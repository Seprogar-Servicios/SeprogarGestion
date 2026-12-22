import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, Package, Plus, Save, Trash2, UserRound, Wrench, X } from 'lucide-react';
import api from '../../config/api';
import TecnicoMultiSelect from '../common/TecnicoMultiSelect';
import type {
  ConsorcioDesgloseGasto,
  ConsorcioDesgloseTrabajo,
  ConsorcioGastoTipo,
  TareaConsorcio,
  User,
} from '../../types';
import {
  calcGanancia,
  formatPresupuesto,
  GASTO_TIPO_LABELS,
  sumDesglose,
} from '../../utils/consorcioBudget';
import { getErrorMessage } from '../../utils/errorMessage';
import { confirmAction } from '../../utils/confirmDialog';
import { showError, showSuccess } from '../../utils/toastUtils';

type TrabajoDraft = {
  key: string;
  descripcion: string;
  importe: string;
  observaciones: string;
  tecnicos: string[];
  terciarizado: boolean;
  empresaTerciarizada: string;
};

type GastoDraft = {
  key: string;
  tipo: ConsorcioGastoTipo;
  descripcion: string;
  cantidad: string;
  importe: string;
  observaciones: string;
};

type Props = {
  task: TareaConsorcio;
  canEdit: boolean;
  technicians: User[];
  onUpdated: (tarea: TareaConsorcio) => void;
};

const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const techIdsOf = (raw?: ConsorcioDesgloseTrabajo['tecnicos']): string[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((t) => (typeof t === 'string' ? t : t?._id))
    .filter((id): id is string => Boolean(id));
};

const techNamesOf = (
  ids: string[],
  technicians: User[],
  raw?: ConsorcioDesgloseTrabajo['tecnicos']
): string => {
  const fromPopulated = new Map<string, string>();
  if (Array.isArray(raw)) {
    for (const t of raw) {
      if (typeof t === 'object' && t?._id) {
        fromPopulated.set(t._id, t.nombre || t._id);
      }
    }
  }
  return (
    ids
      .map(
        (id) =>
          technicians.find((u) => u._id === id)?.nombre ||
          fromPopulated.get(id) ||
          id
      )
      .filter(Boolean)
      .join(', ') || '—'
  );
};

const toTrabajoDraft = (t: ConsorcioDesgloseTrabajo, idx: number): TrabajoDraft => ({
  key: t._id || `t-${idx}-${newKey()}`,
  descripcion: t.descripcion || '',
  importe: t.importe != null ? String(t.importe) : '0',
  observaciones: t.observaciones || '',
  tecnicos: techIdsOf(t.tecnicos),
  terciarizado: Boolean(t.terciarizado),
  empresaTerciarizada: t.empresaTerciarizada || '',
});

const toGastoDraft = (g: ConsorcioDesgloseGasto, idx: number): GastoDraft => ({
  key: g._id || `g-${idx}-${newKey()}`,
  tipo: g.tipo || 'otro',
  descripcion: g.descripcion || '',
  cantidad: g.cantidad != null ? String(g.cantidad) : '',
  importe: g.importe != null ? String(g.importe) : '0',
  observaciones: g.observaciones || '',
});

const emptyTrabajo = (): TrabajoDraft => ({
  key: newKey(),
  descripcion: '',
  importe: '0',
  observaciones: '',
  tecnicos: [],
  terciarizado: false,
  empresaTerciarizada: '',
});

const emptyGasto = (): GastoDraft => ({
  key: newKey(),
  tipo: 'otro',
  descripcion: '',
  cantidad: '',
  importe: '0',
  observaciones: '',
});

const inputCls =
  'w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm';

const TareaConsorcioDesgloseTab: React.FC<Props> = ({
  task,
  canEdit,
  technicians,
  onUpdated,
}) => {
  const [trabajos, setTrabajos] = useState<TrabajoDraft[]>([]);
  const [gastos, setGastos] = useState<GastoDraft[]>([]);
  const [editingKeys, setEditingKeys] = useState<Set<string>>(() => new Set());
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const editable = canEdit;

  const syncFromTask = () => {
    setTrabajos((task.desgloseTrabajos || []).map(toTrabajoDraft));
    setGastos((task.desgloseGastos || []).map(toGastoDraft));
    setEditingKeys(new Set());
    setDirty(false);
  };

  useEffect(() => {
    syncFromTask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task._id, task.desgloseTrabajos, task.desgloseGastos, task.presupuestoVersion]);

  const markDirty = () => setDirty(true);

  const startEdit = (key: string) => {
    if (!editable) return;
    setEditingKeys((prev) => new Set(prev).add(key));
  };

  const stopEdit = (key: string) => {
    setEditingKeys((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const isEditing = (key: string) => editable && editingKeys.has(key);

  const updateTrabajo = (key: string, patch: Partial<TrabajoDraft>) => {
    markDirty();
    setTrabajos((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const updateGasto = (key: string, patch: Partial<GastoDraft>) => {
    markDirty();
    setGastos((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const addTrabajo = () => {
    if (!editable) return;
    const row = emptyTrabajo();
    setTrabajos((prev) => [...prev, row]);
    setEditingKeys((prev) => new Set(prev).add(row.key));
    markDirty();
  };

  const addGasto = () => {
    if (!editable) return;
    const row = emptyGasto();
    setGastos((prev) => [...prev, row]);
    setEditingKeys((prev) => new Set(prev).add(row.key));
    markDirty();
  };

  const removeTrabajo = (key: string) => {
    markDirty();
    setTrabajos((prev) => prev.filter((row) => row.key !== key));
    stopEdit(key);
  };

  const removeGasto = (key: string) => {
    markDirty();
    setGastos((prev) => prev.filter((row) => row.key !== key));
    stopEdit(key);
  };

  const trabajosPayload = useMemo(
    () =>
      trabajos.map((t, orden) => ({
        descripcion: t.descripcion.trim(),
        importe: Number(t.importe) || 0,
        observaciones: t.observaciones.trim(),
        terciarizado: Boolean(t.terciarizado),
        empresaTerciarizada: t.terciarizado ? t.empresaTerciarizada.trim() : '',
        // Mano de obra: un técnico por fila (salvo terciarizado)
        tecnicos: t.terciarizado ? [] : t.tecnicos.slice(0, 1),
        orden,
      })),
    [trabajos]
  );

  const gastosPayload = useMemo(
    () =>
      gastos.map((g, orden) => ({
        tipo: g.tipo,
        descripcion: g.descripcion.trim(),
        cantidad: g.cantidad === '' ? undefined : Number(g.cantidad),
        importe: Number(g.importe) || 0,
        observaciones: g.observaciones.trim(),
        orden,
      })),
    [gastos]
  );

  const suma = sumDesglose(trabajosPayload, gastosPayload);
  const precioActual = Number(task.precio) || 0;
  const ganancia = calcGanancia(precioActual, suma);
  const superaPresupuesto = suma > precioActual;
  const showSave = editable && (dirty || editingKeys.size > 0);

  const persist = async (confirmarRecalculo: boolean) => {
    for (const t of trabajosPayload) {
      if (!t.descripcion) {
        showError('Cada trabajo necesita una descripción');
        return;
      }
      if (t.terciarizado && !t.empresaTerciarizada) {
        showError('En mano de obra terciarizada indicá la empresa');
        return;
      }
    }
    for (const g of gastosPayload) {
      if (!g.descripcion) {
        showError('Cada gasto necesita una descripción');
        return;
      }
    }

    setSaving(true);
    try {
      const res = await api.put(`/tareas-consorcio/${task._id}/desglose`, {
        trabajos: trabajosPayload,
        gastos: gastosPayload,
        confirmarRecalculo,
      });
      const data = res.data as {
        tarea: TareaConsorcio;
        message?: string;
      };
      onUpdated(data.tarea);
      setEditingKeys(new Set());
      setDirty(false);
      showSuccess(data.message || 'Gastos guardados');
    } catch (err: any) {
      const status = err?.response?.status;
      const body = err?.response?.data;
      if (status === 409 && body?.requiereConfirmacion) {
        const inicia = Boolean(body.iniciaProceso) || precioActual <= 0;
        const msg = inicia
          ? `Los costos suman ${formatPresupuesto(body.sumaDesglose)} y no hay presupuesto. ¿Usar esa suma como presupuesto e iniciar el proceso?`
          : `Los costos (${formatPresupuesto(body.sumaDesglose)}) superan el presupuesto (${formatPresupuesto(body.precioActual)}). ¿Subir el presupuesto y volver a pedir aceptación al administrador de consorcio?`;
        if (await confirmAction({ title: 'Actualizar presupuesto', message: msg, confirmText: 'Sí, continuar', tone: 'primary' })) {
          setSaving(false);
          await persist(true);
          return;
        }
        showError('No se guardaron los gastos: hace falta confirmar el aumento de presupuesto');
      } else {
        showError(getErrorMessage(err, 'No se pudieron guardar los gastos'));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Presupuesto</p>
          <p className="text-xl font-semibold text-slate-900 dark:text-white">
            {formatPresupuesto(precioActual)}
          </p>
          {precioActual <= 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
              Sin presupuesto: no inicia el proceso con el admin de consorcio.
            </p>
          )}
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Total gastos</p>
          <p
            className={`text-xl font-semibold ${
              superaPresupuesto ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatPresupuesto(suma)}
          </p>
          {superaPresupuesto && (
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
              Supera el presupuesto: al guardar se pedirá subir el importe.
            </p>
          )}
        </div>
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Ganancia</p>
          <p
            className={`text-xl font-semibold ${
              ganancia < 0
                ? 'text-red-600 dark:text-red-400'
                : ganancia > 0
                  ? 'text-green-700 dark:text-green-400'
                  : 'text-slate-900 dark:text-white'
            }`}
          >
            {formatPresupuesto(ganancia)}
          </p>
          <p className="text-xs text-slate-500 mt-1">Presupuesto − gastos (en vivo)</p>
        </div>
        {showSave && (
          <div className="flex sm:justify-end">
            <button
              type="button"
              onClick={() => void persist(false)}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Guardando…' : 'Guardar gastos'}
            </button>
          </div>
        )}
      </div>

      {/* Mano de obra */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Mano de obra</h3>
          {editable && (
            <button
              type="button"
              onClick={addTrabajo}
              className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700"
            >
              <Plus className="h-4 w-4" />
              Agregar mano de obra
            </button>
          )}
        </div>

        {trabajos.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">No hay mano de obra cargada.</p>
        ) : (
          <div className="space-y-2">
            {trabajos.map((t) => {
              const editing = isEditing(t.key);
              if (!editing) {
                const techLabel = techNamesOf(t.tecnicos, technicians);
                return (
                  <div
                    key={t.key}
                    className="rounded-xl border border-sky-200/80 dark:border-sky-800/60 bg-gradient-to-r from-sky-50 to-white dark:from-sky-950/40 dark:to-slate-800 shadow-sm overflow-hidden"
                  >
                    <div className="flex flex-wrap items-stretch gap-3 border-l-4 border-sky-500">
                      <div className="flex items-start gap-3 min-w-0 flex-1 px-4 py-3.5">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300">
                          <Wrench className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                            {t.descripcion || 'Sin descripción'}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {t.terciarizado ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100/90 dark:bg-violet-900/40 px-2.5 py-0.5 text-xs font-medium text-violet-900 dark:text-violet-200">
                                Terciarizado · {t.empresaTerciarizada || 'Sin empresa'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-sky-100/80 dark:bg-sky-900/40 px-2.5 py-0.5 text-xs font-medium text-sky-800 dark:text-sky-200">
                                <UserRound className="h-3 w-3" />
                                {techLabel}
                              </span>
                            )}
                            {t.observaciones ? (
                              <span className="inline-flex rounded-full bg-slate-100 dark:bg-slate-700/80 px-2.5 py-0.5 text-xs text-slate-600 dark:text-slate-300 truncate max-w-full">
                                {t.observaciones}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 px-4 py-3.5 sm:border-l border-sky-100 dark:border-sky-900/40 bg-sky-50/50 dark:bg-sky-950/20">
                        <span className="text-lg font-bold tabular-nums text-sky-800 dark:text-sky-200">
                          {formatPresupuesto(Number(t.importe) || 0)}
                        </span>
                        {editable && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(t.key)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-sky-800 dark:text-sky-200 bg-white dark:bg-slate-800 border border-sky-200 dark:border-sky-800 hover:bg-sky-100 dark:hover:bg-sky-900/40"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => removeTrabajo(t.key)}
                              className="inline-flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                              aria-label="Quitar"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={t.key}
                  className="rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                      Editando mano de obra
                    </p>
                    <button
                      type="button"
                      onClick={() => stopEdit(t.key)}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                      Cerrar edición
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-500 mb-1">Descripción</label>
                      <input
                        value={t.descripcion}
                        onChange={(e) => updateTrabajo(t.key, { descripcion: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Importe</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={t.importe}
                        onChange={(e) => updateTrabajo(t.key, { importe: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Observaciones</label>
                      <input
                        value={t.observaciones}
                        onChange={(e) => updateTrabajo(t.key, { observaciones: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={t.terciarizado}
                          onChange={(e) =>
                            updateTrabajo(t.key, {
                              terciarizado: e.target.checked,
                              ...(e.target.checked ? { tecnicos: [] } : {}),
                            })
                          }
                          className="h-4 w-4 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                        />
                        Terciarizado
                      </label>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Si se terciariza, no se asigna técnico propio y se indica la empresa.
                      </p>
                    </div>
                    {t.terciarizado ? (
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-slate-500 mb-1">
                          Empresa terciarizada
                        </label>
                        <input
                          value={t.empresaTerciarizada}
                          onChange={(e) =>
                            updateTrabajo(t.key, { empresaTerciarizada: e.target.value })
                          }
                          placeholder="Nombre de la empresa"
                          className={inputCls}
                        />
                      </div>
                    ) : (
                      <div className="md:col-span-2">
                        <TecnicoMultiSelect
                          users={technicians}
                          value={t.tecnicos.slice(0, 1)}
                          onChange={(ids) => updateTrabajo(t.key, { tecnicos: ids.slice(0, 1) })}
                          label="Técnico"
                          hint="Buscá por nombre y asigná un técnico (opcional)."
                          maxSelected={1}
                        />
                      </div>
                    )}
                    <div className="md:col-span-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeTrabajo(t.key)}
                        className="inline-flex items-center gap-1 text-sm text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                        Quitar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Subtotal mano de obra: <strong>{formatPresupuesto(sumDesglose(trabajosPayload, []))}</strong>
        </p>
      </section>

      {/* Materiales y otros */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
            Materiales y otros gastos
          </h3>
          {editable && (
            <button
              type="button"
              onClick={addGasto}
              className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700"
            >
              <Plus className="h-4 w-4" />
              Agregar gasto
            </button>
          )}
        </div>

        {gastos.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No hay materiales ni gastos cargados.
          </p>
        ) : (
          <div className="space-y-2">
            {gastos.map((g) => {
              const editing = isEditing(g.key);
              if (!editing) {
                return (
                  <div
                    key={g.key}
                    className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-gradient-to-r from-amber-50 to-white dark:from-amber-950/35 dark:to-slate-800 shadow-sm overflow-hidden"
                  >
                    <div className="flex flex-wrap items-stretch gap-3 border-l-4 border-amber-500">
                      <div className="flex items-start gap-3 min-w-0 flex-1 px-4 py-3.5">
                        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300">
                          <Package className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                            {g.descripcion || 'Sin descripción'}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            <span className="inline-flex rounded-full bg-amber-100/90 dark:bg-amber-900/40 px-2.5 py-0.5 text-xs font-medium text-amber-900 dark:text-amber-200">
                              {GASTO_TIPO_LABELS[g.tipo] || g.tipo}
                            </span>
                            {g.cantidad ? (
                              <span className="inline-flex rounded-full bg-slate-100 dark:bg-slate-700/80 px-2.5 py-0.5 text-xs text-slate-600 dark:text-slate-300">
                                Cant: {g.cantidad}
                              </span>
                            ) : null}
                            {g.observaciones ? (
                              <span className="inline-flex rounded-full bg-slate-100 dark:bg-slate-700/80 px-2.5 py-0.5 text-xs text-slate-600 dark:text-slate-300 truncate max-w-full">
                                {g.observaciones}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 px-4 py-3.5 sm:border-l border-amber-100 dark:border-amber-900/40 bg-amber-50/50 dark:bg-amber-950/20">
                        <span className="text-lg font-bold tabular-nums text-amber-900 dark:text-amber-200">
                          {formatPresupuesto(Number(g.importe) || 0)}
                        </span>
                        {editable && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(g.key)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-900 dark:text-amber-200 bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/40"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => removeGasto(g.key)}
                              className="inline-flex items-center justify-center p-1.5 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                              aria-label="Quitar"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={g.key}
                  className="rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
                      Editando gasto
                    </p>
                    <button
                      type="button"
                      onClick={() => stopEdit(g.key)}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                      Cerrar edición
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Tipo</label>
                      <select
                        value={g.tipo}
                        onChange={(e) =>
                          updateGasto(g.key, { tipo: e.target.value as ConsorcioGastoTipo })
                        }
                        className={inputCls}
                      >
                        {(Object.keys(GASTO_TIPO_LABELS) as ConsorcioGastoTipo[]).map((tipo) => (
                          <option key={tipo} value={tipo}>
                            {GASTO_TIPO_LABELS[tipo]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-1 xl:col-span-2">
                      <label className="block text-xs font-medium text-slate-500 mb-1">Descripción</label>
                      <input
                        value={g.descripcion}
                        onChange={(e) => updateGasto(g.key, { descripcion: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Importe</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={g.importe}
                        onChange={(e) => updateGasto(g.key, { importe: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Cantidad</label>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={g.cantidad}
                        onChange={(e) => updateGasto(g.key, { cantidad: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div className="md:col-span-2 xl:col-span-2">
                      <label className="block text-xs font-medium text-slate-500 mb-1">Observaciones</label>
                      <input
                        value={g.observaciones}
                        onChange={(e) => updateGasto(g.key, { observaciones: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div className="flex items-end justify-end md:col-span-2 xl:col-span-1">
                      <button
                        type="button"
                        onClick={() => removeGasto(g.key)}
                        className="inline-flex items-center gap-1 text-sm text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                        Quitar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Subtotal gastos: <strong>{formatPresupuesto(sumDesglose([], gastosPayload))}</strong>
        </p>
      </section>

      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 space-y-2">
        <div className="flex justify-between items-center">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Total gastos</span>
          <span className="text-lg font-semibold text-slate-900 dark:text-white">
            {formatPresupuesto(suma)}
          </span>
        </div>
        <div className="flex justify-between items-center border-t border-slate-100 dark:border-slate-700 pt-2">
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Ganancia</span>
          <span
            className={`text-lg font-semibold ${
              ganancia < 0 ? 'text-red-600' : ganancia > 0 ? 'text-green-700 dark:text-green-400' : ''
            }`}
          >
            {formatPresupuesto(ganancia)}
          </span>
        </div>
      </div>
    </div>
  );
};

export default TareaConsorcioDesgloseTab;
