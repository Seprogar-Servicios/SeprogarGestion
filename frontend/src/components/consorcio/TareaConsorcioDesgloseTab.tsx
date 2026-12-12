import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import api from '../../config/api';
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
import { showError, showSuccess } from '../../utils/toastUtils';

type TrabajoDraft = {
  key: string;
  descripcion: string;
  ubicacion: string;
  cantidad: string;
  importe: string;
  observaciones: string;
  tecnicos: string[];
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

const toTrabajoDraft = (t: ConsorcioDesgloseTrabajo, idx: number): TrabajoDraft => ({
  key: t._id || `t-${idx}-${newKey()}`,
  descripcion: t.descripcion || '',
  ubicacion: t.ubicacion || '',
  cantidad: t.cantidad != null ? String(t.cantidad) : '',
  importe: t.importe != null ? String(t.importe) : '0',
  observaciones: t.observaciones || '',
  tecnicos: techIdsOf(t.tecnicos),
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
  ubicacion: '',
  cantidad: '',
  importe: '0',
  observaciones: '',
  tecnicos: [],
});

const emptyGasto = (): GastoDraft => ({
  key: newKey(),
  tipo: 'otro',
  descripcion: '',
  cantidad: '',
  importe: '0',
  observaciones: '',
});

const TareaConsorcioDesgloseTab: React.FC<Props> = ({
  task,
  canEdit,
  technicians,
  onUpdated,
}) => {
  const [trabajos, setTrabajos] = useState<TrabajoDraft[]>([]);
  const [gastos, setGastos] = useState<GastoDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const editable = canEdit;

  useEffect(() => {
    setTrabajos((task.desgloseTrabajos || []).map(toTrabajoDraft));
    setGastos((task.desgloseGastos || []).map(toGastoDraft));
  }, [task._id, task.desgloseTrabajos, task.desgloseGastos, task.presupuestoVersion]);

  const trabajosPayload = useMemo(
    () =>
      trabajos.map((t, orden) => ({
        descripcion: t.descripcion.trim(),
        ubicacion: t.ubicacion.trim(),
        cantidad: t.cantidad === '' ? undefined : Number(t.cantidad),
        importe: Number(t.importe) || 0,
        observaciones: t.observaciones.trim(),
        tecnicos: t.tecnicos,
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

  const persist = async (confirmarRecalculo: boolean) => {
    for (const t of trabajosPayload) {
      if (!t.descripcion) {
        showError('Cada trabajo necesita una descripción');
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
        meta?: { recalculoAplicado?: boolean };
      };
      onUpdated(data.tarea);
      showSuccess(data.message || 'Desglose guardado');
    } catch (err: any) {
      const status = err?.response?.status;
      const body = err?.response?.data;
      if (status === 409 && body?.requiereConfirmacion) {
        const inicia = Boolean(body.iniciaProceso) || precioActual <= 0;
        const msg = inicia
          ? `Los costos suman ${formatPresupuesto(body.sumaDesglose)} y no hay presupuesto. ¿Usar esa suma como presupuesto e iniciar el proceso?`
          : `Los costos (${formatPresupuesto(body.sumaDesglose)}) superan el presupuesto (${formatPresupuesto(body.precioActual)}). ¿Subir el presupuesto y volver a pedir aceptación al administrador de consorcio?`;
        if (window.confirm(msg)) {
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

  const handleSave = () => {
    void persist(false);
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
          <p className={`text-xl font-semibold ${superaPresupuesto ? 'text-amber-700 dark:text-amber-300' : 'text-slate-900 dark:text-white'}`}>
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
          <p className="text-xs text-slate-500 mt-1">Presupuesto − gastos (se actualiza al editar)</p>
        </div>
        {editable && (
          <div className="flex sm:justify-end">
            <button
              type="button"
              onClick={handleSave}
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
              onClick={() => setTrabajos((prev) => [...prev, emptyTrabajo()])}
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
          <div className="space-y-3">
            {trabajos.map((t) => (
              <div
                key={t.key}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3"
              >
                <div className="md:col-span-2 xl:col-span-3">
                  <label className="block text-xs font-medium text-slate-500 mb-1">Descripción</label>
                  {editable ? (
                    <input
                      value={t.descripcion}
                      onChange={(e) =>
                        setTrabajos((prev) =>
                          prev.map((row) =>
                            row.key === t.key ? { ...row, descripcion: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">{t.descripcion || '—'}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Ubicación / UF / sector</label>
                  {editable ? (
                    <input
                      value={t.ubicacion}
                      onChange={(e) =>
                        setTrabajos((prev) =>
                          prev.map((row) =>
                            row.key === t.key ? { ...row, ubicacion: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">{t.ubicacion || '—'}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Cantidad</label>
                  {editable ? (
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={t.cantidad}
                      onChange={(e) =>
                        setTrabajos((prev) =>
                          prev.map((row) =>
                            row.key === t.key ? { ...row, cantidad: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">{t.cantidad || '—'}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Importe</label>
                  {editable ? (
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={t.importe}
                      onChange={(e) =>
                        setTrabajos((prev) =>
                          prev.map((row) =>
                            row.key === t.key ? { ...row, importe: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">
                      {formatPresupuesto(Number(t.importe) || 0)}
                    </p>
                  )}
                </div>
                <div className="md:col-span-2 xl:col-span-3">
                  <label className="block text-xs font-medium text-slate-500 mb-1">Técnicos</label>
                  {editable ? (
                    <select
                      multiple
                      value={t.tecnicos}
                      onChange={(e) => {
                        const selected = Array.from(e.target.selectedOptions).map((o) => o.value);
                        setTrabajos((prev) =>
                          prev.map((row) =>
                            row.key === t.key ? { ...row, tecnicos: selected } : row
                          )
                        );
                      }}
                      className="w-full min-h-[5rem] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    >
                      {technicians.map((u) => (
                        <option key={u._id} value={u._id}>
                          {u.nombre}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">
                      {t.tecnicos
                        .map((id) => technicians.find((u) => u._id === id)?.nombre || id)
                        .join(', ') || '—'}
                    </p>
                  )}
                </div>
                <div className="md:col-span-2 xl:col-span-2">
                  <label className="block text-xs font-medium text-slate-500 mb-1">Observaciones</label>
                  {editable ? (
                    <input
                      value={t.observaciones}
                      onChange={(e) =>
                        setTrabajos((prev) =>
                          prev.map((row) =>
                            row.key === t.key ? { ...row, observaciones: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">{t.observaciones || '—'}</p>
                  )}
                </div>
                {editable && (
                  <div className="flex items-end justify-end">
                    <button
                      type="button"
                      onClick={() => setTrabajos((prev) => prev.filter((row) => row.key !== t.key))}
                      className="inline-flex items-center gap-1 text-sm text-red-600 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                      Quitar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Subtotal mano de obra: <strong>{formatPresupuesto(sumDesglose(trabajosPayload, []))}</strong>
        </p>
      </section>

      {/* Materiales y otros */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Materiales y otros gastos</h3>
          {editable && (
            <button
              type="button"
              onClick={() => setGastos((prev) => [...prev, emptyGasto()])}
              className="inline-flex items-center gap-1.5 text-sm text-blue-600 hover:text-blue-700"
            >
              <Plus className="h-4 w-4" />
              Agregar gasto
            </button>
          )}
        </div>

        {gastos.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">No hay materiales ni gastos cargados.</p>
        ) : (
          <div className="space-y-3">
            {gastos.map((g) => (
              <div
                key={g.key}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Tipo</label>
                  {editable ? (
                    <select
                      value={g.tipo}
                      onChange={(e) =>
                        setGastos((prev) =>
                          prev.map((row) =>
                            row.key === g.key
                              ? { ...row, tipo: e.target.value as ConsorcioGastoTipo }
                              : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    >
                      {(Object.keys(GASTO_TIPO_LABELS) as ConsorcioGastoTipo[]).map((tipo) => (
                        <option key={tipo} value={tipo}>
                          {GASTO_TIPO_LABELS[tipo]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">
                      {GASTO_TIPO_LABELS[g.tipo] || g.tipo}
                    </p>
                  )}
                </div>
                <div className="md:col-span-1 xl:col-span-2">
                  <label className="block text-xs font-medium text-slate-500 mb-1">Descripción</label>
                  {editable ? (
                    <input
                      value={g.descripcion}
                      onChange={(e) =>
                        setGastos((prev) =>
                          prev.map((row) =>
                            row.key === g.key ? { ...row, descripcion: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">{g.descripcion || '—'}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Importe</label>
                  {editable ? (
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={g.importe}
                      onChange={(e) =>
                        setGastos((prev) =>
                          prev.map((row) =>
                            row.key === g.key ? { ...row, importe: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">
                      {formatPresupuesto(Number(g.importe) || 0)}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">Cantidad</label>
                  {editable ? (
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={g.cantidad}
                      onChange={(e) =>
                        setGastos((prev) =>
                          prev.map((row) =>
                            row.key === g.key ? { ...row, cantidad: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">{g.cantidad || '—'}</p>
                  )}
                </div>
                <div className="md:col-span-2 xl:col-span-2">
                  <label className="block text-xs font-medium text-slate-500 mb-1">Observaciones</label>
                  {editable ? (
                    <input
                      value={g.observaciones}
                      onChange={(e) =>
                        setGastos((prev) =>
                          prev.map((row) =>
                            row.key === g.key ? { ...row, observaciones: e.target.value } : row
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm"
                    />
                  ) : (
                    <p className="text-sm text-slate-900 dark:text-white">{g.observaciones || '—'}</p>
                  )}
                </div>
                {editable && (
                  <div className="flex items-end justify-end md:col-span-2 xl:col-span-1">
                    <button
                      type="button"
                      onClick={() => setGastos((prev) => prev.filter((row) => row.key !== g.key))}
                      className="inline-flex items-center gap-1 text-sm text-red-600 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                      Quitar
                    </button>
                  </div>
                )}
              </div>
            ))}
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
